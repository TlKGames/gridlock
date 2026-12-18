import { edge,shoreStart } from './frontier';
import { KERB_H,onPavement } from './roadSurface';
import {reliefOf} from './districtRelief';
// Street level (street audit G1): the land is at 0 (sidewalks, lots, parks, yards, building floors,
// the quays) and the roadway a curb's height (13 cm) below it, so the curb is the step down to
// the road. The curb drops to the road where people cross at a junction and across every driveway,
// gate and lot entrance: a ramp down across the sidewalk's edge, the curb ramping down to it along
// the street either side. A bridge's road climbs from the street onto its deck across the quay.
// Worked out from the city alone (shared, pure), so the ground's mesh (client render/streetGround.ts)
// and the height everything stands at (`streetLift`, the client's groundAt) agree. Only a modern
// town's generated streets have curbs (not hills, not a hand-made map).
import { bridgeRise } from './launchSurfaces';
import { ZONES } from '../packs';
import type { CityMap } from './city';
import { type Block, type Lot, MAP_H, MAP_W, SIDEWALK_W } from './cityTypes';
import { insideApron, openings, type Apron } from './driveway';
import { LEVEL_BAND } from './levels';
import { WORLD } from './worldSpec';

/** The curb's height over the road (m). */
export { KERB_H };
/** The curb face's lean back (m); how far in a curb cut's ramp runs from the road's edge (m). */
export const BATTER = 0.02, DROP = 1;
/** A curb's ramp down to a curb cut, along the edge (m). */
export const RAMP = 0.9;
/** A road bridge's deck over the water (render/water.ts draws its top there), m. */
export const DECK = 0.1;
/** Sampling step along an edge (m); a junction's crossing, from its mouth (m). */
const STEP = 1, CROSS0 = 0.2, CROSS1 = 2.8;

type R = { x0: number; y0: number; x1: number; y1: number };
type Span = [number, number];

/** One block edge: corner O, unit direction u along it, unit normal n into the block, its length;
 *  `runs` the stretches with a curb, `drops` those with the road outside and no curb (crossings,
 *  driveways); `hold[i]` says whether run i keeps the curb's full height to each end (a corner, or no
 *  road past it) or ramps down to the curb cut beside it. */
export interface PavementEdge {
  ox: number; oy: number; ux: number; uy: number; nx: number; ny: number; len: number;
  runs: Span[]; drops: Span[]; hold: [boolean, boolean][];
}

/** Is there a curb anywhere in this city. */
export const raisedPavements = (map: CityMap): boolean => WORLD.modern && !map.city.authored && !map.city.terrain;

/** A house's driveway: a strip 3.5 m wide from the house's front corner across the front yard and the
 *  sidewalk to the road (null: no house, or the lot doesn't face a street). */
export function yardDrive(lot: Lot): R | null {
  const b = lot.building?.rect, r = lot.rect, s = SIDEWALK_W;
  if (!b) return null;
  switch (lot.front) {
    case 0: return { x0: b.x0 + 0.5, x1: b.x0 + 4, y0: r.y0 - s, y1: b.y0 };
    case 2: return { x0: b.x0 + 0.5, x1: b.x0 + 4, y0: b.y1, y1: r.y1 + s };
    case 1: return { x0: b.x1, x1: r.x1 + s, y0: b.y0 + 0.5, y1: b.y0 + 4 };
    case 3: return { x0: r.x0 - s, x1: b.x0, y0: b.y0 + 0.5, y1: b.y0 + 4 };
    default: return null;
  }
}

/** The roadway's rects (every street and junction), bucketed for a quick look-up. */
const BUCKET = 32;
const roadsOf = new WeakMap<CityMap, R[][]>();
function roadIndex(map: CityMap): R[][] {
  let idx = roadsOf.get(map);
  if (idx) return idx;
  const n = Math.ceil(MAP_W / BUCKET), m = Math.ceil(MAP_H / BUCKET);
  idx = Array.from({ length: n * m }, () => []);
  const put = (r: R) => {
    for (let j = Math.max(0, Math.floor(r.y0 / BUCKET)); j <= Math.min(m - 1, Math.floor(r.y1 / BUCKET)); j++)
      for (let i = Math.max(0, Math.floor(r.x0 / BUCKET)); i <= Math.min(n - 1, Math.floor(r.x1 / BUCKET)); i++) idx![j * n + i].push(r);
  };
  for (const s of map.city.segs) {
    if(s.ux!==undefined)continue;
    const hw = s.width / 2, v = s.axis === 'v';
    put({ x0: Math.min(s.x0, s.x1) - (v ? hw : 0), x1: Math.max(s.x0, s.x1) + (v ? hw : 0), y0: Math.min(s.y0, s.y1) - (v ? 0 : hw), y1: Math.max(s.y0, s.y1) + (v ? 0 : hw) });
  }
  for (const d of map.city.nodes) if(!map.city.geography?.valley||d.segs.some(k=>map.city.segs[k].ux===undefined))put({ x0: d.x - d.wv / 2, x1: d.x + d.wv / 2, y0: d.y - d.wh / 2, y1: d.y + d.wh / 2 });
  roadsOf.set(map, idx);
  return idx;
}

