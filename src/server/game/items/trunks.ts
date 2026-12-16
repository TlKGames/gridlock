// Trunks: a parked car's is a grid of its own, sized to the car, kept in the stashes store under its
// VIN (and its size, `trunk|VIN|WxH`). Standing at the back of a car you see into its trunk on the
// inventory screen and move things in and out, as at a stash. Your own car's opens as you walk up to
// it, and what's in it is kept with the room's save. Anyone else's takes its key, or picks or a
// crowbar (forcing it is a crime if anyone sees); it's then open to you till you walk off. A
// stranger's car has whatever its owner left in it: rolled the first time anyone looks inside, and
// forgotten once the car's gone.
import { ownsCar } from '../vehicleAccess';
import { ITEMS, type VehicleSpec } from '../../../shared/packs';
import { hasTrunk } from '../../../shared/sim/kinds';
import type { Ped, Player, Vehicle } from '../entities';
import { crime } from '../systems/wanted';
import type { World } from '../world';
import { type Grid, holdsKey, itemsWhere, stowItem, takeOff } from './gear';
import { roll } from './loot';
import type { Stashes } from './stashes';

/** How far (m) from the middle of a car's back you can reach into its trunk. */
const REACH = 1.4;
const clampI = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(v)));

/** A trunk's grid for a car of this size: about four cells to the meter across, one along. */
export function trunkCells(spec: VehicleSpec): [number, number] {
  return [clampI(spec.width * 4, 5, 10), clampI(spec.length * 1.1, 4, 12)];
}

const KEY = 'trunk|';
export const trunkKey = (vin: string, [cw, ch]: [number, number]): string => `${KEY}${vin}|${cw}x${ch}`;
/** The VIN a trunk's stash key is for (null: not a trunk's). */
export const trunkVin = (key: string): string | null => (key.startsWith(KEY) ? key.slice(KEY.length).split('|')[0] : null);

/** Whether `pl` owns `v` (bought, or theirs for now). */
export { ownsCar } from '../vehicleAccess';

/** Your trunk tools, picks first. */
function openers(pl: Player) {
  const tools = itemsWhere(pl.gear, (t) => { const u = ITEMS[t.i].use; return !!u && 'open' in u; });
  return tools.sort((a, b) => Number((ITEMS[a.i].use as { open: string }).open !== 'pick') - Number((ITEMS[b.i].use as { open: string }).open !== 'pick'));
}

export class Trunks {
  /** Who each trunk (by VIN) has been got open for: open to them while they're at it. */
  private openTo = new Map<string, Set<number>>();

  constructor(private w: World, private stashes: Stashes) {}

  /** The parked car whose trunk `p` is standing at, if they could get into it (it's open to them, or
   *  they've the means), and whether it's open. */
  at(pl: Player, p: Ped): { v: Vehicle; open: boolean } | null {
    if (p.vehicle || p.dead) return null;
    let found: Vehicle | null = null;
    this.w.vehiclesNear(p.body.x, p.body.y, 8, (v) => {
      if (found || v.wrecked || v.publicService || v.stationLot !== undefined || !hasTrunk(v.spec) || v.seats.some(Boolean)) return;
      const c = Math.cos(v.body.angle), s = Math.sin(v.body.angle), back = v.spec.length / 2 + 0.5;
      if (Math.hypot(v.body.x - c * back - p.body.x, v.body.y - s * back - p.body.y) <= REACH) found = v;
    });
    const v = found as Vehicle | null;
    if (!v) return null;
    const open = ownsCar(this.w, pl, v) || holdsKey(pl.gear, v.vin) || !!this.openTo.get(v.vin)?.has(pl.id);
    return open || openers(pl).length ? { v, open } : null;
  }

  /** The trunk's grid (a stranger's car's filled the first time it's looked in). */
  grid(v: Vehicle): Grid {
    const key = trunkKey(v.vin, trunkCells(v.spec));
    if (this.stashes.has(key)) return this.stashes.get(key);
    const g = this.stashes.get(key, trunkCells(v.spec));
    if (!this.w.registry.get(v)?.owner.startsWith('player:')) for (const f of roll(this.w.rng, 'trunk')) stowItem([g], f.i, f.n);
    return g;
  }

  /** Gets `vid`'s trunk open with picks or a crowbar: what happened, or null when it opened quietly. */
  force(pl: Player, p: Ped, vid: number): string | null {
    const at = this.at(pl, p);
    if (!at || at.v.id !== vid) return 'Not at its trunk.';
    const v = at.v;
    if (!at.open) {
      const t = openers(pl)[0];
      if (!t) return 'You need its key, picks or a crowbar.';
      const tool = ITEMS[t.i], use = tool.use as { open: 'pick' | 'force'; breaks?: number };
      let how = use.open === 'pick' ? 'Picked the lock' : 'Forced it';
      if (use.breaks && this.w.rng.next() < use.breaks) { takeOff(pl.gear, t.u, 1); how += ` (used up the ${tool.name.toLowerCase()})`; }
      if (use.open === 'force') crime(this.w, p, 'vehicleTheft', v.body.x, v.body.y);
      let who = this.openTo.get(v.vin);
      if (!who) this.openTo.set(v.vin, (who = new Set()));
      who.add(pl.id);
      return `${how}.`;
    }
    return null;
  }

  /** Trunks shut behind those who've walked off; strangers' cars gone from town take theirs with them. */
  update(): void {
    const w = this.w;
    for (const [vin, who] of this.openTo) {
      for (const id of who) {
        const pl = w.players.get(id), p = pl && w.peds.get(pl.pid);
        if (!pl || !p || this.at(pl, p)?.v.vin !== vin) who.delete(id);
      }
      if (!who.size) this.openTo.delete(vin);
    }
    const here = new Set<string>();
    for (const v of w.vehicles.values()) here.add(v.vin);
    this.stashes.prune((key) => { const vin = trunkVin(key); return !vin || here.has(vin) || !!w.registry.find(vin)?.owner.startsWith('player:'); });
  }
}
