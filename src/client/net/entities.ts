// Client entity store: snapshot buffers and interpolation at a delayed render time.
import { blendPose, rowPose, type CombatPose, PED_ALT } from '../../shared/sim/combatPose';
import { lerp, lerpAngle } from '../../shared/math';
import { ROAD_GRAVITY as GRAVITY } from '../../shared/world/practiceRamp';
import { EK, VF, INTERP_DELAY_MS, SNAP_EVERY, TICK_HZ } from '../../shared/protocol';

export interface Sample { t: number; d: number[] }

export interface ViewEntity {
  id: number;
  kind: number;
  samples: Sample[];
  // Interpolated state (filled by Interp.update)
  x: number; y: number; angle: number; alt: number; turret: number; trailer: number;
  vx: number; vy: number;
  data: number[];            // latest raw data
  contactDamage?:number; contactRoll?:number; contactPitch?:number;
  preview?: import('../../shared/sim/physics').Body;
  npcName?: string;
  pose?: CombatPose;
  /** A vehicle's people in their seats (server systems/occupants.ts): per seat ped (0: empty),
   *  archetype, resident. */
  occ?: number[];
  seen: number;              // snapshot serial when last present
  /** Last frame's interpolated place and speed, and the jump still being eased out (entities.ts place). */
  /** Time bias for vehicles close enough to interact with our predicted body. */
  leadMs?: number;
  raw?: { x: number; y: number; vx?: number; vy?: number; ex: number; ey: number };
}

/** The seat `pid` is in, from a vehicle's `occ` (undefined if they aren't in it). */
export function ownSeat(occ: number[] | undefined, pid: number): number | undefined {
  if (!occ) return undefined;
  for (let i = 0; i < occ.length; i += 3) if (occ[i] === pid) return i / 3;
  return undefined;
}

export class EntityStore {
  readonly all = new Map<number, ViewEntity>();
  private serial = 0;
  /** serverTime - clientTime (ms), as drawn: eased toward `clockAt` (measured off each snapshot)
   *  a few percent of real time at most, so the world's clock never steps back or skips ahead. */
  private offset = 0;
  private clockAt = 0;
  private offsetInit = false;
  renderTime = 0;

  /** How far behind the server (ms) everything's drawn: a snapshot interval plus the lateness
   *  most snapshots arrive within (measured), so the next one's nearly always here in time. */
  delay = INTERP_DELAY_MS;
  /** How late (ms) each recent snapshot arrived, against the fastest. */
  private late: number[] = [];
  private lastWall = 0;
  private newest = 0;

  ingest(st: number, list: number[][], kept: number[], names: [number, string][] = [], occ: number[][] = []): void {
    const now = performance.now();
    const off = st - now;
    if (!this.offsetInit) { this.offset = this.clockAt = off; this.offsetInit = true; }
    // Track the fastest-arriving snapshot (smallest delay) with slow upward drift.
    else this.clockAt = off > this.clockAt ? this.clockAt + (off - this.clockAt) * 0.1 : this.clockAt + (off - this.clockAt) * 0.02;
    // Jitter: how much later than the fastest this one came; the 95th percentile of the last ten
    // seconds or so sets the delay (a tab that was hidden doesn't count).
    if (now - this.lastWall < 1000) {
      this.late.push(Math.max(0, this.clockAt - off));
      if (this.late.length > LATE_WINDOW) this.late.shift();
    }
    this.lastWall = now;
    this.newest = st;
    this.serial++;
    for (const d of list) {
      const id = d[0];
      let e = this.all.get(id);
      if (!e || e.kind !== d[1]) {
        e = { id, kind: d[1], samples: [], x: 0, y: 0, angle: 0, alt: 0, turret: 0, trailer: 0, vx: 0, vy: 0, data: d, seen: 0 };
        this.all.set(id, e);
      }
      e.data = d;
      e.seen = this.serial;
      e.samples.push({ t: st, d });
      while (e.samples.length > 8 && (e.samples[1].t <= this.renderTime || e.samples.length > SAMPLES)) e.samples.shift();
    }
    // Unchanged entities: repeat their last state at this timestamp.
    for (const id of kept) {
      const e = this.all.get(id);
      if (!e) continue;
      e.seen = this.serial;
      e.samples.push({ t: st, d: e.data });
      while (e.samples.length > 8 && (e.samples[1].t <= this.renderTime || e.samples.length > SAMPLES)) e.samples.shift();
    }
    for (const [id, name] of names) {
      const e = this.all.get(id);
      if (e) e.npcName = name;
    }
    for (const row of occ) {
      const e = this.all.get(row[0]);
      if (e) e.occ = row.length > 1 ? row.slice(1) : undefined;
    }
    for (const [id, e] of this.all) if (e.seen !== this.serial) this.all.delete(id);
  }

