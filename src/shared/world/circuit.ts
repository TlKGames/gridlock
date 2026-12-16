// Racing circuits: a service that takes a plot kept for it (ServiceSpec.circuit: a speedway) and lays
// a circuit out on it (docs/SPEEDWAY.md). The oval along the plot's long way, its front stretch on
// the side nearest the middle of the map; the road courses that share its straights (world/
// circuitTrack.ts); the outer wall with its catch fence, the pit wall, tire barriers, the grandstands'
// tiers and the scoring pylon's base, all colliding; the race office (the service's building, on its
// own lot: world/placegen.ts gives it the service) and the closed buildings, drawn by the city builder.
// The client paints and builds the rest (render/speedwayView.ts, speedwayPaint.ts). Everything but the
// race office's lot comes once the whole town's laid out, as a walled site's does (world/walledSite.ts):
// adding one moves no other index. Server and clients both run this: arithmetic only, no randomness.
import { type Rect, rectH, rectW } from '../math';
import { RESERVES, SERVICES } from '../packs';
import type { CircuitSpec } from '../packs/types';
import { type Block, type Building, Dir, type Lot, type Obstacle } from './cityTypes';
import { type CourseLine, courseLines, ovalLift, ovalLine, type Pt, STEP } from './circuitTrack';
import { type PracticeRamp, rampHeight } from './practiceRamp';
import { MAP_H } from './worldSpec';

interface Builder {
  addLot(block: Block, rect: Rect, use: Lot['use'], front: Dir | -1): Lot;
  later(fn: () => void): void;
  readonly out: { obstacles: Obstacle[]; buildings: Building[] };
}

/** A circuit as laid out: its service and race office lot, its frame (world x = cx + flip * u,
 *  y = cy - flip * w: the front stretch to the north when flip is 1) and its courses' center lines. */
export interface CircuitSite {
  service: number;
  lot: number;
  cx: number; cy: number; flip: 1 | -1;
  courses: CourseLine[];
  ramp?: PracticeRamp;
}

/** The circuit's spec (its service's). */
export const circuitSpec = (site: CircuitSite): CircuitSpec => SERVICES[site.service].circuit!;
/** A point in the circuit's frame, on the map. */
export const toWorld = (site: CircuitSite, u: number, w: number): Pt => [site.cx + site.flip * u, site.cy - site.flip * w];
/** A point on the map, in the circuit's frame. */
export const toCircuit = (site: CircuitSite, x: number, y: number): Pt => [site.flip * (x - site.cx), site.flip * (site.cy - y)];
// Allow a little residual motion after braking. The lane nearer the track stays open.
export const PIT_STOP_SPEED = 0.25;
export function inPitBox(site: CircuitSite, x: number, y: number): boolean {
  const { oval, pit } = circuitSpec(site);
  if (!pit.boxes) return false;
  const u = site.flip * (x - site.cx);
  if (u < pit.boxes[0] || u > pit.boxes[1]) return false;
  const w = site.flip * (site.cy - y);
  const edge = oval.radius - oval.width / 2 - pit.offset - pit.width;
  return w >= edge && w < edge + pit.width / 2;
}

/** How far the banked turns stand up off the flat at a point on the map (0 off them): for drawing,
 *  so cars and the track's ribbon ride up the banking (render/cityScene.ts installs it). */
export function circuitLift(sites: CircuitSite[], x: number, y: number): number {
  for (const site of sites) {
    const o = circuitSpec(site).oval, [u, w] = toCircuit(site, x, y);
    if (Math.abs(u) > o.straight / 2 + o.radius + 20 || Math.abs(w) > o.radius + 20) continue;
    const ramp = site.ramp && rampHeight(site.ramp, x, y);
    if (ramp) return ramp;
    const h = ovalLift(o, o.bank, u, w);
    if (h) return h;
  }
  return 0;
}

/** The map rect of a rect in the circuit's frame. */
function rectOf(site: CircuitSite, u0: number, u1: number, w0: number, w1: number): Rect {
  const [ax, ay] = toWorld(site, u0, w0), [bx, by] = toWorld(site, u1, w1);
  return { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) };
}

