// Gear saved and loaded (a character's, a stash's), and the view the client is sent. A save from a
// browser is made safe: known things only, sane counts, keys with real VINs, each thing where it
// fits (else put wherever it fits, else gone).
import { clear,turned,type Cells,EQUIP_SLOTS, type EquipSlot, MAX_BAG_DEPTH, MAX_STACK } from '../../../shared/gearGrid';
import type { GearGrid, GearItem } from '../../../shared/gearView';
import { ITEMS, itemIndex, type SavedGear, type SavedPlaced, type SavedThing, VEHICLES, WEAPONS, weaponIndex } from '../../../shared/packs';
import { gunStats, slotFor, withPart } from '../../../shared/weaponParts';
import { carried, mayLieIn, cellsOf,rectsOf,emptyGrids, fitsSlot, type Gear, type Grid, isGun, newGear, newGrid, newU, placeAt, placeIn, type Thing } from './gear';

const VIN = /^[a-f0-9-]{36}$/;
// A full three-tier carry grid can exceed the former 300-item budget.
export const MAX_THINGS = 900;

export function saveThing(t: Thing): SavedThing {
  if (isGun(t)) {
    return { g: WEAPONS[t.h.w].id, ammo: t.h.ammo, clip: t.h.clip, ...(t.h.bought ? { b: 1 as const } : {}), ...(t.h.parts?.length ? { p: t.h.parts.map((i) => ITEMS[i].id) } : {}) };
  }
  return {
    ...(t.catchId ? {catchId:t.catchId,catchLb:t.catchLb} : {}), i: ITEMS[t.i].id, ...(t.n !== 1 ? { n: t.n } : {}), ...(t.vin ? { vin: t.vin } : {}), ...(t.bought ? { b: 1 as const } : {}),
    ...(t.grids ? { in: t.grids.map(saveGrid) } : {}),
  };
}
export const saveGrid = (g: Grid): SavedPlaced[] => g.at.map((p) => [p.x, p.y, p.r ? 1 : 0, saveThing(p.t)]);

export function saveGear(gear: Gear): SavedGear {
  const slots: Record<string, SavedThing> = {};
  for (const s of EQUIP_SLOTS) if (gear.slots[s]) slots[s] = saveThing(gear.slots[s]!);
  return { slots, pockets: gear.pockets.map(saveGrid) };
}

/** A saved thing made safe, or null. `budget` counts things loaded (a save can't be endless). */
export function loadThing(raw: unknown, budget: { left: number }, depth=0): Thing | null {
  if (!raw || typeof raw !== 'object' || budget.left-- <= 0) return null;
  const s = raw as Record<string, unknown>;
  const bought = s.b === 1 ? { bought: true as const } : {};
  if (typeof s.g === 'string') {
    const w = weaponIndex(s.g), spec = WEAPONS[w];
    if (w < 0 || !spec || spec.vehicleOnly) return null;
    const num = (v: unknown, most: number) => Math.max(0, Math.min(most, Math.floor(Number(v)) || 0));
    // Parts that still fit it, one a slot.
    let parts: number[] = [];
    for (const id of Array.isArray(s.p) ? s.p.slice(0, 12) : []) {
      const i = itemIndex(String(id));
      if (i >= 0 && slotFor(w, i)) parts = withPart(parts, i).parts;
    }
    const clip = num(s.clip, gunStats(w, parts).clip);
    return { u: newU(), h: { w, ammo: num(s.ammo, 99_999), clip, ...bought, ...(parts.length ? { parts } : {}) } };
  }
  const i = itemIndex(String(s.i ?? '')), spec = ITEMS[i];
  if (i < 0 || !spec) return null;
  const vin = typeof s.vin === 'string' && VIN.test(s.vin) ? s.vin : undefined;
  if (spec.key && !vin) return null;
  const fish = spec.id.startsWith('catch_');
  const catchId = fish && typeof s.catchId === 'string' && VIN.test(s.catchId) ? s.catchId : undefined;
  if (fish && !catchId) return null;
  const catchLb = typeof s.catchLb==='number' && s.catchLb>0 && s.catchLb<=220 ? s.catchLb : undefined;
  const n = fish || spec.key || spec.container ? 1 : Math.max(1, Math.min(MAX_STACK, Math.floor(Number(s.n ?? 1)) || 1));
  const t: Thing = { u: newU(), i, n, ...(catchId ? {catchId,catchLb} : {}), ...(spec.key && vin ? { vin } : {}), ...bought };
  if (spec.container) {
    // Old automatic transfers could add an extra bag with each handoff.
    // Read those contents before repairing the layout, with bounded recursion.
    if (depth >= 8) return null;
    t.grids = emptyGrids(i);
    const saved = Array.isArray(s.in) ? s.in : [];
    t.grids?.forEach((g, k) => loadInto(g, saved[k], budget,[],depth+1));
  }
  return t;
}

