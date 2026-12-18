// A player's gear (docs/INVENTORY.md): equip slots, and grids (pockets, a worn rig's and backpack's,
// a stash's) where things lie, each taking its cells. Items stack in a cell; a gun is one thing with
// its ammo in it. What was paid for is `bought` (a gun's on its HeldWeapon): it stays with you when you
// die. The guns' side, and the weapons a ped can use, are gearGuns.ts.
import { type Cells, clear, EQUIP_SLOTS, type EquipSlot, gunCells, itemCells, MAX_BAG_DEPTH, MAX_STACK, type Rect, slotTakes, spotFor, turned } from '../../../shared/gearGrid';
import { ITEMS, RULES, WEAPONS } from '../../../shared/packs';
import type { HeldWeapon } from '../entities';

export interface ItemThing { catchId?: string; catchLb?: number; u: number; i: number; n: number; vin?: string; bought?: true; grids?: Grid[] }
export interface GunThing { u: number; h: HeldWeapon }
export type Thing = ItemThing | GunThing;
export interface Placed { legacy?:Cells; x: number; y: number; r: boolean; t: Thing }
export interface Grid { w: number; h: number; at: Placed[] }
export interface Gear { slots: Partial<Record<EquipSlot, Thing>>; pockets: Grid[] }

/** Where a thing is: an equip slot, or a grid's entry. */
export type Spot = { slot: EquipSlot } | { grid: Grid; k: number };

/** Guns have no weight of their own in the packs: roughly this a cell of the space they take. */
const GUN_KG_A_CELL = 0.7;

let nextU = 1;
export const newU = (): number => nextU++;

export const isGun = (t: Thing): t is GunThing => 'h' in t;
export const isBought = (t: Thing): boolean => (isGun(t) ? !!t.h.bought : !!t.bought);
export const cellsOf = (t: Thing): Cells => (isGun(t) ? gunCells(t.h.w) : itemCells(t.i));
export const nameOf = (t: Thing): string => (isGun(t) ? WEAPONS[t.h.w].name : ITEMS[t.i].name);
/** A worn-able container's grids, made empty to its pack's sizes. */
export const emptyGrids = (i: number): Grid[] | undefined => ITEMS[i].container?.grids.map(([w, h]) => ({ w, h, at: [] }));
export const holdsAnything = (t: Thing): boolean => !isGun(t) && !!t.grids?.some((g) => g.at.length);

export function newGear(): Gear {
  return { slots: {}, pockets: RULES.pockets.map(([w, h]) => ({ w, h, at: [] })) };
}
export const newGrid = ([w, h]: Cells): Grid => ({ w, h, at: [] });

/** A grid's things as rects, leaving one out (one being moved within it). */
export const rectsOf = (g: Grid, skip?: Thing): Rect[] =>
  g.at.filter((p) => p.t !== skip).map((p) => { const [w, h] = turned(p.legacy??cellsOf(p.t), p.r); return { x: p.x, y: p.y, w, h }; });

/** The grids you carry, in the order things are put away: pockets, rig, backpack. */
export function carried(gear: Gear): Grid[] {
  const worn = (s: EquipSlot) => { const t = gear.slots[s]; return t && !isGun(t) ? t.grids ?? [] : []; };
  return [...gear.pockets, ...worn('rig'), ...worn('backpack')];
}

/** Every thing on you (in slots, and in every grid you carry), with where it is. */
export function* everything(gear: Gear): Generator<{ t: Thing; at: Spot }> {
  for (const slot of EQUIP_SLOTS) { const t = gear.slots[slot]; if (t) yield { t, at: { slot } }; }
  for (const grid of carried(gear)) for (let k = 0; k < grid.at.length; k++) yield { t: grid.at[k].t, at: { grid, k } };
}

