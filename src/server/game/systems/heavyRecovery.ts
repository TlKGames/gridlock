import { unhitch } from './hitching';
import { obbVsObb } from '../../../shared/sim/dynamic';
import { towAxle } from '../../../shared/sim/wheelLift';
import { angleDiff, rectContains } from '../../../shared/math';
import { driveways, insideApron, type Apron } from '../../../shared/world/driveway';
import type { Yard } from '../../../shared/world/impound';
import { findRoute, laneOf } from '../ai/route';
import { driveTo, opposingLaneClear } from '../ai/driving';
import { resetTowRecovery } from '../ai/manoeuvres';
import { clearBody, forkDistance, offset, type Pose } from '../ai/wheelLift';
import { cancelManoeuvre, holdWrecker, manoeuvre, planningManoeuvre } from '../ai/wreckerManoeuvre';
import type { Ped, Vehicle } from '../entities';
import type { World } from '../world';

// Even at one collision sample per tick a viable articulated pass can
// require over 1,000 ticks. Bound that one search separately from driving.
const CURB_SEARCH_SECONDS = 40;
interface Departure { id: number; pose: Pose; load: Pose }

export interface HeavyRecovery {
  phase: 'depart' | 'approach' | 'stage' | 'hook' | 'lift' | 'leaveLot' | 'haul' | 'deliver' | 'lower';
  attempt?: number; goal?: Pose; hook?: Pose; end?: 1 | -1; lot?: number; elapsed: number; triedAt?: number;
  from?: Pose; entry?: Pose; atGate?: boolean; atPickupGate?: boolean;
  exit?: { departure?: Departure; curb?: boolean; goals: Pose[]; tried: number; lastMove: Pose; movedAt: number };
  yardApproach?: ReturnType<typeof loadedYardApproach>;
  tightCurb?: boolean;
  nextHookCheck?: number;
  nextExitCheck?: number;
  nextCurbCheck?: number;
  curbBlocker?: number;
  nextYieldCheck?: number;
  junctionYield?: { goals: Pose[]; index: number; started: number; cleared?: number; waiting: Vehicle };
}

