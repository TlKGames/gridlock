import { trailerCentre } from '../../../shared/sim/physics';
import { REGIONS } from '../../../shared/regions';
// How deep the snow lies on each street (shared/sim/snow.ts RoadSnow), which drives grip for
// everyone (sim/physics.ts) and is drawn by the client. It builds while it snows (a blizzard
// fastest, and it drifts deeper off the road), up to 6 inches on a street and 3 feet off it, and
// stays on frozen ground between storms. It melts in milder months, faster on a street (traffic
// and salt) and faster still in the rain. Each street fills a little faster or slower than the
// next (shelter, traffic), so the numbers change a few streets at a time; a snapshot sends only
// the streets that changed (snapshot.ts snowWire). Rain leaves the roads wet for a while. A busy
// road gets less of it and loses it sooner than a quiet street or an alley (systems/roadUse.ts).
//   A plow's blade cuts its strip down to a thin packed layer (plowStrips: the street's cuts), which
// fills in again as it snows; once it's as deep as the rest of the street the cuts are gone.
import { coldOf, dateOf } from '../../../shared/calendar';
import { RULES } from '../../../shared/packs';
import { GROUND_CAP, MAX_CUTS, PACKED, ROAD_CAP, RoadSnow, SNOW_STEP_IN, stripsBetween } from '../../../shared/sim/snow';
import { LANE_W, type Segment } from '../../../shared/world/cityTypes';
import { climateOf, freezes, type Sky, skyOf } from '../../../shared/world/weather';
import type { Player, Vehicle } from '../entities';
import type { World } from '../world';
import { countUse, type RoadUse, roadUse } from './roadUse';

/** The streets are looked at this often (real seconds). */
const EVERY = 1;
/** Plowed strips go out this often between the looks (real s: more than two snapshots apart). */
const PLOWED_EVERY = 0.2;
/** Snow falling, inches a game hour, at a blizzard's (sky.snow 1); a steady snow (0.55) about 1.5. */
const FALL = 3.5;
/** A blizzard's wind piles it this much deeper off the road. */
const DRIFT = 0.6;
/** Melting, inches a game hour: at midwinter on a street (traffic, salt) and off it... */
const MELT_ROAD = 0.45, MELT_GROUND = 0.25;
/** ...and this much more in the warmest month, and in the rain (at sky.rain 1). */
const MELT_WARM = 4, MELT_RAIN = 1.5;
/** A wet road dries in about this many game hours once the rain stops. */
const DRY_H = 4;
/** How fast the snow builds on a street and how fast it melts off, by its use (USE_*: ordinary,
 *  busy, quiet, alley): traffic packs it and salt melts it on a busy road. */
const FILL_BY_USE = [1, 0.75, 1.1, 1.2], MELT_BY_USE = [1, 1.5, 0.85, 0.7];

export interface SnowState {
  field: RoadSnow;
  /** Each street's depth (half inches, unrounded); the field holds it rounded. */
  depth: Float32Array;
  /** Each street's plowed strips' depth (half inches, unrounded: field.cut, field.mask). */
  cutDepth: Float32Array;
  /** When the version was last bumped (real s): plowing goes out between the seconds' looks. */
  bumped: number;
  /** Off the road (half inches, unrounded), and how wet the roads are (0..1). */
  ground: number;
  wet: number;
  /** Bumped each time a number changed; `changed`: the streets that changed then, `globals`: the
   *  ground or the wet did too. */
  version: number;
  changed: number[];
  /** Streets plowed since the last look, to send with it. */
  plowed: number[];
  next: number;
  /** The traffic counted on each street, for its use (systems/roadUse.ts); set up on first use. */
  use?: RoadUse;
}

export const newSnow = (segments: number): SnowState =>
  ({ field: new RoadSnow(segments), depth: new Float32Array(segments), cutDepth: new Float32Array(segments), ground: 0, wet: 0, version: 0, bumped: 0, changed: [], plowed: [], next: 0 });

