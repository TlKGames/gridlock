import { MOVE } from '../../../shared/sim/parkour';
import { swimming } from '../../../shared/sim/diving';
import { weighBoat } from './boatLoad';
import { launchSkiff,tieUp } from './marinas';
import { recordDrive } from './pedestrianSweep';
import { withHitView } from '../combat/hitHistory';
// Applies player inputs (movement, weapons, vehicles) and handles death/busted/respawn.
import { pedTop } from '../../../shared/sim/aimRay';
import { updateLean, coverWantsCrouch } from '../combat/lean';
import { crouchFor, stepCrouch, stanceDrop, stanceOf, HEAD_GAP } from '../../../shared/sim/combatStance';
import { angleDiff, dist } from '../../../shared/math';
import { armAcross, armsOut } from '../../../shared/sim/leanOut';
import { PLAYER_ARCHETYPE, RULES, UNARMED, VEHICLES, type VehicleSpec, WEAPONS, weaponIndex } from '../../../shared/packs';
import { flies, floats, onRails } from '../../../shared/sim/kinds';
import { busEnter, busLeave } from './buses';
import { stationEnter, trainLeave } from './trains';
import { BTN, EDGE_BUTTONS, type InputMsg, Mode, type S2C } from '../../../shared/protocol';
import { footPace, stepVehicle, trailerCentre, wearOf } from '../../../shared/sim/physics';
import { driveSpec, nitroOn } from '../../../shared/sim/tuning';
import { surfaceUnder } from './roadSnow';
import { damagePed, killPed, landingDamage, wallCrash } from '../combat/damage';
import { climbStairs } from './lifts';
import { callMount, canGallop } from './mounts';
import { callCar } from './carDelivery';
import { toggleHitch } from './hitching';
import { reinIn } from './spook';
import { mounted, reinByTack } from './tack';
import { onAttacked } from '../ai/reactions';
import { beginAttempt, cancelAttempt, stepAttempt } from './carSkills';
import { vehicleAccess, type Access } from '../vehicleAccess';
import { reload, tickWeapon, tryFire } from '../combat/fire';
import { swingFacing, swingPace } from '../combat/melee';
import { holdsMelee } from '../combat/meleeGuard';
import { equipWeapon } from '../combat/weaponActions';
import { canTakeUp } from '../combat/driverGun';
import { beginLesson, endLesson } from './airliners';
import type { Ped, Player, Vehicle } from '../entities';
import { freeSeat, giveWeapon, seatPed, shoreBeside, spawnPed, unseatPed } from '../factory';
import type { World } from '../world';
import { stepPedBody, turnTurret } from './movement';
import { checkSeat, holdSeat } from './seating';
import { downedNear, downTick, helpUp } from './revive';
import { isRighting, righting } from './righting';
import { footMove } from './parkour';
import { issueFine } from './fines';
import { chargePending, clearHeat, crime } from './wanted';
import { HOLD_INPUT_TICKS, inputSteps, resetInputBudget, spendIdleInput } from './inputBudget';

/** How long a player's held waiting for their next input before the server carries on without it. */
const HOLD_TICKS = HOLD_INPUT_TICKS;

