import { outward,survey,side,station } from '../../../shared/world/roadSurface';
import {closedRoad,head as floodHead} from '../../../shared/world/flood';
import { courtAt } from '../../../shared/world/garageBlock';
import { manoeuvre } from './wreckerManoeuvre';
import { wheelLiftLength } from './wheelLift';
import { followTowPass, towPass } from './towPass';
// NPC driving: lane-following traffic with lights, and routed/direct pursuit driving.
import { playerBlocksLane } from './roadObstruction';
import { planJunctionPass } from './junctionPass';
import { feederRoute } from '../../../shared/world/busRoute';
import { brakeTurnClear, interruptLotArrival, bypassClear, turnToPickup, straightenFlatbed, clearTowRoad, resetTowRecovery, clearFlatbedSide, reserveTowCorner, yieldToFlatbed, parkingGoal, enterLot, leaveParking, recovering, yieldToTurn, resolveStandoff, yieldingForDetour, startDetour } from './manoeuvres';
import { cruisingCurb, CURB_APPROACH_RADIUS } from './parking';
import type { Destination } from './commute';
import { angleDiff, clamp } from '../../../shared/math';
import { obbVsObb } from '../../../shared/sim/dynamic';
import { flies } from '../../../shared/sim/kinds';
import { gaitTurnRate } from '../../../shared/sim/mount';
import { backingSteer, forwardSpeed, rollingYawRate, stepVehicle } from '../../../shared/sim/physics';
import { snowCaution } from '../../../shared/sim/snow';
import { LANE_W, type RoadNode, type Segment } from '../../../shared/world/cityTypes';
import { groundOf } from '../../../shared/world/levels';
import { rayAabb } from '../../../shared/world/shapes';
import { hasStopSign, lightState } from '../../../shared/world/traffic';
import type { DriveState, Ped, Vehicle } from '../entities';
import type { World } from '../world';
import { SpatialHash } from '../spatial';
import { commitJunction, exitClear, mayEnter, nextJunction, obstructedTurn, occupiesRoad } from './junctions';
import { findRoute, laneOf, segBetween, type LanePoints } from './route';

export function newDrive(w: World, v: Vehicle): DriveState {
  const { seg } = w.map.nearestSegment(v.body.x, v.body.y);
  const c = Math.cos(v.body.angle), s = Math.sin(v.body.angle);
  const dir: 1 | -1 = (seg.ux!==undefined?seg.ux*c+seg.uy!*s:seg.axis === 'h' ? c : s) >= 0 ? 1 : -1;
  const P = groundOf(v.body.x, v.body.y);
  const offset = dir * (seg.ux!==undefined?seg.ux*(P.y-seg.y0)-seg.uy!*(P.x-seg.x0):seg.axis === 'h' ? P.y - seg.y0 : seg.x0 - P.x);
  const lane = clamp(Math.floor(offset / LANE_W), 0, seg.lanes - 1);
  const L = laneOf(w, seg, dir, lane);
  // Keep the same fields as traffic stops, merges and clears a blockage.
  return { curbBlocker: undefined, borrowedLane: undefined, junctionWait: 0,
    patrolTarget: undefined, sampledAt: undefined, stoppedSince: undefined, blocker: undefined,
    lastTrafficStop: undefined, lastPass: undefined, merging: seg.parking && offset > seg.lanes * LANE_W, pts: [{ x: L.ex, y: L.ey, stop: L.to.id, hx:L.hx,hy:L.hy,lanes: seg.lanes, axis: seg.axis }], seg: seg.id, dir, lane, route: [], routeT: 0, stuckT: 0, reverseT: 0, honkT: 0, blockT: 0, passing: 0, bypassT: 0, yieldT: 0, pullT: 0, why: '' };
}

/** Pulling over for a siren: how far right of the lane line to aim (m), and how long to crawl
 *  across (s) before stopping. */
const PULL_OVER = 2.4;
const PULL_TIME = 3.0;

/** Vehicles with their siren on this tick (worked out once per tick per world). */
const sirenCache = new WeakMap<World, { t: number; list: Vehicle[] }>();
function sirens(w: World): Vehicle[] {
  let c = sirenCache.get(w);
  if (!c || c.t !== w.time) {
    c = { t: w.time, list: [] };
    for (const o of w.vehicles.values()) if (o.siren && !o.wrecked && occupiesRoad(o)) c.list.push(o);
    sirenCache.set(w, c);
  }
  return c.list;
}

/** Is an emergency vehicle with its siren on coming our way: up behind us, or toward us in our road
 *  (whoever drives it, player or not)? One right beside us counts too. Cross streets don't. */
export function sirenApproaching(w: World, v: Vehicle): boolean {
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  for (const o of sirens(w)) {
    if (o === v) continue;
    const rx = o.body.x - b.x, ry = o.body.y - b.y;
    const d = Math.hypot(rx, ry);
    if (d > 45) continue;
    if (d < 10) return true;
    const f = rx * c + ry * s, l = -rx * s + ry * c;
    if (Math.abs(l) > 9) continue; // on another street
    const same = Math.cos(o.body.angle) * c + Math.sin(o.body.angle) * s;
    if (f < 0 && same > 0.5) return true; // coming up behind
    if (f > 0 && same < -0.5 && forwardSpeed(o.body) > 1) return true; // oncoming
  }
  return false;
}

// A tangent quarter ellipse joins perpendicular lanes even when the roads
// have different widths. The controller can preview past its exit on the straight.
function cornerPoint(entry: LanePoints, exit: LanePoints, t: number) {
  const cx = entry.hx ? exit.sx : entry.ex;
  const cy = entry.hy ? exit.sy : entry.ey;
  const a = Math.sin(t * Math.PI / 2), b = 1 - Math.cos(t * Math.PI / 2);
  return {x: entry.ex + (cx-entry.ex)*a + (exit.sx-cx)*b,
    y: entry.ey + (cy-entry.ey)*a + (exit.sy-cy)*b};
}

function cornerPoints(entry: LanePoints, exit: LanePoints) {
  return Array.from({length: 9}, (_, i) => cornerPoint(entry, exit, i/8));
}

// One extension can request several corners. Consume the original search
// until a forced turn, a new destination or a change in road closures.
const guidance = new WeakMap<DriveState, { path: number[]; at: number; water: number }>();
function nextRoad(w: World, d: DriveState, from: number, to: number) {
  const water = floodHead(w.city);
  let plan = guidance.get(d);
  if (!plan || plan.water !== water || plan.path[plan.at] !== from || plan.path.at(-1) !== to) {
    plan = {path: findRoute(w, from, to), at: 0, water};
    guidance.set(d, plan);
  }
  const next = plan.path[++plan.at];
  return next === undefined ? undefined : segBetween(w, from, next)?.id;
}

/** Appends the next lane (and the turn into it) to the traffic polyline. */
function extend(w: World, d: DriveState, goal?: Destination, avoidExit?: number): void {
  const seg = w.city.segs[d.seg];
  const cur = laneOf(w, seg, d.dir, d.lane);
  const node = cur.to;
  // Not back the way we came (unless it's a dead end).
  let options = node.segs.filter((s) => s !== seg.id);
  if (!options.length) options = [seg.id];
  if(floodHead(w.city)){
    const dry=options.filter(id=>!closedRoad(w.city,w.city.segs[id]));
    if(dry.length)options=dry;
    else if(!closedRoad(w.city,seg))options=[seg.id];
  }
  const every = options;
  // Straight on is likeliest.
  // Choose a turn that can be made from this lane. If the road ends, use
  // the available exit instead of inventing a turn across a through lane.
  const straight=(id:number)=>{
    const u=outward(w.city.segs[id],node);
    return u.x*cur.hx+u.y*cur.hy>.87;
  };
  if (seg.lanes > 1) {
    const legal = options.filter(id => {
      const next = w.city.segs[id];
      if (straight(id)) return true;
      const outgoing = laneOf(w, next, next.a === node.id ? 1 : -1, 0);
      const right = cur.hx * outgoing.hy - cur.hy * outgoing.hx > 0;
      return right ? d.lane === seg.lanes - 1 : d.lane === 0;
    });
    if (legal.length) options = legal;
  }
  if (options.length > 1 && avoidExit !== undefined) options = options.filter(id => id !== avoidExit);
  // Straight on likeliest; seldom down a back alley (world/alleys.ts).
  const weights = options.map((s) => (w.city.segs[s].alley ? 0.06 : straight(s) ? 2.2 : 1));
  let r = w.rng.next() * weights.reduce((a, b) => a + b, 0);
  let pick = options[0];
  for (let k = 0; k < options.length; k++) { r -= weights[k]; if (r <= 0) { pick = options[k]; break; } }
  if (goal || d.patrolTarget) {
    // Prefer a legal exit leading toward the destination. Only plan when extending the lane path.
    const frontage = goal ? goal.parkingStreet ?? goal.street : w.map.nearestSegment(d.patrolTarget!.x,d.patrolTarget!.y).seg;
    const point = goal?.pullOver ?? d.patrolTarget!;
    const positive = frontage.ux!==undefined?(point.y-frontage.y0)*frontage.ux-(point.x-frontage.x0)*frontage.uy!>0:frontage.axis === 'h' ? point.y > frontage.y0 : point.x < frontage.x0;
    const target = w.city.nodes[positive ? frontage.a : frontage.b];
    const desired = nextRoad(w, d, node.id, target.id) ?? frontage.id;
    // Heading somewhere in particular (a valet, a service car): the turn it needs from either lane,
    // or a U-turn at the junction when it's going the wrong way, or it carries on past its street,
    // block after block.
    if (desired !== undefined && (options.includes(desired) || (!goal && (every.includes(desired) || desired === seg.id)))) pick = desired;
    else {
      let best = Infinity;
      for (const id of options) {
        const s = w.city.segs[id];
        const end = w.city.nodes[s.a === node.id ? s.b : s.a];
        const score = Math.abs(end.x - target.x) + Math.abs(end.y - target.y);
        if (score < best) { best = score; pick = id; }
      }
    }
  }
  if (d.serviceRoads) {
    const i = d.serviceRoads.indexOf(seg.id);
    const road = d.serviceRoads[(i + 1) % d.serviceRoads.length];
    if (node.segs.includes(road)) pick = road;
  }
  const next = w.city.segs[pick];
  const ndir: 1 | -1 = next.a === node.id ? 1 : -1;
  const probe = laneOf(w, next, ndir, 0);
  const cross = cur.hx * probe.hy - cur.hy * probe.hx;
  const nlane = d.laneFor?.seg === next.id ? Math.min(d.laneFor.lane, next.lanes - 1)
    : cross > 0.5 ? next.lanes - 1 : cross < -0.5 ? 0 : Math.min(d.lane, next.lanes - 1);
  const L = laneOf(w, next, ndir, nlane);
  // Straight connections and dead-end U-turns use a quadratic control point.
  let cx: number, cy: number;
  if (next.id === seg.id) { cx = node.x + cur.hx * 4; cy = node.y + cur.hy * 4; }
  else { cx = (cur.ex + L.sx) / 2; cy = (cur.ey + L.sy) / 2; }
  // Tangents intersect at the control point of the offset turning path.
  if((seg.ux!==undefined||next.ux!==undefined)&&Math.abs(cross)>.01){
    const dx=L.sx-cur.ex,dy=L.sy-cur.ey;
    const a=(dx*L.hy-dy*L.hx)/cross,b=(cur.hx*dy-cur.hy*dx)/cross;
    if(a>0&&b>0&&Math.max(a,b)<Math.hypot(dx,dy)*1.5){
      cx=cur.ex+a*cur.hx;cy=cur.ey+a*cur.hy;
    }
  }
  const turn = !straight(next.id);
  // Sample a quarter ellipse tangent to both lane centers. The approach
  // and exit can have different radii where the streets have different widths.
  const link=seg.ux!==undefined?seg:next;
  const road=w.city.geography?.valley&&link.ux!==undefined?survey(w.city).roads.get(link.id):undefined;
  const joint=road&&(link.a===node.id?road.start:road.end);
  if(road&&joint?.transition){
    const dir=link===seg?d.dir:ndir;
    const rows=dir===1?road.rows:[...road.rows].reverse();
    const lane=link===seg?nlane:d.lane;
    for(const row of rows){
      const t=(link.a===node.id?row.at:road.length-row.at)/joint.run;
      if(t<=0||t>=1)continue;
      const blend=1-t*t*(3-2*t);
      d.pts.push(side(row,dir*(.5+lane*blend)*LANE_W));
    }
  }else for (const t of [1 / 3, 2 / 3]) {
    if (seg.axis !== next.axis && seg.ux===undefined && next.ux===undefined) {
      d.pts.push(cornerPoint(cur, L, t));
      continue;
    }
    const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
    d.pts.push({ x: a * cur.ex + b * cx + c * L.sx, y: a * cur.ey + b * cy + c * L.sy, axis: turn ? undefined : seg.axis });
  }
  d.pts.push({ x: L.sx, y: L.sy, axis: turn ? undefined : seg.axis });
  d.pts.push({ x: L.ex, y: L.ey, stop: L.to.id, hx:L.hx,hy:L.hy,lanes: next.lanes, axis: next.axis });
  d.seg = next.id; d.dir = ndir; d.lane = nlane;
}

function laneAim(P: { x: number; y: number }, d: Pick<DriveState, 'pts'>, look: number) {
  const pt = d.pts[0];
  let tx = pt.x, ty = pt.y;
  const d0 = Math.hypot(pt.x - P.x, pt.y - P.y);
  if (pt.stop !== undefined && d0 > look) {
    // Track the lane center a few meters ahead, even when the stop line is a block away.
    if(pt.hx && pt.hy){
      const back=(tx-P.x)*pt.hx+(ty-P.y)*pt.hy-look;
      tx-=pt.hx*back;ty-=pt.hy*back;
    }else if (pt.axis === 'h') tx = P.x + Math.sign(pt.x - P.x) * look;
    else ty = P.y + Math.sign(pt.y - P.y) * look;
  } else if (d0 < look && d.pts[1]) {
    let left = look - d0;
    for (let i = 1; i < d.pts.length; i++) {
      const n = d.pts[i];
      const len = Math.hypot(n.x - tx, n.y - ty);
      const t = Math.min(1, left / (len || 1));
      tx += (n.x - tx) * t; ty += (n.y - ty) * t;
      left -= len;
      if (left <= 0 || n.stop !== undefined) break;
    }
  }
  return { x: tx, y: ty };
}

// Prepare a driver's short preview once for all the vehicles near that path.
interface LaneSegment { x: number; y: number; dx: number; dy: number; length: number; walked: number }
const previews = new WeakMap<Vehicle, { segments: LaneSegment[]; count: number }>();

function lanePreview(v: Vehicle, points: readonly { x: number; y: number }[], look: number, lead?: { x: number; y: number }) {
  // Clearance consumes this scratch space synchronously before the next decision.
  let preview = previews.get(v);
  if (!preview) previews.set(v, preview = { segments: [], count: 0 });
  preview.count = 0;
  let { x, y } = groundOf(v.body.x, v.body.y);
  let walked = 0;
  for (let j = lead ? -1 : 0; j < points.length; j++) {
    const pt = j < 0 ? lead! : points[j];
    const dx = pt.x-x, dy = pt.y-y, length = Math.hypot(dx,dy);
    if (length < 0.01) continue;
    const i = preview.count++, seg = preview.segments[i];
    if (!seg) preview.segments.push({ x, y, dx, dy, length, walked });
    else { seg.x = x; seg.y = y; seg.dx = dx; seg.dy = dy; seg.length = length; seg.walked = walked; }
    walked += length;
    if (walked > look) break;
    x = pt.x; y = pt.y;
  }
  return preview;
}

/** Follow the upcoming bend when looking for traffic. Projecting a straight line
 * from the hood mid-turn can mistake a parked car on the far curb for a line of traffic. */