/** On the roadway (a street or junction's asphalt, a bridge; not a sidewalk, lot or quay). */
export function roadAt(map: CityMap, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H || map.blockAt(x, y)) return false;
  const n = Math.ceil(MAP_W / BUCKET);
  return roadIndex(map)[Math.floor(y / BUCKET) * n + Math.floor(x / BUCKET)].some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
}

/** The roadway's height at a point on it: a curb below the land, or on a bridge's deck and the
 *  ramps up to it across the quay either side. */
export function roadZ(map: CityMap, x: number, y: number): number {
  const r = map.river;
  if (r && y > r.y0 - SIDEWALK_W && y < r.y1 + SIDEWALK_W && map.city.bridges.some((b) => x >= b.x0 - 0.5 && x <= b.x1 + 0.5)) {
    if (y >= r.y0 && y <= r.y1) return DECK + bridgeRise(r, y);
    const t = y < r.y0 ? (y - (r.y0 - SIDEWALK_W)) / SIDEWALK_W : (r.y1 + SIDEWALK_W - y) / SIDEWALK_W;
    return -KERB_H + (DECK + KERB_H) * t;
  }
  return -KERB_H;
}

const edgesOf = new WeakMap<Block, PavementEdge[]>();
const apronsOf = new WeakMap<CityMap, Apron[]>();

/** A block's four edges (y0, y1, x0, x1): their curbs and curb cuts. */
export function pavementEdges(map: CityMap, b: Block): PavementEdge[] {
  let out = edgesOf.get(b);
  if (out) return out;
  const r = b.rect;
  const edge = (ox: number, oy: number, ux: number, uy: number, nx: number, ny: number, len: number): PavementEdge =>
    ({ ox, oy, ux, uy, nx, ny, len, runs: [], drops: [], hold: [] });
  out = [
    edge(r.x0, r.y0, 1, 0, 0, 1, r.x1 - r.x0),
    edge(r.x0, r.y1, 1, 0, 0, -1, r.x1 - r.x0),
    edge(r.x0, r.y0, 0, 1, 1, 0, r.y1 - r.y0),
    edge(r.x1, r.y0, 0, 1, -1, 0, r.y1 - r.y0),
  ];
  let aprons = apronsOf.get(map);
  if (!aprons) apronsOf.set(map, aprons = openings(map));
  const near = aprons.filter((a) => a.x > r.x0 - 20 && a.x < r.x1 + 20 && a.y > r.y0 - 20 && a.y < r.y1 + 20);
  // A house's driveway crosses the sidewalk to the road: the curb drops there too.
  const drives: R[] = [];
  for (const li of b.lots) {
    const lot = map.city.lots[li];
    const d = lot.use === 'yard' ? yardDrive(lot) : null;
    if (d) drives.push(d);
  }
  // Open country has no curb: its ground slopes down to the road all along.
  const wild = ZONES[b.zone].layout === 'wild';
  for (const e of out) {
    const road = spans(e, (a) => roadOutside(map, e, a));
    e.runs = wild ? [] : spans(e, (a) => roadOutside(map, e, a) && kerbAt(map, e, a, near, drives)).filter(([p, q]) => q - p > 0.3);
    e.drops = road.flatMap((s) => minus(s, e.runs)).filter(([p, q]) => q - p > 0.05);
    const dropAt = (a: number) => e.drops.some(([p, q]) => a >= p - 0.05 && a <= q + 0.05);
    e.hold = e.runs.map(([p, q]) => [p <= 0.01 || !dropAt(p), q >= e.len - 0.01 || !dropAt(q)]);
  }
  edgesOf.set(b, out);
  return out;
}

const roadOutside = (map: CityMap, e: PavementEdge, a: number): boolean =>
  roadAt(map, e.ox + e.ux * a - e.nx * 0.6, e.oy + e.uy * a - e.ny * 0.6);

