import { survey,station,project,side as offsetSide } from '../../../shared/world/roadSurface';
import { restrictedCurb } from '../../../shared/world/driveway';
import { impoundAt } from '../../../shared/world/impound';
import { lotLayout } from '../../../shared/world/parkingLayout';
import { WORLD } from '../../../shared/world/worldSpec';
// Scheduled civilians use the same street graph as traffic. Foot waypoints follow the edges
// of each street and cross one arm of a junction at a time.
import { TICK_HZ } from '../../../shared/protocol';
import { Rng } from '../../../shared/rng';
import { rectContains } from '../../../shared/math';
import { RULES } from '../../../shared/packs';
import { DIR_VEC, Dir, OPEN_AIR, type ParkSpot, type Segment } from '../../../shared/world/cityTypes';
import type { Resident } from '../census';
import type { Ped } from '../entities';
import type { World } from '../world';
import type { Interior } from '../../../shared/world/interiors';
import { doorOf, roomAt } from './doors';
import { findRoute, segBetween } from './route';
import { nearestParking } from './parking';
import { safeToCross } from './pedCrossings';
import { openFootWaypoint } from './footNavigation';
import { moveToward } from './tasks';

type Point = { x: number; y: number };
export type Waypoint = Point & { cross?: boolean };
type PublicLot = NonNullable<ReturnType<typeof lotLayout>> & { street: Segment; bays: { spot: ParkSpot; index: number }[] };
const lotsByWorld = new WeakMap<World, PublicLot[]>();
function publicLots(w: World) {
  let lots = lotsByWorld.get(w);
  if (lots) return lots;
  const byLot = new Map<number, PublicLot>();
  if (WORLD.modern) w.city.parking.forEach((spot, index) => {
    if (spot.lot === undefined) return;
    if (impoundAt(w.city, spot.lot)) return;
    let lot = byLot.get(spot.lot);
    if (!lot) {
      const layout = lotLayout(w.city.lots[spot.lot]);
      if (!layout || w.registry.dealerAt(spot.x, spot.y)) return;
      const street = w.map.nearestSegment(layout.x + layout.fx * 3, layout.y + layout.fy * 3).seg;
      if ((street.axis === 'h') !== !!layout.fy || street.bridge) return;
      lot = { ...layout, street, bays: [] };
      byLot.set(spot.lot, lot);
    }
    lot.bays.push({ spot, index });
  });
  lots = [...byLot.values()];
  lotsByWorld.set(w, lots);
  return lots;
}
/** `via`: points walked through from the curb to the entrance (a camp's way: game/campLife.ts). */
export interface Destination { via?: Point[]; urgentPickup?: boolean; publicLot?: PublicLot; fallback?: { pullOver: Point; parkingStreet?: Segment }; lot: number; entrance: Point; curb: Point; pullOver: Point; parkingStreet?: Segment; street: Segment; indoors: boolean }
const routes = new WeakMap<Ped, { goal: Destination; steps: Waypoint[]; crossing: boolean; checkCrossingAt?: number; onRoad?: boolean }>();
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// The first public interior on each lot is fixed for this city. Thousands
// of occupant and foot-route decisions share the same lookup.
const publicRooms = new WeakMap<World, Map<number, Interior>>();
function publicRoom(w: World, lot: number) {
  let rooms = publicRooms.get(w);
  if (!rooms) {
    rooms = new Map();
    for (const i of w.city.interiors) if (!i.generic && !rooms.has(i.place.lot)) rooms.set(i.place.lot, i);
    publicRooms.set(w, rooms);
  }
  return rooms.get(lot);
}

