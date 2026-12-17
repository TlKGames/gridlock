import { heavyImpound, impoundAt } from '../../../shared/world/impound';
import { VEHICLES } from '../../../shared/packs';
import { hitchOffset } from '../../../shared/sim/physics';
import { pairedCurbWidth, parkingFootprint, parkedLength } from './parkingFootprint';
import { BAY_DEPTH, BAY_WIDTH } from '../../../shared/world/parkingLayout';
import { CURB_BAY_LENGTH, PARK_W } from '../../../shared/world/cityTypes';
import { obbVsAabb, obbVsCircle, type Box2, type Circle2 } from '../../../shared/world/collision';
import { SpatialHash } from '../spatial';
import { restrictedCurb } from '../../../shared/world/driveway';
// A curb maneuver needs space for the whole vehicle between its lane and the curb.
import { boxesOverlap, obbVsObb, type Obb } from '../../../shared/sim/dynamic';
import type { VehicleSpec } from '../../../shared/packs/types';
import { angleDiff } from '../../../shared/math';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { curbSpots } from '../../../shared/world/city';
import type { ParkSpot, Segment } from '../../../shared/world/cityTypes';
import { aiNow } from '../determinism';
import type { Destination } from './commute';

// Only the marked bay and its painted restrictions are fixed. Claims and
// approach clearance are checked against the current room on every decision.
type CurbSpot = ParkSpot & { indexByLength?: Map<number, number> };
const curbByStreet = new WeakMap<Segment, CurbSpot[]>();
type Pose = { x: number; y: number; angle: number };
/** nearestParking's rings (m), searched nearest first before the whole city. */
const NEAREST_RINGS = [64, 128, 256, 512];

export function vehicleBoxes(spec: VehicleSpec, pose: Pose, trailerAngle = pose.angle): Obb[] {
  const boxes = [{ x: pose.x, y: pose.y, angle: pose.angle, hl: spec.length/2, hw: spec.width/2 }];
  if (spec.trailer) {
    const hl=spec.trailer.length/2, hitch=hitchOffset(spec);
    boxes.push({x:pose.x-hitch*Math.cos(pose.angle)-hl*Math.cos(trailerAngle),
      y:pose.y-hitch*Math.sin(pose.angle)-hl*Math.sin(trailerAngle),
      angle:trailerAngle,hl,hw:spec.trailer.width/2});
  }
  return boxes;
}

const parkingByCity = new WeakMap<World['city'], SpatialHash<{ id: number }>>();

export function parkingIndex(w: World) {
  let index = parkingByCity.get(w.city);
  if (!index) {
    index = new SpatialHash();
    w.city.parking.forEach((spot, id) => index!.insert({ id }, spot.x, spot.y));
    for (const bay of heavyImpound(w.city)?.longBays ?? []) index.insert({id:bay.spaces[0]},bay.pose.x,bay.pose.y);
    parkingByCity.set(w.city, index);
  }
  return index;
}

/** Try nearby spaces closest first. If none qualifies, retain the citywide
 *  fallback and resolve equal distances in the original map order. */
export function nearestParking(w: World, x: number, y: number, accepts: (spot: ParkSpot, id: number) => boolean) {
  const search = parkingSteps(w, x, y, accepts);
  let step = search.next();
  while (!step.done) step = search.next();
  return step.value;
}

/** A live offscreen trip can yield between small sets of candidate bays.
 *  Direct callers and save recovery can still run the same search to completion. */
export function* parkingSteps(w: World, x: number, y: number, accepts: (spot: ParkSpot, id: number) => boolean): Generator<void, number> {
  const spots = w.city.parking;
  let checks = 0;
  // Nearest first, in widening rings (a car let go near a player finds every bay round it too near
  // them to take), then the rest of the city: the same bay a scan of every one would find.
  let inner = -1, radius2 = 0;
  for (const radius of NEAREST_RINGS) {
    radius2 = radius * radius;
    const near: { id: number; distance: number }[] = [];
    parkingIndex(w).query(x, y, radius, ({ id }) => {
      const spot = spots[id];
      const distance = (spot.x - x) ** 2 + (spot.y - y) ** 2;
      if (!spot.garage && distance <= radius2 && distance > inner) near.push({ id, distance });
    });
    near.sort((a, b) => a.distance - b.distance || a.id - b.id);
    for (const { id } of near) {
      if (accepts(spots[id], id)) return id;
      if (++checks % 8 === 0) yield;
    }
    inner = radius2;
  }

  let best = Infinity, found = -1;
  for (let id = 0; id < spots.length; id++) {
    const spot = spots[id];
    const distance = (spot.x - x) ** 2 + (spot.y - y) ** 2;
    if (!spot.garage && distance > radius2 && distance < best) {
      if (accepts(spot, id)) { found = id; best = distance; }
      if (++checks % 8 === 0) yield;
    }
  }
  return found;
}