/** Is there a curb at `a` along the edge (the road outside it): no crossing or driveway here. */
function kerbAt(map: CityMap, e: PavementEdge, a: number, aprons: Apron[], drives: R[]): boolean {
  const px = e.ox + e.ux * a + e.nx * 0.05, py = e.oy + e.uy * a + e.ny * 0.05;
  if (aprons.some((ap) => insideApron(ap, px, py))) return false;
  if (drives.some((d) => px > d.x0 - 0.2 && px < d.x1 + 0.2 && py > d.y0 - 0.2 && py < d.y1 + 0.2)) return false;
  const node = map.nearestNode(px, py), along = e.ux !== 0;
  const mouth = along ? Math.abs(px - node.x) - node.wv / 2 : Math.abs(py - node.y) - node.wh / 2;
  const off = along ? Math.abs(Math.abs(py - node.y) - node.wh / 2) : Math.abs(Math.abs(px - node.x) - node.wv / 2);
  return !(off < 0.6 && mouth > CROSS0 && mouth < CROSS1);
}

/** The stretches of edge e where `on` holds, found to within a few centimeters. */
function spans(e: PavementEdge, on: (a: number) => boolean): Span[] {
  const n = Math.max(1, Math.round(e.len / STEP));
  const at = (i: number) => (e.len * i) / n;
  const is = Array.from({ length: n + 1 }, (_, i) => on(at(i)));
  const edge = (lo: number, hi: number, loOn: boolean): number => {
    for (let k = 0; k < 5; k++) {
      const mid = (lo + hi) / 2;
      if (on(mid) === loOn) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const out: Span[] = [];
  let from = -1;
  for (let i = 0; i <= n; i++) {
    if (is[i] && from < 0) from = i === 0 ? 0 : edge(at(i - 1), at(i), false);
    if (!is[i] && from >= 0) { out.push([from, edge(at(i - 1), at(i), true)]); from = -1; }
  }
  if (from >= 0) out.push([from, e.len]);
  return out;
}

/** Span s less the spans cut out of it. */
function minus(s: Span, cut: Span[]): Span[] {
  let out: Span[] = [s];
  for (const [p, q] of cut) out = out.flatMap(([a, b]): Span[] => (q <= a || p >= b ? [[a, b]] : [...(p > a ? [[a, p] as Span] : []), ...(q < b ? [[q, b] as Span] : [])]));
  return out;
}

/** The share (0..1) of a run's curb at `a` along it: full, or ramping down to a curb cut. */
export function alongShare(e: PavementEdge, i: number, a: number): number {
  const [from, to] = e.runs[i], [h0, h1] = e.hold[i];
  return Math.max(0, Math.min(1, h0 ? 1 : (a - from) / RAMP, h1 ? 1 : (to - a) / RAMP));
}

/** How far up from the road to the land (0..1) the ground is at `a` along edge e, `d` in from it. */
export function edgeUp(e: PavementEdge, a: number, d: number): number {
  const face = Math.min(1, Math.max(0, d / BATTER)), ramp = Math.min(1, Math.max(0, d / DROP));
  for (let i = 0; i < e.runs.length; i++) {
    const [p, q] = e.runs[i];
    if (a < p || a > q) continue;
    const s = alongShare(e, i, a);
    return s * face + (1 - s) * ramp;
  }
  for (const [p, q] of e.drops) if (a >= p && a <= q) return ramp;
  return 1;
}

/** The ground's height in block b at (x, y): 0, or down toward the road at a curb or curb cut. */
export function blockLift(map: CityMap, b: Block, x: number, y: number): number {
  let up = 1;
  for (const e of pavementEdges(map, b)) {
    const dx = x - e.ox, dy = y - e.oy, d = dx * e.nx + dy * e.ny;
    if (d >= DROP) continue;
    up = Math.min(up, edgeUp(e, dx * e.ux + dy * e.uy, Math.max(0, d)));
  }
  return (up - 1) * KERB_H;
}

/** The ground's height at (x, y) over the flat town (m): 0 on the land, -KERB_H on the road. */
export function streetLift(map: CityMap, x: number, y: number): number {
  if (x >= LEVEL_BAND || !raisedPavements(map)) return 0;
  const plan=reliefOf(map.city)?.transform(x,y,true);
  if(plan){x=plan.x;y=plan.y;}
  const b = map.blockAt(x, y);
  if (b) return blockLift(map, b, x, y);
  if(map.city.geography?.valley){
    const exit=edge(map.city,x,y);
    if(exit?.road&&exit.d>=shoreStart())return 0;
    if(onPavement(map.city,x,y))return -KERB_H;
  }
  return roadAt(map, x, y) ? roadZ(map, x, y) : 0;
}
