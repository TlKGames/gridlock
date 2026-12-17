// Per-tick AI update: perception, then the current task for every NPC.
import { cruisingOnFoot } from './commute';
import { advanceFootRoutes } from './footNavigation';
import { collectFreight } from './freightPickup';
import { angleDiff, dist } from '../../../shared/math';
import { WEAPONS } from '../../../shared/packs';
import { flies } from '../../../shared/sim/kinds';
import { firesFromSeat } from '../../../shared/sim/firingArc';
import { Mode, TICK_HZ } from '../../../shared/protocol';
import { forwardSpeed } from '../../../shared/sim/physics';
import type { Ped, Vehicle } from '../entities';
import { unseatPed } from '../factory';
import type { World } from '../world';
import { BEHAVIOURS } from './behaviours';
import { interruptCommute, walkCommute } from './commute';
import { streetGoal } from './doors';
import { waitForTrain } from './crossings';
import { finishParking, finishingParking, readyToFinishParking } from './manoeuvres';
import { beginTrafficDecisions, endTrafficDecisions, cruise, driveTo, newDrive, sirenApproaching } from './driving';
import { soldierHostile } from './soldiers';
import { armBest, attack, extinguish, flee, returnToVehicle, revive, setTask, standAt, wander } from './tasks';
import { arrest } from './arrest';
import { callCustomers, treat } from './treats';
import { pee } from './relief';
import { aiNow } from '../determinism';
import { untouchable } from '../../../shared/kids';

/** Benchmark hook around perception and task execution for a walker starting in wander. */
export type TraceWalk = (p: Ped, start: number, end: number) => void;

// Once normal AI work has used its share of a room tick, stationary cars entering
// or leaving parking can hold the brake until their next decision. Keep their order across ticks.
const STOPPED_DRIVER_BUDGET_MS = 5;
const ROUTINE_WALKS = 48;
const stoppedDriverQueues = new WeakMap<World, Map<Ped, Vehicle>>();

function canWaitAtRest(p: Ped, v: Vehicle): boolean {
  return (v.departureBay !== undefined || !!v.parkingTarget) && v.seats[0] === p.id &&
    p.vehicle === v.id && p.seat === 0 && p.spec.behaviour === 'civilian' && p.ai?.task === 'drive' &&
    p.ai.panicT <= 0 && !p.duty && !p.ai.squad && !p.ai.crew && !v.serviceGoal && !v.publicService &&
    !v.recoveryDriver && !v.feeder && !v.spec.hitch && !v.spec.fifthWheel && !v.wrecked &&
    v.burning < 0 && v.spec.movement === 'wheels' && v.body.vx * v.body.vx + v.body.vy * v.body.vy < 0.06 ** 2;
}

export function updateAi(w: World, dt: number, traceWalk?: TraceWalk): void {
  const shared = w.rng;
  w.traceWork?.('traffic-index');
  beginTrafficDecisions(w);
  w.traceWork?.('traffic-index', w.vehicles.size);
  try { decide(w, dt, traceWalk); }
  finally { endTrafficDecisions(); w.rng = shared; }
}