export function buildingAccess(w: World, lotId: number) {
  const lot = w.city.lots[lotId];
  if (!lot.building) {
    // A camp under the L (world/camps.ts) is come to from its cross street, down the alley.
    const camp = lot.use === 'camp' ? w.city.camps?.find(c => c.lot === lotId) : undefined;
    if (camp) return { entrance: { x: (camp.rect.x0 + camp.rect.x1) / 2, y: (camp.rect.y0 + camp.rect.y1) / 2 }, approach: camp.mouth, indoors: true };
    const yard = impoundAt(w.city, lotId);
    const place = w.city.services.find(p => p.lot === lotId);
    // A park is somewhere to be: people out there stay and are seen (indoorSpot picks their spot).
    if (OPEN_AIR.includes(lot.use) && !yard && !place) {
      const centre = { x: (lot.rect.x0 + lot.rect.x1) / 2, y: (lot.rect.y0 + lot.rect.y1) / 2 };
      return { entrance: centre, approach: centre, indoors: true };
    }
    const entrance = yard ? { x: yard.x + yard.fy * 5, y: yard.y - yard.fx * 5 } :
      place ?? {x:(lot.rect.x0+lot.rect.x1)/2, y:(lot.rect.y0+lot.rect.y1)/2};
    return { entrance, approach: entrance, indoors: false };
  }
  const rect = lot.building.rect;
  // Residents go in at a walk-in place's door; a plain building's (homes, offices) they reach and are gone.
  const interior = publicRoom(w, lotId);
  let entrance: Point;
  let approach: Point;
  if (interior) {
    const d = doorOf(w, interior);
    entrance = { x: d.x - d.fx * 2.5, y: d.y - d.fy * 2.5 };
    approach = { x: d.x + d.fx * 2, y: d.y + d.fy * 2 };
  } else {
    const center = { x: (rect.x0 + rect.x1) / 2, y: (rect.y0 + rect.y1) / 2 };
    let front = lot.front;
    if (front < 0) {
      const nearest = w.map.nearestSegment(center.x, center.y).seg;
      front = nearest.axis === 'h' ? (center.y > nearest.y0 ? Dir.N : Dir.S) : (center.x > nearest.x0 ? Dir.W : Dir.E);
    }
    const [fx, fy] = DIR_VEC[front];
    entrance = { x: center.x + fx * ((rect.x1 - rect.x0) / 2 + 1),
      y: center.y + fy * ((rect.y1 - rect.y0) / 2 + 1) };
    approach = entrance;
  }
  return { entrance, approach, indoors: !!interior };
}

export function footDestination(w: World, lotId: number): Destination {
  const { entrance, approach, indoors } = buildingAccess(w, lotId);
  const { seg, t } = w.map.nearestSegment(approach.x, approach.y);
  const curb = sidewalk(w, seg, t, approach);
  return { lot: lotId, entrance, curb, pullOver: curb, street: seg, indoors };
}

// Marked curb positions and driveway restrictions are fixed for the life of the city.
const legalCurbs = new WeakMap<World, Map<ParkSpot, boolean>>();

export function destination(w: World, lotId: number): Destination {
  const { entrance, curb, street: seg, indoors } = footDestination(w, lotId);
  let legal = legalCurbs.get(w);
  if (!legal) { legal = new Map(); legalCurbs.set(w, legal); }
  const index = nearestParking(w, curb.x, curb.y, spot => {
    if (spot.lot !== undefined) return false;
    let allowed = legal.get(spot);
    if (allowed === undefined) {
      allowed = !restrictedCurb(w.map, spot.x, spot.y, 0);
      legal.set(spot, allowed);
    }
    return allowed;
  });
  const pullOver = index < 0 ? curb : w.city.parking[index];
  const parkingStreet = index < 0 ? undefined : w.map.nearestSegment(pullOver.x, pullOver.y).seg;
  const publicLot = publicLots(w).filter(a => distance(a, entrance) <= 65)
    .sort((a, b) => distance(a, entrance) - distance(b, entrance))
    .find(a => a.bays.some(b => !w.registry.atSlot('parking:' + b.index)));
  if (publicLot) return { lot: lotId, entrance, curb, street: seg, indoors, publicLot,
    pullOver: publicLot, parkingStreet: publicLot.street, fallback: { pullOver, parkingStreet } };
  return { lot: lotId, entrance, curb, pullOver, parkingStreet, street: seg, indoors };
}

