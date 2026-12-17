// Where a held thing would go (by the mouse or the pad's cursor): a slot, cells in a grid, or onto a
// stack of the same thing; and the move made at once on the view the screen shows (the server's next
// view puts it right if it disagrees).
import { clear, type EquipSlot, slotTakes, turned } from '../../../shared/gearGrid';
import type { GearDest, GearItem, GearView } from '../../../shared/gearView';
import { itemIndex, weaponIndex } from '../../../shared/packs';
import { findIn, gridsOf, rectsIn, specOf, stacksOnto } from './view';

/** The thing picked up: its id, what it is, turned on its side or not. */
export interface Held { u: number; t: GearItem; r: boolean }
/** Under the pointer: a slot, or a grid with the cell the thing's corner would be in and the cell
 *  the pointer itself is over. */
export type Target = { slot: EquipSlot } | { box: string; g: number; x: number; y: number; px: number; py: number };

export interface Spot { dest: GearDest | null; ok: boolean; rect?: { x: number; y: number; w: number; h: number } }

export function takes(slot: EquipSlot, t: GearItem): boolean {
  return slotTakes(slot, t.gun ? { gun: weaponIndex(t.id) } : { item: itemIndex(t.id) });
}

export function spotFor(v: GearView, held: Held, at: Target): Spot {
  if ('slot' in at) {
    const there = v.slots[at.slot];
    return { dest: { slot: at.slot }, ok: takes(at.slot, held.t) && (!there || there.u === held.u) };
  }
  const g = gridsOf(v, at.box)[at.g];
  if (!g) return { dest: null, ok: false };
  const rects = rectsIn(g);
  const under = rects.find((q) => at.px >= q.x && at.px < q.x + q.w && at.py >= q.y && at.py < q.y + q.h);
  const onto = under && g.at.find((p) => p[3].u === under.u)?.[3];
  if (onto && stacksOnto(held.t, onto)) return { dest: { onto: onto.u }, ok: true, rect: under };
  const [w, h] = turned(specOf(held.t).cells, held.r);
  const rect = { x: at.x, y: at.y, w, h };
  const from = findIn(v, held.u);
  const own = from && 'slot' in from && from.slot === at.box; // a worn rig or backpack into itself
  const contains=(grids:typeof v.pockets):boolean=>grids.some(child=>child===g || child.at.some(([,,,item])=>item.inside && contains(item.inside)));
  const children=from && 'slot' in from ? gridsOf(v,from.slot) : held.t.inside;
  const ok = !own && !(children && contains(children)) && clear(g.w, g.h, rectsIn(g, held.u), at.x, at.y, w, h);
  return { dest: { box: at.box as 'pockets', g: at.g, x: at.x, y: at.y, r: held.r ? 1 : 0 }, ok, rect };
}

/** The move, made on the view at once. */
export function applyMove(v: GearView, u: number, dest: GearDest): void {
  const from = findIn(v, u);
  if (!from || 'onto' in dest) return;
  if (from.t.inside || from.t.full || (!from.t.gun && ('slot' in from || 'slot' in dest))) return;
  delete from.t.legacy;
  if ('slot' in from) delete v.slots[from.slot]; else gridsOf(v, from.box)[from.g].at.splice(from.k, 1);
  if ('slot' in dest) v.slots[dest.slot] = from.t;
  else gridsOf(v, dest.box)[dest.g]?.at.push([dest.x, dest.y, dest.r, from.t]);
}
