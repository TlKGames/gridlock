import { survey,station } from '../../../shared/world/roadSurface';
import { driveways, insideApron, type Apron } from '../../../shared/world/driveway';
import { WORLD } from '../../../shared/world/worldSpec';
import { Heap } from '../../../shared/heap';
import { TICK_HZ } from '../../../shared/protocol';
import type { Destination } from './commute';
import { parkedAngle, parkingFits } from './parking';
import { lotLayout, DRIVE_WIDTH, BAY_DEPTH, BAY_WIDTH } from '../../../shared/world/parkingLayout';
// Find short forward/reverse maneuvers into the adjacent travel lane using the
// same steering and acceleration as the live car. Departures and blocked-road recovery share this search.
import { angleDiff, clamp, type Rect } from '../../../shared/math';
import { emptyControls, forwardSpeed, rollingYawRate, stepVehicle, trailerCentre, type Body } from '../../../shared/sim/physics';
import { obbVsObb, type Obb } from '../../../shared/sim/dynamic';
import { DIR_VEC, LANE_W } from '../../../shared/world/cityTypes';
import type { DriveState, Vehicle } from '../entities';
import type { World } from '../world';
import { exitClear, occupiesRoad } from './junctions';
import { findRoute, laneOf, type LanePoints } from './route';
import { aiNow } from '../determinism';

interface Move { speed: number; steer: number; duration?: number }
interface LaneSection { x: number; y: number; hx: number; hy: number; length: number }
interface Maneuver extends LaneSection {
  completeTurn?: boolean;
  docking?: boolean;
  approachLane?: LanePoints;
  standby?: boolean;
  curbMerge?: boolean;
  onStreet?: boolean;
  reenterStreet?: boolean;
  exitBlock?: Rect;
  curbAllowance?: number; // maximum tire intrusion during a loaded street recovery
  load?: Vehicle;
  rejectedBy?: number | 'curb' | 'terrain' | 'pedestrian';
  driveway?: Apron;
  bay?: number;
  road?: LaneSection & { width: number };
  move: Move;
  left: number;
  plan: Move[];
}
const exits = new WeakMap<Vehicle, Maneuver>();
// Stagger expensive searches when many shifts end on the same server tick.
const lastSearch = new WeakMap<World, number>();
const flatbedTurn = new WeakMap<World, number>();

function takeSearchTurn(w: World, v: Vehicle): boolean {
  const flatbed = !!v.recoveryDriver && v.spec.id === 'towtruck';
  const tick = Math.round(w.time * TICK_HZ);
  if (lastSearch.get(w) === w.time) {
    // Civilian AI runs first. A denied flatbed gets the existing slot on
    // the next tick, even if another parking search still has work to do.
    if (flatbed) flatbedTurn.set(w, tick + 1);
    return false;
  }
  if (!flatbed && flatbedTurn.get(w) === tick) return false;
  lastSearch.set(w, w.time);
  return true;
}
const hold = { speed: 0, steer: 0 };

function exitFor(w: World, index: number, car?: Vehicle): Maneuver {
  const bay = w.city.parking[index];
  let x = bay.x, y = bay.y;
  const lot = bay.lot === undefined ? undefined : w.city.lots[bay.lot];
  if (lot && lot.front !== -1) {
    const r = lot.rect, [dx, dy] = DIR_VEC[lot.front];
    x = (r.x0 + r.x1 + dx * (r.x1 - r.x0)) / 2;
    y = (r.y0 + r.y1 + dy * (r.y1 - r.y0)) / 2;
  }
  const { seg } = w.map.nearestSegment(x, y);
  const right = seg.axis === 'h' ? bay.y - seg.y0 : seg.x0 - bay.x;
  const lane = laneOf(w, seg, right >= 0 ? 1 : -1, seg.lanes - 1);
  let frontBlocked = false;
  if (bay.lot === undefined && car) {
    w.vehiclesNear(bay.x, bay.y, car.spec.length + 8, other => {
      if (other === car || !occupiesRoad(other)) return;
      const dx = other.body.x-bay.x, dy = other.body.y-bay.y;
      const along = dx*lane.hx + dy*lane.hy;
      const across = Math.abs(dx*lane.hy - dy*lane.hx);
      if (along > 0 && along < (car.spec.length+other.spec.length)/2 + 4 &&
          across < (car.spec.width+other.spec.width)/2) frontBlocked = true;
    });
  }
  if (car && !frontBlocked && (bay.lot === undefined || !car.recoveryDriver)) {
    // Pull forward into the receiving lane; the nearest point on the lane
    // would reward a sharp sideways shunt next to the parked car.
    const distance = (x-lane.sx)*lane.hx + (y-lane.sy)*lane.hy;
    const length = Math.hypot(lane.ex-lane.sx, lane.ey-lane.sy);
    const lead = Math.min(distance + 2*car.spec.length, length - 2);
    const merge = waypoint(lane.sx + lead*lane.hx, lane.sy + lead*lane.hy, lane.hx, lane.hy);
    merge.curbMerge = true;
    merge.bay = index;
    merge.onStreet = true;
    if (bay.lot !== undefined) merge.driveway = driveways(w.map).get(bay.lot);
    return merge;
  }
  return { bay: index, x: lane.sx, y: lane.sy, hx: lane.hx, hy: lane.hy,
    length: Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy), move: hold, left: 0, plan: [] };
}

function distance(b: Body, e: Maneuver) {
  const x = b.x - e.x, y = b.y - e.y;
  const along = x * e.hx + y * e.hy;
  return Math.hypot(x * e.hy - y * e.hx, Math.max(0, 2 - along, along - e.length + 2));
}
function error(b: Body, e: Maneuver) {
  return distance(b, e) + 2.5 * Math.abs(angleDiff(b.angle, Math.atan2(e.hy, e.hx)));
}
function throttle(b: Body, speed: number) { return clamp((speed - forwardSpeed(b)) * 0.65, -1, 1); }

interface Traffic {
  cars: Vehicle[];
  people: Body[];
  projected?: Map<number, Obb[]>;
}

function surroundings(w: World, v: Vehicle, exclude?: Vehicle): Traffic {
  const cars: Vehicle[] = [];
  w.vehiclesNear(v.body.x, v.body.y, 45, o => { if (o !== v && o !== exclude && (!o.towedBy || (o.liftedEnd && o.towedBy !== v.id)) && o.body.alt < 2) cars.push(o); });
  const people: Body[] = [];
  w.pedsNear(v.body.x, v.body.y, 35, p => { if (!p.vehicle && !p.dead) people.push(p.body); });
  return { cars, people };
}

// All branches in a search slice see the same traffic. Project each obstacle once
// per look-ahead time. The next tick supplies a fresh set of bodies and projections.
function projectedTraffic(nearby: Traffic, t: number): Obb[] {
  const cached = nearby.projected?.get(t);
  if (cached) return cached;
  const boxes: Obb[] = [];
  for (const car of nearby.cars) {
    const b = car.body;
    boxes.push({ id: car.id, x: b.x + b.vx * t, y: b.y + b.vy * t, angle: b.angle,
      hl: car.spec.length / 2 + Math.min(5, Math.hypot(b.vx, b.vy) * 0.45), hw: car.spec.width / 2 });
  }
  for (const p of nearby.people) {
    boxes.push({ x: p.x + p.vx * t, y: p.y + p.vy * t, angle: 0, hl: 0.45, hw: 0.45 });
  }
  nearby.projected?.set(t, boxes);
  return boxes;
}

function rollout(w: World, v: Vehicle, from: Body, move: Move, steps: number, e: Maneuver, nearby: Traffic, elapsed = 0) {
  const b = { ...from }, ctl = emptyControls();
  ctl.steer = move.steer;
  // Transient poses never escape this rollout. A candidate tests up to eight steps.
  const ours = { x: 0, y: 0, angle: 0, hl: v.spec.length / 2 + 0.12, hw: v.spec.width / 2 + 0.08 };
  for (let i = 1; i <= steps; i++) {
    const prevX = b.x, prevY = b.y, prevAngle = b.angle;
    ctl.throttle = throttle(b, move.speed);
    if (stepVehicle(b, v.spec, ctl, 0.1, w.statics, true) || w.map.isWater(b.x, b.y)) {
      e.rejectedBy = 'terrain';
      return;
    }
    ours.x = b.x; ours.y = b.y; ours.angle = b.angle;
    ours.hl = v.spec.length / 2 + 0.12; ours.hw = v.spec.width / 2 + 0.08;
    if (e.approachLane) {
      const lane = e.approachLane;
      const toLine = (lane.ex-b.x)*lane.hx + (lane.ey-b.y)*lane.hy;
      const fromJunction = (b.x-lane.sx)*lane.hx + (b.y-lane.sy)*lane.hy;
      const yaw = b.angle - Math.atan2(e.hy, e.hx);
      const extent = ours.hl*Math.abs(Math.cos(yaw)) + ours.hw*Math.abs(Math.sin(yaw));
      if (extent >= Math.min(toLine, fromJunction)) return;
    }
    if (e.onStreet || e.driveway) {
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      // Tires determine curb access. Obstacles and people still see the full body.
      const useTyres = e.driveway || e.curbMerge || e.curbAllowance !== undefined;
      const axle = useTyres ? v.spec.length * 0.35 : ours.hl;
      const track = useTyres ? v.spec.width * 0.46 : ours.hw;
      for (let corner = 0; corner < 4; corner++) {
        const end = corner & 2 ? axle : -axle, side = corner & 1 ? track : -track;
        const x = b.x + c * end - s * side, y = b.y + s * end + c * side;
        if (w.map.onRoad(x, y)) continue;
        const gate = e.driveway;
        if (gate && ((x-gate.x)*gate.fx + (y-gate.y)*gate.fy <= 0 || insideApron(gate, x, y))) continue;
        // A stranded flatbed may already overhang a curb. Let that corner
        // retreat toward the street, while checking the entire swept body.
        if (!e.reenterStreet || w.map.isWater(x, y)) { e.rejectedBy = 'curb'; return; }
        const block = w.map.blockAt(x, y);
        if (!block) return;
        if (e.curbAllowance && w.map.onRoad(b.x,b.y)) {
          const r = block.rect;
          const depth = Math.min(x-r.x0, r.x1-x, y-r.y0, r.y1-y);
          if (depth >= 0 && depth <= e.curbAllowance) continue;
        }
        const pc = Math.cos(prevAngle), ps = Math.sin(prevAngle);
        const px = prevX + pc * end - ps * side, py = prevY + ps * end + pc * side;
        const r = block.rect;
        // A truck starting wholly on the forecourt needs turning room.
        // Keep the maneuver on its original block and the receiving road.
        if (e.exitBlock === r) continue;
        if (w.map.blockAt(px, py) !== block) return;
        const withdrawing = (b.x >= r.x1 && x > px) || (b.x <= r.x0 && x < px) ||
          (b.y >= r.y1 && y > py) || (b.y <= r.y0 && y < py);
        if (!withdrawing) return;
      }
    }
    if (e.road) {
      const road = e.road, dx = b.x - road.x, dy = b.y - road.y;
      const across = Math.abs(dx * road.hy - dy * road.hx), along = dx * road.hx + dy * road.hy;
      const yaw = b.angle - Math.atan2(road.hy, road.hx);
      if (across + Math.abs(Math.sin(yaw)) * ours.hl + Math.abs(Math.cos(yaw)) * ours.hw > road.width / 2 ||
          along < ours.hl || along > road.length - ours.hl) return;
    }
    if (e.load) {
      // The winch carries the load centered 1.5 m behind the truck center.
      ours.hl = Math.max(ours.hl, 1.5 + e.load.spec.length/2);
      ours.hw = Math.max(ours.hw, e.load.spec.width/2);
      if (w.statics.resolveObb({ x: b.x, y: b.y, angle: b.angle }, ours.hl, ours.hw)) {
        e.rejectedBy = 'terrain';
        return;
      }
    }
    const t = elapsed + i * 0.1;
    for (const obstacle of projectedTraffic(nearby, t)) {
      const hit = obbVsObb(ours, obstacle);
      if (!hit) continue;
      if (obstacle.id === undefined) { e.rejectedBy = 'pedestrian'; return; }
      // If bumpers already touch, allow only movement that separates them.
      const before = obbVsObb({ x: prevX, y: prevY, angle: prevAngle, hl: ours.hl, hw: ours.hw }, obstacle);
      if (!before || hit.depth >= before.depth) {
        e.rejectedBy = obstacle.id;
        return;
      }
    }
  }
  return b;
}

interface ParkingSearch {
  origin: Body;
  movingPickup: boolean;
  moves: Generator<void, Move[], Traffic>;
}
const parkingSearches = new WeakMap<Maneuver, ParkingSearch>();
const PICKUP_REST_SPEED = 0.08;
const MOVING_PICKUP_EXPANSIONS = 90;
const MANOEUVRE_SLICE_MS = 2;

function* searchMoves(w: World, v: Vehicle, e: Maneuver, nearby: Traffic,
    maxExpansions = e.completeTurn || e.docking ? 440 : 90, sliceCandidates = false): Generator<void, Move[], Traffic> {
  const start = error(v.body, e);
  const precise = e.completeTurn || e.docking;
  const ticks = e.standby && start < 3 ? 4 : 8;
  const speeds = e.docking ? [1.6, -1.4] : [3, -2.5];
  const resolution = e.docking ? 4 : 1;
  const steering = e.docking || e.curbAllowance !== undefined ? [0, -0.35, 0.35, -0.8, 0.8] : [0, -0.8, 0.8];
  // A single candidate per tick can outlive the pickup timeout. Compare a
  // flatbed turn's forward and reverse arcs from the same traffic snapshot.
  // Loaded docking has more steering angles, so split it by direction.
  // Every node still yields, and run() rechecks each move against live traffic.
  const flatbed = v.recoveryDriver && v.spec.id === 'towtruck';
  const batch = flatbed && e.completeTurn ? speeds.length * steering.length :
    flatbed && e.load ? steering.length : 1;
  type Node = { b: Body; cost: number; time: number; rank: number; parent?: Node; move?: Move };
  const nodes: Node[] = [{ b: { ...v.body }, cost: 0, time: 0, rank: start }];
  // The previous stable sort popped the most recently added move on a tie.
  const open = new Heap(true);
  open.push(0, start);
  const seen = new Set<string>();
  let best = start, choice: Node | undefined;
  search: for (let n = 0; n < maxExpansions && open.size && (precise || best > 0.9); n++) {
    const node = nodes[open.pop()[0]];
    let candidates = 0;
    for (const speed of speeds) for (const steer of steering) {
      if (sliceCandidates && candidates === batch) {
        nearby = yield;
        candidates = 0;
      }
      candidates++;
      nearby.projected ??= new Map();
      const move = { speed, steer, duration: ticks * 0.1 };
      const b = rollout(w, v, node.b, move, ticks, e, nearby, e.completeTurn ? node.time : 0);
      if (!b) continue;
      const key = [Math.round(b.x * resolution), Math.round(b.y * resolution), Math.round(Math.atan2(Math.sin(b.angle), Math.cos(b.angle)) * 5 * resolution), Math.sign(forwardSpeed(b))].join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const remaining = error(b, e);
      // Penalize repeated gear changes when a detour crosses a sloped lane.
      const shunt = (e.road || e.docking || e.curbAllowance !== undefined) && node.move && Math.sign(node.move.speed) !== Math.sign(speed);
      const steeringChange = e.load && node.move ? Math.abs(steer-node.move.steer) : 0;
      const cost = node.cost + (speed < 0 ? 1.2 : 1) + (shunt ? (e.load ? 4 : 1.5) : 0) + steeringChange;
      const next = { b, parent: node, move, cost, time: node.time + ticks * 0.1, rank: cost + 2 * remaining };
      if (precise && reached(w, v, b, e)) {
        choice = next;
        break search;
      }
      if (!e.completeTurn && remaining < best - 0.05) { best = remaining; choice = next; }
      open.push(nodes.length, next.rank);
      nodes.push(next);
    }
    nearby = yield;
  }
  const plan: Move[] = [];
  for (let node = choice; node?.move; node = node.parent) plan.push(node.move);
  plan.reverse();
  return e.completeTurn || (e.docking && choice && reached(w, v, choice.b, e)) ? plan : plan.slice(0, 3);
}

