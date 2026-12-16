// Snow on the streets, and what it does to a vehicle's grip (sim/physics.ts stepVehicle). The server
// keeps how deep it lies on each street (server systems/roadSnow.ts) and sends the numbers
// (snapshot `sn`); the client keeps the same RoadSnow, so the driver's prediction slides just as
// the server does, and the renderer can draw it. Nothing here but the numbers sent.
//
// A street's value is its depth in half inches (up to 6 inches: traffic packs and pushes the rest
// aside onto the curbs) and PACKED once a plow has been along. Off the road (curbs, lots, parks)
// it's the ground's, which drifts up to 3 feet. A surface code, what physics reads, is a depth (up
// to 9 inches counts), PACKED, how wet the road is from rain (0..3) and how much use the street
// gets (USE_*: a busy road's traffic and salt keep it better than a quiet street or an alley).
//   A plow clears the snow under its blade, not the whole street: each street is split across its
// width into STRIP-wide strips, and a blade's run down it is a cut, those strips between two
// points along it (`cuts`); a street's cuts hold their own depth (`cut`: thinner, packed) while the
// rest of it keeps the street's.
import { clamp } from '../math';
import type { VehicleSpec } from '../packs/types';
import type { CityMap } from '../world/city';
import { LANE_W, type Segment } from '../world/cityTypes';

/** A street's strips (m wide), across it from one curb (32 strips: up to 16 m of street). */
export const STRIP = 0.5, STRIPS = 32;
const axisOf = (s: Segment) => ({ ux: s.ux ?? (s.axis === 'h' ? 1 : 0), uy: s.uy ?? (s.axis === 'v' ? 1 : 0) });
/** How far (x, y) is across street `s` from its middle line (m, signed: the shader's the same)... */
export function offsetOn(s: Segment, x: number, y: number): number {
  const { ux, uy } = axisOf(s);
  return (x - s.x0) * uy - (y - s.y0) * ux;
}
/** ...and along it from its start (m). */
export function alongOn(s: Segment, x: number, y: number): number {
  const { ux, uy } = axisOf(s);
  return (x - s.x0) * ux + (y - s.y0) * uy;
}
/** A street's cuts at most (a plow's run each way down each lane of a main road, and some to spare). */
export const MAX_CUTS = 8;
/** The strip at `offset` across street `s` (-1 off its edges). */
export function stripAt(s: Segment, offset: number): number {
  const k = Math.floor((offset + s.width / 2) / STRIP);
  return k >= 0 && k < STRIPS && k * STRIP < s.width ? k : -1;
}
/** The strips whose middles lie between offsets `lo` and `hi` across street `s` (a mask). */
export function stripsBetween(s: Segment, lo: number, hi: number): number {
  let m = 0;
  for (let k = 0; k < STRIPS && k * STRIP < s.width; k++) {
    const o = (k + 0.5) * STRIP - s.width / 2;
    if (o >= lo && o <= hi) m |= 1 << k;
  }
  return m >>> 0;
}
/** A street with cuts sends them after its value (the wire's flag). */
const CUT_FLAG = 256;
/** Is strip `k`, `along` (m) down the street, in one of these cuts? */
export function inCut(cuts: number[], k: number, along: number): boolean {
  if (k < 0) return false;
  for (let c = 0; c < cuts.length; c += 3) if ((cuts[c] >>> k) & 1 && along >= cuts[c + 1] && along <= cuts[c + 2]) return true;
  return false;
}

/** Depths are counted in half inches. */
export const SNOW_STEP_IN = 0.5;
/** A street holds up to 6 inches... */
export const ROAD_CAP = 12;
/** ...the ground off it up to 3 feet. */
export const GROUND_CAP = 72;
/** Off the road, deeper than this (9 inches) drives no worse. */
const DEEPEST = 18;
/** A plow has been along: a thin packed layer, which holds better than fresh snow. */
export const PACKED = 32;
const DEPTH = 31;
const WET_SHIFT = 6;
export const USE_SHIFT = 8;

/** How much use a street gets (server systems/roadUse.ts: its class and the traffic that actually
 *  drives it), and so how hard the weather hits it: an ordinary street, a busy one (main roads,
 *  avenues), a quiet one (residential, little traffic), a back alley. */
export const USE_ORDINARY = 0, USE_BUSY = 1, USE_QUIET = 2, USE_ALLEY = 3;
/** The weather's slickness on a street, by its use: less on a busy road, more on a quiet one. */
const USE_SLICK = [1, 0.7, 1.2, 1.35];

