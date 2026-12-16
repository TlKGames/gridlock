// What stands in a homeless camp (CampSpec.props, world/camps.ts): behind each spot, away from the
// way through the camp, a shelter (a tent, a tarp over a cart, cardboard, pallets, or just a
// mattress), set down askew, some end-on, by the wall or well out in the alley; gear and bedding (a
// loaded cart, bags, crates, a spare mattress) heaped anywhere there's room, in clusters; litter
// strewn about; and near the camp's far end, away from the street, a burn barrel. Nothing lines up.
// All of it keeps off the winding way, the legs out to the spots and the viaduct's columns
// (world/campGround.ts). Shared: world generation lays it out once for collision (collision.ts) and
// the renderer (render/campView.ts) draws the same things. Rng and arithmetic only, no trig.
import { CAMPS } from '../packs';
import type { CampPropSpec } from '../packs/types';
import { Rng } from '../rng';
import { type Ground, SPOT } from './campGround';

/** A sweep never changes the generated spot numbers or the paths into the camp. */
export function setShelters(camps: readonly { lot: number; kind: number; props: CampProp[] }[] | undefined, lot: number, rebuilt: number, winter: boolean): void {
  for (const camp of camps ?? []) for (const p of camp.props) {
    if (p.spot === undefined) continue;
    p.cleared = camp.lot === lot && p.spot >= rebuilt;
    p.igloo = winter && !p.cleared && !!CAMPS[camp.kind]?.props?.[p.p]?.igloo;
  }
}

export interface CampProp {
  cleared?: boolean;
  igloo?: boolean;
  /** Which (its camp kind's CampSpec.props index). */
  p: number;
  x: number; y: number;
  /** The way its front faces (rad, world x/y), and its footprint's half sizes on the map (m). */
  angle: number; hx: number; hy: number;
  /** A shelter: whose it is (its camp's spots index). */
  spot?: number;
}

/** What a camp's thing is to bump into (collision.ts): a barrel round, anything else its
 *  footprint; null if it isn't solid. */
export function campSolid(camp: { kind: number }, p: CampProp):
  { x: number; y: number; r: number; h: number } | { x0: number; y0: number; x1: number; y1: number; h: number } | null {
  const s = CAMPS[camp.kind]?.props?.[p.p];
  if (!s?.solid) return null;
  if (s.role === 'fire') return { x: p.x, y: p.y, r: s.width / 2, h: s.height };
  return { x0: p.x - p.hx, y0: p.y - p.hy, x1: p.x + p.hx, y1: p.y + p.hy, h: s.height };
}

/** The bed behind a spot (CampPropSpec.bed: a mattress), if the spot's shelter is one: whoever's
 *  spot it is sleeps on it (server game/campLife.ts). The spot's own shelter; else the nearest. */
export function campBed(camp: { kind: number; props: CampProp[]; spots?: readonly { x: number; y: number }[] },
  spot: { x: number; y: number }): CampProp | null {
  const specs = CAMPS[camp.kind]?.props ?? [];
  const i = camp.spots?.indexOf(spot) ?? -1;
  let best: CampProp | null = i >= 0 ? camp.props.find((p) => p.spot === i) ?? null : null, d = Infinity;
  if (!best) for (const p of camp.props) {
    if (specs[p.p]?.role !== 'shelter') continue;
    const e = (p.x - spot.x) ** 2 + (p.y - spot.y) ** 2;
    if (e < d) { d = e; best = p; }
  }
  return best && !best.cleared && specs[best.p].bed ? best : null;
}

/** How far off the ground someone lying at (x, y) is: on a camp's bed, its height (the renderer's
 *  sleepers: render/pedPoses.ts). */
export function bedHeightAt(camps: readonly { kind: number; rect: { x0: number; y0: number; x1: number; y1: number }; props: CampProp[] }[],
  x: number, y: number): number {
  for (const c of camps) {
    if (x < c.rect.x0 - 1 || x > c.rect.x1 + 1 || y < c.rect.y0 - 1 || y > c.rect.y1 + 1) continue;
    for (const p of c.props) {
      const s = CAMPS[c.kind]?.props?.[p.p];
      if (!p.cleared && s?.bed && Math.abs(x - p.x) <= p.hx && Math.abs(y - p.y) <= p.hy) return s.height;
    }
  }
  return 0;
}