function movedFrom(origin: ParkingPose, now: ParkingPose) {
  return Math.hypot(origin.x - now.x, origin.y - now.y) > 0.6 || Math.abs(angleDiff(origin.angle, now.angle)) > 0.2;
}

function planMoveSlice(w: World, v: Vehicle, e: Maneuver, nearby: Traffic, budgetMs?: number): Move[] | undefined {
  let search = parkingSearches.get(e);
  const b = v.body;
  const movingPickup = budgetMs === undefined && !e.docking && Math.hypot(b.vx, b.vy) > PICKUP_REST_SPEED;
  if (!search || search.movingPickup !== movingPickup || movedFrom(search.origin, b)) {
    search = { origin: { ...b }, movingPickup,
      moves: searchMoves(w, v, e, nearby, movingPickup ? MOVING_PICKUP_EXPANSIONS : undefined, !movingPickup) };
    parkingSearches.set(e, search);
  }
  // A moving flatbed needs a short search from its current velocity. Once stopped
  // it can exhaust the larger search over multiple ticks without losing its turning arc.
  // Civilian parking is resumable at each steering candidate. Leave the
  // moving pickup and service budgets intact, including tug/flatbed turns.
  const civil = !v.recoveryDriver && !v.serviceGoal && !v.publicService && !movingPickup;
  let remaining = civil ? 24 : Infinity;
  const budget = budgetMs ?? (movingPickup ? 10 : 4);
  const deadline = aiNow() + (civil ? Math.min(0.8, budget) : budget);
  do {
    const result = search.moves.next(nearby);
    if (result.done) {
      parkingSearches.delete(e);
      return result.value;
    }
  } while (--remaining > 0 && aiNow() < deadline);
}

const retreatSteps = new WeakMap<{x:number; y:number; angle:number}, Maneuver>();
export function retraceTowPass(w: World, truck: Vehicle, pose: {x:number; y:number; angle:number}, dt: number) {
  let step = retreatSteps.get(pose);
  if (!step) {
    step = waypoint(pose.x, pose.y, Math.cos(pose.angle), Math.sin(pose.angle));
    step.onStreet = true;
    retreatSteps.set(pose, step);
  }
  const moving = run(w, truck, step, dt);
  if (moving) reserveSwing(w, truck, step);
  else waitForPass(truck);
  return moving;
}

function waypoint(x: number, y: number, hx: number, hy: number): Maneuver {
  return { x: x - 2 * hx, y: y - 2 * hy, hx, hy, length: 4, move: hold, left: 0, plan: [] };
}
type ParkingPose = { x: number; y: number; angle: number };
const docking = new WeakMap<Vehicle, { pose: ParkingPose; step: Maneuver }>();

export function readyToFinishParking(v: Vehicle, pose: ParkingPose): boolean {
  if (finishingParking(v, pose)) return true;
  const distance = Math.hypot(v.body.x - pose.x, v.body.y - pose.y);
  // Let the forward arc straighten the car through the last meter.
  const path = arrivals.get(v)?.path;
  if (path && path.points[path.points.length-1] === pose) return distance < 0.5;
  return distance < 1.2 && Math.hypot(v.body.vx, v.body.vy) < 1.2;
}

export function finishingParking(v: Vehicle, pose: ParkingPose): boolean {
  return docking.get(v)?.pose === pose;
}

// Line up along the bay first, then creep along its axis to the stopping point.
// Both phases use the normal drivetrain, including when the car has to back up.
export function finishParking(w: World, v: Vehicle, pose: ParkingPose, dt: number, driveway?: Apron): boolean {
  let state = docking.get(v);
  if (!parkingFits(w, v.spec, pose, v)) {
    v.parkingTarget = undefined;
    docking.delete(v);
    waitForPass(v);
    return false;
  }
  if (state?.pose !== pose) {
    const angle = (v.parkingTarget?.spaces?.length ?? 0) > 1 ? pose.angle : parkedAngle(v.vin, v.body.angle, pose.angle);
    const hx = Math.cos(angle), hy = Math.sin(angle);
    const step = waypoint(pose.x, pose.y, hx, hy);
    step.docking = true;
    step.standby = !!v.recoveryDriver;
    step.driveway = driveway;
    state = {pose, step};
    docking.set(v, state);
  }
  const step = state.step, b = v.body;
  const dx = pose.x - b.x, dy = pose.y - b.y;
  // End a lot maneuver as soon as the body is straight and fully inside
  // its assigned stripes. Chasing the exact center can require another shunt.
  const index = w.registry.parkingIndex(pose.x, pose.y);
  if (index !== undefined && w.city.parking[index]?.lot !== undefined) {
    const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
    const yaw = angleDiff(b.angle, pose.angle);
    const cos = Math.abs(Math.cos(yaw)), sin = Math.abs(Math.sin(yaw));
    const length = v.spec.length * cos + v.spec.width * sin;
    const width = v.spec.width * cos + v.spec.length * sin;
    if (Math.abs(yaw) < 0.08 && Math.hypot(dx, dy) < 0.55 &&
        2 * Math.abs(dx*c + dy*s) + length < BAY_DEPTH &&
        2 * Math.abs(dy*c - dx*s) + width < BAY_WIDTH) {
      waitForPass(v);
      if (Math.hypot(b.vx, b.vy) > 0.05) return false;
      docking.delete(v);
      return true;
    }
  }
  const along = dx*step.hx + dy*step.hy, across = dy*step.hx - dx*step.hy;
  const yaw = angleDiff(b.angle, Math.atan2(step.hy, step.hx));
  if (Math.abs(across) > 0.08 || Math.abs(yaw) > 0.035) {
    run(w, v, step, dt);
    return false;
  }
  if (Math.abs(along) > 0.042) {
    // On a grade the last few centimetres can request less torque than
    // the truck needs to overcome gravity and rolling resistance.
    const speed = Math.sign(along) * clamp(Math.abs(along) * 1.7, step.standby ? 0.45 : 0, 1);
    const move = { speed, steer: clamp(Math.sign(along) * yaw + across * 0.65, -0.25, 0.25) };
    if (rollout(w, v, b, move, 4, step, surroundings(w, v))) {
      v.ctl.handbrake = false;
      v.ctl.steer = move.steer;
      v.ctl.throttle = throttle(b, move.speed);
    } else waitForPass(v);
    return false;
  }
  waitForPass(v);
  if (Math.hypot(b.vx, b.vy) > 0.05) return false;
  docking.delete(v);
  return true;
}

type Point = {x: number; y: number};
interface ArrivalPath { points: Point[]; cursor: number; blocked: number }

// Round both corners of the street -> aisle -> stall path together, so
// steering into the driveway leaves enough straight aisle for the next turn.
function arrivalPath(v: Vehicle, lot: LotLayout, bay: ParkingPose, lane: Point): ArrivalPath | undefined {
  const b = v.body, hx = -lot.fy, hy = lot.fx;
  if (v.spec.movement !== 'wheels' && v.spec.movement !== 'bike') return;
  if (Math.cos(b.angle)*hx + Math.sin(b.angle)*hy < 0.9) return;
  const forward = (lane.x-b.x)*hx + (lane.y-b.y)*hy;
  const entry = {x: b.x + hx*forward, y: b.y + hy*forward};
  const aisle = {x: lot.fx ? bay.x : lane.x, y: lot.fy ? bay.y : lane.y};
  const length = (entry.x-aisle.x)*lot.fx + (entry.y-aisle.y)*lot.fy;
  const span = Math.hypot(bay.x-aisle.x, bay.y-aisle.y);
  const radius = Math.min(5, forward, (length-0.3)/2, span-0.8);
  if (radius < (v.spec.minTurnRadius ?? v.spec.length*0.55)) return;
  const points: Point[] = [];
  function bend(corner: Point, ax: number, ay: number, bx: number, by: number) {
    for (let i = 0; i <= 10; i++) {
      const t = i*Math.PI/20;
      points.push({x: corner.x + radius*(ax*(Math.sin(t)-1) + bx*(1-Math.cos(t))),
        y: corner.y + radius*(ay*(Math.sin(t)-1) + by*(1-Math.cos(t)))});
    }
  }
  bend(entry, hx, hy, -lot.fx, -lot.fy);
  bend(aisle, -lot.fx, -lot.fy, Math.cos(bay.angle), Math.sin(bay.angle));
  points.push(bay);
  return {points, cursor: 0, blocked: 0};
}

function followArrival(w: World, v: Vehicle, path: ArrivalPath, gate: Maneuver, dt: number) {
  const b = v.body, points = path.points;
  while (path.cursor < points.length-1) {
    const a = points[path.cursor], next = points[path.cursor+1];
    if ((b.x-a.x)*(next.x-a.x) + (b.y-a.y)*(next.y-a.y) < 0) break;
    path.cursor++;
  }
  const last = points[points.length-1];
  const remaining = Math.hypot(last.x-b.x, last.y-b.y);
  const preview = clamp(v.spec.length*0.45, 1.5, 2.6);
  let x = b.x, y = b.y, left = preview;
  for (let i = path.cursor; i < points.length; i++) {
    const dx = points[i].x-x, dy = points[i].y-y, length = Math.hypot(dx, dy);
    const part = Math.min(1, left/Math.max(length, 0.001));
    x += part*dx; y += part*dy; left -= length;
    if (left <= 0) break;
  }
  const diff = angleDiff(b.angle, Math.atan2(y-b.y, x-b.x));
  const speed = Math.min(2.8, Math.sqrt(2*Math.max(0, remaining-0.15)));
  const vf = Math.max(1, forwardSpeed(b));
  const steer = clamp(2*vf*Math.sin(diff) /
    (Math.max(0.6, Math.hypot(x-b.x, y-b.y))*rollingYawRate(v.spec, vf)), -1, 1);
  const move = {speed, steer};
  if (Math.abs(diff) > 1.55 || !rollout(w, v, b, move, 7, gate, surroundings(w, v))) {
    waitForPass(v);
    path.blocked += dt;
    return;
  }
  path.blocked = 0;
  v.ctl.handbrake = false;
  v.ctl.steer = steer;
  v.ctl.throttle = throttle(b, speed);
}

const arrivals = new WeakMap<Vehicle, { goal: Destination; steps: Maneuver[]; phaseTime: number; bestError: number; path?: ArrivalPath }>();

// Give turning and reversing vehicles priority across both lanes.
// The short lease also covers an
// interrupted commute, a removed driver, or a vehicle taken by the player.
type LotLayout = NonNullable<ReturnType<typeof lotLayout>>;
const aisleUsers = new WeakMap<World['city']['lots'][number], { car: Vehicle; until: number }>();
const apronRetreats = new WeakMap<Vehicle, Maneuver>();
// If the arrival has no reverse path, let the departure back into its
// original stall. Only transfer the aisle after the stall is reached.
const bayRetreats = new WeakMap<Vehicle, { step: Maneuver; arrival: Vehicle; since: number; best: number }>();
const apronWait = new WeakMap<Vehicle, number>();
function aisleTurn(w: World, car: Vehicle, id: number, lot: LotLayout, entering: boolean) {
  const site = w.city.lots[id];
  const lease = aisleUsers.get(site);
  if (lease && lease.until >= w.time && w.vehicles.get(lease.car.id) === lease.car &&
    lease.car.seats[0]) {
    if (lease.car !== car) {
      const leaving = lease.car;
      if (!entering || leaving.departureBay === undefined || leaving.recoveryDriver) return false;
      // Once the departing car is straight in its outbound lane, an arrival
      // can use the other half of the mouth. Keep bay turns serialized.
      const dx = leaving.body.x - lot.x, dy = leaving.body.y - lot.y;
      const along = dx * lot.fx + dy * lot.fy;
      const across = dy * lot.fx - dx * lot.fy;
      const yaw = leaving.body.angle - Math.atan2(lot.fy, lot.fx);
      const reach = (leaving.spec.length * Math.abs(Math.sin(yaw)) +
        leaving.spec.width * Math.abs(Math.cos(yaw))) / 2;
      return Math.cos(yaw) > 0.94 && forwardSpeed(leaving.body) >= -0.1 &&
        along > -leaving.spec.length && across - reach > 0.15 && across + reach < DRIVE_WIDTH / 2;
    }
    lease.until = w.time + 0.6;
    return true;
  } else {
    // Among departures, let the one already nearest the mouth finish first.
    let first: Vehicle | undefined;
    let best = Infinity;
    for (const other of w.vehicles.values()) {
      if (!other.seats[0] || other.departureBay === undefined ||
        w.city.parking[other.departureBay]?.lot !== id) continue;
      const distance = Math.hypot(other.body.x - lot.x, other.body.y - lot.y);
      if (distance < best || (distance === best && (!first || other.id < first.id))) {
        first = other; best = distance;
      }
    }
    if (first && first !== car) return false;
    if (entering) {
      const gate = driveways(w.map).get(id);
      const end = gate?.span ?? 3;
      const corridor = {
        x: lot.x + lot.fx * (end - lot.length) / 2, y: lot.y + lot.fy * (end - lot.length) / 2,
        angle: Math.atan2(lot.fy, lot.fx), hl: (lot.length + end) / 2, hw: car.spec.width / 2 + 0.25
      };
      for (const other of w.vehicles.values()) {
        if (other !== car && occupiesRoad(other) && obbVsObb(corridor, {
          ...other.body,
          hl: other.spec.length / 2, hw: other.spec.width / 2
        })) return false;
      }
    }
  }
  aisleUsers.set(site, { car, until: w.time + 0.6 });
  return true;
}

