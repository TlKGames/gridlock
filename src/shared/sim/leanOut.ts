// Leaning out of a vehicle to shoot. A passenger aiming or firing a hand gun kneels up on the seat,
// the hips on the window's sill on the side they aim at, the upper body and the gun outside (across the seat from the far one;
// the driver's window they can't get to, so they sit up on their own window's frame and fire over
// the roof); aimed around past REAR they kneel up in the seat, turned to face the back window, and
// don't climb out. The driver keeps a hand on the wheel and puts the other arm out of their window,
// the gun in it (shared/sim/firingArc.ts: their arc). Nobody astride a bike or a horse or up in an
// aircraft. Shared: the server fires from the gun out there (combat/fire.ts) and every client draws
// them out there (render/leanOut.ts), from the same seat and sill.
import { angleDiff } from '../math';
import type { VehicleSpec, WeaponSpec } from '../packs';
import { gunTip, raisedMuzzle, SHOULDER_R } from './gunHold';
import { astride, flies } from './kinds';
import { bedSpot, exposed } from './truckBed';

/** Aimed further around than this from the heading (rad), out of the back window. */
export const REAR = 2.3;
/** Over this tall (m) it's a cab-over (a bus, a truck): the driver sits at the front (game/carEye.ts). */
const CAB_OVER = 2.6;
/** Someone seated is drawn this tall (life size 1); their hips to their shoulders and the shoulders' height off the hips. */
export const SEATED_S = 0.9;
const SHOULDER_UP = 0.61 * SEATED_S;
/** How far (rad) the upper body tips out of a side window, and up toward a back one. */
export const TILT_SIDE = 0.35, TILT_BACK = 0.15;
/** Kneeling up in the seat raises the hips this far (m); sitting up on the window's frame to fire
 *  over the roof, this far over the sill. */
export const KNEEL = 0.28;
const OVER = 0.3;
/** The driver's gun hand out of the window: this far ahead of their hips and out past the side (m),
 *  the arm almost straight, about level with the shoulder. */
const ARM_FWD = 0.3, ARM_OUT = 0.3;

export interface SeatPoint { x: number; y: number; z: number }

/** Does someone in `seat` lean out to shoot? */
export const leansOut = (spec: VehicleSpec, seat: number): boolean => seat > 0 && !astride(spec) && !flies(spec);

/** Which way, for an aim `aim` in a vehicle heading `heading`: the right window (1), the left (-1),
 *  or the back (0). */
export function leanSide(heading: number, aim: number): 1 | -1 | 0 {
  const d = angleDiff(heading, aim);
  return Math.abs(d) > REAR ? 0 : d > 0 ? 1 : -1;
}

/** Where someone in `seat` sits: meters from the vehicle's middle, x forward, y to the driver's
 *  right, z the hips off the ground. On a saddle where there is one; else beside the driver (left-hand
 *  drive) and in rows behind, as game/carEye.ts seats your eyes. */
export function seatHips(spec: VehicleSpec, seat: number): SeatPoint {
  if (!seat && spec.wheelRadii && spec.eye && spec.seats === 1)
    return { x: spec.eye.x-.1, y: spec.eye.y, z: spec.eye.z-.78 };
  const s = spec.saddles?.[seat] ?? bedSpot(spec, seat);
  if (s) return { x: s.x, y: s.y ?? 0, z: s.z };
  const { length: l, width: w, height: h } = spec;
  const cab = h > CAB_OVER, tail = -l / 2 + 0.7;
  const x = cab ? l / 2 - 1.15 : -0.04 * l, y = (cab ? 0.3 : 0.22) * w, z = cab ? h * 0.74 - 0.75 : h * 0.76 - 0.65;
  if (seat <= 0) return { x, y: -y, z };
  if (spec.seats > 6) {
    const i = seat - 1, k = i % 4, row = Math.floor(i / 4), half = w / 2 - 0.32;
    return { x: Math.max(tail, x - 1.6 - row * 0.82), y: [-half, -half + 0.42, half - 0.42, half][k], z: z - 0.7 };
  }
  if (seat === 1) return { x, y, z };
  return { x: Math.max(tail, x - 0.85 * Math.floor(seat / 2)), y: seat % 2 ? y : -y, z };
}