function laneGap(v: Vehicle, o: Vehicle, preview: ReturnType<typeof lanePreview>, nose = 0): number {
  let c = 0, s = 0;
  const hl = o.spec.length / 2 + 0.12 + nose, hw = o.spec.width / 2 + (v.spec.width / 2 + 0.12);
  let box: Parameters<typeof rayAabb>[4] | undefined;
  const obstacle = groundOf(o.body.x, o.body.y);
  for (let i = 0; i < preview.count; i++) {
    const { x, y, dx, dy, length, walked } = preview.segments[i];
    const rx = x-obstacle.x, ry = y-obstacle.y;
    // Even a rotated obstacle fits inside this conservative square.
    const reach = hl + hw;
    if ((rx > reach && rx + dx > reach) || (rx < -reach && rx + dx < -reach) ||
        (ry > reach && ry + dy > reach) || (ry < -reach && ry + dy < -reach)) continue;
    // Most nearby cars miss every segment. Only rotate a candidate once
    // it passes the conservative bounds check.
    if (!box) {
      c = Math.cos(o.body.angle); s = Math.sin(o.body.angle);
      box = { x0: -hl, x1: hl, y0: -hw, y1: hw, h: 0 };
    }
    const ax = rx*c + ry*s, ay = -rx*s + ry*c;
    if (Math.abs(ax) <= hl && Math.abs(ay) <= hw && rx*dx + ry*dy < 0) return walked - v.spec.length / 2;
    const hit = rayAabb(ax, ay, dx*c + dy*s, -dx*s + dy*c, box);
    if (hit) return walked + length*hit.t - v.spec.length / 2;
  }
  return Infinity;
}

/**
 * Speed cap from whatever is in front of the vehicle. `still` = the nearest blocker is a parked,
 * empty or wrecked car (worth driving around); `ped` = someone standing in the road.
 */
function clearance(w: World, v: Vehicle, aggressive: boolean, keepGap = false, points?: readonly { x: number; y: number }[], ignore = 0, lead?: { x: number; y: number }): { blocker: number; cap: number; ped: boolean; still: boolean; stalled: boolean } {
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hl = v.spec.length / 2, hw = v.spec.width / 2;
  let blocker = 0, cap = Infinity, ped = false, still = false, stalled = false;
  const look = 14 + Math.abs(forwardSpeed(b)) * 1.1;
  let preview: ReturnType<typeof lanePreview> | undefined;
  w.vehiclesNear(b.x + c * look / 2, b.y + s * look / 2, look / 2 + 10, (o) => {
    if (cap === 0 || o === v || o.towedBy === v.id || !occupiesRoad(o)) return;
    if (o.id === ignore && Math.hypot(o.body.vx, o.body.vy) < 0.5) return;
    const heading = o.body.angle - b.angle;
    let gap: number;
    if (points) {
      preview ??= lanePreview(v, points, look, lead);
      // A turn can clip the nose at the opposing line before the center path
      // intersects it. Reserve the stopping margin along the waiting car too.
      const waiting = o.ctl.handbrake && o.seats[0] && Math.abs(Math.cos(heading)) < 0.7
        ? w.peds.get(o.seats[0])?.ai?.drive : undefined;
      const crossing = waiting?.why === 'junction' && waiting.blocker === v.id;
      gap = laneGap(v, o, preview, crossing ? 0.45 : 0);
    } else {
      const rx = o.body.x - b.x, ry = o.body.y - b.y;
      const f = rx*c + ry*s, l = -rx*s + ry*c;
      const cos = Math.abs(Math.cos(heading)), sin = Math.abs(Math.sin(heading));
      const halfLength = (o.spec.length*cos + o.spec.width*sin)/2;
      const halfWidth = (o.spec.width*cos + o.spec.length*sin)/2;
      if (f <= 0 || f > look + halfLength || Math.abs(l) > hw + halfWidth + 0.12) return;
      gap = f-hl-halfLength;
    }
    if (gap > look) return;
    const parallel = Math.cos(heading) > 0.7;
    const waiting = parallel && o.seats[0] ? w.peds.get(o.seats[0])?.ai?.drive : undefined;
    const recoveringLeader = parallel && !v.recoveryDriver && !!o.seats[0] &&
      (Math.abs(Math.sin(heading)) > 0.18 || waiting?.why === 'detour') &&
      Math.hypot(o.body.vx, o.body.vy) < 0.6;
    // Followers leave the reversing driver an extra three meters of room.
    const standstillGap = waiting?.why === 'making room for turn' ? 5 :
      recoveringLeader ? 4.5 : parallel && (!aggressive || keepGap) ? 2 : 0.45;
    const leadSpeed = Math.max(0, o.body.vx * c + o.body.vy * s);
    // Follow the leader at a time gap and brake early when closing on a line of traffic.
    const space = Math.max(0, gap - standstillGap);
    const cc = Math.min(space / 1.15, Math.sqrt(leadSpeed * leadSpeed + 8 * space));
    if (cc < cap) {
      blocker = o.id; cap = cc; ped = false;
      // Worth going around: parked/empty/wrecked cars, or a driven car stalled for no reason
      // (not one patiently waiting in line at a light or junction).
      still = Math.hypot(o.body.vx, o.body.vy) < 0.5 && (o.wrecked || o.burning >= 0 || !o.seats[0] || (w.peds.get(o.seats[0])?.player ? playerBlocksLane(w, o) : o.idleT > 8));
      // Someone sitting at the wheel in the road for no reason: the one car worth honking at.
      stalled = still && !!o.seats[0] && !o.wrecked && o.burning < 0;
    }
  });
  if (!aggressive) {
    w.pedsNear(b.x + c * 7, b.y + s * 7, 9, (o) => {
      // Only people actually in the road count; corner sidewalks don't stop traffic.
      if (o.vehicle || o.dead || !w.map.onRoad(o.body.x, o.body.y)) return;
      const rx = o.body.x - b.x, ry = o.body.y - b.y;
      const f = rx * c + ry * s, l = -rx * s + ry * c;
      if (f <= 0 || f > hl + 9 || Math.abs(l) > hw + 1) return;
      const pc = Math.max(0, (f - hl - 2.5) * 0.8);
      if (pc < cap) { cap = pc; blocker = o.id; ped = true; still = false; stalled = false; }
    });
  }
  return { blocker, cap, ped, still, stalled };
}

/** When turning past a stopped vehicle, the padded following corridor can overlap
 * its corner even though there is room for our wheels to straighten out. Check
 * the actual footprints a meter ahead before allowing a walking-speed creep. */
function canCreep(w: World, v: Vehicle, blocker: Vehicle): boolean {
  const b = v.body, dx = blocker.body.x - b.x, dy = blocker.body.y - b.y;
  const across = Math.abs(dy * Math.cos(b.angle) - dx * Math.sin(b.angle));
  if (across < (v.spec.width + blocker.spec.width) / 2 - 0.2) return false;

  let clear = true;
  w.vehiclesNear(b.x, b.y, v.spec.length / 2 + 12, o => {
    if (!clear || o === v || o.towedBy === v.id || !occupiesRoad(o)) return;
    const other = { x: o.body.x, y: o.body.y, angle: o.body.angle, hl: o.spec.length / 2, hw: o.spec.width / 2 };
    for (const distance of [0, 0.6, 1.2]) {
      const heading = b.angle;
      const probe = { x: b.x + distance * Math.cos(heading), y: b.y + distance * Math.sin(heading),
        angle: heading, hl: v.spec.length / 2 + 0.12, hw: v.spec.width / 2 + 0.12 };
      if (!w.map.onRoad(probe.x + probe.hl * Math.cos(heading) - probe.hw * Math.sin(heading), probe.y + probe.hl * Math.sin(heading) + probe.hw * Math.cos(heading)) ||
          !w.map.onRoad(probe.x + probe.hl * Math.cos(heading) + probe.hw * Math.sin(heading), probe.y + probe.hl * Math.sin(heading) - probe.hw * Math.cos(heading)) ||
          obbVsObb(probe, other)) { clear = false; break; }
    }
  });
  return clear;
}

/** Is the lane to the left (oncoming side) free of traffic for an overtake? */
function laneClear(w: World, v: Vehicle): boolean {
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  // Center of the left lane, a bit ahead of us.
  const lx = b.x + s * 3.8 + c * 10, ly = b.y - c * 3.8 + s * 10;
  let ok = true;
  w.vehiclesNear(lx, ly, 26, (o) => {
    if (!ok || o === v || o.towedBy === v.id || !occupiesRoad(o)) return;
    const rx = o.body.x - b.x, ry = o.body.y - b.y;
    const f = rx * c + ry * s, l = -rx * s + ry * c;
    if (l < -6 || l > -1.5 || f < -6 || f > 32) return; // only the left lane, beside and ahead
    ok = false;
  });
  return ok && !w.statics.raycast(b.x, b.y, lx, ly, 1);
}

/** Traffic coming the other way in the left lane, further up than an overtake looks. It pulls over
 *  to its own curb for a siren: the very side an overtake would take. */
function oncomingAhead(w: World, v: Vehicle): boolean {
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  let seen = false;
  w.vehiclesNear(b.x + c * 35, b.y + s * 35, 40, (o) => {
    if (seen || o === v || !occupiesRoad(o)) return;
    const rx = o.body.x - b.x, ry = o.body.y - b.y;
    const f = rx * c + ry * s, l = -rx * s + ry * c;
    if (l < -7 || l > -0.5 || f < 0 || f > 70) return;
    if (Math.cos(o.body.angle - b.angle) < -0.5) seen = true;
  });
  return seen;
}

/** Is there a gap long enough to borrow the opposing lane and merge back in?
 * Work in road coordinates: a truck can be angled across the line during the pass. */
export function opposingLaneClear(w: World, v: Vehicle, obstacle: Vehicle, ax: number, ay: number,
  lane: { x: number; y: number }, ahead: number, reach: number): boolean {
  const end = Math.max(0, ahead + reach) + v.spec.length + 3;
  const seconds = 2 + end / 3;
  for (const other of w.vehicles.values()) {
    if (other === v || other === obstacle || other.towedBy === v.id) continue;
    const { x, y, angle, vx, vy } = other.body;
    const across = (x - lane.x) * ay - (y - lane.y) * ax;
    // The lane axes are cardinal. Even a broadside vehicle must be within
    // this strip to overlap it, regardless of its speed along the road.
    const extent = (other.spec.length + other.spec.width) / 2;
    if (across + extent < LANE_W / 2 || across - extent > 1.5 * LANE_W || !occupiesRoad(other)) continue;
    const along = (x - v.body.x) * ax + (y - v.body.y) * ay;
    const c = Math.cos(angle) * ax + Math.sin(angle) * ay;
    const s = Math.sin(angle) * ax - Math.cos(angle) * ay;
    const hl = (Math.abs(c) * other.spec.length + Math.abs(s) * other.spec.width) / 2;
    const hw = (Math.abs(s) * other.spec.length + Math.abs(c) * other.spec.width) / 2;
    if (across + hw < LANE_W / 2 || across - hw > 1.5 * LANE_W) continue;
    const future = along + (vx * ax + vy * ay) * seconds;
    if (Math.max(along, future) + hl > -v.spec.length / 2 - 1 && Math.min(along, future) - hl < end) {
      return false;
    }
  }
  return true;
}

/** Steers toward a ground point (world/levels.ts: measured over the map). */
function steerTo(v: Vehicle, tx: number, ty: number, speed: number, cruiseLane = false, turnDt?: number, followCurve = false): void {
  const b = v.body;
  const P = groundOf(b.x, b.y);
  const want = Math.atan2(ty - P.y, tx - P.x);
  let diff = angleDiff(b.angle, want);
  const vf = forwardSpeed(b);
  const backing = speed < 0;
  if (backing) diff = angleDiff(b.angle + Math.PI, want);
  // On a clear straight, account for the yaw already in progress. Ease off
  // the wheel as the nose comes into line, before it crosses the lane heading.
  const lead = cruiseLane ? clamp((vf - 3) / 4, 0, 1) * 0.18 : 0;
  let wantedSteer = clamp((diff - b.av * lead) * 2.4, -1, 1) * (backing ? -1 : 1);
  // Pure pursuit: ask for the yaw rate of the circle through the preview
  // point. The same curvature requires different steering at different speeds.
  if (followCurve && vf > 0.5 && Math.abs(diff) < Math.PI / 2) {
    const distance = Math.max(1, Math.hypot(tx - P.x, ty - P.y));
    const yaw = 2 * vf * Math.sin(diff) / distance;
    const maxYaw = rollingYawRate(v.spec, vf);
    wantedSteer = clamp(yaw / Math.max(0.1, maxYaw), -1, 1);
  }
  v.ctl.steer = turnDt === undefined ? wantedSteer :
    v.ctl.steer + clamp(wantedSteer - v.ctl.steer, -3 * turnDt, 3 * turnDt);
  if (speed >= 0 && speed < 0.25) speed = 0;
  const dv = speed - vf;
  if (speed === 0 && Math.abs(vf) < 0.6) { v.ctl.throttle = v.ctl.steer = 0; v.ctl.handbrake = true; return; }
  v.ctl.handbrake = false;
  // Coast through small speed overshoots. Real stops still brake down to a hold.
  if (speed > 0 && dv <= 0 && dv > -0.9) v.ctl.throttle = 0;
  else v.ctl.throttle = clamp(dv * (dv > 0 ? 0.45 : 0.5), -1, 1);
}

// Keep the chosen side until the noses and tails have passed. Otherwise the
// normal lane controller can steer straight back into the encounter.
interface Meeting { other: Vehicle; ax: number; ay: number; side: number; lastMoving: number; checkedAt: number }
const TURN_STEPS = 18;
const TURN_DT = 1 / 30;
const TURN_HORIZON = TURN_STEPS * TURN_DT;
const meetings = new WeakMap<Vehicle, Meeting>();
// During the decision pass vehicle controls change, but physics has not
// advanced. Only moving bodies can meet the oncoming speed test. Keep the
// normal hash for parking, collision, lane clearance and outside this pass.
const MEETING_SECONDS = 2.5;
const approaching = new WeakMap<World, SpatialHash<Vehicle>>();
let maxTravel = 0;
let decisionWorld: World | undefined;

export function beginTrafficDecisions(w: World): void {
  let index = approaching.get(w);
  if (!index) approaching.set(w, index = new SpatialHash());
  index.clear();
  let fastest2 = 0, widest = 0;
  for (const v of w.vehicles.values()) {
    const b = v.body;
    const speed2 = b.vx * b.vx + b.vy * b.vy;
    if (speed2 >= 1) {
      fastest2 = Math.max(fastest2, speed2);
      widest = Math.max(widest, v.spec.width);
      index.insert(v, b.x, b.y);
    }
  }
  maxTravel = Math.sqrt(fastest2) * MEETING_SECONDS + widest / 2;
  decisionWorld = w;
}

export function endTrafficDecisions(): void { decisionWorld = undefined; }

const positionOf = (v: Vehicle) => v.body;
function movingNear(w: World, v: Vehicle, visit: (o: Vehicle) => void): void {
  const { x, y, vx, vy } = v.body;
  if (decisionWorld !== w) return w.vehiclesNear(x, y, 100, visit);
  // At a predicted meeting the longitudinal gap is zero. Initial distance
  // cannot exceed both travel distances plus the allowed lateral gap. Use
  // speed magnitudes (including sideways motion) and retain the exact test.
  const reach = Math.min(100, maxTravel + Math.sqrt(vx * vx + vy * vy) * MEETING_SECONDS + v.spec.width / 2 + 0.25 + 1e-6);
  approaching.get(w)!.query(x, y, reach, visit, positionOf, reach * reach);
}

