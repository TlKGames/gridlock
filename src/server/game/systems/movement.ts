import { stepThrown } from '../../../shared/sim/pedImpact';
import { stepDive } from '../../../shared/sim/diving';
import { weighBoat } from './boatLoad';
import { holdLines } from './marinas';
import { depthAt, SWIM_DEPTH, waterPace, limitSwimmer } from '../../../shared/world/bathymetry';
import { recordDrive } from './pedestrianSweep';
import { stanceOf, stepCrouch, stanceDrop, CROUCH_PACE, HEAD_GAP } from '../../../shared/sim/combatStance';
import { pedTop } from '../../../shared/sim/aimRay';
import { foldedRig } from '../ai/freightClearance';
// Moves NPC peds and all vehicles not stepped by a player's input; handles water,
// burning wrecks, turrets and horns.
import { angleDiff, approach } from '../../../shared/math';
import { flies, floats, isScripted } from '../../../shared/sim/kinds';
import { FX } from '../../../shared/protocol';
import { collideStatic, stepFoot, stepVehicle, wearOf } from '../../../shared/sim/physics';
import { stepSkate } from '../../../shared/sim/skate';
import { untouchable } from '../../../shared/kids';
import { RINK } from '../../../shared/packs';
import { tunedSpec } from '../../../shared/sim/tuning';
import { surfaceUnder } from './roadSnow';
import { holdOnRoof } from '../../../shared/sim/roofWalk';
import { killPed, landingDamage, wallCrash, wreckVehicle } from '../combat/damage';
import { tickWeapon, tryFire } from '../combat/fire';
import { swingFacing, swingPace } from '../combat/melee';
import type { Ped, Vehicle } from '../entities';
import { removeVehicle } from '../factory';
import type { World } from '../world';
import { clearBody, following, moveBody } from '../ai/wheelLift';
import { grazing } from './graze';
import { bolting } from './spook';

/** Down this long (s) after a spill on skates. */
const SPILL_S = 1.6;

export function stepPedBody(w: World, p: Ped, dt: number, speed: number): void {
  const b = p.body;
  const ox = b.x, oy = b.y;
  if (b.tumble !== undefined) {
    stepThrown(b,dt,w.statics);
    p.down = Math.max(.42,p.down-dt);
    if (b.alt > 0) return;
  } else if (p.down > 0 || p.dead || (p.stagger ?? 0) > 0) {
    // Floored or reeling: no control, sliding to a stop with whatever knocked you.
    p.down = Math.max(0, p.down - dt);
    if (p.stagger) p.stagger = Math.max(0, p.stagger - dt);
    b.vx *= Math.exp(-5 * dt); b.vy *= Math.exp(-5 * dt);
    b.x += b.vx * dt; b.y += b.vy * dt;
    w.statics.resolveCircle(b, 0.35, b.alt, true);
    holdOnRoof(b, ox, oy, w.statics);
  } else if (p.skating) {
    // On skates on a rink (systems/rinks.ts): gliding. A hard enough jolt (the boards, a hard stop
    // at full tilt) puts you down; never a kid (shared/kids.ts).
    const jolt = stepSkate(b, p.ctl, RINK.skate, p.skating === 1, dt, w.statics);
    if (jolt > RINK.skate.fall && !untouchable(p.spec)) p.down = Math.max(p.down, SPILL_S);
  } else {
    // Players have no keys to staff-only doors (world/doors.ts); everyone else does.
    stepFoot(b, p.ctl, p.player?waterPace(w.map,b,speed,p.ctl.sprint):speed, dt, w.statics, !p.player);
  }
  // Player movement is predicted with this same bed profile. Keep NPC paths on land.
  if(p.player){
    limitSwimmer(w.map,b);
    const depth=b.alt<=.3?depthAt(w.map,b.x,b.y):0;
    const deep=depth>=SWIM_DEPTH;
    if(p.dead || p.down>0 || p.stagger) b.dive=undefined;
    else stepDive(b,depth,p.ctl.down,p.ctl.up,dt);
    if(deep && !p.swimT)w.emit(FX.Splash,Math.round(b.x),Math.round(b.y));
    p.swimT=deep?p.swimT+dt:0;
    return;
  }
  if (w.map.isWater(b.x, b.y)) {
    if (w.map.isWater(ox, oy)) {
      p.swimT += dt;
      if (p.swimT > 1.5 && !p.dead) killPed(w, p, w.peds.get(p.lastHitBy) ?? null);
    } else { b.x = ox; b.y = oy; b.vx = 0; b.vy = 0; }
  } else p.swimT = 0;
}