// Keep bulk transfers at the root. Individual actions can address packed items.
export function* contents(grids: Grid[]): Generator<{ t: Thing; at: {grid: Grid; k:number} }> {
  for (const grid of grids) for (const [k,{t}] of grid.at.entries()) {
    yield { t, at:{grid,k} };
    if (!isGun(t) && t.grids) yield* contents(t.grids);
  }
}
export function* accessible(gear:Gear): Generator<{t:Thing;at:Spot}> {
  for (const slot of EQUIP_SLOTS) {const t=gear.slots[slot]; if (t) yield {t,at:{slot}};}
  yield* contents(carried(gear));
}
export function find(gear: Gear, u: number, extra?: Grid): { t: Thing; at: Spot } | null {
  for (const e of accessible(gear)) if (e.t.u === u) return e;
  if (extra) { const k = extra.at.findIndex((p) => p.t.u === u); if (k >= 0) return { t: extra.at[k].t, at: { grid: extra, k } }; }
  return null;
}

/** Takes a thing out of where it is. */
export function detach(gear: Gear, at: Spot): void {
  if ('slot' in at) delete gear.slots[at.slot];
  else at.grid.at.splice(at.k, 1);
}

function contains(t:Thing,g:Grid):boolean {
  return !isGun(t) && !!t.grids?.some(child=>child===g || child.at.some(p=>contains(p.t,g)));
}
// Three containers per path, including a worn pack. Count the whole subtree when moving a loaded bag.
export function bagHeight(t:Thing):number {
  if(isGun(t)||!t.grids)return 0;
  let max=0;
  for(const grid of t.grids)for(const p of grid.at)max=Math.max(max,bagHeight(p.t));
  return max+1;
}
function depth(grids:Grid[],target:Grid,n:number):number {
  for(const g of grids){
    if(g===target)return n;
    for(const {t} of g.at)if(!isGun(t)&&t.grids){
      const d=depth(t.grids,target,n+1);
      if(d>=0)return d;
    }
  }
  return -1;
}
export function mayLieIn(gear: Gear, stash: Grid | null, t: Thing, g: Grid): string | null {
  if(isGun(t)||!t.grids)return null;
  if (contains(t,g)) return "It won't go inside itself.";
  const pockets=depth(gear.pockets,g,0);
  const level=g===stash ? 0 : pockets>=0?pockets:depth(carried(gear),g,1);
  if(level<0 || level+bagHeight(t)>MAX_BAG_DEPTH)return 'Up to three bags deep.';

  return null;
}

/** Do not silently merge or strip guns from a packed bag during a handoff. */
export function duplicateWeapon(gear: Gear, incoming: Thing): boolean {
  if (!isGun(incoming) && !incoming.grids) return false;
  const owned = new Set<number>();
  for (const {t} of accessible(gear)) if (isGun(t)) owned.add(t.h.w);
  if (isGun(incoming)) return owned.has(incoming.h.w);
  if (incoming.grids) for (const {t} of contents(incoming.grids)) if (isGun(t)) {
    if (owned.has(t.h.w)) return true;
    owned.add(t.h.w);
  }
  return false;
}

/** Puts a thing in the first space it fits among `grids`. */
export function placeIn(grids: readonly Grid[], t: Thing): boolean {
  for (const g of grids) {
    const s = spotFor(g.w, g.h, rectsOf(g), cellsOf(t));
    if (s) { g.at.push({ ...s, t }); return true; }
  }
  return false;
}

/** Puts a thing at (x, y) in a grid if it's clear there (of all but itself). */
export function placeAt(g: Grid, t: Thing, x: number, y: number, r: boolean): boolean {
  const [w, h] = turned(cellsOf(t), r);
  if (!clear(g.w, g.h, rectsOf(g, t), x, y, w, h)) return false;
  g.at.push({ x, y, r, t });
  return true;
}

/** Whether two items stack together. */
export const stacks = (a: ItemThing, i: number, bought: boolean, vin?: string): boolean =>
  a.i === i && !ITEMS[i].id.startsWith('rod_') && !a.catchId && !a.vin && !vin && !ITEMS[i].key && !a.grids && !!a.bought === bought && a.n < MAX_STACK;

/** Puts up to `n` of item `i` among `grids` (on stacks of it first, then new cells); how many went
 *  in. A rig or backpack is worn if `gear`'s slot for it is free. */
