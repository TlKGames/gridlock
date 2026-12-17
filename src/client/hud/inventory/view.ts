// Reading the inventory view the server sends (shared/gearView.ts): every thing in it, and what a
// thing is in pack terms (an item or a gun: its name, space, picture).
import { type Cells, EQUIP_SLOTS, type EquipSlot, GUN_SLOTS, gunCells, itemCells, MAX_STACK } from '../../../shared/gearGrid';
import type { GearGrid, GearItem, GearView } from '../../../shared/gearView';
import { ITEMS, itemIndex, UNARMED, WEAPONS, type WeaponPart, weaponIndex } from '../../../shared/packs';

/** Everything you carry: what's in the slots, then every grid you carry. */
export function packed(grids:GearGrid[]):GearItem[] {
  return grids.flatMap(g=>g.at.flatMap(([,,,t])=>[t,...(t.inside?packed(t.inside):[])]));
}
export function gearItems(v: GearView | null): GearItem[] {
  if (!v) return [];
  const grids: GearGrid[] = [...v.pockets, ...v.rig, ...v.backpack];
  return [...EQUIP_SLOTS.flatMap((s) => (v.slots[s] ? [v.slots[s]!] : [])), ...packed(grids)];
}

/** What a thing is: its pack index (ITEMS or WEAPONS), name, cells and model. */
export function specOf(t: Pick<GearItem, 'id' | 'gun'>): { i: number; name: string; cells: Cells; model: WeaponPart[] | undefined } {
  if (t.gun) { const w = weaponIndex(t.id); return { i: w, name: WEAPONS[w]?.name ?? t.id, cells: gunCells(w), model: WEAPONS[w]?.model }; }
  const i = itemIndex(t.id);
  return { i, name: ITEMS[i]?.name ?? t.id, cells: itemCells(i), model: ITEMS[i]?.model };
}

/** Number key `d` (1-5: Primary, Secondary, Holster, Melee, Throwable) as a place in your weapons
 *  (`held`: YouState.w, fists first); 4 with no blade on: fists. -1: nothing to change to. */
export function digitWeapon(v: GearView | null, held: readonly (readonly number[])[], d: number): number {
  const slot = GUN_SLOTS[d - 1];
  if (!slot || !v) return -1;
  const t = v.slots[slot];
  const k = t?.gun ? held.findIndex((h) => h[0] === weaponIndex(t.id)) : -1;
  return k >= 0 ? k : slot === 'melee' ? Math.max(0, held.findIndex((h) => h[0] === UNARMED)) : -1;
}

/** A box's grids in the view. */
export function gridsOf(v: GearView, box: string): GearGrid[] {
  if (box.startsWith('bag:')) return gearItems(v).find(t=>t.u===Number(box.slice(4)))?.inside ?? [];
  return box === 'pockets' ? v.pockets : box === 'rig' ? v.rig : box === 'backpack' ? v.backpack : box === 'stash' && v.stash ? [v.stash.grid] : [];
}

/** A grid's things as rects (one left out: the one being moved). */
export const rectsIn = (g: GearGrid, skip?: number) => g.at.filter((p) => p[3].u !== skip).map(([x, y, r, t]) => {
  const c = t.legacy??specOf(t).cells, [w, h] = r ? [c[1], c[0]] : c;
  return { x, y, w, h, u: t.u };
});

/** Whether `a` would go onto the stack `b` (the server checks again). */
export function stacksOnto(a: GearItem, b: GearItem): boolean {
  if (a.u === b.u || a.gun || b.gun || a.id !== b.id || a.car || b.car || !!a.bought !== !!b.bought || b.n >= MAX_STACK) return false;
  const it = ITEMS[itemIndex(a.id)];
  return !!it && !a.id.startsWith('rod_') && !a.id.startsWith('catch_') && !it.key && !it.container;
}

/** Finds a thing by its id `u` in the view: the thing and where it lies. */
export function findIn(v: GearView, u: number): { t: GearItem; box: string; g: number; k: number } | { t: GearItem; slot: EquipSlot } | null {
  for (const s of EQUIP_SLOTS) if (v.slots[s]?.u === u) return { t: v.slots[s]!, slot: s };
  for (const box of ['pockets', 'rig', 'backpack', 'stash',...gearItems(v).filter(t=>t.inside).map(t=>'bag:'+t.u)]) {
    const grids = gridsOf(v, box);
    for (let g = 0; g < grids.length; g++) {
      const k = grids[g].at.findIndex((p) => p[3].u === u);
      if (k >= 0) return { t: grids[g].at[k][3], box, g, k };
    }
  }
  return null;
}