function waitOutsideLot(w: World, car: Vehicle, id: number, lot: NonNullable<Destination['publicLot']>, dt: number) {
  let retreat = apronRetreats.get(car);
  if (!retreat) {
    const gate = driveways(w.map).get(id);
    const dx = car.body.x - lot.x, dy = car.body.y - lot.y;
    const depth = dx * lot.fx + dy * lot.fy;
    const lateral = dy * lot.fx - dx * lot.fy;
    if (gate && depth < gate.span + car.spec.length / 2 && Math.abs(lateral) < car.spec.length + 1) {
      const dir = lot.street.axis === 'h' ? -lot.fy : lot.fx;
      const lane = laneOf(w, lot.street, dir > 0 ? 1 : -1, lot.street.lanes - 1);
      const along = ((lot.x - lane.sx) * lane.hx + (lot.y - lane.sy) * lane.hy) - car.spec.length - 3;
      retreat = waypoint(lane.sx + along * lane.hx, lane.sy + along * lane.hy, lane.hx, lane.hy);
      retreat.driveway = gate;
      apronRetreats.set(car, retreat);
    }
  }
  if (retreat && run(w, car, retreat, dt, 'bounded')) {
    if (retreat.move !== hold) apronWait.delete(car);
    else {
      const since = apronWait.get(car) ?? w.time;
      apronWait.set(car, since);
      const other = aisleUsers.get(w.city.lots[id])?.car;
      const index = other?.departureBay;
      if (w.time - since > 3 && other && index !== undefined && !bayRetreats.has(other)) {
        const bay = w.city.parking[index];
        if (bay.lot === id && !other.recoveryDriver && parkingFits(w, other.spec, bay, other)) {
          const step = waypoint(bay.x, bay.y, Math.cos(bay.angle), Math.sin(bay.angle));
          step.driveway = driveways(w.map).get(id);
          bayRetreats.set(other, { step, arrival: car, since: w.time, best: Infinity });
        }
        apronWait.set(car, w.time);
      }
    }
    return;
  }
  apronWait.delete(car);
  apronRetreats.delete(car);
  waitForPass(car);
}

const failures = new WeakMap<Vehicle, { goal: Destination; until: number; curb: Destination }>();
const withdrawing = new WeakMap<Vehicle, Destination>();
const entranceWait = new WeakMap<Vehicle, { goal: Destination; elapsed: number }>();

function useCurbInstead(w: World, v: Vehicle, goal: Destination) {
  arrivals.delete(v);
  withdrawing.delete(v);
  entranceWait.delete(v);
  apronRetreats.delete(v);
  apronWait.delete(v);
  v.parkingTarget = undefined;
  failures.set(v, { goal, until: w.time + 180, curb: { ...goal, ...goal.fallback, publicLot: undefined } });
}

function yieldAtEntrance(w: World, v: Vehicle, goal: Destination, id: number, lot: NonNullable<Destination['publicLot']>, dt: number) {
  waitOutsideLot(w, v, id, lot, dt);
  if (!goal.fallback) return true;
  const previous = entranceWait.get(v);
  const elapsed = (previous?.goal === goal ? previous.elapsed : 0) + dt;
  entranceWait.set(v, {goal, elapsed});
  if (elapsed < 10) return true;
  if (apronRetreats.has(v)) {
    withdrawing.set(v, goal);
    return true;
  }
  useCurbInstead(w, v, goal);
  return false;
}

// A schedule change can arrive halfway through a bay turn. Leave via the
// original aisle before asking street navigation for the new route.
export function interruptLotArrival(w: World, v: Vehicle) {
  const index = v.parkingTarget?.index;
  const lot = arrivals.get(v)?.goal.publicLot;
  if (index === undefined || !lot || w.city.parking[index]?.lot !== lot.bays[0]?.spot.lot) return;
  arrivals.delete(v);
  docking.delete(v);
  v.parkingTarget = undefined;
  if ((v.body.x - lot.x) * lot.fx + (v.body.y - lot.y) * lot.fy < 0) v.departureBay = index;
}

// The side lane can be empty even when the front corner will sweep into
// the obstruction. Use the same short physics preview as parking maneuvers.
export function bypassClear(w: World, v: Vehicle, speed: number) {
  const move = { speed, steer: v.ctl.steer };
  return !!rollout(w, v, v.body, move, 8, waypoint(v.body.x, v.body.y, 0, 0), surroundings(w, v));
}

// Check a tighter steering lock against traffic, pedestrians and statics
// before using it to clear the outside of a turn.
export function brakeTurnClear(w: World, v: Vehicle, steer: number) {
  return !!rollout(w, v, v.body, { speed: 0, steer }, 6, waypoint(v.body.x, v.body.y, 0, 0), surroundings(w, v));
}

export function parkingGoal(w: World, v: Vehicle, goal?: Destination) {
  const failed = failures.get(v);
  return failed && failed.goal === goal && failed.until > w.time ? failed.curb : goal;
}

export function enterLot(w: World, v: Vehicle, goal: Destination, dt: number): boolean {
  const lot = goal.publicLot;
  if (!lot) return false;
  const id = lot.bays[0]?.spot.lot;
  if (id === undefined) return false;
  if (withdrawing.get(v) === goal) {
    const retreat = apronRetreats.get(v);
    if (retreat && run(w, v, retreat, dt, 'bounded')) return true;
    useCurbInstead(w, v, goal);
    return false;
  }
  let arrival = arrivals.get(v);
  if (arrival?.goal !== goal || !v.parkingTarget) arrival = undefined;
  if (!arrival) {
    const dx = lot.x - v.body.x, dy = lot.y - v.body.y;
    const ahead = dx * Math.cos(v.body.angle) + dy * Math.sin(v.body.angle);
    const facingDrive = Math.cos(v.body.angle) * lot.fx + Math.sin(v.body.angle) * lot.fy < -0.5 &&
      Math.abs(dx * lot.fy - dy * lot.fx) < BAY_WIDTH && ahead >= -1;
    if (!apronRetreats.has(v)) {
      if (Math.hypot(dx, dy) > 17 || ahead < -1) return false;
      if (!facingDrive && (dx * -Math.sin(v.body.angle) + dy * Math.cos(v.body.angle) < 0 ||
        w.map.nearestSegment(v.body.x, v.body.y).seg !== lot.street)) return false;
    }
    // Check the inbound half before turning off the street. A diagonal
    // abandoned vehicle can block this lane without touching the aisle center.
    if (goal.fallback && w.map.onRoad(v.body.x, v.body.y) && !facingDrive && !apronRetreats.has(v)) {
      const gate = driveways(w.map).get(id);
      if (gate) {
        const inbound = {
          x: gate.x + gate.fx * gate.span / 2 + gate.fy * DRIVE_WIDTH / 4,
          y: gate.y + gate.fy * gate.span / 2 - gate.fx * DRIVE_WIDTH / 4,
          angle: Math.atan2(gate.fy, gate.fx), hl: gate.span / 2 + v.spec.width / 2,
          hw: v.spec.width / 2 + 0.25
        };
        const blocked = surroundings(w, v).cars.some(other => !other.seats[0] &&
          Math.hypot(other.body.vx, other.body.vy) < 0.3 && obbVsObb(inbound,
            {...other.body, hl: other.spec.length / 2, hw: other.spec.width / 2}));
        if (blocked) {
          useCurbInstead(w, v, goal);
          return false;
        }
      }
    }
    if (!aisleTurn(w, v, id, lot, true)) return yieldAtEntrance(w, v, goal, id, lot, dt);
    entranceWait.delete(v);
    apronRetreats.delete(v);
    let spot;
    for (const bay of lot.bays) {
      const pose = w.registry.availableParking(v.spec,bay.index,v.vin);
      if (pose && parkingFits(w,v.spec,pose,v)) { spot = pose; break; }
    }
    if (spot) {
      v.parkingTarget = { ...spot, lot: goal.lot };
      const laneX = lot.x + lot.fy * DRIVE_WIDTH / 4, laneY = lot.y - lot.fx * DRIVE_WIDTH / 4;
      const aisleX = lot.fx ? spot.x : laneX, aisleY = lot.fy ? spot.y : laneY;
      // Start the turn before drawing level with the stall. Leave the full
      // driveway waypoint in place for spots immediately beside the entrance.
      const depth = (lot.x - aisleX)*lot.fx + (lot.y - aisleY)*lot.fy;
      const lead = Math.min(Math.max(0, depth), v.spec.minTurnRadius ?? v.spec.length * 0.7);
      arrival = {
        goal, phaseTime: 0, bestError: Infinity, path: arrivalPath(v, lot, v.parkingTarget, {x: laneX, y: laneY}), steps: [
          waypoint(laneX, laneY, -lot.fx, -lot.fy),
          waypoint(aisleX + lead*lot.fx, aisleY + lead*lot.fy, -lot.fx, -lot.fy),
          waypoint(spot.x, spot.y, Math.cos(spot.angle), Math.sin(spot.angle))
        ]
      };
      if (spot.lot !== undefined) arrival.steps[0].driveway = driveways(w.map).get(spot.lot);
      arrivals.set(v, arrival);
    }
  }
  if (arrival && arrival.phaseTime < 45) {
    if (!aisleTurn(w, v, id, lot, true)) return yieldAtEntrance(w, v, goal, id, lot, dt);
    entranceWait.delete(v);
    apronRetreats.delete(v);
    if (arrival.path) {
      const path = arrival.path;
      const cursor = path.cursor;
      followArrival(w, v, path, arrival.steps[0], dt);
      const next = path.points[path.cursor];
      const remaining = Math.hypot(v.body.x-next.x, v.body.y-next.y);
      if (path.cursor !== cursor || remaining < arrival.bestError - 0.5) {
        arrival.bestError = remaining;
        arrival.phaseTime = 0;
      } else arrival.phaseTime += dt;
      if (path.blocked < 1.5 && arrival.phaseTime < 8) return true;
      // A new obstruction can invalidate the forward arc. Recover from the
      // current aisle position instead of retracing the driveway.
      if ((v.body.x-lot.x)*lot.fx + (v.body.y-lot.y)*lot.fy < 0) arrival.steps.splice(0, 2);
      delete arrival.path;
      arrival.bestError = Infinity;
      arrival.phaseTime = 0;
    }
    while (arrival.steps.length) {
      const remaining = error(v.body, arrival.steps[0]);
      if (remaining < arrival.bestError - 0.5) {
        arrival.bestError = remaining;
        arrival.phaseTime = 0;
      }
      if (goal.fallback && arrival.phaseTime >= 8) {
        if (!w.map.onRoad(v.body.x, v.body.y)) {
          waitOutsideLot(w, v, id, lot, dt);
          if (apronRetreats.has(v)) {
            withdrawing.set(v, goal);
            return true;
          }
        }
        useCurbInstead(w, v, goal);
        return false;
      }
      if (run(w, v, arrival.steps[0], dt, 'bounded')) {
        arrival.phaseTime += dt;
        return true;
      }
      arrival.steps.shift();
      arrival.bestError = Infinity;
      arrival.phaseTime = 0;
    }
    waitForPass(v);
    return true;
  }
  useCurbInstead(w, v, goal);
  return false;
}

const departures = new WeakMap<Vehicle, { bay: number; steps: Maneuver[]; retreat?: Maneuver; blocked: number; backing?: {x: number; y: number; distance: number} }>();
// At a driveway pickup the rear of the bed can be at the opening while
// the cab is across the road. Plan from that pose directly into a travel lane.
const pickupExits = new WeakMap<Vehicle, {
  car: Vehicle; origin: Body; target: Body; index: number; merge: Maneuver; alternate: boolean;
}>();

/** Undefined means still searching. Keep the truck braked and the target free
 *  until a complete exit has been found against the current traffic. */
export function preparePickupExit(w: World, truck: Vehicle, car: Vehicle): boolean | undefined {
  const pending = pickupExits.get(truck);
  if (pending && pending.car === car && !movedFrom(pending.origin, truck.body) && !movedFrom(pending.target, car.body)) {
    return advancePickupExit(w, truck, pending);
  }
  pickupExits.delete(truck);
  const b = truck.body;
  for (const [lot, gate] of driveways(w.map)) {
    const dx = b.x - gate.x, dy = b.y - gate.y;
    const depth = dx * gate.fx + dy * gate.fy;
    const side = dy * gate.fx - dx * gate.fy;
    const cross = Math.cos(b.angle) * gate.fx + Math.sin(b.angle) * gate.fy;
    const reach = truck.spec.length / 2 + car.spec.length / 2 + 2;
    if (depth < gate.span - (Math.abs(cross) < 0.45 ? truck.spec.width / 2 : 0) || depth > gate.span + reach ||
        side < gate.left - reach || side > gate.right + reach) continue;
    const mid = (gate.left + gate.right) / 2;
    const mouth = {
      x: gate.x + gate.fx * gate.span / 2 - gate.fy * mid,
      y: gate.y + gate.fy * gate.span / 2 + gate.fx * mid,
      angle: Math.atan2(gate.fy, gate.fx), hl: gate.span / 2, hw: (gate.right - gate.left) / 2 + gate.flare
    };
    if (!obbVsObb(mouth, {...car.body, hl: car.spec.length / 2, hw: car.spec.width / 2})) continue;
    const index = w.city.parking.findIndex(spot => spot.lot === lot);
    if (index < 0) continue;
    const merge = exitFor(w, index);
    if (Math.abs(cross) < 0.45) {
      const laneOffset = Math.abs((b.y-merge.y)*merge.hx - (b.x-merge.x)*merge.hy);
      if (laneOffset < 0.5) continue;
      // Already parallel to the street, but still against the curb. Give
      // the loaded cab room to pull ahead and align in its receiving lane.
      const along = (b.x-merge.x)*merge.hx + (b.y-merge.y)*merge.hy;
      const goal = clamp(along + 2*truck.spec.length, 0, merge.length - 1);
      merge.x += goal*merge.hx;
      merge.y += goal*merge.hy;
    }
    merge.completeTurn = true;
    merge.driveway = gate;
    merge.reenterStreet = true;
    const search = { car, origin: { ...b }, target: { ...car.body }, index, merge, alternate: Math.abs(cross) < 0.45 };
    pickupExits.set(truck, search);
    return advancePickupExit(w, truck, search);
  }
  return true;
}

function advancePickupExit(w: World, truck: Vehicle, search: NonNullable<ReturnType<typeof pickupExits.get>>) {
  const { car, index, merge } = search;
  const moves = planMoveSlice(w, truck, merge, surroundings(w, truck, car), MANOEUVRE_SLICE_MS);
  if (!moves) return;
  if (!moves.length && search.alternate) {
    // A curbside obstacle may leave room to merge before the usual lead point.
    const lane = exitFor(w, index), b = truck.body;
    const along = (b.x-lane.x)*lane.hx + (b.y-lane.y)*lane.hy;
    const start = clamp(along - truck.spec.length / 2, 0, lane.length - 4);
    merge.x = lane.x + start*lane.hx;
    merge.y = lane.y + start*lane.hy;
    merge.length = lane.length - start;
    search.alternate = false;
    return;
  }
  pickupExits.delete(truck);
  merge.plan = moves;
  reserveSwing(w, truck, merge);
  if (!moves.length) return false;
  truck.departureBay = index;
  departures.set(truck, {bay: index, steps: [merge], blocked: 0});
  return true;
}

export function reservePickupExit(w: World, truck: Vehicle) {
  const step = departures.get(truck)?.steps[0];
  if (step) reserveSwing(w, truck, step);
}

export function departureStatus(v: Vehicle): string {
  const path = departures.get(v);
  const step = path?.retreat ?? path?.steps[0];
  if (!step) return 'waiting for aisle';
  const target = path?.retreat ? 'realign' : step.completeTurn ? 'merge into near lane' : 'align at driveway';
  const obstacle = typeof step.rejectedBy === 'number' ? 'vehicle #' + step.rejectedBy : step.rejectedBy;
  return step.move === hold && obstacle ? target + ' (last rejected path: ' + obstacle + ')' : target;
}

export function cancelDeparture(v: Vehicle) {
  bayRetreats.delete(v);
  departures.delete(v);
  exits.delete(v);
  v.departureBay = undefined;
}