/** Restore the off-road depth only. Transient road conditions still start clear. */
export function restoreGroundSnow(s: SnowState, depth: number | undefined): void {
  if (depth === undefined || !Number.isFinite(depth) || depth <= 0) return;
  s.ground = Math.min(depth, GROUND_CAP);
  s.field.ground = Math.round(s.ground);
  s.field.live = s.field.any;
  s.version++; // Include the restored depth in the first snapshot.
}

/** What a plow leaves (half inches): a thin packed layer. Snow falling on it keeps the packed grip
 *  underneath until it's deeper than PACK_UNDER (half inches) on top. */
export const PLOWED = 1, PACK_UNDER = 4;
/** A cut this long (m) or less can still widen (systems/plowBlade.ts: a blade setting off). */
const NEW_CUT = 3;
const packedIf = (d: number) => Math.round(d) | (d > 0 && d <= PLOWED + PACK_UNDER ? PACKED : 0);

/** A blade down on street `i`, over its `strips` (shared/sim/snow.ts stripsBetween), from `from`
 *  to `to` along it (m): that much down to the packed layer. It carries on a cut it's running on
 *  (most of the same strips, and it's reached the end of it), or starts one. The street's cuts are
 *  one depth: a cut made earlier and filled in a little is scraped down again with it. */
export function plowStrips(w: World, i: number, strips: number, from: number, to: number): void {
  const s = w.snow, f = s.field, g = w.city.segs[i], len = lengthOf(g);
  const lo = Math.max(0, Math.floor(Math.min(from, to) * 10) / 10), hi = Math.min(len, Math.ceil(Math.max(from, to) * 10) / 10);
  if (!strips || hi <= lo || s.depth[i] <= PLOWED) return;
  const cuts = f.cuts[i];
  if (!cuts.length) s.cutDepth[i] = PLOWED;
  let c = -1;
  for (let k = 0; k < cuts.length; k += 3) {
    // (Onto strips it wasn't on, it starts a new cut, unless this one's only just begun: a blade
    // drifting across the street leaves a staggered band, not one wide one.)
    const widens = ((strips & ~cuts[k]) >>> 0) !== 0 && cuts[k + 2] - cuts[k + 1] > NEW_CUT;
    if (!widens && bits(cuts[k] & strips) * 2 >= bits(strips) && lo <= cuts[k + 2] + 1 && hi >= cuts[k + 1] - 1) { c = k; break; }
  }
  if (c < 0 && cuts.length >= MAX_CUTS * 3) c = 0; // (no more: it's added to the first)
  if (c < 0) cuts.push(strips, lo, hi);
  else {
    const m = (cuts[c] | strips) >>> 0, a = Math.min(cuts[c + 1], lo), b = Math.max(cuts[c + 2], hi);
    if (m === cuts[c] && a === cuts[c + 1] && b === cuts[c + 2] && s.cutDepth[i] <= PLOWED) return;
    cuts[c] = m; cuts[c + 1] = a; cuts[c + 2] = b;
  }
  s.cutDepth[i] = PLOWED;
  f.cut[i] = PLOWED | PACKED;
  if (!s.plowed.includes(i)) s.plowed.push(i);
}

/** Every driving lane of street `i` plowed end to end (a truck's work done out of sight:
 *  systems/roadCrew.ts). */
export function plowStreet(w: World, i: number): void {
  const g = w.city.segs[i];
  plowStrips(w, i, laneStrips(g).reduce((m, l) => (m | l) >>> 0, 0), 0, lengthOf(g));
}
const lengthOf = (g: Segment): number => Math.hypot(g.x1 - g.x0, g.y1 - g.y0);

/** Each street's driving lanes' strips, one mask a lane (both ways), worked out once. */
const lanesOf = new WeakMap<Segment, number[]>();
export function laneStrips(g: Segment): number[] {
  let l = lanesOf.get(g);
  if (!l) {
    l = [];
    for (let k = -g.lanes; k < g.lanes; k++) l.push(stripsBetween(g, k * LANE_W, (k + 1) * LANE_W));
    lanesOf.set(g, l);
  }
  return l;
}
/** A lane counts as plowed with this share of its strips done (a blade's narrower than a lane), and
 *  most of its length. */
