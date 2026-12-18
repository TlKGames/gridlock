// Roof, trim and porch over the shared two-storey farmhouse shell.
import type { Rng } from '../../../shared/rng';
import { C, gableRoof, spread } from './parts';
import { Shapes } from './shapes';

const SIDING = ['#ebe7dc', '#ebe7dc', '#e6dcc0', '#e9dca0', '#b9c6cc', '#a9b49a', '#d6d3cc', '#c9b49a', '#8c3a2e'];
const ROOFS = ['#5e5853', '#5e5853', '#4a3c33', '#3f4a55', '#7d8285', '#6b2c25', '#355040'];
type Porch = 'full' | 'wrap' | 'half' | 'stoop';

const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng.next() * a.length)];

/** `front`: m of D in front of the walls (the porch's; the house is a city building only to its
 *  front wall, world/farms.ts). */
export function farmhouse(L: number, D: number, front: number, rng: Rng): Shapes {
  const s = new Shapes();
  const porch = pick<Porch>(rng, ['full', 'full', 'wrap', 'half', 'stoop']);
  const siding = pick(rng, SIDING), roof = pick(rng, ROOFS);
  const trim = siding === SIDING[0] && rng.chance(0.3) ? '#2f3a33' : C.trim;
  const floor = rng.chance(0.6) ? C.porch : C.wood;
  // The walls stand on the city building's edges (its walk-in walls are there too); a wraparound
  // porch reaches out past the footprint's end onto the lawn.
  const pd = Math.max(front, 1.2);
  const hy = L / 2;
  const X0 = -D / 2, X1 = D / 2 - pd, cx = (X0 + X1) / 2, half = (X1 - X0) / 2;
  const FOOT = .04, EAVE = 6.2, RIDGE = EAVE + half*.55;
  const doorU = 0;
  for (const x of [X0, X1]) for (const y of [-hy, hy]) s.box(x - 0.08, x + 0.08, y - 0.08, y + 0.08, FOOT, EAVE, trim);
  for (const x of [X0, X1]) {
    s.box(x - 0.04, x + 0.04, -hy, hy, 3.07, 3.18, trim);
    s.box(x - 0.04, x + 0.04, -hy, hy, EAVE - 0.28, EAVE, trim);
  }
  gableRoof(s, X0, X1, -hy, hy, EAVE, RIDGE, roof, siding);

  // Keep the chimney on the roof, clear of the side windows.
  {
    const y = hy * rng.range(-0.6, 0.6);
    s.box(cx - 0.4, cx + 0.4, y - 0.35, y + 0.35, EAVE, RIDGE + 0.6, C.brick);
    s.box(cx - 0.47, cx + 0.47, y - 0.42, y + 0.42, RIDGE + 0.6, RIDGE + 0.75, C.stone);
  }

  // The porch.
  if (porch === 'stoop') {
    s.box(X1, X1 + 0.9, doorU - 0.9, doorU + 0.9, 0, FOOT, floor);
    s.prism([[doorU - 1.0, 2.75], [doorU, 3.3], [doorU + 1.0, 2.75]], X1, X1 + 1.1, roof, 'roof', 'x');
    for (const d of [-0.85, 0.85]) s.box(X1 + 0.85, X1 + 1.0, doorU + d - 0.07, doorU + d + 0.07, FOOT, 2.75, trim);
  } else {
    const [p0, p1] = porch === 'half' ? [doorU - 2.8, doorU + 2.8] : [-hy, hy];
    porchRun(s, X1, X1 + pd - 0.1, p0, p1, FOOT, floor, trim, roof, doorU, '+x', EAVE);
    if (porch === 'wrap') porchRun(s, X0 + 1.2, X1 + pd - 0.1, hy, hy + pd - 0.1, FOOT, floor, trim, roof, NaN, '+y', EAVE);
  }
  return s;
}

/** A porch floor x0..x1 by y0..y1 against the wall on `side`'s far side, posts on its open edge,
 *  rails between them (a gap at `gapU` for the steps), a shed roof sloping away from the house. */
function porchRun(s: Shapes, x0: number, x1: number, y0: number, y1: number, foot: number, floor: string, trim: string, roof: string, gapU: number, side: '+x' | '+y', eave: number): void {
  s.box(x0, x1, y0, y1, 0, foot, floor);
  // Its roof meets the wall under the house's eave (a ranch's is low).
  const top = Math.min(3.35, eave - 0.15), low = top - 0.4;
  if (side === '+x') {
    const posts = [y0 + 0.15, ...spread(y0, y1, 2.6).slice(1, -1), y1 - 0.15].filter((u) => isNaN(gapU) || Math.abs(u - gapU) > 0.9);
    if (!isNaN(gapU)) posts.push(gapU - 0.9, gapU + 0.9);
    posts.sort((a, b) => a - b);
    for (const u of posts) s.box(x1 - 0.25, x1 - 0.05, u - 0.1, u + 0.1, foot, low, trim);
    for (let i = 0; i + 1 < posts.length; i++) {
      if (!isNaN(gapU) && posts[i] < gapU && posts[i + 1] > gapU) continue;
      for (const z of [foot + 0.12, foot + 0.9]) s.box(x1 - 0.2, x1 - 0.1, posts[i], posts[i + 1], z, z + 0.07, trim);
    }
    s.prism([[x0, top], [x1 + 0.3, low], [x1 + 0.3, low + 0.12], [x0, top + 0.12]], y0 - 0.25, y1 + 0.25, roof, 'roof');
    s.box(x1 - 0.3, x1 + 0.3, y0 - 0.25, y1 + 0.25, low - 0.2, low, trim, 'roof');
  } else {
    const posts = [x0 + 0.15, ...spread(x0, x1, 2.6).slice(1, -1), x1 - 0.15];
    for (const u of posts) s.box(u - 0.1, u + 0.1, y1 - 0.25, y1 - 0.05, foot, low, trim);
    for (let i = 0; i + 1 < posts.length; i++) for (const z of [foot + 0.12, foot + 0.9]) s.box(posts[i], posts[i + 1], y1 - 0.2, y1 - 0.1, z, z + 0.07, trim);
    s.prism([[y0, top], [y1 + 0.3, low], [y1 + 0.3, low + 0.12], [y0, top + 0.12]], x0 - 0.25, x1, roof, 'roof', 'x');
    s.box(x0 - 0.25, x1, y1 - 0.3, y1 + 0.3, low - 0.2, low, trim, 'roof');
  }
}
