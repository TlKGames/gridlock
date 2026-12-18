import { floorOf,FLOOR_H } from '../../shared/world/levels';
// Moves on foot under way (shared/sim/parkour.ts): jumps, climbs, vaults, hood slides, drops off
// things. Other people's come in FX.Move and are timed from when it arrives, held back by the
// interpolation delay so they line up with where the snapshots draw them; your own comes from your
// prediction (game/predict.ts), so it starts the moment you press. render/worldView.ts asks how high
// each one is and how far through (render/movePose.ts poses the body); in first person your eyes dip
// and your hands show (render/fpWeapon.ts).
import { type Move, MOVE, moveFromWire, movePoint } from '../../shared/sim/parkour';

/** After a move ends, the landing's still drawn this long (s): knees giving, then up again. */
export const LAND = 0.22;

/** A move as drawn now: how far in (s; past its end while landing), the share through (0..1, more
 *  while landing), its height now (m over the street) and the way it's going (null: on the spot). */
export interface MoveNow { m: Move; t: number; u: number; z: number; heading: number | null }

const pt = { x: 0, y: 0, z: 0 };

class Moves {
  private others = new Map<number, { m: Move; at: number }>();
  private mine: { m: Move; t: number; ended: number } | null = null;
  /** Your own ped (its FX.Move is your prediction's already). */
  myPid = 0;
  /** The snapshots' interpolation delay (ms; net/entities.ts). */
  delay = 0;

  /** FX.Move: `pid` set out on a move (its wire form), or [0]: it ended early. */
  start(pid: number, wire: readonly number[]): void {
    if (pid === this.myPid) return;
    if (!wire[0]) { this.others.delete(pid); return; }
    this.others.set(pid, { m: moveFromWire(wire), at: performance.now() });
  }

  /** Each frame: your predicted move (null: none) and how far in it is drawn (s). */
  own(m: Move | null, t: number): void {
    const now = performance.now();
    if (m) { this.mine = { m, t, ended: 0 }; return; }
    const was = this.mine;
    if (!was) return;
    if (!was.ended) was.ended = now;
    was.t = was.m.dur + (now - was.ended) / 1000;
    if (was.t > was.m.dur + LAND) this.mine = null;
  }

  /** Where `pid`'s move is as drawn now (`me`: your own), or null when they aren't in one. */
  at(pid: number, me: boolean): MoveNow | null {
    let m: Move, t: number;
    if (me) {
      if (!this.mine) return null;
      ({ m, t } = this.mine);
    } else {
      const o = this.others.get(pid);
      if (!o) return null;
      m = o.m;
      t = m.t + (performance.now() - o.at - this.delay) / 1000;
      if (t < m.t) return null; // not drawn there yet
      if (t > m.dur + LAND) { this.others.delete(pid); return null; }
    }
    movePoint(m, Math.min(Math.max(t, 0), m.dur), pt);
    if(m.k===MOVE.ladder){
      if(t>=m.dur&&floorOf(m.x0)!==floorOf(m.x1))return null;
      pt.z-=floorOf(m.x0)*FLOOR_H;
    }
    return { m, t, u: t / m.dur, z: pt.z, heading: headingOf(m) };
  }

  /** Gone (out of sight): forgets them. */
  forget(pid: number): void { this.others.delete(pid); }
}

/** The way a move goes: from where it starts to where it ends, or a jump's way (null: on the spot). */
function headingOf(m: Move): number | null {
  const dx = m.x1 - m.x0, dy = m.y1 - m.y0;
  if(m.k===MOVE.ladder)return m.edge;
  if (m.k === MOVE.dodge) return null; // a dodge keeps facing the fight
  if (m.k !== MOVE.jump && dx * dx + dy * dy > 0.04) return Math.atan2(dy, dx);
  if (m.vx * m.vx + m.vy * m.vy > 0.25) return Math.atan2(m.vy, m.vx);
  return null;
}

/** How a move moves your eyes in first person: down (m) as the knees bend, taking off and landing,
 *  and a look down (rad) coming over the top of what you climb. */
export function eyeDip(n: MoveNow): { drop: number; pitch: number } {
  const { u } = n, k = n.m.k;
  const bump = (a: number, b: number) => (u <= a || u >= b ? 0 : Math.sin(Math.PI * (u - a) / (b - a)));
  if (k === MOVE.jump || k === MOVE.drop) return { drop: 0.12 * bump(-0.1, 0.15) + 0.32 * bump(0.85, 1 + LAND / n.m.dur), pitch: 0.12 * bump(0.85, 1 + LAND / n.m.dur) };
  if(k===MOVE.ladder)return {drop:.025*Math.sin(n.z*2*Math.PI/.35),pitch:0};
  if (k === MOVE.climb) return { drop: 0.25 * bump(0.5, 0.95), pitch: 0.35 * bump(0.35, 0.9) };
  if (k === MOVE.dodge) return { drop: 0.14 * bump(0, 1), pitch: 0 };
  return { drop: 0.15 * bump(0.6, 1 + LAND / n.m.dur), pitch: 0.2 * bump(0.1, 0.7) };
}

export const moves = new Moves();