function avoidHeadOn(w: World, v: Vehicle, dt: number, turn?: DriveState): boolean {
  const b = v.body, ax = Math.cos(b.angle), ay = Math.sin(b.angle);
  let meeting = meetings.get(v);
  if (!meeting) {
    if (forwardSpeed(b) < 1) return false;
    let soonest = MEETING_SECONDS;
    const held = turnHolds.get(v);
    let candidates = 0;
    w.traceWork?.('oncoming');
    movingNear(w, v, other => {
      candidates++;
      // During a tight turn the straight-line meeting prediction can undo
      // a checked arc. Keep checking the yielding vehicle on that arc.
      if (held?.other === other && held.until >= w.time && Math.abs(b.av) > 1 && yieldingAtLine(w, other)) return;
      if (other === v || other.body.vx * other.body.vx + other.body.vy * other.body.vy < 1) return;
      const dx = other.body.x - b.x, dy = other.body.y - b.y;
      const vx = b.vx - other.body.vx, vy = b.vy - other.body.vy;
      const along = dx * ax + dy * ay, closing = vx * ax + vy * ay;
      if (along <= 0 || closing <= 1) return;
      const t = along / closing;
      if (t >= soonest || Math.abs((dy - t * vy) * ax - (dx - t * vx) * ay) >
          (v.spec.width + other.spec.width) / 2 + 0.25) return;
      if (!occupiesRoad(other) || forwardSpeed(other.body) < 1 || Math.cos(other.body.angle - b.angle) > -0.85) return;
      soonest = t;
      meeting = {other, ax, ay, checkedAt: w.time, lastMoving: w.time, side: b.y * ax - b.x * ay + (v.spec.width + other.spec.width) / 4 + 0.55};
    });
    w.traceWork?.('oncoming', candidates);
    if (!meeting) return false;
    meetings.set(v, meeting);
  }
  const {other, ax: hx, ay: hy, side} = meeting;
  const dx = other.body.x - b.x, dy = other.body.y - b.y;
  if (Math.hypot(other.body.vx, other.body.vy) > 0.6) meeting.lastMoving = w.time;
  // A driver can turn off at a junction before passing our original heading.
  // Release the dodge once the two bodies are clear and moving apart.
  const separating = dx * (other.body.vx - b.vx) + dy * (other.body.vy - b.vy) > 0;
  const clearDistance = (Math.hypot(v.spec.length, v.spec.width) +
    Math.hypot(other.spec.length, other.spec.width)) / 2 + 1;
  // The opponent can stop just as we reach it. Don't turn back across its
  // nose while passing. A distant or stalled pair still times out normally.
  const progress = b.vx * hx + b.vy * hy;
  // Don't revive an expired dodge after another controller (e.g. a
  // negotiated standoff) has taken over steering for several ticks.
  const passing = w.time - meeting.checkedAt <= 2 * dt && progress > 0.6 &&
    Math.hypot(dx, dy) < clearDistance + progress * 0.35;
  meeting.checkedAt = w.time;
  if ((separating && Math.hypot(dx, dy) > clearDistance) || (!passing && w.time - meeting.lastMoving > 2) || !w.vehicles.has(other.id) || !occupiesRoad(other) || dx * hx + dy * hy < -(v.spec.length + other.spec.length) / 2 ||
      Math.hypot(dx, dy) > 100 || Math.abs(dy * hx - dx * hy) > LANE_W * 1.5) {
    meetings.delete(v);
    return false;
  }
  if (turn) {
    // Brake on the planned arc while the conflicting car passes.
    const aim = laneAim(groundOf(b.x, b.y), turn, v.spec.length);
    steerTo(v, aim.x, aim.y, 0, false, dt, true);
    return true;
  }
  const offset = clamp(side - (b.y * hx - b.x * hy), -2, 2);
  let point = {x: b.x + 6 * hx - offset * hy, y: b.y + 6 * hy + offset * hx};
  // A dodge begun on a bend can point back across a stopped car's rear
  // quarter. Keep the entire passing line clear until our tail is past.
  if(Math.hypot(dx,dy)<clearDistance+4&&Math.hypot(other.body.vx,other.body.vy)<.6){
    const ux=-Math.cos(other.body.angle),uy=-Math.sin(other.body.angle);
    const gap=(v.spec.width+other.spec.width)/2+.85;
    const lateral=dx*uy-dy*ux;
    if(ux*ax+uy*ay>.8&&lateral>0&&lateral<gap+1){
      const shift=clamp(gap-lateral,0,1.6);
      point={x:b.x+6*ux-shift*uy,y:b.y+6*uy+shift*ux};
    }
  }
  const edge = v.spec.width / 2 + 0.2;
  const onRoad = [-edge, edge].every(k => w.map.onRoad(point.x - k * hy, point.y + k * hx));
  const hazards = clearance(w, v, false, true, [point]);
  steerTo(v, point.x, point.y, onRoad ? Math.min(5, hazards.cap) : 0, false, dt);
  return true;
}

// A sliding car can cover metres every tick without making progress.
// Track net rotation over a short interval, then acquire a reachable
// point ahead on the nearest lane instead of chasing the missed waypoint.
const loops=new WeakMap<Vehicle,{angle:number;turn:number;time:number;x:number;y:number;until:number}>();
function recoverLoop(w:World,v:Vehicle,d:DriveState,dt:number){
  if(!w.city.geography?.valley||v.recoveryDriver||v.trailer||v.spec.movement!=='wheels')return false;
  const b=v.body;
  let m=loops.get(v);
  if(!m){
    loops.set(v,{angle:b.angle,turn:0,time:w.time,x:b.x,y:b.y,until:0});
    return false;
  }
  if(m.until&&w.time>=m.until){
    loops.delete(v);Object.assign(d,newDrive(w,v));return false;
  }
  if(!m.until){
    m.turn+=angleDiff(m.angle,b.angle);m.angle=b.angle;
    if(Math.abs(m.turn)<Math.PI*1.55||Math.hypot(b.x-m.x,b.y-m.y)>18){
      if(w.time-m.time>9||Math.hypot(b.x-m.x,b.y-m.y)>18){
        m.time=w.time;m.x=b.x;m.y=b.y;m.turn=0;
      }
      return false;
    }
    m.until=w.time+5;
  }
  const near=w.map.nearestSegment(b.x,b.y),s=near.seg;
  const road=s.ux!==undefined?survey(w.city).roads.get(s.id):undefined;
  const len=Math.hypot(s.x1-s.x0,s.y1-s.y0);
  const ux=s.ux??(s.axis==='h'?1:0),uy=s.uy??(s.axis==='v'?1:0);
  const dir=ux*Math.cos(b.angle)+uy*Math.sin(b.angle)>=0?1:-1;
  const t=clamp(near.t+dir*14,Math.min(5,len*.3),Math.max(len-5,len*.7));
  const q=road?station(road,t):{x:s.x0+ux*t,y:s.y0+uy*t,nx:-uy,ny:ux};
  const x=q.x+q.nx*dir*1.8,y=q.y+q.ny*dir*1.8;
  const err=Math.abs(angleDiff(b.angle,Math.atan2(y-b.y,x-b.x)));
  if(near.d<=s.width/2&&err<.55){
    Object.assign(d,newDrive(w,v));loops.delete(v);return false;
  }
  const cap=clearance(w,v,false,true).cap;
  if(w.statics.raycast(b.x,b.y,x,y,1)||w.map.isWater(x,y)){
    Object.assign(d,newDrive(w,v));loops.delete(v);return false;
  }
  if(err>2.2&&Math.abs(forwardSpeed(b))<1&&!d.reverseT)d.reverseT=1.3;
  if(!unstick(w,v,d,Math.min(4,cap),dt))steerTo(v,x,y,Math.min(cap,err>1?2.6:5),false,dt,true);
  d.why='rejoining lane';
  return true;
}

/** Handles being wedged: back up with opposite lock for a moment. */
function unstick(w: World, v: Vehicle, d: DriveState, wanted: number, dt: number): boolean {
  if (d.reverseT > 0) {
    d.reverseT -= dt;
    const c = Math.cos(v.body.angle), s = Math.sin(v.body.angle);
    const rear = v.spec.length / 2 + 2;
    let clear = true;
    w.vehiclesNear(v.body.x - rear * c, v.body.y - rear * s, rear + 7, o => {
      if (o === v || o.towedBy === v.id || !occupiesRoad(o)) return;
      const dx = o.body.x - v.body.x, dy = o.body.y - v.body.y;
      const along = -(dx * c + dy * s), across = Math.abs(-dx * s + dy * c);
      if (along > 0 && along < rear + o.spec.length / 2 && across < (v.spec.width + o.spec.width) / 2 + 0.6) clear = false;
    });
    w.pedsNear(v.body.x - rear * c, v.body.y - rear * s, rear + 2, p => {
      const dx = p.body.x - v.body.x, dy = p.body.y - v.body.y;
      if (!p.vehicle && !p.dead && dx * c + dy * s < 0 && Math.abs(dx * s - dy * c) < v.spec.width / 2 + 0.7) clear = false;
    });
    if (!clear) { v.ctl.throttle = 0; v.ctl.handbrake = true; return true; }
    v.ctl.throttle = -0.8;
    // A rig backs its trailer straight, steering for it (a trailer folds if left alone).
    if (v.spec.trailer) {
      const speed = Math.hypot(v.body.vx, v.body.vy);
      v.ctl.steer = backingSteer(v.body, v.spec, v.trailer, v.spec.gaits ? gaitTurnRate(v.spec, speed) : rollingYawRate(v.spec, speed));
    }
    // Hold the chosen lock through recovery; flipping it every tick cancels the turn.
    else if (d.reverseT + dt >= 1.3) v.ctl.steer = -v.ctl.steer || 0.6;
    v.ctl.handbrake = false;
    return true;
  }
  // How fast it's really going: pressed into a wall, a body can keep its speed while the wall puts
  // it back where it was every tick, so the ground it covered counts too.
  const last = lastAt.get(v), b = v.body;
  const covered = last && Math.abs(w.time - dt - last.t) < dt / 2 ? Math.hypot(b.x - last.x, b.y - last.y) / dt : Infinity;
  lastAt.set(v, { x: b.x, y: b.y, t: w.time });
  if (wanted > 2 && Math.min(Math.abs(forwardSpeed(b)), covered) < 0.6) d.stuckT += dt; else d.stuckT = 0;
  if (d.stuckT > 2.5) { d.stuckT = 0; d.reverseT = 1.3; }
  return false;
}
/** Where each driven vehicle was when last checked for being wedged, and when (unstick). */
const lastAt = new WeakMap<Vehicle, { x: number; y: number; t: number }>();

/** Red: stop. Yellow: stop if you comfortably can (≤ `decel` m/s² to the line: 4, less in the
 *  snow), otherwise go on through. Green (or an unsignaled junction): go. */
function mustStop(node: RoadNode, axis: 'h' | 'v', t: number, dist: number, vf: number, decel = 4): boolean {
  const st = lightState(node, axis, t);
  if (st === 2) return false;
  if (st === 0) return true;
  return dist - 1 > (vf * vf) / (2 * decel);
}

const signStops = new WeakMap<Vehicle, {node: RoadNode; since?: number; released: boolean}>();

// Count dwell only at the front of the line of traffic, with the bumper at the stop line.
function signHold(w: World, v: Vehicle, node: RoadNode, axis: 'h' | 'v', distance: number, tolerance = 1.1): boolean {
  if (!hasStopSign(node, axis)) return false;
  let stop = signStops.get(v);
  if (stop?.node !== node) {
    stop = {node, released: false};
    signStops.set(v, stop);
  }
  if (stop.released) return false;
  if (distance <= v.spec.length / 2 + tolerance && Math.hypot(v.body.vx, v.body.vy) < 0.2) {
    stop.since ??= w.time;
    if (w.time - stop.since >= 0.8) stop.released = true;
  } else delete stop.since;
  return !stop.released;
}

// Keep junction planning and its point-extension loop separate from steering.
// Updating the route can commit a turn or replace it entirely. In the latter
// case the driver holds the brakes until the next right-of-way check.
function advanceLane(w: World, v: Vehicle, p: Ped, d: DriveState, P: ReturnType<typeof groundOf>,
    dt: number, towCap: number, panic: boolean, goal?: Destination) {
  const b = v.body;
  while (d.pts.length < 5) extend(w, d, goal);
  const vf = forwardSpeed(b);
  // Snow or a wet road (sim/snow.ts): slower, and braking gentler and so sooner.
  // Dry roads need neither a surface lookup nor an adjustment.
  const care = v.surface ? snowCaution(v.spec, v.surface) : undefined;
  const brakeFactor = care?.brake ?? 1, speedFactor = care?.speed ?? 1;
  const amber = 4 * brakeFactor;
  const stop = d.pts[0];
  const stopDistance = Math.hypot(stop.x - P.x, stop.y - P.y);
  const lineDistance = stop.hx!==undefined&&stop.hy!==undefined?Math.abs((stop.x-P.x)*stop.hx+(stop.y-P.y)*stop.hy):stop.axis === 'h' ? Math.abs(stop.x - P.x) : Math.abs(stop.y - P.y);
  const atSign = !panic && stop.stop !== undefined && signHold(w, v, w.city.nodes[stop.stop], stop.axis!, lineDistance);
  const signalHold = stop.stop !== undefined && (stopDistance > 12 ||
    (!panic && mustStop(w.city.nodes[stop.stop], stop.axis!, w.time, stopDistance, vf, amber)));
  w.traceStep?.(p.id, 'Plan junction passage');
  const junctionPass = planJunctionPass(w, v, d, signalHold);
  const junction = nextJunction(w, d);
  const nearJunction = junction && Math.hypot(junction.at.x - P.x, junction.at.y - P.y) < 22;
  const crossing = junction?.at === d.pts[0] && (nearJunction || Number.isFinite(towCap))
    ? d.pts.slice(0, 1 + (d.pts[0].crossingPoints ?? 3)) : undefined;
  const pathBlocked = crossing && junction && Math.abs(vf) < 1 &&
    nearJunction && obstructedTurn(w,v,junction.node,crossing, false, 0.25, d);
  // Stop before entering when the truck needs the crossing or the first car length of the exit.
  let towBlocksExit = false;
  if (crossing && junction?.exit && Number.isFinite(towCap)) {
    const exit = junction.exit, node = junction.node;
    const horizontal = Math.abs(exit.x-node.x) > node.wv/2;
    const room = v.spec.length + 2;
    const beyond = {x: exit.x + (horizontal ? Math.sign(exit.x-node.x)*room : 0),
      y: exit.y + (horizontal ? 0 : Math.sign(exit.y-node.y)*room)};
    towBlocksExit = Number.isFinite(yieldToFlatbed(w, v, [...crossing, beyond]));
  }
  w.traceStep?.(p.id, 'Check junction priority');
  const blockedEntry = towBlocksExit || pathBlocked || junction && nearJunction
    && !mayEnter(w, v, junction.node, junction.axis, junction.exit, panic, crossing, d);
  if (blockedEntry && junction?.at === d.pts[0] && Math.abs(vf) < 0.6) {
    d.junctionWait = (d.junctionWait ?? 0) + dt;
    if (d.junctionWait >= 10 && junction.exit && (pathBlocked || !exitClear(w, v, junction.node, junction.exit))) {
      d.junctionWait = 0;
      // A van angled toward the curb may now be nearest the cross street.
      // Recover from its actual approach lane, as recorded by the stop point.
      const node = junction.node, horizontal = junction.axis === 'h';
      const dir = (horizontal ? node.x - junction.at.x : node.y - junction.at.y) > 0 ? 1 : -1;
      const incoming = node.segs.map(id => w.city.segs[id]).find(s => s.axis === junction.axis &&
        (dir === 1 ? s.b : s.a) === node.id);
      if (incoming) {
        const approach = newDrive(w, v);
        approach.seg = incoming.id;
        approach.dir = dir;
        const offset = dir * (horizontal ? junction.at.y - node.y : node.x - junction.at.x);
        approach.lane = clamp(Math.floor(offset / LANE_W), 0, incoming.lanes - 1);
        approach.pts = [d.pts[0]];
        approach.merging = false;
        approach.serviceRoads = d.serviceRoads;
        const blockedSeg = w.map.nearestSegment(junction.exit.x, junction.exit.y).seg.id;
        extend(w, approach, goal, blockedSeg);
        const alternate = nextJunction(w, approach);
        if (alternate?.exit && !obstructedTurn(w,v,junction.node,approach.pts.slice(0,4)) && exitClear(w, v, junction.node, alternate.exit)) {
          p.ai!.drive = approach;
          // Recheck the new turn's right of way on the next tick.
          v.ctl.throttle = 0; v.ctl.handbrake = true;
          return;
        }
      }
    }
  } else d.junctionWait = 0;
  w.traceStep?.(p.id, 'Track lane and signals');
  // Drop points we've reached or passed, except a stop line whose light still says stop: a car
  // waiting a few meters short of it must not lose it and roll through the red.
  for (let k = 0; k < 3 && d.pts.length; k++) {
    const pt = d.pts[0];
    const dx = pt.x - P.x, dy = pt.y - P.y;
    const dd = Math.hypot(dx, dy);
    const ahead = dx * Math.cos(b.angle) + dy * Math.sin(b.angle);
    // A stop line only counts as passed once you're clearly into the junction: a car stopped
    // at the line in a neighboring lane has the point beside it, not behind it.
    const passed = pt.stop !== undefined ? ahead < -2 && dd < 10 : ahead < 0 && dd < 10;
    if (pt === stop && atSign || pt === junction?.at && blockedEntry) break;
    if (!passed && pt.stop !== undefined && !panic && mustStop(w.city.nodes[pt.stop], pt.axis!, w.time, Math.max(0, ahead), vf, amber)) break;
    if (dd >= 2 + Math.abs(vf) * 0.12 && !passed) break;
    if (pt.stop !== undefined) { commitJunction(w, v, w.city.nodes[pt.stop]); signStops.delete(v); }
    d.pts.shift();
  }
  if (d.pts.length < 5) extend(w, d, goal);
  const laneCount = d.pts.find(pt => pt.stop !== undefined)?.lanes ?? 1;
  let target = (panic ? 18 : laneCount > 1 ? 16 : 11.5) * speedFactor;
  target = Math.min(target, v.spec.maxSpeed * 0.8, junctionPass ? 3.5 : Infinity, v.crawl ?? Infinity);
  // Slow for turns ahead.
  let pathDistance = 0, lastX = P.x, lastY = P.y;
  for (const pt of d.pts) {
    pathDistance += Math.hypot(pt.x - lastX, pt.y - lastY);
    if (pathDistance > 45) break;
    if (!pt.axis) {
      const bendSpeed = (v.spec.minTurnRadius ? 4 : 6) * speedFactor;
      target = Math.min(target, Math.sqrt(bendSpeed ** 2 + 6 * brakeFactor * Math.max(0, pathDistance - 6)));
      break;
    }
    lastX = pt.x; lastY = pt.y;
  }
  // Lights.
  let red = false;
  if (!panic) {
    let dist = 0, x = P.x, y = P.y;
    for (let i = 0; i < 4 && i < d.pts.length; i++) {
      const pt = d.pts[i];
      dist += Math.hypot(pt.x - x, pt.y - y);
      x = pt.x; y = pt.y;
      if (pt.stop === undefined) continue;
      const node = w.city.nodes[pt.stop];
      // Measure around the turn: a red signal on the next block is still far away.
      if ((atSign && pt.stop === stop.stop) || mustStop(node, pt.axis!, w.time, dist, vf, amber)) {
        // Brake to stop on the line (5 m/s² comfortable, less in the snow), then hold.
        target = Math.min(target, Math.sqrt(2 * 5 * brakeFactor * Math.max(0, dist - Math.max(1, v.spec.length / 2))));
        red = target < 2;
      }
      break;
    }
  }
  // Junction right-of-way (lights already handled): wait at the line if the box isn't ours.
  let yielding = false;
  if (junction && blockedEntry) {
    const distance = Math.hypot(junction.at.x - P.x, junction.at.y - P.y);
    target = Math.min(target, Math.sqrt(8 * brakeFactor * Math.max(0, distance - Math.max(2, v.spec.length / 2 + 0.5))));
    // Two turning drivers can sweep toward one another before their headings
    // are opposed enough for head-on avoidance. Check half a second ahead
    // along both arcs, using the midpoint heading for each displacement.
    const other = d.blocker && w.vehicles.get(d.blocker);
    if (other && target > 4 && Math.abs(b.av) > 0.5) {
      const o = other.body, speed = forwardSpeed(o);
      if (speed > 1 && b.av * o.av < 0) {
        const a1 = b.angle + b.av * 0.25, a2 = o.angle + o.av * 0.25;
        const dx = o.x - b.x + (speed * Math.cos(a2) - vf * Math.cos(a1)) * 0.5;
        const dy = o.y - b.y + (speed * Math.sin(a2) - vf * Math.sin(a1)) * 0.5;
        const reach = (Math.hypot(v.spec.length, v.spec.width) + Math.hypot(other.spec.length, other.spec.width)) / 2;
        if (Math.hypot(dx, dy) < reach + 0.5) target = 4;
      }
    }
    yielding = true;
  }
  return { vf, atSign, junctionPass, red, yielding, target };
}