function decide(w: World, dt: number, traceWalk?: TraceWalk): void {
  const deadline = aiNow() + STOPPED_DRIVER_BUDGET_MS;
  let walks = ROUTINE_WALKS;
  const tick = Math.round(w.time * TICK_HZ);
  const stagger = dt <= 1 / TICK_HZ + 1e-6 && w.players.size > 0;
  let queue = stoppedDriverQueues.get(w);
  if (!queue) stoppedDriverQueues.set(w, queue = new Map());
  let giveOldestTurn = queue.size > 0;
  w.traceStep?.('room', 'Pending walking routes');
  advanceFootRoutes(w);
  callCustomers(w);
  // A ped with a stream of its own (a road crew: game/ownRng.ts) draws from it, not the world's.
  const shared = w.rng;
  for (const p of w.peds.values()) {
    if (!p.ai || p.dead || p.player) continue;
    w.rng = p.ownRng ?? shared;
    const ai = p.ai;
    const service = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
    if (service?.spec.movement === 'rail' && p.seat > 0) {
      p.trigger = false;
      continue;
    }
    if (service?.recoveryDriver === p.id) continue;
    if (service && p.resident && p.seat === 0 && (service.spec.hitch || service.spec.fifthWheel)) {
      w.traceStep?.(p.id, 'Freight collection');
      if (collectFreight(w,service,p,dt)) continue;
    }
    if (service?.feeder && !service.wrecked && service.burning < 0) {
      w.traceStep?.(p.id, 'Feeder bus');
      if (p.seat === 0) {
        if (service.feeder.dwell > 0) {
          service.ctl.throttle = service.ctl.steer = 0;
          service.ctl.handbrake = true;
        } else cruise(w, service, p, dt);
      }
      p.trigger = false;
      continue;
    }
    ai.t += dt;
    if (p.down > 0 || (p.stagger ?? 0) > 0) { p.ctl.mx = 0; p.ctl.my = 0; p.trigger = false; continue; }
    const walkStart = traceWalk && !p.vehicle && ai.task === 'wander' ? performance.now() : undefined;
    ai.think -= dt;
    if (ai.think <= 0) {
      ai.think = 0.45 + w.rng.next() * 0.3;
      w.traceStep?.(p.id, 'Perceive ' + p.spec.behaviour);
      BEHAVIOURS[p.spec.behaviour].perceive(w, p);
    }
    if (p.burning > 0 && !p.vehicle) {
      // On fire: run around blindly.
      if (ai.task !== 'flee') setTask(p, 'flee', 0, p.body.x + w.rng.range(-3, 3), p.body.y + w.rng.range(-3, 3));
    }
    w.traceStep?.(p.id, (p.vehicle ? 'Vehicle task ' : 'Foot task ') + ai.task);
    if (p.commute && (p.vehicle || ai.task !== 'wander')) interruptCommute(p);
    // Distant civilians holding at a signal or in a queue can wait one
    // extra frame. Never skip a moving driver, an emergency or an approach.
    if (stagger && service && (tick + p.id) % 2 === 0 && ai.task === 'drive' &&
        (ai.drive?.why === 'light' || ai.drive?.why === 'car') && p.seat === 0 &&
        service.ctl.handbrake && !service.ctl.throttle && !service.wrecked && service.burning < 0 &&
        !service.publicService && !service.serviceGoal && !service.spec.hitch && !service.spec.fifthWheel &&
        !p.duty && !p.ownRng && !ai.crew && !ai.squad && ai.panicT <= 0 && p.spec.behaviour === 'civilian' &&
        service.body.vx ** 2 + service.body.vy ** 2 < 0.0036 &&
        w.nearestPlayerDist2(service.body.x, service.body.y) > 75 ** 2) continue;
    if (service && canWaitAtRest(p, service) && (queue.size > 0 || aiNow() >= deadline)) {
      queue.set(p, service);
      service.ctl.throttle = service.ctl.steer = 0;
      service.ctl.handbrake = true;
      continue;
    }
    if (queue.size) queue.delete(p);
    // Distribute routine steering by ID. Keep perception and movement live,
    // and always service a deferred decision before spending new slots.
    if (p.walkDeferred) p.walkDeferred = false;
    else if (!p.vehicle && !p.busTrip && !p.railTrip &&
        !p.duty && !p.ownRng && !p.trigger && !ai.squad && !ai.crew && ai.panicT <= 0 &&
        ai.task === 'wander' && ai.crossing === 'none' && p.spec.behaviour === 'civilian' &&
        (!p.commute || cruisingOnFoot(p))) {
      const moving = p.ctl.mx || p.ctl.my;
      const alternate = (tick + p.id) % 2 === 0;
      if ((stagger && ((moving && alternate) || --walks < 0)) ||
          (p.commute && alternate) || aiNow() >= deadline) {
        p.walkDeferred = true;
        continue;
      }
    }
    const task = p.vehicle ? 'driver' : 'walker';
    w.traceWork?.(task);
    if (p.vehicle) vehicleTask(w, p, dt);
    else footTask(w, p, dt);
    w.traceWork?.(task, 1);
    if (walkStart !== undefined) traceWalk!(p, walkStart, performance.now());
  }
  w.rng = shared;
  for (const [p, v] of queue) {
    if (w.peds.get(p.id) !== p || p.dead || p.down > 0 || (p.stagger ?? 0) > 0 || p.player ||
        w.vehicles.get(p.vehicle) !== v || !canWaitAtRest(p, v)) {
      queue.delete(p);
      continue;
    }
    if (!giveOldestTurn && aiNow() >= deadline) break;
    giveOldestTurn = false;
    queue.delete(p);
    w.traceStep?.(p.id, 'Resume stopped driver');
    w.traceWork?.('driver');
    vehicleTask(w, p, dt);
    w.traceWork?.('driver', 1);
  }
}