  serverNow(): number {
    return performance.now() + this.offset;
  }

  /** `now`: the frame's time (requestAnimationFrame's, on the display's beat). */
  update(now = performance.now(), focus?: { x: number; y: number; vid: number; leadMs: number }): void {
    const elapsed = Math.max(0, now - this.lastUpdate);
    const dt = this.lastUpdate ? Math.min(EASE_MS, elapsed) / 1000 : 0;
    // Suppress lead changes for the first long frame only. A device running
    // consistently below 10 fps must still acquire and release nearby traffic.
    const resumed = elapsed > EASE_MS && !this.longFrame;
    this.longFrame = elapsed > EASE_MS;
    this.lastUpdate = now;
    // The delay eases toward its target a few percent of real time at most, so the world's
    // clock never visibly speeds up or slows down.
    if (this.late.length >= 20) {
      const sorted = [...this.late].sort((a, b) => a - b);
      const want = Math.max(MIN_DELAY_MS, Math.min(MAX_DELAY_MS, SNAP_MS + sorted[Math.floor(sorted.length * 0.95)] + MARGIN_MS));
      const step = dt * 1000 * (want > this.delay ? 0.08 : 0.03);
      this.delay += Math.max(-step, Math.min(step, want - this.delay));
    }
    // The clock eases the same way (a long way out, back from a hidden tab: it jumps).
    const drift = this.clockAt - this.offset;
    if (Math.abs(drift) > CLOCK_JUMP_MS) this.offset = this.clockAt;
    else { const step = dt * 1000 * 0.05; this.offset += Math.max(-step, Math.min(step, drift)); }
    // A late room can advance its simulation much more slowly than wall time.
    // Ease the playback clock into the remaining glide distance. Never wind
    // back through old snapshots or spend a whole backlog in a single frame.
    const target = now + this.offset - this.delay;
    let rt = target;
    if (this.playing && elapsed < 1000) {
      const headroom = Math.max(0, this.newest + GLIDE_MS - this.renderTime);
      const drift = target - this.renderTime - elapsed;
      const rate = Math.max(0.75, Math.min(1.35, 1 + drift / 375));
      rt = this.renderTime + Math.min(headroom, elapsed * Math.min(rate, headroom / 270));
    }
    this.playing = this.offsetInit;
    // Preserve the actual sample interval separately from the capped easing step.
    const previous = this.renderTime;
    const advance = Math.max(0, (rt - previous) / 1000);
    this.renderTime = rt;
    for (const e of this.all.values()) {
      if (e.kind !== EK.Veh || (!focus && !e.leadMs)) {
        place(e, rt, advance);
        continue;
      }
      // Sample once, at the time both the renderer and local contacts use.
      // Prefer actual samples through a bend to a straight velocity projection.
      // Blend across the approach so a car never pops at the query boundary.
      let want = 0;
      if (focus && e.id !== focus.vid) {
        const x = e.raw?.x ?? e.data[3], y = e.raw?.y ?? e.data[4];
        const distance = Math.hypot(focus.x - x, focus.y - y);
        want = focus.leadMs * Math.min(1, Math.max(0, (50 - distance) / 32));
      }
      if (!want && !e.leadMs) {
        place(e, rt, advance);
        continue;
      }
      // A nearby car can already be ahead of the interpolation buffer.
      // Pace it against its own remaining history when updates stall. Adding
      // the full lead after pacing the room clock would exhaust the glide.
      const prior = previous + (e.leadMs ?? 0);
      let at = rt + want;
      if (e.raw && elapsed < 1000) {
        // After a long frame the room already accounted for the gap. Carry
        // the existing lead through it, then resume blending on normal frames.
        if (resumed) {
          // When packets also stopped, let the lead shrink with the available
          // glide instead of spending the last bit before ordinary traffic.
          const lead = e.leadMs ?? 0;
          const remaining = Math.max(0, this.newest + GLIDE_MS - rt);
          at = Math.max(prior, rt + lead * Math.min(1, remaining / GLIDE_MS));
        } else {
          const room = Math.max(0, this.newest + GLIDE_MS - prior);
          const rate = Math.max(0.65, Math.min(1.35, 1 + (at - prior - elapsed) / 300));
          at = Math.max(rt, prior + Math.min(room, elapsed * Math.min(rate, room / 270)));
        }
      }
      if (!want && at - rt < 0.5) at = rt;
      e.leadMs = at - rt;
      place(e, at, Math.max(0, (at - prior) / 1000));
    }
  }
  private playing = false;
  private lastUpdate = 0;
  private longFrame = false;
}