export function leaveParking(w: World, v: Vehicle, dt: number): boolean {
  const index = v.departureBay!;
  const search = v.recoveryDriver ? undefined : 'bounded';
  const spot = w.city.parking[index];
  const layout = WORLD.modern && spot.lot !== undefined ? lotLayout(w.city.lots[spot.lot]) : undefined;
  if (layout && spot.lot !== undefined && !aisleTurn(w, v, spot.lot, layout, false)) {
    waitForPass(v);
    return true;
  }
  const retreat = bayRetreats.get(v);
  if (retreat && spot.lot !== undefined) {
    const remaining = error(v.body, retreat.step);
    if (remaining < retreat.best - 0.3) { retreat.best = remaining; retreat.since = w.time; }
    if (w.time - retreat.since < 4 && retreat.arrival.seats[0]) {
      if (run(w, v, retreat.step, dt, search)) return true;
      aisleUsers.set(w.city.lots[spot.lot], { car: retreat.arrival, until: w.time + 0.6 });
      apronRetreats.delete(retreat.arrival);
      departures.delete(v);
      waitForPass(v);
      bayRetreats.delete(v);
      return true;
    }
    bayRetreats.delete(v);
  }
  let path = departures.get(v);
  if (path?.bay !== index) {
    const a = layout;
    const laneX = a ? a.x - a.fy * DRIVE_WIDTH / 4 : 0, laneY = a ? a.y + a.fx * DRIVE_WIDTH / 4 : 0;
    const steps = a ? [
      waypoint(a.fx ? spot.x : laneX, a.fy ? spot.y : laneY, a.fx, a.fy),
      waypoint(laneX, laneY, a.fx, a.fy)
    ] : [];
    const apron = spot.lot === undefined ? undefined : driveways(w.map).get(spot.lot);
    if (apron && steps.length) steps[steps.length - 1].driveway = apron;
    if (a && apron && v.recoveryDriver) {
      // The yard has a widened apron at the standby position. A pickup
      // lot has an ordinary mouth, so line up inside its paved opening.
      const offset = clamp((v.body.y - a.y) * a.fx - (v.body.x - a.x) * a.fy,
        apron.left + v.spec.width / 2, apron.right - v.spec.width / 2);
      steps.splice(0, steps.length, waypoint(a.x - offset * a.fy, a.y + offset * a.fx, a.fx, a.fy));
      const merge = exitFor(w, index);
      merge.completeTurn = true;
      steps.push(merge);
      for (const step of steps) step.driveway = apron;
    }
    path = { bay: index, steps, blocked: 0 };
    if (a && !v.recoveryDriver && Math.hypot(v.body.x - spot.x, v.body.y - spot.y) < 0.6 &&
        Math.cos(v.body.angle - spot.angle) > 0.95) {
      path.backing = { x: v.body.x, y: v.body.y, distance: Math.min(BAY_DEPTH / 2, v.spec.length * 0.6) };
    }
    departures.set(v, path);
  }
  if (path.backing) {
    const back = path.backing;
    if (Math.hypot(v.body.x - back.x, v.body.y - back.y) < back.distance &&
        rollout(w, v, v.body, reverseMove, 5, path.steps[0], surroundings(w, v))) {
      v.ctl.steer = 0;
      v.ctl.handbrake = false;
      v.ctl.throttle = throttle(v.body, -2);
      return true;
    }
    // Swing the rear away from the exit, so the forward leg points up the aisle.
    if (layout) {
      const yaw = angleDiff(v.body.angle, Math.atan2(layout.fy, layout.fx));
      const side = (v.body.y-layout.y)*layout.fx - (v.body.x-layout.x)*layout.fy;
      const towardLane = (side - DRIVE_WIDTH/4) * Math.sin(yaw) < 0;
      const move = {speed: -2, steer: clamp(-yaw * 1.6, -0.85, 0.85)};
      if (towardLane && Math.abs(yaw) > 0.25 &&
          rollout(w, v, v.body, move, 8, path.steps[0], surroundings(w, v))) {
        v.ctl.steer = move.steer;
        v.ctl.handbrake = false;
        v.ctl.throttle = throttle(v.body, move.speed);
        return true;
      }
    }
    delete path.backing;
  }
  // Once facing the exit, track the outbound aisle ahead of the car. Trying
  // to hit the original point beside the stall can send the driver back to it.
  if (layout && !v.recoveryDriver && !path.retreat && path.steps.length) {
    const b = v.body;
    const depth = (b.x-layout.x)*layout.fx + (b.y-layout.y)*layout.fy;
    const side = (b.y-layout.y)*layout.fx - (b.x-layout.x)*layout.fy;
    const heading = Math.atan2(layout.fy, layout.fx);
    if (depth < -0.8 && Math.abs(side) < DRIVE_WIDTH/2 &&
        Math.abs(angleDiff(b.angle, heading)) < 0.9) {
      const aim = heading + Math.atan2(DRIVE_WIDTH/4 - side, 4);
      const move = {speed: 3, steer: clamp(1.6*angleDiff(b.angle, aim) - 0.25*b.av, -0.8, 0.8)};
      const gate = path.steps[path.steps.length - 1];
      if (rollout(w, v, b, move, 10, gate, surroundings(w, v))) {
        if (path.steps.length > 1) path.steps.shift();
        gate.plan = [];
        gate.left = 0;
        v.ctl.steer = move.steer;
        v.ctl.handbrake = false;
        v.ctl.throttle = throttle(b, move.speed);
        return true;
      }
    }
  }
  // At the mouth, continue the outward roll into the near lane. Requiring
  // an exact outward heading here can undo a turn the driver already began.
  if (!v.recoveryDriver && layout && path.steps.length === 1) {
    const b = v.body;
    const depth = (b.x-layout.x)*layout.fx + (b.y-layout.y)*layout.fy;
    const side = (b.y-layout.y)*layout.fx - (b.x-layout.x)*layout.fy;
    if (depth >= -0.8 && Math.abs(side) < DRIVE_WIDTH/2 &&
        Math.cos(b.angle)*layout.fx + Math.sin(b.angle)*layout.fy > 0.25) path.steps.shift();
  }
  if (path.steps.length) {
    const step = path.steps[0];
    if (path.retreat) {
      if (run(w, v, path.retreat, dt, search)) {
        path.blocked = path.retreat.move === hold ? path.blocked + dt : 0;
        if (path.blocked < 2) return true;
      }
      delete path.retreat;
      path.blocked = 0;
    }
    // Once parallel with the curb, merge on a forward arc. The short parking
    // search can otherwise alternate lock and reverse beside an open lane.
    if (step.reenterStreet && step.driveway && step.completeTurn &&
        Math.cos(v.body.angle)*step.hx + Math.sin(v.body.angle)*step.hy > 0.9 &&
        !reached(w, v, v.body, step)) {
      const lateral = (step.y-v.body.y)*step.hx - (step.x-v.body.x)*step.hy;
      const aim = Math.atan2(step.hy,step.hx) + Math.atan2(lateral, v.spec.length);
      const move = { speed: 3, steer: clamp(1.8*angleDiff(v.body.angle,aim)-0.25*v.body.av,-0.65,0.65) };
      const along = (v.body.x-step.x)*step.hx + (v.body.y-step.y)*step.hy;
      if (along < step.length-3 && rollout(w,v,v.body,move,12,step,surroundings(w,v))) {
        step.move = move;
        step.plan = [];
        step.left = 0;
        v.ctl.steer = move.steer; v.ctl.throttle = throttle(v.body,move.speed); v.ctl.handbrake = false;
        reserveSwing(w,v,step);
        return true;
      }
    }
    if (run(w, v, step, dt, search)) {
      if (step.driveway && v.recoveryDriver) reserveSwing(w, v, step);
      if (step.completeTurn && step.driveway) {
        path.blocked = step.move === hold ? path.blocked + dt : 0;
        const gate = step.driveway;
        const advance = (v.body.x - gate.x) * gate.fx + (v.body.y - gate.y) * gate.fy;
        if (path.blocked > 2 && advance > 1) {
          path.blocked = 0;
          path.retreat = waypoint(gate.x, gate.y, gate.fx, gate.fy);
          path.retreat.driveway = gate;
          step.plan = [];
          step.left = 0;
        }
      }
      return true;
    }
    if (step.completeTurn) { cancelDeparture(v); return false; }
    path.steps.shift();
    return true;
  }
  let e = exits.get(v);
  if (!e || e.bay !== v.departureBay) { e = exitFor(w, v.departureBay!, v); exits.set(v, e); }
  if (e.curbMerge && !reached(w, v, v.body, e)) {
    const b = v.body;
    const lateral = (e.y-b.y)*e.hx - (e.x-b.x)*e.hy;
    // Yield while outside the lane to a driver who will reach the merge
    // before we clear it. A car waiting behind us does not have priority.
    const nearby = surroundings(w, v);
    const closing = Math.abs(lateral) > v.spec.width/2 && nearby.cars.some(other => {
      const dx = b.x-other.body.x, dy = b.y-other.body.y;
      const behind = dx*e.hx + dy*e.hy;
      const across = (other.body.y-e.y)*e.hx - (other.body.x-e.x)*e.hy;
      const speed = other.body.vx*e.hx + other.body.vy*e.hy;
      return speed > 1 && Math.abs(across) < (v.spec.width+other.spec.width)/2 &&
        behind > 0 && behind < speed*2 + (v.spec.length+other.spec.length)/2;
    });
    if (closing) { waitForPass(v); return true; }
    const aim = Math.atan2(e.hy, e.hx) + Math.atan2(lateral, 5);
    const steer = clamp(1.9*angleDiff(b.angle, aim) - 0.25*b.av, -0.72, 0.72);
    // A long car (a limo) tight to the curb swings its rear over it on full lock: ease out on a
    // gentler arc, then turn harder once clear, rather than wait for a path that never comes. (A
    // lot's driveway mouth is wide open; its exit keeps the one arc.)
    for (const share of e.driveway ? [1] : [1, 0.6, 0.35, 0.2]) {
      const move = {speed: 3, steer: steer * share};
      if (!rollout(w, v, b, move, 10, e, nearby)) continue;
      v.ctl.handbrake = false;
      v.ctl.throttle = throttle(b, move.speed);
      v.ctl.steer = move.steer;
      path.blocked = 0;
      return true;
    }
    waitForPass(v);
    path.blocked += dt;
    if (path.blocked > 3) {
      // Re-evaluate the front gap. Passing traffic alone must never
      // switch an otherwise clear curb departure into a reversing search.
      if (spot.lot !== undefined) {
        const lane = exitFor(w, index);
        lane.driveway = e.driveway;
        lane.completeTurn = true;
        exits.set(v, lane);
      } else exits.set(v, exitFor(w, index, v));
      path.blocked = 0;
    }
    return true;
  }
  if (!e.curbMerge && run(w, v, e, dt, search)) return true;
  cancelDeparture(v);
  return false;
}

// A slow flatbed needs room for the next swing of both ends. Publish its
// swept body briefly; traffic outside that sweep can still pass.
interface TowSweep { until: number; boxes: Obb[]; truck: Vehicle; gate?: boolean }
const towSweeps = new WeakMap<World, Map<number, TowSweep>>();
export function publishSweep(w: World, truck: Vehicle, boxes: Obb[], gate = false) {
  let active = towSweeps.get(w);
  if (!active) towSweeps.set(w, active = new Map());
  const previous = active.get(truck.id);
  if (previous?.boxes === boxes) previous.until = w.time+0.8;
  else active.set(truck.id, {truck, boxes, gate, until: w.time+0.8});
}
// Share the remaining arc with approaching drivers while the flatbed occupies the junction.
export function reserveTowCorner(w: World, truck: Vehicle, points: DriveState['pts']) {
  const old = towSweeps.get(w)?.get(truck.id);
  if (old && old.until > w.time + 0.65) return;
  const boxes: Obb[] = [];
  let from = truck.body as {x: number; y: number};
  for (const to of points) {
    const dx = to.x-from.x, dy = to.y-from.y;
    const length = Math.hypot(dx,dy);
    if (length > 0.1) boxes.push({x:(to.x+from.x)/2, y:(to.y+from.y)/2,
      angle:Math.atan2(dy,dx), hl:(truck.spec.length+length)/2, hw:truck.spec.width/2+0.4});
    from = to;
  }
  publishSweep(w, truck, boxes);
}
function reserveSwing(w: World, truck: Vehicle, step: Maneuver) {
  const old = towSweeps.get(w)?.get(truck.id);
  if (old && old.until > w.time &&
      (step.move === hold || old.until > w.time + 0.45)) return;
  const boxes: Obb[] = [];
  const b = {...truck.body}, ctl = emptyControls();
  const moves = [step.move, ...step.plan.slice(0,3)];
  for (const move of moves) {
    for (let i = 0; i < 8; i++) {
      ctl.throttle = throttle(b, move.speed); ctl.steer = move.steer;
      stepVehicle(b, truck.spec, ctl, 0.1, w.statics, true);
      if (i % 3 === 0) boxes.push({x:b.x, y:b.y, angle:b.angle, hl:truck.spec.length/2+2, hw:truck.spec.width/2+1.3});
    }
  }
  const gate = step.driveway;
  if (gate) {
    const depth = (truck.body.x-gate.x)*gate.fx + (truck.body.y-gate.y)*gate.fy;
    const side = (truck.body.y-gate.y)*gate.fx - (truck.body.x-gate.x)*gate.fy;
    // Keep the near lane open even during the pause between reversing and
    // steering forward. Release it as soon as the rear clears the apron.
    if (depth > -truck.spec.length/2 && depth < gate.span+LANE_W*2 &&
        side > gate.left-truck.spec.length && side < gate.right+truck.spec.length) {
      const along = gate.span + LANE_W;
      boxes.push({x:gate.x + gate.fx*along, y:gate.y + gate.fy*along,
        angle:Math.atan2(gate.fy,gate.fx), hl:LANE_W, hw:truck.spec.length});
    }
  }
  publishSweep(w, truck, boxes);
}

// A driver caught alongside a stopped flatbed may need to leave its
// turning space before either vehicle can continue.
export function clearFlatbedSide(w: World, v: Vehicle, truck: Vehicle) {
  const b = v.body, t = truck.body;
  if (!truck.recoveryDriver || v === truck || !w.map.onRoad(b.x, b.y) ||
      Math.hypot(t.vx, t.vy) > 0.7 || Math.abs(forwardSpeed(b)) > 3 ||
      Math.abs(Math.cos(b.angle - t.angle)) < 0.8) return false;
  const dx = b.x-t.x, dy = b.y-t.y;
  const side = dy*Math.cos(t.angle) - dx*Math.sin(t.angle);
  if (Math.abs(dx*Math.cos(t.angle) + dy*Math.sin(t.angle)) > truck.spec.length/2 ||
      Math.abs(side) < truck.spec.width/2 || Math.abs(side) > (v.spec.width+truck.spec.width)/2 + 1.6) return false;
  const away = Math.sign(dy*Math.cos(b.angle) - dx*Math.sin(b.angle));
  const step = waypoint(b.x,b.y,Math.cos(b.angle),Math.sin(b.angle));
  step.onStreet = true;
  const nearby = surroundings(w,v);
  for (const steer of [0.3, 0.55, 0.16, 0.08]) {
    const move = {speed: 2.5, steer: steer*away};
    const end = rollout(w,v,b,move,16,step,nearby);
    if (!end) continue;
    const gain = ((end.y-b.y)*Math.cos(t.angle) - (end.x-b.x)*Math.sin(t.angle))*Math.sign(side);
    if (gain < 0.08) continue;
    // Include the space to straighten after turning out, especially when
    // the escape borrows a lane with approaching traffic.
    if (!rollout(w,v,end,{speed: 2.5, steer: 0},12,step,nearby,1.6)) continue;
    v.ctl.handbrake = false;
    v.ctl.throttle = throttle(b,move.speed);
    v.ctl.steer = move.steer;
    return true;
  }
  return false;
}

