// The clipped hedges round a modern town's yards: where they stand (cut into lengths of a couple of
// meters, each flattened on its own), how flattened each is, and what they do to whoever goes into
// them (packs HEDGE). On foot you push through slowly; a vehicle slows in one, or breaks
// straight through a length when it's going fast and keeps some momentum. The server says how
// flattened each length is; worked out from the city alone otherwise, so the server, the client's
// prediction and the drawing agree. Shared physics: pure, apart from `flat` the server sets.
import { clamp } from '../math';
import { HEDGE, type VehicleSpec, ZONES } from '../packs';
import { Rng } from '../rng';
import type { Body } from '../sim/physics';
import type { City, Lot } from './cityTypes';
import { obbVsAabb } from './shapes';
import { WORLD } from './worldSpec';

export const STUBBLE = .22;

type R = { x0: number; y0: number; x1: number; y1: number };

/** One length of hedge: its footprint, height (m), green (× the hedge color) and how far its
 *  thickness strays (m, drawn only), and whether it runs along x. */
export interface Hedge extends R { h: number; shade: number; jit: number; along: boolean }

/** A length is cut every this far or so (m), as the hedge is drawn. */
const LENGTH = 2.6;
/** A hedge this tall (m) is the one the packs' numbers are for. */
const REF_H = 1.25;
/** Flattened past this share, a length is no longer in anyone's way. */
const GONE = 0.98;
const CELL = 16;

/** The hedges round a yard: along its sides and back, the front left open (the path and the drive
 *  come in there). Each is a run along one edge, `t` thick, inset from the lot line. None where the
 *  zone leaves its yards open (ZoneSpec.lot.yard). */
export function yardHedges(lot: Lot): R[] {
  if (ZONES[lot.zone]?.lot.yard?.hedges === false) return [];
  const r = lot.courtYard ?? lot.rect, t = 0.6, out: R[] = [];
  const n: R = { x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y0 + t }, s: R = { x0: r.x0, x1: r.x1, y0: r.y1 - t, y1: r.y1 };
  const w: R = { x0: r.x0, x1: r.x0 + t, y0: r.y0 + t, y1: r.y1 - t }, e: R = { x0: r.x1 - t, x1: r.x1, y0: r.y0 + t, y1: r.y1 - t };
  // The front's edge stays open; the sides run on to the front corners.
  if (lot.front !== 0) out.push(n);
  if (lot.front !== 2) out.push(s);
  if (!lot.courtYard && lot.front !== 3) out.push(lot.front === 0 ? { ...w, y0: r.y0 } : lot.front === 2 ? { ...w, y1: r.y1 } : w);
  if (!lot.courtYard && lot.front !== 1) out.push(lot.front === 0 ? { ...e, y0: r.y0 } : lot.front === 2 ? { ...e, y1: r.y1 } : e);
  return out;
}

/** Whether a lot has hedges round its yard: a house's, in a modern town. */
export const hedged = (lot: Lot | undefined): lot is Lot => !!lot && lot.use === 'yard' && lot.building?.kind === 'house' && WORLD.modern;

/** One yard's lengths of hedge, a little different in height and green (seeded by the lot, as they
 *  were always drawn). */
function lengths(lot: Lot): Hedge[] {
  const rng = new Rng(lot.id * 977 + 13), tall = rng.range(1.0, 1.5), out: Hedge[] = [];
  for (const h of yardHedges(lot)) {
    const along = h.x1 - h.x0 >= h.y1 - h.y0, len = along ? h.x1 - h.x0 : h.y1 - h.y0;
    const n = Math.max(1, Math.round(len / LENGTH)), seg = len / n;
    for (let k = 0; k < n; k++) {
      const a = (along ? h.x0 : h.y0) + seg * k, b = a + seg;
      const height = tall + rng.range(-0.08, 0.08), shade = rng.range(0.85, 1.1), jit = rng.range(-0.05, 0.05);
      out.push(along ? { x0: a, x1: b, y0: h.y0, y1: h.y1, h: height, shade, jit, along } : { x0: h.x0, x1: h.x1, y0: a, y1: b, h: height, shade, jit, along });
    }
  }
  return out;
}

/** What a vehicle did to a length it met: broke through it, or pushed on into it `m` meters. */
export type HedgeHit = { i: number; broke: true } | { i: number; broke: false; m: number };

export class Hedges {
  /** Every length of hedge in the city (drawn whether or not the universe makes them in the way). */
  readonly list: Hedge[] = [];
  /** How flattened each length is: 0 standing, 1 flat (the server's word; the client mirrors it). */
  readonly flat: Float32Array;
  private cells = new Map<number, number[]>();

  constructor(city: City) {
    for (const lot of city.lots) if (hedged(lot)) this.list.push(...lengths(lot));
    this.flat = new Float32Array(this.list.length);
    // Only hedges that are in the way go in the grid: elsewhere every query finds nothing.
    if (!HEDGE.on) return;
    this.list.forEach((h, i) => {
      for (let j = Math.floor(h.y0 / CELL); j <= Math.floor(h.y1 / CELL); j++)
        for (let k = Math.floor(h.x0 / CELL); k <= Math.floor(h.x1 / CELL); k++) {
          const key = j * 4096 + k, arr = this.cells.get(key);
          if (arr) arr.push(i); else this.cells.set(key, [i]);
        }
    });
  }