/** A turned box from a to b (circuit frame), `t` thick, on the map. */
function band(site: CircuitSite, a: Pt, b: Pt, t: number, h: number, color: string): Obstacle {
  const [ax, ay] = toWorld(site, a[0], a[1]), [bx, by] = toWorld(site, b[0], b[1]);
  const l = Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2) || 1, ux = (bx - ax) / l, uy = (by - ay) / l;
  const cx = (ax + bx) / 2, cy = (ay + by) / 2, hx = (Math.abs(ux) * l) / 2 + (Math.abs(uy) * t) / 2, hy = (Math.abs(uy) * l) / 2 + (Math.abs(ux) * t) / 2;
  const rect = { x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy + hy };
  // Square to the map: a plain box.
  if (Math.abs(ux) < 1e-9 || Math.abs(uy) < 1e-9) return { rect, h, color, kind: 'wall' };
  return { rect, h, color, kind: 'wall', obb: { cx, cy, ux, uy, hl: l / 2, hw: t / 2 } };
}

/** Lays a circuit out on a reserved block for the service that takes it (into `sites`); false when
 *  none does or it doesn't fit (the plot stays open ground). */
export function circuitBlock(b: Builder, block: Block, area: Rect, reserve: number, sites: CircuitSite[]): boolean {
  const si = SERVICES.findIndex((s) => s.circuit?.reserve === RESERVES[reserve].id);
  const spec = SERVICES[si]?.circuit;
  if (!spec) return false;
  const cx = (area.x0 + area.x1) / 2, cy = (area.y0 + area.y1) / 2;
  const site: CircuitSite = { service: si, lot: -1, cx, cy, flip: MAP_H / 2 < cy ? 1 : -1, courses: courseLines(spec) };
  // Everything inside the plot, clear of its edge.
  const hu = rectW(area) / 2 - 6, hw = rectH(area) / 2 - 6, o = spec.oval;
  const outer = o.radius + o.width / 2 + spec.wall.gap + 1;
  if (o.straight / 2 + outer > hu || outer > hw) return false;
  if (site.courses.some((c) => c.pts.some(([u, w]) => Math.abs(u) + c.width / 2 > hu || Math.abs(w) + c.width / 2 > hw))) return false;
  // The race office's lot, its front on pit road's side: the service's (world/placegen.ts).
  const front = site.flip > 0 ? Dir.N : Dir.S, back = site.flip > 0 ? Dir.S : Dir.N;
  const of = spec.office, [ou, ow] = of.at, [osu, osw] = of.size;
  const lot = b.addLot(block, rectOf(site, ou - osu / 2 - 2, ou + osu / 2 + 2, ow - osw / 2 - 2, ow + osw / 2 + 2), 'building', front);
  lot.campus = si;
  const building: Building = { rect: rectOf(site, ou - osu / 2, ou + osu / 2, ow - osw / 2, ow + osw / 2), h: of.h, wall: of.wall, roof: of.roof, kind: 'block', windows: 0.5, lot: lot.id };
  lot.building = building;
  b.out.buildings.push(building);
  site.lot = lot.id;
  if (spec.reserve === 'speedway') site.ramp = { x: cx, y: cy + site.flip * 44 };
  sites.push(site);
  b.later(() => {
    // The closed buildings, each on a lot of its own (city.ts adds their buildings last), the
    // grandstands' seats stepping down to the track in front of theirs.
    for (const s of spec.buildings) {
      const [u, w] = s.at, [su, sw] = s.size, stand = s.kind === 'stand';
      // A stand: its back block a third of its depth, on the side away from the track.
      const toTrack = Math.abs(w) < o.radius ? (w > 0 ? 1 : -1) : (w > 0 ? -1 : 1);
      const bw = stand ? sw / 3 : sw, bwc = stand ? w - (toTrack * (sw - bw)) / 2 : w;
      const l = b.addLot(block, rectOf(site, u - su / 2, u + su / 2, bwc - bw / 2, bwc + bw / 2), 'building', toTrack > 0 ? front : back);
      l.campus = si;
      l.building = { rect: rectOf(site, u - su / 2, u + su / 2, bwc - bw / 2, bwc + bw / 2), h: s.h, wall: s.wall, roof: s.roof, kind: 'block', windows: stand ? 0.2 : 0.4, lot: l.id };
      if (stand) {
        const tiers = 8, rows = sw - bw, edge = w + (toTrack * sw) / 2;
        for (let k = 0; k < tiers; k++) {
          const near = edge - (toTrack * rows * k) / tiers, far = edge - (toTrack * rows * (k + 1)) / tiers;
          b.out.obstacles.push({ rect: rectOf(site, u - su / 2, u + su / 2, Math.min(near, far), Math.max(near, far)), h: 0.8 + (k * s.h * 0.7) / tiers, color: k % 2 ? spec.colors.accent : '#8d949a', kind: 'wall' });
        }
      }
    }
    // The rest of the plot: open ground under the speedway's name (so the map names it).
    const open = b.addLot(block, area, 'reserve', -1);
    open.reserve = reserve;
    open.name = SERVICES[si].name;
    b.out.obstacles.push(...circuitObstacles(site, spec));
  });
  return true;
}