// Avoidance can carry a driver through a junction while route tracking is paused.
// Keep the exit waypoint until the whole car is beyond the junction.
// Keep the next stop, destination and service route, and run normal clearance below.
function resumeAfterPass(w: World, v: Vehicle, d: DriveState): void {
  const entry = d.pts[0];
  if (!entry?.axis || v.spec.trailer || v.wheelLoad) return;
  const i = d.pts.findIndex((pt, k) => k > 0 && pt.stop !== undefined);
  if (i < 1) return;
  const start = d.pts[i - 1], end = d.pts[i];
  if (!end.axis) return;
  // A straight crossing can leave either the old stop or just the last
  // interpolation point behind us. Don't skip a bend or a U-turn.
  if (d.why === 'head-on avoidance') {
    if (start.axis !== end.axis || entry.axis !== end.axis) return;
  } else if (entry.stop === undefined || i < 2 || end.axis === entry.axis) return;
  const horizontal = end.axis === 'h';
  const length = horizontal ? end.x - start.x : end.y - start.y;
  const dir = Math.sign(length);
  const b = v.body, p = groundOf(b.x, b.y);
  const along = dir * (horizontal ? p.x - start.x : p.y - start.y);
  const across = horizontal ? p.y - start.y : p.x - start.x;
  const heading = dir * (horizontal ? Math.cos(b.angle) : Math.sin(b.angle));
  const radius = Math.hypot(v.spec.length, v.spec.width) / 2;
  if (heading < 0.5 || Math.abs(across) > LANE_W / 2 || along >= Math.abs(length) - radius) return;
  if (d.why === 'head-on avoidance') {
    // Leave nearby points to advanceLane. A driver straddling lanes may
    // still be passing, so require the entire footprint in the planned lane.
    if (Math.hypot(p.x - entry.x, p.y - entry.y) < 10) return;
    const lateral = Math.abs(horizontal ? Math.sin(b.angle) : Math.cos(b.angle));
    if (2 * Math.abs(across) + heading * v.spec.width + lateral * v.spec.length > LANE_W) return;
    // A dodge can end inside the junction, beyond advanceLane's 10 m
    // capture radius. Keep following the straight exit instead of steering
    // back to the entry. Only commit once past the center in the correct lane.
    if (along <= radius) {
      if (entry.stop === undefined || i < 2) return;
      const node = w.city.nodes[entry.stop];
      if (dir * (horizontal ? p.x - node.x : p.y - node.y) <= 0) return;
      for (let k = 1; k < i; k++) if (d.pts[k].axis !== end.axis) return;
      commitJunction(w, v, node);
      signStops.delete(v);
      d.pts.splice(0, i - 1);
      d.junctionWait = 0;
      return;
    }
  } else if (along <= radius) return;
  d.pts.splice(0, i);
  d.junctionWait = 0;
}