/** A snapshot every this many ms (protocol SNAP_EVERY ticks). */
const SNAP_MS = (1000 / TICK_HZ) * SNAP_EVERY;
/** The delay's floor and ceiling, its headroom over the measured lateness, and how many snapshots
 *  the lateness is measured over (~10 s). */
const MIN_DELAY_MS = 90, MAX_DELAY_MS = 350, MARGIN_MS = 15, LATE_WINDOW = 150;
/** The drawn clock this far off the measured one is wrong, not drifting: it's set at once. */
const CLOCK_JUMP_MS = 400;
/** A snapshot later still: things carry on along their way this long (ms) rather than stop dead. */
const GLIDE_MS = 320;
/** A jump in where a thing's drawn (a late snapshot landing off the glide's line) is taken up over
 *  a few frames (1/s), unless it's this far (m): a teleport, or a strip change, shows at once. */
const SETTLE_RATE = 12, SETTLE_MAX = 8, EASE_MS = 100;
/** Keep enough history for the delay plus a burst of queued updates. */
const SAMPLES = 40;

/** Index of x/y/angle fields per entity kind. */
const LAYOUT: Record<number, { x: number; y: number; a: number; alt?: number; turret?: number; trailer?: number }> = {
  [EK.Ped]: { x: 3, y: 4, a: 5, alt: PED_ALT },
  [EK.Veh]: { x: 3, y: 4, a: 5, alt: 8, turret: 9, trailer: 11 },
  [EK.Proj]: { x: 3, y: 4, a: 5, alt: 6 },
  [EK.Pickup]: { x: 3, y: 4, a: -1 },
  [EK.Fire]: { x: 2, y: 3, a: -1 },
};

/** Where `e` is drawn at render time `rt`: interpolated, then any sudden jump eased in. A ped or car
 *  you ride in is followed by the camera, so a jump there moves the whole screen. */
function place(e: ViewEntity, rt: number, advance: number): void {
  const had = e.raw;
  interpolate(e, rt);
  if (!had) { e.raw = { x: e.x, y: e.y, ex: 0, ey: 0 }; return; }
  // After a missed stretch of vehicle motion, trust the sampled pose.
  // Projecting the old velocity across a turn or stop would invent travel,
  // while projecting only the easing interval would cancel real travel.
  if (e.kind === EK.Veh && advance > EASE_MS / 1000) {
    e.raw = { x: e.x, y: e.y, vx: e.vx, vy: e.vy, ex: 0, ey: 0 };
    return;
  }
  const dt = Math.min(EASE_MS / 1000, advance);
  const ox = e.x - (had.x + (had.vx ?? 0) * dt), oy = e.y - (had.y + (had.vy ?? 0) * dt);
  const k = Math.exp(-dt * SETTLE_RATE);
  let ex = had.ex * k, ey = had.ey * k;
  if (Math.hypot(ox, oy) > SETTLE_MAX || Math.hypot(ex, ey) > SETTLE_MAX) ex = ey = 0;
  else if (Math.hypot(ox, oy) > 0.02) { ex -= ox; ey -= oy; }
  e.raw = { x: e.x, y: e.y, vx: e.vx, vy: e.vy, ex, ey };
  e.x += ex; e.y += ey;
}