export function processPlayers(w: World, dt: number, pendingTicks = 0): void {
  for (const pl of w.players.values()) {
    const p = w.peds.get(pl.pid);
    if (!p) continue;
    // Into a car whose radio someone retuned: tune in to the same station.
    if (p.vehicle !== (pl.radioVid ?? 0)) {
      pl.radioVid = p.vehicle;
      const station = w.vehicles.get(p.vehicle)?.radio;
      if (station !== undefined) pl.send({ t: 'radio', vid: p.vehicle, station } satisfies S2C);
    }
    if (pl.mode === Mode.Dead || pl.mode === Mode.Busted) {
      delete pl.carAttempt;
      resetInputBudget(pl);
      // Nothing moves them, but the action key still counts: held while down, it's giving up
      // (systems/revive.ts). With no input this tick it stays as it was.
      const last = pl.queue.at(-1);
      pl.actHeld = pl.down ? (last ? (last[6] & BTN.act) !== 0 : pl.actHeld) : false;
      pl.queue.length = 0;
      pl.reviving = undefined;
      if (p.dead) { p.deadT += dt; stepPedBody(w, p, dt, 0); } // how long they've lain (a medic waits a moment)
      // Down: someone may get them up yet (systems/revive.ts); WASTED's countdown starts when it's over.
      if (downTick(w, pl, p, dt)) continue;
      pl.respawnT -= dt;
      if (pl.respawnT <= 0) {
        if (w.outOfPlay(pl)) { pl.respawnT = Infinity; continue; } // dead for good, or inside
        respawn(w, pl, p);
      }
      continue;
    }
    // Health creeps back once you've not been hurt for a while (and you're not on fire).
    const regen = RULES.healthRegen;
    if (!p.dead && p.hp < p.spec.hp && p.burning <= 0 && w.time - p.lastHitT > regen.delay) p.hp = Math.min(p.spec.hp, p.hp + regen.perSec * dt);
    // One input a tick, as the client made them. The client predicts its own car (or ped) one step
    // per input, so the server must move it exactly one step per input too: an extra step taken
    // on a guess is a jump on the player's screen when the next snapshot lands. So when the inputs
    // run dry for a moment (a long frame in the browser, a late packet) the player just waits for
    // them; delayed inputs catch up at most two a tick within earned server time. A player gone
    // quiet for longer coasts or stops walking. Their requested crouch and an accepted cook
    // survive the stall. An aircraft keeps its flight controls to avoid stalling.
    const count = inputSteps(pl, dt, pendingTicks);
    if (count === 0) {
      pl.starved = (pl.starved ?? 0) + 1;
      if (pl.starved <= HOLD_TICKS) {
        pl.held = (pl.held ?? 0) + 1;
        if (p.cook) tryFire(w, p); // An accepted fuse keeps server time while movement waits.
      } else {
        pl.stale = (pl.stale ?? 0) + 1;
        spendIdleInput(pl, dt);
        const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
        const [seq, mx, my, throttle, steer, aim, btn] = pl.last;
        const stance = btn & (p.swimT ? BTN.manualAim : BTN.crouch | BTN.manualAim);
        const cooking = p.cook ? BTN.fire : 0;
        const stale: InputMsg = v && flies(v.spec) && v.spec.movement !== 'plane'
          ? [seq, mx, my, throttle, steer, aim, btn & ~EDGE_BUTTONS & ~BTN.fire, -1]
          : [seq, 0, 0, p.cook ? throttle : 0, 0, aim, stance | cooking, -1];
        applyInput(w, pl, p, stale, dt);
        p.triggerPrev = !!(btn & BTN.fire); // Only a real release rearms a trigger.
      }
    } else {
      pl.starved = 0;
      for (let k = 0; k < count; k++) {
        const inp = pl.queue.shift()!;
        pl.last = inp;
        pl.ack = inp[0];
        applyInput(w, pl, p, inp, dt);
      }
    }
    if (pl.carAttempt) {
      const car = stepAttempt(w, pl, p, dt);
      if (car) takeWheel(w, pl, p, car, 'stranger');
    }
    climbStairs(w, pl, p);
    helpUp(w, pl, p, dt); // the action key held over someone down (systems/revive.ts)
    pl.bustT = Math.max(0, pl.bustT - dt);
    if (pl.bustT > 1.4) bust(w, pl, p);
  }
}

