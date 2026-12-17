import { FX, MAX_SNOWBALLS } from '../../../shared/protocol';
import { isPacked, snowDepthIn } from '../../../shared/sim/snow';
import { stepStraight } from '../../../shared/sim/projectileFlight';
import { floorOf } from '../../../shared/world/levels';
import { roomAt } from '../ai/doors';
import { shotTargets } from '../combat/shotTargets';
import type { Ped } from '../entities';
import type { World } from '../world';

type Ball = { owner: number; reply: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; until: number };
const SPEED = 18, GRAVITY = 9.8;

function outside(w: World, p: Ped) {
  const { x, y, alt } = p.body;
  return !p.dead && !p.vehicle && !p.sitAt && !p.move && !p.down && !p.swimT && !p.skating &&
    alt <= .2 && !floorOf(x) && !w.map.isWater(x, y) && !roomAt(w, x, y);
}

function loose(w: World, p: Ped) {
  const code = w.snow.field.at(w.map, p.body.x, p.body.y);
  return !isPacked(code) && snowDepthIn(code) >= .5;
}

/** Room-local play only. No weapon, ammo, damage, AI tasks or saved inventory. */
export class Snowballs {
  private hands = new Map<number, { ready: number; expires: number }>();
  private flights: Ball[] = [];
  private replies = new Map<number, { to: number; at: number }>();
  private cooldown = new Map<number, number>();
  private checked = -1;
  private snow = false;

  held(pid: number) { return this.hands.has(pid); }

  use(w: World, p: Ped, yaw: number, pitch: number) {
    if (!p.player || !outside(w, p) || p.cook || !Number.isFinite(yaw + pitch)) return;
    const hand = this.hands.get(p.id);
    if (!hand || hand.expires <= w.time) {
      if (!loose(w, p)) return;
      this.hands.set(p.id, { ready: w.time + .35, expires: w.time + 30 });
      return;
    }
    if (w.time < hand.ready || this.flights.length >= MAX_SNOWBALLS) return;
    this.hands.delete(p.id);
    this.launch(w, p, yaw, Math.max(-1, Math.min(1, pitch)), false);
  }

  private launch(w: World, p: Ped, yaw: number, pitch: number, reply: boolean) {
    const { x, y } = p.body, speed = SPEED * Math.cos(pitch);
    this.flights.push({ owner: p.id, reply, x, y, z: 1.25, vx: speed * Math.cos(yaw), vy: speed * Math.sin(yaw),
      vz: 2.1 - SPEED * Math.sin(pitch), until: w.time + 2 });
    w.emit(FX.SnowThrow, x, y, p.id);
  }

  private respond(w: World, id: number, to: number) {
    const p = w.peds.get(id);
    if (!p || p.player || p.spec.rover || this.cooldown.has(id) || this.cooldown.size >= 12 ||
        this.replies.size >= 3 || !outside(w, p) || !loose(w, p)) return;
    this.cooldown.set(id, w.time + 12);
    // Independent of the simulation RNG. Repeated hits cannot reroll during the cooldown.
    if (((id + Math.floor(w.time / 12)) % 3) === 0) this.replies.set(id, { to, at: w.time + .8 });
  }

  update(w: World, dt: number) {
    if (!this.hands.size && !this.flights.length && !this.cooldown.size) return;
    const s = w.snow;
    if (s.version !== this.checked) {
      this.checked = s.version;
      this.snow = s.field.ground > 0 || s.field.seg.some(v => snowDepthIn(v) > 0);
    }
    if (!s.field.live || !this.snow) {
      this.hands.clear(); this.flights.length = 0; this.replies.clear(); this.cooldown.clear();
      return;
    }
    for (const [id, hand] of this.hands) {
      const p = w.peds.get(id);
      if (!p?.player || p.dead || p.vehicle || p.swimT || w.time >= hand.expires) this.hands.delete(id);
    }
    for (const [id, until] of this.cooldown) if (w.time >= until) this.cooldown.delete(id);
    for (const [id, r] of this.replies) {
      if (w.time < r.at) continue;
      this.replies.delete(id);
      const p = w.peds.get(id), target = w.peds.get(r.to);
      if (!p || p.player || !target?.player || !outside(w, p) || !outside(w, target) ||
          !loose(w, p) || this.flights.length >= MAX_SNOWBALLS) continue;
      const dx = target.body.x - p.body.x, dy = target.body.y - p.body.y;
      if (Math.hypot(dx, dy) <= 15) this.launch(w, p, Math.atan2(dy, dx), 0, true);
    }
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const b = this.flights[i];
      const targets = shotTargets(w, w.peds.get(b.owner), b.x, b.y, b.vx * dt, b.vy * dt, 0);
      b.vz -= GRAVITY * dt;
      const hit = stepStraight(b, dt, w.statics, targets);
      if (hit.kind === 'none' && b.z > 0 && w.time < b.until) continue;
      this.flights.splice(i, 1);
      if (hit.kind === 'none' && b.z > 0) continue;
      w.emit(FX.SnowHit, b.x, b.y, w.statics.groundAt(b.x, b.y) + b.z);
      if (!b.reply && hit.kind === 'ped') this.respond(w, hit.id, b.owner);
    }
  }

  nearby(w: World, x: number, y: number) {
    if (!this.flights.length) return;
    let rows: number[] | undefined;
    for (const b of this.flights) {
      if (Math.hypot(x - b.x, y - b.y) > 80) continue;
      (rows ??= []).push(b.x, b.y, w.statics.groundAt(b.x, b.y) + b.z, b.vx, b.vy, b.vz);
    }
    return rows;
  }
}
