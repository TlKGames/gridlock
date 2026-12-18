import { isWayStrip } from '../../shared/world/levels';
// The views out of the top-down camera, stepped through with \ (or L3 on a controller): first
// person, out of your own eyes; then a chase view, from behind you (or your vehicle); then back to
// the top-down view. On foot in either, the mouse (or the right stick) turns you and W/A/S/D walk the
// way you look (game/input.ts, steering.ts); in a vehicle you sit at the driver's eyes and turn your
// head (game/carEye.ts). Where the camera goes is render/seatView.ts.
import { flies, onRails } from '../../shared/sim/kinds';
import { stanceDrop } from '../../shared/sim/combatStance';
import type { VehicleSpec } from '../../shared/packs';
import type { OwnState } from '../render/worldView';
import type { SeatSpot, SeatView } from '../render/seatView';
import type { Input } from './input';
import { eyePoint, HeadLook, HeadSway, restPitch } from './carEye';
import { SEAT_BACK } from './seatLayout';
import { vehicleChase } from './vehicleChase';
import { ChaseOrbit } from './chaseOrbit';
import { CHASE_ZOOM } from './cameraZoom';
import { afloat } from '../render/boats';

export type ViewMode = 'top' | 'first' | 'chase';

export const nextView = (m: ViewMode): ViewMode => (m === 'top' ? 'first' : m === 'first' ? 'chase' : 'top');

/** Standing eye height (m). */
const EYE_FOOT = 1.65;
const CHASE_FOOT = 3.2, CHASE_FOOT_H = 1.75;
const head = new HeadLook(), sway = new HeadSway(), orbit = new ChaseOrbit();

/** Looking out of a vehicle's seat, or swinging its chase view round: the turn from its heading
 *  (rad), where a drive-by goes (game/steering.ts); null in any other view. */
export const seatLook = (): number | null => head.looking ?? orbit.looking;

/** Where the camera goes in a view: `at` where you are drawn (upstairs: over your building), `floor`
 *  the ground or floor under you, `room` the walk-in room you're in (its ceiling goes back on),
 *  `riding` the vehicle you're in, `seat` yours in it (0: the driver's). `ceil`: the ceiling or the
 *  floor above, over `floor` (m), which a chase camera stops under; undefined in the open. */
export function viewSpot(mode: ViewMode, own: OwnState, at: { x: number; y: number; f?: number }, floor: number, input: Input, room?: SeatSpot['room'], riding?: VehicleSpec, seat = 0, ceil?: number, view?: SeatView): SeatSpot | null {
  const chase = mode === 'chase';
  const rail = riding && onRails(riding);
  const heading = orbit.railHeading(rail ? own.vid : 0, own.angle, own.vx, own.vy);
  if (mode === 'top' || chase || !own.vid) { head.off(); sway.off(); }
  if (mode === 'top' || !chase || !own.vid) orbit.off();
  const storey = !own.vid && at.f && !isWayStrip(at.f) ? at.f : 0;
  if (mode === 'top') {
    view?.follow(at.x, at.y, floor, heading, room, ceil, storey);
    return null;
  }
  const base = { x: at.x, y: at.y, floor, ...(room && !own.vid ? { room } : {}) };
  // The chase view's distance, zoomed in or out by the wheel or the stick (game/cameraZoom.ts).
  const zoom = chase ? CHASE_ZOOM.now() : 1;
  if (own.vid) {
    if (chase) {
      // The right stick or the mouse swings it round the vehicle (game/chaseOrbit.ts).
      const spot = vehicleChase(at.x, at.y, floor, heading, own.vid, riding, zoom, ceil, orbit, input, Math.hypot(own.vx, own.vy));
      if (riding && flies(riding) && own.alt > 0) spot.flightAlt = own.alt;
      return spot;
    }
    const e = riding ? eyePoint(riding, seat) : { x: 0.12, y: 0, z: 1.3 };
    if (riding?.runners && own.trailer !== undefined) {
      const hitch = riding.trailer!.hitch!;
      base.x -= hitch * Math.cos(own.angle);
      base.y -= hitch * Math.sin(own.angle);
      e.x += hitch;
    }
    // A passenger looks out through the nearest window, clear of the next car.
    const look = head.step(input, riding ? restPitch(riding) : 0, rail ? Math.sign(e.y) * 1.25 : 0);
    // Your head goes with the car's pull: out of a turn, forward when it brakes.
    const s = riding ? sway.step(riding, own.angle, own.vx, own.vy) : sway;
    return { ...base, angle: riding?.runners ? own.trailer ?? own.angle : own.angle, eye: e.z - (riding ? afloat(riding) : 0), fwd: e.x - SEAT_BACK + s.fwd, side: e.y + s.side, turn: look.yaw, pitch: look.pitch + s.pitch };
  }
  // The chase boom shortens against the ceiling while the player's look stays free.
  const back = CHASE_FOOT * zoom;
  const eye = (chase ? CHASE_FOOT_H : EYE_FOOT) - stanceDrop(own.pose?.crouch ?? own.crouched);
  const clearance = ceil ?? room?.wallH;
  return { ...base, storey, angle: input.fpYaw, pitch: input.fpPitch, eye, ...(chase ? { back, ceiling: clearance } : { clear: !room }) };
}
