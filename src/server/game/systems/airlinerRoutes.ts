// Where an airport's airliners go (systems/airliners.ts flies them). In the airport's own frame: `u`
// across the runway toward the terminal, `t` along it. They land over one end of the runway, roll out
// to the far end's link, taxi back down the parallel taxiway against the landing direction to a stand
// (nose in); pushed back onto the taxiway facing the same way, they taxi on to the near end's link,
// line up and take off the way they landed. So everything on the taxiway moves one way.
import type { Airport, Stand } from '../../../shared/world/airportLots';

export type { Stand };

export interface Pt { x: number; y: number }

/** A route: a polyline with its length so far at each point; corners rounded when it's built. */
export class Path {
  readonly pts: Pt[];
  readonly at: number[];
  constructor(pts: Pt[], round = 0) {
    this.pts = round > 0 ? fillet(pts, round) : pts;
    this.at = [0];
    for (let i = 1; i < this.pts.length; i++) this.at.push(this.at[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].y - this.pts[i - 1].y));
  }
  get length(): number { return this.at[this.at.length - 1]; }
  /** Test the whole rounded path, including the straight between distant points. */
  within(p: Pt, radius: number): boolean {
    for (let i = 1; i < this.pts.length; i++) {
      const a = this.pts[i-1], b = this.pts[i];
      const dx = b.x-a.x, dy = b.y-a.y, x = p.x-a.x, y = p.y-a.y;
      const t = Math.max(0, Math.min(1, (x*dx+y*dy) / (dx*dx+dy*dy || 1)));
      if ((x-t*dx)**2 + (y-t*dy)**2 <= radius*radius) return true;
    }
    return false;
  }
  /** The point `s` m along, and the way it's heading there. */
  point(s: number): Pt & { heading: number } {
    const n = this.pts.length;
    if (n < 2) return { ...this.pts[0], heading: 0 };
    s = Math.max(0, Math.min(this.length, s));
    let i = 1;
    while (i < n - 1 && this.at[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i], seg = this.at[i] - this.at[i - 1] || 1, k = (s - this.at[i - 1]) / seg;
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, heading: Math.atan2(b.y - a.y, b.x - a.x) };
  }
}

