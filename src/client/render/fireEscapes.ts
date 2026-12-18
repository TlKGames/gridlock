import { RUNG as RUNG_GAP } from '../../shared/sim/parkour';
import {reliefOf} from '../../shared/world/districtRelief';
// The fire escapes' ladders (world/fireEscapes.ts), drawn where the server has them: two iron
// stiles bolted off the wall from the sidewalk to above the parapet, rungs between, and the stiles
// bent over the parapet at the top as handholds to climb off by.
import type { City } from '../../shared/world/cityTypes';
import { fireEscapes } from '../../shared/world/fireEscapes';
import type { Batch } from './instancing';

/** Iron; the stiles' spacing, size and stand-off from the wall; the rungs' spacing and size; how far
 *  the stiles stand above the roof (m). */
const IRON = '#2e3134', HALF = 0.24, STILE = 0.06, OFF = 0.16, RUNG = 0.035, ABOVE = 1.05;

/** Adds every fire escape's ladder to the batch, each belonging to its building (the cutaway). */
export function addFireEscapes(city: City, box: Batch): void {
  for (const l of fireEscapes(city)) {
    box.elevation=reliefOf(city)?.height(l.at.x,l.at.y)??0;
    box.owner = l.bi; box.lot = city.buildings[l.bi].lot;
    const along = { x: -l.out.y, y: l.out.x };
    const sx = (a: number, o: number) => Math.abs(l.out.x) > 0.5 ? o : a; // along/out sizes onto x
    const sz = (a: number, o: number) => Math.abs(l.out.x) > 0.5 ? a : o; // and onto z (the map's y)
    const cx = l.at.x + l.out.x * OFF, cy = l.at.y + l.out.y * OFF;
    for (const s of [-1, 1]) {
      const x = cx + along.x * HALF * s, y = cy + along.y * HALF * s;
      box.add(x, 0, y, STILE, l.h + ABOVE, STILE, IRON);
      // Over the parapet and down onto the roof: the handhold.
      box.add(x - l.out.x * (OFF + 0.3) / 2, l.h + ABOVE - STILE, y - l.out.y * (OFF + 0.3) / 2, sx(STILE, OFF + 0.3), STILE, sz(STILE, OFF + 0.3), IRON);
      box.add(x - l.out.x * (OFF + 0.3), l.h, y - l.out.y * (OFF + 0.3), STILE, ABOVE, STILE, IRON);
    }
    for (let z = RUNG_GAP; z < l.h; z += RUNG_GAP) box.add(cx, z, cy, sx(HALF * 2, RUNG), RUNG, sz(HALF * 2, RUNG), IRON);
    // Brackets holding it off the wall, every few meters.
    for (let z = 1.5; z < l.h; z += 4) {
      for (const s of [-1, 1]) {
        const x = cx + along.x * HALF * s - l.out.x * OFF / 2, y = cy + along.y * HALF * s - l.out.y * OFF / 2;
        box.add(x, z, y, sx(0.04, OFF), 0.05, sz(0.04, OFF), IRON);
      }
    }
  }
  box.elevation=0;
  box.owner = -1; box.lot = undefined;
}