/** The ordinary NPC movement/fire step, also used by the opt-in local tactics drill. */
export function stepNpcPed(w: World, p: Ped, dt: number): void {
  if (p.player || p.vehicle && p.dead) return;
  tickWeapon(p, dt);
  if (p.vehicle) {
    p.coverCrouch = p.crouched = false; p.crouchAmount = 0; p.ctl.height = undefined;
    if (!p.dead) tryFire(w, p);
    return;
  }
  if (p.dead) { p.deadT += dt; stepPedBody(w, p, dt, 0); return; }
  const locked = p.down > 0 || (p.stagger ?? 0) > 0 || !!p.move || !!p.sitAt || !!p.skating;
  const wants = p.ai?.task === 'attack' && !!p.coverCrouch;
  // Noncombat walkers retain their existing movement rules and avoid new per-tick world queries.
  if (wants || stanceOf(p) > 0) {
    const canStand = w.statics.headroomAt(p.body.x, p.body.y, p.body.alt) >= pedTop(false) + HEAD_GAP;
    p.crouchAmount = locked ? 0 : stepCrouch(stanceOf(p), wants, dt, canStand);
    p.crouched = p.crouchAmount > 1e-6;
    p.ctl.height = locked || !p.crouched ? undefined : pedTop(false) - stanceDrop(p.crouchAmount) + HEAD_GAP;
  }
  stepPedBody(w, p, dt, p.spec.runSpeed * (p.crouched ? CROUCH_PACE : 1) * swingPace(p, w.time));
  const moving = p.body.vx * p.body.vx + p.body.vy * p.body.vy > 0.3 ** 2;
  p.body.angle = p.swing ? swingFacing(p, p.aim, w.time) : p.trigger || p.ai?.task === 'attack' || !moving ? p.aim : Math.atan2(p.body.vy, p.body.vx);
  tryFire(w, p);
}

export function updateNpcPeds(w: World, dt: number): void {
  w.traceStep?.('room', 'On-foot NPC movement');
  for (const p of w.peds.values()) if (!p.vehicle) stepNpcPed(w, p, dt);
  w.traceStep?.('room', 'Seated NPC updates');
  // Keep the original on-foot then vehicle ordering.
  for (const p of w.peds.values()) if (p.vehicle) stepNpcPed(w, p, dt);
}

// Terrain is fixed for a city. Reuse the grade only for an unchanged
// parked pose. A new pose still checks terrain and obstacle contacts run
// every tick, including when a parked vehicle is pushed into a wall.
const levelParking = new WeakMap<Vehicle, { x: number; y: number; angle: number; terrain: World['statics']['terrain'] }>();
function parkedLevel(w: World, v: Vehicle): boolean {
  const terrain = w.statics.terrain;
  if (!terrain) return true;
  const { x, y, angle } = v.body;
  const saved = levelParking.get(v);
  if (saved && saved.x === x && saved.y === y && saved.angle === angle && saved.terrain === terrain) return true;
  if (w.statics.gradeAt(x, y, Math.cos(angle), Math.sin(angle)) !== 0) return false;
  levelParking.set(v, { x, y, angle, terrain });
  return true;
}