const HOOK_ANGLES = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75];
const INTERMEDIATE_HOOK_ANGLES = [0.125, -0.125, 0.375, -0.375, 0.625, -0.625];
const dist = (a: Pose, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

function hookup(car: Vehicle, truck: Vehicle, end: 1 | -1, turn: number) {
  const facing = car.body.angle + (end < 0 ? Math.PI : 0);
  const axle = offset(car.body, towAxle(car.spec, end));
  return offset({ ...axle, angle: facing + turn }, forkDistance(truck, car, end));
}

function street(w: World, yard: Pick<Apron, 'x' | 'y' | 'fx' | 'fy'>, opposite = false) {
  const seg = w.map.nearestSegment(yard.x, yard.y).seg;
  const positive = (seg.axis === 'h' ? -yard.fy : yard.fx) > 0;
  const lane = laneOf(w, seg, positive !== opposite ? 1 : -1, seg.lanes - 1);
  const along = (yard.x - lane.sx) * lane.hx + (yard.y - lane.sy) * lane.hy;
  return { seg, lane, pose: { x: lane.sx + along * lane.hx, y: lane.sy + along * lane.hy, angle: Math.atan2(lane.hy, lane.hx) } };
}

// The truck, load and reserved bay stay together for this job. Start the
// approach far enough upstream for the trailing axle to follow the cab in.
function loadedYardApproach(w: World, yard: Yard, truck: Vehicle, car: Vehicle, drop: Pose) {
  const { pose, seg, lane } = street(w, yard);
  const row = (drop.x-yard.x)*lane.hx + (drop.y-yard.y)*lane.hy;
  const runUp = truck.spec.length + car.spec.length/2;
  const available = (pose.x-lane.sx)*lane.hx + (pose.y-lane.sy)*lane.hy - truck.spec.length/2;
  const entry = offset(pose, Math.max(-Math.max(0,available), Math.min(0,row-runUp)));
  return { pose, seg, lane, row, entry };
}

function onPickupLot(w: World, lot: number, gate: Apron, p: Pose) {
  const depth = (p.x-gate.x)*gate.fx + (p.y-gate.y)*gate.fy;
  return rectContains(w.city.lots[lot].rect,p.x,p.y) || (depth >= 0 && insideApron(gate,p.x,p.y));
}

// A trailer can straddle a parcel boundary. Its kingpin is the part the tractor must reach.
function pickupLot(w: World, car: Vehicle) {
  const coupling = offset(car.body, towAxle(car.spec, 1));
  for (const p of car.spec.hitchAs ? [coupling, car.body] : [car.body]) {
    if (w.map.onRoad(p.x, p.y)) continue;
    for (const id of w.map.blockAt(p.x, p.y)?.lots ?? []) {
      const gate = driveways(w.map).get(id);
      if (gate && onPickupLot(w,id,gate,p)) return id;
    }
  }
}

function aislePose(gate: Apron, depth: number, outward: boolean): Pose {
  return { x: gate.x - depth*gate.fx, y: gate.y - depth*gate.fy,
    angle: Math.atan2(gate.fy,gate.fx) + (outward ? 0 : Math.PI) };
}

// Choose a lawful receiving lane that has room for the rig and leads back toward storage.
function departureLane(w: World, gate: Apron, yard: Yard, clearance: number) {
  const home = street(w,yard);
  const upstream = home.lane.to.id === home.seg.a ? home.seg.b : home.seg.a;
  const choices = [false,true].map(opposite => {
    const { lane, pose, seg } = street(w,gate,opposite);
    const room = (lane.ex-pose.x)*lane.hx + (lane.ey-pose.y)*lane.hy;
    const goal = offset(pose,Math.min(Math.max(0,room),clearance));
    const behind = lane.to.id === seg.a ? seg.b : seg.a;
    const route = findRoute(w,lane.to.id,upstream,behind);
    let cost = route.length ? dist(pose,lane.to) : Infinity;
    for (let i=1; i<route.length; i++) {
      const a = w.city.nodes[route[i-1]], b = w.city.nodes[route[i]];
      cost += Math.hypot(a.x-b.x,a.y-b.y);
    }
    // Prefer the near lane when crossing the road buys little distance.
    return { goal, cost: cost + (opposite ? 15 : 0), fits: room >= clearance };
  });
  return choices.sort((a,b) => Number(b.fits)-Number(a.fits) || a.cost-b.cost)[0].goal;
}

const poseChanged = (p: Pose, q: Pose) => dist(p, q) > 0.1 || Math.abs(angleDiff(p.angle, q.angle)) > 0.03;

// After an angled curb pickup, straighten the rolling load past its neighbors
// before handing steering back to the road controller. Stay upstream of the stop line.
function loadedCurbExit(w: World, truck: Vehicle, car: Vehicle, blocker?: Vehicle) {
  const seg = w.map.nearestSegment(car.body.x, car.body.y).seg;
  const facing = seg.axis === 'h' ? Math.cos(truck.body.angle) : Math.sin(truck.body.angle);
  if (!seg.parking || Math.abs(facing) < 0.5) return;
  const lane = laneOf(w, seg, facing > 0 ? 1 : -1, seg.lanes-1);
  const along = (car.body.x-lane.sx)*lane.hx + (car.body.y-lane.sy)*lane.hy;
  const start = { x: lane.sx, y: lane.sy, angle: Math.atan2(lane.hy, lane.hx) };
  let finish = along + car.spec.length + truck.spec.length + 3;
  if (blocker) {
    const spot = blocker.departureBay === undefined ? undefined : w.city.parking[blocker.departureBay];
    if (!spot || spot.lot !== undefined || !blocker.seats[0] || Math.hypot(blocker.body.vx, blocker.body.vy) > 0.5 ||
        Math.abs(Math.sin(blocker.body.angle-spot.angle)) < 0.15 || Math.cos(spot.angle-start.angle) < 0.8) return;
    const ahead = (blocker.body.x-truck.body.x)*lane.hx + (blocker.body.y-truck.body.y)*lane.hy;
    // The departing wagon sits diagonally and the rolling load may still be
    // angled at handoff. Reserve both corners along the direction of travel.
    const yaw = blocker.body.angle - start.angle;
    const front = (Math.abs(Math.cos(yaw)) * blocker.spec.length + Math.abs(Math.sin(yaw)) * blocker.spec.width) / 2;
    const rear = Math.hypot(car.spec.length, car.spec.width) / 2;
    const reach = Math.max(front, blocker.spec.length / 2) + truck.spec.length / 2 + car.spec.length / 2 + rear + 1;
    if (ahead <= 0 || ahead > 15) return;
    // null means yield and retry. An invalid curb pose falls back to road routing.
    if (!opposingLaneClear(w, truck, blocker, lane.hx, lane.hy, start, ahead, reach)) return null;
    finish = (blocker.body.x-lane.sx)*lane.hx + (blocker.body.y-lane.sy)*lane.hy + reach;
  }
  const goal = offset(start, finish);
  const remaining = (lane.ex-goal.x)*lane.hx + (lane.ey-goal.y)*lane.hy;
  if (along > car.spec.length/2 && remaining > truck.spec.length/2 && clearBody(w, truck, goal, car)) return goal;
}

// A load beside another car may have to leave the intersection in a different
// lane from the shortest route home. Plan the cab and the rolling axle together.
function junctionExits(w: World, truck: Vehicle, car: Vehicle, yard: Yard): Pose[] {
  const n = w.map.nearestNode(car.body.x, car.body.y);
  if (!obbVsObb({ ...car.body, hl: car.spec.length / 2, hw: car.spec.width / 2 },
    { x: n.x, y: n.y, angle: 0, hl: n.wv / 2, hw: n.wh / 2 })) return [];
  const exits = n.segs.flatMap(id => {
    const road = w.city.segs[id];
    const lane = laneOf(w, road, road.a === n.id ? 1 : -1, 0);
    const angle = Math.atan2(lane.hy, lane.hx);
    const start = { x: lane.sx, y: lane.sy, angle };
    const room = Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy);
    const goal = offset(start, Math.min(room, truck.spec.length / 2 + car.spec.length + 3));
    if (!clearBody(w, truck, goal, car)) return [];
    const alignment = Math.abs(angleDiff(truck.body.angle, angle));
    return [{ goal, score: alignment * 18 + dist(goal, yard) }];
  });
  return exits.sort((a, b) => a.score - b.score).map(e => e.goal);
}

