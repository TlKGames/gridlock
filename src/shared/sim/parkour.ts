import { floorOf, LEVEL_BAND } from '../world/levels';
// Moves on foot the jump button makes (server systems/players.ts; the client predicts its own the
// same way, game/predict.ts): a jump; climbing a wall, fence or crate up to about head height, over
// it or up onto it; vaulting a waist-high rail or wall at a run, a hand on top; sliding across a car's
// hood on a hip; dropping off something you're stood on. Planned from where you are and the way you
// mean to go, then run on a fixed path (no steering till it's done); what each looks like is the
// client's (render/movePose.ts). Anyone could make them: NPCs fleeing or chasing would plan the same.
import type { StaticWorld } from '../world/collision';
import { rayAabb, rayObb2, type Box2 } from '../world/shapes';
import type { Obb } from './dynamic';
import { type Body, type Controls, emptyControls, PED_RADIUS, stepFoot } from './physics';
import { ROOF_MIN } from './roofWalk';

export const MOVE = { jump: 1, climb: 2, vault: 3, slide: 4, drop: 5, dodge: 6, ladder: 7 } as const;
/** A dodge (jump pressed guarding with a melee weapon: docs/MELEE.md): this long (s), this fast
 *  (m/s), this high off the ground (m); blows pass through you for the first `clear` s of it. */
export const DODGE = { dur: 0.32, speed: 6.5, top: 0.08, clear: 0.22 } as const;
export type MoveKind = typeof MOVE[keyof typeof MOVE];

/** A move under way: its kind, how far in (s) and how long (s); from and to (x, y, height), `top`
 *  what it goes over (or, a jump, how high), the speed it set out at (a jump carries it), and how far
 *  along the way (m) what it goes over begins (where the hands go; 0 for a jump). */
export interface Move { k: MoveKind; t: number; dur: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; top: number; vx: number; vy: number; edge: number }

const r2 = (v: number) => Math.round(v * 100) / 100;

/** A move's wire form (FX.Move, YouState.mv): [kind, t (ms), dur (ms), x0, y0, z0, x1, y1, z1, top,
 *  vx, vy, edge], to the centimeter, or `exact` for your own prediction. */
export const moveWire = (m: Move, exact = false): number[] => {
  const k = exact ? (v: number) => v : r2, ms = (s: number) => exact ? s * 1000 : Math.round(s * 1000);
  return [m.k, ms(m.t), ms(m.dur), k(m.x0), k(m.y0), k(m.z0), k(m.x1), k(m.y1), k(m.z1), k(m.top), k(m.vx), k(m.vy), k(m.edge)];
};

/** A move from its wire form (moveWire). */
export const moveFromWire = (a: readonly number[]): Move =>
  ({ k: a[0] as MoveKind, t: a[1] / 1000, dur: a[2] / 1000, x0: a[3], y0: a[4], z0: a[5], x1: a[6], y1: a[7], z1: a[8], top: a[9], vx: a[10], vy: a[11], edge: a[12] ?? 0 });

/** Heights (m over where you stand): below STEP it's not in the way of a move; up to VAULT a rail or
 *  wall vaulted at a run; up to CLIMB climbed (hands on the top, pulled up); higher, not at all. */
export const STEP = 0.35, VAULT = 1.3, CLIMB = 2.3;
/** How far ahead of your edge (m) an obstacle can be to go for it. */
const REACH = 0.75;
/** Thicker than this (m) it's not vaulted; climbed over only if this thin, else climbed onto. */
const VAULT_DEEP = 1.6, OVER_DEEP = 0.8;
/** Dropping off whatever you stand on: no higher than this (m); a roof is too high. */
const DROP = CLIMB + 0.4;
/** Sprinting: faster than this (m/s; the street pace is 6.5) a jump goes higher and farther. At a
 *  walk or more a vault's quick. */
const RUN = 7, WALK = 3;
/** A car's hood: no taller than this (m), no faster than this (m/s), to slide across it. */
const HOOD = 1.7, PARKED = 3;
const R = PED_RADIUS;

