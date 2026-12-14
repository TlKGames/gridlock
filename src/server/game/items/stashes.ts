// Stashes: what players keep at their properties (a business or home bought from the city, or a home
// off the housing market), a grid each (RULES.stashGrid), kept with the room's save. You get at yours
// standing at its door or inside it. Cars' trunks are kept here too (items/trunks.ts).
import { RULES, SERVICES, type SavedPlaced } from '../../../shared/packs';
import { roomAt } from '../ai/doors';
import type { Ped, Player } from '../entities';
import { flatPlace } from '../flats';
import type { HousingMarket } from '../housing';
import { homeDoor, homeInterior } from '../housing';
import type { World } from '../world';
import { type Grid, newGrid, placeIn, type Thing } from './gear';
import { loadGrid, saveGrid } from './gearSave';
import { trunkVin } from './trunks';

/** How close (m) to a property's door counts as being at it. */
const AT_DOOR = 6;

export interface StashSpot { id: string; key: string; name: string }

/** A safe deposit box (what a reset held for someone: server/reset.ts), opened at any bank:
 *  `<owner key>|deposit|<w>x<h>`. */
export const depositKey = (owner: string, g: Grid): string => `${owner}|deposit|${g.w}x${g.h}`;
export const isDepositOf = (key: string, owner: string): boolean => key.startsWith(`${owner}|deposit|`);

export class Stashes {
  private store = new Map<string, Grid>();
  housing?: HousingMarket;

  constructor(private w: World, saved: [string, SavedPlaced[]][] = []) {
    for (const [key, rows] of Array.isArray(saved) ? saved : []) {
      // A grid of another size (a car's trunk: items/trunks.ts) says so at the end of its key.
      const m = /\|(\d+)x(\d+)$/.exec(String(key));
      const grid = loadGrid(rows, m ? [Number(m[1]), Number(m[2])] : RULES.stashGrid);
      if (grid.at.length) this.store.set(String(key), grid);
    }
  }

  has(key: string): boolean { return this.store.has(key); }

  /** Forgets every grid whose key `keep` turns down. */
  prune(keep: (key: string) => boolean): void {
    for (const key of [...this.store.keys()]) if (!keep(key)) this.store.delete(key);
  }

  at(pl: Player, p: Ped): StashSpot | null {
    return this.spotsAt(pl, p)[0] ?? null;
  }

  /** Only expose short local IDs to the client. The save keys stay server-side. */
  spotsAt(pl: Player, p: Ped): StashSpot[] {
    const spots: StashSpot[] = [];
    if (p.vehicle || p.dead) return spots;
    const w = this.w, { x, y } = p.body;
    const room = roomAt(w, x, y), inside = room?.place.lot;
    for (const id of pl.owned) {
      const pr = w.city.properties[id];
      const door = pr.counter ?? pr;
      if (inside === pr.lot || Math.hypot(pr.x - x, pr.y - y) < AT_DOOR || Math.hypot(door.x - x, door.y - y) < AT_DOOR) {
        spots.push({ id: `p${id}`, key: `${pl.ownerKey}|p${id}`, name: pr.name });
      }
    }
    for (const h of this.housing?.homesOf(pl.ownerKey) ?? []) {
      const door = homeDoor(w, h);
      const home = homeInterior(w.city, h.lot);
      if (room && home && room !== home) continue;
      if (inside === h.lot || Math.hypot(door.x - x, door.y - y) < AT_DOOR) {
        const flat = flatPlace(w.city, h.lot, h.unit);
        spots.push({ id: `h${h.id}`, key: `${pl.ownerKey}|h${h.id}`,
          name: flat ? `${flat.building} · Apt ${flat.apt}` : `Home, unit ${h.unit}` });
      }
    }
    // What a reset held for them (server/reset.ts): their safe deposit box, in any bank.
    if (room && !room.property && SERVICES[room.place.spec]?.verb === 'bank') {
      const box = [...this.store.keys()].find((k) => isDepositOf(k, pl.ownerKey));
      if (box) spots.push({ id: 'deposit', key: box, name: 'Safe deposit box' });
    }
    return spots;
  }

  /** Empties a stash: what was in it. */
  takeAll(key: string): Thing[] {
    const g = this.store.get(key);
    this.store.delete(key);
    return g ? g.at.map((p) => p.t) : [];
  }

  /** Puts things in a player's safe deposit box (any bank), made as big as it needs to be. */
  deposit(owner: string, things: Thing[]): void {
    if (!things.length) return;
    const old = [...this.store.keys()].find((k) => isDepositOf(k, owner));
    const g = (old && this.store.get(old)) || newGrid(RULES.stashGrid);
    if (old) this.store.delete(old);
    // Another stash's height at a time, as server/reset.ts does.
    for (const t of things) {
      let placed = placeIn([g], t);
      for (let grow = 0; !placed && grow < 64; grow++) { g.h += RULES.stashGrid[1]; placed = placeIn([g], t); }
      // Wider than the box (a stash's width) or no room after all that: nothing should be, but say so.
      if (!placed) console.warn(`[stashes] ${owner}: a thing (${JSON.stringify('i' in t ? t.i : t.h.w)}) didn't fit their deposit box and was lost`);
    }
    this.store.set(depositKey(owner, g), g);
  }

  get(key: string, size: [number, number] = RULES.stashGrid): Grid {
    let g = this.store.get(key);
    if (!g) { g = newGrid(size); this.store.set(key, g); }
    return g;
  }

  /** What's kept: every stash with something in it, and the trunks of players' own cars. */
  save(): [string, SavedPlaced[]][] {
    const kept = (key: string) => { const vin = trunkVin(key); return !vin || !!this.w.registry.find(vin)?.owner.startsWith('player:'); };
    return [...this.store].filter(([key, g]) => g.at.length && kept(key)).map(([key, g]) => [key, saveGrid(g)]);
  }
}