// A unit staging near its call can occupy the box while the flatbed waits at
// the line. Give the truck in the box one checked movement at a time.
export function clearTowJunction(w: World, truck: Vehicle, driver: Ped, job: HeavyRecovery,
  waiting: Vehicle | undefined, stationaryFor: number, dt: number): boolean {
  let move = job.junctionYield;
  if (move && move.waiting !== waiting) { delete job.junctionYield; move = undefined; }
  if (!waiting || truck.wheelLoad) return false;
  if (!move) {
    if (stationaryFor < 3 || w.time < (job.nextYieldCheck ?? 0) || (job.phase !== 'approach' && job.phase !== 'stage')) return false;
    const queued = w.peds.get(waiting.seats[0])?.ai?.drive;
    if (queued?.why !== 'yielding at junction' || queued.blocker !== truck.id ||
        queued.sampledAt !== w.time || Math.hypot(waiting.body.vx, waiting.body.vy) > 0.6 ||
        Math.hypot(truck.body.vx, truck.body.vy) > 0.6) return false;
    const n = w.map.nearestNode(waiting.body.x, waiting.body.y);
    if (!obbVsObb({ ...truck.body, hl: truck.spec.length / 2, hw: truck.spec.width / 2 },
        { x: n.x, y: n.y, angle: 0, hl: n.wv / 2, hw: n.wh / 2 })) return false;
    const exits = n.segs.flatMap(id => {
      const road = w.city.segs[id], lane = laneOf(w,road,road.a === n.id ? 1 : -1,0);
      const goal = offset({ x: lane.sx, y: lane.sy, angle: Math.atan2(lane.hy,lane.hx) }, truck.spec.length / 2 + 2);
      if (!clearBody(w,truck,goal)) return [];
      return [{ goal, score: dist(truck.body,goal) + 4 * Math.abs(angleDiff(truck.body.angle,goal.angle)) }];
    });
    job.nextYieldCheck = w.time + 1;
    if (!exits.length) return false;
    move = job.junctionYield = { goals: exits.sort((a,b) => a.score-b.score).map(e => e.goal), index: 0, started: w.time, waiting };
    job.phase = 'approach'; delete job.goal; driver.ai!.drive = null;
  }
  if (move.cleared !== undefined) {
    if (w.time-move.cleared >= 4) { delete job.junctionYield; return false; }
    holdWrecker(truck);
  } else if (manoeuvre(w,truck,move.goals[move.index],dt)) move.cleared = w.time;
  else if (w.time-move.started > 12) {
    move.index++;
    if (move.index === move.goals.length) { delete job.junctionYield; return false; }
    move.started = w.time;
  }
  return true;
}

