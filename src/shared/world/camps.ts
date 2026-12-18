// Homeless camps (packs CAMPS) in the alley under an elevated railway: in some of the stretches of
// its corridor (world/corridors.ts) between two cross streets, more of them where the zone either
// side is rough (ZoneSpec.camps), never by a station's stair towers. A camp lies at one end of its
// stretch, by the cross street people come and go by (its `mouth`). Each is a lot of its own (use
// 'camp') with a neighboring block, but not one of that block's lots: the census gives it its people
// (server game/campCensus.ts). A way winds down the alley from the street end, kept clear to walk
// (world/campGround.ts); spots scatter either side of it, some back by the walls, some well out in
// the alley, each with its own clear leg out to the way.
// Server and clients both run this: Rng and arithmetic only, no trig.
import { CAMPS, ZONES } from '../packs';
import { Rng } from '../rng';
import type { Rect } from '../math';
import type { City, Lot } from './cityTypes';
import { Ground, LEG, SPOT } from './campGround';
import { type CampProp, campFire, layCampProps, square } from './campProps';
import { railColumns, viaductExtent } from './railgen';

export interface Camp {
  lot: number;
  rect: Rect;
  /** Where the alley meets the cross street: the way in and out. */
  mouth: { x: number; y: number };
  /** Each person's place either side of the way, facing it; `join` the bend of the way its clear leg
   *  goes out to (an index into `way`). */
  spots: { x: number; y: number; angle: number; join: number }[];
  /** The way down the alley, kept clear to walk (world/campGround.ts): its bends from the street end,
   *  by the mouth, to the far end. Everyone walks it in and out (game/campLife.ts). */
  way: { x: number; y: number }[];
  /** Which kind (CAMPS index). */
  kind: number;
  /** What stands in it: shelters, gear, litter, its burn barrel (world/campProps.ts). */
  props: CampProp[];
}

/** Clear of a station's stair towers and exits (m, beyond its platform's end); in from the street. */
const STATION_CLEAR = 6, MOUTH_GAP = 2;
/** A spot back by the wall: how far out from the line's middle (room for a shelter behind); one out
 *  toward the middle: how far off the way; how far apart any two are; about how far apart along each
 *  side; and how far in from the camp's ends (clear of the burn barrel at the far one). */
const ROW: [number, number] = [4.8, 5.6], OUT: [number, number] = [1.5, 3.2], APART = 1.7, PITCH = 3.2, END = 2.2;
/** The alley's side (m in from its edge) things back onto. */
const BACK = 0.05;

type Zone = (x: number, y: number) => number;
type Block = (x: number, y: number) => { id: number; zone: number } | null;

