import type { VehicleSpec } from '../../shared/packs';
import type { EyePoint } from './carEye';

/** In a vehicle's seat the eye is this far back from where the cabin puts it (m: sat back against
 *  the headrest, not leaning into the dash; a cab-over's own point is up against its windshield).
 *  As on foot, none of you is drawn there (render/seated.ts, worldView.ts ride), so nothing of you
 *  is in the way; the lens is the one on foot (the field of view setting). */
export const SEAT_BACK = 0.22;

/** Over this tall (m) it's a cab-over: a bus, a truck, a fire engine. The driver sits at the front. */
const CAB_OVER = 2.6;

/** Driver position for a pack with neither an authored eye nor a saddle. */
export function sizeBasedEye(spec: VehicleSpec): EyePoint {
  const { length: l, width: w, height: h } = spec;
  // Sitting eye height runs with the roof: about 1.0 m in a sports car, 1.15 in a saloon, 1.4 in an
  // SUV, 2.4 up in a truck cab. Left-hand drive: the driver's left of the middle.
  if (h > CAB_OVER) return { x: l / 2 - 1.15, y: -0.3 * w, z: h * 0.74 };
  return { x: -0.04 * l, y: -0.22 * w, z: h * 0.76 + 0.05 };
}

/** Beside the driver, mirrored; then in pairs, a seat's pitch further back each row. A bus (more
 *  than six seats) has rows four abreast from behind the driver, an aisle down the middle, and you
 *  sit lower than its driver. Never past the tail. */
export function passengerEye(spec: VehicleSpec, e: EyePoint, seat: number, at?: [number, number, number]): EyePoint {
  if (at) return { x: at[0], y: at[1], z: at[2] };
  // The L's doors are at ±0.28 of its length (art/train.py). Four pairs
  // of window seats fit between them, above the 2.05 m window sill.
  if (spec.id === 'metro') {
    const row = Math.floor((seat - 1) / 2);
    return { x: (1.5 - row) * 1.1 + SEAT_BACK, y: (seat % 2 ? -1 : 1) * (spec.width / 2 - 0.42), z: 2.45 };
  }
  const tail = -spec.length / 2 + 0.7;
  if (spec.seats > 6) {
    const i = seat - 1, k = i % 4, row = Math.floor(i / 4), half = spec.width / 2 - 0.32;
    return { x: Math.max(tail, e.x - 1.6 - row * 0.82), y: [-half, -half + 0.42, half - 0.42, half][k], z: e.z - 0.7 };
  }
  if (seat === 1) return { ...e, y: -e.y };
  return { x: Math.max(tail, e.x - 0.85 * Math.floor(seat / 2)), y: seat % 2 ? -e.y : e.y, z: e.z - 0.02 };
}