// Keep the local planner in control while backing into the entrance, even
// if its first arc takes the cab back outside the approach radius.
const parkingAtYard = new WeakSet<Vehicle>();
const yardApproach = new WeakMap<Vehicle, { goal: Pose; since: number; remaining: number }>();
const homeProgress = new WeakMap<Vehicle, { since: number; x: number; y: number; goal?: Pose }>();

// The road controller can alternate between a stopped driver and a failed
// escape search. Measure actual movement across those changes of controller.
function clearReturnLane(w: World, truck: Vehicle, driver: Ped, dt: number) {
  const b = truck.body;
  let state = homeProgress.get(truck);
  if (!state || (!state.goal && dist(b, state) > 1)) {
    homeProgress.set(truck, { since: w.time, x: b.x, y: b.y });
    return false;
  }
  if (!state.goal) {
    const d = driver.ai?.drive;
    if (w.time - state.since < 6 || !d?.blocker || d.why !== 'tow waiting for clearance') return false;
    const obstacle = w.vehicles.get(d.blocker);
    if (!obstacle || obstacle.seats[0] || Math.hypot(obstacle.body.vx, obstacle.body.vy) >= 0.3) return false;
    // Rejoin the same lane before the next stop line. The local planner
    // checks the swept truck against live traffic on every movement step.
    const road = w.map.nearestSegment(b.x, b.y).seg;
    const heading = road.axis === 'h' ? Math.cos(b.angle) : Math.sin(b.angle);
    const lane = laneOf(w, road, heading > 0 ? 1 : -1, 0);
    const along = (b.x - lane.sx) * lane.hx + (b.y - lane.sy) * lane.hy;
    const end = along + 14;
    if (along < truck.spec.length || end > Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy) - truck.spec.length) return false;
    state.goal = { x: lane.sx + end * lane.hx, y: lane.sy + end * lane.hy, angle: Math.atan2(lane.hy, lane.hx) };
    state.since = w.time;
  }
  if (w.time - state.since < 25 && !manoeuvre(w, truck, state.goal, dt)) return true;
  cancelManoeuvre(truck, state.goal);
  homeProgress.delete(truck);
  driver.ai!.drive = null;
  resetTowRecovery(truck);
  return false;
}

export function heavyHome(w: World, yard: Yard, truck: Vehicle, driver: Ped, dt: number, standby = yard.standby) {
  if ((!parkingAtYard.has(truck) || dist(truck.body, yard) > 36) && dist(truck.body, yard) > 12 && !rectContains(w.city.lots[yard.lot].rect, truck.body.x, truck.body.y)) {
    if (clearReturnLane(w, truck, driver, dt)) return false;
    const { pose, seg } = street(w, yard);
    driveTo(w, truck, driver, pose.x, pose.y, dt, { stopAt: 1, ram: false, speed: 12, frontage: seg, returning: true });
    return false;
  }
  homeProgress.delete(truck);
  // On deep industrial lots, line up with the standby lane before
  // reaching the rear wall and the parked yard tractor. The final leg
  // can then reverse straight into the stand with the usual sweeps.
  if (!parkingAtYard.has(truck) && standby === yard.standby && dist(standby, yard) > 80 &&
      dist(truck.body, standby) > 40) {
    const approach = offset(standby, 2 * truck.spec.length);
    if (rectContains(w.city.lots[yard.lot].rect, approach.x, approach.y, -truck.spec.length / 2)) {
      yardApproach.set(truck, { goal: approach, since: w.time, remaining: dist(truck.body, approach) });
    }
  }
  parkingAtYard.add(truck);
  const approach = yardApproach.get(truck);
  if (approach) {
    const remaining = dist(truck.body, approach.goal);
    if (remaining < approach.remaining - 1) {
      approach.since = w.time;
      approach.remaining = remaining;
    }
    if (w.time - approach.since < 15 && clearBody(w, truck, approach.goal) &&
        !manoeuvre(w, truck, approach.goal, dt, { lot: yard.lot })) return false;
    cancelManoeuvre(truck, approach.goal);
    yardApproach.delete(truck);
  }
  if (!manoeuvre(w, truck, standby, dt, { lot: yard.lot })) return false;
  parkingAtYard.delete(truck);
  return true;
}