export const RUNG = .35;
// Ladders carry the fixed climbing line in vx/vy and the facing in edge.
// Loft coordinates stay in the starting floor's simulation strip until
// dismount. Never sweep across the thousands of metres between strips.
export function ladderMove(b:Body,rail:{x:number;y:number},end:{x:number;y:number},z0:number,z1:number,angle:number):Move {
  return {k:MOVE.ladder,t:0,dur:1.05+Math.abs(z1-z0)/1.55,
    x0:b.x,y0:b.y,z0,x1:end.x,y1:end.y,z1,top:Math.max(z0,z1),vx:rail.x,vy:rail.y,edge:angle};
}

/** Where the move puts you at time t: (x, y) and height. A jump's (x, y) is stepped (stepMove). */
export function movePoint(m: Move, t: number, out = { x: 0, y: 0, z: 0 }): { x: number; y: number; z: number } {
  const u = Math.max(0, Math.min(1, t / m.dur)), s = (a: number, b: number) => { const k = Math.max(0, Math.min(1, (u - a) / (b - a))); return k * k * (3 - 2 * k); };
  let along = u, z: number;
  switch (m.k) {
    case MOVE.ladder: {
      const up=m.z1>m.z0;
      const mount=up?.4:.65,off=up?.65:.4;
      const a=s(0,mount/m.dur),b=s(1-off/m.dur,1);
      const f=Math.min(1,Math.max(0,(t-mount)/(m.dur-mount-off)));
      const landing=m.x1+(floorOf(m.x0)-floorOf(m.x1))*LEVEL_BAND;
      out.x=m.x0+(m.vx-m.x0)*a+(landing-m.vx)*b;
      out.y=m.y0+(m.vy-m.y0)*a+(m.y1-m.vy)*b;
      out.z=m.z0+(m.z1-m.z0)*f+.21*Math.sin(Math.PI*(up?b:a));
      return out;
    }
    case MOVE.jump: case MOVE.dodge: z = m.z0 + m.top * Math.sin(Math.PI * u); break;
    case MOVE.climb: {
      // Hands on the top and pulled up to it, then over: a leg swung across, and down the far side or
      // stood up on it.
      along = 0.15 * s(0, 0.3) + 0.85 * s(0.45, 1);
      const up = m.z0 + (m.top + 0.1 - m.z0) * s(0.05, 0.55);
      if (m.z1 >= m.top - 0.05) z = u < 0.85 ? up : m.top + 0.1 * (1 - s(0.85, 1)); // stood up on it
      else z = u < 0.7 ? up : m.top + 0.1 + (m.z1 - m.top - 0.1) * ((u - 0.7) / 0.3) ** 2; // down the far side
      break;
    }
    case MOVE.drop: along = s(0, 0.6); z = m.z0 + 0.25 * Math.sin(Math.PI * Math.min(1, u * 2)) * (u < 0.5 ? 1 : 0) + (m.z1 - m.z0) * Math.max(0, (u - 0.2) / 0.8) ** 2; break;
    default: { // vault, slide: over the top at speed, just clear of it (a slide's on it)
      const clear = m.k === MOVE.slide ? 0.05 : 0.2, over = Math.min(1, Math.sin(Math.PI * u) * (m.k === MOVE.slide ? 1.8 : 1.25));
      z = m.z0 + (m.z1 - m.z0) * u + Math.max(0, m.top + clear - Math.max(m.z0, m.z1)) * over;
    }
  }
  out.x = m.x0 + (m.x1 - m.x0) * along; out.y = m.y0 + (m.y1 - m.y0) * along; out.z = z;
  return out;
}

const ctl: Controls = emptyControls();
const pt = { x: 0, y: 0, z: 0 };

/** One step of a move (the body follows it, the controls do nothing meanwhile); true when it's done,
 *  the body stood where it ends. `key`: may open locked doors (a jump's stepped like walking). */
export function stepMove(b: Body, m: Move, dt: number, world: StaticWorld, key = true): boolean {
  m.t += dt;
  if (m.k === MOVE.jump || m.k === MOVE.dodge) {
    // A jump (or a dodge) carries the speed you set out at, colliding like walking; the height is the move's own.
    const v = Math.hypot(m.vx, m.vy);
    ctl.mx = v > 0 ? m.vx / v : 0; ctl.my = v > 0 ? m.vy / v : 0;
    stepFoot(b, ctl, v, dt, world, key);
    return m.t >= m.dur;
  }
  movePoint(m, m.t, pt);
  const px = b.x, py = b.y;
  b.x = pt.x; b.y = pt.y;
  b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt;
  if(m.k===MOVE.ladder){
    b.angle=m.edge;
    if(m.t<m.dur)return false;
    b.x=m.x1;b.y=m.y1;b.vx=b.vy=0;
    b.alt=floorOf(m.x0)===floorOf(m.x1)?m.z1:0;
    return true;
  }
  if (m.t < m.dur) return false;
  b.x = m.x1; b.y = m.y1; b.alt = m.z1 > ROOF_MIN ? m.z1 : 0;
  b.vx = m.vx; b.vy = m.vy;
  return true;
}

