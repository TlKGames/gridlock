// The views out of the top-down camera, stepped through with \ (or L3 on a controller): first
// person, out of your own eyes; then a chase view, from behind you (or your vehicle); then back to
// the top-down view. On foot in either, the mouse (or the right stick) turns you and W/A/S/D walk the
// way you look (game/input.ts, steering.ts); in a vehicle you sit at the driver's eyes and turn your
// head (game/carEye.ts). Where the camera goes is render/seatView.ts.
import { stanceDrop } from '../../shared/sim/combatStance';
import type { VehicleSpec } from '../../shared/packs';
import type { OwnState } from '../render/worldView';
import type { SeatSpot, SeatView } from '../render/seatView';
import type { Input } from './input';
import { eyePoint, HeadLook, HeadSway, restPitch } from './carEye';
import { SEAT_BACK } from './seatLayout';
import { ChaseOrbit } from './chaseOrbit';
import { CHASE_ZOOM } from './cameraZoom';
import { afloat } from '../render/boats';

export type ViewMode = 'top' | 'first' | 'chase';

export const nextView = (m: ViewMode): ViewMode => (m === 'top' ? 'first' : m === 'first' ? 'chase' : 'top');

/** Standing eye height (m). */
const EYE_FOOT = 1.65;
/** The chase view: on foot, this far behind your shoulders; in a vehicle, this far behind and
 *  this far over its middle, looking this far down (rad). */
const CHASE_FOOT = 3.2, CHASE_FOOT_H = 1.75;
const CHASE_CAR = 7, CHASE_CAR_H = 1.6, CHASE_CAR_TILT = 0.24;
/** A chase camera stops this far (m) under the ceiling or the floor above you. */
const CEIL_GAP = 0.3;
const head = new HeadLook(), sway = new HeadSway(), orbit = new ChaseOrbit();

/** Looking out of a vehicle's seat, or swinging its chase view round: the turn from its heading
 *  (rad), where a drive-by goes (game/steering.ts); null in any other view. */
export const seatLook = (): number | null => head.looking ?? orbit.looking;

/** The most a chase camera `back` behind a pivot `eye` over the floor may look down (rad) before it
 *  would rise into a ceiling `ceil` over the floor: it stops there, and can go no higher. */
function ceilingPitch(ceil: number | undefined, eye: number, back: number): number {
  if (ceil === undefined) return Infinity;
  return Math.asin(Math.max(-1, Math.min(1, (ceil - CEIL_GAP - eye) / back)));
}

/** Where the camera goes in a view: `at` where you are drawn (upstairs: over your building), `floor`
 *  the ground or floor under you, `room` the walk-in room you're in (its ceiling goes back on),
 *  `riding` the vehicle you're in, `seat` yours in it (0: the driver's). `ceil`: the ceiling or the
 *  floor above, over `floor` (m), which a chase camera stops under; undefined in the open. */
export function viewSpot(mode: ViewMode, own: OwnState, at: { x: number; y: number }, floor: number, input: Input, room?: SeatSpot['room'], riding?: VehicleSpec, seat = 0, ceil?: number, view?: SeatView): SeatSpot | null {
  const chase = mode === 'chase';
  if (mode === 'top' || chase || !own.vid) { head.off(); sway.off(); }
  if (mode === 'top' || !chase || !own.vid) orbit.off();
  if (mode === 'top') {
    view?.follow(at.x, at.y, floor, own.angle);
    return null;
  }
  const base = { x: at.x, y: at.y, floor, ...(room && !own.vid ? { room } : {}) };
  // The chase view's distance, zoomed in or out by the wheel or the stick (game/cameraZoom.ts).
  const zoom = chase ? CHASE_ZOOM.now() : 1;
  if (own.vid) {
    if (chase) {
      // The right stick or the mouse swings it round the vehicle (game/chaseOrbit.ts).
      const back = CHASE_CAR * zoom, cap = ceilingPitch(ceil, CHASE_CAR_H, back) - CHASE_CAR_TILT;
      const o = orbit.step(input, Math.hypot(own.vx, own.vy), cap);
      return { ...base, angle: own.angle, eye: CHASE_CAR_H, back, turn: o.yaw, pitch: CHASE_CAR_TILT + o.pitch, smooth: true };
    }
    const e = riding ? eyePoint(riding, seat) : { x: 0.12, y: 0, z: 1.3 };
    const look = head.step(input, riding ? restPitch(riding) : 0);
    // Your head goes with the car's pull: out of a turn, forward when it brakes.
    const s = riding ? sway.step(riding, own.angle, own.vx, own.vy) : sway;
    return { ...base, angle: own.angle, eye: e.z - (riding ? afloat(riding) : 0), fwd: e.x - SEAT_BACK + s.fwd, side: e.y + s.side, turn: look.yaw, pitch: look.pitch + s.pitch };
  }
  // The chase boom shortens against the ceiling while the player's look stays free.
  const back = CHASE_FOOT * zoom;
  const eye = (chase ? CHASE_FOOT_H : EYE_FOOT) - stanceDrop(own.pose?.crouch ?? own.crouched);
  const clearance = ceil ?? room?.wallH;
  return { ...base, angle: input.fpYaw, pitch: input.fpPitch, eye, ...(chase ? { back, ceiling: clearance } : { clear: !room }) };
}
