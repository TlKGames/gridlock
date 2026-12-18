import { Survey, type Patch } from './roadSurface';
import { rectsOverlap, type Rect } from '../math';
import { linkAt } from './watershed';
// A railway along one road line (WORLD.railway): its tracks, stations and where it crosses streets.
// An elevated one also becomes a way (world/wayTypes.ts) with its own strip and height; trains run
// on it (server systems/trains.ts). Deterministic.
import { DISTRICTS } from '../packs';
import type { RailSpec } from '../packs/types';
import { MAP_H, MAP_W, type City, type RoadNode, type Segment } from './cityTypes';
import type { RoadLayout } from './roadgen';
import { WAY0, type Way } from './wayTypes';
import { WORLD } from './worldSpec';

/** Track height on a viaduct, the gap between its two tracks, a car's length plus coupling. */
export const RAIL_H = 6.2;
export const TRACK_GAP = 4;
export const CAR_PITCH = 15.6;
/** Half the viaduct's width, and where its stations' platforms reach out to. */
export const VIADUCT_HALF = 4.4;
export const PLATFORM_HALF = 7.2;

export interface Station {
  /** Center along the line, half the platform's length, and its name. */
  a: number;
  half: number;
  name: string;
  /** Where you stand to take a train (the foot of each stair tower, or beside the track). */
  exits: { x: number; y: number }[];
  /** Elevated: the stair towers on the sidewalks (solid). */
  towers: { x0: number; y0: number; x1: number; y1: number }[];
}

export interface Railway {
  spec: RailSpec;
  axis: 'h' | 'v';
  line: number;
  pos: number;
  /** The way's strip when elevated (0 at grade) and the track's height. */
  strip: number;
  z: number;
  /** Along-axis extent trains run, and each track's offset across from the line's center. */
  a0: number;
  a1: number;
  tracks: number[];
  stations: Station[];
  /** At grade: along-axis positions of the streets it crosses. */
  crossings: number[];
  /** The road line's width (for columns at its curbs). */
  width: number;
  /** On a corridor of its own through the blocks (world/corridors.ts), not over a street: its
   *  columns stand in that strip. */
  own?: boolean;
  /** Track height along the line: [along, z]. */
  profile: [number, number][];
}

/** The railway's track point at `a` along it, on track `t`, in ground coordinates. */
export function trackPoint(r: Railway, a: number, t: number): { x: number; y: number } {
  return r.axis === 'h' ? { x: a, y: r.pos + r.tracks[t] } : { x: r.pos + r.tracks[t], y: a };
}

// The survey includes curved approaches and junction aprons. Test the
// rectangle against each convex pavement patch, including edge-only overlaps.
function overlapsRoad(rect: Rect, patch: Patch) {
  if (!rectsOverlap(rect, patch)) return false;
  let a = patch.points[patch.points.length - 1];
  for (const b of patch.points) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const x = dy > 0 ? rect.x0 : rect.x1, y = dx > 0 ? rect.y1 : rect.y0;
    if (dx * (y - a.y) - dy * (x - a.x) < 0) return false;
    a = b;
  }
  return true;
}

