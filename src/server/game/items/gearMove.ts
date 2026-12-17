// Moving things about an inventory (docs/INVENTORY.md): to a cell or a slot, onto a stack of the
// same thing, into its slot (double-click), across to the stash you're at and back (Ctrl-click), a
// stack split in two. Each returns what went wrong, or null.
import { EQUIP_SLOTS, type EquipSlot, MAX_STACK, turned, clear } from '../../../shared/gearGrid';
import type { GearDest } from '../../../shared/gearView';
import { carried, cellsOf, detach, find, fitsSlot, type Gear, type Grid, isGun, nameOf, newU, placeAt, placeIn, rectsOf, type Spot, stacks, type Thing } from './gear';

/** The grids of a box: the pockets, what you wear, the stash. */
export function gridsOf(gear: Gear, stash: Grid | null, box: string): Grid[] {
  if (typeof box !== 'string') return [];
  if (box.startsWith('bag:')) {
    const bag=find(gear,Number(box.slice(4)))?.t;
    return bag && !isGun(bag) ? bag.grids ?? [] : [];
  }
  if (box === 'stash') return stash ? [stash] : [];
  if (box === 'pockets') return gear.pockets;
  const t = box === 'rig' || box === 'backpack' ? gear.slots[box] : undefined;
  return t && !isGun(t) ? t.grids ?? [] : [];
}

function contains(t:Thing,g:Grid):boolean {
  return !isGun(t) && !!t.grids?.some(child=>child===g || child.at.some(p=>contains(p.t,g)));
}
// Three containers per path, including a worn pack. Count the whole subtree when moving a loaded bag.
function height(t:Thing):number {
  if(isGun(t)||!t.grids)return 0;
  let max=0;
  for(const grid of t.grids)for(const p of grid.at)max=Math.max(max,height(p.t));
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
function mayLieIn(gear: Gear, stash: Grid | null, t: Thing, g: Grid): string | null {
  if(isGun(t)||!t.grids||g===stash)return null;
  if (contains(t,g)) return "It won't go inside itself.";
  const pockets=depth(gear.pockets,g,0);
  const level=pockets>=0?pockets:depth(carried(gear),g,1);
  if(level+height(t)>3)return 'Up to three bags deep.';

  return null;
}

function store(gear:Gear,t:Thing){
  return placeIn(carried(gear).filter(g=>!mayLieIn(gear,null,t,g)),t);
}

export function moveThing(gear: Gear, stash: Grid | null, u: number, dest: GearDest): string | null {
  const f = find(gear, u, stash ?? undefined);
  if (!f) return null;
  const t = f.t;
  if ('onto' in dest) {
    const g = find(gear, dest.onto, stash ?? undefined);
    if (!g || g.t === t || isGun(t) || isGun(g.t) || !stacks(g.t, t.i, !!t.bought, t.vin)) return null;
    const add = Math.min(t.n, MAX_STACK - g.t.n);
    g.t.n += add; t.n -= add;
    if (t.n <= 0) detach(gear, f.at);
    return null;
  }
  if ('slot' in dest) {
    if (!fitsSlot(dest.slot, t)) return 'That doesn\'t go there.';
    const there = gear.slots[dest.slot];
    if (there === t) return null;
    if (there) return `Take the ${nameOf(there)} out first.`;
    detach(gear, f.at);
    gear.slots[dest.slot] = t;
    return null;
  }
  const g = gridsOf(gear, stash, dest.box)[dest.g];
  if (!g) return null;
  const why = mayLieIn(gear, stash, t, g);
  if (why) return why;
  const r = dest.r === 1, [w, h] = turned(cellsOf(t), r);
  if (!clear(g.w, g.h, rectsOf(g, t), dest.x, dest.y, w, h)) return null; // the client showed it red
  detach(gear, f.at);
  g.at.push({ x: dest.x, y: dest.y, r, t });
  return null;
}

/** Into its slot: an empty one that takes it, else swapped with what's in the first that does (that
 *  going where this was, or anywhere you've room). Out of a slot: into your grids. */
export function equip(gear: Gear, stash: Grid | null, u: number): string | null {
  const f = find(gear, u, stash ?? undefined);
  if (!f) return null;
  const t = f.t;
  if ('slot' in f.at) {

    detach(gear, f.at);
    if (store(gear,t)) return null;
    gear.slots[f.at.slot] = t;
    return 'No room for it.';
  }
  const fits = EQUIP_SLOTS.filter((s) => fitsSlot(s, t));
  if (!fits.length) return null;
  const empty = fits.includes('hand')?'hand':fits.find((s) => !gear.slots[s]);
  const slot: EquipSlot = empty ?? fits[0];
  const old = gear.slots[slot];

  const from = f.at as Extract<Spot, { grid: Grid }>, was = from.grid.at[from.k];
  detach(gear, f.at);
  gear.slots[slot] = t;
  if (!old || (!mayLieIn(gear,stash,old,from.grid) && (placeAt(from.grid, old, was.x, was.y, was.r) || placeAt(from.grid, old, was.x, was.y, !was.r))) || store(gear,old)) return null;
  gear.slots[slot] = old; // nowhere for the old one: as you were
  from.grid.at.splice(from.k, 0, was);
  return `No room for the ${nameOf(old)}.`;
}

/** Across: from the stash into your gear (a slot it fits, else your grids), or from you into the stash. */
export function quick(gear: Gear, stash: Grid | null, u: number): string | null {
  if (!stash) return null;
  const f = find(gear, u, stash);
  if (!f) return null;
  const t = f.t;
  if ('grid' in f.at && f.at.grid === stash) {
    const slot = EQUIP_SLOTS.find((s) => !gear.slots[s] && fitsSlot(s, t));
    detach(gear, f.at);
    if (slot) { gear.slots[slot] = t; return null; }
    if (store(gear,t)) return null;
    placeIn([stash], t);
    return 'No room on you.';
  }
  const back = 'grid' in f.at ? f.at.grid.at[f.at.k] : null;
  detach(gear, f.at);
  if (placeIn([stash], t)) return null;
  if ('slot' in f.at) gear.slots[f.at.slot] = t; else f.at.grid.at.splice(f.at.k, 0, back!);
  return 'The stash is full.';
}

/** `n` off a stack, into the first free space in the box it's in. */
export function split(gear: Gear, stash: Grid | null, u: number, n: number): string | null {
  const f = find(gear, u, stash ?? undefined);
  if (!f || isGun(f.t) || 'slot' in f.at || !Number.isInteger(n) || n < 1 || n >= f.t.n) return null;
  const into = f.at.grid === stash ? [stash] : carried(gear);
  const part: Thing = { u: newU(), i: f.t.i, n, ...(f.t.bought ? { bought: true } : {}) };
  if (!placeIn(into, part)) return 'No room to split it.';
  f.t.n -= n;
  return null;
}