/** What collides: the outer wall (as tall as the banking there, plus the wall's height), gaps
 *  left where courses leave; the pit wall; the pylon's base; tire barriers outside the corners. */
function circuitObstacles(site: CircuitSite, spec: CircuitSpec): Obstacle[] {
  const out: Obstacle[] = [], o = spec.oval, oval = ovalLine(o), n = oval.pts.length;
  const r = o.width / 2 + spec.wall.gap, span = 2;
  for (let i = 0; i < n; i += span) {
    const s = ((i + span / 2) * oval.length) / n;
    if (spec.gaps.some(([a, z]) => s >= a && s <= z)) continue;
    const off = (k: number): Pt => {
      const p = oval.pts[k % n], q = oval.pts[(k + 1) % n], dl = Math.sqrt((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2) || 1;
      // Out from a counterclockwise loop: the tangent turned clockwise.
      return [p[0] + ((q[1] - p[1]) / dl) * r, p[1] - ((q[0] - p[0]) / dl) * r];
    };
    const a = off(i), z = off(i + span), mu = (a[0] + z[0]) / 2;
    const h = o.straight / 2, bank = Math.max(0, Math.min(1, (Math.abs(mu) - (h - o.ease)) / o.ease));
    out.push(band(site, a, z, 0.8, spec.wall.h + o.width * o.bank * bank, spec.wall.color));
  }
  // The pit wall: between the track's inner edge and pit road, open at both ends.
  const pw = o.radius - o.width / 2 - spec.pit.offset / 2, run = spec.pit.run - 30;
  out.push({ rect: rectOf(site, -run, run, pw - 0.3, pw + 0.3), h: spec.pit.wall, color: spec.wall.color, kind: 'wall' });
  // The pylon's base.
  const [pu, pv] = spec.pylon.at, pb = spec.pylon.base / 2;
  out.push({ rect: rectOf(site, pu - pb, pu + pb, pv - pb, pv + pb), h: 3, color: spec.pylon.color, kind: 'wall' });
  // Tire barriers: outside each sharp corner of a road course, clear of every course.
  for (const c of spec.courses) for (const leg of c.legs) {
    if (!('via' in leg)) continue;
    for (let k = 1; k < leg.via.length - 1; k++) {
      const [A, P, B] = [leg.via[k - 1], leg.via[k], leg.via[k + 1]];
      const la = Math.sqrt((P[0] - A[0]) ** 2 + (P[1] - A[1]) ** 2) || 1, lb = Math.sqrt((B[0] - P[0]) ** 2 + (B[1] - P[1]) ** 2) || 1;
      const ax = (P[0] - A[0]) / la, ay = (P[1] - A[1]) / la, bx = (B[0] - P[0]) / lb, by = (B[1] - P[1]) / lb;
      if (1 - (ax * bx + ay * by) < spec.tires.turn) continue;
      // Away from the corner's inside: along the way in, less the way out.
      let ox = ax - bx, oy = ay - by;
      const ol = Math.sqrt(ox * ox + oy * oy) || 1;
      ox /= ol; oy /= ol;
      const d = c.width / 2 + 6, mx = P[0] + ox * d, my = P[1] + oy * d, len = Math.min(24, P[2] * 1.2);
      const a: Pt = [mx - (oy * len) / 2, my + (ox * len) / 2], z: Pt = [mx + (oy * len) / 2, my - (ox * len) / 2];
      if (!site.courses.every((q) => q.pts.every((p) => segDist(p, a, z) > q.width / 2 + 3))) continue;
      out.push(band(site, a, z, 1.4, 1.0, spec.tires.color));
    }
  }
  return out;
}

/** How far p is from the segment a-z. */
function segDist(p: Pt, a: Pt, z: Pt): number {
  const dx = z[0] - a[0], dy = z[1] - a[1], l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.sqrt((a[0] + dx * t - p[0]) ** 2 + (a[1] + dy * t - p[1]) ** 2);
}

/** The course nearest a point and how far along it (m from the start/finish line): for races. */
export function placeOn(line: CourseLine, u: number, w: number): { s: number; off: number } {
  let best = Infinity, k = 0;
  line.pts.forEach(([pu, pw], i) => { const d = (pu - u) ** 2 + (pw - w) ** 2; if (d < best) { best = d; k = i; } });
  return { s: k * STEP, off: Math.sqrt(best) };
}