// A manually parked car has no assigned slot. Test its oriented footprint
// against nearby marked spaces, including cars backed into a bay.
export function legallyParked(w: World, car: Vehicle): boolean {
  const { x, y } = car.body;
  const record = w.registry.get(car);
  if (record?.slot?.startsWith('fixed:') && Math.hypot(x - record.parked.x, y - record.parked.y) < 0.5) return true;
  return occupiedParking(w, car) !== undefined;
}

export function occupiedParking(w: World, car: Pick<Vehicle, 'spec' | 'vin' | 'trailer'> & { body: Pose }) {
  const { x, y } = car.body;
  const boxes = vehicleBoxes(car.spec, car.body, car.trailer);
  let found: ReturnType<typeof parkingFootprint>;
  parkingIndex(w).query(x, y, parkedLength(car.spec) + CURB_BAY_LENGTH, ({ id }) => {
    if (found) return;
    const placement = parkingFootprint(w,car.spec,id);
    if (!placement) return;
    for (const i of placement.spaces) {
      const claim = i === undefined ? undefined : w.registry.atSlot('parking:' + i);
      if (claim && claim.vin !== car.vin) return;
    }
    const count = placement.spaces.length;
    const spot = w.city.parking[id];
    const curb = spot.lot === undefined;
    const offset = (parkedLength(car.spec)-car.spec.length)/2;
    const cx = placement.x-offset*Math.cos(placement.angle), cy = placement.y-offset*Math.sin(placement.angle);
    const c = Math.cos(spot.angle), s = Math.sin(spot.angle);
    const longBay = impoundAt(w.city,spot.lot)?.longBays.find(b => b.spaces[0] === id);
    const depth = longBay?.width ?? (curb ? CURB_BAY_LENGTH*count : BAY_DEPTH);
    const width = longBay?.length ?? (curb ? (count>1 ? pairedCurbWidth : PARK_W) : BAY_WIDTH*count);
    for (const box of boxes) {
      const dx=box.x-cx, dy=box.y-cy, yaw=box.angle-spot.angle;
      const cos=Math.abs(Math.cos(yaw)), sin=Math.abs(Math.sin(yaw));
      if (Math.abs(dx*c+dy*s)+cos*box.hl+sin*box.hw > depth/2+0.05 ||
          Math.abs(dy*c-dx*s)+sin*box.hl+cos*box.hw > width/2+0.05) return;
      if (curb && restrictedCurb(w.map,box.x,box.y,2*(cos*box.hl+sin*box.hw))) return;
    }
    found = placement;
  });
  return found;
}

const END_CLEARANCE = 0.35, SIDE_CLEARANCE = 0.15;

function parkingBoxes(spec: VehicleSpec, pose: Pose, trailerAngle: number) {
  const boxes = vehicleBoxes(spec, pose, trailerAngle);
  for (const box of boxes) { box.hl += END_CLEARANCE; box.hw += SIDE_CLEARANCE; }
  return boxes;
}