/** Saved things into a grid, each where it was if that's clear, else wherever it fits. */
export function loadInto(g: Grid, raw: unknown, budget: { left: number }, spill: Grid[] = [], depth=0): void {
  // Validate a second layout at the saved coordinates. If model sizing makes
  // a previously full grid impossible to repack, retain the original footprint
  // for those placements only. Moving a thing always uses its full model.
  const saved:Grid={...g,at:[...g.at]};
  const start=g.at.length;
  let valid=true,overflow=false;
  for (const row of Array.isArray(raw) ? raw : []) {
    if (!Array.isArray(row)) continue;
    const t = loadThing(row[3], budget,depth);
    if(!t)continue;
    const x=Number(row[0]),y=Number(row[1]),r=row[2]===1;
    if(valid){
      const before:Cells=isGun(t)?WEAPONS[t.h.w].cells??[2,1]:ITEMS[t.i].cells??[1,1];
      const now=cellsOf(t);
      const fits=(c:Cells)=>clear(saved.w,saved.h,rectsOf(saved),x,y,...turned(c,r));
      const old=turned(before,r),full=turned(now,r);
      const smaller=old[0]<=full[0]&&old[1]<=full[1]&&(old[0]<full[0]||old[1]<full[1]);
      if(smaller&&fits(before))saved.at.push({x,y,r,t,legacy:before});
      else if(fits(now))saved.at.push({x,y,r,t});
      else if(fits(before))saved.at.push({x,y,r,t,legacy:before});
      else valid=false;
    }
    if(!placeAt(g,t,x,y,r)&&!placeIn([g,...spill],t))overflow=true;
  }
  if(overflow&&valid&&spill.every(other=>other===g))g.at.splice(start,g.at.length-start,...saved.at.slice(start));
}

export function loadGear(raw: unknown): Gear {
  const gear = newGear(), budget = { left: MAX_THINGS };
  const s = (raw && typeof raw === 'object' ? raw : {}) as { slots?: Record<string, unknown>; pockets?: unknown[] };
  for (const slot of EQUIP_SLOTS) {
    const t = loadThing(s.slots?.[slot], budget);
    if (t && fitsSlot(slot, t)) gear.slots[slot] = t;
  }
  // Legacy saves have four independent 1×1 pockets at (0,0).
  if (Array.isArray(s.pockets)) for (const [k,rows] of s.pockets.entries()) {
    const grid=gear.pockets[k] ?? gear.pockets[0];
    if (grid) loadInto(grid,rows,budget,gear.pockets);
  }
  // Rehome overflow only after all original cells have been claimed. When
  // every legal destination is full, leave it accessible in its old cell so
  // the player can unpack it. No new placement may deepen that path.
  const roots = carried(gear);
  function recover(g: Grid, level: number) {
    for (const p of [...g.at]) {
      const t = p.t;
      if (isGun(t) || !t.grids) continue;
      for (const child of t.grids) recover(child, level + 1);
      if (level >= MAX_BAG_DEPTH && placeIn(roots.filter(dest => !mayLieIn(gear, null, t, dest)), t)) {
        g.at.splice(g.at.indexOf(p), 1);
      }
    }
  }
  for (const g of roots) recover(g, gear.pockets.includes(g) ? 0 : 1);
  return gear;
}

export function loadGrid(raw: unknown, size: [number, number]): Grid {
  const g = newGrid(size);
  // This grid comes from the server's room file. A growing deposit box (including the
  // contents of bags inside it) can legitimately outgrow the browser character limit.
  loadInto(g, raw, { left: Infinity });
  return g;
}

/** What the client is shown of a thing (`carOf`: a key's car's model, by VIN). */
export function viewThing(t: Thing, carOf: (vin: string) => number | undefined, packed=true): GearItem {
  if (isGun(t)) {
    return { u: t.u, id: WEAPONS[t.h.w].id, gun: true, n: 1, ammo: t.h.ammo + t.h.clip, ...(t.h.bought ? { bought: true } : {}),
      ...(t.h.parts?.length ? { parts: t.h.parts.map((i) => ITEMS[i].id) } : {}) };
  }
  const type = t.vin ? carOf(t.vin) : undefined;
  return {
    u: t.u, id: ITEMS[t.i].id, n: t.n, ...(type !== undefined ? { car: VEHICLES[type].name } : {}), ...(t.bought ? { bought: true } : {}),
    ...(packed && t.grids ? {inside:t.grids.map(g=>viewGrid(g,carOf))}:{}),
    ...(t.grids?.some((g) => g.at.length) ? { full: true } : {}),
  };
}
export const viewGrid = (g: Grid, carOf: (vin: string) => number | undefined): GearGrid =>
  ({ w: g.w, h: g.h, at: g.at.map((p) => [p.x, p.y, p.r ? 1 : 0, p.legacy?{...viewThing(p.t,carOf),legacy:p.legacy}:viewThing(p.t, carOf)]) });

export function viewSlots(gear: Gear, carOf: (vin: string) => number | undefined): Partial<Record<EquipSlot, GearItem>> {
  const out: Partial<Record<EquipSlot, GearItem>> = {};
  for (const s of EQUIP_SLOTS) if (gear.slots[s]) out[s] = viewThing(gear.slots[s]!, carOf,false);
  return out;
}