function applyInput(w: World, pl: Player, p: Ped, inp: InputMsg, dt: number): void {
  withHitView(w, pl, inp, () => applyPlayerInput(w, pl, p, inp, dt));
}
function applyPlayerInput(w: World, pl: Player, p: Ped, inp: InputMsg, dt: number): void {
  if (p.dead) return;
  if(p.move?.k===MOVE.ladder){
    p.trigger=p.aimHeld=pl.actHeld=false;
    p.ctl.mx=p.ctl.my=0;
    footMove(w,p,false,0,0,p.move.edge,dt);
    tickWeapon(p,dt);
    return;
  }
  const [, mx, my, throttle, steer, aim, buttons, wish, pitch] = inp;
  const btn = pl.hockey && pl.hockey.phase !== 'queue'
    ? buttons & ~(BTN.fire | BTN.aim | BTN.steady | BTN.reload | BTN.snowball)
    : buttons;
  p.aim = aim;
  p.manualAim = !!(btn & BTN.manualAim);
  // Eye-level views supply pitch; top-down chooses height before recoil using shared physical targets.
  p.aimPitch = btn & BTN.eye ? pitch ?? 0 : undefined;
  p.aimHeld = (btn & BTN.aim) !== 0;
  p.steady = (btn & BTN.steady) !== 0;
  p.aimRegion = btn & BTN.preciseLegs ? 3 : btn & BTN.preciseHead ? 1 : 2;
  p.trigger = (btn & BTN.fire) !== 0;
  pl.actHeld = (btn & BTN.act) !== 0;
  // The action key: a door in front of you on foot (systems/doorways.ts), else in or out of a car;
  // over someone down it's for getting them up (systems/revive.ts), not a car.
  if (btn & BTN.enter && pl.carAttempt) cancelAttempt(w, pl);
  else if (btn & BTN.enter && (p.vehicle || !downedNear(w, p)) && (p.vehicle || !w.useDoor(p))) toggleVehicle(w, pl, p);
  if (p.vehicle) p.sitAt = undefined;
  const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
  const swim = !v && !p.move && !p.sitAt && swimming(w.map,p.body);
  if (!swim) p.body.dive=undefined;
  if (swim) p.trigger=false;
  const stanceLock = swim || !!v || !!p.sitAt || !!p.move || p.down > 0 || !!pl.reviving || isRighting(pl) || !!p.skating;
  let coverAvailable = !stanceLock && !holdsMelee(p) && WEAPONS[p.weapons[p.wi]?.w]?.kind !== 'thrown';
  const canStand = w.statics.headroomAt(p.body.x, p.body.y, p.body.alt) >= pedTop(false) + HEAD_GAP;
  p.crouchAmount = stanceLock ? 0 : stepCrouch(stanceOf(p), crouchFor(btn) || coverWantsCrouch(w, p, btn, coverAvailable), dt, canStand);
  p.crouched = p.crouchAmount > 1e-6;
  p.ctl.height = stanceLock ? undefined : pedTop(false) - stanceDrop(p.crouchAmount) + HEAD_GAP;
  if (stanceLock) { p.coverSide = 0; p.coverHug = 0; p.coverState = 0; }
  if (btn & (BTN.next | BTN.prev)) {
    if (v && p.seat === 0 && v.spec.weapons && v.spec.weapons.length > 1) v.vw = (v.vw + 1) % v.spec.weapons.length;
    else cycleWeapon(p, btn & BTN.next ? 1 : -1, v?.spec);
  }
  // (At the wheel, nothing two-handed: combat/driverGun.ts.)
  if (wish >= 0 && wish < p.weapons.length && wish !== p.wi && canTakeUp(p, wish, v?.spec, p.seat)) takeUp(p, wish);
  // Reload, the driver too (a gun made for a car window, one-handed: shared/sim/firingArc.ts).
  if (btn & BTN.reload) reload(w, p);
  if (v) {
    if (p.seat === 0) {
      v.ctl.throttle = throttle; v.ctl.steer = steer;
      v.ctl.handbrake = (btn & BTN.handbrake) !== 0;
      // A mount gallops on Sprint while it has the wind (systems/mounts.ts spends and restores it).
      v.ctl.sprint = (btn & BTN.sprint) !== 0 && canGallop(v);
      reinIn(v); // a rearing horse won't go, a lame one won't go faster than a trot (systems/spook.ts)
      reinByTack(v); // its saddle's pace; a halter won't gallop (systems/tack.ts)
      v.ctl.up = (btn & BTN.up) !== 0; v.ctl.down = (btn & BTN.down) !== 0;
      if (btn & BTN.horn) {
        if (v.spec.siren) v.siren = !v.siren;
        else if (v.spec.works) v.work = !v.work;
        else if (v.spec.customers) v.tune = !v.tune;
        else { v.horn = true; w.nightWork?.horn(pl, p, v); }
      }
      if (btn & BTN.hitch) toggleHitch(w, pl, v);
      const vx = v.body.vx, vy = v.body.vy;
      // The steer assist only when the driver has it on (top-down, or every view by their setting).
      const assist = btn & BTN.assist ? (x: number, y: number) => w.map.onRoad(x, y) : undefined;
      // Its parts (shared/sim/tuning.ts), and nitrous while the gallop action's held on the gas.
      const nos = (btn & BTN.sprint) !== 0, spec = driveSpec(v.spec, v.mods, nos, throttle);
      if (v.mods && nitroOn(v.spec, v.mods, nos, throttle)) v.mods.nitro = Math.max(0, (v.mods.nitro ?? 0) - dt);
      const { x, y, angle } = v.body;
      if (v.spec.movement === 'boat') weighBoat(w,v);
      wallCrash(w, v, stepVehicle(v.body, spec, v.ctl, dt, w.statics, true, assist, wearOf(v.hp / v.spec.hp, v.id, v.parts), surfaceUnder(w, v, true), w.fences.strike), vx, vy);
      landingDamage(w, v);
      w.fences.commit(v);
      recordDrive(v, w.time, x, y, angle, vx, vy, dt);
      if (v.spec.turret) v.turret = turnTurret(v.turret, aim, dt, v.spec.turret);
      p.body.x = v.body.x; p.body.y = v.body.y;
      // Aiming over to the far side, the gun arm goes across the passenger's seat (kept as it comes
      // back in; shared/sim/leanOut.ts, sent as PF.across so everyone sees the same side).
      if (armsOut(v.spec, 0) && (p.trigger || p.aimHeld)) p.armAcross = armAcross(v.spec, angleDiff(v.body.angle, aim), p.armAcross);
    }
  } else {
    if ((btn & BTN.snowball) && !stanceLock && !(btn & BTN.fire)) {
      w.snowballs.use(w, p, aim, btn & BTN.eye ? pitch ?? 0 : 0);
    }
    // A whistle for your horse where there are horses; elsewhere your car is brought to you.
    if (btn & BTN.call) { if (VEHICLES.some((s) => s.comesWhenCalled)) callMount(w, pl); else callCar(w, pl); }
    // On a seat (systems/seating.ts) you stay on it till you move off.
    checkSeat(w, p, mx, my, (btn & BTN.jump) !== 0);
    if (p.sitAt) { holdSeat(p); tickWeapon(p, dt); tryFire(w, p); return; }
    if (righting(w, pl, p, dt)) { tickWeapon(p, dt); return; } // helping a robot up (systems/righting.ts)
    p.ctl.down = swim && !!(btn & BTN.crouch);
    p.ctl.up = swim && !!(btn & BTN.jump);
    p.ctl.mx = mx; p.ctl.my = my; p.ctl.sprint = !!(btn & BTN.sprint);
    // On foot the gas slot carries how far you're aiming to throw, a share of its range (client
    // game/throwAim.ts).
    p.throwAt = Math.max(0, throttle);
    // Jump: a jump, or a climb, vault or hood slide where there's something to go over
    // (systems/parkour.ts); cars pass under you while you're off the ground.
    // Jump guarding with a melee weapon (Aim held) is a dodge (combat/meleeGuard.ts).
    if (!footMove(w, p, (btn & BTN.jump) !== 0 && canStand && !p.crouched, mx, my, aim, dt, (btn & BTN.aim) !== 0 && holdsMelee(p))) stepPedBody(w, p, dt, footPace(p.spec.runSpeed, (btn & BTN.sprint) !== 0, !!p.steady, !!p.crouched) * swingPace(p, w.time));
    // Swinging, you face where the blow's going (combat/melee.ts).
    p.body.angle = swingFacing(p, aim, w.time);
  }
  coverAvailable &&= !holdsMelee(p) && WEAPONS[p.weapons[p.wi]?.w]?.kind !== 'thrown';
  updateLean(w, p, dt, !!p.steady && !stanceLock && !holdsMelee(p), coverAvailable ? btn : btn & ~BTN.cover);
  if (!coverAvailable) p.coverState = 0;
  tickWeapon(p, dt);
  tryFire(w, p);
}