/** The camps along the city's elevated railway; their lots are added to city.lots. */
export function placeCamps(city: City, zoneAt: Zone, blockAt: Block, isWater: (x: number, y: number) => boolean): Camp[] {
  const r = city.railway;
  if (!r || !r.own || !r.strip || !CAMPS.length) return [];
  const rng = new Rng(city.seed ^ 0x43414d50);
  const v = r.axis === 'v';
  const along = (q: { x: number; y: number }) => (v ? q.y : q.x);
  const at = (a: number, across: number) => (v ? { x: r.pos + across, y: a } : { x: a, y: r.pos + across });
  const half = r.width / 2;
  const { a0, a1 } = viaductExtent(r);
  const ends = city.nodes.filter(q=>(v?q.x:q.y)===r.pos).sort((p, q) => along(p) - along(q));
  const width = (q: (typeof ends)[number]) => (v ? q.wh : q.wv) / 2;
  type Site = { c0: number; c1: number; side: 1 | -1; edge: number; chance: number; block: { id: number; zone: number } };
  const sites: Site[] = [];
  for (let k = 0; k + 1 < ends.length; k++) {
    const s0 = along(ends[k]) + width(ends[k]), s1 = along(ends[k + 1]) - width(ends[k + 1]);
    // Under the viaduct, clear of the stations.
    let f0 = Math.max(s0, a0), f1 = Math.min(s1, a1);
    for (const st of r.stations) {
      const b0 = st.a - st.half - STATION_CLEAR, b1 = st.a + st.half + STATION_CLEAR;
      if (b1 <= f0 || b0 >= f1) continue;
      // Keep the side still open to a street end.
      if (b0 - f0 >= f1 - b1) f1 = Math.min(f1, b0); else f0 = Math.max(f0, b1);
    }
    const mid = (s0 + s1) / 2;
    const sides = [-14, 14].map((d) => { const p = at(mid, d); return blockAt(p.x, p.y); }).filter((b) => !!b);
    const block = sides[0];
    if (!block) continue;
    const chance = Math.max(0, ...sides.map((b) => ZONES[b!.zone]?.camps ?? 0));
    // At an end of the stretch that's still a street's.
    const side: 1 | -1 = f0 === s0 ? 1 : -1, edge = side > 0 ? s0 : s1;
    if ((side > 0 ? f0 !== s0 : f1 !== s1) || chance <= 0) continue;
    sites.push({ c0: f0, c1: f1, side, edge, chance, block });
  }
  const camps: Camp[] = [];
  const picked = sites.filter((s) => rng.chance(s.chance));
  // Somewhere in town there's always one: the likeliest stretch.
  if (!picked.length && sites.length) picked.push([...sites].sort((a, b) => b.chance - a.chance)[0]);
  for (const s of picked) {
    const kind = rng.int(0, CAMPS.length - 1), spec = CAMPS[kind];
    const room = s.c1 - s.c0 - MOUTH_GAP - 1;
    const len = Math.min(room, rng.range(spec.length[0], spec.length[1]));
    if (len < spec.length[0] * 0.6) continue;
    const n0 = s.edge + s.side * MOUTH_GAP, n1 = n0 + s.side * len;
    const lo = Math.min(n0, n1), hi = Math.max(n0, n1);
    const p0 = at(lo, -half), p1 = at(hi, half);
    const rect: Rect = { x0: Math.min(p0.x, p1.x), y0: Math.min(p0.y, p1.y), x1: Math.max(p0.x, p1.x), y1: Math.max(p0.y, p1.y) };
    if ([lo, (lo + hi) / 2, hi].some((a) => { const p = at(a, 0); return isWater(p.x, p.y); })) continue;
    const lot: Lot = { id: city.lots.length, rect, block: s.block.id, zone: zoneAt((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2), use: 'camp', front: -1, name: spec.name };
    if (lot.zone < 0) lot.zone = s.block.zone;
    city.lots.push(lot);
    // The ground (world/campGround.ts): a way winding down the alley, kept clear of the columns.
    const lay = new Rng((city.seed ^ 0x53504f54 ^ Math.imul(lot.id + 1, 0x85ebca6b)) >>> 0);
    const columns = railColumns(r, city, isWater).map((q) => ({ a: along(q), c: (v ? q.x : q.y) - r.pos }))
      .filter((q) => q.a > lo - 1 && q.a < hi + 1);
    const ground = new Ground(lo, hi, half - BACK, columns);
    ground.lay(lay, n0, n1);
    const fire = campFire(lay, kind, ground, n1, s.side);
    // Spots up each side of the way, each side its own: unevenly apart (some huddled close, now and
    // then a gap), some back by the wall and some well out toward the middle, facing the way askew;
    // each with a clear leg out to it.
    const plan: { a: number; c: number; angle: number; join: number }[] = [];
    for (const sd of [-1, 1]) {
      for (let a = lo + END + lay.range(0, PITCH * 0.6); a <= hi - END; a += lay.chance(0.2) ? lay.range(PITCH * 1.4, PITCH * 2.2) : lay.range(PITCH * 0.7, PITCH * 1.15)) {
        const wall = lay.chance(0.5), out = lay.range(OUT[0], OUT[1]), row = lay.range(ROW[0], ROW[1]), skew = lay.range(-0.5, 0.5);
        for (const shift of [0, 0.9, -0.9]) {
          const q = { a: a + shift, c: 0 }, wc = ground.wayAt(q.a);
          q.c = wall && sd * (sd * row - wc) >= OUT[0] ? sd * row : wc + sd * out;
          if (plan.some((o) => (o.a - q.a) ** 2 + (o.c - q.c) ** 2 < APART * APART)) continue;
          const join = ground.nearest(q);
          if (!ground.lane(q, q, SPOT)) continue;
          if (!ground.lane(q, ground.way[join], LEG)) continue;
          plan.push({ ...q, angle: square(v, sd) + skew, join });
          break;
        }
      }
    }
    const laid = layCampProps(city.seed, lot.id, kind, v, r.pos, ground, plan, fire);
    // A spot no shelter would fit behind isn't one.
    const kept = plan.map((_, i) => laid.some((p) => p.spot === i));
    const index = kept.map((k, i) => (k ? kept.slice(0, i).filter(Boolean).length : -1));
    const props = laid.map((p) => (p.spot === undefined ? p : { ...p, spot: index[p.spot] }));
    const spots = plan.filter((_, i) => kept[i]).map((q) => ({ ...at(q.a, q.c), angle: q.angle, join: q.join }));
    camps.push({ lot: lot.id, rect, mouth: at(s.edge + s.side * 0.5, 0), spots, kind, props, way: ground.way.map((q) => at(q.a, q.c)) });
  }
  return camps;
}
