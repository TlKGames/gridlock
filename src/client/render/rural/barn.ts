// The farmhouse barn's roof, corner boards, track and cupolas. DoorLeaves
// draws the sliding pair at the actual entry to the stall aisle.
import type { Rng } from '../../../shared/rng';
import { C, type Face, slab, gableRoof, gambrelRoof } from './parts';
import { Shapes } from './shapes';

const PAINT = ['#8a2f25', '#8a2f25', '#8a2f25', '#e6e2d8', '#7d7a72', '#5a4030'];
const ROOF = ['#5f6163', '#5f6163', '#a9adb0', '#355040', '#6b2c25'];
const pick = <T>(rng: Rng, a: readonly T[]): T => a[Math.floor(rng.next() * a.length)];

export function barn(L: number, D: number, rng: Rng, paint?: string): Shapes {
  const s = new Shapes();
  const wall = paint && rng.chance(0.55) ? paint : pick(rng, PAINT), roof = pick(rng, ROOF);
  const trim = wall === PAINT[3] ? '#8a2f25' : C.trim;
  const gambrel = rng.chance(.65);
  const hw = D / 2, FOOT = 0, EAVE = 4.6;
  const ya = -L / 2, yb = L / 2, ym = 0;
  const ridge = EAVE + hw * .66;
  s.box(hw,hw+.38,-3.85,3.85,3.74,3.86,'#383338');
  for (const x of [-hw, hw]) for (const y of [ya, yb]) s.box(x - 0.1, x + 0.1, y - 0.1, y + 0.1, FOOT, EAVE, trim);
  for (const x of [-hw, hw]) s.box(x - 0.05, x + 0.05, ya, yb, EAVE - 0.25, EAVE, trim);
  if (gambrel) gambrelRoof(s, [[hw, EAVE], [hw * 0.74, EAVE + hw * 0.4], [0, ridge]], ya, yb, roof, wall, trim);
  else gableRoof(s, -hw, hw, ya, yb, EAVE, ridge, roof, wall, 0.5, 0.4);

  // Cupolas on the ridge, a vane on the first.
  const n = rng.int(0, 2);
  for (let k = 0; k < n; k++) {
    const y = n === 1 ? ym : ym + (k ? 1 : -1) * (yb - ya) * 0.22;
    s.box(-0.7, 0.7, y - 0.7, y + 0.7, ridge - 0.3, ridge + 1.1, trim);
    for (const face of ['+x', '-x'] as Face[]) slab(s, face, face === '+x' ? 0.7 : -0.7, y - 0.45, y + 0.45, 0, 0.03, ridge + 0.2, ridge + 0.9, C.dark);
    s.prism([[-0.95, ridge + 1.1], [0, ridge + 1.75], [0.95, ridge + 1.1]], y - 0.95, y + 0.95, roof, 'roof');
    if (k === 0) { s.box(-0.03, 0.03, y - 0.03, y + 0.03, ridge + 1.75, ridge + 2.6, C.dark); s.box(-0.5, 0.5, y - 0.02, y + 0.02, ridge + 2.35, ridge + 2.45, C.dark); }
  }
  return s;
}