export function buildRailway(L: RoadLayout, g: { nodes: RoadNode[]; segs: Segment[] }, ways: Way[], legacySites = false): Railway | undefined {
  const spec = WORLD.railway;
  if (!spec) return undefined;
  const lines = spec.axis === 'h' ? L.ys : L.xs;
  const n = lines.length - 1, rr = L.riverRow;
  // An elevated railway has its own corridor through the blocks; one at grade runs along a street.
  let line = lines.findIndex((l) => l.rail), bd = Infinity;
  if (line < 0) lines.forEach((l, i) => {
    if (l.rail || l.alley || i < 2 || i > n - 2 || (spec.axis === 'h' && rr >= 0 && (i === rr || i === rr + 1))) return;
    const d = Math.abs(l.pos / MAP_H - spec.at) - (l.arterial ? 0.02 : 0);
    if (d < bd) { bd = d; line = i; }
  });
  const own = !!lines[line]?.rail;
  if (line < 0) return undefined;
  const pos = lines[line].pos;
  const along = (q: RoadNode) => (spec.axis === 'h' ? q.x : q.y);
  const hw = (q: RoadNode) => (spec.axis === 'h' ? q.wv : q.wh) / 2;
  const ln = g.nodes.filter((q) => (!L.geography?.valley||q.segs.some(i=>g.segs[i].ux===undefined)) && (spec.axis === 'h' ? q.j === line : q.i === line)).sort((p, q) => along(p) - along(q));
  if (ln.length < 5) return undefined;
  const elevated = spec.style === 'elevated';
  const strip = elevated ? WAY0 + ways.length : 0;
  const off = spec.offset ?? 0;
  const tracks = spec.trains > 1 ? [off - TRACK_GAP / 2, off + TRACK_GAP / 2] : [off];
  const width = lines[line].width;
  const r: Railway = { spec, axis: spec.axis, line, pos, strip, z: elevated ? RAIL_H : 0, a0: along(ln[1]), a1: along(ln[ln.length - 2]), tracks, stations: [], crossings: [], width, profile: [[0, elevated ? RAIL_H : 0], [spec.axis === 'h' ? MAP_W : MAP_H, elevated ? RAIL_H : 0]], ...(own ? { own } : {}) };
  // Stations mid-block, every few blocks and in the end blocks, where the platform fits.
  const need = (spec.cars * CAR_PITCH) / 2 + 3;
  const ks: number[] = [];
  for (let k = 1; k < ln.length - 2; k += Math.max(1, spec.stationEvery)) ks.push(k);
  if (ks[ks.length - 1] !== ln.length - 3) ks.push(ln.length - 3);
  const pt = (a: number, l: number) => (spec.axis === 'h' ? { x: a, y: pos + l } : { x: pos + l, y: a });
  const check = !legacySites && elevated && !!L.geography?.valley;
  const pavement = check ? new Survey(g) : undefined;
  const streets = check ? g.segs.filter(s => s.ux === undefined).map(s => {
    const h = s.width / 2;
    return { x0: s.x0 - h, x1: s.x1 + h, y0: s.y0 - h, y1: s.y1 + h };
  }) : [];
  // Prefer the established mid-block stops. If too few fit, try the
  // intervening blocks before abandoning an enabled railway.
  const preferred = ks.length;
  if (check) for (let i = 1; i <= ln.length - 3; i++) if (!ks.includes(i)) ks.push(i);
  for (const [index, k] of ks.entries()) {
    if (index >= preferred && r.stations.length >= 2) break;
    const p = ln[k], q = ln[k + 1];
    const room = (along(q) - hw(q) - along(p) - hw(p)) / 2 - 2;
    if (room < need) continue;
    const a = (along(p) + hw(p) + along(q) - hw(q)) / 2;
    if(L.geography?.valley && L.geography.valley.channel.some(v=>Math.hypot(v.x-pt(a,0).x,v.y-pt(a,0).y)<need+v.radius+16))continue;
    const name = `${districtName(L, pt(a, 0))} ${spec.stationName}`;
    const st: Station = { a, half: need, name, exits: [], towers: [] };
    if (elevated) {
      // A stair tower each side at the platform's middle (on the sidewalks over a street; in the alley
      // under the viaduct on its own corridor); you wait at its door.
      for (const sd of [1, -1]) {
        const l = sd * (own ? PLATFORM_HALF + 0.9 : width / 2 + 1.4);
        // Slide each stair along its own platform, keeping the landing
        // and a pedestrian's clearance on the same side of the street.
        for (let step = 0; step <= (check ? 2 * Math.floor(need - 4.4) : 0); step++) {
          const at = a + (step % 2 ? 1 : -1) * Math.ceil(step / 2);
          const c0 = pt(at - 2.2, l - 1.1), c1 = pt(at + 2.2, l + 1.1);
          const tower = { x0: c0.x, y0: c0.y, x1: c1.x, y1: c1.y };
          const exit = pt(at + 3.4, l);
          if (pavement) {
            const box = { x0: tower.x0 - .8, y0: tower.y0 - .8,
              x1: Math.max(exit.x, tower.x1) + .8, y1: Math.max(exit.y, tower.y1) + .8 };
            if (streets.some(s => rectsOverlap(s, box)) ||
                pavement.nearby(box.x0, box.y0, box.x1, box.y1).some(p => overlapsRoad(box, p))) continue;
          }
          st.towers.push(tower);
          st.exits.push(exit);
          break;
        }
      }
      if (st.towers.length !== 2) continue;
    } else {
      for (const t of tracks) st.exits.push(pt(a, t + Math.sign(t - off || 1) * 3.4));
    }
    r.stations.push(st);
  }
  if (r.stations.length < 2) return undefined;
  r.stations.sort((a, b) => a.a - b.a);
  // Two stations in one district: told apart by which end of it they're at.
  const words = spec.axis === 'v' ? ['North', 'Central', 'South'] : ['West', 'Central', 'East'];
  const byName = new Map<string, Station[]>();
  for (const s of r.stations) byName.set(s.name, [...(byName.get(s.name) ?? []), s]);
  for (const [name, list] of byName) {
    if (list.length < 2) continue;
    const base = name.slice(0, -spec.stationName.length - 1);
    list.forEach((s, i) => { s.name = `${base} ${list.length === 2 ? words[i * 2] : words[Math.min(i, 2)]} ${spec.stationName}`; });
  }
  // Trains run between the end stations.
  r.a0 = r.stations[0].a;
  r.a1 = r.stations[r.stations.length - 1].a;
  r.crossings = ln.filter((q) => along(q) > r.a0 - 30 && along(q) < r.a1 + 30).map(along);
  if (elevated) {
    ways.push({ kind: 'rail', axis: spec.axis, line, pos, strip, ...viaductExtent(r), profile: r.profile });
  }
  return r;
}