/** Ordinary traffic: follow lanes, obey lights, keep distance. */
export function cruise(w: World, v: Vehicle, p: Ped, dt: number, panic = false, goal?: Destination): void {
  const ai = p.ai!;
  if (v.parkingTarget && v.parkingTarget.lot !== goal?.lot) interruptLotArrival(w, v);
  if (v.departureBay !== undefined) {
    if (leaveParking(w, v, dt)) return;
    ai.drive = null;
  }
  goal = parkingGoal(w, v, goal);
  if (goal?.publicLot && !panic && enterLot(w, v, goal, dt)) return;
  if (!ai.drive) ai.drive = newDrive(w, v);
  if(!panic&&!v.parkingTarget&&recoverLoop(w,v,ai.drive,dt))return;
  const d = ai.drive;
  d.patrolTarget = v.serviceGoal;
  const feeder = v.feeder && feederRoute(w.city);
  if (feeder) d.serviceRoads = feeder.roads;
  if (d.sampledAt !== undefined && w.time - d.sampledAt < 0.2 && d.stoppedSince !== undefined &&
      d.sampledAt - d.stoppedSince >= 2 && (!d.lastTrafficStop || w.time - d.lastTrafficStop.at >= 1 ||
      d.lastTrafficStop.reason !== d.why || d.lastTrafficStop.blocker !== d.blocker)) {
    d.lastTrafficStop = {reason:d.why, blocker:d.blocker, at:d.sampledAt, duration:d.sampledAt-d.stoppedSince};
  }
  d.sampledAt = w.time;
  d.stoppedSince = Math.hypot(v.body.vx, v.body.vy) < 0.6 ? d.stoppedSince ?? w.time : undefined;
  d.blocker = undefined;
  const towCap = yieldToFlatbed(w, v, d.pts);
  if (!panic && !v.recoveryDriver && towCap === Infinity && Math.abs(forwardSpeed(v.body)) < 3) {
    let escaping = false;
    w.vehiclesNear(v.body.x,v.body.y,10, other => {
      if (!escaping && other.recoveryDriver) escaping = clearFlatbedSide(w,v,other);
    });
    if (escaping) { d.why = 'clearing side of flatbed'; return; }
  }
  if (towCap < 0.3) {
    v.ctl.handbrake = true; v.ctl.throttle = v.ctl.steer = 0;
    d.why = 'yield to tow truck'; return;
  }
  if (yieldingForDetour(w, v)) {
    v.ctl.throttle = v.ctl.steer = 0; v.ctl.handbrake = true;
    d.why = 'yielding to detour'; return;
  }
  if (resolveStandoff(w,v,dt)) { d.why = 'head-on standoff'; return; }
  if (d.why === 'head-on standoff') resumeAfterPass(w, v, d);
  const turn = d.pts[0] && !d.pts[0].axis ? d : undefined;
  w.traceStep?.(p.id, 'Check oncoming traffic');
  const avoiding = avoidHeadOn(w, v, dt, turn);
  w.traceStep?.(p.id, 'Follow drive route');
  if (avoiding) {
    d.stuckT = d.reverseT = 0;
    d.why = 'head-on avoidance';
    return;
  }
  if (d.why === 'head-on avoidance') {
    // A driver may have started dodging before the first route preview.
    if (d.pts.length === 1 && d.pts[0].stop !== undefined) extend(w, d, goal);
    resumeAfterPass(w, v, d);
  }
  if (recovering(w, v, d, dt)) { d.why = 'detour'; return; }
  const b = v.body;
  // The lane points are ground coordinates.
  const P = groundOf(b.x, b.y);
  const route = advanceLane(w, v, p, d, P, dt, towCap, panic, goal);
  if (!route) return;
  const { vf, atSign, junctionPass, red, yielding } = route;
  let target = route.target;
  // Spooked drivers ignore people in the road but still keep a gap to the car ahead.
  const pt = d.pts[0];
  const straightLook = 4.5 + Math.abs(vf) * 0.35;
  const cornerLook = clamp(v.spec.length * 0.55 + Math.abs(vf) * 0.32, 3, 7);
  const turnEntry = pt.stop !== undefined && d.pts[1] && !d.pts[1].axis;
  const onBend = !pt.axis || (turnEntry && Math.hypot(pt.x - P.x, pt.y - P.y) < straightLook);
  let clearBend = onBend && !junctionPass && (v.spec.movement === 'wheels' || v.spec.movement === 'bike');
  if (clearBend) {
    // Keep the short preview used by avoidance when the exit is occupied.
    const end = d.pts.findIndex((p, i) => i > 0 && p.stop !== undefined);
    const exit = d.pts[Math.max(0, end-1)];
    w.vehiclesNear(exit.x, exit.y, v.spec.length + 12, other => {
      if (other === v || !occupiesRoad(other)) return;
      const horizontal = d.pts[end]?.axis === 'h';
      const across = horizontal ? other.body.y - exit.y : other.body.x - exit.x;
      const angle = other.body.angle - (horizontal ? 0 : Math.PI / 2);
      const width = Math.abs(Math.sin(angle))*other.spec.length + Math.abs(Math.cos(angle))*other.spec.width;
      if (Math.abs(across) < (width + v.spec.width)/2 + 0.3) clearBend = false;
    });
  }
  const look = clearBend ? cornerLook : pt.axis ? straightLook : 2.8 + Math.abs(vf)*0.15;
  const rawAim = laneAim(P, d, look);
  const aim = w.statics.grades?.district?.transform(rawAim.x,rawAim.y)??rawAim;
  const lead = pt.stop !== undefined && Math.hypot(pt.x - P.x, pt.y - P.y) > look ? aim : undefined;
  w.traceStep?.(p.id, 'Check lane clearance');
  let clear = clearance(w, v, false, true, d.bypassT > 0 ? undefined : d.pts, d.bypassT > 0 ? d.passing : 0, lead);
  // Prefer a small within-lane adjustment. On a two-way street, a wider vehicle
  // can borrow the opposing lane if it can clear the obstruction and merge before the junction.
  const curbPass = w.vehicles.get(d.curbBlocker ?? clear.blocker);
  if (curbPass && pt.stop !== undefined && !v.parkingTarget &&
      Math.hypot(curbPass.body.vx, curbPass.body.vy) < 0.5) {
    const horizontal = pt.axis === 'h';
    const dir = Math.sign(horizontal ? Math.cos(b.angle) : Math.sin(b.angle));
    const right = dir * (horizontal ? curbPass.body.y - pt.y : pt.x - curbPass.body.x);
    const ahead = dir * (horizontal ? curbPass.body.x - P.x : curbPass.body.y - P.y);
    const reach = (curbPass.spec.length + v.spec.length) / 2 + 1;
    const ax = horizontal ? dir : 0, ay = horizontal ? 0 : dir;
    if (!curbPass.seats[0] && curbPass.spec.movement === 'bike' && ahead > 0 &&
        ahead < reach + 1.5 && Math.abs(right) < (v.spec.width + curbPass.spec.width) / 2 &&
        Math.abs(vf) < 0.5 && !red && !yielding && opposingLaneClear(w, v, curbPass, ax, ay, pt, ahead, reach)) {
      startDetour(w, v, d, curbPass);
    }
    const angle = curbPass.body.angle - Math.atan2(ay, ax);
    const width = Math.abs(Math.sin(angle)) * curbPass.spec.length + Math.abs(Math.cos(angle)) * curbPass.spec.width;
    const ownLane = (LANE_W - v.spec.width) / 2 - 0.12;
    const clearanceWidth = (v.spec.width + width) / 2 + 0.65;
    const passRight = right < 0 && !curbPass.seats[0] &&
      w.map.onRoad(curbPass.body.x - ay * (clearanceWidth + v.spec.width / 2),
        curbPass.body.y + ax * (clearanceWidth + v.spec.width / 2));
    const needed = clearanceWidth - (passRight ? -right : right);
    const borrowing = !passRight && needed > ownLane && pt.lanes === 1;
    const offset = passRight ? -needed : borrowing ? Math.max(LANE_W * 0.65, needed) : Math.min(needed, pt.lanes === 1 ? ownLane : LANE_W);
    const curbObstruction = !curbPass.seats[0] || playerBlocksLane(w, curbPass) || (right > LANE_W * 0.35 && Math.abs(Math.sin(angle)) > 0.15);
    const room = Math.hypot(pt.x - P.x, pt.y - P.y) - ahead - reach;
    const canPassHere = curbObstruction && needed > 0 && needed < LANE_W && ahead > -reach && ahead < 18 &&
      room > (borrowing ? v.spec.length / 2 + 2 : 0);
    const gap = canPassHere && (!borrowing || opposingLaneClear(w, v, curbPass, ax, ay, pt, ahead, reach));
    if (canPassHere && (gap || d.curbBlocker === curbPass.id)) {
      const shifted = { x: aim.x + ay * offset, y: aim.y - ax * offset };
      const beyond = { x: shifted.x + ax * (look + reach), y: shifted.y + ay * (look + reach) };
      const alternate = clearance(w, v, false, true, [shifted, beyond]);
      if (alternate.cap > clear.cap || d.curbBlocker === curbPass.id) {
        d.curbBlocker = curbPass.id;
        if (borrowing) d.borrowedLane = true;
        aim.x = shifted.x; aim.y = shifted.y;
        clear = alternate;
        target = Math.min(target, gap ? 4 : 0);
      } else d.curbBlocker = undefined;
    } else d.curbBlocker = undefined;
  } else d.curbBlocker = undefined;
  // Finish the merge at passing speed, even if the next waypoint starts a turn.
  if (d.borrowedLane && !d.curbBlocker) {
    if (pt.stop === undefined) d.borrowedLane = undefined;
    else {
      const horizontal = pt.axis === 'h';
      const across = horizontal ? pt.y - P.y : pt.x - P.x;
      if (Math.abs(across) < 0.25) d.borrowedLane = undefined;
      else {
        const dir = Math.sign(horizontal ? Math.cos(b.angle) : Math.sin(b.angle));
        aim.x = horizontal ? P.x + dir * 4 : pt.x;
        aim.y = horizontal ? pt.y : P.y + dir * 4;
        clear = clearance(w, v, false, true, [aim, ...d.pts]);
        target = Math.min(target, 4);
      }
    }
  }
  w.traceStep?.(p.id, 'Check sirens and obstructions');
  // A siren coming: ease over to the curb at a crawl, stop there, and stay put until it's been gone
  // a few seconds. Fleeing drivers and other emergency vehicles don't.
  if (!panic && !v.spec.siren && sirenApproaching(w, v)) d.yieldT = 3;
  else d.yieldT = Math.max(0, d.yieldT - dt);
  const pulling = d.yieldT > 0;
  if (pulling) { d.pullT += dt; d.bypassT = 0; } else d.pullT = 0;
  const held = red || yielding || pulling;
  const blocker = w.vehicles.get(clear.blocker);
  const creeping = !held && !clear.ped && clear.cap < 1 && vf < 1.5 && blocker && canCreep(w, v, blocker);
  if (creeping) clear.cap = 1.2;
  // Overtakes crawl past (bumps under ~4 m/s do no damage).
  const roadSpeed = target;
  if (d.bypassT > 0) { d.bypassT -= dt; target = Math.min(target, 4, clear.cap); }
  else target = Math.min(target, clear.cap);
  if (pulling) target = Math.min(target, d.pullT < PULL_TIME ? 4 : 0);
  // Horn only when it's called for: a person standing in the road, or a driver stopped in it for
  // no reason, after a moment's wait; then a long pause before the next. Never at a line of traffic, a light
  // or an empty/wrecked car. honkT counts up while there's cause, and below zero is the pause.
  const blocked = (clear.ped || clear.cap < 1) && vf < 1 && !held;
  if (blocked && (clear.ped || clear.stalled) && clear.cap < 1.5) {
    d.honkT += dt;
    if (d.honkT > 1.5) { d.honkT = -(8 + (v.id % 5)); v.horn = true; }
  } else d.honkT = Math.min(0, d.honkT + dt);
  const first = d.pts[0];
  // Pass only on a straight with a marked same-direction lane to our left.
  const canPass = (d.retryBypassAt ?? 0) <= w.time && first.stop !== undefined && (first.axis === 'h'
    ? Math.abs(P.y - w.city.nodes[first.stop].y)
    : Math.abs(P.x - w.city.nodes[first.stop].x)) > LANE_W
    && Math.hypot(first.x - P.x, first.y - P.y) > 22;
  w.traceStep?.(p.id, 'Choose blocked-lane maneuver');
  if (blocked) {
    d.blockT += dt;
    // A car can be nudged diagonally across the parking strip after starting
    // its normal route. Recover using the nearby parked vehicle's frontage.
    if (d.blockT > 3 && !v.parkingTarget && !v.spec.trailer && v.spec.movement === 'wheels' &&
        blocker && !blocker.seats[0] && blocker.spot >= 0 && Math.abs(vf) < 0.6) {
      const bay = w.city.parking[blocker.spot];
      if (bay && Math.hypot(b.x - bay.x, b.y - bay.y) < 9 && Math.abs(Math.sin(b.angle - bay.angle)) > 0.16 &&
          (bay.lot !== undefined || (pt.axis && Math.abs(pt.axis === 'h' ? b.y - pt.y : b.x - pt.x) > 0.9))) {
        v.departureBay = blocker.spot;
        return;
      }
    }
    // Two occupied cars wedged at different angles can also negotiate a gap.
    // Only one starts the maneuver, and a driver waiting for priority keeps it.
    const otherDrive = blocker && w.peds.get(blocker.seats[0])?.ai?.drive;
    const crossed = blocker && otherDrive && otherDrive.why === 'car' && !blocker.recoveryDriver &&
      Math.hypot(blocker.body.vx, blocker.body.vy) < 0.5 && Math.abs(Math.sin(b.angle - blocker.body.angle)) > 0.25;
    const stalledMerge = blocker && blocker.departureBay !== undefined && d.blockT > 6 &&
      Math.hypot(blocker.body.vx, blocker.body.vy) < 0.5 && !blocker.recoveryDriver &&
      Math.abs(Math.sin(b.angle - blocker.body.angle)) > 0.15;
    if (d.blockT > 4 && blocker && (stalledMerge || ((!blocker.seats[0] || playerBlocksLane(w, blocker)) && clear.still) || crossed) && !clear.ped && pt.axis &&
        !v.parkingTarget && v.spec.movement === 'wheels' && !v.spec.trailer) {
      const dir = Math.sign(pt.axis === 'h' ? pt.x - P.x : pt.y - P.y);
      const ax = pt.axis === 'h' ? dir : 0, ay = pt.axis === 'v' ? dir : 0;
      const ahead = (blocker.body.x - P.x) * ax + (blocker.body.y - P.y) * ay;
      if (pt.lanes !== 1 || opposingLaneClear(w, v, blocker, ax, ay, pt, ahead, (v.spec.length + blocker.spec.length) / 2)) {
        if (startDetour(w, v, d, blocker, !!crossed)) d.blockT = 0;
      }
    }
    // A stationary obstruction can be passed in a clear adjacent travel lane.
    const wait = clear.still ? 2 : Infinity; // never pass someone waiting in traffic or a pedestrian
    if (d.blockT > wait && canPass && laneClear(w, v)) { d.blockT = 0; d.passing = clear.blocker; d.bypassT = 3.5; }
  } else d.blockT = Math.max(0, d.blockT - dt);
  // Spooked drivers don't wait: when actually blocked they swerve around (if there's room) and go.
  if (panic && clear.still && canPass && clear.cap < 1.5 && vf < 3 && d.bypassT <= 0 && laneClear(w, v)) { d.passing = clear.blocker; d.bypassT = 2; }
  d.why = pulling ? 'siren' : d.reverseT > 0 ? 'reverse' : d.bypassT > 0 ? 'bypass' : red ? 'light' : yielding ? 'junction' : clear.ped && clear.cap < 2 ? 'ped' : clear.cap < 2 ? 'car' : 'free';
  if (!yielding) d.blocker = clear.cap < 2 ? clear.blocker || undefined : undefined;
  if (red && atSign && !pulling) d.why = 'stop sign';
  if (!panic && !red && !pulling && yieldToTurn(w, v, d)) return;
  if (unstick(w, v, d, target, dt)) return;
  // Apply the passing or pull-over offset to the lane target.

  let { x: tx, y: ty } = aim;
  if (d.bypassT > 0 && !d.curbBlocker) {
    // Offset into the adjacent passing lane.
    tx += Math.sin(b.angle) * 3.8; ty -= Math.cos(b.angle) * 3.8;
  } else if (pulling) {
    // Over toward the curb: aim a fixed distance right of the lane line (on a straight, the lane's
    // own direction; mid-turn, our heading), so the car settles there clear of the lane.
    const ax = pt.axis === 'h' ? Math.sign(Math.cos(b.angle)) || 1 : pt.axis === 'v' ? 0 : Math.cos(b.angle);
    const ay = pt.axis === 'v' ? Math.sign(Math.sin(b.angle)) || 1 : pt.axis === 'h' ? 0 : Math.sin(b.angle);
    // A few meters ahead of where we are along the lane line (not its far end), then to the right.
    const along = (P.x - pt.x) * ax + (P.y - pt.y) * ay;
    tx = pt.x + ax * (along + 6) - ay * PULL_OVER;
    ty = pt.y + ay * (along + 6) + ax * PULL_OVER;
  }
  if (v.parkingTarget?.lot !== goal?.lot || panic) v.parkingTarget = undefined;
  if (goal && !goal.publicLot && !held && !d.borrowedLane && pt.axis && Math.hypot(P.x - goal.pullOver.x, P.y - goal.pullOver.y) < CURB_APPROACH_RADIUS) {
    w.traceStep?.(p.id, 'Choose curb parking');
    const spot = v.parkingTarget = cruisingCurb(w, v, goal);
    w.traceStep?.(p.id, 'Follow curb approach');
    if (spot) {
      tx = spot.x; ty = spot.y;
      // Check the path into the reserved bay. A line of traffic further along the travel
      // lane can remain stopped for the entire duration of a valid pull-in.
      const approach = clearance(w, v, false, true, [spot]);
      target = Math.min(roadSpeed, approach.cap, 4, Math.sqrt(5 * Math.max(0, Math.hypot(tx - P.x, ty - P.y) - 0.5)));
    }
  }
  if (d.merging && pt.axis) {
    const horizontal = pt.axis === 'h';
    const across = horizontal ? pt.y - P.y : pt.x - P.x;
    if (Math.abs(across) < 0.45) d.merging = false;
    else {
      const direction = Math.sign(horizontal ? pt.x - P.x : pt.y - P.y);
      let approaching = false;
      w.vehiclesNear(P.x, P.y, 28, other => {
        if (other === v || !occupiesRoad(other)) return;
        const lateral = horizontal ? other.body.y - pt.y : other.body.x - pt.x;
        const behind = direction * (horizontal ? P.x - other.body.x : P.y - other.body.y);
        const speed = direction * (horizontal ? other.body.vx : other.body.vy);
        if (Math.abs(lateral) < (other.spec.width + v.spec.width) / 2 && speed > 0.5 &&
            behind >= 0 && behind < (v.spec.length + other.spec.length) / 2 + speed * 1.5) approaching = true;
      });
      if (approaching) target = 0;
      else target = Math.min(target, 4);
    }
  }
  if (feeder && v.feeder) {
    const stop = feeder.stops[v.feeder.next];
    const dx = stop.lane.x - P.x, dy = stop.lane.y - P.y;
    if (Math.abs(dy) < LANE_W && Math.abs(dx) < 40 && dx * Math.cos(b.angle) >= -1)
      target = Math.min(target, Math.sqrt(4 * Math.max(0, Math.abs(dx) - 0.6)));
  }
  // A route can double back after a dodge. A straight segment beyond the
  // junction isn't permission to accelerate through a tight recovery turn.
  // Braking shrinks the projected circle. Keep the limit through the turn
  // instead of accelerating again as soon as the obstacle falls outside it.
  if (d.wideTurn) {
    if (Math.abs(angleDiff(b.angle, Math.atan2(ty - P.y, tx - P.x))) < 0.5) d.wideTurn = false;
    else target = Math.min(target, 4);
  }
  if (!panic && pt.axis && !held && vf > 6 && target > 4 &&
      (tx - P.x) * Math.cos(b.angle) + (ty - P.y) * Math.sin(b.angle) < 0) {
    // The lane preview cuts across the inside of a reversal. Check the
    // outside arc for stopped cars before committing at cruising speed.
    const radius = Math.min(15, vf / rollingYawRate(v.spec, vf));
    const side = Math.sign(angleDiff(b.angle, Math.atan2(ty - P.y, tx - P.x)));
    const cx = b.x - side * radius * Math.sin(b.angle), cy = b.y + side * radius * Math.cos(b.angle);
    if (radius > LANE_W) w.vehiclesNear(cx, cy, radius + 10, other => {
      if (other === v || !occupiesRoad(other) || Math.hypot(other.body.vx, other.body.vy) > 0.5) return;
      const ahead = (other.body.x - b.x) * Math.cos(b.angle) + (other.body.y - b.y) * Math.sin(b.angle);
      if (ahead < -(v.spec.length + other.spec.length) / 2) return;
      const distance = Math.hypot(other.body.x - cx, other.body.y - cy);
      if (Math.abs(distance - radius) < (v.spec.width + Math.hypot(other.spec.width, other.spec.length)) / 2) {
        d.wideTurn = true;
        target = 4;
      }
    });
  }
  if (panic && target > 4) {
    const dx = tx - P.x, dy = ty - P.y;
    const error = Math.abs(angleDiff(b.angle, Math.atan2(dy, dx)));
    if (error >= Math.PI / 2) target = 4;
    else if (error > 0.15) {
      const radius = Math.hypot(dx, dy) / (2 * Math.sin(Math.min(error, Math.PI / 2)));
      target = Math.min(target, Math.sqrt((v.spec.maxLateral ?? 4) * Math.max(4, radius)));
    }
  }
  const cruiseLane = pt.stop !== undefined && Math.hypot(pt.x - P.x, pt.y - P.y) > look &&
    !panic && !pulling && !v.parkingTarget && !d.curbBlocker && d.bypassT <= 0 && !creeping;
  const tracking = !junctionPass && !d.curbBlocker && d.bypassT <= 0 && !pulling;
  const followBend = clearBend && tracking && !v.parkingTarget;
  const turnDt = tracking && (!pt.axis || followBend) ? dt : undefined;
  // Leave room behind a staged field. Opposing lanes and cross streets stay open.
  const grid = w.streetGrid;
  if (grid && !panic && b.y > grid.y && b.y < grid.y + 7.8 && Math.cos(b.angle) > 0.9) {
    const gap = grid.x - b.x - v.spec.length / 2;
    if (gap > 0 && gap < 35) target = Math.min(target, Math.sqrt(8 * Math.max(0, gap - 4)));
  }
  steerTo(v, tx, ty, Math.min(target,towCap), cruiseLane, turnDt, followBend);
  if (creeping && !d.curbBlocker && !v.parkingTarget) v.ctl.steer = 0;
  // Long bodies swing outside the centerline throughout a bend. For cars,
  // check the fast exit where straight-lane speed resumes before yaw settles.
  const longBody = v.spec.length > 2 * LANE_W;
  const turningOntoLane = pt.stop !== undefined && vf * TURN_HORIZON > v.spec.length && Math.abs(b.av) > 0.5;
  if (d.why === 'free' && !d.curbBlocker && !v.parkingTarget && (longBody || turningOntoLane)) {
    checkTurn(w, v, d, vf);
  }
  if (d.bypassT > 0 && !d.curbBlocker && !bypassClear(w, v, Math.min(target, towCap))) {
    // Give the ordinary four-second detour search time to run before retrying.
    d.retryBypassAt = w.time + 5;
    d.bypassT = 0;
    d.why = 'car';
    d.blocker = d.passing;
    d.passing = 0;
    v.ctl.throttle = v.ctl.steer = 0;
    v.ctl.handbrake = true;
  }
}

function yieldingAtLine(w: World, o: Vehicle) {
  const why = w.peds.get(o.seats[0])?.ai?.drive?.why;
  return (why === 'junction' || why === 'light') && o.ctl.throttle <= 0 && Math.hypot(o.body.vx, o.body.vy) <= 5;
}