export function interpolate(e: ViewEntity, rt: number): void {
  const L = LAYOUT[e.kind];
  const s = e.samples;
  let a = s[0], b = s[0];
  for (let i = 0; i < s.length; i++) {
    if (s[i].t <= rt) a = s[i];
    if (s[i].t >= rt) { b = s[i]; break; }
    b = s[i];
  }
  const span = b.t - a.t;
  let t = span > 0 ? Math.max(0, Math.min(1, (rt - a.t) / span)) : 1;
  // Between the street and a viaduct's strip (or an elevator's floors: world/levels.ts) there's no
  // in-between: take one side or the other.
  if (Math.abs(b.d[L.x] - a.d[L.x]) > 1000) t = t < 0.5 ? 0 : 1;
  if (e.kind === EK.Ped) e.pose = blendPose(rowPose(a.d), rowPose(b.d), t);
  const ox = e.x, oy = e.y;
  // Past the newest snapshot (a late one): carry on at the speed the last two gave, a little way,
  // rather than stopping dead and jumping on when it lands.
  const n = s.length, last = s[n - 1];
  if (n >= 2 && rt > last.t && L.a !== -1) {
    const prev = s[n - 2], gap = last.t - prev.t;
    const vx = gap > 0 ? (last.d[L.x] - prev.d[L.x]) / gap : 0, vy = gap > 0 ? (last.d[L.y] - prev.d[L.y]) / gap : 0;
    if (Math.abs(vx) * gap < 1000) {
      const ahead = Math.min(rt - last.t, GLIDE_MS);
      e.x = last.d[L.x] + vx * ahead; e.y = last.d[L.y] + vy * ahead;
      e.angle = last.d[L.a];
      if (L.alt !== undefined) e.alt = last.d[L.alt] ?? 0;
      if (L.turret !== undefined) e.turret = last.d[L.turret];
      if (L.trailer !== undefined) e.trailer = last.d[L.trailer] ?? last.d[L.a];
      const moving = rt - last.t < GLIDE_MS;
      e.vx = moving ? vx * 1000 : 0; e.vy = moving ? vy * 1000 : 0;
      return;
    }
  }
  e.x = lerp(a.d[L.x], b.d[L.x], t);
  e.y = lerp(a.d[L.y], b.d[L.y], t);
  if (L.a >= 0) e.angle = lerpAngle(a.d[L.a], b.d[L.a], t);
  if (L.alt !== undefined) e.alt = lerp(a.d[L.alt] ?? 0, b.d[L.alt] ?? 0, t);
  // The first grounded packet can be a tick later than impact. On the flat
  // runout, finish the descent at the contact time instead of floating to it.
  if (e.kind === EK.Veh && (a.d[7] & VF.flight) && a.d[14] < 0 && b.d[8] === 0) {
    const seconds = span * t / 1000;
    e.alt = Math.max(0, Math.min(e.alt, a.d[8] + (a.d[14] - GRAVITY * seconds / 2) * seconds));
  }
  if (L.turret !== undefined) e.turret = lerpAngle(a.d[L.turret], b.d[L.turret], t);
  if (L.trailer !== undefined) e.trailer = lerpAngle(a.d[L.trailer] ?? a.d[L.a], b.d[L.trailer] ?? b.d[L.a], t);
  if (span > 0 && Math.abs(b.d[L.x] - a.d[L.x]) > 1000) {
    // Keep the speed it had (the jump between strips isn't motion).
  } else if (span > 0) {
    e.vx = (b.d[L.x] - a.d[L.x]) / (span / 1000);
    e.vy = (b.d[L.y] - a.d[L.y]) / (span / 1000);
  } else if (ox || oy) {
    e.vx *= 0.9; e.vy *= 0.9;
  }
}
