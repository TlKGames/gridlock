// A town square's green laid out (world/parkLayout.ts `parkPlan` hands its lots here), from the lot
// and its SquareSpec alone, so the server seats you on the bench the client draws and stops you at
// the monument it stands. A walk round the edge under the trees, walks across and corner to corner
// meeting in a round plaza with the monument at its heart; out on the diagonals, a round each for a
// fountain or a bandstand. Benches face the walks and the plazas, lamps light the walks and the
// edge, trash cans by the benches, a clock on its post at one street corner, and old trees in rows on the
// lawns between the walks.
import { SQUARES } from '../packs';
import type { Lot, Tree } from './cityTypes';
import type { ParkPiece, ParkPlan, Walk } from './parkLayout';
import { type Stall, STALL_D, STALL_LOOKS, STALL_W } from './stalls';

/** The walks' half widths (m): across, corner to corner, round the edge. */
const ACROSS = 2, DIAGONAL = 1.6, EDGE_HALF = 1.4;
/** The edge walk's middle, in from the curb (m). */
const EDGE = 3.4;
/** A bench's middle, out from its walk's edge (m). */
const SET_BACK = 0.95;
/** Benches along a walk: one every this far (m). */
const EVERY = 9;
/** Old trees: how far apart (m), and how far their trunks keep from the walks, plazas and benches (m). */
const SPACING = 8.5, TREE_CLEAR = 2.6;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const toward = (x: number, y: number, tx: number, ty: number) => Math.atan2(ty - y, tx - x);

/** Distance from a point to a walk's center line. */
function offWalk(w: Walk, x: number, y: number): number {
  const dx = w.x1 - w.x0, dy = w.y1 - w.y0, l2 = dx * dx + dy * dy || 1;
  const t = clamp(((x - w.x0) * dx + (y - w.y0) * dy) / l2, 0, 1);
  return Math.hypot(x - (w.x0 + dx * t), y - (w.y0 + dy * t));
}