export function yieldToFlatbed(w: World, v: Vehicle, points: DriveState['pts']) {
  const active = towSweeps.get(w);
  if (!active) return Infinity;
  let cap = Infinity;
  for (const [id, sweep] of active) {
    if (w.time > sweep.until) active.delete(id);
    else if (v !== sweep.truck && Math.hypot(v.body.x-sweep.truck.body.x,v.body.y-sweep.truck.body.y) <= 45) {
      cap = Math.min(cap, clearanceFromSweep(v, points, sweep));
    }
  }
  return cap;
}
function clearanceFromSweep(v: Vehicle, points: DriveState['pts'], sweep: TowSweep) {
  const probe = {...v.body, hl:v.spec.length/2, hw:v.spec.width/2};
  const overlaps = () => sweep.boxes.some(box => obbVsObb(probe, box));
  // A driver already beside the truck can finish clearing its swing.
  // Follow the whole path out of the reservation before granting clearance.
  let leaving = overlaps();
  const buffer = Math.max(3, sweep.truck.spec.length / 2);
  let travelled = 0;
  for (const p of points) {
    const dx = p.x-probe.x, dy = p.y-probe.y, length = Math.hypot(dx,dy);
    if (length < 0.1) continue;
    probe.angle = Math.atan2(dy,dx);
    const steps = Math.ceil(length);
    for (let i = 0; i < steps && travelled < 36; i++) {
      probe.x += dx/steps; probe.y += dy/steps; travelled += length/steps;
      if (overlaps()) {
        // A car already across the gate must finish passing even if the
        // first few metres bring it closer to the cab inside the yard.
        if (leaving && (sweep.gate || (probe.x-sweep.truck.body.x)*dx+(probe.y-sweep.truck.body.y)*dy > 0)) continue;
        const room = Math.max(0, travelled-buffer);
        return Math.min(room, Math.sqrt(8*room));
      } else leaving = false;
    }
    if (travelled >= 36) break;
  }
  return Infinity;
}

// Keep the loaded flatbed on the paved approach until it can turn its full
// footprint through the driveway. Each leg uses the same live obstacle sweep as departure.
const yardEntries = new WeakMap<Pickup, {steps: Maneuver[]; best: number; since: number; retry: number; gateStep: Maneuver}>();
export function returnToBay(w: World, job: Pickup, gate: Apron, target: ParkingPose, dt: number) {
  let entry = yardEntries.get(job);
  if (!entry) {
    const {x, y, fx, fy} = gate;
    const gateStep = waypoint(x, y, -fx, -fy);
    // Face away from the stall so the load can roll straight off the rear.
    const hx = -Math.cos(target.angle), hy = -Math.sin(target.angle);
    const gap = (job.truck.spec.length + job.car.spec.length)/2 + 0.6;
    const dock = waypoint(target.x+gap*hx, target.y+gap*hy, hx, hy);
    dock.docking = true;
    const steps = [gateStep, dock];
    for (const step of steps) { step.driveway = gate; step.load = job.car; }
    entry = {steps, best: Infinity, since: w.time, retry: 0, gateStep};
    yardEntries.set(job, entry);
  }
  const steps = entry.steps;
  // Crossing the mouth inside the opening completes the gate leg even if the
  // truck still needs to straighten. Never restage in the street after that.
  const gateIndex = steps.indexOf(entry.gateStep);
  const b = job.truck.body;
  const inside = -(b.x-gate.x)*gate.fx - (b.y-gate.y)*gate.fy;
  const lateral = (b.y-gate.y)*gate.fx - (b.x-gate.x)*gate.fy;
  if (gateIndex >= 0 && inside > 0 && lateral > gate.left && lateral < gate.right &&
      Math.cos(b.angle)*gate.fx + Math.sin(b.angle)*gate.fy < -0.4) {
    steps.splice(0, gateIndex+1);
    entry.best = Infinity; entry.since = w.time;
  }
  if (steps.length) {
    const remaining = error(job.truck.body, steps[0]);
    if (remaining < entry.best - 0.5) { entry.best = remaining; entry.since = w.time; }
    // Waiting for the next slice is not a failed approach. Replacing
    // the waypoint here would discard the unfinished search and back out.
    if (parkingSearches.has(steps[0])) entry.since += dt;
    if (w.time-entry.since > 7 && steps.includes(entry.gateStep)) {
      if (steps[0] !== entry.gateStep) steps.shift();
      const {seg} = w.map.nearestSegment(gate.x, gate.y);
      const dir = seg.axis === 'h' ? -gate.fy : gate.fx;
      const lane = laneOf(w, seg, dir > 0 ? 1 : -1, seg.lanes-1);
      const along = (gate.x-lane.sx)*lane.hx + (gate.y-lane.sy)*lane.hy;
      const stage = Math.max(2, along-job.truck.spec.length*(1.1+0.5*(entry.retry++%3)));
      const retry = waypoint(lane.sx+stage*lane.hx, lane.sy+stage*lane.hy, lane.hx, lane.hy);
      retry.driveway = gate;
      steps.unshift(retry);
      entry.best = Infinity; entry.since = w.time;
    }
    const moving = run(w, job.truck, steps[0], dt);
    reserveSwing(w, job.truck, steps[0]);
    if (!moving) {
      steps.shift(); entry.best = Infinity; entry.since = w.time;
    }
  }
  if (steps.length) return false;
  waitForPass(job.truck);
  return true;
}

// The last street turn is easy to miss when a driveway is within direct
// steering range across the corner. Keep its receiving lane as the goal
// until the tail clears the junction.
interface PickupTurn {
  car: Vehicle;
  node: World['city']['nodes'][number];
  exit: {x: number; y: number};
  incoming: number;
  frontage: number;
  alternatives?: { lane: LanePoints; step: Maneuver }[];
  step: Maneuver;
  committed: boolean;
  via?: {x: number; y: number; avoid: number};
  arrived: number;
  cleared?: number;
  previousError: number;
  progress: number;
  finished?: boolean;
}
const pickupTurns = new WeakMap<DriveState, PickupTurn>();
export function pickupTurnState(d: DriveState | null) {
  return d && pickupTurns.get(d);
}

function pickupExitStep(truck: Vehicle, lane: ReturnType<typeof laneOf>) {
  const tail = truck.spec.length / 2 + 1;
  const step = waypoint(lane.sx + tail * lane.hx, lane.sy + tail * lane.hy, lane.hx, lane.hy);
  step.onStreet = true;
  step.completeTurn = true;
  return step;
}

// Keep the untested exits and the current search while the truck waits.
// Occupancy is live: either the intended lane or the candidate can change.
function alternatePickupTurn(w: World, truck: Vehicle, turn: PickupTurn): boolean {
  const frontage = w.city.segs[turn.frontage];
  const farEnd = frontage.a === turn.node.id ? frontage.b : frontage.a;
  if (!turn.alternatives) {
    turn.alternatives = [];
    for (const id of turn.node.segs) {
      if (id === turn.incoming || id === turn.frontage) continue;
      const road = w.city.segs[id];
      const lane = laneOf(w, road, road.a === turn.node.id ? 1 : -1, 0);
      if (findRoute(w, lane.to.id, farEnd, turn.node.id).length) {
        turn.alternatives.push({lane, step: pickupExitStep(truck, lane)});
      }
    }
  }
  const candidate = turn.alternatives[0];
  if (candidate) {
    const {lane, step} = candidate;
    const exit = {x: lane.sx, y: lane.sy};
    if (exitClear(w, truck, turn.node, exit)) {
      const plan = planMoveSlice(w, truck, step, surroundings(w, truck), MANOEUVRE_SLICE_MS);
      if (!plan) return false;
      if (plan.length) {
        const alternate = laneOf(w, frontage, frontage.a === farEnd ? 1 : -1, 0);
        step.plan = plan;
        turn.exit = exit;
        turn.step = step;
        turn.via = {x: alternate.sx, y: alternate.sy, avoid: turn.node.id};
        delete turn.alternatives;
        turn.progress = w.time;
        return true;
      }
    }
    turn.alternatives.shift();
  }
  if (!turn.alternatives.length) {
    delete turn.alternatives;
    turn.progress = w.time;
  }
  return false;
}

export function turnToPickup(w: World, truck: Vehicle, d: DriveState, car: Vehicle, dt: number) {
  const b = truck.body;
  let turn = pickupTurns.get(d);
  if (turn?.car !== car) turn = undefined;
  if (turn?.finished) return false;
  if (!turn) {
    const incoming = w.map.nearestSegment(b.x, b.y).seg;
    const frontage = w.map.nearestSegment(car.body.x, car.body.y).seg;
    if (incoming.axis === frontage.axis || w.map.onRoad(car.body.x, car.body.y)) return false;
    const dir = incoming.axis === 'h' ? Math.cos(b.angle) : Math.sin(b.angle);
    if (Math.abs(dir) < 0.8) return false;
    const lane = laneOf(w, incoming, dir > 0 ? 1 : -1, 0);
    const node = lane.to;
    if (!node.segs.includes(frontage.id) || Math.hypot(car.body.x-node.x, car.body.y-node.y) > 55) return false;
    const ahead = (lane.ex-b.x)*lane.hx + (lane.ey-b.y)*lane.hy;
    if (ahead < 0 || ahead > truck.spec.length + 4) return false;
    const out = laneOf(w, frontage, frontage.a === node.id ? 1 : -1, 0);
    turn = {
      car, node, incoming: incoming.id, frontage: frontage.id, arrived: w.time,
      exit: {x: out.sx, y: out.sy}, step: pickupExitStep(truck, out),
      committed: false, previousError: Infinity, progress: w.time
    };
    pickupTurns.set(d, turn);
  }
  d.sampledAt = w.time;
  d.blocker = undefined;
  let blocked = !turn.committed && !exitClear(w, truck, turn.node, turn.exit, d);
  if (!blocked && turn.alternatives) {
    delete turn.alternatives;
    turn.progress = w.time;
  }
  if (blocked && w.time - turn.progress >= 12) blocked = !alternatePickupTurn(w, truck, turn);
  if (blocked) {
    waitForPass(truck);
    d.why = 'tow waiting for pickup street';
    return true;
  }
  if (w.time - turn.progress > 12) { turn.finished = true; return false; }
  const remaining = error(b, turn.step);
  if (remaining < turn.previousError - 0.5) {
    turn.previousError = remaining;
    turn.progress = w.time;
  }
  if (!run(w, truck, turn.step, dt, 'bounded')) {
    turn.cleared = w.time;
    turn.finished = true;
    d.routeT = 0;
    return false;
  }
  if (turn.step.move !== hold) turn.committed = true;
  reserveSwing(w, truck, turn.step);
  d.why = turn.via ? 'tow circling blocked pickup street' : 'tow turning onto pickup street';
  return true;
}

// An empty bed can swing across the centerline while its cab faces a legal stop.
interface LaneRecovery {
  since: number; x: number; y: number; step?: Maneuver;
  options?: Maneuver[];
}
const laneRecoveries = new WeakMap<Vehicle, LaneRecovery>();
export function straightenFlatbed(w: World, v: Vehicle, waiting: boolean, dt: number, d: DriveState) {
  const b = v.body;
  let state = laneRecoveries.get(v);
  if (!state?.step && (!waiting || Math.hypot(b.vx,b.vy) > 0.55)) {
    laneRecoveries.delete(v);
    return false;
  }
  if (!state?.step) {
    const {seg} = w.map.nearestSegment(b.x,b.y);
    const heading = seg.axis === 'h' ? Math.cos(b.angle) : Math.sin(b.angle);
    const lane = laneOf(w, seg, heading >= 0 ? 1 : -1, 0);
    const side = (b.y-seg.y0)*lane.hx - (b.x-seg.x0)*lane.hy;
    const yaw = b.angle - Math.atan2(lane.hy,lane.hx);
    const sideExtent = (Math.abs(Math.sin(yaw))*v.spec.length + Math.abs(heading)*v.spec.width)/2;
    const along = (lane.ex-b.x)*lane.hx + (lane.ey-b.y)*lane.hy;
    if (side < 0 || sideExtent-side < 0.25 || Math.abs(heading) < 0.85 || along < v.spec.length/2 + 0.4) {
      laneRecoveries.delete(v);
      return false;
    }
    if (!state || Math.hypot(b.x-state.x,b.y-state.y) >= 0.6) {
      laneRecoveries.set(v,{since:w.time,x:b.x,y:b.y});
      return false;
    }
    if (w.time-state.since < 3 || !takeSearchTurn(w, v)) return false;
    state.options ??= [Math.min(v.spec.length,along-v.spec.length/2-0.8), -1.5*v.spec.length].map(offset => {
      const step = waypoint(lane.ex+(offset-along)*lane.hx,lane.ey+(offset-along)*lane.hy,lane.hx,lane.hy);
      step.docking = step.completeTurn = step.onStreet = true;
      step.approachLane = lane;
      return step;
    });
    const step = state.options[0];
    const plan = planMoveSlice(w, v, step, surroundings(w,v), MANOEUVRE_SLICE_MS);
    if (!plan) return false; // Traffic control is already holding the truck.
    if (plan.length) {
      step.plan = plan;
      state.step = step;
    } else state.options.shift();
    if (state.step || !state.options.length) {
      delete state.options;
      state.since = w.time;
    }
  }
  if (!state?.step) return false;
  if (Math.hypot(b.x-state.x,b.y-state.y) >= 0.5) {
    state.x = b.x; state.y = b.y; state.since = w.time;
  }
  if (w.time-state.since > 4 || !run(w,v,state.step,dt,'bounded')) {
    laneRecoveries.delete(v);
    return false;
  }
  d.why = v.ctl.handbrake ? 'waiting for realignment clearance' :
    state.step.move.speed < 0 ? 'backing to straighten in lane' : 'straightening in lane';
  d.blocker = typeof state.step.rejectedBy === 'number' && v.ctl.handbrake ? state.step.rejectedBy : undefined;
  reserveSwing(w,v,state.step);
  return true;
}

// Recover a stranded truck at a junction or a loaded flatbed across a street.
// Finish the local turn before resuming the route to the destination.
interface TowRoadEscape {
  jobCar?: Vehicle; loaded: boolean; x: number; y: number; since: number; retry: number; checkAt?: number; step?: Maneuver;
  best: number; progress: number;
  search?: { origin: ParkingPose; destX: number; destY: number; options: Maneuver[]; index: number; lanes: number };
  gear?: number; reversals?: Map<number, ParkingPose>;
}
const roadEscapes = new WeakMap<Vehicle, TowRoadEscape>();
export function resetTowRecovery(v: Vehicle) { roadEscapes.delete(v); }