/** How high you are now, mid-move (for drawing, and anything that asks). */
export const moveHeight = (m: Move): number => movePoint(m, m.t, pt).z;

/** A press of the jump button from where `b` is: the way the stick or keys point (mx, my), else the
 *  way you face (`aim`); heading somewhere, at the speed you're going, a walk's at least (held up at
 *  an edge or a wall). Server and your own client's prediction both start moves this way. `dodge`:
 *  guarding with a melee weapon, it's a quick step aside instead, the way you're heading (else
 *  straight back), low and fast. */
export function planPress(world: StaticWorld, b: Body, mx: number, my: number, aim: number, wet: (x: number, y: number) => boolean, cars: readonly Obb[], dodge = false): Move {
  const n = Math.hypot(mx, my), go = n > 0.2;
  if (dodge && b.alt <= ROOF_MIN) {
    const dx = go ? mx / n : -Math.cos(aim), dy = go ? my / n : -Math.sin(aim);
    return { k: MOVE.dodge, t: 0, dur: DODGE.dur, x0: b.x, y0: b.y, z0: 0, x1: b.x, y1: b.y, z1: 0, top: DODGE.top, vx: dx * DODGE.speed, vy: dy * DODGE.speed, edge: 0 };
  }
  const speed = go ? Math.max(Math.hypot(b.vx, b.vy), 1.5) : 0;
  return planMove(world, b, go ? mx / n : Math.cos(aim), go ? my / n : Math.sin(aim), speed, wet, cars);
}

/** What the jump button does from where `b` is, going (dx, dy) (a unit vector: where you're
 *  heading, else where you face) at `speed`: a move, always (a plain jump when there's nothing to
 *  go over). `wet`: water at a point (no landing in it). `cars`: vehicles near (`h` their height). */
