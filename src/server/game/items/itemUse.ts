// The items' verbs (packs ItemUse): eat or patch yourself up, fix a car. Picks and a crowbar get a
// parked car's trunk open (items/trunks.ts).
import { ITEMS } from '../../../shared/packs';
import { allFresh } from '../../../shared/sim/parts';
import type { Ped, Player, Vehicle } from '../entities';
import type { World } from '../world';
import { find, isGun, takeOff } from './gear';

/** Uses one of the item `u`: what happened (shown to the player). */
export function useItem(w: World, pl: Player, p: Ped, u: number): string {
  const f = find(pl.gear, u);
  const s = f && !isGun(f.t) ? f.t : null;
  const spec = s && ITEMS[s.i];
  const use = spec?.use;
  if (!s || !spec) return 'Nothing there.';
  if (spec.id === 'pickgun') return 'Carry it to pick car locks twice as fast. Use Enter vehicle beside a stopped car.';
  if (!use) return spec.key ? 'Walk up to its car: the key opens the trunk, and it\'s yours to drive.' : spec.container ? `${spec.name}: wear it to carry more.` : `${spec.name}: worth something to a fence.`;
  if ('heal' in use) {
    if (p.hp >= p.spec.hp) return "You're not hurt.";
    p.hp = Math.min(p.spec.hp, p.hp + use.heal);
    takeOff(pl.gear, u, 1);
    return `${spec.name}: +${use.heal} health`;
  }
  if ('repair' in use) {
    const v = repairable(w, p);
    if (!v) return 'Stand by a vehicle (or sit in it) to fix it.';
    if (!patchUp(v, use.repair, use.upTo)) return v.hp >= v.spec.hp && allFresh(v.parts) ? 'It doesn\'t need fixing.' : `That's as far as ${spec.name.toLowerCase()} goes: it needs a mechanic.`;
    takeOff(pl.gear, u, 1);
    return `Patched up the ${v.spec.name}.`;
  }
  return 'Use it on a parked car\'s trunk.';
}

/** The vehicle you're in, or the nearest you're standing by. */
function repairable(w: World, p: Ped): Vehicle | undefined {
  if (p.vehicle) return w.vehicles.get(p.vehicle);
  let best: Vehicle | undefined, bd = 3.5;
  w.vehiclesNear(p.body.x, p.body.y, bd, (v) => {
    const d = Math.hypot(v.body.x - p.body.x, v.body.y - p.body.y) - v.spec.width / 2;
    if (!v.wrecked && d < bd) { bd = d; best = v; }
  });
  return best;
}

/** Puts `share` back on the engine and each mechanical part still under `upTo` (none past it);
 *  whether there was anything it could do. */
function patchUp(v: Vehicle, share: number, upTo: number): boolean {
  const lift = (n: number) => (n < upTo ? Math.min(upTo, n + share) : n);
  const health = v.hp / v.spec.hp, p = v.parts;
  if (health >= upTo && p.radiator >= upTo && p.brakes >= upTo && p.steering >= upTo) return false;
  v.hp = lift(health) * v.spec.hp;
  p.radiator = lift(p.radiator); p.brakes = lift(p.brakes); p.steering = lift(p.steering);
  return true;
}