export function stowItem(grids: readonly Grid[], i: number, n: number, opts: { catchId?: string; catchLb?: number; vin?: string; bought?: boolean; gear?: Gear; inside?: Grid[] } = {}): number {
  const bought = !!opts.bought, spec = ITEMS[i];
  if (!spec || n < 1) return 0;
  const paid = bought ? { bought: true as const } : {};
  if (spec.container) {
    const t: ItemThing = { u: newU(), i, n: 1, grids: opts.inside ?? emptyGrids(i), ...paid };
    if (bagHeight(t) > MAX_BAG_DEPTH || (opts.gear && opts.inside && duplicateWeapon(opts.gear, t))) return 0;
    const wear = spec.container.wear;
    if (opts.gear && !opts.gear.slots[wear]) { opts.gear.slots[wear] = t; return 1; }
    const gear = opts.gear;
    const targets = gear && opts.inside ? grids.filter(g => !mayLieIn(gear, null, t, g)) : grids;
    return placeIn(targets, t) ? 1 : 0;
  }
  let left = n;
  if (!opts.catchId && !opts.vin && !spec.key) {
    for (const g of grids) for (const p of g.at) {
      if (!left || isGun(p.t) || !stacks(p.t, i, bought)) continue;
      const add = Math.min(left, MAX_STACK - p.t.n);
      p.t.n += add; left -= add;
    }
  }
  while (left > 0) {
    const k = opts.catchId || opts.vin || spec.key || spec.id.startsWith('rod_') ? 1 : Math.min(left, MAX_STACK);
    if (!placeIn(grids, { u: newU(), i, n: k, ...(opts.catchId ? {catchId:opts.catchId,catchLb:opts.catchLb} : {}), ...(opts.vin ? { vin: opts.vin } : {}), ...paid })) break;
    left -= k;
  }
  return n - left;
}

/** Takes `n` (at most what's there) off the thing with id `u`: what came off (the whole thing if
 *  it's all of it), or null. */
export function takeOff(gear: Gear, u: number, n = Infinity, extra?: Grid): Thing | null {
  const f = find(gear, u, extra);
  if (!f) return null;
  if (!isGun(f.t) && n < f.t.n) {
    const k = Math.max(1, Math.floor(n));
    f.t.n -= k;
    return { u: newU(), i: f.t.i, n: k, ...(f.t.bought ? { bought: true } : {}) };
  }
  detach(gear, f.at);
  return f.t;
}

/** Takes out every thing on you that passes `test`: the grids' first (a worn rig's and backpack's
 *  too), then the slots'. */
export function removeWhere(gear: Gear, test: (t: Thing) => boolean): Thing[] {
  const out: Thing[] = [];
  function visit(g: Grid) {
    g.at = g.at.filter(({t})=>{
      if (!isGun(t)) t.grids?.forEach(visit);
      if (!test(t)) return true;
      out.push(t);
      return false;
    });
  }
  carried(gear).forEach(visit);
  for (const s of EQUIP_SLOTS) { const t = gear.slots[s]; if (t && test(t)) { out.push(t); delete gear.slots[s]; } }
  return out;
}

/** Items of yours matching `test` (in every grid you carry). */
export const itemsWhere = (gear: Gear, test: (t: ItemThing) => boolean): ItemThing[] =>
  [...accessible(gear)].flatMap(({ t }) => (!isGun(t) && test(t) ? [t] : []));

export const holdsKey = (gear: Gear, vin: string): boolean => itemsWhere(gear, (t) => t.vin === vin && !!ITEMS[t.i].key).length > 0;

export function weightOf(things: Iterable<Thing>): number {
  let kg = 0;
  for (const t of things) {
    if (isGun(t)) { const [w, h] = gunCells(t.h.w); kg += w * h * GUN_KG_A_CELL; continue; }
    kg += t.catchLb ? t.catchLb * 0.45359237 : ITEMS[t.i].weight * t.n;
    for (const g of t.grids ?? []) kg += weightOf(g.at.map((p) => p.t));
  }
  return kg;
}
export const gearWeight = (gear: Gear): number =>
  weightOf([...EQUIP_SLOTS.flatMap((s) => (gear.slots[s] ? [gear.slots[s]!] : [])), ...gear.pockets.flatMap((g) => g.at.map((p) => p.t))]);

/** Whether a thing may go in a slot. */
export const fitsSlot = (slot: EquipSlot, t: Thing): boolean => slotTakes(slot, isGun(t) ? { gun: t.h.w } : { item: t.i });
