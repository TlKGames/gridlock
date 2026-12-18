// Back alleys (asked 2026-12-04): a narrow paved lane through the middle of a deep block, the lots on
// both sides facing it, so the block holds four rows of buildings instead of two (world/frontage.ts
// lays two rows back to back along each half). An alley is a line of the grid like a street, put
// down the middle of a row (or column) of cells once the blocks are clustered: a block of a zone that
// wants one (ZoneSpec.alleys) and is deep enough is cut in two at it, along its long sides; the
// other blocks the line passes span it, so it has no road there. It's a real road (roadgen.ts
// genGraph): it meets the streets at its ends.
import { ZONES } from '../packs';
import { ALLEY_W, type Block, type City, Dir, type RoadLine, SIDEWALK_W } from './cityTypes';
import type { Cluster, RoadLayout } from './roadgen';

const sidesOf = new WeakMap<Block, Set<Dir>>();

/** The sides of a block along a back alley (no sidewalk there). */
export function alleySides(city: City, b: Block): Set<Dir> {
  let out = sidesOf.get(b);
  if (out) return out;
  out = new Set();
  const r = b.rect, h = ALLEY_W / 2, near = (p: number, q: number) => Math.abs(p - q) < 0.05;
  for (const s of city.segs) {
    if (!s.alley) continue;
    if (s.axis === 'h' && Math.min(s.x0, s.x1) < r.x1 && Math.max(s.x0, s.x1) > r.x0) {
      if (near(s.y0 + h, r.y0)) out.add(Dir.N);
      if (near(s.y0 - h, r.y1)) out.add(Dir.S);
    } else if (s.axis === 'v' && Math.min(s.y0, s.y1) < r.y1 && Math.max(s.y0, s.y1) > r.y0) {
      if (near(s.x0 + h, r.x0)) out.add(Dir.W);
      if (near(s.x0 - h, r.x1)) out.add(Dir.E);
    }
  }
  sidesOf.set(b, out);
  return out;
}

/** How far a block's lots start from a line: past the street and its sidewalk (none at a corridor). */
const inner = (l: RoadLine) => l.width / 2 + (l.rail ? 0 : SIDEWALK_W);

/** Adds the alleys to a clustered layout: new lines in `ys` (alleys running east-west) and `xs`
 *  (north-south), the cells, blocks, river row and bridge lines re-indexed. */
export function insertAlleys(L: RoadLayout): void {
  const { xs, ys, clusters } = L;
  const nx = xs.length - 1;

  /** Where a block is cut along `h` (alleys east-west: rows j) or not (north-south: columns i). */
  const cutsOf = (c: Cluster, h: boolean): number[] => {
    if (L.geography?.edges && c.reserve !== undefined) return [];
    const z = ZONES[L.cellZone[c.j0 * nx + c.i0]];
    if (c.campus !== undefined || c.square !== undefined || !z?.alleys || z.layout !== 'buildings') return [];
    const lines = h ? ys : xs, across = h ? xs : ys;
    const [a0, a1, b0, b1] = h ? [c.j0, c.j1, c.i0, c.i1] : [c.i0, c.i1, c.j0, c.j1];
    const need = 2 * z.lot.min, long = across[b1 + 1].pos - inner(across[b1 + 1]) - across[b0].pos - inner(across[b0]);
    const end = lines[a1 + 1].pos - inner(lines[a1 + 1]);
    // It meets a street at both ends: not a railway's corridor, nor open country's edge (only an
    // arterial runs there, as a trail).
    const wild = (k: number, b: number) => {
      const [i, j] = h ? [b, k] : [k, b];
      const z = i < 0 || j < 0 || i >= nx || j >= ys.length - 1 ? -1 : L.cellZone[j * nx + i];
      return z >= 0 && ZONES[z].layout === 'wild';
    };
    const streets = (k: number) => !across[b0].rail && !across[b1 + 1].rail
      && (across[b0].arterial || !wild(k, b0 - 1)) && (across[b1 + 1].arterial || !wild(k, b1 + 1));
    const out: number[] = [];
    let from = lines[a0].pos + inner(lines[a0]);
    for (let k = a0; k <= a1; k++) {
      if ((h && k === L.riverRow) || lines[k].rail || lines[k + 1].rail || !streets(k)) continue;
      const m = (lines[k].pos + lines[k + 1].pos) / 2, near = m - ALLEY_W / 2 - from, far = end - m - ALLEY_W / 2;
      // Two rows of lots either side, and the part longer along the alley than it is deep, so its
      // rows run along the alley rather than across it.
      if (near < need || far < need || near > long) continue;
      out.push(k);
      from = m + ALLEY_W / 2;
    }
    return out;
  };
  const rowCuts = clusters.map((c) => cutsOf(c, true));
  const colCuts = clusters.map((c, k) => (rowCuts[k].length ? [] : cutsOf(c, false)));
  const rows = new Set(rowCuts.flat()), cols = new Set(colCuts.flat());
  if (!rows.size && !cols.size) return;

  // The lines: each alley straight after the line its row or column starts at.
  const insert = (old: RoadLine[], at: Set<number>) => {
    const lines: RoadLine[] = [], start: number[] = [], of: number[] = [];
    old.forEach((l, k) => {
      start.push(lines.length);
      lines.push(l);
      if (k < old.length - 1) of.push(k);
      if (!at.has(k)) return;
      lines.push({ pos: (l.pos + old[k + 1].pos) / 2, width: ALLEY_W, lanes: 1, parking: false, arterial: false, alley: true });
      of.push(k);
    });
    return { lines, start, of };
  };
  const Y = insert(ys, rows), X = insert(xs, cols);
  const nx2 = X.lines.length - 1, ny2 = Y.lines.length - 1;
  // Both halves of a cell keep its zone and district.
  const cellZone = new Int16Array(nx2 * ny2), cellDistrict = new Int16Array(nx2 * ny2);
  for (let j = 0; j < ny2; j++) {
    for (let i = 0; i < nx2; i++) {
      const k = Y.of[j] * nx + X.of[i];
      cellZone[j * nx2 + i] = L.cellZone[k];
      cellDistrict[j * nx2 + i] = L.cellDistrict[k];
    }
  }
  // A block cut by alleys becomes one block between each pair of them.
  const parts: Cluster[] = [];
  clusters.forEach((c, k) => {
    const box = { ...c, i0: X.start[c.i0], i1: X.start[c.i1 + 1] - 1, j0: Y.start[c.j0], j1: Y.start[c.j1 + 1] - 1 };
    let from = rowCuts[k].length ? box.j0 : box.i0;
    for (const at of rowCuts[k]) { parts.push({ ...box, j0: from, j1: Y.start[at] }); from = Y.start[at] + 1; }
    for (const at of colCuts[k]) { parts.push({ ...box, i0: from, i1: X.start[at] }); from = X.start[at] + 1; }
    parts.push(rowCuts[k].length ? { ...box, j0: from } : colCuts[k].length ? { ...box, i0: from } : box);
  });
  const cellCluster = new Int32Array(nx2 * ny2).fill(-1);
  parts.forEach((c, k) => {
    for (let j = c.j0; j <= c.j1; j++) for (let i = c.i0; i <= c.i1; i++) cellCluster[j * nx2 + i] = k;
  });
  Object.assign(L, {
    xs: X.lines, ys: Y.lines, cellZone, cellDistrict, clusters: parts, cellCluster,
    riverRow: L.riverRow >= 0 ? Y.start[L.riverRow] : -1,
    bridgeLines: new Set([...L.bridgeLines].map((i) => X.start[i])),
  });
}
