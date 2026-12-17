import { GOAL_X, MATCH_SECONDS, POST, type Hockey } from '../../../shared/hockey';
import { RINK } from '../../../shared/packs';
import { TICK_HZ } from '../../../shared/protocol';
import { DT } from '../../../shared/sim/physics';
import { onRink, toRink, toWorld, type Rink } from '../../../shared/world/rinks';
import type { Player } from '../entities';
import type { World } from '../world';

interface Match {
  r: Rink;
  seats: Player[];
  view: Hockey;
  clock: number;
  wait: number;
  vx: number;
  vy: number;
  last: number;
  lock: number;
  stealCooldown: number;
}

export class RinkHockey {
  private games = new Map<number, Match>();
  constructor(private w: World) {}
  reserved(id: number): boolean {
    const g = this.games.get(id);
    return !!g && g.view.phase !== 'queue';
  }

  join(pl: Player, r: Rink): void {
    if (pl.hockey || pl.down || pl.jailed) return;
    let g = this.games.get(r.id);
    if (!g) {
      const view: Hockey = { rink: r.id, phase: 'queue', players: [], score: [0, 0], seconds: MATCH_SECONDS, countdown: 0, x: 0, y: 0, owner: 0 };
      g = { r, seats: [], view, clock: MATCH_SECONDS * TICK_HZ, wait: 0, vx: 0, vy: 0, last: 0, lock: 0, stealCooldown: 0 };
      this.games.set(r.id, g);
    }
    if (g.view.phase !== 'queue') { this.w.notify('info', 'A match is underway here.', pl); return; }
    g.seats.push(pl);
    g.view.players.push(pl.pid);
    pl.hockey = g.view;
    // Recheck everyone before moving the group. Someone can leave the hut
    // between the last simulation tick and the sixth sign-up.
    if (g.seats.length === 6) {
      for (const q of [...g.seats]) if (!this.waiting(q, r)) this.leave(q);
    }
    if (g.seats.length === 6) this.faceoff(g);
  }

  private waiting(pl: Player, r: Rink): boolean {
    const p = this.w.peds.get(pl.pid);
    return !!p && !p.dead && !p.vehicle && !p.sitAt && !pl.down && !pl.jailed
      && Math.hypot(p.body.x - r.window.x, p.body.y - r.window.y) <= 12;
  }

  private position(g: Match, i: number): void {
    const b = this.w.peds.get(g.seats[i].pid)!.body;
    const side = i % 2 ? 1 : -1;
    const at = toWorld(g.r, side * (i < 2 ? 1.6 : 6), i < 2 ? 0 : i < 4 ? -3 : 3);
    Object.assign(b, at, { vx: 0, vy: 0, angle: g.r.angle + (side > 0 ? Math.PI : 0) });
  }

  private faceoff(g: Match): void {
    Object.assign(g.view, { phase: 'faceoff', x: 0, y: 0, owner: 0, countdown: 3 });
    g.wait = 3 * TICK_HZ;
    g.vx = g.vy = g.lock = g.last = g.stealCooldown = 0;
    g.seats.forEach((_, i) => this.position(g, i));
  }

  leave(pl: Player): void {
    const g = pl.hockey && this.games.get(pl.hockey.rink);
    if (!g) return;
    if (g.view.phase !== 'queue') { this.end(g, 'Match ended · a skater left.'); return; }
    const i = g.seats.indexOf(pl);
    g.seats.splice(i, 1);
    g.view.players.splice(i, 1);
    delete pl.hockey;
    if (!g.seats.length) this.games.delete(g.r.id);
  }

  private end(g: Match, reason: string): void {
    this.games.delete(g.r.id);
    for (const pl of g.seats) {
      delete pl.hockey;
      this.w.notify('info', reason, pl);
    }
  }

  play(pl: Player, rink: number, shot: boolean, aim: number): void {
    const g = this.games.get(rink);
    if (!g || g.view !== pl.hockey || g.view.phase !== 'live' || !Number.isFinite(aim)) return;
    const s = g.view, p = this.w.peds.get(pl.pid);
    if (!p || p.dead || p.vehicle || pl.down || p.down > 0 || !onRink(g.r, p.body.x, p.body.y)) return;
    const a = toRink(g.r, p.body.x, p.body.y);
    if (s.owner !== pl.pid) {
      if (!shot && s.owner && !g.stealCooldown && (s.players.indexOf(s.owner) % 2 !== s.players.indexOf(pl.pid) % 2)
        && Math.hypot(a.x - s.x, a.y - s.y) < 1.6) {
        s.owner = pl.pid;
        g.stealCooldown = 0.8;
      }
      return;
    }
    let dx = Math.cos(aim - g.r.angle), dy = Math.sin(aim - g.r.angle);
    if (!shot) {
      let best = -Infinity;
      const forward = { x: dx, y: dy };
      for (let i = g.seats.indexOf(pl) % 2; i < 6; i += 2) {
        if (g.seats[i] === pl) continue;
        const b = this.w.peds.get(g.seats[i].pid)?.body;
        if (!b) continue;
        const t = toRink(g.r, b.x, b.y), x = t.x - a.x, y = t.y - a.y, d = Math.hypot(x, y);
        if (d < 0.1) continue;
        const rank = (forward.x * x + forward.y * y) / d - d * 0.015;
        if (rank > best) { best = rank; dx = x / d; dy = y / d; }
      }
      if (best === -Infinity) return;
    }
    s.owner = 0;
    s.x = a.x; s.y = a.y;
    g.last = pl.pid; g.lock = 0.32;
    g.vx = dx * (shot ? 24 : 14); g.vy = dy * (shot ? 24 : 14);
  }