/** How far (rad) a shelter may sit askew of square to the alley, and gear off its quarter. */
const SKEW = 0.6, TILT = 0.45;
const QUARTER = Math.PI / 2;
/** Gear and bedding about the camp: about how many piles to a spot, and how often one's piled up
 *  against another (a cluster) rather than anywhere there's room. */
const PILES = 1.4, CLUSTER = 0.45;

type Spec = { s: CampPropSpec; k: number };

/** One of `specs` by weight. */
function pick(rng: Rng, specs: Spec[], weight: (s: CampPropSpec) => number): number {
  let left = rng.next() * specs.reduce((t, e) => t + weight(e.s), 0);
  for (const e of specs) { left -= weight(e.s); if (left < 0) return e.k; }
  return specs[specs.length - 1].k;
}

/** A footprint's half sizes across the alley (c) and along it (a): its depth across when square,
 *  turned end-on (`turn`) or not, `skew` (rad) off that. A bound with no trig: cos ≤ 1, |sin| ≤ |skew|. */
function extent(s: CampPropSpec, turn: boolean, skew: number): { c: number; a: number } {
  const d = turn ? s.width : s.depth, w = turn ? s.depth : s.width, k = Math.abs(skew);
  return { c: d / 2 + k * w / 2, a: w / 2 + k * d / 2 };
}

/** A camp kind's things, each with its index. */
const specsOf = (kind: number): Spec[] => (CAMPS[kind]?.props ?? []).map((s, k) => ({ s, k }));

/** Where the burn barrel stands, set down on `ground` first: just off the way near the camp's far
 *  end, past the last spots (world/camps.ts END). `far` that end along the line, `dir` the way from
 *  the street toward it. Null if the kind has none (or, oddly, no room). */
export function campFire(rng: Rng, kind: number, ground: Ground, far: number, dir: 1 | -1):
  { k: number; a: number; c: number; angle: number; e: { c: number; a: number } } | null {
  const k = specsOf(kind).find((e) => e.s.role === 'fire')?.k;
  if (k === undefined) return null;
  const s = CAMPS[kind].props![k], e = { c: s.depth / 2, a: s.width / 2 };
  for (let n = 0; n < 12; n++) {
    const a = far - dir * (e.a + 0.5 + rng.range(0, 0.8 + n * 0.3)), c = ground.wayAt(a) + (rng.chance(0.5) ? 1 : -1) * rng.range(1.0, 2.2);
    if (ground.put({ a, c, ea: e.a, ec: e.c })) return { k, a, c, angle: rng.range(-Math.PI, Math.PI), e };
  }
  return null;
}

/**
 * A camp's things, set down on its `ground` (world/campGround.ts: the way and the barrel already
 * there). `v`: the line runs north-south (its alley's sides are east and west); `pos` the line's
 * middle across; `spots` as world/camps.ts planned them (along, across). A shelter's `spot` is its
 * index in `spots`; a spot with no room for one gets none (world/camps.ts drops it).
 */
