// A vehicle's body riding its wheels: each wheel stands on the ground under it (the raised sidewalk
// included, world/pavement.ts; the hills), and the body follows on its springs. Mount a curb and the
// front wheel climbing it kicks the nose up and over to that side, the body bobs and settles; the
// rear wheel does it again. A knock (a hydrant, a trash can, a post too stiff to go over) jolts it the
// same way (`jolt`). Drawing only: where the car is stays the server's (and the prediction's) word.
// Your own car's ride also moves your eyes in it (game.ts, at the wheel or the chase view behind).
import { roadBody } from '../../shared/sim/launch';
import type { VehicleSpec } from '../../shared/packs';
import { heightAt } from '../../shared/world/ways';

/** The body over its wheels: height (m), pitch (rad, + nose up), roll (rad, + right side down), each
 *  with its rate; and what the wheels said last frame. */
export interface Ride {
  z: number; vz: number; p: number; vp: number; r: number; vr: number;
  airGap?: number; descent?: number; settling?: boolean; support?: number;
  tz: number; tp: number; tr: number; set: boolean; at: number;
}
export const newRide = (): Ride => ({ z: 0, vz: 0, p: 0, vp: 0, r: 0, vr: 0, tz: 0, tp: 0, tr: 0, set: false, at: 0 });

/** The springs: stiffness (1/s²) and damping ratio, about 2.4 Hz and settling in under a second. */
const K = 230, ZETA = 0.34, C = 2 * ZETA * Math.sqrt(K);
/** How much of a wheel's sudden rise goes straight into the body (1/s), at full speed (KICK_SPEED m/s
 *  and up: crawled up a curb, the springs soak most of it). */
const KICK = 7, KICK_SPEED = 9;
/** A change this big (m) is a move (a respawn, a floor, a ramp onto a viaduct), not a bump. */
const SNAP = 1.2;
/** The body never leans further than this (rad). */
const MAX_TILT = 0.3;
/** Integration step (s). */
const H = 1 / 120;

/** Where each wheel sits from the middle: this share of the length fore and aft, of the width out. */
const AXLE = 0.34, TRACK = 0.4;

/**
 * One frame: the wheels' ground under a vehicle at (x, y) heading `a` (its map coordinates), moving
 * at `speed` (m/s); the body springs toward it. A bike (narrow) has its wheels in line: no roll.
 */
export function rideOver(r: Ride, spec: VehicleSpec, x: number, y: number, a: number, speed: number, dt: number, clearance = 0, flight?: number): Ride {
  r.support=0;
  // In free flight the tires cannot follow the downslope. The networked
  // clearance is added to this base exactly once by the model and camera.
  if (clearance > 0 && roadBody(spec)) {
    const floor=heightAt(x,y);
    // Use observed closing speed for remote cars between network samples.
    const measured=r.airGap!==undefined && dt>0 ? (r.airGap-clearance)/dt : 0;
    r.descent=Math.max(0,flight===undefined ? measured : -flight);
    r.airGap=clearance;
    r.settling=false;
    r.z = r.tz = floor;
    // Keep the departure bank and pitch. Only contact can load the springs again.
    r.tp = r.p; r.tr = r.r; r.vz = r.vp = r.vr = 0;
    r.at = performance.now(); r.set = true;
    return r;
  }
  const fx = Math.max(0.5, spec.length * AXLE), sy = spec.width >= 1.2 ? spec.width * TRACK : 0;
  const c = Math.cos(a), s = Math.sin(a);
  // A wheel `f` forward and `w` to the right (the model's +z is the driver's right: map (-s, c)).
  const h = (f: number, w: number) => heightAt(x + c * f - s * w, y + s * f + c * w);
  let tz: number, tp: number, tr: number;
  if (sy > 0) {
    const fl = h(fx, -sy), fr = h(fx, sy), rl = h(-fx, -sy), rr = h(-fx, sy);
    tz = (fl + fr + rl + rr) / 4;
    tp = Math.atan2((fl + fr - rl - rr) / 2, 2 * fx);
    tr = -Math.atan2((fr + rr - fl - rl) / 2, 2 * sy);
  } else {
    const f = h(fx, 0), b = h(-fx, 0);
    tz = (f + b) / 2; tp = Math.atan2(f - b, 2 * fx); tr = 0;
  }
  // Not drawn for a while (off the screen, culled): it comes back where it is, without a bounce.
  const now = performance.now(), away = now - r.at > 250;
  const landing=r.airGap!==undefined;
  r.airGap=undefined;
  r.at = now;
  if (!r.set || away || Math.abs(tz - r.z) > SNAP || dt <= 0) {
    r.settling=false;
    r.z = r.tz = tz; r.p = r.tp = tp; r.r = r.tr = tr; r.vz = r.vp = r.vr = 0; r.set = true;
    return r;
  }
  // A wheel's sudden rise or drop (the curb's face) kicks the body; a slow roll up a ramp hardly does.
  if (landing) {
    // Carry the compression velocity into the damped springs once. Keep
    // the lower axle supported while the opposite end swings down.
    const closing=Math.min(10,r.descent??0);
    r.z=tz;
    r.vz=-Math.min(2.6,closing*.38);
    r.vp=-Math.sin(r.p-tp)*closing*.65;
    r.settling=true;
  }
  const k = landing ? 0 : KICK * Math.min(1, speed / KICK_SPEED);
  r.vz += (tz - r.tz) * k; r.vp += (tp - r.tp) * k; r.vr += (tr - r.tr) * k;
  r.tz = tz; r.tp = tp; r.tr = tr;
  for (let left = Math.min(dt, 0.1); left > 1e-6; left -= H) {
    const step = Math.min(H, left);
    r.vz += (K * (tz - r.z) - C * r.vz) * step; r.z += r.vz * step;
    r.vp += (K * (tp - r.p) - C * r.vp) * step; r.p += r.vp * step;
    r.vr += (K * (tr - r.r) - C * r.vr) * step; r.r += r.vr * step;
  }
  if (r.settling && Math.abs(r.p-tp)<.03 && Math.abs(r.vp)<.25) r.settling=false;
  if (r.settling) {
    const tilt=Math.abs(Math.sin(r.p-tp));
    r.support=Math.max(tilt*spec.length*AXLE,tilt*spec.length*.5-spec.height*.16);
  } else r.p = Math.max(-MAX_TILT, Math.min(MAX_TILT, r.p));
  r.r = Math.max(-MAX_TILT, Math.min(MAX_TILT, r.r));
  return r;
}

/** A knock: the body jolted by this much rate (height m/s, pitch and roll rad/s). */
export function jolt(r: Ride, vz: number, vp: number, vr: number): void {
  r.vz += vz; r.vp += vp; r.vr += vr;
}
