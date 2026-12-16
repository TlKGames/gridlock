import type { Ped, Player, Vehicle } from '../entities';
import { ITEMS } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import { itemsWhere } from '../items/gear';
import { vehicleAccess } from '../vehicleAccess';
import { attemptSeconds, carLevel, MAX_PRACTICE, type CarSkill } from '../vehicleLocks';
import type { World } from '../world';

export interface CarAttempt {
  car: Vehicle;
  driver: number;
  skill: CarSkill;
  remaining: number;
  assisted: boolean;
  hit: number;
}
const names = { lockpicking: 'Lockpicking', hotwiring: 'Hot-wiring' };
const hasTool = (pl: Player) => itemsWhere(pl.gear, t => ITEMS[t.i].id === 'pickgun').length > 0;
function inReach(p: Ped, v: Vehicle): boolean {
  return !p.dead && !p.vehicle && p.down <= 0 && !p.move && !p.skating && !p.trigger &&
    Math.abs(v.body.alt - p.body.alt) <= 1 && Math.hypot(v.body.vx, v.body.vy) < 0.6 &&
    Math.hypot(v.body.x - p.body.x, v.body.y - p.body.y) < Math.max(v.spec.length, v.spec.width) / 2 + 1.8;
}

export function beginAttempt(w: World, pl: Player, p: Ped, car: Vehicle, skill: CarSkill): void {
  if (!inReach(p, car)) {
    w.notify('info', 'Wait beside the stopped car to try again.', pl);
    return;
  }
  const assisted = skill === 'lockpicking' && hasTool(pl);
  const remaining = attemptSeconds(skill, pl.skills[skill], assisted);
  pl.carAttempt = { car, driver: car.seats[0], skill, remaining, assisted, hit: p.lastHitT };
  w.notify('info', `${names[skill]} · Lv ${carLevel(pl.skills[skill])}${assisted ? ' + tool' : ''} · ${remaining.toFixed(1)}s · Stay close or press again to cancel.`, pl);
}

export function cancelAttempt(w: World, pl: Player): void {
  delete pl.carAttempt;
  w.notify('info', 'Vehicle attempt cancelled.', pl);
}

// Advance once per simulation step, independent of input queue length. Only the
// exact same car, occupant and permission can finish a stage.
export function stepAttempt(w: World, pl: Player, p: Ped, dt: number): Vehicle | undefined {
  const a = pl.carAttempt!;
  const { car, skill } = a;
  if (pl.mode !== Mode.Foot || !inReach(p, car) || p.lastHitT !== a.hit || car.seats[0] !== a.driver ||
      w.vehicles.get(car.id) !== car || (a.assisted && !hasTool(pl)) ||
      vehicleAccess(w, p, car).challenge !== skill) {
    cancelAttempt(w, pl);
    return;
  }
  a.remaining -= dt;
  if (a.remaining > 1e-8) return;
  delete pl.carAttempt;
  const xp = pl.skills[skill] = Math.min(MAX_PRACTICE, (pl.skills[skill] ?? 0) + 1);
  const progress = xp === MAX_PRACTICE ? 'Max level' : `${xp % 3}/3 to next level`;
  w.notify('info', `${names[skill]} complete · Lv ${carLevel(xp)} · ${progress}`, pl);
  if (skill === 'lockpicking') {
    (w.registry.get(car) ?? car).lock = 'picked';
    const access = vehicleAccess(w, p, car);
    if (access.challenge) beginAttempt(w, pl, p, car, access.challenge);
    if (!access.ignition) return;
  }
  return car;
}
