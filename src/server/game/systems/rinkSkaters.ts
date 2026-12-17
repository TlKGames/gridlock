// The rinks' own skaters (packs RINK.skaters; systems/rinks.ts runs them): while a player's near a
// rink, people going round it the one way, each in a lane of their own at a pace of their own, most
// in the evening and fewer by day, none late at night. By day some are kids (the `kids` share), out
// with a parent at their side. No brain of their own: steered round the rink here each tick, they
// skate like anyone in skates (sim/skate.ts through movement.ts). Kids can never be hurt or go down
// (shared/kids.ts). Nobody near, and they're gone.
import { PEDS, RINK, RULES } from '../../../shared/packs';
import { pedPool } from '../../../shared/world/gangTurf';
import { type Rink, rinks, toRink, toWorld } from '../../../shared/world/rinks';
import type { Ped } from '../entities';
import { removePed, spawnPed } from '../factory';
import { daytime, kidArch } from '../kids/kidPlaces';
import { roomToWalk } from '../walkers';
import type { World } from '../world';
import { npcObserved } from './streamIn';
import { inSight } from './sightLines';

/** A player this near a rink (m) brings its skaters out; with nobody within GONE they go. They
 *  come out of sight (past RULES.spawnRadius, or hidden), so on the way there. */
const LIVE = 130, GONE = 180;
/** Their lanes: this far in from the boards (m), and their paces (m/s). */
const LANE = [1.6, 4.2], PACE = [2.6, 4.6];
/** Steering for a spot this far round the loop ahead (rad), and how hard they push back toward their
 *  pace (per m/s off it). */
const LEAD = 0.45, HOLD = 0.6;
/** A kid at their parent's side: this far in toward the middle and back (m). */
const SIDE = 1.1, BACK = 0.6;
/** The share of the rink's skaters out by day, in the evening; and the hours (game minutes). */
const BY_DAY = 0.5, EVENING = [17 * 60, 23 * 60], NIGHT = [23 * 60, 7 * 60];

interface Skater { rink: number; lane: number; pace: number; parent: number }

export class RinkSkaters {
  private skaters = new Map<number, Skater>();

  constructor(private w: World) {}

  /** How many of them there are now (all rinks). */
  get count(): number { return this.skaters.size; }

  /** Each tick (`ice` 1 or 2: what the rinks are this month). */
  update(ice: 1 | 2, hockey?: import('./hockey').RinkHockey): void {
    const w = this.w, all = rinks(w.city);
    for (const [id, s] of this.skaters) {
      const p = w.peds.get(id), r = all[s.rink];
      if (!p || p.dead || p.vehicle || !r) {
        if (p) p.skating = 0;
        this.skaters.delete(id);
        continue;
      }
      if (hockey?.reserved(s.rink)) {
        removePed(w, p);
        this.skaters.delete(id);
        continue;
      }
      if (w.nearestPlayerDist2(r.x, r.y) > GONE * GONE && !npcObserved(w, p.body.x, p.body.y)) {
        removePed(w, p);
        this.skaters.delete(id);
        continue;
      }
      p.skating = ice;
      this.steer(p, s, r);
    }
    for (const r of all) {
      if (hockey?.reserved(r.id)) continue;
      if (w.nearestPlayerDist2(r.x, r.y) > LIVE * LIVE) continue;
      let have = 0;
      for (const s of this.skaters.values()) if (s.rink === r.id) have++;
      if (have < this.wanted() && roomToWalk(w)) this.bring(r, ice);
    }
  }

  /** How many skaters a rink has out at this hour. */
  private wanted(): number {
    const m = this.w.gameMinutes;
    if (m >= NIGHT[0] || m < NIGHT[1]) return 0;
    return Math.round(RINK.skaters * (m >= EVENING[0] && m < EVENING[1] ? 1 : BY_DAY));
  }

