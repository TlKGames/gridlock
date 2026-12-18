// Sand beaches off the island's quay: a strip of sand out into the sea, in the gaps between the
// coast's moorings, off land whose zone allows one (ZoneSpec.beach), clear of the river's mouths and
// the railway. The quay's rail opens onto each; the sand is dry land (CityMap.isWater) running out
// to the waterline. How many and what color: WorldSpec.beaches. Worked out from the city alone,
// so the server and every client agree.
import type { Rect } from '../math';
import { ZONES } from '../packs';
import { Rng } from '../rng';
import { type City, LAND0, LAND_X1, LAND_Y1, type Obstacle, SIDEWALK_W } from './cityTypes';
import { COAST_FIRST, COAST_STEP } from './moorings';
import { WORLD } from './worldSpec';

/** Which shore a beach is on: the sea lies that way (n: toward y = 0, w: toward x = 0). */
export type Shore = 'n' | 's' | 'w' | 'e';
export interface Beach { rect: Rect; shore: Shore; curvature?:number }

/** Sand keeps this far from a mooring's landing, a river bank and the railway (m). */
const CLEAR = 30;
/** How far out into the sea the sand runs (m), and how much of a gap it fills. */
const DEPTH: [number, number] = [26, 38];
const FILL: [number, number] = [0.6, 0.95];
/** How far inland the zone is read (m): past the coast road, on the blocks. */
const INLAND = 60;

export function placeBeaches(city: City, zoneAt: (x: number, y: number) => number): Beach[] {
  const want = city.geography?.beaches ?? WORLD.beaches?.count ?? 0;
  if (!want || city.edge !== 'sea' || city.authored) return [];
  const rng = new Rng(city.seed ^ 0xbeac);
  // The sea past the quay: west and north at `lo`; east at `hiX`, south at `hiY`.
  const lo = LAND0 - SIDEWALK_W, hiX = LAND_X1 + SIDEWALK_W, hiY = LAND_Y1 + SIDEWALK_W;
  const r = city.riverRow >= 0 ? { y0: city.ys[city.riverRow].pos, y1: city.ys[city.riverRow + 1].pos } : null;
  const railX = city.xs.filter((l) => l.rail).map((l) => l.pos), railY = city.ys.filter((l) => l.rail).map((l) => l.pos);
  // The gaps between moorings along a shore (the same stations as world/moorings.ts), as far as
  // that shore runs (the north and south ones are the map's width, the west and east its height).
  const stations: number[] = [];
  for (let t = LAND0 + COAST_FIRST; t < Math.max(LAND_X1, LAND_Y1) - COAST_FIRST; t += COAST_STEP) stations.push(t);
  const spots: { shore: Shore; a: number; b: number }[] = [];
  for (let k = 0; k + 1 < stations.length; k++) {
    const a = stations[k] + CLEAR, b = stations[k + 1] - CLEAR;
    for (const shore of ['n', 's', 'w', 'e'] as const) {
      const across = shore === 'n' || shore === 's';
      if (stations[k + 1] >= (across ? LAND_X1 : LAND_Y1) - COAST_FIRST) continue;
      if ((across ? railX : railY).some((p) => p > a - CLEAR && p < b + CLEAR)) continue;
      if (!across && r && b > r.y0 - CLEAR && a < r.y1 + CLEAR) continue;
      // Not across a harbor's front (world/harbour.ts).
      if ((city.harbours ?? []).some((h) => h.shore === shore && h.a < b + CLEAR && h.b > a - CLEAR)) continue;
      // Most of the land behind it must be beach country.
      let ok = 0;
      for (let i = 0; i < 5; i++) {
        const t = a + ((b - a) * (i + 0.5)) / 5;
        const inl = shore === 'n' || shore === 'w' ? LAND0 + INLAND : (shore === 's' ? LAND_Y1 : LAND_X1) - INLAND;
        const z = across ? zoneAt(t, inl) : zoneAt(inl, t);
        if (ZONES[z]?.beach) ok++;
      }
      if (ok >= 3) spots.push({ shore, a, b });
    }
  }
  const out: Beach[] = [];
  for (const s of rng.shuffle(spots).slice(0, want)) {
    const len = (s.b - s.a) * rng.range(FILL[0], FILL[1]);
    const a = s.a + rng.range(0, s.b - s.a - len), b = a + len;
    const d = rng.range(DEPTH[0], DEPTH[1]);
    const rect = s.shore === 'n' ? { x0: a, x1: b, y0: lo - d, y1: lo }
      : s.shore === 's' ? { x0: a, x1: b, y0: hiY, y1: hiY + d }
      : s.shore === 'w' ? { x0: lo - d, x1: lo, y0: a, y1: b }
      : { x0: hiX, x1: hiX + d, y0: a, y1: b };
    out.push({ rect, shore: s.shore });
  }
  return out;
}

const ROCK = ['#7d7b76', '#8c8982', '#6e6c68', '#97938a'];

/** A groyne at each end of a beach: a line of rocks from the quay out past the waterline, solid
 *  (City.obstacles), so the sand ends as a real beach does rather than in a straight cut. */
export function groynes(city: City): Obstacle[] {
  const out: Obstacle[] = [];
  const rng = new Rng(city.seed ^ 0x9e0e);
  for (const { rect: r, shore } of city.beaches ?? []) {
    const across = shore === 'n' || shore === 's';
    const depth = across ? r.y1 - r.y0 : r.x1 - r.x0;
    const sea = shore === 'n' || shore === 'w' ? -1 : 1;
    const quay = shore === 'n' ? r.y1 : shore === 's' ? r.y0 : shore === 'w' ? r.x1 : r.x0;
    for (const end of across ? [r.x0 + 1, r.x1 - 1] : [r.y0 + 1, r.y1 - 1]) {
      for (let v = 1; v < depth + 7; v += rng.range(1.6, 2.3)) {
        const a = end + rng.range(-0.5, 0.5), b = quay + sea * v;
        const cx = across ? a : b, cy = across ? b : a;
        const hl = rng.range(0.8, 1.4), hw = rng.range(0.7, 1.2), t = rng.range(0, Math.PI);
        const ux = Math.cos(t), uy = Math.sin(t);
        const ex = Math.abs(ux) * hl + Math.abs(uy) * hw, ey = Math.abs(uy) * hl + Math.abs(ux) * hw;
        // Lower going out to sea, as the rock line runs down into the water.
        const h = rng.range(0.7, 1.2) * (1 - 0.35 * Math.min(1, v / (depth + 7)));
        out.push({ rect: { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey }, h, color: rng.pick(ROCK), kind: 'rock', obb: { cx, cy, ux, uy, hl, hw } });
      }
    }
  }
  return out;
}

/** Whether (x, y) is on the sand of one of the city's beaches. */
export function onBeach(city: City, x: number, y: number): boolean {
  for (const { rect: r } of city.beaches ?? []) if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return true;
  return false;
}
