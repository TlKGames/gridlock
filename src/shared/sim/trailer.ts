// Articulated trailers, shared by the server and the client's prediction so a rig's trailer is
// predicted exactly as the server moves it. The trailer hangs on the hitch (a semi's fifth wheel, a
// pickup's ball) and rolls on its own axle, which can't slide sideways: so it swings toward the path
// of the hitch. Pulling, that settles it in line and cuts it inside a corner (off-tracking).
// Backing, nothing settles it: the trailer swings the opposite way to the steering and folds further
// unless the driver keeps correcting. Folded against the cab it binds and the rig won't back any
// further; a wall it meets stops or drags the whole rig.
import { clamp, wrapAngle } from '../math';
import type { VehicleSpec } from '../packs';
import type { StaticWorld } from '../world/collision';
import { restMotion, settleTrailer, type TrailerMotion } from './trailerBody';
export { type TrailerMotion, trailerGrip, trailerMass } from './trailerBody';

/** Boxes lower than this pass under a trailer's floor (a curb, a low planter). */
const TRAILER_CLEAR = 0.5;
/** Backing at the fold stop: the share of its speed the rig keeps each tick (it binds up). */
const BIND = 0.3;
/** Scraping a wall: speed lost per meter the trailer is pushed back out of it. */
const SCRAPE = 0.6;

/** Where the hitch sits: this far behind the vehicle's center (m). */
export const hitchOffset = (spec: VehicleSpec): number => spec.trailer?.hitch ?? spec.length / 2 - 0.9;

/** From the hitch back to the trailer's axle (the middle of a tandem), m: the length it swings on. */
export const trailerAxle = (spec: VehicleSpec): number => {
  const t = spec.trailer;
  return t ? t.axle ?? t.length * 0.8 : 1;
};

/** How far the trailer swings off the tractor's line before it's jackknifed against it (rad). */
export const trailerFold = (spec: VehicleSpec): number => spec.trailer?.fold ?? 1.45;

/** Center of the trailer box for a given trailer heading. */
export function trailerCentre(b: { x: number; y: number; angle: number }, spec: VehicleSpec, trailerAngle: number): { x: number; y: number } {
  const off = hitchOffset(spec);
  const hx = b.x - Math.cos(b.angle) * off, hy = b.y - Math.sin(b.angle) * off;
  const half = (spec.trailer?.length ?? 0) / 2;
  return { x: hx - Math.cos(trailerAngle) * half, y: hy - Math.sin(trailerAngle) * half };
}

interface RigBody { flight?: number; roll?: number; alt?: number; x: number; y: number; angle: number; vx: number; vy: number; av: number }

/** What a trailer step did: its new heading; `bound`, backed into the fold stop (the rig binds);
 *  `folded`, against it at all; `wall`, how hard the trailer hit a wall (m/s into it, 0 for none). */
export interface TrailerStep { angle: number; bound: boolean; folded: boolean; wall: number }

/** Sideways speed of the hitch across a trailer at `angle` (m/s, to its left). */
function hitchAcross(b: RigBody, off: number, angle: number): number {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  // Hitch velocity = body velocity + spin × (hitch offset behind the center).
  const hvx = b.vx + b.av * s * off, hvy = b.vy - b.av * c * off;
  return -hvx * Math.sin(angle) + hvy * Math.cos(angle);
}

/** How a rig's trailer is driven this tick: its motion (trailerBody.ts; absent, it follows the
 *  hitch without mass), how hard the driver brakes (0..1) and the surface under it (snow.ts). */
export interface TrailerDrive { motion?: TrailerMotion; braking?: number; surface?: number }

/**
 * Advances a rig's trailer one tick. With a motion it has mass (trailerBody.ts) and pushes and
 * pulls on the tractor (b); without, it follows the hitch. `world`, when given, is what the trailer
 * can hit: it pushes the whole rig back out of a wall (b moves) and takes its speed into the wall.
 */