export function heavyRecovery(w: World, yard: Yard, truck: Vehicle, car: Vehicle, driver: Ped,
  job: HeavyRecovery, dt: number, stationaryFor: number, drop: Pose): boolean {
  const b = truck.body;
  switch (job.phase) {
    case 'depart': {
      // Come down the outbound aisle before turning onto the street. Cutting
      // diagonally across the lot can strand a wheel on the curb by the gate.
      if (!job.atGate) {
        job.goal ??= offset({x:yard.x,y:yard.y,angle:Math.atan2(yard.fy,yard.fx)}, -truck.spec.length/2);
        if (!manoeuvre(w,truck,job.goal,dt,{lot:yard.lot})) return false;
        job.atGate = true; delete job.goal;
      }
      job.goal ??= offset(street(w, yard).pose, truck.spec.length);
      if (manoeuvre(w, truck, job.goal, dt, { lot: yard.lot })) {
        job.phase = 'approach'; delete job.goal; driver.ai!.drive = null;
      }
      return false;
    }
    case 'approach': {
      // A line of traffic can extend beyond the normal staging radius. A stopped unit on
      // the incident street can plan a checked maneuver around it.
      const freight = car.spec.hitch || car.spec.hitchAs || w.registry.get(car)?.recoveryMate;
      const approachingQueue = freight && (stationaryFor > 4 || driver.ai?.drive?.blocker) &&
        w.map.nearestSegment(b.x,b.y).seg === w.map.nearestSegment(car.body.x,car.body.y).seg;
      const range = approachingQueue ? 45 : 27;
      const lot = pickupLot(w, car);
      const gate = lot === undefined ? undefined : driveways(w.map).get(lot);
      if (job.lot !== lot) { job.lot = lot; delete job.atPickupGate; delete job.goal; }
      if (lot !== undefined && gate && !job.atPickupGate) {
        const { pose, seg } = street(w, gate);
        const atEntrance = (w.map.nearestSegment(b.x,b.y).seg === seg && dist(b,pose) < 16 && w.map.onRoad(b.x,b.y)) ||
          onPickupLot(w,lot,gate,b);
        if (!job.goal && !atEntrance) {
          driveTo(w, truck, driver, pose.x, pose.y, dt, { stopAt: 2, speed: 12, ram: false, frontage: seg, pickup: car });
          return false;
        }
        const depth = (gate.x-car.body.x)*gate.fx + (gate.y-car.body.y)*gate.fy;
        if (depth > truck.spec.length + 3) {
          job.goal ??= aislePose(gate, Math.min(depth-truck.spec.length/2,truck.spec.length), false);
          if (clearBody(w,truck,job.goal) && !manoeuvre(w,truck,job.goal,dt,{ lot })) return false;
        }
        job.atPickupGate = true;
        delete job.goal;
      }
      if (!gate && dist(b, car.body) > range) {
        driveTo(w, truck, driver, car.body.x, car.body.y, dt, { stopAt: 9, speed: 14, ram: false, pickup: car });
        return false;
      }
      holdWrecker(truck);
      if (w.time < (job.nextHookCheck ?? 0)) return false;
      w.traceStep?.(truck.spec.id, 'Check wheel-lift access');
      const paved = (p: Pose) => {
        if (lot !== undefined && gate && onPickupLot(w,lot,gate,p)) return true;
        return w.map.onRoad(p.x, p.y) &&
          w.map.onRoad(p.x + 0.7 * Math.cos(p.angle), p.y + 0.7 * Math.sin(p.angle)) &&
          w.map.onRoad(p.x - 0.7 * Math.cos(p.angle), p.y - 0.7 * Math.sin(p.angle));
      };
      const mateVin = w.registry.get(car)?.recoveryMate;
      const mate = mateVin && w.registry.liveVehicle(mateVin);
      const freeingCab = mate && mate.spec.hitchAs && dist(car.body,mate.body) < car.spec.length/2 + mate.spec.length/2 + 2;
      const axles = car.spec.hitch || car.spec.hitchAs || freeingCab ? [1] as const : [1, -1] as const;
      const choices = (turns: number[], stagingDistance = 2) => {
        const result: { end: 1 | -1; hook: Pose; goal: Pose; score: number }[] = [];
        for (const end of axles) for (const turn of turns) {
          const hook = hookup(car, truck, end, turn), goal = offset(hook, stagingDistance);
          if (paved(goal) && paved(hook) && clearBody(w, truck, goal) && clearBody(w, truck, hook)) {
            result.push({ end, hook, goal, score: dist(b, goal) + Math.abs(turn) * 4 });
          }
        }
        result.sort((a, b) => a.score - b.score);
        const other = result.findIndex(e => e.end !== result[0].end);
        if (other > 1) result.splice(1, 0, ...result.splice(other, 1));
        return result;
      };
      const usual = choices(HOOK_ANGLES);
      const attempt = job.attempt ?? 0;
      // A clear endpoint can still be unreachable from the street. After
      // trying the usual approaches, include the gaps between those angles.
      const extra = attempt >= usual.length ? choices(INTERMEDIATE_HOOK_ANGLES) : [];
      // In a crowded curb lane the axle can be clear while the two-meter
      // run-up overlaps traffic. Use a shorter final reverse on the same checks.
      const short = lot === undefined && !usual.length && !extra.length
        ? choices(HOOK_ANGLES.concat(INTERMEDIATE_HOOK_ANGLES), 1) : [];
      const count = usual.length + extra.length + short.length;
      if (!count) { job.nextHookCheck = w.time + 0.5; return false; }
      const index = attempt % count;
      const choice = usual[index] ?? extra[index-usual.length] ?? short[index-usual.length-extra.length];
      job.tightCurb = index >= usual.length && lot === undefined;
      job.end = choice.end;
      job.hook = choice.hook;
      job.goal = choice.goal;
      job.phase = 'stage';
      job.triedAt = w.time;
      return false;
    }
    case 'stage':
      if (manoeuvre(w, truck, job.goal!, dt, { lot: job.lot })) {
        job.goal = job.hook; job.phase = 'hook'; job.triedAt = w.time;
      } else if (w.time - job.triedAt! > 28) { job.attempt = (job.attempt ?? 0) + 1; job.phase = 'approach'; }
      return false;
    case 'hook':
      if (dist(offset(job.goal!, -forkDistance(truck, car, job.end!)), offset(car.body, towAxle(car.spec, job.end!))) > 0.35) {
        job.phase = 'approach'; return false;
      }
      if (!manoeuvre(w, truck, job.goal!, dt, { lot: job.lot })) {
        if (w.time - job.triedAt! > 10) { job.attempt = (job.attempt ?? 0) + 1; job.phase = 'approach'; }
        return false;
      }
      if (car.spec.hitch) {
        // Both bays were reserved at dispatch. Keep the road rig intact until
        // the fork is on its front axle, then transfer the trailer's claim.
        const cab = w.registry.get(car)!;
        const trailer = w.registry.get(unhitch(w, car))!;
        w.registry.reserveTow(trailer, cab.trailerBay!);
        delete cab.trailerBay;
        cab.recoveryMate = trailer.vin;
        trailer.recoveryMate = cab.vin;
      }
      w.registry.leaveSlot(car); car.spot = -1;
      car.towedBy = truck.id; car.liftedEnd = job.end; truck.wheelLoad = car.id;
      truck.forkReach = forkDistance(truck, car, job.end!);
      job.phase = 'lift'; job.elapsed = 0;
      return false;
    case 'lift':
      holdWrecker(truck);
      job.elapsed = Math.min(1, job.elapsed + dt / 1.5); car.body.alt = car.spec.hitchAs ? 0 : 0.32 * job.elapsed;
      truck.forkHeight = car.body.alt * (1 + Math.abs(towAxle(car.spec, job.end!) / towAxle(car.spec, job.end === 1 ? -1 : 1)));
      if (job.elapsed === 1) { job.phase = job.lot === undefined ? 'haul' : 'leaveLot'; delete job.goal; driver.ai!.drive = null; }
      return false;
    case 'leaveLot': {
      const gate = driveways(w.map).get(job.lot!)!;
      if (!job.goal) {
        // Straighten in the aisle before committing the trailing axle to the curb cut.
        const depth = (gate.x-b.x)*gate.fx + (gate.y-b.y)*gate.fy;
        if (depth > truck.spec.length/2 + 2) job.entry = aislePose(gate, truck.spec.length/2, true);
        job.goal = departureLane(w,gate,yard,truck.spec.length/2 + car.spec.length + 2);
      }
      const options = { car, lot: job.lot, leavingLot: true };
      if (job.entry) {
        if (!manoeuvre(w,truck,job.entry,dt,options)) return false;
        delete job.entry;
      }
      if (manoeuvre(w,truck,job.goal,dt,options)) {
        delete job.goal; job.phase = 'haul'; driver.ai!.drive = null;
      }
      return false;
    }
    case 'haul': {
      w.traceStep?.(truck.spec.id, 'Check loaded junction exits');
      if (!job.exit) {
        const drive = driver.ai?.drive;
        // Road recovery clears the drive blocker while planning. Remember the
        // departing vehicle through a yield, but recheck its live geometry and
        // oncoming traffic before starting or resuming a search.
        const id = drive?.blocker ?? job.curbBlocker;
        const other = id && stationaryFor > 4 ? w.vehicles.get(id) : undefined;
        const stalled = drive?.why === 'tow recovery waiting for space' ||
          (drive?.why === 'waiting for traffic' && stationaryFor > 12 && other && other.idleT > 8);
        if (other?.departureBay === undefined || dist(b, other.body) > 16 || !other.seats[0]) delete job.curbBlocker;
        else if (stalled) job.curbBlocker = other.id;
        const blocker = stalled && job.curbBlocker && w.time >= (job.nextCurbCheck ?? 0) ? other : undefined;
        const checkJunction = job.nextExitCheck === undefined || (stationaryFor > 4 && w.time >= job.nextExitCheck);
        if (blocker || job.tightCurb || checkJunction) {
          if (blocker) job.nextCurbCheck = w.time + 0.25;
          const curb = job.tightCurb || blocker ? loadedCurbExit(w, truck, car, blocker) : undefined;
          if (blocker) w.traceStep?.(truck.spec.id, curb ? 'Curb pass eligible' : 'Curb pass unavailable');
          if (curb === null) {
            resetTowRecovery(truck);
            holdWrecker(truck);
            return false;
          }
          delete job.tightCurb;
          if (checkJunction) job.nextExitCheck = w.time + 5;
          let goals: Pose[] = [];
          if (curb) goals = [curb];
          else if (checkJunction && (stationaryFor > 4 || !clearBody(w, car, car.body, truck))) {
            goals = junctionExits(w, truck, car, yard);
          }
          if (goals.length) {
            resetTowRecovery(truck);
            const departure = curb && blocker ? { id: blocker.id, pose: { ...blocker.body }, load: { ...car.body } } : undefined;
            job.exit = { curb: !!curb, departure, goals, tried: 0, lastMove: { ...b }, movedAt: w.time };
          }
        }
      }
      if (job.exit) {
        const exit = job.exit, departure = exit.departure;
        const goal = exit.goals[exit.tried];
        const searchingCurb = !!departure && planningManoeuvre(truck, goal);
        if (searchingCurb) {
          // The search assumes a fixed rig and departure pose. Recheck the
          // passing lane up to and including the tick that starts the move.
          const blocker = w.vehicles.get(departure.id);
          if (!blocker || poseChanged(blocker.body, departure.pose) || poseChanged(b, exit.lastMove) ||
              poseChanged(car.body, departure.load) || !loadedCurbExit(w, truck, car, blocker)) {
            w.traceStep?.(truck.spec.id, 'Curb search invalidated');
            cancelManoeuvre(truck, goal);
            delete job.exit;
            holdWrecker(truck);
            return false;
          }
        }
        if (dist(b, exit.lastMove) > 0.5) {
          exit.lastMove = { ...b }; exit.movedAt = w.time;
        } else if (w.time - exit.movedAt > (searchingCurb ? CURB_SEARCH_SECONDS : 5)) {
          w.traceStep?.(truck.spec.id, searchingCurb ? 'Curb search expired' : 'Loaded exit stalled');
          cancelManoeuvre(truck, goal);
          exit.tried++;
          exit.movedAt = w.time;
          if (exit.tried >= exit.goals.length) {
            // A previously backed-up lane may now be free.
            delete job.exit;
            job.nextExitCheck = undefined;
            holdWrecker(truck);
            return false;
          }
        }
        if (manoeuvre(w, truck, exit.goals[exit.tried], dt, { car })) {
          delete job.exit; driver.ai!.drive = null;
        } else if (departure && !truck.ctl.handbrake) {
          w.traceStep?.(truck.spec.id, 'Curb path ready');
          delete exit.departure;
          exit.movedAt = w.time;
        }
        return false;
      }
      w.traceStep?.(truck.spec.id, 'Locate yard approach with load');
      const { pose, seg, lane, row, entry } = job.yardApproach ??= loadedYardApproach(w, yard, truck, car, drop);
      const gateDistance = dist(b, pose);
      const nearEntry = gateDistance <= 23 || dist(b, entry) <= 7;
      const trailerNearby = car.spec.hitchAs && gateDistance < 40;
      const road = nearEntry || trailerNearby ? w.map.nearestSegment(b.x, b.y).seg : undefined;
      const nextDoor = trailerNearby && road &&
        (road.a === seg.a || road.b === seg.a || road.a === seg.b || road.b === seg.b);
      if (!nextDoor && (!nearEntry || road !== seg)) {
        w.traceStep?.(truck.spec.id, 'Start loaded road route');
        driveTo(w, truck, driver, entry.x, entry.y, dt, { stopAt: 2, ram: false, speed: 8, load: car, frontage: seg });
        return false;
      }
      const nearEnd = dist(b,w.city.nodes[seg.a]) < dist(b,w.city.nodes[seg.b]) ? seg.a : seg.b;
      if (nextDoor && (road !== seg || dist(b,w.city.nodes[nearEnd]) < 17)) {
        const node = nearEnd;
        const outgoing = laneOf(w,seg,seg.a === node ? 1 : -1,seg.lanes-1);
        job.entry = offset({x:outgoing.sx,y:outgoing.sy,angle:Math.atan2(outgoing.hy,outgoing.hx)},8);
      }
      else if (row < 0 && (b.x-entry.x)*lane.hx + (b.y-entry.y)*lane.hy > 2 &&
          Math.cos(b.angle-pose.angle) > 0.8) job.entry = entry;
      job.goal = offset(drop, forkDistance(truck, car, job.end!) + Math.abs(towAxle(car.spec, job.end!)));
      job.phase = 'deliver';
      return false;
    }
    case 'deliver': {
      if (job.entry) {
        if (!manoeuvre(w, truck, job.entry, dt, {car, lot: yard.lot})) return false;
        delete job.entry;
      }
      const loadGoal = { ...drop, angle: drop.angle + (job.end === -1 ? Math.PI : 0) };
      if (!manoeuvre(w, truck, job.goal!, dt, { car, loadGoal, lot: yard.lot })) return false;
      job.phase = 'lower'; job.elapsed = 0; job.from = { ...car.body };
      return false;
    }
    case 'lower': {
      holdWrecker(truck);
      // Once the load is in its bay the fork lowers and slides out.
      delete truck.wheelLoad;
      const from = job.from!, to = drop, angle = to.angle + (job.end === -1 ? Math.PI : 0);
      const t = Math.min(1, job.elapsed + dt / 1.5);
      const pose = {
        x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t,
        angle: from.angle + angleDiff(from.angle, angle) * t
      };
      if (!clearBody(w, car, pose, truck)) return false;
      Object.assign(car.body, pose, { alt: car.spec.hitchAs ? 0 : 0.32 * (1 - t), vx: 0, vy: 0, av: 0 }); job.elapsed = t;
      truck.forkHeight = car.body.alt * (1 + Math.abs(towAxle(car.spec, job.end!) / towAxle(car.spec, job.end === 1 ? -1 : 1)));
      return t === 1;
    }
  }
}