// A route centerline can clear a waiting car while the turning body clips it.
// Probe the commanded arc at short intervals, including the rear overhang.
const turnHolds = new WeakMap<Vehicle, { other: Vehicle; until: number }>();
function checkTurn(w: World, v: Vehicle, d: DriveState, vf: number) {
  const b = v.body, ctl = v.ctl;
  if (vf < 2 || ctl.handbrake || v.spec.movement !== 'wheels' || v.spec.trailer ||
      Math.abs(ctl.steer) < 0.12 && Math.abs(b.av) < 0.25) return;
  const reach = v.spec.length / 2 + vf * TURN_HORIZON + 2;
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  let nearby: Vehicle[] | undefined;
  w.vehiclesNear(b.x, b.y, reach + 10, o => {
    if (o === v || !occupiesRoad(o) || o.towedBy === v.id) return;
    const x = o.body.x - b.x, y = o.body.y - b.y;
    if (x*c + y*s < -v.spec.length / 2 || Math.hypot(x, y) > reach + o.spec.length / 2) return;
    const speed = Math.hypot(o.body.vx, o.body.vy);
    if (speed > 0.5 && !yieldingAtLine(w, o)) return;
    (nearby ??= []).push(o);
  });
  if (!nearby) return;
  const probe = { ...b, hl: v.spec.length / 2 + 0.15, hw: v.spec.width / 2 + 0.12 };
  for (let i = 1; i <= TURN_STEPS; i++) {
    stepVehicle(probe, v.spec, ctl, TURN_DT, w.statics, true);
    for (const o of nearby) {
      const t = i * TURN_DT;
      const obstacle = { x: o.body.x + o.body.vx*t, y: o.body.y + o.body.vy*t,
        angle: o.body.angle, hl: o.spec.length/2, hw: o.spec.width/2 };
      if (!obbVsObb(probe, obstacle)) continue;
      ctl.throttle = -1;
      // Move halfway toward full lock. Abruptly applying full lock can
      // swing the rear across an adjacent lane as the brakes take hold.
      const tighter = (ctl.steer + Math.sign(ctl.steer)) / 2;
      if (tighter * b.av > 0 && Math.abs(ctl.steer) < 1 && brakeTurnClear(w, v, tighter)) ctl.steer = tighter;
      turnHolds.set(v, { other: o, until: w.time + TURN_HORIZON });
      d.why = 'turn clearance';
      d.blocker = o.id;
      return;
    }
  }
}

// Check the truck's immediate turning path for crossing and oncoming traffic.
function driveTow(w: World, v: Vehicle, d: DriveState, x: number, y: number, target: number, dt: number, followCurve = false) {
  const b = v.body, dx = x - b.x, dy = y - b.y;
  // Slow before steering across a lane. At speed the flatbed is limited by
  // lateral grip, so accelerating into a sharp approach makes it swing wide.
  const headingError = Math.abs(angleDiff(b.angle, Math.atan2(dy, dx)));
  const straight = headingError < 0.2 && Math.hypot(dx, dy) > v.spec.length;
  if (headingError > 0.15) {
    const radius = Math.hypot(dx, dy) / (2 * Math.sin(Math.min(headingError, Math.PI / 2)));
    target = Math.min(target, Math.sqrt((v.spec.maxLateral ?? 4) * Math.max(radius, v.spec.minTurnRadius ?? 4)));
  }
  w.traceStep?.(v.spec.id, 'Project steering and traffic');
  const horizon = 2;
  const speed = Math.max(2, Math.hypot(b.vx, b.vy), target);
  d.why = target < 0.25 ? 'tow waiting for clearance' : 'tow route';
  const nearby: Vehicle[] = [];
  w.vehiclesNear(b.x, b.y, speed * horizon + 65, other => {
    if (other !== v && other.towedBy !== v.id && occupiesRoad(other)) nearby.push(other);
  });
  if (target >= 0.25 && nearby.length) {
    const probe = { ...v, body: { ...b }, ctl: { ...v.ctl } };
    const startHull = { ...b, hl: v.spec.length / 2 + 0.35, hw: v.spec.width / 2 + 0.15 };
    let travelled = 0;
    let conflict = false;
    for (let i = 1; i <= 16; i++) {
      const px = probe.body.x, py = probe.body.y;
      steerTo(probe, x, y, target, straight, 0.125, followCurve);
      stepVehicle(probe.body, v.spec, probe.ctl, 0.125, w.statics, true);
      travelled += Math.hypot(probe.body.x - px, probe.body.y - py);
      const hull = { ...probe.body, hl: v.spec.length / 2 + 0.35, hw: v.spec.width / 2 + 0.15 };
      const t = i * 0.125;
      for (const other of nearby) {
        const o = other.body;
        const obstacle = { x: o.x + o.vx * t, y: o.y + o.vy * t,
          angle: o.angle, hl: other.spec.length / 2, hw: other.spec.width / 2 };
        const hit = obbVsObb(hull, obstacle);
        if (!hit) continue;
        // A parked neighbor can already be inside the safety margin. Allow
        // parallel or separating motion only while the actual bodies stay clear.
        if (Math.hypot(o.vx, o.vy) < 0.05 &&
            hit.depth <= (obbVsObb(startHull, obstacle)?.depth ?? 0) + 0.00001 &&
            !obbVsObb({ ...probe.body, hl: v.spec.length / 2, hw: v.spec.width / 2 }, obstacle)) continue;
        const crossing = Math.hypot(o.vx, o.vy) > 0.6 &&
          (o.vx * dx + o.vy * dy) / Math.max(Math.hypot(dx, dy), 0.01) < 0.5;
        target = crossing ? 0 : Math.min(target, Math.max(0, travelled - 1.5) / horizon);
        conflict = true;
        d.why = 'tow path obstructed';
        d.blocker = other.id;
      }
      if (conflict || Math.hypot(probe.body.x - x, probe.body.y - y) < 0.8) break;
    }
  }
  if (target < 0.25) {
    d.reverseT = d.stuckT = 0;
    v.ctl.throttle = v.ctl.steer = 0;
    v.ctl.handbrake = true;
    return;
  }
  if (followCurve || !unstick(w, v, d, target, dt)) steerTo(v, x, y, target, straight, dt, followCurve);
}

interface TowCorner {
  pts: DriveState['pts']; entry: LanePoints; exit: LanePoints; tx: number; ty: number;
  progressX: number; progressY: number; progressAt: number;
}
const towCorners = new WeakMap<DriveState, TowCorner>();

interface DriveGoal { local?: boolean; stopAt: number; ram: boolean; speed?: number; frontage?: Segment; avoidNode?: number; pickup?: Vehicle; load?: Vehicle; returning?: boolean }

/** Routed driving toward a point, switching to a straight line when close. */
export function driveTo(w: World, v: Vehicle, p: Ped, tx: number, ty: number, dt: number, opts: DriveGoal): number {
  const ai = p.ai!;
  if (!ai.drive) ai.drive = newDrive(w, v);
  return routeTo(w, v, ai.drive, tx, ty, dt, opts);
}

function planDriveRoute(w: World, v: Vehicle, d: DriveState, tx: number, ty: number, opts: DriveGoal) {
  const b = v.body, P = groundOf(b.x, b.y), T = groundOf(tx, ty);
  const tow = !!v.recoveryDriver, street = opts.frontage;
  d.routeT = 2;
  const from = w.map.nearestNode(b.x, b.y);
  const destinationSide = street?.ux!==undefined?street.ux*(T.y-street.y0)-street.uy!*(T.x-street.x0):street?.axis === 'h' ? T.y - street.y0 : street ? street.x0 - T.x : 0;
  const yardEntry = tow && street ? (destinationSide > 0 ? street.a : street.b) : undefined;
  const to = yardEntry === undefined ? w.map.nearestNode(tx, ty) : w.city.nodes[yardEntry];
  let origin = from;
  let approachRoad: Segment | undefined;
  if (tow && w.map.onRoad(P.x, P.y)) {
    const {seg} = w.map.nearestSegment(P.x, P.y);
    const along = seg.ux!==undefined?seg.ux*Math.cos(b.angle)+seg.uy!*Math.sin(b.angle):seg.axis === 'h' ? Math.cos(b.angle) : Math.sin(b.angle);
    const ahead = w.city.nodes[along > 0 ? seg.b : seg.a];
    // Finish the current block before changing direction. Nearest-node
    // routing can otherwise order a U-turn halfway down a clear street.
    const clear = seg.ux !== undefined ? seg.width/2 : Math.max(from.wv, from.wh)/2 + 3;
    if (Math.abs(along) > 0.8 && (from === ahead || Math.hypot(from.x - P.x, from.y - P.y) > clear) &&
        ahead.id !== opts.avoidNode) { origin = ahead; approachRoad = seg; }
  } else if (w.map.onRoad(P.x, P.y)) {
    // The nearest junction as the crow flies can be on the next street over, across a block: start
    // from an end of the street we're on (the one ahead), never through the buildings.
    const { seg } = w.map.nearestSegment(P.x, P.y);
    if (seg.ux!==undefined || (from.id !== seg.a && from.id !== seg.b)) {
      const along = seg.ux!==undefined?seg.ux*Math.cos(b.angle)+seg.uy!*Math.sin(b.angle):seg.axis === 'h' ? Math.cos(b.angle) : Math.sin(b.angle);
      const ahead = w.city.nodes[along >= 0 ? seg.b : seg.a];
      if (ahead.id !== opts.avoidNode) origin = ahead;
    }
  }
  if (tow) w.traceStep?.(v.spec.id, 'Road obstruction costs');
  const delays = new Map<number, number>();
  if (tow) {
    // A stationary obstruction can justify circling the block. Drivers
    // waiting their turn at a signal should not make a street expensive.
    const avoided = blockedReturns.get(d);
    if (avoided) for (const [node, { blocker, until }] of avoided) {
      if (opts.returning && until > w.time && w.vehicles.get(blocker.id) === blocker &&
          Math.abs(blocker.body.x - node.x) <= node.wv / 2 && Math.abs(blocker.body.y - node.y) <= node.wh / 2) {
        for (const id of node.segs) delays.set(id, 2000);
      } else avoided.delete(node);
    }
    const blockedNodes = new Set<number>();
    for (const other of w.vehicles.values()) {
      if (other === v || other.towedBy === v.id || other === opts.pickup || !occupiesRoad(other) ||
          Math.hypot(other.body.vx, other.body.vy) > 0.6) continue;
      if (other.seats[0] && !playerBlocksLane(w, other)) {
        const driver = w.peds.get(other.seats[0])?.ai?.drive;
        if (driver?.why === 'head-on standoff' && driver.stoppedSince !== undefined && w.time-driver.stoppedSince >= 6) {
          const node = w.map.nearestNode(other.body.x, other.body.y);
          if (!blockedNodes.has(node.id) && Math.abs(other.body.x-node.x) <= node.wv/2 &&
              Math.abs(other.body.y-node.y) <= node.wh/2) {
            blockedNodes.add(node.id);
            for (const id of node.segs) delays.set(id,(delays.get(id) ?? 0) + 120);
          }
        }
        continue;
      }
      const {seg} = w.map.nearestSegment(other.body.x, other.body.y);
      const across = seg.axis === 'h' ? other.body.y - seg.y0 : other.body.x - seg.x0;
      if (Math.abs(across) > seg.lanes * LANE_W + other.spec.width / 2) continue;
      delays.set(seg.id, (delays.get(seg.id) ?? 0) + 90);
    }
  }
  if (approachRoad && origin.segs.length > 1) delays.set(approachRoad.id, (delays.get(approachRoad.id) ?? 0) + 500);
  if (tow) w.traceStep?.(v.spec.id, 'Road graph search');
  d.route = findRoute(w, origin.id, to.id, opts.avoidNode, tow ? road => delays.get(road.id) ?? 0 : undefined);
  if (yardEntry !== undefined && street && d.route.length) d.route.push(yardEntry === street.a ? street.b : street.a);
  // Skip the first node if we're already past it. Not while still leaving a lot or a station's
  // pad: one parked nose-in isn't past the junction behind it, and heading for the next one
  // instead would drive it into the building.
  if (d.route.length > 1 && w.map.onRoad(P.x, P.y)) {
    const n0 = w.city.nodes[d.route[0]], n1 = w.city.nodes[d.route[1]];
    const ahead = (n0.x - P.x) * Math.cos(b.angle) + (n0.y - P.y) * Math.sin(b.angle);
    if (ahead < 0 && Math.hypot(n1.x - P.x, n1.y - P.y) < Math.hypot(n1.x - n0.x, n1.y - n0.y) + 10) d.route.shift();
  }
}

function towBend(incoming: Segment, outgoing: Segment, node: RoadNode) {
  if (incoming.ux === undefined && outgoing.ux === undefined) return incoming.axis !== outgoing.axis;
  const a = outward(incoming, node), b = outward(outgoing, node);
  return incoming !== outgoing && a.x*b.x + a.y*b.y > -0.95;
}

// Grid turns use a quarter ellipse. At skew junctions the two lane tangents
// need not meet at right angles, so interpolate with both of their headings.
function towCurve(entry: LanePoints, exit: LanePoints) {
  if (!(entry.hx && entry.hy || exit.hx && exit.hy)) return cornerPoints(entry, exit);
  const dx = exit.sx-entry.ex, dy = exit.sy-entry.ey;
  const run = Math.hypot(dx,dy)*0.4;
  return Array.from({length:9}, (_,i) => {
    const t=i/8, u=1-t, blend=t*t*(3-2*t);
    return {x:entry.ex+dx*blend+3*u*t*run*(u*entry.hx-t*exit.hx),
            y:entry.ey+dy*blend+3*u*t*run*(u*entry.hy-t*exit.hy)};
  });
}

// Use the same outgoing lane and corner geometry as the steering controller.
// A nearby destination can be on the next block even when its nearest graph
// node is this intersection, leaving no second node in the route.
function towCrossing(w: World, v: Vehicle, d: DriveState, seg: Segment, entry: LanePoints, goal: DriveGoal, tx: number, ty: number) {
  const load = v.wheelLoad && w.vehicles.get(v.wheelLoad);
  const node = entry.to;
  // A truck aligning with a pickup in this box will stop to winch it.
  // There is no receiving lane to reserve for that final maneuver.
  if (!load && goal.pickup && tx === goal.pickup.body.x && ty === goal.pickup.body.y &&
      Math.abs(tx-node.x) <= node.wv/2+1 && Math.abs(ty-node.y) <= node.wh/2+1) return;
  if (!d.route.length) planDriveRoute(w, v, d, tx, ty, goal);
  const next = d.route[d.route[0] === node.id ? 1 : 0];
  const outgoing = next === undefined ? w.map.nearestSegment(tx, ty).seg : segBetween(w, node.id, next);
  if (!outgoing || outgoing === seg || !node.segs.includes(outgoing.id)) return;
  const exit = laneOf(w, outgoing, outgoing.a === node.id ? 1 : -1, 0);
  const bend = towBend(seg, outgoing, node);
  if (load && bend) { exit.sx -= exit.hy * 0.55; exit.sy += exit.hx * 0.55; }
  const start = { x: exit.sx, y: exit.sy };
  const path = bend ? towCurve(entry, exit) : [start];
  // The cab can be on the new block while the trailing axle is still turning.
  const length = load ? wheelLiftLength(v, load) : v.spec.length;
  path.push({ x: exit.sx + exit.hx * length, y: exit.sy + exit.hy * length });
  return {exit: start, path, outgoing};
}

// Keep a detour until the original pickup or drop-off street is reached.
// The service still owns the original pickup and its reserved impound bay.
interface TowDiversion { car: Vehicle | undefined; tx: number; ty: number; destination: Segment }
const towDiversions = new WeakMap<DriveState, TowDiversion>();
const blockedReturns = new WeakMap<DriveState, Map<RoadNode, {blocker: Vehicle; until: number}>>();
const loadedPass = new WeakMap<Vehicle, { x: number; y: number; angle: number; load: Vehicle; until: number }>();
const returnTurns = new WeakMap<DriveState, { x: number; y: number; angle: number; until: number; shift?: { load: Vehicle; line: LanePoints } }>();
const towWaits = new WeakMap<DriveState, { node: RoadNode; blocker: Vehicle; since: number; seen: number }>();