export function pickupDestination(w: World, lot: number, parked: Point, urgentPickup = false): Destination {
  const { seg, t } = w.map.nearestSegment(parked.x, parked.y);
  return { lot, urgentPickup, entrance: parked, curb: sidewalk(w, seg, t, parked), street: seg, pullOver: parked, indoors: false };
}

/** Pick a repeatable standing place away from the doorway, staff and shop furniture. */
export function indoorSpot(w: World, goal: Destination, id: number): Point {
  const lot = w.city.lots[goal.lot];
  if (lot && !lot.building && OPEN_AIR.includes(lot.use)) return outdoorSpot(w, lot.rect, goal.lot, id);
  const interior = roomAt(w, goal.entrance.x, goal.entrance.y);
  if (!interior) return goal.entrance;
  const rng = new Rng(w.seed ^ Math.imul(id, 2654435761) ^ goal.lot);
  const { room } = interior;
  for (let n = 0; n < 20; n++) {
    const point = { x: rng.range(room.x0 + 1, room.x1 - 1), y: rng.range(room.y0 + 1, room.y1 - 1) };
    if (distance(point, interior.counter) < 1.5 || distance(point, interior.clerk) < 1.5 ||
        distance(point, goal.entrance) < 1.5 || w.statics.resolveCircle(point, 0.65)) continue;
    if (!w.statics.raycast(goal.entrance.x, goal.entrance.y, point.x, point.y, 0.5, false)) return point;
  }
  return goal.entrance;
}

/** Where someone spends time in a park: their own spot on the grass, or on the sand when the park's
 *  by a beach (most of them, there). */
function outdoorSpot(w: World, r: { x0: number; y0: number; x1: number; y1: number }, lot: number, id: number): Point {
  const rng = new Rng(w.seed ^ Math.imul(id, 2654435761) ^ lot);
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const sand = (w.city.beaches ?? []).find(b => Math.hypot((b.rect.x0 + b.rect.x1) / 2 - cx, (b.rect.y0 + b.rect.y1) / 2 - cy) < 160);
  const area = sand && rng.chance(0.8) ? sand.rect : r;
  for (let n = 0; n < 20; n++) {
    const point = { x: rng.range(area.x0 + 2, area.x1 - 2), y: rng.range(area.y0 + 2, area.y1 - 2) };
    if (w.map.isWater(point.x, point.y) || w.statics.resolveCircle({ ...point }, 0.65)) continue;
    // Not in with a zoo's animals (world/grounds.ts).
    if ((w.city.grounds ?? []).some((g) => g.pens.some((p) => rectContains(p.rect, point.x, point.y, 1)))) continue;
    return point;
  }
  return { x: cx, y: cy };
}

function sidewalk(w: World, s: Segment, t: number, side: Point): Point {
  // A back alley has no sidewalk (world/alleys.ts): along its edge, a meter in from the wall side.
  const off = s.width / 2 + (s.alley ? -1 : s.bridge ? -1.2 : 1.4);
  if(s.ux!==undefined){
    const row=station(survey(w.city).roads.get(s.id)!,t);
    const d=(side.x-row.x)*row.nx+(side.y-row.y)*row.ny;
    return offsetSide(row,(d>=0?1:-1)*(row.half+1));
  }
  if (s.axis === 'h') return { x: s.x0 + t, y: s.y0 + (side.y >= s.y0 ? off : -off) };
  return { x: s.x0 + (side.x >= s.x0 ? off : -off), y: s.y0 + t };
}

// A long bar divides a club or saloon. Use its open front end to reach the staff aisle.
function barAccess(w: World, room: Interior | undefined, point: Point): Point[] {
  if (!room || (room.layout !== 'club' && room.layout !== 'saloon' && room.layout !== 'barroom' && room.layout !== 'terminal')) return [];
  const bar = room.props.find(prop => prop.kind === 'bar')!.rect;
  const sx = Math.sign(room.clerk.x - room.counter.x), sy = Math.sign(room.clerk.y - room.counter.y);
  if (sx * (point.x - (bar.x0 + bar.x1) / 2) + sy * (point.y - (bar.y0 + bar.y1) / 2) <= 0) return [];
  const [fx, fy] = DIR_VEC[w.city.lots[room.place.lot].front];
  const x = fx > 0 ? bar.x1 + 1 : fx < 0 ? bar.x0 - 1 : room.clerk.x;
  const y = fy > 0 ? bar.y1 + 1 : fy < 0 ? bar.y0 - 1 : room.clerk.y;
  return [{ x, y }];
}