/** The next (or last) weapon with rounds left that can be held where you are (`spec`: the vehicle you're in). */
function cycleWeapon(p: Ped, dir: number, spec?: VehicleSpec): void {
  const n = p.weapons.length;
  if (n < 2) return;
  for (let k = 1; k <= n; k++) {
    const i = (p.wi + dir * k + n * 4) % n;
    const h = p.weapons[i];
    if ((WEAPONS[h.w].clip === 0 || h.ammo + h.clip > 0) && canTakeUp(p, i, spec, p.seat)) { takeUp(p, i); return; }
  }
}

/** Changing weapon: one's lowered and the other raised before it fires (the client shows it). */
export const RAISE_S = 0.25;
function takeUp(p: Ped, i: number): void {
  equipWeapon(p, i);
}

function nearestVehicle(w: World, p: Ped): Vehicle | null {
  let best: Vehicle | null = null, bd = Infinity;
  w.vehiclesNear(p.body.x, p.body.y, 9, (v) => {
    // A seatless vehicle (a wagon standing without its team) can't be got into.
    // A train is boarded at a station (systems/trains.ts), not like a car.
    // Only at your own height: a helicopter in the air is out of reach, and from a roof, the street's are.
    if (v.voyageDock || v.spec.movement === 'plane' || v.towedBy || v.recoveryDriver || v.feeder || v.wrecked || v.burning >= 0 || v.spec.seats === 0 || onRails(v.spec) || Math.abs(v.body.alt - p.body.alt) > 1) return;
    const at = v.spec.runners ? trailerCentre(v.body, v.spec, v.trailer) : v.body;
    const size = v.spec.runners ? v.spec.trailer! : v.spec;
    const d = dist(p.body.x, p.body.y, at.x, at.y) - Math.max(size.length, size.width) / 2;
    if (d < 1.8 && d < bd) { bd = d; best = v; }
  });
  return best;
}