function divertFlatbed(w: World, v: Vehicle, d: DriveState, entry: LanePoints, incoming: Segment,
    blocked: Segment, goal: DriveGoal, tx: number, ty: number) {
  const pickup = goal.pickup ?? (v.spec.id === 'towtruck' ? goal.load : undefined);
  const blocker = d.blocker && w.vehicles.get(d.blocker);
  if ((!pickup && !goal.returning) || v.wheelLoad || !blocker || blocker === pickup || Math.hypot(blocker.body.vx, blocker.body.vy) > 0.5) return;
  const node = entry.to;
  // An occupied car waiting upstream of its own stop line is just waiting in line.
  if (blocker.seats[0] && (Math.abs(blocker.body.x-node.x) > node.wv/2+1 ||
      Math.abs(blocker.body.y-node.y) > node.wh/2+1) &&
      Math.abs(Math.sin(2 * blocker.body.angle)) < 0.45) return;
  const wait = towWaits.get(d);
  if (!wait || wait.node !== node || wait.blocker !== blocker || w.time-wait.seen > 1) {
    towWaits.set(d, {node, blocker, since: w.time, seen: w.time});
    return;
  }
  wait.seen = w.time;
  if (w.time-wait.since < 6) return;
  wait.since = w.time;
  const destination = w.map.nearestSegment(tx, ty).seg;
  let end = w.map.nearestNode(tx, ty).id;
  if (end === node.id) {
    if (destination.a !== end && destination.b !== end) return;
    end = destination.a === end ? destination.b : destination.a;
  }
  if (end === goal.avoidNode) return;
  // A* starts at the blocked junction. Only use an exit whose turn and
  // receiving lane have room, then follow the shortest surviving route.
  const exits = new Set<number>();
  for (const id of node.segs) {
    const road = w.city.segs[id];
    if (road === incoming || road === blocked) continue;
    const exit = laneOf(w, road, road.a === node.id ? 1 : -1, 0);
    if (exit.to.id !== goal.avoidNode && exitClear(w, v, node, {x: exit.sx, y: exit.sy}) &&
        !obstructedTurn(w, v, node, cornerPoints(entry, exit), true)) exits.add(id);
  }
  if (!exits.size) {
    // No turn fits. A loaded flatbed can back into another same-direction
    // lane and request crossing clearance again from there.
    if (goal.load && goal.load.towedBy === v.id && incoming.lanes > 1 && blocked.axis === incoming.axis) {
      const dir = incoming.b === node.id ? 1 : -1;
      const outer = laneOf(w, incoming, dir, incoming.lanes - 1);
      if (outer.ex !== entry.ex || outer.ey !== entry.ey) {
        const back = v.spec.length / 2 + 2;
        returnTurns.set(d, { x: outer.ex - outer.hx * back, y: outer.ey - outer.hy * back,
          angle: Math.atan2(outer.hy, outer.hx), until: w.time + 20, shift: { load: goal.load, line: outer } });
      }
      return;
    }
    // A stopped bus can occupy every path through the box. Turn an empty
    // returning truck around on its own block, checking each arc for traffic.
    if (goal.returning && !goal.load && !goal.pickup && w.map.onRoad(v.body.x, v.body.y)) {
      const back = laneOf(w, incoming, incoming.a === node.id ? 1 : -1, 0);
      const room = Math.hypot(back.ex - back.sx, back.ey - back.sy);
      if (room > 22) {
        const avoid = blockedReturns.get(d) ?? new Map();
        avoid.set(node, { blocker, until: w.time + 180 });
        blockedReturns.set(d, avoid);
        // If the other end is also blocked, use a slow, collision-checked
        // right turn around the outside of the stationary obstruction.
        const trapped = avoid.has(back.to);
        const side = trapped && node.segs.map(id => w.city.segs[id])
          .map(road => laneOf(w, road, road.a === node.id ? 1 : -1, 0))
          .find(exit => exit.hy * entry.hx - exit.hx * entry.hy > 0 &&
            !avoid.has(exit.to) && exitClear(w, v, node, {x: exit.sx, y: exit.sy}));
        const out = side || back, advance = side ? 6 : 14;
        returnTurns.set(d, { x: out.sx + out.hx * advance, y: out.sy + out.hy * advance,
          angle: Math.atan2(out.hy, out.hx), until: w.time + 25 });
      }
    }
    return;
  }
  const route = findRoute(w, node.id, end, goal.avoidNode, road =>
    (road.a === node.id || road.b === node.id) && !exits.has(road.id) ? Infinity : 0);
  if (route.length < 2) return;
  // When the pickup is just beyond the obstruction, enter its street from
  // the far end. The normal final approach takes over once we're on it.
  if (destination.a === end || destination.b === end) {
    const other = destination.a === end ? destination.b : destination.a;
    if (route[route.length - 2] !== other && other !== goal.avoidNode) route.push(other);
  }
  d.route = route;
  towCorners.delete(d);
  towWaits.delete(d);
  towDiversions.set(d, {car: pickup, tx, ty, destination});
}

// Legal stops take precedence over passing and deadlock recovery. Measure at
// the bumper so even the loaded flatbed stops before the crosswalk.
function towTrafficStop(w: World, v: Vehicle, d: DriveState, dt: number, goal: DriveGoal, tx: number, ty: number): boolean {
  const b = v.body;
  if (!w.map.onRoad(b.x, b.y)) return false;
  const {seg} = w.map.nearestSegment(b.x, b.y);
  const ux = seg.ux ?? (seg.axis === 'h' ? 1 : 0), uy = seg.uy ?? (seg.axis === 'v' ? 1 : 0);
  const heading = ux*Math.cos(b.angle) + uy*Math.sin(b.angle);
  if (Math.abs(heading) < 0.88) return false;
  const dir = heading > 0 ? 1 : -1;
  const side = dir * ((b.y-seg.y0)*ux - (b.x-seg.x0)*uy);
  if (side < 0 || side > seg.lanes * LANE_W + 0.5) return false;
  const lane = laneOf(w, seg, dir, Math.floor(side / LANE_W));
  const distance = (lane.ex-b.x)*lane.hx + (lane.ey-b.y)*lane.hy;
  const bumper = distance - v.spec.length/2;
  const speed = Math.max(0, forwardSpeed(b));
  if (bumper < -0.8) {
    if (signStops.get(v)?.node === lane.to) signStops.delete(v);
    return false;
  }
  const goalAlong = (tx-b.x)*lane.hx + (ty-b.y)*lane.hy;
  if (goalAlong >= 0 && goalAlong < distance - goal.stopAt &&
      w.map.nearestSegment(tx, ty).seg === seg) return false;
  if (bumper > Math.max(40, speed*speed/6 + 5)) return false;
  const signed = signHold(w, v, lane.to, seg.axis, distance, 2);
  const red = mustStop(lane.to, seg.axis, w.time, bumper, speed);
  const lead = clearance(w, v, false, true);
  const other = w.vehicles.get(lead.blocker);
  const leaderState = other && w.peds.get(other.seats[0])?.ai?.drive?.why;
  const yielding = leaderState === 'light' || leaderState === 'stop sign' || leaderState === 'junction' || leaderState === 'car';
  const queued = other && other !== goal.pickup && other.seats[0] && !other.wrecked &&
    (!lead.still || yielding) && Math.cos(other.body.angle - b.angle) > 0.8;
  const crossing = bumper < 12 ? towCrossing(w, v, d, seg, lane, goal, tx, ty) : undefined;
  const yieldAtLine = bumper < 12 && !mayEnter(w, v, lane.to, seg.axis, crossing?.exit ?? null, false, crossing?.path, d);
  if (!signed && !red && !yieldAtLine && !(queued && lead.cap < 3)) {
    if (crossing && bumper < 0 && speed > 0.2) commitJunction(w, v, lane.to);
    return false;
  }
  let cap = signed || red || yieldAtLine ? Math.sqrt(5 * Math.max(0,bumper-0.4)) : Infinity;
  // A stopped vehicle across the road can block the truck well before
  // the stop line. Let the road controller pass it while there is braking room.
  const obstruction = (goal.pickup || (goal.load && v.spec.id === 'towtruck')) && other && other !== (goal.pickup ?? goal.load) &&
    Math.hypot(other.body.vx, other.body.vy) < 0.5;
  if ((goal.returning || obstruction) && !queued && cap > Math.max(3, speed + 1)) return false;
  // A line of traffic upstream can set a lower speed than the stop line ahead. Keep
  // its blocker visible to dispatch while the truck obeys both limits.
  const followingBlocker = lead.blocker && lead.cap < cap && !yieldAtLine;
  cap = Math.min(cap, lead.cap);
  if (cap > Math.max(3, speed + 1)) return false;
  cap = Math.min(cap, goal.speed ?? 12);
  d.why = followingBlocker ? 'waiting for traffic' : red ? 'waiting for signal' : signed ? 'stopping at stop sign' :
    yieldAtLine ? 'yielding at junction' : 'waiting for traffic';
  if (followingBlocker) d.blocker = lead.blocker;
  else if (red || signed) d.blocker = undefined;
  else if (!yieldAtLine) d.blocker = lead.blocker || undefined;
  if (!red && !signed && yieldAtLine && crossing && !(queued && lead.cap < 3) && bumper < 4 && speed < 0.6) {
    divertFlatbed(w, v, d, lane, seg, crossing.outgoing, goal, tx, ty);
  }
  d.reverseT = d.stuckT = 0;
  // A parked car can hold the whole rig upstream of a sign indefinitely.
  // Keep the loaded escape search alive while both bodies still fit before the line.
  if (goal.load && v.wheelLoad === goal.load.id && followingBlocker && other && !queued &&
      !lead.ped && lead.still && bumper > wheelLiftLength(v, goal.load) + 3) {
    // Use the articulated path search at a parked obstruction. Steering the
    // cab alone can fold the load across the road while reversing.
    const advance = wheelLiftLength(v, goal.load) + other.spec.length + 5;
    if (!other.seats[0] && bumper > advance + 2 && speed < 0.35) {
      const along = distance - advance;
      loadedPass.set(v, { x: lane.ex - along * lane.hx, y: lane.ey - along * lane.hy,
        angle: Math.atan2(lane.hy, lane.hx), load: goal.load, until: w.time + 25 });
    } else if (clearTowRoad(w, v, goal.load, tx, ty, dt, true)) {
      d.why = v.ctl.handbrake ? 'tow recovery waiting for space' : 'tow recovery';
      return true;
    }
  } else resetTowRecovery(v);
  const ahead = Math.min(distance, 8);
  if (seg.ux !== undefined) {
    steerTo(v, lane.ex-(distance-ahead)*lane.hx, lane.ey-(distance-ahead)*lane.hy, cap, true, dt);
  } else steerTo(v, lane.hx ? b.x+ahead*lane.hx : lane.ex, lane.hy ? b.y+ahead*lane.hy : lane.ey, cap, true, dt);
  return true;
}

/** driveTo for whatever holds the route state (an AI driver, or a riderless horse called home). */
export function routeTo(w: World, v: Vehicle, d: DriveState, tx: number, ty: number, dt: number, opts: DriveGoal): number {
  // Approach a dead end via its one through street. Report distance to the real
  // call, never the temporary waypoint, so crews cannot unload at the mouth.
  const b = v.body;
  if (w.city.suburbanLayout === 2 && w.city.garageBlocks && !flies(v.spec) && (v.spec.siren || v.recoveryDriver || opts.pickup || opts.load)) {
    const from = courtAt(w.map, b.x, b.y), to = courtAt(w.map, tx, ty);
    const court = from ?? to;
    if (court) {
      const m = court.mouth, road = w.city.segs[m.segment];
      const local = { ...opts, local: true, speed: Math.min(opts.speed ?? 6, 6), frontage: undefined };
      const left = Math.hypot(tx - b.x, ty - b.y);
      if (!from && (Math.abs(b.x - m.x) > 9 || Math.abs(b.y - road.y0) > road.width / 2 + 4)) {
        streetRoute(w, v, d, m.x, m.y, dt, { ...opts, frontage: road, stopAt: 0 });
        return left;
      }
      d.route.length = 0;
      d.routeT = 0;
      if (from && from !== to) {
        const outY = Math.max(road.y0, b.y - 5);
        streetRoute(w, v, d, m.x + 1.7, outY, dt, { ...local, stopAt: 0, speed: 4 });
        return left;
      }
      if (b.y < m.y + 1 && ty > m.y + 6) {
        streetRoute(w, v, d, m.x, m.y + 5, dt, { ...local, stopAt: 0, speed: 4 });
        return left;
      }
      if (Math.abs(tx - m.x) > 4 && Math.abs(ty - b.y) > 7) {
        streetRoute(w, v, d, m.x, ty, dt, { ...local, stopAt: 0 });
        return left;
      }
      return streetRoute(w, v, d, tx, ty, dt, local);
    }
  }
  return streetRoute(w, v, d, tx, ty, dt, opts);
}