  /** Calls `fn` once with each length still standing whose box overlaps the rect. */
  near(x0: number, y0: number, x1: number, y1: number, fn: (i: number) => void): void {
    if (!this.cells.size) return;
    const left = Math.floor(x0 / CELL), right = Math.floor(x1 / CELL);
    const top = Math.floor(y0 / CELL), bottom = Math.floor(y1 / CELL);
    const multi = left !== right || top !== bottom;
    if (multi) this.seen.clear();
    for (let j = top; j <= bottom; j++) for (let k = left; k <= right; k++) {
      const cell = this.cells.get(j * 4096 + k);
      if (!cell) continue;
      for (const i of cell) {
        if (this.flat[i] >= GONE) continue;
        const h = this.list[i];
        if (h.x1 < x0 || h.x0 > x1 || h.y1 < y0 || h.y0 > y1) continue;
        if (multi) {
          if (this.seen.has(i)) continue;
          this.seen.add(i);
        }
        fn(i);
      }
    }
  }
  private seen = new Set<number>();

  /** How thick the hedge is where a circle stands: 0 none, 1 a full one (the thickest it touches). */
  densityAt(x: number, y: number, r: number): number {
    // Taking the maximum is idempotent. A hedge straddling two cells can be
    // visited twice without allocating a visitor or clearing the query set.
    if (!this.cells.size) return 0;
    const right = Math.floor((x + r) / CELL), bottom = Math.floor((y + r) / CELL);
    let d = 0;
    for (let j = Math.floor((y - r) / CELL); j <= bottom; j++) {
      for (let k = Math.floor((x - r) / CELL); k <= right; k++) {
        const cell = this.cells.get(j * 4096 + k);
        if (!cell) continue;
        for (const i of cell) {
          if (this.flat[i] >= GONE) continue;
          const h = this.list[i];
          const cx = clamp(x, h.x0, h.x1), cy = clamp(y, h.y0, h.y1);
          if ((x - cx) ** 2 + (y - cy) ** 2 < r * r) {
            d = Math.max(d, 1 - this.flat[i]);
            if (d === 1) return d;
          }
        }
      }
    }
    return d;
  }

  /** The pace a walker keeps at (x, y): 1 clear, the packs' footPace in a full hedge. */
  footPace(x: number, y: number, r: number): number {
    const d = this.densityAt(x, y, r);
    return d ? 1 - (1 - HEDGE.footPace) * d : 1;
  }

  /** How hard a hedge holds this vehicle up: 1 for an ordinary car, more for a light one (a bike),
   *  less for a heavy one. */
  static weight(spec: VehicleSpec): number { return clamp(HEDGE.refMass / spec.mass, HEDGE.heavy, HEDGE.light); }

  /** A vehicle `dt` seconds on meets the lengths it's touching: fast enough, it breaks through
   *  (flattening them here and now) and keeps the packs' `keep` of its speed (less for a light one);
   *  slower, the hedge drags at it, harder the faster it goes. `hit` hears of each. */
  meet(b: Body, spec: VehicleSpec, dt: number, hit?: (h: HedgeHit) => void, commit=true): void {
    const speed = Math.hypot(b.vx, b.vy);
    if (speed < 0.05 || !this.cells.size) return;
    const hl = spec.length / 2, hw = spec.width / 2, c = Math.cos(b.angle), s = Math.sin(b.angle);
    const ex = Math.abs(c) * hl + Math.abs(s) * hw, ey = Math.abs(s) * hl + Math.abs(c) * hw;
    const k = Hedges.weight(spec);
    let thick = 0, broke = false;
    this.near(b.x - ex, b.y - ey, b.x + ex, b.y + ey, (i) => {
      const h = this.list[i];
      if (b.alt>=h.h*(1-(1-STUBBLE)*this.flat[i])) return;
      if (!obbVsAabb(b.x, b.y, c, s, hl, hw, h)) return;
      if (speed >= HEDGE.breakSpeed) {
        if (commit) this.flat[i] = 1;
        broke = true;
        hit?.({ i, broke: true });
        return;
      }
      thick = Math.max(thick, (1 - this.flat[i]) * Math.min(1.4, h.h / REF_H));
      hit?.({ i, broke: false, m: speed * dt });
    });
    let keep = broke ? HEDGE.keep ** k : 1;
    if (thick > 0) keep *= Math.exp(-HEDGE.drag * thick * k * (1 + speed / HEDGE.dragSpeed) * dt);
    if (keep < 1) { b.vx *= keep; b.vy *= keep; b.av *= keep; }
  }

  /** How much a vehicle pushing `m` meters on into a length flattens it. */
  static wear(spec: VehicleSpec, m: number): number { return (m * HEDGE.wearPerMeter) / Hedges.weight(spec); }

  /** What breaking through a length does to a car (hit points: little, a hedge is soft). */
  damage(i: number): number { return HEDGE.carDamage * (this.list[i].h / REF_H); }
}