export function stepTrailer(b: RigBody, spec: VehicleSpec, trailerAngle: number, dt: number, world?: StaticWorld, drive: TrailerDrive = {}): TrailerStep {
  const t = spec.trailer;
  if (!t) return { angle: b.angle, bound: false, folded: false, wall: 0 };
  const off = hitchOffset(spec), axle = trailerAxle(spec), m = drive.motion;
  const unsupported = b.flight !== undefined || Math.abs(b.roll ?? 0) > .8;
  // The axle can't slide sideways, so the trailer turns about it as the hitch moves across it.
  const follow = hitchAcross(b, off, trailerAngle) / axle;
  let a: number;
  if (unsupported) {
    // Keep the hitch and its fold stop, with no tire or brake forces.
    const rate = b.flight !== undefined ? m?.rate ?? b.av : b.av;
    a = trailerAngle + rate*dt;
    if (m) Object.assign(m, restMotion(b, off, a, Math.min(t.length/2, axle*.9), rate));
  } else if (m) {
    const d = Math.min(t.length / 2, axle * 0.9);
    // Network trailer angles are quantized. Small mismatches must not reset
    // the full pin/axle velocity state on every predicted tick, or the hitch
    // visibly stutters. A real re-hitch/teleport still resets the motion.
    if (!Number.isFinite(m.at) || Math.abs(wrapAngle(m.at - trailerAngle)) > 0.02)
      Object.assign(m, restMotion(b, off, trailerAngle, d, follow));
    a = settleTrailer(b, spec, m, trailerAngle, off, axle, dt, drive.braking ?? 0, drive.surface ?? 0);
  } else a = trailerAngle + follow * dt;
  // The fold stop: its nose against the cab. Pulled forward it swings off it; backed further into
  // it, the two can't both roll, so the rig binds up and hardly moves.
  let bound = false, folded = false;
  const rel = wrapAngle(a - b.angle), fold = trailerFold(spec);
  if (Math.abs(rel) > fold) {
    a = b.angle + Math.sign(rel) * fold;
    folded = true;
    if (!unsupported && b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle) < 0) {
      bound = true;
      b.vx *= BIND; b.vy *= BIND; b.av *= BIND;
    }
    // Against the stop it turns with the tractor.
    if (m) Object.assign(m, restMotion(b, off, a, Math.min(t.length / 2, axle * 0.9), b.av));
  }
  const wall = world && moving(b) ? trailerWalls(b, spec, a, world, m) : 0;
  if (m) m.at = a;
  return { angle: a, bound, folded, wall };
}

/** How hard a driver's controls brake the rig (0..1): the pedal against the way it's rolling. */
export function trailerBraking(b: RigBody, c: { throttle: number }): number {
  const vf = b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);
  return vf > 0.5 && c.throttle < 0 ? -c.throttle : vf < -0.5 && c.throttle > 0 ? c.throttle : 0;
}

const moving = (b: RigBody): boolean => b.vx * b.vx + b.vy * b.vy > 0.0025 || Math.abs(b.av) > 0.01;

/** A wall in the trailer's way: the hitch can't hold the trailer off it, so the whole rig is pushed
 *  back out and loses its speed into the wall (backing into one, it stops); sliding along, it
 *  scrapes and drags. Returns the speed it hit at. */
function trailerWalls(b: RigBody, spec: VehicleSpec, angle: number, world: StaticWorld, m?: TrailerMotion): number {
  const t = spec.trailer!;
  const at = trailerCentre(b, spec, angle), probe = { x: at.x, y: at.y, angle };
  if (!world.resolveObb(probe, t.length / 2, t.width / 2, TRAILER_CLEAR + (b.alt ?? 0))) return 0;
  const dx = probe.x - at.x, dy = probe.y - at.y, depth = Math.hypot(dx, dy);
  if (depth < 1e-6) return 0;
  b.x += dx; b.y += dy;
  const nx = dx / depth, ny = dy / depth;
  const k = Math.max(0, 1 - SCRAPE * depth);
  if (m) {
    const tn = m.vx * nx + m.vy * ny;
    if (tn < 0) { m.vx -= tn * nx; m.vy -= tn * ny; }
    m.vx *= k; m.vy *= k; m.rate *= k;
  }
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return 0;
  b.vx -= vn * nx; b.vy -= vn * ny;
  b.vx *= k; b.vy *= k;
  return -vn;
}

/**
 * Steering that backs a rig with its trailer swinging toward `want` (rad off the tractor's line,
 * 0: straight back), for drivers who know how: the trailer goes the opposite way to the steering,
 * so the tractor is steered to swing its hitch under the trailer, a little more the further it has
 * folded. `yawRate`: the tractor's full-lock yaw rate at this speed (rad/s).
 */
export function backingSteer(b: RigBody, spec: VehicleSpec, trailerAngle: number, yawRate: number, want = 0): number {
  if (!spec.trailer || yawRate <= 1e-3) return 0;
  const axle = trailerAxle(spec), lever = hitchOffset(spec) - (spec.rearAxle ?? 0);
  const speed = Math.max(0.5, Math.hypot(b.vx, b.vy));
  const rel = wrapAngle(trailerAngle - b.angle);
  // Backing, the fold grows by speed·sin(rel)/axle and the tractor's yaw takes (1 + lever/axle) of
  // itself off it: yaw to cancel that growth and close on `want` within about a second.
  const yaw = (speed * Math.sin(rel) / axle + 1.5 * wrapAngle(rel - want)) / Math.max(0.3, 1 + lever / axle);
  // Reversing, positive steering yaws the tractor the other way (physics.ts stepVehicle).
  return clamp(-yaw / yawRate, -1, 1);
}