export function parkingFits(w: World, spec: VehicleSpec, pose: Pose, self?: { vin: string }, loader?: { vin: string }, includeUnloaded = false, trailerAngle = pose.angle): boolean {
  const boxes = parkingBoxes(spec, pose, trailerAngle);
  const length = parkedLength(spec);
  for (const box of boxes) {
    if (w.statics.resolveObb({...box},box.hl,box.hw)) return false;
  }
  for (const other of w.vehicles.values()) {
    if (other.body.alt > 2) continue;
    // Reject distant cars before building their oriented boxes. A reserved
    // target can still be nearby even if the vehicle itself is across town.
    const reach = (length + parkedLength(other.spec) + 4) * 1.5;
    for (let i = 0; i < 2; i++) {
      const at = i === 0 ? other.body : other.parkingTarget;
      if (!at || Math.abs(at.x-pose.x)+Math.abs(at.y-pose.y) > reach) continue;
      if (other.vin === self?.vin || other.vin === loader?.vin) break;
      const obstacles = vehicleBoxes(other.spec, at, at === other.body ? other.trailer : at.angle);
      for (const a of boxes) for (const b of obstacles) if (obbVsObb(a, b)) return false;
    }
  }
  // A garage request can arrive before nearby parked vehicles stream into the room.
  if (includeUnloaded) {
    for (const r of w.registry.registrations()) {
      if (r.stored || r.vin === self?.vin || r.vin === loader?.vin || w.registry.liveVehicle(r.vin)) continue;
      const other = VEHICLES.find(v => v.id === r.model);
      if (!other || Math.hypot(r.at.x - pose.x, r.at.y - pose.y) > parkedLength(spec) + parkedLength(other) + 2) continue;
      const obstacles = vehicleBoxes(other, { ...r.at, angle: r.angle });
      if (boxes.some(a => obstacles.some(b => obbVsObb(a, b)))) return false;
    }
  }
  return true;
}

// Most drivers straighten their wheels. A few keep a small amount of their approach angle.
export function parkedAngle(vin: string, incoming: number, bay: number): number {
  const relaxed = parseInt(vin.slice(0, 8), 16) % 8 === 0;
  return bay + (relaxed ? Math.max(-0.05, Math.min(0.05, angleDiff(bay, incoming))) : 0);
}

// A conservative distance from the tractor center to any corner, even with
// the trailer swung sideways. Used only to discard objects outside the sweep.
function cornerReach(spec: VehicleSpec): number {
  const cab = (spec.length + spec.width) / 2;
  return spec.trailer ? Math.max(cab, Math.abs(hitchOffset(spec)) + spec.trailer.length + spec.trailer.width / 2) : cab;
}

// A curb decision can try several nearby bays. Collect live claims and
// potential obstructions once for this decision, including targets belonging
// to cars whose bodies are still across town.
function curbTraffic(w: World, v: Vehicle) {
  const local: Vehicle[] = [], claims = new Set<number>();
  const radius = CURB_APPROACH_RADIUS + cornerReach(v.spec) + END_CLEARANCE + SIDE_CLEARANCE;
  for (const other of w.vehicles.values()) {
    if (other === v) continue;
    const target = other.parkingTarget;
    if (target && other.vin === v.vin) continue;
    if (target?.index !== undefined) claims.add(target.index);
    if (target?.spaces) for (const i of target.spaces) claims.add(i);
    if (other.body.alt > 2) continue;
    const reach = radius + cornerReach(other.spec);
    if ((Math.abs(other.body.x-v.body.x) <= reach && Math.abs(other.body.y-v.body.y) <= reach) ||
        (target && Math.abs(target.x-v.body.x) <= reach && Math.abs(target.y-v.body.y) <= reach)) local.push(other);
  }
  return {local, claims};
}