export function clearTowRoad(w: World, truck: Vehicle, jobCar: Vehicle | undefined, destX: number, destY: number, dt: number, blockedOnRoad: boolean) {
  const b = truck.body;
  let state = roadEscapes.get(truck);
  const loaded = jobCar?.towedBy === truck.id;
  if (state && (state.jobCar !== jobCar || state.loaded !== loaded)) state = undefined;
  const n = w.map.nearestNode(b.x, b.y);
  const junction = { x: n.x, y: n.y, angle: 0, hl: n.wv / 2 + 3, hw: n.wh / 2 + 3 };
  const atJunction = obbVsObb({ ...b, hl: truck.spec.length / 2, hw: truck.spec.width / 2 }, junction);
  const offRoad = !w.map.onRoad(b.x, b.y);
  const street = offRoad || ((loaded || blockedOnRoad || state?.step || state?.search) && !atJunction) ? w.map.nearestSegment(b.x, b.y).seg : undefined;
  if (!state?.step && !atJunction && !street) {
    roadEscapes.delete(truck);
    return false;
  }
  if (!state) {
    state = { jobCar, loaded, x: b.x, y: b.y, since: w.time, retry: 0, best: Infinity, progress: w.time };
    roadEscapes.set(truck, state);
  }
  if (!state.step) {
    // Rocking from curb to curb does not clear a blocked travel lane.
    const progress = street ? Math.abs(street.axis === 'h' ? b.x - state.x : b.y - state.y) :
      Math.hypot(b.x - state.x, b.y - state.y);
    if (progress > (street ? 3 : 1)) {
      state.x = b.x; state.y = b.y; state.since = w.time;
    }
    // Let an ongoing retreat finish while the truck is backing up. A stalled
    // or rocking truck can hand off at rest, including between gear changes.
    if (!offRoad && (w.time - state.since < 3 || (street && forwardSpeed(b) < -1))) return false;
    if (state.checkAt !== undefined && w.time < state.checkAt) {
      waitForPass(truck);
      return true;
    }
    let search = state.search;
    if (!search || movedFrom(search.origin, b) || Math.hypot(search.destX - destX, search.destY - destY) > 2) {
      const roads = street ? [street] : [];
      const block = offRoad && w.map.blockAt(b.x,b.y);
      if (block && street) {
        const r = block.rect;
        const x = street.axis === 'v' ? b.x : (b.x-r.x0 < r.x1-b.x ? r.x0 : r.x1);
        const y = street.axis === 'h' ? b.y : (b.y-r.y0 < r.y1-b.y ? r.y0 : r.y1);
        const other = w.map.nearestSegment(x,y).seg;
        if (other !== street) roads.push(other);
      }
      const lanes = street ? roads.flatMap(road => ([1, -1] as const).map(dir => laneOf(w, road, dir, 0))) :
        n.segs.map(id => {
          const seg = w.city.segs[id];
          return laneOf(w, seg, seg.a === n.id ? 1 : -1, 0);
        });
      const exits = lanes.map(lane => {
        const start = street ? (b.x - lane.sx) * lane.hx + (b.y - lane.sy) * lane.hy : Math.max(n.wv, n.wh) / 2;
        const along = Math.min(Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy), start + truck.spec.length * (street ? 0.8 : 1));
        const x = lane.sx + lane.hx * along, y = lane.sy + lane.hy * along;
        const step = waypoint(x, y, lane.hx, lane.hy);
        step.onStreet = true;
        step.reenterStreet = true;
        step.completeTurn = !!street && !offRoad;
        if (block) step.exitBlock = block.rect;
        if (street && loaded) step.load = jobCar;
        const alignment = Math.cos(b.angle - Math.atan2(lane.hy, lane.hx));
        const score = Math.hypot(x - destX, y - destY) + (street ? 45 : 12) * (1 - alignment);
        return { step, score };
      }).sort((a, b) => a.score - b.score);
      if (!exits.length) return false;
      const options: Maneuver[] = [];
      // Try every receiving lane on asphalt before borrowing the outer sidewalk.
      for (const allowance of street && !offRoad ? [0, 0.75] : [undefined]) {
        for (let i = 0; i < exits.length; i++) {
          const exit = exits[(state.retry + i) % exits.length].step;
          options.push({ ...exit, curbAllowance: allowance });
        }
      }
      search = state.search = { origin: { ...b }, destX, destY, options, index: 0, lanes: exits.length };
    }
    // Cheap rejected lanes can share this slice. Spending a whole tick between
    // them changes the gap in traffic that the next candidate is trying to use.
    const nearby = surroundings(w, truck);
    const deadline = aiNow() + 4;
    do {
      const candidate = search.options[search.index];
      const plan = planMoveSlice(w, truck, candidate, nearby, deadline - aiNow());
      if (!plan) break;
      if (plan.length) {
        candidate.plan = plan;
        state.step = candidate;
        state.retry = (state.retry + search.index + 1) % search.lanes;
        break;
      }
      search.index++;
    } while (search.index < search.options.length && aiNow() < deadline);
    if (!state.step) {
      waitForPass(truck);
      reserveSwing(w, truck, search.options[0]);
      if (search.index === search.options.length) {
        delete state.search;
        state.checkAt = w.time + 0.5;
      }
      return true;
    }
    delete state.search;
    state.best = Infinity; state.progress = w.time;
    state.gear = undefined; state.reversals = state.step.load ? new Map() : undefined;
  }
  const step = state.step;
  const speed = forwardSpeed(b);
  const gear = Math.sign(speed);
  if (state.reversals && Math.abs(speed) > 0.4 && gear !== state.gear) {
    const prior = state.reversals.get(gear);
    if (prior && Math.hypot(b.x-prior.x,b.y-prior.y) < 0.8 && Math.abs(angleDiff(b.angle,prior.angle)) < 0.15) {
      delete state.step;
      waitForPass(truck);
      return true;
    }
    state.reversals.set(gear, { x:b.x, y:b.y, angle:b.angle });
    state.gear = gear;
  }
  const remaining = error(b, step);
  if (remaining < state.best - 0.4) { state.best = remaining; state.progress = w.time; }
  // A loaded truck can spend several seconds turning away from its exit.
  // Let a moving turn finish, but retry promptly when it is actually stuck.
  const progressTimeout = step.load && Math.abs(speed) >= 0.4 ? 10 : 4;
  if (w.time - state.progress > progressTimeout) {
    delete state.step;
    waitForPass(truck);
    return true;
  }
  if (!run(w, truck, step, dt, 'bounded')) {
    roadEscapes.delete(truck);
    return false;
  }
  reserveSwing(w, truck, step);
  return true;
}

const recoveries = new WeakMap<DriveState, Maneuver>();

interface DetourClaim { mover: Vehicle; drive: DriveState; x: number; y: number; until: number }
const yieldingDrivers = new WeakMap<Vehicle, DetourClaim>();
const detourRetry = new WeakMap<Vehicle, number>();
const detourSearches = new WeakMap<DriveState, { blocker: Vehicle; plan: Maneuver; seen: number }>();

export function yieldingForDetour(w: World, v: Vehicle): boolean {
  const claim = yieldingDrivers.get(v);
  if (!claim) return false;
  const car = claim.mover;
  if (w.vehicles.get(car.id) === car && w.peds.get(car.seats[0])?.ai?.drive === claim.drive &&
      recoveries.has(claim.drive)) {
    if (Math.hypot(car.body.x - claim.x, car.body.y - claim.y) > 0.5) {
      claim.x = car.body.x; claim.y = car.body.y; claim.until = w.time + 3;
    }
    if (w.time < claim.until) return true;
    recoveries.delete(claim.drive);
    detourRetry.set(car, w.time + 4);
  }
  yieldingDrivers.delete(v);
  return false;
}

export function startDetour(w: World, v: Vehicle, d: DriveState, blocker: Vehicle, coordinate = false): boolean {
  if (coordinate && (detourRetry.get(v) ?? 0) > w.time) return false;
  const { seg } = w.map.nearestSegment(v.body.x, v.body.y);
  const h = seg.axis === 'h';
  const dir = (h ? Math.cos(v.body.angle) : Math.sin(v.body.angle)) >= 0 ? 1 : -1;
  const right = dir * (h ? v.body.y - seg.y0 : seg.x0 - v.body.x);
  const lane = laneOf(w, seg, dir, clamp(Math.floor(right / LANE_W), 0, seg.lanes - 1));
  const ahead = (blocker.body.x - lane.sx) * lane.hx + (blocker.body.y - lane.sy) * lane.hy;
  const finish = ahead + (blocker.spec.length + v.spec.length) / 2 + 3;
  const length = Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy);
  if (finish >= length - v.spec.length || finish <= 2) return false;
  const offset = (lane.sx - seg.x0) * -lane.hy + (lane.sy - seg.y0) * lane.hx;
  let plan: Maneuver = { x: lane.sx + lane.hx * (finish - 2), y: lane.sy + lane.hy * (finish - 2),
    hx: lane.hx, hy: lane.hy, length: 4, move: hold, left: 0, plan: [],
    road: { x: lane.sx + lane.hy * offset, y: lane.sy - lane.hx * offset,
      hx: lane.hx, hy: lane.hy, width: seg.width, length } };
  if (coordinate) {
    const peerDrive = w.peds.get(blocker.seats[0])?.ai?.drive;
    if (!peerDrive || recoveries.has(peerDrive) || yieldingDrivers.has(blocker) || !takeSearchTurn(w, v)) return false;
    const prior = detourSearches.get(d);
    if (prior && prior.blocker === blocker && prior.plan.x === plan.x && prior.plan.y === plan.y && w.time-prior.seen < 1) {
      plan = prior.plan;
    }
    const nearby = surroundings(w, v);
    w.traceStep?.(v.seats[0], 'Search shared detour');
    const moves = planMoveSlice(w, v, plan, nearby, MANOEUVRE_SLICE_MS);
    if (!moves) {
      detourSearches.set(d, { blocker, plan, seen: w.time });
      return false;
    }
    detourSearches.delete(d);
    if (!moves.length || !rollout(w, v, v.body, moves[0], 4, plan, nearby)) {
      detourRetry.set(v, w.time + 1);
      return false;
    }
    plan.plan = moves;
    yieldingDrivers.set(blocker, {mover:v, drive:d, x:v.body.x, y:v.body.y, until:w.time + 3});
  }
  recoveries.set(d, plan);
  return true;
}

export function recovering(w: World, v: Vehicle, d: DriveState, dt: number): boolean {
  const plan = recoveries.get(d);
  if (!plan) return false;
  if (run(w, v, plan, dt, 'bounded')) return true;
  recoveries.delete(d);
  return false;
}

function reached(w: World, v: Vehicle, b: Body, e: Maneuver) {
  const yaw = Math.abs(angleDiff(b.angle, Math.atan2(e.hy, e.hx)));
  if (e.curbAllowance !== undefined) {
    const lateral = Math.abs((b.y-e.y)*e.hx - (b.x-e.x)*e.hy);
    return distance(b,e) < 2.5 && lateral < 0.8 && yaw < 0.19 && forwardSpeed(b) > 0;
  }
  if (e.approachLane) return distance(b,e) < 0.5 && yaw < 0.12;
  if (e.docking) {
    const lateral = (b.y-e.y)*e.hx - (b.x-e.x)*e.hy;
    return Math.abs(lateral) <= 0.08 && yaw <= 0.035 && distance(b, e) < 1.6;
  }
  if (e.curbMerge) {
    const along = (b.x-e.x)*e.hx + (b.y-e.y)*e.hy;
    const across = Math.abs((b.x-e.x)*e.hy - (b.y-e.y)*e.hx);
    return along >= 1 && across < 0.4 && yaw < 0.15;
  }
  if (e.completeTurn) {
    if (distance(b, e) >= 0.6 || yaw >= 0.13 || forwardSpeed(b) <= 0) return false;
    if (e.driveway && e.reenterStreet) {
      const c = Math.cos(b.angle), s = Math.sin(b.angle);
      for (const end of [-1, 1]) for (const side of [-1, 1]) {
        const along = end * v.spec.length / 2, across = side * v.spec.width / 2;
        if (!w.map.onRoad(b.x + c*along - s*across, b.y + s*along + c*across)) return false;
      }
    }
    return true;
  }
  return distance(b, e) < LANE_W * 0.28 && yaw < 0.32;
}

function run(w: World, v: Vehicle, e: Maneuver, dt: number, search?: 'bounded' | 'pickup'): boolean {
  if (reached(w, v, v.body, e)) {
    return false;
  }
  const nearby = surroundings(w, v);
  if (e.left <= 0) {
    if (!e.plan.length) {
      if (!takeSearchTurn(w, v)) { waitForPass(v); return true; }
      e.rejectedBy = undefined;
      const reserved = !search && !e.docking && v.recoveryDriver && v.spec.id === 'towtruck' &&
        (flatbedTurn.get(w) === Math.round(w.time * TICK_HZ) || parkingSearches.has(e));
      const bounded = search === 'bounded' || reserved;
      const subject = v.recoveryDriver ? v.spec.id : v.seats[0];
      w.traceStep?.(subject, 'Search maneuver paths');
      const budget = bounded ? MANOEUVRE_SLICE_MS : search || e.docking ? undefined : 6;
      const plan = planMoveSlice(w, v, e, nearby, budget);
      w.traceStep?.(subject, 'Apply maneuver controls');
      if (!plan) { waitForPass(v); return true; }
      e.plan = plan;
    }
    e.move = e.plan.shift() ?? hold;
    e.left = e.move === hold ? 0.9 : e.move.duration ?? 0.8;
  }
  e.left -= dt;
  if (e.move !== hold && !rollout(w, v, v.body, e.move, 4, e, nearby)) { e.move = hold; e.plan = []; e.left = 0.35; }
  v.ctl.handbrake = e.move === hold;
  v.ctl.throttle = e.move === hold ? 0 : throttle(v.body, e.move.speed);
  v.ctl.steer = e.move.steer;
  return true;
}

// One driver creates turning room and steers around the other. Both must keep
// the same roles until the pass is complete, even as their headings change.
interface Standoff {
  a: Vehicle; b: Vehicle; nextCheck: number; mover?: Vehicle; retryLast?: Vehicle; startX: number; startY: number;
  plan?: Maneuver; backing: boolean; best: number; progress: number;
}
const standoffs = new WeakMap<Vehicle, Standoff>();
const participating = new WeakMap<Vehicle, number>();
interface RearYield { pair: Standoff; leader: Vehicle; driver: number; path?: Maneuver; until: number }
const rearYields = new WeakMap<Vehicle, RearYield>();
const reverseMove = {speed: -2, steer: 0};

interface HitchRecovery {
  search?: { truck: ParkingPose; car: ParkingPose; options: Maneuver[] };
  retreat?: {x: number; y: number};
  noRoomSince?: number;
  lastRetreat?: number;
  since: number; x: number; y: number; retryAt?: number;
  back?: { x: number; y: number }; plan?: Maneuver; side: number;
}
type Pickup = { truck: Vehicle; car: Vehicle };
const hitchRecovery = new WeakMap<Pickup, HitchRecovery>();