  update(ice: boolean): void {
    for (const g of this.games.values()) {
      const s = g.view, r = g.r;
      if (!ice) { this.end(g, 'The ice season ended.'); continue; }
      for (const pl of [...g.seats]) {
        const p = this.w.peds.get(pl.pid);
        if (!p || p.dead || p.vehicle || pl.down || pl.jailed || p.sitAt || !this.w.players.has(pl.id)
          || (s.phase === 'queue' ? !this.waiting(pl, r) : !onRink(r, p.body.x, p.body.y))) this.leave(pl);
      }
      if (!this.games.has(r.id) || s.phase === 'queue') continue;
      if (s.phase !== 'live') {
        g.wait--;
        s.countdown = Math.ceil(g.wait / TICK_HZ);
        if (s.phase === 'faceoff') g.seats.forEach((_, i) => this.position(g, i));
        if (g.wait > 0) continue;
        if (s.phase === 'faceoff') s.phase = 'live';
        else if (s.phase === 'goal') this.faceoff(g);
        else this.end(g, 'Final · Blue ' + s.score[0] + '  Red ' + s.score[1]);
        continue;
      }
      g.clock--;
      s.seconds = Math.max(0, Math.ceil(g.clock / TICK_HZ));
      if (g.clock <= 0) { s.phase = 'final'; s.owner = 0; g.wait = 5 * TICK_HZ; continue; }
      this.puck(g);
    }
  }

  private puck(g: Match): void {
    const s = g.view;
    g.lock = Math.max(0, g.lock - DT);
    g.stealCooldown = Math.max(0, g.stealCooldown - DT);
    if (s.owner && this.w.peds.get(s.owner)!.down > 0) {
      g.last = s.owner; g.lock = 0.5; s.owner = 0;
      g.vx = g.vy = 0;
    }
    if (s.owner) {
      const b = this.w.peds.get(s.owner)!.body;
      const at = toRink(g.r, b.x, b.y);
      s.x = at.x; s.y = at.y;
      return;
    }
    const x = s.x + g.vx * DT, y = s.y + g.vy * DT;
    // Only a released puck crossing the front of the net can score.
    if (Math.abs(s.x) < GOAL_X && Math.abs(x) >= GOAL_X) {
      const line = Math.sign(x) * GOAL_X;
      const cross = s.y + (y - s.y) * (line - s.x) / (x - s.x);
      if (Math.abs(cross) < POST) {
        s.score[x > 0 ? 0 : 1]++;
        s.phase = 'goal'; s.x = line; s.y = cross;
        g.wait = 3 * TICK_HZ;
        return;
      }
    }
    // Reflect off the rounded boards, including the open gate.
    const cx = RINK.length / 2 - RINK.corner, cy = RINK.width / 2 - RINK.corner;
    const nx = x - Math.max(-cx, Math.min(cx, x)), ny = y - Math.max(-cy, Math.min(cy, y));
    const d = Math.hypot(nx, ny), excess = Math.max(0, d - RINK.corner + 0.18);
    s.x = x; s.y = y;
    if (excess > 0) {
      s.x -= nx * excess / d; s.y -= ny * excess / d;
      const bounce = 1.8 * Math.max(0, nx * g.vx + ny * g.vy) / (d * d);
      g.vx -= bounce * nx; g.vy -= bounce * ny;
    }
    g.vx *= 0.989; g.vy *= 0.989;
    let nearest = 1.05;
    for (const pl of g.seats) {
      if ((g.lock && pl.pid === g.last) || this.w.peds.get(pl.pid)!.down > 0) continue;
      const b = this.w.peds.get(pl.pid)!.body, at = toRink(g.r, b.x, b.y);
      const d = Math.hypot(s.x - at.x, s.y - at.y);
      if (d < nearest) { s.owner = pl.pid; nearest = d; }
    }
    if (s.owner) g.stealCooldown = 0.45;
  }
}