function itinerary(w: World, start: Point, goal: Destination): Waypoint[] {
  const origin = roomAt(w, start.x, start.y);
  if (goal.indoors && origin?.place.lot === goal.lot) return [goal.entrance];
  // An interior can be nearer the street behind it. Leave via its front door and
  // use that street's sidewalk, just as on the inbound leg.
  const door = origin && doorOf(w, origin);
  const outside = door ? { x: door.x + 2 * door.fx, y: door.y + 2 * door.fy } : start;
  const { seg: first, t } = w.map.nearestSegment(outside.x, outside.y);
  const initial = sidewalk(w, first, t, outside);
  const steps: Waypoint[] = door ? [...barAccess(w, origin, start), outside, initial] : [initial];
  let last = initial;
  const append = (point: Point, cross = false) => {
    if (distance(last, point) > 0.2) steps.push({ ...point, cross });
    last = point;
  };
  const same=first.id===goal.street.id;
  const road=same&&first.ux!==undefined?survey(w.city).roads.get(first.id):undefined;
  const dest=road?project(road,goal.curb.x,goal.curb.y).t:0;
  const signed=(at:number,p:Point)=>{
    const row=station(road!,at);
    return (p.x-row.x)*row.nx+(p.y-row.y)*row.ny;
  };
  if(road&&signed(t,initial)*signed(dest,goal.curb)>0){
    const rows=t<dest?road.rows:[...road.rows].reverse();
    for(const row of rows)if((row.at-t)*(row.at-dest)<0)append(sidewalk(w,first,row.at,last));
  }else if(!same||road||(first.axis==='h'?initial.y!==goal.curb.y:initial.x!==goal.curb.x)){
    const nearEnd = (s: Segment, p: Point) => distance(w.city.nodes[s.a], p) < distance(w.city.nodes[s.b], p) ? s.a : s.b;
    const shared = first.id === goal.street.id ? undefined :
      [first.a, first.b].find(id => id === goal.street.a || id === goal.street.b);
    let path: number[] = [];
    if (shared !== undefined) path = [shared];
    else if (goal.urgentPickup && goal.lot === -1 && first.id !== goal.street.id) {
      // A heavy-yard collector may start midway along a long block. The
      // closest corner can send them away from the yard at both ends.
      let best = Infinity;
      for (const from of [first.a, first.b]) for (const to of [goal.street.a, goal.street.b]) {
        const route = findRoute(w, from, to);
        if (!route.length) continue;
        let length = distance(initial, w.city.nodes[from]) + distance(w.city.nodes[to], goal.curb);
        for (let i = 1; i < route.length; i++) length += distance(w.city.nodes[route[i-1]], w.city.nodes[route[i]]);
        if (length < best) { best = length; path = route; }
      }
    } else path = findRoute(w, nearEnd(first, outside), nearEnd(goal.street, goal.curb));
    if (!path.length) return [];
    for (let i = 0; i < path.length; i++) {
      const n = w.city.nodes[path[i]];
      const next = i + 1 < path.length ? w.city.nodes[path[i + 1]] : goal.curb;
      const street = i + 1 < path.length ? segBetween(w, n.id, path[i + 1])! : goal.street;
      if(street.ux!==undefined){
        const road=survey(w.city).roads.get(street.id)!,forward=n.id===street.a;
        const lo=Math.min(road.length*.45,road.start.trim+(road.start.through?0:1.2));
        const hi=road.length-Math.min(road.length*.45,road.end.trim+(road.end.through?0:1.2));
        const edge=sidewalk(w,street,forward?lo:hi,i+1===path.length?goal.curb:last);
        // Walk to the near end of a crossing first. Testing the whole
        // approach as one crossing counted distant cars as blockers.
        const at=forward?lo:hi;
        const close=sidewalk(w,street,at,last);
        if(n.segs.length>2&&distance(last,close)>13){
          const incoming=i>0?segBetween(w,path[i-1],n.id):first;
          if(incoming&&incoming.id!==street.id){
            const approach=survey(w.city).roads.get(incoming.id);
            const start=n.id===incoming.a;
            const len=approach?.length??Math.hypot(incoming.x1-incoming.x0,incoming.y1-incoming.y0);
            const trim=approach?(start?approach.start:approach.end).trim+1.2:
              (incoming.axis==='h'?n.wv:n.wh)/2+1.4;
            const t=Math.min(len*.45,trim);
            const near=sidewalk(w,incoming,start?t:len-t,last);
            if(distance(near,close)<distance(last,close))append(near);
            const far=sidewalk(w,incoming,start?t:len-t,close);
            if(distance(last,far)>5&&distance(far,close)<distance(last,close))append(far,true);
          }
        }
        append(close,distance(close,last)>10&&n.segs.length>2);
        append(edge,distance(edge,last)>5);
        if(i+1<path.length){
          const rows=forward?road.rows:[...road.rows].reverse();
          for(const row of rows)if(row.at>lo&&row.at<hi)append(sidewalk(w,street,row.at,last));
          append(sidewalk(w,street,forward?hi:lo,last));
        }
        continue;
      }
      // Approach the nearest corner. Cross at that corner only if the outgoing sidewalk requires it.
      // Where a back alley meets the street, its corners are just inside the alley's mouth, on the
      // line people walk down it by (sidewalk(), above).
      const ox = n.wv / 2 + (w.city.xs[n.i]?.alley ? -1 : 1.4), oy = n.wh / 2 + (w.city.ys[n.j]?.alley ? -1 : 1.4);
      const corner = { x: n.x + (last.x >= n.x ? ox : -ox), y: n.y + (last.y >= n.y ? oy : -oy) };
      append(corner);
      const end = { ...corner };
      if (street.axis === 'h') end.x = n.x + (next.x >= n.x ? ox : -ox);
      else end.y = n.y + (next.y >= n.y ? oy : -oy);
      append(end, true);
      if (i + 1 === path.length) {
        append(street.axis === 'h' ? { x: end.x, y: goal.curb.y } : { x: goal.curb.x, y: end.y }, true);
      } else if (street.bridge) {
        const edge = sidewalk(w, street, street.axis === 'h' ? end.x - street.x0 : end.y - street.y0, end);
        append(edge);
        append(street.axis === 'h' ? { x: next.x - Math.sign(next.x - n.x) * ox, y: edge.y }
          : { x: edge.x, y: next.y - Math.sign(next.y - n.y) * oy });
      }
    }
  }
  append(goal.curb);
  if (goal.indoors) for (const point of barAccess(w, roomAt(w, goal.entrance.x, goal.entrance.y), goal.entrance)) append(point);
  for (const point of goal.via ?? []) append(point);
  append(goal.entrance);
  return steps;
}