function clearParkingApproach(w: World, v: Vehicle, pose: Pose, local: Vehicle[]): boolean {
  const b = v.body, dx = pose.x - b.x, dy = pose.y - b.y;
  const pad = cornerReach(v.spec) + END_CLEARANCE + SIDE_CLEARANCE;
  const x0 = Math.min(b.x, pose.x) - pad, x1 = Math.max(b.x, pose.x) + pad;
  const y0 = Math.min(b.y, pose.y) - pad, y1 = Math.max(b.y, pose.y) + pad;
  const walls: Box2[] = [], trunks: Circle2[] = [];
  w.statics.near(x0, y0, x1, y1, box => {
    if (box.h > 0 && box.x1 >= x0 && box.x0 <= x1 && box.y1 >= y0 && box.y0 <= y1) walls.push(box);
  }, c => {
    if (c.h > 0 && c.x + c.r >= x0 && c.x - c.r <= x1 && c.y + c.r >= y0 && c.y - c.r <= y1) trunks.push(c);
  });

  const obstacles: Obb[] = [];
  const addObstacle = (other: Vehicle, at: Pose, trailerAngle: number, reach: number) => {
    if (at.x + reach < x0 || at.x - reach > x1 || at.y + reach < y0 || at.y - reach > y1 || other.vin === v.vin) return;
    for (const box of vehicleBoxes(other.spec, at, trailerAngle)) obstacles.push(box);
  };
  for (const other of local) {
    const reach = cornerReach(other.spec);
    addObstacle(other, other.body, other.trailer, reach);
    if (other.parkingTarget) addObstacle(other, other.parkingTarget, other.parkingTarget.angle, reach);
  }
  if (!walls.length && !trunks.length && !obstacles.length) return true;

  const distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(distance));
  const turn = angleDiff(b.angle, Math.atan2(dy, dx));
  const boxes = parkingBoxes(v.spec, b, b.angle);
  const hitch = hitchOffset(v.spec);
  // Once aligned, consecutive footprints overlap lengthwise. Their union is
  // one longer box for each body. Keep the rotating entry and final bay pose.
  const stride = distance / steps;
  const aligned = boxes.every(box => 2 * box.hl >= stride) ? Math.ceil(steps / 3) : steps;
  for (let i = 1; i <= steps; i++) {
    let t = i / steps, extraHalfLength = 0;
    if (i === aligned && i < steps - 1) {
      const last = steps - 1;
      t = (i + last) / (2 * steps);
      extraHalfLength = (last - i) * stride / 2;
      i = last;
    }
    const angle = i === steps ? pose.angle : b.angle + turn * Math.min(1, 3 * t);
    const x = b.x + dx * t, y = b.y + dy * t, c = Math.cos(angle), s = Math.sin(angle);
    const [cab, trailer] = boxes;
    cab.x = x; cab.y = y; cab.angle = angle;
    if (trailer && v.spec.trailer) {
      const halfLength = v.spec.trailer.length / 2;
      trailer.x = x - hitch*c - halfLength*c;
      trailer.y = y - hitch*s - halfLength*s;
      trailer.angle = angle;
    }
    for (const box of boxes) {
      const halfLength = box.hl;
      box.hl = halfLength + extraHalfLength;
      // Reject distant objects using the current footprint, including the
      // length of the merged straight section, before exact overlap tests.
      const rx = Math.abs(c) * box.hl + Math.abs(s) * box.hw;
      const ry = Math.abs(s) * box.hl + Math.abs(c) * box.hw;
      const left = box.x - rx, right = box.x + rx, top = box.y - ry, bottom = box.y + ry;
      for (const wall of walls) if (wall.x1 >= left && wall.x0 <= right && wall.y1 >= top && wall.y0 <= bottom &&
        obbVsAabb(box.x, box.y, c, s, box.hl, box.hw, wall)) return false;
      for (const trunk of trunks) if (trunk.x + trunk.r >= left && trunk.x - trunk.r <= right &&
        trunk.y + trunk.r >= top && trunk.y - trunk.r <= bottom && obbVsCircle(box.x, box.y, c, s, box.hl, box.hw, trunk)) return false;
      for (const obstacle of obstacles) {
        const reach = obstacle.hl + obstacle.hw;
        if (Math.abs(obstacle.x - box.x) <= rx + reach && Math.abs(obstacle.y - box.y) <= ry + reach &&
            boxesOverlap(box, obstacle)) return false;
      }
      box.hl = halfLength;
    }
  }
  return true;
}

// Drivers begin their final approach within 55 m of the destination. A displaced
// driver must reacquire a nearby bay before steering back toward a stale claim.
export const CURB_APPROACH_RADIUS = 55;
const missedCurbs = new WeakMap<Vehicle, { lot: number; goalX: number; goalY: number; x: number; y: number; angle: number; retry: number }>();

// Keep only the next bay, never a prior tick's clearance or live claims.
const pendingCurbs = new WeakMap<Vehicle, { goal: Destination; next: CurbSpot; time: number }>();
const CURB_SLICE_MS = 0.35, CURB_CANDIDATES = 2;

