import type { VehicleSpec } from '../../shared/packs';
import { onRails } from '../../shared/sim/kinds';
import { hitchOffset } from '../../shared/sim/trailer';
import { afloat } from '../render/boats';
import type { SeatSpot } from '../render/seatView';
import type { ChaseOrbit } from './chaseOrbit';

const TILT = 0.24, CEIL_GAP = 0.3, ROAD_AHEAD = 30;
const RISE = Math.sin(TILT), RUN = Math.cos(TILT);

/** Keep the compact's framing. Add the extra rear overhang outside the zoom
 * multiplier so zooming in can't put the camera back inside a long vehicle.
 * A trailer can swing either way, so reserve its full reach even in turns. */
export function vehicleChase(x: number, y: number, floor: number, angle: number, vid: number,
  spec: VehicleSpec | undefined, zoom: number, ceil: number | undefined, orbit: ChaseOrbit,
  input: { fpYaw: number; fpPitch: number }, speed: number): SeatSpot {
  const trailer = spec?.trailer;
  const rear = spec && trailer ? hitchOffset(spec) + trailer.length : (spec?.length ?? 4) / 2;
  const cab = spec ? spec.height - afloat(spec) : 0;
  const roof = Math.max(cab, trailer?.height ?? 0);
  const extra = Math.max(0, rear - 2) * 1.3 + Math.max(0, roof - 1.8);
  const back = 7 * zoom + extra;
  if (spec && onRails(spec)) {
    // Sight along the roofs even at the closest zoom. A low bumper orbit
    // would put the next carriage between the camera and the rider.
    const o = orbit.step(input, speed, 0.65);
    return { x, y, floor, angle, eye: roof, back, turn: o.yaw, pitch: Math.max(0.32, 0.62 + o.pitch),
      smooth: true, vehicle: vid, body: spec.id, rail: true };
  }
  // At normal zoom the ray to the lane 30 m beyond the nose should clear
  // the cab. Lift only as needed, so the rear stays in frame below the road.
  const normal = 7 + extra;
  const laneEye = cab * (1 + (normal * RUN + (spec?.length ?? 0) / 2) / ROAD_AHEAD) - normal * RISE;
  const limit = ceil === undefined ? Infinity : ceil - CEIL_GAP;
  const eye = Math.min(limit, Math.max(1.6, roof * 0.5, Math.min(cab, laneEye + 0.1)));
  const cap = Math.asin(Math.min(1, (limit - eye) / back));
  const o = orbit.step(input, speed, cap - TILT);
  return { x, y, floor, angle, eye, back, turn: o.yaw, pitch: Math.min(cap, TILT + o.pitch),
    smooth: true, vehicle: vid, body: spec?.id, ceiling: ceil, roof, rear };
}