function footTask(w: World, p: Ped, dt: number): void {
  const ai = p.ai!;
  let done = false;
  // The fixed rule (shared/kids.ts): a kid goes for nobody, and nobody goes for a kid.
  if ((ai.task === 'attack' || ai.task === 'arrest') && (untouchable(p.spec) || untouchable(w.peds.get(ai.target)?.spec))) {
    setTask(p, 'wander');
  }
  p.trigger = ai.task === 'attack' ? p.trigger : false;
  switch (ai.task) {
    case 'wander':
      if (p.busTrip || p.railTrip) {
        const entry = (p.busTrip ?? p.railTrip)!.entrance;
        if (Math.hypot(entry.entrance.x - p.body.x, entry.entrance.y - p.body.y) <= 3.5) {
          p.ctl.mx = p.ctl.my = 0;
        } else walkCommute(w, p, entry, dt);
      } else if (p.commute) walkCommute(w, p, p.commute, dt);
      else wander(w, p, dt);
      break;
    case 'stand': case 'guard': standAt(w, p, dt); break;
    case 'flee': done = flee(w, p, dt); break;
    case 'cower': p.ctl.mx = 0; p.ctl.my = 0; done = ai.t > 3; if (done) setTask(p, 'flee', 0, ai.tx, ai.ty); return;
    // Held up (systems/robbery.ts ends it): hands up, facing whoever's holding the gun.
    case 'surrender': {
      p.ctl.mx = 0; p.ctl.my = 0;
      const t = w.peds.get(ai.target);
      if (t) p.aim = Math.atan2(t.body.y - p.body.y, t.body.x - p.body.x);
      return;
    }
    // Talking with someone (systems/faceTalk.ts): stood facing them for `tx` seconds, or until
    // they walk off.
    case 'chat': {
      p.ctl.mx = 0; p.ctl.my = 0;
      const t = w.peds.get(ai.target);
      if (t) p.aim = Math.atan2(t.body.y - p.body.y, t.body.x - p.body.x);
      done = !t || t.dead || ai.t > ai.tx || dist(p.body.x, p.body.y, t.body.x, t.body.y) > 6;
      break;
    }
    case 'attack': done = attack(w, p, dt); break;
    case 'arrest': done = arrest(w, p, dt); break;
    case 'revive': done = revive(w, p, dt); break;
    case 'extinguish': done = extinguish(w, p, dt); break;
    case 'return': done = returnToVehicle(w, p, dt); break;
    case 'treat': done = treat(w, p, dt); break;
    case 'pee': done = pee(w, p, dt); break;
    default: done = true;
  }
  if (done) {
    p.trigger = false;
    if (ai.task === 'flee') ai.block = -1;
    BEHAVIOURS[p.spec.behaviour].idle(w, p);
  }
}

