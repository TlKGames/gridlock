import { stairDivider } from '../../shared/world/stairs';
// What a walk-in room's walls are finished with low down, where you see them at eye level: a skirting
// board on every wall, and by venue a lower finish to a rail: a bar's wood panelling, a diner's red
// band under a chrome rail, the hospital's bumper rail, a precinct's painted dado, a bank's stone, a
// casino's velvet under brass. An older era panels every room in boards. Boxes a hair proud of each
// wall face, for the room's batch (render/interiors.ts).
import type { Rect } from '../../shared/math';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { shaded } from './furniture';

interface Finish {
  /** The skirting board's color (else the wall's, darkened). */
  skirt?: string;
  /** A lower finish up to `h`, and the rail along its top. */
  dado?: { h: number; color: string; rail: string };
  /** A rail on its own (a hospital's bumper rail): from `y`, `h` deep. */
  rail?: { y: number; h: number; color: string };
}

const FINISH: Partial<Record<Interior['layout'], Finish>> = {
  diner: { skirt: '#5c6066', dado: { h: 1.0, color: '#a8322e', rail: '#c8ccd2' } },
  barroom: { skirt: '#1e130c', dado: { h: 1.15, color: '#3b2417', rail: '#24160e' } },
  saloon: { skirt: '#22160c', dado: { h: 1.0, color: '#4a301c', rail: '#2a1a0e' } },
  casino: { skirt: '#2a0c10', dado: { h: 1.0, color: '#5a1a24', rail: '#b8954a' } },
  bank: { skirt: '#6a5e48', dado: { h: 1.0, color: '#b6a98e', rail: '#8a7a5a' } },
  precinct: { skirt: '#3e4448', dado: { h: 1.2, color: '#8d979c', rail: '#5d6468' } },
  tower: { skirt: '#6e6a62', dado: { h: 1.1, color: '#c9c2b4', rail: '#8f887a' } },
  hospital: { skirt: '#6f8f8a', rail: { y: 0.85, h: 0.14, color: '#7fa9a2' } },
  warehouse: { skirt: '#3e3f41', dado: { h: 1.2, color: '#8d8a84', rail: '#c9a227' } },
  workshop: { skirt: '#3e3f41', dado: { h: 1.2, color: '#8d8a84', rail: '#c9a227' } },
  shop: { skirt: '#4a4a48' }, kiosk: { skirt: '#4a4a48' }, office: { skirt: '#4e5257' }, showroom: { skirt: '#9aa0a6' },
  club: { skirt: '#0c0b0e' }, home: { skirt: '#f3efe6' }, flats: { skirt: '#f0ebe0' }, apartments: { skirt: '#f0ebe0' },
};

const proud = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });

type Add = (r: Rect, y: number, h: number, color: string) => void;

/** Puts the finish on every wall of the room: `add(rect, y, h, color)` as for the walls; the lower
 *  finish itself through `lower` (its surface, render/wallSurface.ts). */
export function wallFinish(i: Interior, wall: string, add: Add, lower: Add = add): void {
  const f: Finish = WORLD.modern ? FINISH[i.layout] ?? {} : { dado: { h: 1.0, color: shaded(wall, 0.62), rail: shaded(wall, 0.4) } };
  const skirt = f.skirt ?? shaded(wall, 0.5);
  for (const w of i.walls) {
    if(stairDivider(w))continue;
    if (f.dado) {
      lower(proud(w.rect, 0.012), 0, f.dado.h, f.dado.color);
      add(proud(w.rect, 0.03), f.dado.h - 0.02, 0.05, f.dado.rail);
    }
    if (f.rail) add(proud(w.rect, 0.03), f.rail.y, f.rail.h, f.rail.color);
    add(proud(w.rect, 0.02), 0, 0.12, skirt);
  }
}