// A disabled vehicle on a narrow through street can leave no room to
// pass or turn around. Turn at the last open junction and reverse in.
interface BackIn {
  turn: Maneuver; target: Point; reversing: boolean;
  progress: Point; movedAt: number;
}
const backingToCar = new WeakMap<Pickup, BackIn | false>();
export function backToPickup(w: World, job: Pickup, dt: number, hitchRange: number): boolean {
  const { truck, car } = job, b = truck.body;
  if (!w.city.geography?.valley) return false;
  let state = backingToCar.get(job);
  if (state === false) return false;
  if (!state) {
    const dist = Math.hypot(b.x-car.body.x, b.y-car.body.y);
    if (dist < 26 || dist > 145) return false;
    const goal = w.map.nearestNode(car.body.x, car.body.y);
    if (goal.segs.length !== 2 || Math.hypot(goal.x-car.body.x, goal.y-car.body.y) > 2) return false;
    const node = w.map.nearestNode(b.x, b.y);
    if (node.segs.length < 3 || Math.hypot(node.x-b.x, node.y-b.y) > 6) return false;
    const hx = (b.x-car.body.x)/dist, hy = (b.y-car.body.y)/dist;
    if (hx*Math.cos(b.angle) + hy*Math.sin(b.angle) > -0.35) return false;
    // Require a straight, paved approach. The live sweep below additionally
    // checks every wheel, the vehicle body, people and moving obstacles.
    const length = Math.hypot(node.x-goal.x, node.y-goal.y);
    const ux = (node.x-goal.x)/length, uy = (node.y-goal.y)/length;
    for (let i = 2; i < length; i += 2) {
      if (!w.map.onRoad(goal.x+ux*i, goal.y+uy*i)) return false;
    }
    const turn = waypoint(node.x-5*ux, node.y-5*uy, ux, uy);
    turn.completeTurn = turn.onStreet = true;
    turn.curbAllowance = 0;
    state = { turn, reversing: false, target: {x:car.body.x, y:car.body.y},
      progress: {x:b.x, y:b.y}, movedAt: w.time };
    backingToCar.set(job, state);
  }
  const { turn, target, progress } = state;
  const dx = b.x-target.x, dy = b.y-target.y;
  const ahead = dx*turn.hx + dy*turn.hy;
  // Hand the last alignment to recoverPickup. Release a blocked maneuver
  // so the normal routing and pickup planners can find a new approach.
  if (ahead <= hitchRange || w.time-state.movedAt > 10 ||
      Math.hypot(target.x-car.body.x, target.y-car.body.y) > 1) {
    backingToCar.set(job, false);
    return false;
  }
  if (Math.hypot(b.x-progress.x, b.y-progress.y) >= 1) {
    progress.x = b.x; progress.y = b.y; state.movedAt = w.time;
  }
  if (!state.reversing) {
    if (Math.cos(b.angle)*turn.hx + Math.sin(b.angle)*turn.hy < 0.98 || distance(b, turn) > 3) {
      run(w, truck, turn, dt, 'bounded');
      reserveSwing(w, truck, turn);
      return true;
    }
    state.reversing = true;
  }
  const lateral = dy*turn.hx - dx*turn.hy;
  const yaw = angleDiff(b.angle, Math.atan2(turn.hy, turn.hx));
  const move = {speed: -clamp((ahead-7)*0.6, 0.5, 3), steer: clamp(-1.6*yaw-0.28*lateral, -0.6, 0.6)};
  if (!rollout(w, truck, b, move, 6, turn, surroundings(w, truck))) waitForPass(truck);
  else {
    truck.ctl.handbrake = false;
    truck.ctl.throttle = throttle(b, move.speed);
    truck.ctl.steer = move.steer;
    reserveTowCorner(w, truck, [{x:b.x-10*turn.hx, y:b.y-10*turn.hy}]);
  }
  return true;
}

function apronPickupPose({truck,car}: Pickup, gate: Apron) {
  const depth = (car.body.x-gate.x)*gate.fx + (car.body.y-gate.y)*gate.fy;
  const gap = (truck.spec.length+car.spec.length)/2 + 0.65;
  // Pull past a car on the apron, leaving the rear of the bed toward it.
  // Only angle out enough to put the cab in the curbside lane.
  const outward = clamp((gate.span-depth+truck.spec.width/2+0.5)/gap, 0.15, 0.8);
  const along = Math.sqrt(1-outward*outward);
  const hx = -gate.fy*along + gate.fx*outward, hy = gate.fx*along + gate.fy*outward;
  const yaw = car.body.angle-Math.atan2(hy,hx);
  const reach = (truck.spec.length + Math.abs(Math.cos(yaw))*car.spec.length +
    Math.abs(Math.sin(yaw))*car.spec.width)/2 + 0.65;
  return waypoint(car.body.x+reach*hx, car.body.y+reach*hy, hx, hy);
}

// Back through the driveway with the bed facing the target. The same
// outward heading lets the loaded truck leave without turning inside a full lot.
const aisleApproaches = new WeakMap<Pickup, Maneuver[]>();
export function approachAislePickup(w: World, job: Pickup, gate: Apron, dt: number) {
  let steps = aisleApproaches.get(job);
  if (!steps) {
    const {car, truck} = job;
    const side = clamp((car.body.y-gate.y)*gate.fx - (car.body.x-gate.x)*gate.fy,
      gate.left + truck.spec.width/2 + 0.4, gate.right - truck.spec.width/2 - 0.4);
    const depth = (car.body.x-gate.x)*gate.fx + (car.body.y-gate.y)*gate.fy;
    const yaw = car.body.angle - Math.atan2(gate.fy,gate.fx);
    const gap = (truck.spec.length + Math.abs(Math.cos(yaw))*car.spec.length + Math.abs(Math.sin(yaw))*car.spec.width)/2 + 0.65;
    const x = gate.x - gate.fy*side, y = gate.y + gate.fx*side;
    if (depth >= 0) {
      steps = [apronPickupPose(job,gate)];
    } else {
      const stop = depth + gap;
      steps = [waypoint(x+gate.fx*stop, y+gate.fy*stop, gate.fx, gate.fy)];
      if (stop < -2) steps.unshift(waypoint(x,y,gate.fx,gate.fy));
    }
    for (const step of steps) step.driveway = gate;
    aisleApproaches.set(job, steps);
  }
  const step = steps[0];
  if (!step) return false;
  if (run(w, job.truck, step, dt)) reserveSwing(w, job.truck, step);
  else steps.shift();
  return true;
}

function pickupOptions(w: World, { truck, car }: Pickup, side: number): Maneuver[] {
  const b = truck.body;
  const bearing = Math.atan2(car.body.y - b.y, car.body.x - b.x);
  const options: Maneuver[] = [];
  const headings = [2.45, -2.45, 1.6, -1.6, 0].map(delta =>
    bearing + Math.PI + (side % 2 ? -delta : delta));
  // Alongside a road pickup, pull ahead in the current direction so the
  // rear of the bed can reach the target without turning across traffic.
  const {seg: road, d: roadDistance} = w.map.nearestSegment(car.body.x, car.body.y);
  const roadHeading = road.axis === 'h' ? 0 : Math.PI/2;
  const parallel = Math.cos(b.angle-roadHeading) >= 0 ? roadHeading : roadHeading + Math.PI;
  if (roadDistance <= road.width/2 + 2 && Math.abs(Math.cos(bearing-b.angle)) < 0.85) {
    headings.unshift(parallel);
  }
  for (const heading of headings) {
    const hx = Math.cos(heading), hy = Math.sin(heading);
    const yaw = car.body.angle - heading;
    const projectedLength = Math.abs(Math.cos(yaw)) * car.spec.length + Math.abs(Math.sin(yaw)) * car.spec.width;
    const gap = (truck.spec.length + projectedLength) / 2 + 1;
    let x = car.body.x + gap * hx, y = car.body.y + gap * hy;
    if (heading === parallel && roadDistance >= road.lanes * LANE_W) {
      const side = road.axis === 'h' ? Math.sign(car.body.y-road.y0) : Math.sign(car.body.x-road.x0);
      const offset = side * (road.width/2 - truck.spec.width/2 - 0.35);
      if (road.axis === 'h') y = road.y0 + offset;
      else x = road.x0 + offset;
    }
    const plan = waypoint(x, y, hx, hy);
    plan.onStreet = w.map.onRoad(car.body.x, car.body.y);
    plan.completeTurn = true;
    if ((plan.onStreet && !w.map.onRoad(x, y)) || !parkingFits(w, truck.spec, { x, y, angle: heading }, truck)) continue;
    options.push(plan);
  }
  return options;
}

// Near a blocked pickup, make room first, then approach an accessible end
// or side of the car. Use the parking planner's vehicle and pedestrian sweeps.
/** A flatbed part-way through a planned approach to its pickup (or backing off to make room for
 *  one): a turn-round can carry it further off than where the plan was made. */
export function recoveringPickup(job: Pickup): boolean {
  const state = hitchRecovery.get(job);
  return !!(state?.plan || state?.retreat);
}

export function recoverPickup(w: World, job: Pickup, dt: number): boolean {
  const { truck, car } = job;
  const b = truck.body;
  let state = hitchRecovery.get(job);
  if (!state) {
    state = { since: w.time, x: b.x, y: b.y, side: 0 };
    hitchRecovery.set(job, state);
  }
  if (Math.hypot(b.x - state.x, b.y - state.y) > 0.75) {
    state.x = b.x; state.y = b.y; state.since = w.time;
  }

  // The pickup can sit immediately in front of the cab with cross traffic on both sides.
  // Make room behind the truck first instead of continually aiming at the blocked vehicle.
  if (state.retreat) {
    const hx = Math.cos(b.angle), hy = Math.sin(b.angle);
    const step = waypoint(state.retreat.x, state.retreat.y, hx, hy);
    step.onStreet = true;
    if (Math.hypot(b.x-state.retreat.x,b.y-state.retreat.y) > 0.6 &&
        rollout(w,truck,b,reverseMove,8,step,surroundings(w,truck))) {
      truck.ctl.throttle = throttle(b,-2); truck.ctl.steer = 0; truck.ctl.handbrake = false;
      reserveTowCorner(w,truck,[state.retreat]);
      return true;
    }
    delete state.retreat;
    state.lastRetreat = w.time;
    state.retryAt = 0;
  }
  if (!state.plan && w.time < (state.retryAt ?? 0)) { waitForPass(truck); return true; }
  if (!state.plan || w.time - state.since > 8) {
    // Let the route controller finish the approach while the bed is moving.
    // Trying every hitch angle from a pose that is already out of date can
    // monopolize a tick. Brake during the retry interval, then plan at rest.
    if (!state.search && Math.hypot(b.vx, b.vy) > PICKUP_REST_SPEED) {
      state.side++;
      state.retryAt = w.time + 0.75;
      state.plan = undefined;
      return false;
    }
    let search = state.search;
    if (!search || movedFrom(search.truck, b) || movedFrom(search.car, car.body)) {
      search = state.search = { truck: { ...b }, car: { ...car.body }, options: pickupOptions(w, job, state.side) };
    }
    const nearby = surroundings(w, truck);
    state.plan = undefined;
    state.back = undefined;
    while (search.options.length) {
      const plan = search.options[0];
      const moves = planMoveSlice(w, truck, plan, nearby);
      if (moves === undefined) { waitForPass(truck); return true; }
      if (moves.length) {
        plan.plan = moves;
        state.plan = plan;
        if (state.side > 0 && rollout(w, truck, b, reverseMove, 16, plan, nearby)) state.back = { x: b.x, y: b.y };
        break;
      }
      search.options.shift();
      if (search.options.length) { waitForPass(truck); return true; }
    }
    delete state.search;
    state.side++; state.since = w.time; state.retryAt = w.time + 0.75;
  }
  if (!state.plan) {
    state.noRoomSince ??= w.time;
    if (w.time-state.noRoomSince >= 4 && w.time-(state.lastRetreat ?? -99) >= 8 && w.map.onRoad(b.x,b.y)) {
      const hx=Math.cos(b.angle), hy=Math.sin(b.angle);
      const step=waypoint(b.x-4*hx,b.y-4*hy,hx,hy);
      step.onStreet=true;
      if (rollout(w,truck,b,reverseMove,22,step,surroundings(w,truck))) {
        state.retreat={x:b.x-4*hx,y:b.y-4*hy}; delete state.noRoomSince;
      }
    }
    return false;
  }
  delete state.noRoomSince;
  if (state.back && Math.hypot(b.x - state.back.x, b.y - state.back.y) < 3 &&
      rollout(w, truck, b, reverseMove, 5, state.plan, surroundings(w, truck))) {
    truck.ctl.throttle = throttle(b, -2); truck.ctl.steer = 0; truck.ctl.handbrake = false;
    return true;
  }
  state.back = undefined;
  const moving = run(w, truck, state.plan, dt, 'pickup');
  reserveSwing(w, truck, state.plan);
  return moving;
}

function waitForPass(v: Vehicle) {
  v.ctl.throttle = v.ctl.steer = 0;
  v.ctl.handbrake = true;
}
function releasePair(pair: Standoff) {
  standoffs.delete(pair.a);
  standoffs.delete(pair.b);
}

function facing(v: Vehicle, other: Vehicle, gap = 2.5) {
  const dx = other.body.x - v.body.x, dy = other.body.y - v.body.y;
  const hx = Math.cos(v.body.angle), hy = Math.sin(v.body.angle);
  const along = dx * hx + dy * hy;
  return along > 0 && along < (v.spec.length + other.spec.length) / 2 + gap &&
    Math.abs(dy * hx - dx * hy) < (v.spec.width + other.spec.width) / 2 - 0.15;
}

// A follower normally closes up again as soon as its leader backs away.
// Ask one stopped NPC to open a gap and hold it until the leader turns out.
function requestGap(w: World, pair: Standoff, leader: Vehicle, follower: Vehicle, plan: Maneuver): boolean {
  const driver = w.peds.get(follower.seats[0]);
  if (!driver?.ai || driver.player || driver.duty || follower.spec.trailer || follower.recoveryDriver ||
      standoffs.has(follower) || (participating.get(follower) ?? -Infinity) < w.time - 0.2 ||
      Math.cos(follower.body.angle - leader.body.angle) < 0.65) return false;
  const b = follower.body;
  const behind = (leader.body.x - b.x) * plan.hx + (leader.body.y - b.y) * plan.hy;
  if (behind <= 0) return false;
  const active = rearYields.get(follower);
  if (active && active.until >= w.time) return active.pair === pair && active.leader === leader;
  if (Math.hypot(b.vx, b.vy) > 0.6 || !rollout(w, follower, b, reverseMove, 22, plan, surroundings(w, follower))) return false;
  const path = waypoint(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle));
  path.x = b.x; path.y = b.y;
  path.onStreet = true;
  rearYields.set(follower, { pair, leader, driver: driver.id, path, until: w.time + 12 });
  return true;
}

function makeRoom(w: World, v: Vehicle, request: RearYield): boolean {
  const { pair, leader, until, path } = request;
  if (v.seats[0] !== request.driver || w.time > until || standoffs.get(leader) !== pair ||
      (pair.mover && pair.mover !== leader) || !w.vehicles.has(leader.id) || w.peds.get(v.seats[0])?.player) {
    rearYields.delete(v);
    return false;
  }
  if (!path) { waitForPass(v); return true; }
  const b = v.body;
  const backed = (path.x - b.x) * path.hx + (path.y - b.y) * path.hy;
  if (pair.backing && backed < 3.6 && rollout(w, v, b, reverseMove, 5, path, surroundings(w, v))) {
    v.ctl.throttle = throttle(b, -2); v.ctl.steer = 0; v.ctl.handbrake = false;
  } else waitForPass(v);
  return true;
}

