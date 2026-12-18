import {footprint} from './modelFootprint';
// The inventory's geometry (docs/INVENTORY.md), shared so the server places things and the client
// previews a drop the same way: what space a thing takes, which equip slot takes which gun, and
// where a thing fits in a grid.
import { ITEMS, WEAPONS } from './packs';
import type { GunCarry } from './packs/types';

/** The equip slots, in the order the screen shows them. The first five hold guns: their order is
 *  the order of the usable weapons (after fists) and of the number keys 1-5. */
export const ROD_SLOTS=['rod1','rod2','rod3'] as const;
export const EQUIP_SLOTS = ['primary', 'secondary', 'holster', 'melee', 'throw', 'rig', 'backpack', 'hand', ...ROD_SLOTS] as const;
export type EquipSlot = (typeof EQUIP_SLOTS)[number];
export const GUN_SLOTS = ['primary', 'secondary', 'holster', 'melee', 'throw'] as const satisfies readonly EquipSlot[];

export const MAX_BAG_DEPTH = 3;
/** Where grids are: your pockets, the rig and backpack you wear, the stash you're at. */
export type BoxKind = `bag:${number}` | 'pockets' | 'rig' | 'backpack' | 'stash';

export type Cells = [number, number];

/** Which slot kind a gun goes in. */
export function gunCarry(wi: number): GunCarry {
  const s = WEAPONS[wi];
  return s.carry ?? (s.kind === 'melee' ? 'melee' : s.kind === 'thrown' ? 'throw' : 'long');
}

/** Whether equip slot `slot` takes this gun (`gun`: weapon index) or item (`item`: ITEMS index). */
export function slotTakes(slot: EquipSlot, t: { gun?: number; item?: number }): boolean {
  if (t.gun !== undefined) {
    const c = gunCarry(t.gun);
    return slot === 'primary' || slot === 'secondary' ? c === 'long' : c === slot;
  }
  if (slot === 'hand' || ROD_SLOTS.some(s=>s===slot)) return t.item !== undefined && !!ITEMS[t.item]?.id.startsWith('rod_');
  return t.item !== undefined && ITEMS[t.item]?.container?.wear === slot;
}

export const itemCells = (i: number): Cells => ITEMS[i]?footprint(ITEMS[i]):[1,1];
export const gunCells = (wi: number): Cells => WEAPONS[wi]?footprint(WEAPONS[wi],true):[2,1];
/** Cells as placed: turned on its side (`r`) it's as tall as it was wide. */
export const turned = (c: Cells, r: boolean): Cells => (r ? [c[1], c[0]] : c);

/** Something in a grid: its corner cell and placed size. */
export interface Rect { x: number; y: number; w: number; h: number }

/** Whether a w×h thing at (x, y) is inside a gw×gh grid and clear of `rects`. */
export function clear(gw: number, gh: number, rects: readonly Rect[], x: number, y: number, w: number, h: number): boolean {
  if (x < 0 || y < 0 || x + w > gw || y + h > gh || !Number.isInteger(x) || !Number.isInteger(y)) return false;
  return rects.every((o) => x + w <= o.x || o.x + o.w <= x || y + h <= o.y || o.y + o.h <= y);
}

/** The first place (top row first, left to right) a thing of `c` cells fits, upright before turned. */
export function spotFor(gw: number, gh: number, rects: readonly Rect[], c: Cells): { x: number; y: number; r: boolean } | null {
  for (const r of c[0] === c[1] ? [false] : [false, true]) {
    const [w, h] = turned(c, r);
    for (let y = 0; y + h <= gh; y++) for (let x = 0; x + w <= gw; x++) if (clear(gw, gh, rects, x, y, w, h)) return { x, y, r };
  }
  return null;
}

/** How many of one item stack in a cell. */
export const MAX_STACK = 99;