export function cruisingCurb(w: World, v: Vehicle, goal: Destination) {
  const b = v.body, miss = missedCurbs.get(v);
  if (!v.parkingTarget && miss && miss.lot === goal.lot && miss.goalX === goal.pullOver.x && miss.goalY === goal.pullOver.y &&
      w.time < miss.retry && Math.hypot(b.x - miss.x, b.y - miss.y) < 0.75 && Math.abs(angleDiff(b.angle, miss.angle)) < 0.08) return;
  const pending = pendingCurbs.get(v);
  // A second request in this tick cannot consume another slice.
  if (!v.parkingTarget && pending?.goal === goal && pending.time === w.time) return;
  pendingCurbs.delete(v);
  const resume = !v.parkingTarget && pending?.goal === goal && w.time < pending.time + 0.25 ? pending.next : undefined;
  const spot = chooseCurb(w, v, goal, aiNow() + CURB_SLICE_MS, resume);
  if (pendingCurbs.has(v)) return; // Continue next tick without the failed-search cooldown.
  if (spot) missedCurbs.delete(v);
  else missedCurbs.set(v, { lot: goal.lot, goalX: goal.pullOver.x, goalY: goal.pullOver.y, x: b.x, y: b.y,
    angle: b.angle, retry: w.time + (5 + v.id % 3) / 30 });
  return spot;
}

export function chooseCurb(w: World, v: Vehicle, goal: Destination, deadline = Infinity, resume?: CurbSpot) {
  const b = v.body;
  const current = v.parkingTarget;
  let traffic: ReturnType<typeof curbTraffic> | undefined;
  let blocked: Pose | undefined;
  if (current?.lot === goal.lot && Math.hypot(current.x - b.x, current.y - b.y) <= CURB_APPROACH_RADIUS) {
    traffic = curbTraffic(w, v);
    if (clearParkingApproach(w, v, current, traffic.local)) return current;
    blocked = current;
  }
  const { seg } = w.map.nearestSegment(b.x, b.y);
  if (!seg.parking) return;
  let spots = curbByStreet.get(seg);
  if (!spots) {
    spots = curbSpots([seg], w.city.nodes);
    curbByStreet.set(seg, spots);
  }
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const candidates = spots.filter(spot => {
    const dx = spot.x - b.x, dy = spot.y - b.y;
    const ahead = dx * c + dy * s;
    return ahead > 4 && ahead < 22 && Math.abs(angleDiff(b.angle, spot.angle)) < 0.7;
  });
  const distance = (p: Pose) => (p.x - goal.pullOver.x) ** 2 + (p.y - goal.pullOver.y) ** 2;
  candidates.sort((a, b) => distance(a) - distance(b));
  // Refilter after movement. If the next bay is behind us, start from the new best.
  const first = resume ? Math.max(0, candidates.indexOf(resume)) : 0;
  for (let i = first; i < candidates.length; i++) {
    const spot = candidates[i];
    if (i > first && deadline !== Infinity && (i-first >= CURB_CANDIDATES || aiNow() >= deadline)) {
      pendingCurbs.set(v, { goal, next: spot, time: w.time });
      return;
    }
    const indices = spot.indexByLength ??= new Map<number, number>();
    let index = indices.get(v.spec.length);
    if (index === undefined) {
      index = restrictedCurb(w.map, spot.x, spot.y, v.spec.length) ? -1 : (w.registry.parkingIndex(spot.x, spot.y) ?? -1);
      indices.set(v.spec.length, index);
    }
    if (index < 0) continue;
    traffic ??= curbTraffic(w, v);
    const pose = w.registry.availableParking(v.spec, index, v.vin, traffic.claims);
    // Retrying the rejected reservation in this same decision would repeat
    // the entire swept collision test against exactly the same obstacles.
    if (pose && blocked && pose.x === blocked.x && pose.y === blocked.y && pose.angle === blocked.angle) continue;
    if (pose && Math.hypot(pose.x - b.x, pose.y - b.y) <= CURB_APPROACH_RADIUS && clearParkingApproach(w,v,pose,traffic.local)) return {...pose,lot:goal.lot};
  }
}