/** The snow lying in the city, as the server sends it. */
export class RoadSnow {
  /** Each street's (by segment id): depth in half inches, | PACKED. */
  seg: Uint8Array;
  /** Each street's use (USE_*), sent with its snow. */
  use: Uint8Array;
  /** Each street's cuts, three numbers each: the strips (a bit a strip: stripAt), from and to
   *  along it (m); and the snow on them (as `seg`). */
  cuts: number[][];
  cut: Uint8Array;
  /** Off the road: half inches. */
  ground = 0;
  /** How wet the roads are from rain, 0..3. */
  wet = 0;
  /** `any`, kept up by `read` and the server's tick, so `at` costs nothing on a dry day. */
  live = false;
  /** Last ground depth received from the server, in inches. A dry snapshot still counts. */
  receivedGroundIn: number | null = null;
  constructor(segments: number) {
    this.seg = new Uint8Array(segments); this.use = new Uint8Array(segments);
    this.cuts = Array.from({ length: segments }, () => []); this.cut = new Uint8Array(segments);
  }

  /** Anything on the roads at all (else everything drives as it always has). */
  get any(): boolean { return this.ground > 0 || this.wet > 0 || this.seg.some((v) => v > 0); }

  /** The surface code under (x, y): its street's snow and use (a plowed strip's own), or off the
   *  road the ground's. In the driving lanes traffic has worn it to slush tracks (three quarters of
   *  the depth); the parking lanes and the gutters keep it all. A dry, bare street: 0. */
  at(map: CityMap, x: number, y: number): number {
    if (!this.live) return 0;
    const wet = this.wet << WET_SHIFT;
    if (!map.onRoad(x, y)) return Math.min(this.ground, DEEPEST) | wet;
    const s = map.nearestSegment(x, y).seg, o = offsetOn(s, x, y);
    const v = this.cuts[s.id].length && inCut(this.cuts[s.id], stripAt(s, o), alongOn(s, x, y)) ? this.cut[s.id] : this.seg[s.id];
    const depth = Math.abs(o) < s.lanes * LANE_W ? ((v & DEPTH) * 3 + 2) >> 2 : v & DEPTH;
    return depth || wet ? depth | (v & PACKED) | wet | (this.use[s.id] << USE_SHIFT) : 0;
  }

  /** For a snapshot: [ground, wet, 1, every street...] in full, or [ground, wet, 0, then id and
   *  street for each in `changed`]. A street is its snow | its use << 6, and with cuts
   *  (| CUT_FLAG) then their snow, how many, and each one's strips, from and to (decimeters). */
  wire(changed?: number[]): number[] {
    const out = [this.ground, this.wet, changed ? 0 : 1];
    const put = (i: number) => {
      const c = this.cuts[i];
      out.push(this.seg[i] | (this.use[i] << 6) | (c.length ? CUT_FLAG : 0));
      if (!c.length) return;
      out.push(this.cut[i], c.length / 3);
      for (let k = 0; k < c.length; k += 3) out.push(c[k], Math.floor(c[k + 1] * 10), Math.ceil(c[k + 2] * 10));
    };
    if (changed) for (const id of changed) { out.push(id); put(id); }
    else for (let i = 0; i < this.seg.length; i++) put(i);
    return out;
  }

  /** A snapshot's `sn` (wire). */
  read(sn: number[]): void {
    this.ground = sn[0]; this.wet = sn[1];
    this.receivedGroundIn = this.ground * SNOW_STEP_IN;
    let n = 3;
    const take = (i: number) => {
      const v = sn[n++] ?? 0, cuts: number[] = [];
      let cut = 0;
      if (v & CUT_FLAG) {
        cut = sn[n++];
        for (let k = sn[n++]; k > 0; k--) { cuts.push(sn[n], sn[n + 1] / 10, sn[n + 2] / 10); n += 3; }
      }
      if (i >= this.seg.length) return;
      this.seg[i] = v & 63; this.use[i] = (v >> 6) & 3; this.cut[i] = cut; this.cuts[i] = cuts;
    };
    if (sn[2]) for (let i = 0; i < this.seg.length; i++) take(i);
    else while (n + 1 < sn.length) take(sn[n++]);
    this.live = this.any;
  }
}