function toggleVehicle(w: World, pl: Player, p: Ped): void {
  if (p.vehicle) {
    const v = w.vehicles.get(p.vehicle);
    if (v?.voyageDock) return;
    if (v?.spec.movement === 'plane') {
      if (v.body.alt > 0 || Math.hypot(v.body.vx,v.body.vy) >= 1) {
        w.notify('info', 'Land and brake to a stop to return the trainer.', pl);
      } else endLesson(w, pl);
      return;
    }
    if (v?.body.flight !== undefined) return; // Wait for the wheels to touch down before stepping out.
    if (v?.feeder) { busLeave(w, pl, p, v); return; }
    if (v && onRails(v.spec)) { trainLeave(w, pl, p, v); return; }
    // A helicopter has to be set down (on the street or a roof: out onto it, factory.ts placeBeside).
    if (v && flies(v.spec) && v.body.alt > w.statics.floorAt(v.body.x, v.body.y) + 1) return;
    // Out of a boat: onto the shore beside it, or not at all out on open water. Slow enough to step
    // off (no bailing out of a boat at speed).
    if (v && floats(v.spec)) {
      const at = Math.hypot(v.body.vx, v.body.vy) < 3 ? shoreBeside(w, v) : null;
      if (!at) { w.notify('info', 'Pull up to the shore to get out.', pl); return; }
      unseatPed(w, p, false);
      p.body.x = at.x; p.body.y = at.y; p.body.alt = 0;
      if (v.seats[0] === 0) { v.ctl.throttle = 0; v.ctl.steer = 0; tieUp(w,v,pl); }
      return;
    }
    if (v?.spec.runners && Math.hypot(v.body.vx, v.body.vy) > 1) {
      w.notify('info', 'Stop the sleigh before getting out.', pl);
      return;
    }
    // Bailing out on the move: step out at a crawl, get thrown down and hurt faster, and at speed
    // it's the last thing you do. The vehicle rolls on without you.
    const speed = v ? Math.hypot(v.body.vx, v.body.vy) : 0;
    unseatPed(w, p, true);
    if (v && v.seats[0] === 0) { v.ctl.throttle = 0; v.ctl.steer = 0; }
    if (speed >= RULES.bailDie) killPed(w, p, null, true);
    else if (speed > RULES.bailFall) {
      // Down briefly just over the line, longer the harder you hit the road.
      p.down = Math.max(p.down, 0.5 + (speed - RULES.bailFall) * 0.05);
      damagePed(w, p, (speed - RULES.bailFall) ** 2 * 0.2, 0, { vehicle: true });
    }
    return;
  }
  if (launchSkiff(w,pl,p))return;
  if (beginLesson(w, pl, p)) return;
  if (busEnter(w, pl, p)) return;
  const v = nearestVehicle(w, p);
  // No car to hand: at a station, take the train.
  if (!v) { stationEnter(w, pl, p); return; }
  if (v.spec.runners && Math.hypot(v.body.vx, v.body.vy) > 1) {
    w.notify('info', 'Wait for the sleigh to stop.', pl);
    return;
  }
  const driver = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
  if (driver?.player) {
    // The cab full, into the back of a pickup (shared/sim/truckBed.ts).
    const cab = freeSeat(v, 1), seat = cab > 0 ? cab : freeSeat(v, 1, true);
    if (seat > 0) {
      const access = vehicleAccess(w, p, v, seat);
      if (access.enter) seatPed(w, p, v, seat);
      else w.notify('info', access.reason!, pl);
    }
    return;
  }
  const access = vehicleAccess(w, p, v);
  if (access.challenge) return beginAttempt(w, pl, p, v, access.challenge);
  if (!access.enter || !access.ignition) {
    w.notify('info', access.reason ?? 'Cannot start this vehicle.', pl);
    return;
  }
  takeWheel(w, pl, p, v, access.role);
  if (v.spec.runners) w.notify('info', 'Ride on snow. Stop and use Hitch to park the runners, or get out to let everyone off.', pl);
}