/** The window's sill on `side` (1 right, -1 left), or an open top's or a pickup bed's side: sitting
 *  on it, the hips are here. */
function sill(spec: VehicleSpec, seatNo: number, seat: SeatPoint, side: 1 | -1): SeatPoint {
  const h = spec.height;
  return { x: seat.x, y: side * (spec.width / 2 - 0.04), z: exposed(spec, seatNo) ? seat.z + 0.12 : h > CAB_OVER ? h * 0.55 : h * 0.6 };
}

/** Is the window on `side` the driver's, beside this passenger? Then they can't get to it: they sit
 *  up on their own window's frame instead and fire over the roof. */
function driverThatSide(spec: VehicleSpec, seatNo: number, side: 1 | -1): boolean {
  const d = seatHips(spec, 0), s = seatHips(spec, seatNo);
  return Math.abs(d.x - s.x) < 0.5 && Math.sign(d.y) === side && Math.sign(s.y) === -side;
}

/** The hips leaned out `k` of the way (0 seated, 1 out) for `side`: on that window's sill, or up
 *  on their own window's frame to fire over the roof when that window's the driver's, or kneeling. */
export function leanHips(spec: VehicleSpec, seatNo: number, side: 1 | -1 | 0, k: number): SeatPoint {
  const seat = seatHips(spec, seatNo);
  const over = side !== 0 && driverThatSide(spec, seatNo, side);
  const to = side === 0 ? { x: seat.x - 0.15, y: seat.y, z: seat.z + KNEEL }
    : over ? { ...sill(spec, seatNo, seat, side === 1 ? -1 : 1), z: sill(spec, seatNo, seat, side).z + OVER } : sill(spec, seatNo, seat, side);
  return { x: seat.x + (to.x - seat.x) * k, y: seat.y + (to.y - seat.y) * k, z: seat.z + (to.z - seat.z) * k };
}

/** Where `gun` fires from leaned right out (world meters, z off the ground under the vehicle's
 *  `alt`): what the server fires from. Held as on foot (shared/sim/gunHold.ts: a handgun out at arm's
 *  length, a long gun to the shoulder), someone seated drawn SEATED_S the size. */
export function leanMuzzle(spec: VehicleSpec, seatNo: number, x: number, y: number, alt: number, heading: number, aim: number, gun: WeaponSpec): { x: number; y: number; z: number } {
  const side = leanSide(heading, aim), hips = leanHips(spec, seatNo, side, 1), a = aim - heading;
  const tilt = side === 0 ? TILT_BACK : TILT_SIDE;
  // The shoulders tipped out past the sill (or up toward the back window); the gun's shoulder, as far
  // toward that way as the aim turns it, dips with the tip (as render/leanOut.ts draws it). Then the
  // gun as it's held, turned to the aim.
  const o = SHOULDER_R[2] * SEATED_S * (side === 0 ? Math.sin(a) : side * Math.cos(a));
  const out = Math.sin(tilt) * SHOULDER_UP + o * (Math.cos(tilt) - 1), dip = o * Math.sin(tilt);
  const lx = hips.x - (side === 0 ? out : 0), ly = hips.y + side * out;
  const m = raisedMuzzle(gun, gun.hold !== 'one');
  const fwd = m.fwd * SEATED_S, right = m.right * SEATED_S;
  return toWorld(x, y, heading, lx + Math.cos(a) * fwd - Math.sin(a) * right, ly + Math.sin(a) * fwd + Math.cos(a) * right,
    alt + hips.z + Math.cos(tilt) * SHOULDER_UP - dip + (m.up - SHOULDER_R[1]) * SEATED_S);
}

