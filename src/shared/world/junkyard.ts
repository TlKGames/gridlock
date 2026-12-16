// A junkyard (VERBS `junkyard`): grounds on a farm plot out in the country, like a ranch's (world/
// grounds.ts), against its road. A chain fence all around, open at the gate for the drive; the
// office shack just inside, its window onto the yard (its place); and behind it rows of wrecks, piled
// one and two high, lanes of packed dirt between. The shack and the piles are solid (obstacles of
// kind 'country'), drawn as boxes until their models are in. Arithmetic only: server and clients
// agree on it. The frame is the zoo's: u along the road, v in from it.
import { rectH, rectW } from '../math';
import type { ServiceSpec } from '../packs/types';
import { Dir, type Lot, type Obstacle } from './cityTypes';
import { frameOf, type Grounds, groundsFront, groundsRoomy } from './grounds';

/** The least room it needs (m, along the road and in from it), and the most it takes. */
const MIN_L = 70, MIN_D = 56, MAX_L = 120, MAX_D = 90;
/** The drive's middle (u) and the gate's width; the shack (u, v, size); a row of wrecks' depth (a
 *  car's length, nose to the lane) and the lane between rows. */
const DRIVE = 10, GATE = 8, SHACK = [17, 6, 9, 5], ROW = 4.8, LANE = 5.5;
/** A pile of wrecks along its row (m, the least and most) and the gap between piles. */
const PILE = [6, 12], PILE_GAP = 2;
/** Wrecks' colors: faded paint, primer and rust. */
const WRECKS = ['#7a4a3a', '#5a6670', '#8a7a5a', '#6a3a2a', '#4a5a4a', '#8a8a82', '#6a5a4a', '#3a4a5a', '#9a6a3a'];
const FENCE = { h: 2.4, t: 0.25, color: '#8f948f' };

/** A park lot or a farm plot big enough for a junkyard. */
export const junkyardFit = (lot: Lot): boolean => groundsRoomy(lot, MIN_L, MIN_D);

/** Lays a junkyard out against its lot's road: its fence, shack and piles go into `obstacles`.
 *  `door`: the shack's window; `pad`: the drive in the gate. */
export function layoutJunkyard(lot: Lot, spec: ServiceSpec, place: number, obstacles: Obstacle[]):
  { g: Grounds; door: { x: number; y: number }; pad: { x: number; y: number; angle: number } } {
  const R = lot.rect, front = groundsFront(lot), ns = front === Dir.N || front === Dir.S;
  const long = ns ? rectW(R) : rectH(R), short = ns ? rectH(R) : rectW(R);
  const L = Math.min(long - 8, MAX_L), D = Math.min(short - 4, MAX_D), f = frameOf(R, front, (long - L) / 2);
  const junk: NonNullable<Grounds['junk']> = [];
  let side = 0;
  const box = (u0: number, u1: number, v0: number, v1: number, h: number, color: string, kind: Obstacle['kind'], id?: string, gen?: string) => {
    const rect = f.at(u0, u1, v0, v1);
    obstacles.push({ rect, h, color, kind, ...(kind === 'fence' ? { fenceKey: `junk/${lot.id}/${side++}` } : {}) });
    // Its front toward the road (the shack) or the lane in front of it (a pile).
    if (id) junk.push({ id, rect, h, angle: f.ang(0, -1), ...(gen ? { gen } : {}) });
  };
  // The fence, open at the gate.
  const t = FENCE.t;
  box(0, DRIVE - GATE / 2, 0, t, FENCE.h, FENCE.color, 'fence');
  box(DRIVE + GATE / 2, L, 0, t, FENCE.h, FENCE.color, 'fence');
  box(0, L, D - t, D, FENCE.h, FENCE.color, 'fence');
  box(0, t, 0, D, FENCE.h, FENCE.color, 'fence');
  box(L - t, L, 0, D, FENCE.h, FENCE.color, 'fence');
  // The shack, its window onto the yard behind it.
  const [su, sv, sw, sd] = SHACK;
  // (Drawn by a generator, client render/rural/home.ts, over its box.)
  box(su, su + sw, sv, sv + sd, 3.2, '#8a8270', 'country', 'junk_shack', 'shack');
  // Rows of wrecks behind, the drive running on up the middle of them as the main lane.
  const paths = [f.at(DRIVE - 3, DRIVE + 3, 0, D - 2)];
  let k = place * 7;
  for (let v = sv + sd + LANE; v + ROW <= D - 3; v += ROW + LANE) {
    paths.push(f.at(2, L - 2, v - LANE + 0.5, v - 0.5));
    for (let u = DRIVE + 4; u < L - 3;) {
      const w = Math.min(PILE[0] + ((k * 5) % (PILE[1] - PILE[0] + 1)), L - 3 - u);
      if (w >= 4) box(u, u + w, v, v + ROW, k % 3 === 0 ? 2.8 : 1.4, WRECKS[k % WRECKS.length], 'country', k % 3 === 0 ? 'wreck_stack' : 'wreck_pile');
      u += w + PILE_GAP;
      k++;
    }
    // West of the drive too, past the shack's end.
    for (let u = 3; u + 4 <= DRIVE - 4; u += 6) box(u, Math.min(u + 4.5, DRIVE - 4), v, v + ROW, 1.4, WRECKS[k++ % WRECKS.length], 'country', 'wreck_pile');
  }
  const g: Grounds = { place, lot: lot.id, kind: 'junkyard', rect: f.at(0, L, 0, D), gate: f.pt(DRIVE, 1), pens: [], paths, barriers: [],
    props: [], signs: [], pieces: [], yard: f.at(0.3, L - 0.3, 0.3, D - 0.3), junk };
  const door = f.pt(su + sw / 2, sv + sd + 0.8);
  return { g, door, pad: { ...f.pt(DRIVE, sv + sd + 2), angle: f.ang(0, 1) } };
}