const LANE_DONE = 0.7, LENGTH_DONE = 0.6;
const bits = (m: number) => { let n = 0; for (m >>>= 0; m; m = (m & (m - 1)) >>> 0) n++; return n; };
/** Is this lane (a laneStrips mask) of street `i` plowed? */
export function lanePlowed(w: World, i: number, lane: number): boolean {
  const cuts = w.snow.field.cuts[i], len = lengthOf(w.city.segs[i]);
  for (let c = 0; c < cuts.length; c += 3) {
    if (bits(cuts[c] & lane) >= LANE_DONE * bits(lane) && cuts[c + 2] - cuts[c + 1] >= LENGTH_DONE * len) return true;
  }
  return false;
}
/** The deepest snow in street `i`'s driving lanes (half inches): its own, or a plowed lane's. */
export function laneDepth(w: World, i: number): number {
  const g = w.city.segs[i], s = w.snow;
  let d = 0;
  for (const lane of laneStrips(g)) d = Math.max(d, lanePlowed(w, i, lane) ? s.cutDepth[i] : s.depth[i]);
  return d;
}

/** How open street `id` is, against the city's average: 0.6..1.4, the same every time. An open
 *  street fills faster, and a sheltered one melts slower. */
const exposure = (id: number): number => 0.6 + (((id * 2654435761) >>> 0) % 1000) / 1250;

const sky: Sky = { cloud: 0, rain: 0, storm: 0, fog: 0, snow: 0 };

/** Each tick: once a second, the snow builds or melts. */
export function tickRoadSnow(w: World): void {
  const s = w.snow;
  if (w.time < s.next) {
    // Strips just plowed go out now rather than with the second's look (a version a few snapshots
    // apart, so nobody misses one: snowWire), unless that look's about due.
    if (s.plowed.length && w.time - s.bumped >= PLOWED_EVERY && s.next - w.time > PLOWED_EVERY) {
      s.changed = s.plowed; s.plowed = []; s.version++; s.bumped = w.time;
    }
    return;
  }
  s.next = w.time + EVERY;
  s.bumped = w.time;
  const date = dateOf(w.calendarDay, w.gameMinutes, w.calendar);
  skyOf(w.weather.from, w.weather.to, w.weather.t, sky, REGIONS[w.settings.region].cold && freezes(date.season));
  const hours = (EVERY * RULES.gameMinutesPerSecond) / 60;
  const cold = REGIONS[w.settings.region].cold ? coldOf(date.yearT) : 0;
  const version = s.version;
  stepSnow(s, w, sky, cold, hours);
  // Streets whose use changed go out with this second's snow (one version, either way).
  const snowed = s.changed.length;
  countUse(w, s);
  if (s.changed.length > snowed && s.version === version) s.version++;
}

/** The snow after `hours` of game time under `sky`, `cold` (0 midsummer..1 midwinter): what's
 *  falling or melting, rounded into the field; the streets whose numbers moved go in `changed`. */