export function walkingTrip(w: World, start: Point, goal: Destination) {
  const points = itinerary(w, start, goal);
  let previous = start, length = 0;
  for (const point of points) { length += distance(previous, point); previous = point; }
  return { points: [start, ...points], length: points.length ? length : Infinity };
}

/** Safe to keep the last steering for one more step on a clear sidewalk.
 *  Never carry a decision through a crossing, a new route or an arrival. */
export function cruisingOnFoot(p: Ped): boolean {
  const route = routes.get(p), next = route?.steps[0];
  return !!(next && route && route.goal === p.commute && !next.cross && !route.crossing &&
    p.ai?.crossing === 'none' && !p.arrivedAt && (p.ctl.mx || p.ctl.my) && distance(p.body, next) > 2);
}

export function walkCommute(w: World, p: Ped, goal: Destination, dt: number): void {
  if (p.arrivedAt === goal.lot) { p.ctl.mx = p.ctl.my = 0; return; }
  let route = routes.get(p);
  if (!route || route.goal !== goal) {
    route = { goal, steps: itinerary(w, p.body, goal), crossing: false };
    routes.set(p, route);
  }
  const next = route.steps[0];
  if (!next) { p.ctl.mx = p.ctl.my = 0; return; }
  if (next.cross && !route.crossing) {
    // Retry a denied crossing a few ticks later. Permission to enter always
    // comes from the current signal and the vehicles present on that tick.
    if (w.time < (route.checkCrossingAt ?? -Infinity)) { p.ctl.mx = p.ctl.my = 0; return; }
    if (!safeToCross(w, p, next.x, next.y)) {
      route.checkCrossingAt = w.time + (4 + p.id % 4) / TICK_HZ;
      p.ctl.mx = p.ctl.my = 0;
      return;
    }
    route.checkCrossingAt = undefined;
    route.crossing = true;
  }
  // The waypoint stays fixed until this leg ends. Signal and traffic checks above remain live.
  p.ai!.crossing = route.crossing || (route.onRoad ??= w.map.onRoad(next.x, next.y)) ? 'walking' : 'none';
  const target = distance(p.body, next) < 12 && (route.steps.length > 1 || !goal.indoors)
    ? openFootWaypoint(w, next, p.body) : next;
  moveToward(w, p, target.x, target.y, goal.urgentPickup ? Math.min(p.spec.runSpeed, p.spec.walkSpeed * 1.45) : p.spec.walkSpeed, dt);
  if (distance(p.body, target) < 0.9) {
    route.steps.shift();
    route.onRoad = undefined;
    route.crossing = false;
    if (!route.steps.length) {
      p.arrivedAt = goal.lot;
      if (p.resident && !p.collectingVin && !p.railTrip && !p.busTrip && w.map.hasLot(goal.lot)) p.resident.occupiedLot = goal.lot;
    }
  }
}