// A turning driver has already committed, but its exit crosses the nose of
// the car waiting at the opposite line. Only the driver at the line backs up.
const turnHolds = new WeakMap<DriveState, number>();
const turnGaps = new WeakMap<DriveState, { peer: Vehicle; driver: number; path: Maneuver; until: number; checkAt?: number }>();
const retryMerge = new WeakMap<DriveState, number>();
function turnRetreatClear(w: World, v: Vehicle, path: Maneuver): boolean {
  const nearby = surroundings(w, v), b = v.body;
  // Rollout checks the tractor. Also reserve a meter of reverse travel
  // against the trailer, whose center may be well away from its tractor.
  for (const car of nearby.cars) {
    const trailer = car.spec.trailer;
    if (!trailer) continue;
    const at = trailerCentre(car.body, car.spec, car.trailer);
    if (obbVsObb({ x: b.x - 0.5 * path.hx, y: b.y - 0.5 * path.hy, angle: b.angle,
      hl: v.spec.length / 2 + 0.65, hw: v.spec.width / 2 + 0.1 },
      { ...at, angle: car.trailer, hl: trailer.length / 2, hw: trailer.width / 2 })) return false;
  }
  return !!rollout(w, v, b, reverseMove, 5, path, nearby);
}

export function yieldToTurn(w: World, v: Vehicle, d: DriveState): boolean {
  if ((turnHolds.get(d) ?? 0) > w.time) {
    waitForPass(v);
    d.why = 'waiting for turn space';
    return true;
  }
  const b = v.body, stop = d.pts[0];
  let gap = turnGaps.get(d);
  // Both noses can point into the same lane near a bend. Neither driver
  // requests speed, so the usual stuck timer never starts. Reserve one
  // short retreat instead of sending both cars into the opposing lane.
  if (!gap && d.why === 'car' && d.blocker && (retryMerge.get(d) ?? 0) <= w.time && w.time - (d.stoppedSince ?? w.time) >= 3 &&
      !v.spec.trailer && !v.recoveryDriver && !v.wheelLoad && !v.parkingTarget && v.spec.movement === 'wheels') {
    const peer = w.vehicles.get(d.blocker), driver = peer && w.peds.get(peer.seats[0]), other = driver?.ai?.drive;
    if (peer && driver && !driver.player && !peer.recoveryDriver && !peer.spec.trailer && !peer.wheelLoad &&
        other?.why === 'car' && other.blocker === v.id && w.time - (other.sampledAt ?? 0) < 0.25 &&
        w.time - (other.stoppedSince ?? w.time) >= 3 && Math.cos(b.angle - peer.body.angle) > -0.85 &&
        Math.hypot(b.x - peer.body.x, b.y - peer.body.y) <= (v.spec.length + peer.spec.length) / 2 + 2) {
      const path = waypoint(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle));
      path.x = b.x; path.y = b.y;
      path.onStreet = true;
      retryMerge.set(d, w.time + 0.5);
      if (turnRetreatClear(w, v, path) && rollout(w, v, b, reverseMove, 15, path, surroundings(w, v))) {
        gap = { peer, driver: driver.id, path, until: w.time + 7, checkAt: w.time + 1 };
        turnGaps.set(d, gap);
      }
    }
  }
  if (!gap) {
    if (d.why !== 'junction' || !d.blocker || stop?.stop === undefined || w.city.nodes[stop.stop].lights ||
        !v.ctl.handbrake || v.spec.trailer || v.recoveryDriver || v.wheelLoad ||
        Math.hypot(stop.x - b.x, stop.y - b.y) > v.spec.length / 2 + 1.5) return false;
    const peer = w.vehicles.get(d.blocker), driver = peer && w.peds.get(peer.seats[0]), other = driver?.ai?.drive;
    if (!peer || !driver || driver.player || peer.recoveryDriver || peer.spec.trailer || other?.why !== 'car' || other.blocker !== v.id || other.pts[0]?.axis ||
        !peer.ctl.handbrake || w.time - (other.stoppedSince ?? w.time) < 1 ||
        Math.abs(Math.cos(b.angle - peer.body.angle)) > 0.65) return false;
    const path = waypoint(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle));
    path.onStreet = true;
    path.x = b.x; path.y = b.y;
    gap = { peer, driver: driver.id, path, until: w.time + 7 };
    turnGaps.set(d, gap);
  }
  const { peer, path, driver } = gap;
  const other = w.peds.get(driver)?.ai?.drive;
  if (w.time > gap.until || !other || peer.seats[0] !== driver || !w.vehicles.has(peer.id) ||
      Math.hypot(b.x - peer.body.x, b.y - peer.body.y) > 9) {
    turnGaps.delete(d);
    return false;
  }
  // Keep the turning car still until there's room. Its usual clearance and
  // steering checks resume automatically, even if our driver leaves the car.
  const backed = (path.x - b.x) * path.hx + (path.y - b.y) * path.hy;
  // A driver whose rear corridor closes should release the peer promptly
  // and give the other end of the pair the next attempt.
  if (gap.checkAt !== undefined && w.time >= gap.checkAt && backed < 0.3) {
    turnGaps.delete(d);
    retryMerge.set(d, w.time + 2);
    return false;
  }
  if (backed < 2.4) turnHolds.set(other, w.time + 0.15);
  if (backed < 2.5 && turnRetreatClear(w, v, path)) {
    v.ctl.throttle = throttle(b, -1.5);
    v.ctl.steer = 0;
    v.ctl.handbrake = false;
  } else waitForPass(v);
  d.why = 'making room for turn';
  return true;
}

function wrongSide(w: World, car: Vehicle): boolean {
  const b = car.body, { seg,t } = w.map.nearestSegment(b.x, b.y);
  if(seg.ux!==undefined){
    const q=station(survey(w.city).roads.get(seg.id)!,t);
    return ((b.x-q.x)*q.nx+(b.y-q.y)*q.ny)*(Math.cos(b.angle)*q.ny-Math.sin(b.angle)*q.nx)<0;
  }
  return seg.axis === 'v' ? (b.x - seg.x0) * Math.sin(b.angle) > 0 : (b.y - seg.y0) * Math.cos(b.angle) < 0;
}

export function resolveStandoff(w: World, v: Vehicle, dt: number): boolean {
  if (v.spec.trailer) return false;
  participating.set(v, w.time);
  const request = rearYields.get(v);
  if (request && makeRoom(w, v, request)) return true;
  let pair = standoffs.get(v);
  if (!pair) {
    if (Math.hypot(v.body.vx, v.body.vy) > 0.6 || !w.map.onRoad(v.body.x, v.body.y)) return false;
    let opponent: Vehicle | undefined;
    let keepGap = false;
    w.vehiclesNear(v.body.x, v.body.y, v.spec.length / 2 + 14, o => {
      if (o === v || !o.seats[0] || !occupiesRoad(o)) return;
      const queue = standoffs.get(o);
      if (queue) {
        // Hold the first space in line before a stopped follower creeps into
        // the leader's reversing corridor. Cross traffic keeps moving.
        if (queue.backing && (!queue.mover || queue.mover === o) &&
            Math.cos(v.body.angle - o.body.angle) > 0.9 && facing(v, o, 8)) {
          keepGap = true;
          if (queue.mover === o) rearYields.set(v, { pair: queue, leader: o, driver: v.seats[0], until: w.time + 10 });
        }
        return;
      }
      if ((rearYields.get(o)?.until ?? -Infinity) > w.time ||
          Math.hypot(o.body.vx, o.body.vy) > 0.6 || Math.cos(v.body.angle - o.body.angle) > -0.85) return;
      if (facing(v, o) && facing(o, v)) opponent = o;
    });
    if (keepGap) { waitForPass(v); return true; }
    if (!opponent) return false;
    // Allow the normal three-second pause on ambiguous centerline encounters.
    const delay = wrongSide(w, v) === wrongSide(w, opponent) ? 3 : 1;
    pair = {a:v, b:opponent, nextCheck:w.time + delay, startX:0, startY:0, best:Infinity, progress:w.time, backing:true};
    standoffs.set(v, pair); standoffs.set(opponent, pair);
  }
  const peer = v === pair.a ? pair.b : pair.a;
  if (!w.vehicles.has(peer.id) || !peer.seats[0] || peer.wrecked || !occupiesRoad(peer) ||
      (pair.mover === peer && (participating.get(peer) ?? -Infinity) < w.time - 0.5) ||
      (!pair.mover && (!facing(v, peer) || !facing(peer, v) || Math.hypot(peer.body.vx, peer.body.vy) > 0.8))) {
    releasePair(pair);
    return false;
  }
  if (!pair.mover && w.time >= pair.nextCheck) {
    // Check both rear corridors. Only drivers running this controller can volunteer.
    const aWrong = wrongSide(w, pair.a), bWrong = wrongSide(w, pair.b);
    const first = pair.retryLast === pair.a ? pair.b : pair.retryLast === pair.b ? pair.a :
      aWrong !== bWrong ? (aWrong ? pair.a : pair.b) :
      pair.a.id < pair.b.id ? pair.a : pair.b;
    const blocked: { leader: Vehicle; follower: Vehicle; plan: Maneuver }[] = [];
    for (const car of [first, first === pair.a ? pair.b : pair.a]) {
      if ((participating.get(car) ?? -Infinity) < w.time - 0.2 || w.peds.get(car.seats[0])?.player) continue;
      const other = car === pair.a ? pair.b : pair.a;
      // A driver can have already turned toward the kerb. Aim down the
      // street instead of projecting that heading across the opposite verge.
      let angle = Math.round(car.body.angle / (Math.PI / 2)) * (Math.PI / 2);
      const {seg,t}=w.map.nearestSegment(car.body.x,car.body.y);
      let centerX = seg.x0, centerY = seg.y0;
      if(seg.ux!==undefined){
        const q=station(survey(w.city).roads.get(seg.id)!,t);
        centerX = q.x; centerY = q.y;
        angle=Math.atan2(-q.nx,q.ny);
        if(Math.cos(angle-car.body.angle)<0)angle+=Math.PI;
      }
      const hx = Math.cos(angle), hy = Math.sin(angle);
      const lateral = (other.spec.width + car.spec.width) / 2 + 0.75;
      const ahead = (other.spec.length + car.spec.length) / 2 + 2;
      const nearby = surroundings(w, car);
      let plan: Maneuver | undefined;
      // A vehicle against the opposite curb can put the usual passing
      // target inside its own queue. Aim at our travel lane when farther out.
      const alongStreet = seg.ux !== undefined || Math.abs(seg.axis === 'h' ? hx : hy) > 0.9;
      const ownLane = LANE_W / 2 - ((other.body.y - centerY) * hx - (other.body.x - centerX) * hy);
      const sides = alongStreet && ownLane <= seg.width && ownLane > lateral + 0.1 ? [ownLane, lateral, -lateral] : [lateral, -lateral];
      for (const side of sides) {
        const x = other.body.x + ahead * hx - side * hy, y = other.body.y + ahead * hy + side * hx;
        const candidate = waypoint(x, y, hx, hy);
        candidate.onStreet = true;
        const edge = car.spec.width / 2 + 0.15;
        if (![-edge, edge].every(k => w.map.onRoad(x - k * hy, y + k * hx)) ||
            !parkingFits(w, car.spec, {x, y, angle}, car)) continue;
        // Wait for traffic closing down the passing corridor before entering it.
        let closingTraffic = false;
        w.vehiclesNear(x, y, 85, vehicle => {
          if (vehicle === car || vehicle === other || !occupiesRoad(vehicle)) return;
          const dx = vehicle.body.x - x, dy = vehicle.body.y - y;
          const along = dx * hx + dy * hy, closing = -(vehicle.body.vx * hx + vehicle.body.vy * hy);
          if (closing > 0.5 && along > -ahead && along < closing * 6 + vehicle.spec.length &&
              Math.abs(dy * hx - dx * hy) < (vehicle.spec.width + car.spec.width) / 2 + 0.4) closingTraffic = true;
        });
        if (closingTraffic) continue;
        if (rollout(w, car, car.body, reverseMove, 19, candidate, nearby)) {
          plan = candidate;
          break;
        }
        const follower = typeof candidate.rejectedBy === 'number' && w.vehicles.get(candidate.rejectedBy);
        if (follower) { blocked.push({ leader: car, follower, plan: candidate }); break; }
      }
      if (!plan) continue;
      pair.mover = car;
      pair.plan = plan;
      pair.startX = car.body.x; pair.startY = car.body.y; pair.best = Infinity;
      pair.progress = w.time;
      break;
    }
    if (!pair.mover) {
      for (const b of blocked) if (requestGap(w, pair, b.leader, b.follower, b.plan)) break;
      pair.nextCheck = w.time + 0.5;
    }
  }
  // A pass can miss the exact waypoint after a detour. Once the two
  // bodies have fully crossed, release the waiting driver as well.
  if (pair.mover && pair.plan && !pair.backing) {
    const mover = pair.mover, waiting = mover === v ? peer : v;
    const dx = mover.body.x - waiting.body.x, dy = mover.body.y - waiting.body.y;
    const length = (Math.hypot(mover.spec.length, mover.spec.width) +
      Math.hypot(waiting.spec.length, waiting.spec.width)) / 2;
    if (dx * pair.plan.hx + dy * pair.plan.hy > length) {
      releasePair(pair);
      return false;
    }
  }
  if (pair.mover !== v || !pair.plan) { waitForPass(v); return true; }
  // Shuttling over the same few metres cannot keep the other driver
  // waiting forever. Measure progress toward this leg's actual goal.
  const backed = Math.hypot(v.body.x - pair.startX, v.body.y - pair.startY);
  const remaining = pair.backing ? 3 - backed : error(v.body, pair.plan);
  if (remaining < pair.best - 0.4) { pair.best = remaining; pair.progress = w.time; }
  if (w.time - pair.progress > 4) {
    pair.retryLast = v;
    pair.mover = undefined;
    pair.plan = undefined;
    pair.backing = true;
    pair.nextCheck = w.time + 1;
    waitForPass(v);
    return true;
  }
  if (Math.hypot(peer.body.vx, peer.body.vy) > 1.5) {
    releasePair(pair);
    return false;
  }
  if (pair.backing && backed < 3) {
    if (rollout(w, v, v.body, reverseMove, 5, pair.plan, surroundings(w, v))) {
      v.ctl.throttle = throttle(v.body, -2); v.ctl.steer = 0; v.ctl.handbrake = false;
    } else waitForPass(v);
    return true;
  }
  if (pair.backing) { pair.backing = false; pair.best = Infinity; }
  // Once there is space behind, steer onto the passing line. Replanning
  // a parking manoeuvre here can turn the driver back towards the queue.
  const b=v.body, goal=pair.plan;
  const along=(goal.x-b.x)*goal.hx+(goal.y-b.y)*goal.hy;
  const across=(goal.y-b.y)*goal.hx-(goal.x-b.x)*goal.hy;
  const yaw=angleDiff(b.angle,Math.atan2(goal.hy,goal.hx));
  if(along>0&&Math.abs(yaw)<1.2&&!goal.plan.length&&goal.left<=0){
    const move={speed:3,steer:clamp(2.2*(yaw+Math.atan2(across,3.3))-.24*b.av,-1,1)};
    if(rollout(w,v,b,move,6,goal,surroundings(w,v))){
      v.ctl.throttle=throttle(b,move.speed);
      v.ctl.steer=move.steer;
      v.ctl.handbrake=false;
      return true;
    }
  }
  if (run(w, v, pair.plan, dt, 'bounded')) return true;
  releasePair(pair);
  return false;
}
