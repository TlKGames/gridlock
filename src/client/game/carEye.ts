// Your eyes in a vehicle (first person, game/viewMode.ts): where the driver's head is, from the
// vehicle's own `eye` when its pack gives one, else worked out from its size; and your head turning
// in there with the mouse or the right stick, held within what a neck does, and staying where you
// leave it (letting go of the stick doesn't swing it back to the road).
import type { VehicleSpec } from '../../shared/packs';
import { passengerEye, sizeBasedEye } from './seatLayout';
import type { Input } from './input';
import { vehicleModel } from '../render/models';
import { bedSpot } from '../../shared/sim/truckBed';

export interface EyePoint { x: number; y: number; z: number }

/** A rider's eye over the saddle (m). */
const RIDER_EYE = 0.8;
/** On a motorcycle the head's down over the tank, chin toward the gauges. */
const BIKE_EYE = 0.62;
/** Sat down, the eyes over the hips and ahead of them (m; render/seated.ts draws them so). */
export const BED_EYE_UP = 0.77, BED_EYE_AHEAD = 0.1;

/** Meters from the vehicle's middle: x forward, y to the driver's right, z off the ground, for
 *  `seat` (0: the driver's). A passenger on a saddle is on theirs; in a seat, beside the driver
 *  (seat 1) or in the rows behind. */
export function eyePoint(spec: VehicleSpec, seat = 0): EyePoint {
  if (seat <= 0) return driverEye(spec);
  const s = spec.saddles?.[seat], b = bedSpot(spec, seat);
  return s ? saddleEye(spec, s) : b ? bedEye(b) : passengerEye(spec, driverEye(spec), seat, vehicleModel(spec.bodyModelId ?? spec.id)?.seatEyes?.[seat]);
}

/** Sat in a pickup's bed (shared/sim/truckBed.ts): over the hips, a little ahead of them the way
 *  they face. */
function bedEye(b: NonNullable<VehicleSpec['bed']>[number]): EyePoint {
  return { x: b.x + Math.cos(b.facing) * BED_EYE_AHEAD, y: b.y + Math.sin(b.facing) * BED_EYE_AHEAD, z: b.z + BED_EYE_UP };
}

type Saddle = NonNullable<VehicleSpec['saddles']>[number];

/** Up the rider's back as they lean (forward, tucked on a sports bike; back on a chopper). */
function saddleEye(spec: VehicleSpec, s: Saddle): EyePoint {
  const lean = s.lean ?? 0, r = spec.movement === 'bike' ? BIKE_EYE : RIDER_EYE;
  return { x: s.x + r * Math.sin(lean) - 0.05, y: s.y ?? 0, z: s.z + r * Math.cos(lean) };
}

/** The pack's word first, then the model's own cabin (art/car.py marks it), then the saddle, then a
 *  guess from the size. */
function driverEye(spec: VehicleSpec): EyePoint {
  if (spec.eye) return spec.eye;
  const built = vehicleModel(spec.bodyModelId ?? spec.id)?.eye;
  if (built) return built;
  const s = spec.saddles?.[0];
  if (s) return saddleEye(spec, s);
  return sizeBasedEye(spec);
}

/** The ground a closed vehicle's cabin covers at (x, y) heading `angle` (rad), as a box square to
 *  the map that rain is kept out of (render/weather.ts); null on a bike, a horse or an open car (its
 *  saddles), where it falls on you. */
export function cabinBox(spec: VehicleSpec, x: number, y: number, angle: number): { x0: number; y0: number; x1: number; y1: number } | null {
  if (spec.movement === 'bike' || spec.saddles?.length) return null;
  const hl = spec.length * 0.45, hw = spec.width * 0.45, c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
  const ex = c * hl + s * hw, ey = s * hl + c * hw;
  return { x0: x - ex, y0: y - ey, x1: x + ex, y1: y + ey };
}

/** Where the head rests (rad, + down): a rider looks down the road over the bike's gauges; in a
 *  seat you look straight out of the windshield. */
export function restPitch(spec: VehicleSpec): number {
  return spec.movement === 'bike' ? 0.38 : 0;
}

/** How far your head sways (m a m/s² of the car's pull) and how far it can (m): thrown out of a
 *  turn, forward under braking and back as it pulls away; and the nod (rad a m/s²). */
const SWAY = 0.008, SWAY_MAX = 0.07, NOD = 0.004, NOD_MAX = 0.03, SWAY_RATE = 6;

/** Your head moving with the car under you (not on a bike: the rider leans with it). */
export class HeadSway {
  side = 0;
  fwd = 0;
  pitch = 0;
  private last: { at: number; angle: number; speed: number } | null = null;

  /** Each frame in the seat: the car's heading (rad) and velocity (m/s). */
  step(spec: VehicleSpec, angle: number, vx: number, vy: number): { side: number; fwd: number; pitch: number } {
    const at = performance.now() / 1000, speed = vx * Math.cos(angle) + vy * Math.sin(angle), l = this.last;
    this.last = { at, angle, speed };
    const dt = l ? at - l.at : 0;
    if (!l || dt <= 0 || dt > 0.2 || spec.movement === 'bike') return this;
    // A turn to the right (heading rising) throws you left; braking throws you forward.
    const lat = speed * Math.atan2(Math.sin(angle - l.angle), Math.cos(angle - l.angle)) / dt, lon = (speed - l.speed) / dt;
    const k = Math.min(1, dt * SWAY_RATE), clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    this.side += (clamp(-lat * SWAY, SWAY_MAX) - this.side) * k;
    this.fwd += (clamp(-lon * SWAY, SWAY_MAX * 0.7) - this.fwd) * k;
    this.pitch += (clamp(-lon * NOD, NOD_MAX) - this.pitch) * k;
    return this;
  }

  /** Out of the seat: settled again next time in. */
  off(): void { this.last = null; this.side = this.fwd = this.pitch = 0; }
}

/** How far the head turns in a vehicle (rad): round over either shoulder, up, down at the dash. */
const TURN = 1.9, UP = 0.6, DOWN = 0.8;

export class HeadLook {
  /** The head turned from the vehicle's heading (rad, + right) and tipped (rad, + down). */
  yaw = 0;
  pitch = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private on = false;

  /** Each frame in a vehicle's first person: the head after the mouse or stick (they turn
   *  `input.fpYaw`/`fpPitch`, game/input.ts), the turn taken as a change since last frame. */
  step(input: Input, rest = 0, initialYaw = 0): { yaw: number; pitch: number } {
    if (!this.on) { this.on = true; this.yaw = initialYaw; this.pitch = rest; this.lastYaw = input.fpYaw; this.lastPitch = input.fpPitch; }
    const dy = input.fpYaw - this.lastYaw, dp = input.fpPitch - this.lastPitch;
    this.lastYaw = input.fpYaw; this.lastPitch = input.fpPitch;
    this.yaw = Math.max(-TURN, Math.min(TURN, this.yaw + dy));
    this.pitch = Math.max(-UP, Math.min(DOWN, this.pitch + dp));
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** The head's turn from the heading while you're looking out of the seat, else null. */
  get looking(): number | null { return this.on ? this.yaw : null; }

  /** Out of the seat's view (on foot, chase, top-down): next time in, you look ahead again. */
  off(): void { this.on = false; }
}