/** A vehicle's point (x forward, y to the right, z up) in the world, the vehicle at (x, y) heading `heading`. */
function toWorld(x: number, y: number, heading: number, lx: number, ly: number, z: number): { x: number; y: number; z: number } {
  const c = Math.cos(heading), s = Math.sin(heading);
  return { x: x + lx * c - ly * s, y: y + lx * s + ly * c, z };
}

/** Does the driver of `spec` put an arm out of their window to shoot? The other hand stays on the
 *  wheel. Not astride (a bike's rider shoots one-handed off the bars) or flying, nor where the
 *  driver works a mounted gun instead (combat/fire.ts activeWeapon). */
export const armsOut = (spec: VehicleSpec, seat: number): boolean => seat === 0 && !astride(spec) && !flies(spec) && !spec.weapons?.length;

/** The driver's window: the side they sit on (1 right, -1 left). */
export const driverSide = (spec: VehicleSpec): 1 | -1 => (seatHips(spec, 0).y > 0 ? 1 : -1);

/** The driver's arm is out of the window only while they shoot: it goes back in this long (s, the
 *  least and the most, picked at random each shot) after the last one. */
export const ARM_HOLD = [0.75, 1.5] as const;

/** Aimed this far (rad) past dead ahead toward the far side, the driver swaps hands: the near one
 *  on the wheel and the gun arm across the passenger's seat; back past it the other way, they swap
 *  back (so it doesn't flip to and fro about straight ahead). */
export const SWAP = 0.12;
/** Reaching across, the body leans over toward the passenger's seat this far (rad, client
 *  render/leanOut.ts), and the hand holds the gun this far in from the far window, ahead of the
 *  hips, under the shoulder's height (m). */
export const TILT_ACROSS = 0.5;
const ACROSS_IN = 0.35, ACROSS_FWD = 0.35, ACROSS_DOWN = 0.1;

/** Is the driver's gun arm across the car for an aim `rel` from the heading (rad, + to the right),
 *  `was` it last time (undefined: just started)? Past SWAP to the far side it goes across; past SWAP
 *  back toward their own window it comes back. */
export function armAcross(spec: VehicleSpec, rel: number, was: boolean | undefined): boolean {
  const toward = Math.atan2(Math.sin(rel), Math.cos(rel)) * driverSide(spec); // + toward their own window
  if (was === undefined) return toward < 0;
  return was ? toward < SWAP : toward < -SWAP;
}

/** Where the driver's hand holds the gun out of their window, `k` of the way out (0 in their lap),
 *  in the vehicle's frame; `across`: over the passenger's seat at the far window instead. */
export function armHand(spec: VehicleSpec, k: number, across = false): SeatPoint {
  const seat = seatHips(spec, 0), side = driverSide(spec);
  const shoulder = seat.z + SHOULDER_UP;
  const lap = { x: seat.x + 0.3, y: seat.y - side * 0.12, z: seat.z + 0.25 };
  const out = across ? { x: seat.x + ACROSS_FWD, y: -side * (spec.width / 2 - ACROSS_IN), z: shoulder - ACROSS_DOWN }
    : { x: seat.x + ARM_FWD, y: side * (spec.width / 2 + ARM_OUT), z: shoulder - 0.02 };
  return { x: lap.x + (out.x - lap.x) * k, y: lap.y + (out.y - lap.y) * k, z: lap.z + (out.z - lap.z) * k };
}

/** Where the driver's gun fires from, the arm out of the window (or `across` the car at the far
 *  one) and the gun turned to the aim. */
export function armMuzzle(spec: VehicleSpec, x: number, y: number, alt: number, heading: number, aim: number, gun: WeaponSpec, across = false): { x: number; y: number; z: number } {
  const hand = armHand(spec, 1, across), a = aim - heading, tip = gunTip(gun) * SEATED_S;
  return toWorld(x, y, heading, hand.x + Math.cos(a) * tip, hand.y + Math.sin(a) * tip, alt + hand.z);
}
