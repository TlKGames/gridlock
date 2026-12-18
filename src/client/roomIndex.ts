import type { Interior } from '../shared/world/interiors';

// These distances are also used by the exact cutaway test in render/interiors.ts.
export const NEAR = 3.2, DOOR_EYE = 8, DOOR_EYE_PLAIN = 2.5, DOOR_TOP_PLAIN = 1.2;
const CELL = 32;
const cell = (v: number) => Math.floor(v / CELL);
const key = (cx: number, cy: number) => cy * 100000 + cx;
const empty: readonly number[] = [];
const indexes = new WeakMap<readonly Interior[], Map<number, number[]>>();

/** Cache candidates, not answers. A generated city's room bounds and entrances are fixed.
 *  Insert in city order so overlapping entrances still choose the first matching room. */
export function roomsNear(all: readonly Interior[], x: number, y: number): readonly number[] {
  let grid = indexes.get(all);
  if (!grid) {
    grid = new Map<number, number[]>();
    for (let k = 0; k < all.length; k++) {
      const { room: r, place: p, generic } = all[k];
      const pad = all[k].terminal ? 138 : 33; // Includes closed storefronts visible through windows.
      const reach = generic ? Math.max(DOOR_EYE_PLAIN, DOOR_TOP_PLAIN) : DOOR_EYE;
      // Include the doorway even if it lies outside the footprint.
      const x0 = cell(Math.min(r.x0 - pad, p.x - reach)), x1 = cell(Math.max(r.x1 + pad, p.x + reach));
      const y0 = cell(Math.min(r.y0 - pad, p.y - reach)), y1 = cell(Math.max(r.y1 + pad, p.y + reach));
      for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
        const id = key(cx, cy), list = grid.get(id);
        if (list) list.push(k); else grid.set(id, [k]);
      }
    }
    indexes.set(all, grid);
  }
  return grid.get(key(cell(x), cell(y))) ?? empty;
}