/** Rounds each corner into an arc of radius up to `r` (less where the legs are short). */
function fillet(pts: Pt[], r: number): Pt[] {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], c = pts[i], d = pts[i + 1];
    const l1 = Math.hypot(c.x - a.x, c.y - a.y), l2 = Math.hypot(d.x - c.x, d.y - c.y);
    const u1 = { x: (c.x - a.x) / l1, y: (c.y - a.y) / l1 }, u2 = { x: (d.x - c.x) / l2, y: (d.y - c.y) / l2 };
    const turn = Math.acos(Math.max(-1, Math.min(1, u1.x * u2.x + u1.y * u2.y)));
    if (turn < 0.05 || !l1 || !l2) { out.push(c); continue; }
    // How far back from the corner the arc starts, for radius r (and no further than half a leg).
    const back = Math.min(r * Math.tan(turn / 2), l1 / 2, l2 / 2);
    const p0 = { x: c.x - u1.x * back, y: c.y - u1.y * back }, p1 = { x: c.x + u2.x * back, y: c.y + u2.y * back };
    const steps = Math.max(2, Math.ceil(turn / 0.15));
    for (let k = 0; k <= steps; k++) {
      // A quadratic through the corner: close enough to an arc, and tangent at both ends.
      const t = k / steps, m = 1 - t;
      out.push({ x: m * m * p0.x + 2 * m * t * c.x + t * t * p1.x, y: m * m * p0.y + 2 * m * t * c.y + t * t * p1.y });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** The airport's frame: unit vectors across (to the terminal) and along (from the sea end), and the
 *  runway's, the taxiway's and the apron's service road's `u`. */
export interface Frame {
  A: Pt; L: Pt;
  uRunway: number; uTaxi: number; uService: number;
  /** The links between the runway and the taxiway, by their `t`. */
  links: number[];
  pt: (u: number, t: number) => Pt;
  u: (p: Pt) => number; t: (p: Pt) => number;
}

export function airportFrame(ap: Airport): Frame {
  const s = ap.stands[0];
  const A = { x: Math.cos(s.angle), y: Math.sin(s.angle) }, L = { x: ap.ends[0].fx, y: ap.ends[0].fy };
  const u = (p: Pt) => p.x * A.x + p.y * A.y, t = (p: Pt) => p.x * L.x + p.y * L.y;
  const mid = (r: { x0: number; y0: number; x1: number; y1: number }) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
  const span = (r: { x0: number; y0: number; x1: number; y1: number }) => [u({ x: r.x0, y: r.y0 }), u({ x: r.x1, y: r.y1 })];
  const taxi = ap.taxiways[0], [ua, ub] = span(taxi);
  return {
    A, L,
    uRunway: u(ap.ends[0]), uTaxi: u(mid(taxi)), uService: Math.max(ua, ub) + 9,
    links: ap.taxiways.slice(1).map((r) => t(mid(r))),
    pt: (uu, tt) => ({ x: A.x * uu + L.x * tt, y: A.y * uu + L.y * tt }),
    u, t,
  };
}

/** A runway end to land over: its threshold, the way you land (unit), and the runway's far end. */
export interface Landing { end: number; T: Pt; F: Pt; far: Pt }

export function landing(ap: Airport, end: number): Landing {
  const e = ap.ends[end], o = ap.ends[1 - end];
  return { end, T: { x: e.x, y: e.y }, F: { x: e.fx, y: e.fy }, far: { x: o.x, y: o.y } };
}

/** How far past the threshold they touch down (m); how high the glide path is there. */
export const TOUCHDOWN = 90;
/** The flare: over its last this many m the glide rounds out to level at touchdown. */
const FLARE = 90;

/** The glide path's height `d` m short of touchdown, at `glide` degrees. */
export function glideAlt(d: number, glide: number): number {
  const k = Math.tan((glide * Math.PI) / 180);
  return d >= FLARE ? k * (d - FLARE / 2) : (k * d * d) / (2 * FLARE);
}

/** The link nearest each end of the runway, by `t` along it from the landing threshold. */
function linkNear(fr: Frame, at: Pt): number {
  const ta = fr.t(at);
  return fr.links.reduce((best, l) => (Math.abs(l - ta) < Math.abs(best - ta) ? l : best), fr.links[0]);
}

/** How far short of the far link the rollout hands over to the taxi in (its turn off is in that). */
const TURN_OFF = 50;

/** The approach and the rollout, `out` m out from touchdown: straight in along the landing line to
 *  just short of the far link. Touchdown is `out` m along it. */
export function approachPath(fr: Frame, ld: Landing, out: number): Path {
  const start = { x: ld.T.x - ld.F.x * (out - TOUCHDOWN), y: ld.T.y - ld.F.y * (out - TOUCHDOWN) };
  const exit = fr.pt(fr.uRunway, linkNear(fr, ld.far));
  return new Path([start, { x: exit.x - ld.F.x * TURN_OFF, y: exit.y - ld.F.y * TURN_OFF }]);
}

/** Off the runway by the far link, back down the taxiway and nose in to the stand at `centre`. */
export function taxiInPath(fr: Frame, ld: Landing, centre: Pt): Path {
  const exitT = linkNear(fr, ld.far), st = fr.t(centre), exit = fr.pt(fr.uRunway, exitT);
  return new Path([{ x: exit.x - ld.F.x * TURN_OFF, y: exit.y - ld.F.y * TURN_OFF }, exit, fr.pt(fr.uTaxi, exitT), fr.pt(fr.uTaxi, st), centre], 22);
}

/** Pushed back tail first out onto the taxiway, swung to face down it (against the landing way). */
export function pushbackPath(fr: Frame, ld: Landing, centre: Pt): Path {
  // Down the taxiway is -F; the tail goes the other way, +F, as the nose comes round to face -F.
  const st = fr.t(centre), sign = Math.sign(ld.F.x * fr.L.x + ld.F.y * fr.L.y);
  return new Path([centre, fr.pt(fr.uTaxi, st), fr.pt(fr.uTaxi, st + sign * 30)], 24);
}

/** From where the pushback left it, down the taxiway to the near link and onto the runway, lined up
 *  at the threshold; then the take-off roll and the climb out `out` m past the far end. */
export function taxiOutPath(fr: Frame, ld: Landing, from: Pt): Path {
  const linkT = linkNear(fr, ld.T);
  const line = fr.pt(fr.uRunway, linkT);
  return new Path([from, fr.pt(fr.uTaxi, linkT), line, { x: line.x + ld.F.x * 25, y: line.y + ld.F.y * 25 }], 20);
}

export function departurePath(fr: Frame, ld: Landing, from: Pt, out: number): Path {
  return new Path([from, { x: ld.far.x + ld.F.x * out, y: ld.far.y + ld.F.y * out }]);
}

/** A stand's parking spot for an aircraft `length` long: its middle, the nose at the stand. */
export const parkCentre = (stand: Stand, length: number): Pt =>
  ({ x: stand.x - Math.cos(stand.angle) * length / 2, y: stand.y - Math.sin(stand.angle) * length / 2 });