function streetRoute(w: World, v: Vehicle, d: DriveState, tx: number, ty: number, dt: number, opts: DriveGoal): number {
  const b = v.body;
  // Positions compared over the ground (world/levels.ts).
  const P = groundOf(b.x, b.y), T = groundOf(tx, ty);
  const dist = Math.hypot(T.x - P.x, T.y - P.y);
  if (flies(v.spec)) return flyTo(w, v, T.x, T.y, opts.stopAt, dt);
  if(!opts.ram&&dist>opts.stopAt+3&&recoverLoop(w,v,d,dt))return dist;
  const obstructed = d.why === 'tow path obstructed' || (opts.returning && d.why === 'tow waiting for clearance');
  const obstruction = obstructed && d.blocker ? w.vehicles.get(d.blocker) : undefined;
  const blockedOnRoad = !!obstruction && Math.hypot(obstruction.body.vx, obstruction.body.vy) < 0.5;
  if (v.recoveryDriver) {
    d.sampledAt = w.time;
    d.why = 'following tow route';
    d.blocker = undefined;
  }
  const passing = loadedPass.get(v);
  if (passing) {
    if (opts.load === passing.load && v.wheelLoad === passing.load.id && w.time < passing.until) {
      d.why = 'clearing parked obstruction';
      if (!manoeuvre(w, v, passing, dt, { car: passing.load })) return dist;
    }
    loadedPass.delete(v);
    resetTowRecovery(v);
    d.routeT = 0;
  }
  const turn = returnTurns.get(d);
  if (turn) {
    const valid = turn.shift ? turn.shift.load === opts.load && turn.shift.load.towedBy === v.id :
      opts.returning && !opts.load && !opts.pickup;
    if (valid && !v.wheelLoad && w.time < turn.until) {
      d.why = turn.shift ? 'changing lanes before blocked junction' : 'turning back from blocked junction';
      if (!manoeuvre(w, v, turn, dt, { shift: turn.shift })) return dist;
    }
    returnTurns.delete(d);
    towCorners.delete(d);
    towDiversions.delete(d);
    d.route.length = 0;
    d.routeT = 0;
  }
  let diversion = v.recoveryDriver ? towDiversions.get(d) : undefined;
  if (diversion && (diversion.car !== (opts.pickup ?? opts.load) || diversion.tx !== tx || diversion.ty !== ty ||
      d.route.length < 2 || (d.route.length === 2 && w.map.nearestSegment(P.x, P.y).seg === diversion.destination))) {
    towDiversions.delete(d);
    diversion = undefined;
    d.routeT = 0;
  }
  const towCar = opts.pickup ?? opts.load;
  let corner = towCorners.get(d);
  if (corner && (corner.tx !== tx || corner.ty !== ty || !d.route.length)) {
    towCorners.delete(d);
    corner = undefined;
  }
  if (corner && Math.hypot(P.x-corner.progressX, P.y-corner.progressY) >= 0.75) {
    corner.progressAt = w.time;
    corner.progressX = P.x;
    corner.progressY = P.y;
  }
  const committed = corner && w.time - corner.progressAt < 5 &&
    (corner.entry.ex-P.x)*corner.entry.hx + (corner.entry.ey-P.y)*corner.entry.hy < v.spec.length/2 - 1;
  if (v.recoveryDriver) w.traceStep?.(v.spec.id, 'Signal and junction clearance');
  const trafficStop = !opts.local && !committed && v.recoveryDriver && towTrafficStop(w, v, d, dt, opts, tx, ty);
  if (v.recoveryDriver) w.traceStep?.(v.spec.id, 'Flatbed lane alignment');
  if (v.recoveryDriver && !opts.load && straightenFlatbed(w,v,!!trafficStop && v.ctl.handbrake,dt,d)) return dist;
  if (trafficStop && v.ctl.handbrake) return dist;
  const trafficThrottle = v.ctl.throttle;
  if (v.recoveryDriver) w.traceStep?.(v.spec.id, 'Turn onto pickup street');
  if (!opts.local && !diversion && !committed && v.recoveryDriver && opts.pickup && tx === opts.pickup.body.x && ty === opts.pickup.body.y &&
      dist < 80 && turnToPickup(w, v, d, opts.pickup, dt)) {
    if (trafficStop && !v.ctl.handbrake) v.ctl.throttle = Math.min(v.ctl.throttle, trafficThrottle);
    return dist;
  }
  if (trafficStop) return dist;
  if (v.recoveryDriver) w.traceStep?.(v.spec.id, 'Escape blocked road');
  if (!opts.local && !committed && v.recoveryDriver && dist > opts.stopAt + 3 && clearTowRoad(w, v, towCar, tx, ty, dt, blockedOnRoad)) {
    d.why = v.ctl.handbrake ? 'tow recovery waiting for space' : 'tow recovery';
    d.route.length = 0;
    d.routeT = 0;
    return dist;
  }
  if (!committed && v.recoveryDriver && (towCar || opts.returning)) {
    w.traceStep?.(v.spec.id, 'Follow passing path');
    const pass = followTowPass(w, v, towCar, dt);
    if (pass) {
      towCorners.delete(d);
      d.sampledAt = w.time;
      if (pass.maneuver) d.why = 'tow retreating from pass';
      else {
        const hazards = clearance(w, v, false, true, [pass]);
        driveTow(w, v, d, pass.x, pass.y, pass.hold ? 0 : Math.min(4, hazards.cap), dt);
      }
      return dist;
    }
  }
  if (v.recoveryDriver) w.traceStep?.(v.spec.id, 'Check oncoming traffic');
  if (!committed && !opts.ram && (resolveStandoff(w,v,dt) || avoidHeadOn(w, v, dt))) return dist;
  const fast = opts.speed ?? Math.min(v.spec.maxSpeed * 0.92, 30);
  const tow = !!v.recoveryDriver;
  if (tow) w.traceStep?.(v.spec.id, 'Lane clearance and steering target');
  const clear = clearance(w, v, !tow);
  if (tow) d.blocker = clear.blocker || undefined;
  const approachTow = (gx: number, gy: number, speed: number, curve?: DriveState['pts']) => {
    const traffic = curve ? clearance(w, v, false, true, curve) : clear;
    w.traceStep?.(v.spec.id, 'Select passing path');
    const pass = !committed && (towCar || opts.returning) && dist > opts.stopAt &&
      towPass(w, v, towCar, {x: gx, y: gy}, w.vehicles.get(traffic.blocker));
    if (pass && pass.reverse) {
      v.ctl.steer = 0;
      v.ctl.handbrake = false;
      v.ctl.throttle = clamp((-1.6 - forwardSpeed(b)) * 0.7, -1, 1);
      return;
    }
    if (pass) {
      const hazards = clearance(w, v, false, true, [pass]);
      driveTow(w, v, d, pass.x, pass.y, pass.hold ? 0 : Math.min(4, hazards.cap), dt);
    } else driveTow(w, v, d, gx, gy, Math.min(speed, traffic.cap), dt, !!curve);
  };
  if (opts.local) {
    // Local lanes have no traffic lights or graph edges. Keep normal obstruction
    // and pedestrian clearance, without snapping back to a parallel through road.
    const target = Math.min(fast, Math.sqrt(8 * Math.max(0, dist - opts.stopAt)), clear.cap);
    if (tow) driveTow(w, v, d, tx, ty, target, dt, dist < 14);
    else if (!unstick(w, v, d, target, dt)) steerTo(v, tx, ty, target, false, undefined, dist < 14);
    return dist;
  }
  if (tow && !corner && d.route.length >= 2) {
    const node = w.city.nodes[d.route[0]];
    const incoming = w.map.nearestSegment(P.x, P.y).seg;
    const outgoing = segBetween(w, node.id, d.route[1]);
    if (outgoing && node.segs.includes(incoming.id) && towBend(incoming, outgoing, node) &&
        (dist > 45 || w.map.nearestSegment(T.x,T.y).seg !== incoming)) {
      const entry = laneOf(w, incoming, incoming.b === node.id ? 1 : -1, 0);
      const front = (entry.ex-P.x)*entry.hx + (entry.ey-P.y)*entry.hy;
      const aligned = Math.cos(b.angle)*entry.hx + Math.sin(b.angle)*entry.hy;
      if (front >= -1 && front <= 14 && aligned > 0.85 &&
          Math.abs((P.y-entry.ey)*entry.hx - (P.x-entry.ex)*entry.hy) < LANE_W) {
        const exit = laneOf(w, outgoing, outgoing.a === node.id ? 1 : -1, 0);
        // Leave the lifted end room to straighten beside opposing traffic.
        if (v.wheelLoad) { exit.sx -= exit.hy * 0.55; exit.sy += exit.hx * 0.55; }
        const pts = towCurve(entry, exit);
        pts.push({x: exit.sx + exit.hx*12, y: exit.sy + exit.hy*12});
        corner = {pts, entry, exit, tx, ty, progressAt: w.time, progressX: P.x, progressY: P.y};
        towCorners.set(d, corner);
      }
    }
  }
  if (corner) {
    const {exit, pts} = corner;
    const along = (P.x-exit.sx)*exit.hx + (P.y-exit.sy)*exit.hy;
    if (along < (v.wheelLoad ? 12 : 4)) {
      while (pts.length > 1) {
        const a = pts[0], next = pts[1];
        if ((P.x-a.x)*(next.x-a.x) + (P.y-a.y)*(next.y-a.y) < 0) break;
        pts.shift();
      }
      if (committed) reserveTowCorner(w, v, pts);
      const aim = laneAim(P, corner, clamp(v.spec.width + Math.abs(forwardSpeed(b))*0.15, 2, 4));
      const cornerSpeed = Math.sqrt((v.spec.maxLateral ?? 4)*(v.spec.minTurnRadius ?? 4));
      approachTow(aim.x, aim.y, Math.min(fast, cornerSpeed), pts);
      return dist;
    }
    towCorners.delete(d);
    if (diversion && d.route[0] === corner.entry.to.id) d.route.shift();
    d.routeT = 0;
  }
  // A shop can be halfway down a long block. Once on its street (including
  // either end junction), the entrance is the destination, even beyond 45 m.
  const street = opts.frontage;
  const half = street ? street.width / 2 : 0;
  const onFrontage = street && P.x >= street.x0 - half && P.x <= street.x1 + half
    && P.y >= street.y0 - half && P.y <= street.y1 + half;
  const behindTruck = tow && dist > Math.max(opts.stopAt + 2, 10) && w.map.onRoad(P.x, P.y) &&
    (T.x - P.x) * Math.cos(b.angle) + (T.y - P.y) * Math.sin(b.angle) < -4;
  // A destination just beyond the next junction can have that junction as
  // its nearest node. Aim down its receiving lane instead of at the node center.
  const goalRoad = tow && !street && dist < 75 ? w.map.nearestSegment(T.x,T.y).seg : undefined;
  const alignedGoal = goalRoad && Math.abs(goalRoad.axis === 'h' ? T.y-P.y : T.x-P.x) < 0.8 &&
    (T.x-P.x)*Math.cos(b.angle) + (T.y-P.y)*Math.sin(b.angle) > dist*0.98 &&
    w.map.onRoad(T.x,T.y);
  // A clear sight line across the corner of a block is not a drivable shortcut.
  // Off-street pickups make their final approach from their own frontage.
  let directStreet = true;
  if (tow && w.map.onRoad(P.x, P.y) && dist < 45) {
    if (!w.map.onRoad(T.x, T.y)) {
      directStreet = w.map.nearestSegment(P.x,P.y).seg === w.map.nearestSegment(T.x,T.y).seg;
    } else {
      for (let along = 1; along < dist; along++) {
        if (!w.map.onRoad(P.x + (T.x-P.x)*along/dist, P.y + (T.y-P.y)*along/dist)) {
          directStreet = false;
          break;
        }
      }
    }
  }
  // A parallel parkway may be closer than the street carrying us to the yard.
  const atFrontage = street && onFrontage && (w.map.nearestSegment(P.x, P.y).seg === street ||
    (w.city.geography?.valley && street.ux === undefined && Math.abs(street.axis === 'h' ? P.y-street.y0 : P.x-street.x0) < half));
  const reachable = tow && street ? atFrontage : dist < 45 || onFrontage || alignedGoal;
  // Nothing in the way short of where it'd stop. (Someone lying behind a hedge or a post by the
  // curb is walked to: a crew gets out within reach. A tow truck's line must be clear all the way.)
  const sight = reachable ? w.statics.raycast(b.x, b.y, tx, ty, 1) : null;
  const clearLine = !sight || (!tow && sight.t * dist > dist - opts.stopAt);
  if (!diversion && !behindTruck && reachable && directStreet && P.f === T.f && clearLine) {
    let target = dist <= opts.stopAt ? 0 : opts.ram ? fast : Math.min(fast, Math.sqrt(2 * 8 * Math.max(0, dist - opts.stopAt)));
    if (!opts.ram) target = Math.min(target, clear.cap + (tow ? 0 : 2));
    if (tow) {
      // Approach along our side of the street until the final pickup or yard turn.
      const seg = street && w.city.geography?.valley ? street : w.map.nearestSegment(P.x, P.y).seg;
      let gx = T.x, gy = T.y;
      if (dist > 13 && w.map.onRoad(P.x, P.y)) {
        const ux = seg.ux ?? (seg.axis === 'h' ? 1 : 0), uy = seg.uy ?? (seg.axis === 'v' ? 1 : 0);
        const along = ux*(T.x-P.x) + uy*(T.y-P.y);
        const across = ux*(T.y-P.y) - uy*(T.x-P.x);
        if (Math.abs(along) > Math.abs(across) && Math.abs(ux*Math.cos(b.angle)+uy*Math.sin(b.angle)) > 0.7) {
          const dir = Math.sign(along);
          if (seg.ux === undefined) {
            if (seg.axis === 'h') { gx = P.x + dir * 8; gy = seg.y0 + dir * LANE_W / 2; }
            else { gx = seg.x0 - dir * LANE_W / 2; gy = P.y + dir * 8; }
          } else {
            const ahead = ux*(P.x-seg.x0) + uy*(P.y-seg.y0) + dir*8;
            gx = seg.x0 + ahead*ux - uy*dir*LANE_W/2;
            gy = seg.y0 + ahead*uy + ux*dir*LANE_W/2;
          }
        }
      }
      approachTow(gx, gy, target);
      return dist;
    }
    if (unstick(w, v, d, Math.max(target, 3), dt)) return dist;
    steerTo(v, T.x, T.y, target);
    return dist;
  }
  d.routeT -= dt;
  if ((!diversion && d.routeT <= 0) || !d.route.length) {
    planDriveRoute(w, v, d, tx, ty, opts);
  }
  let gx = T.x, gy = T.y;
  if (d.route.length) {
    const n = w.city.nodes[d.route[0]];
    if (Math.hypot(n.x - P.x, n.y - P.y) < 9 && d.route.length > 1) d.route.shift();
    const cur = w.city.nodes[d.route[0]];
    const nxt = d.route[1] !== undefined ? w.city.nodes[d.route[1]] : null;
    gx = cur.x; gy = cur.y;
    // At the junction nearest the target but still too far off to head straight for it (a long
    // block): on along the street to the point of it nearest the target, not round in circles at
    // the junction.
    if (!nxt) {
      const near = w.map.nearestSegment(T.x, T.y);
      const s = near.seg, t = near.t;
      const sx = s.ux !== undefined ? s.x0 + s.ux * t : s.axis === 'h' ? s.x0 + t : s.x0;
      const sy = s.uy !== undefined ? s.y0 + s.uy * t : s.axis === 'h' ? s.y0 : s.y0 + t;
      // At the junction, or already on the way from it (no further from that point than it is).
      const toS = Math.hypot(sx - P.x, sy - P.y);
      if (Math.hypot(cur.x - P.x, cur.y - P.y) < 12 || toS <= Math.hypot(sx - cur.x, sy - cur.y) + 4) { gx = sx; gy = sy; }
    }
    // Keep to the right-hand lane of the segment ahead. Up to the junction, our own lane on the street
    // we're on: aiming at the next street's lane from far back cuts across the center line toward a
    // left turn, head-on into whoever's coming the other way.
    const seg = nxt ? segBetween(w, cur.id, nxt.id) : null;
    const incoming = w.map.nearestSegment(P.x, P.y).seg;
    if (incoming && (incoming.a === cur.id || incoming.b === cur.id) &&
        Math.hypot(cur.x - P.x, cur.y - P.y) > Math.max(cur.wv, cur.wh) / 2 + 2) {
      const lane = laneOf(w, incoming, incoming.b === cur.id ? 1 : -1, 0);
      // Track the lane of the approach, even when the *next* block turns.
      const along = Math.min(10, (cur.x - P.x) * lane.hx + (cur.y - P.y) * lane.hy);
      const forward=(lane.ex-P.x)*lane.hx+(lane.ey-P.y)*lane.hy;
      // A generated junction may place the stop line well upstream of
      // the node. Once cleared, never steer a passing truck back at it.
      const back = tow && w.city.geography?.valley ? forward-along : Math.max(0,forward-along);
      gx=lane.ex-back*lane.hx;
      gy=lane.ey-back*lane.hy;
    } else if (incoming && !nxt && tow && Math.abs(incoming.axis === 'h' ? T.y-P.y : T.x-P.x) < LANE_W &&
        (T.x-P.x)*Math.cos(b.angle) + (T.y-P.y)*Math.sin(b.angle) > 0) {
      gx = T.x; gy = T.y;
    } else if (seg && nxt) {
      const u=outward(seg,cur);
      gx-=u.y*1.8;gy+=u.x*1.8;
    }
  }
  const turnAhead = Math.abs(angleDiff(b.angle, Math.atan2(gy - P.y, gx - P.x))) > 0.5;
  let target = turnAhead && Math.hypot(gx - P.x, gy - P.y) < 30 ? 10 : fast;
  // A corner at the junction we're coming up to: brake for it before we get there, not in it.
  if (d.route.length > 1) {
    const n0 = w.city.nodes[d.route[0]], n1 = w.city.nodes[d.route[1]];
    const toNode = Math.hypot(n0.x - P.x, n0.y - P.y);
    const bend = Math.abs(angleDiff(b.angle, Math.atan2(n1.y - n0.y, n1.x - n0.x)));
    if (bend > 0.7 && toNode < 28) {
      const radius = v.spec.minTurnRadius ?? 4;
      const cornerSpeed = Math.sqrt((v.spec.maxLateral ?? 4) * radius);
      const brakingRoom = Math.max(0, toNode - Math.max(n0.wh, n0.wv)/2 - v.spec.length/2);
      const cap = tow ? Math.sqrt(cornerSpeed**2 + 4*brakingRoom) : 6 + toNode*0.25;
      target = Math.min(target, cap);
    }
  }
  if (tow) {
    approachTow(gx, gy, target);
    return dist;
  }
  target = Math.min(target, clear.cap + 4);
  // Lights and siren on: traffic pulls over to the right, so go by on the left when it's clear. With
  // traffic coming the other way (pulling over to its own right), up the middle and slower: the
  // other lane's curb is where it goes, and a car there would box us in against it.
  if (v.siren && clear.cap < 10 && !turnAhead && laneClear(w, v)) {
    const oncoming = oncomingAhead(w, v), off = oncoming ? 1.8 : 3.6;
    gx += Math.sin(b.angle) * off; gy -= Math.cos(b.angle) * off;
    target = Math.max(target, Math.min(fast, oncoming ? 8 : 13));
  }
  if (unstick(w, v, d, Math.max(target, 3), dt)) return dist;
  steerTo(v, gx, gy, target);
  return dist;
}

/** Helicopter flight: climb, turn toward target, hover at a standoff distance. */
export function flyTo(w: World, v: Vehicle, tx: number, ty: number, standoff: number, dt: number): number {
  const b = v.body;
  const dist = Math.hypot(tx - b.x, ty - b.y);
  const cruiseAlt = 32;
  v.ctl.up = b.alt < cruiseAlt - 2;
  v.ctl.down = b.alt > cruiseAlt + 4;
  if (b.alt < 6) { v.ctl.throttle = 0; v.ctl.steer = 0; return dist; }
  const want = Math.atan2(ty - b.y, tx - b.x);
  v.ctl.steer = clamp(angleDiff(b.angle, want) * 1.8, -1, 1);
  const closing = dist - standoff;
  v.ctl.throttle = clamp(closing / 25, -0.6, 1) * (Math.abs(angleDiff(b.angle, want)) < 1.2 ? 1 : 0.2);
  void dt;
  return dist;
}