/** A surface code's depth (inches), whether it's packed, how wet and the street's use. */
export const snowDepthIn = (code: number): number => (code & DEPTH) * SNOW_STEP_IN;
export const isPacked = (code: number): boolean => (code & PACKED) !== 0;
export const wetOf = (code: number): number => (code >> WET_SHIFT) & 3;
export const useOf = (code: number): number => (code >> USE_SHIFT) & 3;

/** Slickness per step of wetness (0..3): soaked, a little slippery, and you notice it. */
const WET_SLICK = 0.09;

/** How bad a surface is for an ordinary car: 0 dry, about 1.15 on six inches of fresh snow on an
 *  ordinary street, up to 1.7 in the drifts off the road. A dusting barely matters; packed snow
 *  holds better than fresh (and the slush tracks, shallower, better than the parking lane); a
 *  soaked road takes a little off. A busy road feels less of it all, a quiet one or an alley more. */
export function slickness(code: number): number {
  const d = snowDepthIn(code);
  let s = d <= 0.5 ? d * 0.12 : 0.06 + ((d - 0.5) / 5.5) * 1.09;
  if (isPacked(code)) s *= 0.6;
  return (s + wetOf(code) * WET_SLICK) * USE_SLICK[useOf(code)];
}

/** What slickness `s` (for this vehicle) leaves of its tires' hold, its brakes, its pull, its top
 *  speed and its steering, and how much more the rear steps out as it turns. Slippery, never
 *  hopeless: the floors keep a car drivable in the worst of it. */
export function snowEffect(s: number) {
  return {
    grip: Math.max(0.28, 1 - 0.6 * s),
    brake: Math.max(0.25, 1 - 0.62 * s),
    accel: Math.max(0.4, 1 - 0.42 * s),
    speed: Math.max(0.65, 1 - 0.18 * s),
    turn: Math.max(0.6, 1 - 0.22 * s),
    lateral: Math.max(0.3, 1 - 0.58 * s),
    turnIn: 0.28 * Math.min(s, 1.2),
  };
}

const rolls = (spec: VehicleSpec) => spec.movement === 'wheels' || spec.movement === 'bike' || spec.movement === 'tracks';
/** Slickness as this vehicle feels it: a 4x4 or a heavy truck less, a bike more (VehicleSpec.traction). */
export const slicknessFor = (spec: VehicleSpec, code: number): number => rolls(spec) && !spec.gaits ? slickness(code) / (spec.traction ?? 1) : 0;

/** How hard it can corner on this surface (m/s² sideways) before it slides wide: on a dry road
 *  there's no such limit (a car goes where it points, the GTA2 way); in six inches of fresh snow
 *  about a fifth of what it asks of a dry road at speed. */
export function cornerLimit(spec: VehicleSpec, code: number): number {
  const s = slicknessFor(spec, code);
  return s <= 0.02 ? Infinity : CORNER_DRY * Math.max(0.15, 1 - 0.75 * s);
}
const CORNER_DRY = 40;

/** The spec it drives with on this surface (cached per spec and code). */
const cache = new Map<VehicleSpec, Map<number, VehicleSpec>>();
export function snowSpec(spec: VehicleSpec, code: number): VehicleSpec {
  if (!code || !rolls(spec) || spec.gaits) return spec;
  let m = cache.get(spec);
  if (!m) cache.set(spec, (m = new Map()));
  let out = m.get(code);
  if (!out) {
    const e = snowEffect(slicknessFor(spec, code));
    out = { ...spec,
      grip: spec.grip * e.grip, brake: spec.brake * e.brake, accel: spec.accel * e.accel,
      maxSpeed: spec.maxSpeed * e.speed, turnRate: spec.turnRate * e.turn,
      turnIn: clamp((spec.turnIn ?? 0.15) + e.turnIn, 0, 0.75),
      ...(spec.maxLateral ? { maxLateral: spec.maxLateral * e.lateral } : {}) };
    m.set(code, out);
  }
  return out;
}

/** How a careful driver (traffic) takes this surface: a share of their usual speed, and of the
 *  braking they plan on. */
export function snowCaution(spec: VehicleSpec, code: number): { speed: number; brake: number } {
  if (!code) return NO_CAUTION;
  const s = slicknessFor(spec, code);
  if (s <= 0.02) return NO_CAUTION;
  const e = snowEffect(s);
  return { speed: Math.max(0.5, 1 - 0.38 * s), brake: e.brake * 0.9 };
}
const NO_CAUTION = { speed: 1, brake: 1 };