function takeWheel(w: World, pl: Player, p: Ped, v: Vehicle, role: Access['role']): void {
  const driver = v.seats[0] ? w.peds.get(v.seats[0]) : undefined;
  if (driver) {
    unseatPed(w, driver, true);
    driver.down = 1;
    crime(w, p, 'carjack', v.body.x, v.body.y);
    onAttacked(w, driver, p);
    // Passengers bail out of a jacked car.
    for (const sid of v.seats) {
      const o = sid ? w.peds.get(sid) : undefined;
      if (o && !o.player) { unseatPed(w, o, true); onAttacked(w, o, p); }
    }
  } else if (role === 'stranger' && v.stolenBy !== pl.id) {
    crime(w, p, 'vehicleTheft', v.body.x, v.body.y);
  }
  if (role === 'stranger' || role === 'key') v.stolenBy = pl.id;
  else if (role === 'owner') v.stolenBy = 0;
  v.spot = -1;
  seatPed(w, p, v, 0);
  v.ctl.throttle = 0; v.ctl.steer = 0;
  mounted(w, pl, v); // nothing on its head: ridden by the mane, said once (systems/tack.ts)
}

export function bust(w: World, pl: Player, p: Ped): void {
  if (pl.mode === Mode.Busted) return;
  pl.bustT = 0;
  // The stars they were caught at (a Jail Time sentence's length) and this bust's charges (its
  // charge sheet): server/fate.ts.
  if (pl.hard) { pl.hard.reports = pl.reports; pl.hard.caught = pl.wanted; pl.hard.charged = { ...pl.pending }; }
  pl.mode = Mode.Busted;
  pl.respawnT = 4;
  const fine = issueFine(w, pl);
  if (p.vehicle) unseatPed(w, p, true);
  p.trigger = false;
  p.wi = 0;
  w.notify('kill', `${pl.name} got busted`);
  const charged = Object.values(pl.pending).reduce((a, n) => a + n, 0);
  chargePending(pl);
  // What the police keep (guns you picked up, contraband) is said by the inventory (items/losses.ts).
  w.notify('warn', `Busted. ${fine}${charged ? `, ${charged} ${charged === 1 ? 'felony' : 'felonies'} on your record` : ''}.`, pl);
  w.onFelony(pl);
  w.onBusted(pl);
}