export function layCampProps(seed: number, lot: number, kind: number, v: boolean, pos: number, ground: Ground,
  spots: { a: number; c: number; angle: number }[], fire: ReturnType<typeof campFire>): CampProp[] {
  const specs = specsOf(kind);
  if (!specs.length) return [];
  const rng = new Rng((seed ^ 0x50524f50 ^ Math.imul(lot + 1, 0x9e3779b1)) >>> 0);
  const role = (r: CampPropSpec['role']) => specs.filter((e) => e.s.role === r);
  const shelters = role('shelter'), gear = role('gear'), litter = role('litter');
  const out: CampProp[] = [];
  const at = (a: number, c: number) => (v ? { x: pos + c, y: a } : { x: a, y: pos + c });
  const put = (k: number, a: number, c: number, angle: number, e: { c: number; a: number }, spot?: number) => {
    const p = at(a, c);
    out.push({ p: k, x: p.x, y: p.y, angle, hx: v ? e.c : e.a, hy: v ? e.a : e.c, ...(spot === undefined ? {} : { spot }) });
  };
  if (fire) put(fire.k, fire.a, fire.c, fire.angle, fire.e);
  // A shelter behind each spot, away from the way: askew, now and then end-on, sometimes pulled
  // back a little. The first of its kind (or a smaller one) that fits.
  spots.forEach((q, i) => {
    const side = q.c >= ground.wayAt(q.a) ? 1 : -1;
    const first = pick(rng, shelters, (s) => s.weight ?? 1);
    const kinds = [first, ...shelters.map((e) => e.k).filter((k) => k !== first).sort((x, y) => specs[x].s.depth - specs[y].s.depth)];
    for (const k of kinds) {
      const s = specs[k].s;
      for (let n = 0; n < 5; n++) {
        const loose = n < 3, turn = loose && rng.chance(0.3), skew = loose ? rng.range(-SKEW, SKEW) : 0;
        const e = extent(s, turn, skew), a = q.a + (loose ? rng.range(-0.5, 0.5) : 0);
        const c = q.c + side * (SPOT + 0.02 + e.c + (loose ? rng.range(0, 0.3) : 0));
        if (!ground.put({ a, c, ea: e.a, ec: e.c })) continue;
        put(k, a, c, square(v, side) + (turn ? (rng.chance(0.5) ? QUARTER : -QUARTER) : 0) + skew, e, i);
        return;
      }
    }
  });
  // Gear and bedding piled about: anywhere there's room, out in the middle as well as by the walls,
  // and as often as not up against something already there, so it heaps up in clusters.
  for (let n = Math.round(spots.length * PILES); gear.length && n > 0; n--) {
    const k = pick(rng, gear, (s) => s.chance ?? 1), turn = rng.chance(0.5), tilt = rng.range(-TILT, TILT);
    const e = extent(specs[k].s, turn, tilt), angle = square(v, rng.chance(0.5) ? 1 : -1) + (turn ? QUARTER : 0) + tilt;
    for (let t = 0; t < 8; t++) {
      const by = ground.boxes.length && rng.chance(CLUSTER) ? ground.boxes[rng.int(0, ground.boxes.length - 1)] : null;
      const end = rng.chance(0.5), off = (rng.chance(0.5) ? 1 : -1) * rng.range(0.1, 0.6);
      let a = rng.range(ground.lo, ground.hi), c = rng.range(-ground.edge, ground.edge);
      // Beside it up or down the alley, or in front of or behind it.
      if (by && end) { a = by.a + Math.sign(off) * (by.ea + e.a) + off; c = by.c + rng.range(-by.ec, by.ec); }
      else if (by) { a = by.a + rng.range(-by.ea, by.ea); c = by.c + Math.sign(off) * (by.ec + e.c) + off; }
      if (ground.put({ a, c, ea: e.a, ec: e.c })) { put(k, a, c, angle, e); break; }
    }
  }
  // Litter strewn about each spot and out along the way (walked over: it isn't solid).
  for (const q of spots) {
    const toward = q.c >= ground.wayAt(q.a) ? -1 : 1;
    for (const e of litter) {
      for (let n = 0; n < 3 && rng.chance(n ? 0.4 : Math.min(1, (e.s.chance ?? 0) + 0.25)); n++) {
        const h = (e.s.depth + e.s.width) / 2, c = q.c + toward * rng.range(0.6, 2.6);
        if (Math.abs(c) + h <= ground.edge) put(e.k, q.a + rng.range(-1.4, 1.4), c, rng.range(-Math.PI, Math.PI), { c: h, a: h });
      }
    }
  }
  return out;
}

/** Square to the alley on `side`, facing across it (east or west under a north-south line, north or
 *  south under an east-west one): as world/camps.ts faces the spots before setting them askew. */
export function square(v: boolean, side: number): number {
  return v ? (side < 0 ? 0 : Math.PI) : (side < 0 ? QUARTER : -QUARTER);
}