function districtName(L: RoadLayout, p: { x: number; y: number }): string {
  const lower = (lines: { pos: number }[], v: number) => { let i = 0; while (i < lines.length - 2 && lines[i + 1].pos <= v) i++; return i; };
  const i = lower(L.xs, p.x), j = lower(L.ys, p.y);
  const d = L.cellDistrict[j * (L.xs.length - 1) + i];
  return (L.geography?.districts ?? DISTRICTS)[d]?.name ?? 'Central';
}

/** Physical deck ends include the terminal platforms and a short run-out. */
export function viaductExtent(r: Railway) {
  const first = r.stations[0], last = r.stations[r.stations.length - 1];
  return { a0: first.a - first.half - 8, a1: last.a + last.half + 8 };
}

/** Where along the viaduct columns stand (at the curbs): clear of crossings and the river. */
export function railColumns(r: Railway, city: City, isWater: (x: number, y: number) => boolean): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const cross = city.nodes.filter(q=>(r.axis==='h'?q.y:q.x)===r.pos)
    .map((q) => { const a = r.axis === 'h' ? q.x : q.y, h = (r.axis === 'h' ? q.wv : q.wh) / 2 + 1.5; return [a - h, a + h] as [number, number]; });
  // On its own corridor, under the viaduct's edges; over a street, on the sidewalk just behind the
  // curb, clear of the traffic lanes.
  const half = r.own ? VIADUCT_HALF - 0.6 : r.width / 2 + 0.45;
  const { a0, a1 } = viaductExtent(r);
  for (let a = a0 + 1; a <= a1 - 1; a += 18) {
    let at = a;
    for (let k = 0; k < 5 && cross.some(([c0, c1]) => at > c0 && at < c1); k++) at += 4;
    if (at > a1 - 1 || cross.some(([c0, c1]) => at > c0 && at < c1)) continue;
    const pair = [1, -1].map(sd => r.axis === 'h' ? { x: at, y: r.pos + sd * half } : { x: r.pos + sd * half, y: at });
    if (pair.every(p => !isWater(p.x, p.y)&&!linkAt(city,p.x,p.y,3))) out.push(...pair);
  }
  return out;
}