function vehicleTask(w: World, p: Ped, dt: number): void {
  const v = w.vehicles.get(p.vehicle);
  if (!v) { p.vehicle = 0; return; }
  const ai = p.ai!;
  if (v.wrecked || v.burning >= 0) {
    unseatPed(w, p, true);
    setTask(p, 'flee', 0, v.body.x, v.body.y);
    return;
  }
  if (p.seat !== 0) { passenger(w, p, v); return; }
  v.ctl.up = false; v.ctl.down = false;
  if (v.waitingForCrew && ai.task !== 'pursue' && ai.task !== 'respond') {
    v.ctl.throttle = v.ctl.steer = 0; v.ctl.handbrake = true; return;
  }
  switch (ai.task) {
    case 'pursue': pursue(w, p, v, dt); break;
    case 'respond': respond(w, p, v, dt); break;
    default: {
      if (ai.task !== 'drive') setTask(p, 'drive');
      if (ai.panicT > 0) ai.panicT -= dt;
      v.siren = false;
      if (v.serviceGoal && ai.panicT <= 0) {
        const goal = v.serviceGoal;
        // A goal short of its bay (a valet's, systems/valet.ts) parks once it's there, lined up.
        const atBay = goal.bay && Math.hypot(v.body.x-goal.bay.x,v.body.y-goal.bay.y)<24 &&
          ((goal.x === goal.bay.x && goal.y === goal.bay.y) || finishingParking(v, goal.bay) || Math.hypot(v.body.x-goal.x,v.body.y-goal.y) < 10);
        if (goal.bay && atBay) {
          if (finishParking(w,v,goal.bay,dt)) { v.serviceParked = true; v.ctl.handbrake = true; v.ctl.throttle = 0; }
        } else if (flies(v.spec)) {
          const distance = driveTo(w,v,p,goal.x,goal.y,dt,{stopAt:5,ram:false});
          if (goal.returning && distance < 12) { v.ctl.up = false; v.ctl.down = true; }
        } else if (goal.returning || (goal.stop && !goal.bay)) {
          // Direct delivery routing has no lane preview. Enter the ordinary
          // traffic controller on the current street for the whole pull-over.
          if (goal.stop && !v.spec.siren && (ai.drive?.yieldT || sirenApproaching(w, v))) {
            if (!ai.drive?.yieldT) ai.drive = newDrive(w, v);
            cruise(w, v, p, dt);
            if (ai.drive && !ai.drive.yieldT) ai.drive = null;
            break;
          }
          const remaining = Math.hypot(v.body.x - goal.x, v.body.y - goal.y);
          // A sweeper can finish a run just before a junction. Keep the
          // lane path and working speed until the depot approach.
          if (goal.returning && v.crawl && remaining > 20) {
            cruise(w, v, p, dt);
            break;
          }
          driveTo(w,v,p,goal.x,goal.y,dt,{stopAt:6,ram:false,speed:remaining <= 20 ? 5 : 14,
            frontage:w.map.nearestSegment(goal.x,goal.y).seg});
        } else cruise(w,v,p,dt); // in traffic, turning toward the goal's side of its street (a valet's too)
        break;
      }
      if (flies(v.spec)) { v.ctl.down = true; v.ctl.throttle = 0; v.ctl.steer = 0; break; }
      const goal = ai.panicT > 0 ? undefined : p.commute;
      const spot = v.parkingTarget;
      if (goal && spot && spot.lot === goal.lot && readyToFinishParking(v, spot)) {
        if (!finishParking(w, v, spot, dt)) break;
        unseatPed(w, p, true);
        setTask(p, 'wander');
        break;
      }
      cruise(w, v, p, dt, ai.panicT > 0, goal);
    }
  }
  // A train at the crossing ahead: wait for it (ai/crossings.ts).
  if (waitForTrain(w, v)) { v.ctl.throttle = 0; v.ctl.sprint = false; v.ctl.handbrake = true; }
}

/** Everyone gets out; each crew member picks a job against the target. */
export function crewExit(w: World, v: Vehicle, job: (p: Ped) => void): void {
  for (const sid of [...v.seats]) {
    const c = sid ? w.peds.get(sid) : undefined;
    if (!c || c.player || !c.ai) continue;
    unseatPed(w, c, true);
    c.ai.crew = v.id;
    c.ai.block = -1;
    job(c);
  }
}

function pursue(w: World, p: Ped, v: Vehicle, dt: number): void {
  const ai = p.ai!;
  const t = w.peds.get(ai.target);
  const pl = t?.player;
  const military = p.spec.behaviour === 'military';
  const giveUp = !t || t.dead || (pl && (pl.wanted === 0 || pl.mode >= Mode.Dead)) || (military && !soldierHostile(w, p, t));
  if (giveUp) { v.siren = false; setTask(p, 'drive'); return; }
  const lethal = !pl || pl.lethal || military;
  v.siren = !!v.spec.siren;
  const pos = w.pedPos(t!);
  const tv = t!.vehicle ? w.vehicles.get(t!.vehicle) : undefined;
  if (flies(v.spec)) {
    driveTo(w, v, p, pos.x, pos.y, dt, { stopAt: 22, ram: false });
    gunner(w, p, v, pos, lethal);
    return;
  }
  // Someone indoors (a shop, an upper floor): drive to the street outside the door and go in on foot.
  const goal = tv ? { x: pos.x, y: pos.y, indoors: false } : streetGoal(w, pos.x, pos.y);
  const d = driveTo(w, v, p, goal.x, goal.y, dt, { stopAt: goal.indoors ? 2 : lethal ? 4 : 8, frontage: goal.frontage, ram: lethal && !!tv });
  if (v.spec.weapons?.length) { gunner(w, p, v, pos, lethal); if (d > 12) return; }
  const tSlow = tv ? Math.hypot(tv.body.vx, tv.body.vy) < 2 : true;
  const mySlow = Math.hypot(v.body.vx, v.body.vy) < (goal.indoors ? 1 : 3);
  let reach = goal.indoors ? 8 : tv ? 14 : lethal ? 20 : 12;
  if (goal.indoors && mySlow && d > reach && d < 22) {
    // Another arriving unit can already occupy the door. Stop behind it and finish on foot.
    w.vehiclesNear(goal.x, goal.y, 8, parked => {
      if (parked !== v && Math.hypot(parked.body.vx, parked.body.vy) < 1) reach = 22;
    });
  }
  if (d < reach && tSlow && mySlow && !v.spec.weapons?.length) {
    v.ctl.throttle = 0; v.ctl.handbrake = true;
    crewExit(w, v, (c) => setTask(c, lethal || c.spec.behaviour === 'military' ? 'attack' : 'arrest', t!.id));
  }
}