/** Respawn at a hospital / owned home (death) or a precinct (busted). */
function respawn(w: World, pl: Player, old: Ped): void {
  const busted = pl.mode === Mode.Busted;
  const pos = old.vehicle ? w.pedPos(old) : old.body;
  const candidates = w.city.services.filter((s) => s.verb === (busted ? 'police' : 'hospital')).map((s) => ({ x: s.x, y: s.y }));
  if (!busted) for (const id of pl.owned) { const pr = w.city.properties[id]; if (pr.verb === 'home') candidates.push({ x: pr.x, y: pr.y }); }
  // Nowhere to go (a universe without the place): where they fell.
  let at = candidates[0] ?? { x: pos.x, y: pos.y }, bd = Infinity;
  for (const c of candidates) { const d = dist(pos.x, pos.y, c.x, c.y); if (d < bd) { bd = d; at = c; } }
  // Wasted, not caught: what you'd done since your last bust stays off the record.
  if (!busted) { pl.cash = Math.max(0, pl.cash - RULES.hospitalFee); pl.pending = {}; }
  const weapons = old.weapons;
  if (old.vehicle) unseatPed(w, old, false);
  w.peds.delete(old.id);
  const p = makeAvatar(w, pl, at.x, at.y);
  p.weapons = weapons.length ? weapons : p.weapons;
  if (!p.weapons.some((h) => h.w === UNARMED)) p.weapons.unshift({ w: UNARMED, ammo: 0, clip: 0 });
  p.wi = p.weapons.length - 1;
  pl.mode = Mode.Foot;
  pl.reports = 0;
  clearHeat(pl);
  if (busted) w.afterBust(pl, p);
}

export function makeAvatar(w: World, pl: Player, x: number, y: number): Ped {
  const p = spawnPed(w, PLAYER_ARCHETYPE, x + w.rng.range(-1.5, 1.5), y + w.rng.range(-1.5, 1.5), 0, false);
  p.player = pl;
  p.persistent = true;
  p.cash = 0;
  w.statics.resolveCircle(p.body, 0.4);
  pl.pid = p.id;
  return p;
}

export function equipStart(p: Ped): void {
  for (const s of RULES.startWeapons) giveWeapon(p, weaponIndex(s.weapon), s.ammo, true); // your own kit
  p.wi = p.weapons.length - 1;
}