export function squarePlan(lot: Lot): ParkPlan {
  const spec = SQUARES[lot.square!];
  const r = lot.rect, w = r.x1 - r.x0, h = r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, m = Math.min(w, h);
  const hx = w / 2 - EDGE, hy = h / 2 - EDGE;
  const pr = clamp(m * 0.13, 6.5, 12);
  const pieces: ParkPiece[] = [], solids: ParkPlan['solids'] = [], rounds = [{ x: cx, y: cy, r: pr }];
  const walks: Walk[] = [
    { x0: cx, y0: r.y0, x1: cx, y1: r.y1, half: ACROSS }, { x0: r.x0, y0: cy, x1: r.x1, y1: cy, half: ACROSS },
    { x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy - hy, half: EDGE_HALF }, { x0: cx - hx, y0: cy + hy, x1: cx + hx, y1: cy + hy, half: EDGE_HALF },
    { x0: cx - hx, y0: cy - hy, x1: cx - hx, y1: cy + hy, half: EDGE_HALF }, { x0: cx + hx, y0: cy - hy, x1: cx + hx, y1: cy + hy, half: EDGE_HALF },
  ];
  const corners = [[1, -1], [-1, 1], [-1, -1], [1, 1]] as const;
  for (const [sx, sy] of corners) walks.push({ x0: cx, y0: cy, x1: cx + sx * hx, y1: cy + sy * hy, half: DIAGONAL });

  // The monument at the heart, facing south down the walk.
  const mon = spec.monument === 'memorial' ? 1.85 : 1.55;
  pieces.push({ kind: spec.monument, x: cx, y: cy, angle: Math.PI / 2 });
  solids.push({ x: cx, y: cy, s: mon * 0.95, h: 3 });
  // Round it, between the eight walks: benches facing it, lamps and planters behind.
  for (let k = 0; k < 8; k++) {
    const preferred = Math.PI / 8 + (k * Math.PI) / 4;
    // A rectangular square's diagonals cut across the usual ring of decorations.
    // Rotate only obstructed pairs to the nearest clear spot in their sector.
    const distance = pr + (k % 2 === 0 ? 0.7 : 2.4);
    const clear = (a: number) => walks.every(w => offWalk(w, cx + Math.cos(a) * distance, cy + Math.sin(a) * distance) >= w.half);
    let a = preferred;
    for (let step = 1; !clear(a) && step <= 22; step++) {
      const shift = step * Math.PI / 180;
      a = clear(preferred + shift) ? preferred + shift : preferred - shift;
    }
    const ca = Math.cos(a), sa = Math.sin(a);
    const bx = cx + ca * (pr - 1.1), by = cy + sa * (pr - 1.1);
    pieces.push({ kind: 'bench', x: bx, y: by, angle: toward(bx, by, cx, cy) });
    if (!clear(a)) continue;
    if (k % 2 === 0) pieces.push({ kind: 'lamp', x: cx + ca * (pr + 0.7), y: cy + sa * (pr + 0.7), angle: a + Math.PI });
    else pieces.push({ kind: 'planter', x: cx + ca * (pr + 2.4), y: cy + sa * (pr + 2.4), angle: a, r: 1.1 });
  }

  // The features, out on the diagonals: a round each, as far out as it fits clear of the other walks.
  spec.features.forEach((kind, n) => {
    const [sx, sy] = corners[n % 4];
    const fr = clamp(m * 0.085, 5, 7.5);
    for (const f of [0.56, 0.52, 0.6, 0.48]) {
      const fx = cx + sx * hx * f, fy = cy + sy * hy * f;
      const clear = Math.abs(fx - cx) - fr > ACROSS + 1.5 && Math.abs(fy - cy) - fr > ACROSS + 1.5
        && Math.hypot(fx - cx, fy - cy) > pr + fr + 2 && hx * (1 - f) - fr > EDGE_HALF + 1 && hy * (1 - f) - fr > EDGE_HALF + 1;
      if (!clear) continue;
      rounds.push({ x: fx, y: fy, r: fr });
      const d = toward(cx, cy, fx, fy);
      if (kind === 'fountain') {
        const br = fr - 2.6;
        pieces.push({ kind: 'fountain', x: fx, y: fy, angle: 0, r: br });
        solids.push({ x: fx, y: fy, s: br * 0.82, h: 0.6 });
      } else {
        // Its steps face back toward the heart of the square.
        const br = fr - 2.4;
        pieces.push({ kind: 'bandstand', x: fx, y: fy, angle: d + Math.PI, r: br });
        solids.push({ x: fx, y: fy, s: br * 0.9, h: 3.5 });
      }
      const seat = fr - (kind === 'fountain' ? 1.0 : 0.8);
      for (const s of [-1, 1]) {
        const a = d + (s * Math.PI) / 2, bx = fx + Math.cos(a) * seat, by = fy + Math.sin(a) * seat;
        pieces.push({ kind: 'bench', x: bx, y: by, angle: toward(bx, by, fx, fy) });
        const b = a + s * 0.38;
        pieces.push({ kind: 'bin', x: fx + Math.cos(b) * (fr + 0.6), y: fy + Math.sin(b) * (fr + 0.6), angle: 0 });
        for (const q of [Math.PI / 4, (3 * Math.PI) / 4]) {
          const l = d + s * q;
          pieces.push({ kind: 'lamp', x: fx + Math.cos(l) * (fr + 0.7), y: fy + Math.sin(l) * (fr + 0.7), angle: l + Math.PI });
        }
      }
      return;
    }
  });

  // Something already here (a piece, a plaza, another walk than `own`, a market stall's pitch) within `gap` m.
  const stalls: Stall[] = [];
  const pitched = (s: Stall, x: number, y: number, gap: number) => {
    const along = Math.abs(Math.cos(s.angle)) < 0.5, hw = (along ? STALL_W : STALL_D) / 2 + gap, hh = (along ? STALL_D : STALL_W) / 2 + gap;
    return Math.abs(x - s.x) < hw && Math.abs(y - s.y) < hh;
  };
  // Most pieces lie outside a lawn sample's clearance square.
  const near = (dx: number, dy: number, radius: number) =>
    Math.abs(dx) < radius && Math.abs(dy) < radius && Math.hypot(dx, dy) < radius;
  const busy = (x: number, y: number, gap: number, own?: Walk) =>
    pieces.some((p) => near(p.x - x, p.y - y, (p.r ?? 0) + gap)) || rounds.some((q) => near(q.x - x, q.y - y, q.r + gap)) ||
    walks.some((wk) => wk !== own && offWalk(wk, x, y) < wk.half + gap) || stalls.some((s) => pitched(s, x, y, gap));

  // Market days (SquareSpec.market): stalls either side of the walks across, east and south of the
  // plaza, their fronts to the walk; their pitches kept clear of benches and trees all week.
  if (spec.market) {
    const out = ACROSS + 0.3 + STALL_D / 2, pitch = STALL_W + 0.6;
    const arms: [Walk, number, number, boolean][] = [[walks[1], cx + pr + 2, cx + hx - EDGE_HALF - 1, true], [walks[0], cy + pr + 2, cy + hy - EDGE_HALF - 1, false]];
    for (const [wk, from, to, horizontal] of arms) for (const side of [1, -1]) {
      for (let t = from + STALL_W / 2; t + STALL_W / 2 <= to; t += pitch) {
        const s: Stall = horizontal ? { x: t, y: cy + side * out, angle: side > 0 ? -Math.PI / 2 : Math.PI / 2, v: stalls.length % STALL_LOOKS }
          : { x: cx + side * out, y: t, angle: side > 0 ? Math.PI : 0, v: stalls.length % STALL_LOOKS };
        const ax = horizontal ? STALL_W / 2 : STALL_D / 2, ay = horizontal ? STALL_D / 2 : STALL_W / 2;
        const corners = [[s.x, s.y], [s.x - ax, s.y - ay], [s.x + ax, s.y - ay], [s.x - ax, s.y + ay], [s.x + ax, s.y + ay]];
        if (corners.some(([x, y]) => busy(x, y, 0.3, wk))) continue;
        stalls.push(s);
      }
    }
  }

  // Down the walks across, and round the edge: benches every EVERY m (sides alternating on the walks
  // across; on the lawn side round the edge), their backs to the grass, a lamp or a trash can by each.
  const along = (wk: Walk, sides: number[], from: number) => {
    const dx = wk.x1 - wk.x0, dy = wk.y1 - wk.y0, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, px = -uy, py = ux;
    for (let t = from, k = 0; t <= len - from; t += EVERY, k++) {
      const side = sides[k % sides.length], out = wk.half + SET_BACK;
      const x = wk.x0 + ux * t + px * out * side, y = wk.y0 + uy * t + py * out * side;
      if (busy(x, y, 1.6, wk)) continue;
      pieces.push({ kind: 'bench', x, y, angle: Math.atan2(-py * side, -px * side) });
      const lx = wk.x0 + ux * (t + 1.6) + px * (wk.half + 0.55) * side, ly = wk.y0 + uy * (t + 1.6) + py * (wk.half + 0.55) * side;
      if (!busy(lx, ly, 0.8, wk)) pieces.push(k % 2 ? { kind: 'lamp', x: lx, y: ly, angle: Math.atan2(-py * side, -px * side) } : { kind: 'bin', x: lx, y: ly, angle: 0 });
    }
  };
  along(walks[0], [1, -1], 4);
  along(walks[1], [1, -1], 4);
  // Round the edge: the inward side (toward the middle).
  for (const wk of walks.slice(2, 6)) {
    const mx = (wk.x0 + wk.x1) / 2, my = (wk.y0 + wk.y1) / 2, dx = wk.x1 - wk.x0, dy = wk.y1 - wk.y0;
    const inward = Math.sign(-dy * (cx - mx) + dx * (cy - my)) || 1;
    along(wk, [inward], EVERY / 2 + 2);
  }

  // The clock on its post at the south-east street corner, its faces toward the middle.
  if (spec.clock) {
    const x = r.x1 - 1.1, y = r.y1 - 1.1;
    pieces.push({ kind: 'clock', x, y, angle: toward(x, y, cx, cy) });
    solids.push({ x, y, s: 0.3, h: 3 });
  }

  // Old trees on the lawns, their trunks clear of the walks (their crowns over them), SPACING apart.
  const trees: Tree[] = [];
  for (let y = cy - hy + 1; y <= cy + hy - 1; y += 1) for (let x = cx - hx + 1; x <= cx + hx - 1; x += 1) {
    if (busy(x, y, TREE_CLEAR) || trees.some((t) => near(t.x - x, t.y - y, SPACING))) continue;
    trees.push({ x, y, r: 3 + ((Math.round(x) * 7 + Math.round(y) * 13) % 5) * 0.15 });
  }
  return { pieces, walks, rounds, solids, trees, ...(stalls.length ? { stalls } : {}) };
}