export function stepSnow(s: SnowState, w: Pick<World, 'city'> & Partial<Pick<World, 'map'>>, sky: Sky, cold: number, hours: number): void {
  const f = s.field, segs = w.city.segs;
  const falling = sky.snow > 0.05 ? FALL * sky.snow ** 1.4 * hours / SNOW_STEP_IN : 0;
  const warm = MELT_WARM * (1 - cold) ** 2, rain = MELT_RAIN * sky.rain;
  const meltRoad = falling ? 0 : (MELT_ROAD + warm + rain) * hours / SNOW_STEP_IN;
  // Seasonal cold follows the room calendar. Leave salted streets independent of the
  // freeze and ramp the ground thaw up over the first warm weeks. Rain always melts snow.
  const hold = climateOf().snowHoldCold;
  const thaw = hold === undefined ? 1 : Math.min(1, Math.max(0, (hold - cold) / 0.12));
  const meltGround = falling ? 0 : ((MELT_GROUND + warm) * thaw + rain) * hours / SNOW_STEP_IN;
  s.changed = s.plowed; s.plowed = [];
  roadUse(s, segs, w.map);
  let moved = false;
  for (let i = 0; i < segs.length; i++) {
    const was = s.depth[i];
    // A busy road's traffic packs it down and its salt melts it; a quiet street keeps more.
    const open = exposure(i), use = f.use[i];
    const by = falling * open * FILL_BY_USE[use] - meltRoad * (0.5 + open / 2) * MELT_BY_USE[use];
    const d = Math.min(ROAD_CAP, Math.max(0, was + by));
    if (f.cuts[i].length) {
      // Plowed strips fill in (or melt) alike; once they're as deep as the rest, they're the rest.
      const c = s.cutDepth[i] = Math.min(ROAD_CAP, Math.max(0, s.cutDepth[i] + by));
      const gone = c >= d - 0.5 || d <= 0;
      const cut = gone ? 0 : packedIf(c);
      if (gone || cut !== f.cut[i]) {
        if (gone) { f.cuts[i] = []; s.cutDepth[i] = 0; }
        f.cut[i] = cut;
        if (!s.changed.includes(i)) s.changed.push(i);
      }
    }
    if (d === was) continue;
    s.depth[i] = d;
    const v = Math.round(d) | (f.seg[i] & PACKED && d > 0 && d <= PLOWED + PACK_UNDER ? PACKED : 0);
    if (v !== f.seg[i]) { f.seg[i] = v; if (!s.changed.includes(i)) s.changed.push(i); }
  }
  s.ground = Math.min(GROUND_CAP, Math.max(0, s.ground + falling * (1 + DRIFT * sky.storm) - meltGround));
  const wetTo = sky.snow > 0.05 ? 0 : sky.rain;
  s.wet = wetTo > s.wet ? Math.min(wetTo, s.wet + hours * 3) : Math.max(wetTo, s.wet - hours / DRY_H);
  const ground = Math.round(s.ground), wet = Math.round(s.wet * 3);
  if (ground !== f.ground || wet !== f.wet) { f.ground = ground; f.wet = wet; moved = true; }
  if (moved || s.changed.length) { s.version++; f.live = f.any; }
}

/** Lays `inches` on every street (up to 6) and three times that off them (the `snow` cheat, and
 *  checks); returns what the streets got. */
export function setSnow(w: World, inches: number): number {
  const s = w.snow, f = s.field;
  const d = Math.min(ROAD_CAP, Math.round(inches / SNOW_STEP_IN));
  s.depth.fill(d); f.seg.fill(d); s.cutDepth.fill(0); f.cut.fill(0); f.cuts.forEach((c, i) => { if (c.length) f.cuts[i] = []; });
  s.ground = Math.min(GROUND_CAP, d * 3); f.ground = Math.round(s.ground);
  s.changed = []; s.plowed = []; s.version += 2; // everyone gets it all
  f.live = f.any;
  return d * SNOW_STEP_IN;
}

/** The surface code under vehicle `v` (kept on it for its driver's caution: ai/driving.ts); a car
 *  standing with no one driving it doesn't need to know. */
export function surfaceUnder(w: World, v: Vehicle, driven: boolean): number {
  const f = w.snow.field;
  const b = v.body;
  const at = v.spec.runners ? trailerCentre(b, v.spec, v.trailer) : b;
  return (v.surface = f.live && (driven || b.vx || b.vy) ? f.at(w.map, at.x, at.y) : 0);
}

/** For player `pl`'s snapshot: nothing if they've seen it all, the streets that just changed if
 *  they saw the last version, else everything (on joining, or after missing one). */
export function snowWire(w: World, pl: Player): number[] | undefined {
  const s = w.snow;
  if ((pl.snowSeen ?? 0) === s.version) return undefined;
  const all = pl.snowSeen !== s.version - 1;
  pl.snowSeen = s.version;
  return s.field.wire(all ? undefined : s.changed);
}