/** Driver-operated mounted weapons (tank cannon, gunship guns). */
function gunner(w: World, p: Ped, v: Vehicle, pos: { x: number; y: number }, lethal: boolean): void {
  const want = Math.atan2(pos.y - v.body.y, pos.x - v.body.x);
  p.aim = want;
  const d = dist(v.body.x, v.body.y, pos.x, pos.y);
  const aligned = flies(v.spec) ? Math.abs(angleDiff(v.body.angle, want)) < 0.5 : Math.abs(angleDiff(v.turret, want)) < 0.08;
  p.trigger = lethal && aligned && d < 85 && d > 8 && !p.triggerPrev;
  if (v.spec.weapons && v.spec.weapons.length > 1) v.vw = d < 45 ? 0 : 1;
}

function passenger(w: World, p: Ped, v: Vehicle): void {
  const driver = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
  p.trigger = false;
  if (!driver) {
    // Riding along with a player who's stepped out (a story's cast: a drop, a shop): they wait in it.
    const host = v.authorizedDriver ? w.peds.get(v.authorizedDriver) : undefined;
    if (p.persistent && host?.player && !host.dead && dist(v.body.x, v.body.y, host.body.x, host.body.y) < 60) return;
    // Driver gone (shot, jacked): bail out.
    unseatPed(w, p, true);
    BEHAVIOURS[p.spec.behaviour].idle(w, p);
    return;
  }
  const dai = driver.ai;
  if (!dai || dai.task !== 'pursue') return;
  const t = w.peds.get(dai.target);
  if (!t || t.dead) return;
  const lethal = !t.player || t.player.lethal || p.spec.behaviour === 'military';
  armBest(p);
  const spec = WEAPONS[p.weapons[p.wi].w];
  if (!lethal || !firesFromSeat(spec, p.seat, v.spec)) return;
  const pos = w.pedPos(t);
  const d = dist(v.body.x, v.body.y, pos.x, pos.y);
  if (d > Math.min(spec.range, 45)) return;
  if (w.statics.raycast(v.body.x, v.body.y, pos.x, pos.y, Math.max(1.2, v.body.alt - 2))) return;
  p.aim = Math.atan2(pos.y - v.body.y, pos.x - v.body.x);
  p.trigger = spec.auto || !p.triggerPrev;
}

function respond(w: World, p: Ped, v: Vehicle, dt: number): void {
  const ai = p.ai!;
  v.siren = !!v.spec.siren;
  const goal = p.spec.behaviour === 'medic' ? streetGoal(w, ai.tx, ai.ty) : { x: ai.tx, y: ai.ty, frontage: undefined };
  const d = driveTo(w, v, p, goal.x, goal.y, dt, { stopAt: 9, ram: false, speed: 22, frontage: goal.frontage });
  if (ai.t > 90 && v.stationLot === undefined) { setTask(p, 'drive'); return; }
  if (d < 16 && Math.abs(forwardSpeed(v.body)) < 1.5) {
    const job = ai.target;
    const at = { x: ai.tx, y: ai.ty };
    v.siren = false;
    crewExit(w, v, (c) => {
      if (c.spec.behaviour === 'medic') setTask(c, 'revive', job);
      else setTask(c, 'extinguish', 0, at.x, at.y);
    });
  }
}