export function planMove(world: StaticWorld, b: Body, dx: number, dy: number, speed: number, wet: (x: number, y: number) => boolean, cars: readonly Obb[] = []): Move {
  const z0 = b.alt > ROOF_MIN ? b.alt : 0, run = speed > RUN;
  const make = (k: MoveKind, dur: number, x1: number, y1: number, z1: number, top: number, keep: number, edge = 0): Move =>
    ({ k, t: 0, dur, x0: b.x, y0: b.y, z0, x1, y1, z1, top, vx: dx * keep, vy: dy * keep, edge });
  const jump = (): Move => make(MOVE.jump, run ? 0.62 : 0.5, b.x, b.y, z0, run ? 0.75 : 0.55, run ? speed * 1.1 : speed);
  // A clear spot to land at (x, y), standing at height z: nothing taller there, not water.
  const lands = (x: number, y: number, z: number): boolean => {
    if (wet(x, y)) return false;
    const p = { x, y };
    return !world.resolveCircle(p, R, z, true) && !cars.some((c) => {
      const cs = Math.cos(c.angle), sn = Math.sin(c.angle), lx = (x - c.x) * cs + (y - c.y) * sn, ly = -(x - c.x) * sn + (y - c.y) * cs;
      return Math.abs(lx) < c.hl + R && Math.abs(ly) < c.hw + R;
    });
  };
  // Up on something (a crate, a wall's top, a roof): off the edge ahead, down to what's under it.
  if (z0 > ROOF_MIN) {
    const ex = b.x + dx * (R + 0.45), ey = b.y + dy * (R + 0.45);
    if (z0 <= DROP && speed > 0.5 && world.floorAt(ex, ey) < z0 - 0.3) {
      const lx = b.x + dx * (R + 1.1), ly = b.y + dy * (R + 1.1), f = world.floorAt(lx, ly, R);
      const z1 = f > ROOF_MIN ? f : 0;
      if (z1 < z0 - 0.3 && lands(lx, ly, z1)) return make(MOVE.drop, 0.45 + 0.08 * (z0 - z1), lx, ly, z1, z0, Math.min(speed, 4), R + 0.3);
    }
    return jump();
  }
  // A car's hood across your way: slide over it on a hip.
  const far = R + REACH;
  for (const c of cars) {
    if ((c.h ?? 9) > HOOD || Math.hypot(c.vx ?? 0, c.vy ?? 0) > PARKED || Math.hypot(c.x - b.x, c.y - b.y) > far + Math.max(c.hl, c.hw)) continue;
    const o = { cx: c.x, cy: c.y, ux: Math.cos(c.angle), uy: Math.sin(c.angle), hl: c.hl, hw: c.hw };
    const span = far + 2 * Math.max(c.hl, c.hw) + 1;
    const into = rayObb2(b.x, b.y, dx * span, dy * span, o);
    if (!into || into.t * span > far) continue;
    const back = rayObb2(b.x + dx * span, b.y + dy * span, -dx * span, -dy * span, o);
    if (!back) continue;
    const across = (1 - back.t) * span - into.t * span;
    if (across > 2.6) continue; // along a car's length is too far: across its hood or trunk only
    const d = (1 - back.t) * span + R + 0.25, lx = b.x + dx * d, ly = b.y + dy * d;
    if (lands(lx, ly, 0)) return make(MOVE.slide, 0.42 + 0.12 * across, lx, ly, 0, c.h ?? 1.2, Math.max(speed, 3.5), into.t * span);
  }
  // A wall, fence, rail or crate across your way.
  const hit = firstBox(world, b.x, b.y, dx, dy, far, z0);
  if (!hit) return jump();
  const rise = hit.box.h - z0;
  if (rise <= STEP || rise > CLIMB) return jump();
  const deep = hit.exit - hit.enter;
  const ox = b.x + dx * (hit.exit + R + 0.15), oy = b.y + dy * (hit.exit + R + 0.15);
  const overOk = deep <= VAULT_DEEP && lands(ox, oy, 0);
  if (rise <= VAULT && overOk) return make(MOVE.vault, speed > WALK ? 0.5 : 0.75, ox, oy, 0, hit.box.h, Math.max(speed, 2.5), hit.enter);
  if (deep <= OVER_DEEP && overOk) return make(MOVE.climb, 0.9 + 0.35 * rise, ox, oy, 0, hit.box.h, 0, hit.enter);
  // Something to stand on (world/collision.ts perches): up onto its top.
  const tx = b.x + dx * (hit.enter + R + 0.2), ty = b.y + dy * (hit.enter + R + 0.2);
  if (Math.abs(world.floorAt(tx, ty, R) - hit.box.h) < 0.05 && lands(tx, ty, hit.box.h)) return make(MOVE.climb, 0.8 + 0.35 * rise, tx, ty, hit.box.h, hit.box.h, 0, hit.enter);
  return jump();
}

/** The nearest box (not a door) across the way from (x, y) along (dx, dy) within `reach` of your
 *  edge, taller than z: how far in it starts and ends (m from the center). */
function firstBox(world: StaticWorld, x: number, y: number, dx: number, dy: number, reach: number, z: number): { box: Box2; enter: number; exit: number } | null {
  const span = reach + 8;
  let best = null as { box: Box2; enter: number; exit: number } | null;
  world.near(Math.min(x, x + dx * span) - 1, Math.min(y, y + dy * span) - 1, Math.max(x, x + dx * span) + 1, Math.max(y, y + dy * span) + 1, (bx) => {
    if (bx.h <= z || bx.door !== undefined || bx.gate !== undefined || (bx.z0 !== undefined && bx.z0 > z + 0.5)) return;
    const ray = (x0: number, y0: number, ex: number, ey: number) => bx.o ? rayObb2(x0, y0, ex, ey, bx.o) : rayAabb(x0, y0, ex, ey, bx);
    const a = ray(x, y, dx * span, dy * span);
    if (!a || a.t * span > reach || (best && a.t * span >= best.enter)) return;
    const back = ray(x + dx * span, y + dy * span, -dx * span, -dy * span);
    if (!back) return;
    best = { box: bx, enter: a.t * span, exit: (1 - back.t) * span };
  });
  return best;
}