  /** One more on the rink, somewhere round its loop nobody sees them appear; by day now and then a
   *  parent with their kid. */
  private bring(r: Rink, ice: 1 | 2): void {
    const w = this.w, lane = LANE[0] + w.rng.next() * (LANE[1] - LANE[0]), a = w.rng.next() * Math.PI * 2;
    const at = this.loopAt(r, lane, a);
    // Not out of thin air in front of anyone (as kids come out: kids/kidLife.ts).
    if (w.nearestPlayerDist2(at.x, at.y) < RULES.spawnRadius[0] ** 2 && inSight(w, at.x, at.y)) return;
    const arch = this.adult(r);
    if (arch < 0) return;
    const p = this.join(arch, r, at, lane, PACE[0] + w.rng.next() * (PACE[1] - PACE[0]), 0, ice);
    const kid = kidArch(w, false);
    if (!daytime(w) || kid < 0 || w.rng.next() >= RINK.kids * 2) return;
    // Their kid alongside, a little inside and behind them.
    const k = toWorld(r, toRink(r, at.x, at.y).x * 0.9, toRink(r, at.x, at.y).y * 0.9);
    this.join(kid, r, k, lane + SIDE, this.skaters.get(p.id)!.pace, p.id, ice);
  }

  private join(arch: number, r: Rink, at: { x: number; y: number }, lane: number, pace: number, parent: number, ice: 1 | 2): Ped {
    const p = spawnPed(this.w, arch, at.x, at.y, 0, false);
    p.skating = ice;
    this.skaters.set(p.id, { rink: r.id, lane, pace, parent });
    return p;
  }

  /** A grown-up from around the rink's part of town (a civilian), else any. */
  private adult(r: Rink): number {
    const w = this.w, zi = w.map.zoneAt(r.x, r.y), district = w.map.turfDistrictAt(r.x, r.y);
    const civil = (id: string) => { const i = PEDS.findIndex((s) => s.id === id); return i >= 0 && PEDS[i].behaviour === 'civilian' && !PEDS[i].child ? i : -1; };
    const pool = zi >= 0 ? pedPool(w.city, zi, district).filter((e) => civil(e.id) >= 0) : [];
    if (pool.length) return civil(w.rng.weighted(pool).id);
    return PEDS.findIndex((s) => s.behaviour === 'civilian' && !s.child);
  }

  /** The point `a` round a lane `lane` m in from the boards (an oval inside the rounded rink). */
  private loopAt(r: Rink, lane: number, a: number): { x: number; y: number } {
    return toWorld(r, (RINK.length / 2 - lane) * Math.cos(a), (RINK.width / 2 - lane) * Math.sin(a));
  }

  /** Round the loop: toward a spot a little ahead in their lane, pushing to hold their pace (a kid at
   *  their parent's side, theirs). */
  private steer(p: Ped, s: Skater, r: Rink): void {
    const b = p.body, parent = s.parent ? this.w.peds.get(s.parent) : undefined;
    let tx: number, ty: number, pace = s.pace;
    if (parent && this.skaters.has(parent.id) && !parent.dead && parent.down <= 0) {
      // Beside them: a little toward the middle and back.
      const vx = parent.body.vx, vy = parent.body.vy, v = Math.hypot(vx, vy) || 1;
      const ix = r.x - parent.body.x, iy = r.y - parent.body.y, il = Math.hypot(ix, iy) || 1;
      tx = parent.body.x + (ix / il) * SIDE - (vx / v) * BACK;
      ty = parent.body.y + (iy / il) * SIDE - (vy / v) * BACK;
      // Their parent's pace, a little quicker while they're dropping behind.
      pace = Math.max(1, v + Math.hypot(tx - b.x, ty - b.y) * 0.8);
    } else {
      const l = toRink(r, b.x, b.y), ax = RINK.length / 2 - s.lane, ay = RINK.width / 2 - s.lane;
      const t = this.loopAt(r, s.lane, Math.atan2(l.y / ay, l.x / ax) + LEAD);
      tx = t.x; ty = t.y;
    }
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1, speed = Math.hypot(b.vx, b.vy);
    const k = RINK.skate.glide / RINK.skate.push;
    const m = Math.max(0.05, Math.min(1, pace * k + (pace - speed) * HOLD));
    p.ctl.mx = (dx / d) * m; p.ctl.my = (dy / d) * m;
    p.ctl.sprint = false;
    p.aim = Math.atan2(b.vy, b.vx);
  }

  /** Everyone of theirs gone (the room's closing, a check). */
  clear(): void {
    for (const id of this.skaters.keys()) { const p = this.w.peds.get(id); if (p) removePed(this.w, p); }
    this.skaters.clear();
  }
}