export function updateVehicles(w: World, dt: number): void {
  for (const v of w.vehicles.values()) {
    if (v.crossing || (v.awaitingDriver && v.seats[0]) || v.towedBy || v.flightSlot !== undefined) continue;
    v.fireCd = Math.max(0, v.fireCd - dt);
    if (v.horn) { w.emit(FX.Horn, v.id); v.horn = false; }
    const driver = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
    // A train's cars are laid along the track by systems/trains.ts, an airliner flown by
    // systems/airliners.ts, not driven.
    if (!v.voyageDock && !driver?.player && !isScripted(v.spec)) {
      // A horse called by its rider (systems/mounts.ts) or led on foot (systems/tack.ts) goes on its own.
      const driven = (!!driver && !driver.dead && !v.wrecked) || ((v.calledBy > 0 || !!v.ledBy || bolting(v) || grazing(v) || !!v.scripted) && !v.wrecked);
      const vx = v.body.vx, vy = v.body.vy;
      const load = v.wheelLoad ? w.vehicles.get(v.wheelLoad) : undefined;
      const previous = load ? { ...v.body } : undefined;
      if (!driven && floats(v.spec) && holdLines(v)) {
        v.surface=0;
      } else if (v.recoveryPose) {
        moveBody(v, v.recoveryPose, dt);
        delete v.recoveryPose;
      } else if (!driven && !load && v.spec.movement === 'wheels' && !v.spec.gaits &&
          vx === 0 && vy === 0 && v.body.av === 0 && !v.body.skid &&
          !v.body.stalled && !v.body.roll && !v.body.spin && v.body.flight === undefined && parkedLevel(w, v)) {
        // No force or turn at rest. Still resolve freshly placed obstacles,
        // then run contacts, occupants, fires, water and all timers as usual.
        v.surface = 0;
        wallCrash(w, v, collideStatic(v.body, v.spec, w.statics, 0), vx, vy);
      } else {
        const { x, y, angle } = v.body;
        if (v.spec.movement === 'boat') weighBoat(w,v);
        // A stranded NPC uses the same righting maneuver as a player,
        // including the rest and angular speed requirements in stepRoll.
        const controls = driven && driver?.ai && Math.abs(v.body.roll ?? 0) > .8
          ? { ...v.ctl, throttle: 1, handbrake: true } : v.ctl;
        wallCrash(w, v, stepVehicle(v.body, tunedSpec(v.spec, v.mods), controls, dt, w.statics, driven, undefined, wearOf(v.hp / v.spec.hp, v.id, v.parts), surfaceUnder(w, v, driven), w.fences.strike), vx, vy);
        landingDamage(w, v);
        w.fences.commit(v);
        recordDrive(v, w.time, x, y, angle, vx, vy, dt);
      }
      if (load && previous) {
        const pose = following(v, load, v.body, load.body);
        if (clearBody(w, load, pose, v, load.body) && !foldedRig(v,v.body,load,pose)) moveBody(load, pose, dt);
        else {
          Object.assign(v.body, previous, {vx:0, vy:0, av:0});
          Object.assign(load.body, {vx:0, vy:0, av:0});
        }
      }
      if (driver && v.spec.turret) v.turret = turnTurret(v.turret, driver.aim, dt, v.spec.turret);
    }
    if (!v.spec.turret) v.turret = v.body.angle;
    // How long this vehicle has been sitting still for no good reason (lights/junctions don't count).
    const why = driver?.player ? undefined : driver?.ai?.drive?.why;
    const waiting = why === 'light' || why === 'stop sign' || why === 'junction' || why === 'car' || why === 'ped' || why === 'siren';
    v.idleT = !waiting && v.body.vx * v.body.vx + v.body.vy * v.body.vy < 0.25 ? v.idleT + dt : 0;
    for (const sid of v.seats) {
      const o = sid ? w.peds.get(sid) : undefined;
      if (o) { o.body.x = v.body.x; o.body.y = v.body.y; o.body.alt = v.body.alt; }
    }
    if (v.burning >= 0) {
      v.burning += dt;
      if (v.burning > 5) wreckVehicle(w, v);
    }
    if (v.wrecked) {
      v.wreckT += dt;
      if (flies(v.spec)) v.body.alt = approach(v.body.alt, 0, 14 * dt);
      if (floats(v.spec)) sink(w, v, dt); // a burnt-out boat goes down
      continue;
    }
    sink(w, v, dt);
  }
}

function sink(w: World, v: Vehicle, dt: number): void {
  if (flies(v.spec) && v.body.alt > 0.5) { v.sinkT = 0; return; }
  if (floats(v.spec) && !v.wrecked) { v.sinkT = 0; return; } // it floats
  if (!w.map.isWater(v.body.x, v.body.y) || depthAt(w.map,v.body.x,v.body.y)<.65) { v.sinkT = 0; return; }
  if (v.sinkT === 0) w.emit(FX.Splash, Math.round(v.body.x), Math.round(v.body.y));
  v.sinkT += dt;
  v.body.vx *= Math.exp(-2 * dt); v.body.vy *= Math.exp(-2 * dt);
  if (v.sinkT < 2.5) return;
  for (const sid of v.seats) {
    const o = sid ? w.peds.get(sid) : undefined;
    if (o && !o.dead) killPed(w, o, null);
  }
  removeVehicle(w, v);
}

export function turnTurret(cur: number, want: number, dt: number, rate: number): number {
  const d = angleDiff(cur, want);
  const step = rate * dt;
  return cur + Math.max(-step, Math.min(step, d));
}