// A saved walk is advanced along its remaining sidewalk segments only when the room clock runs.
export function checkpointWalk(w: World, p: Ped): void {
  const route = routes.get(p);
  if (!p.resident || p.vehicle || p.dead || !route?.steps.length || route.goal !== p.commute || !w.map.hasLot(route.goal.lot) || p.ai?.task !== 'wander') return;
  p.resident.walk = { lot: route.goal.lot, minute: w.gameDay * 1440 + w.gameMinutes,
    speed: p.spec.walkSpeed * (p.walkFactor ?? 1) / RULES.gameMinutesPerSecond, points: [{ x: p.body.x, y: p.body.y }, ...route.steps] };
}

export function walkPosition(w: World, walk: NonNullable<Resident['walk']>): (Point & { index: number }) | null {
  let remaining = Math.max(0, w.gameDay * 1440 + w.gameMinutes - walk.minute) * walk.speed;
  for (let i = 1; i < walk.points.length; i++) {
    const a = walk.points[i - 1], b = walk.points[i], length = distance(a, b);
    if (remaining < length) return { index: i, x: a.x + (b.x - a.x) * remaining / length, y: a.y + (b.y - a.y) * remaining / length };
    remaining -= length;
  }
  return null;
}

export function resumeRoute(p: Ped, steps: Waypoint[], crossing: boolean): void {
  if (p.commute) routes.set(p, { goal: p.commute, steps, crossing });
}

/** The steps still ahead on the route a ped's walking (a copy; none if it isn't walking one), to
 *  pick up again with resumeRoute after something's taken it off. */
export function footSteps(p: Ped): Waypoint[] {
  return routes.get(p)?.steps.slice() ?? [];
}

export function interruptCommute(p: Ped): void {
  routes.delete(p);
  p.arrivedAt = undefined;
  if (p.resident?.occupiedLot !== undefined) delete p.resident.occupiedLot;
}
