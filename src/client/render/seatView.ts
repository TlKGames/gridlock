import { groundAt } from '../../shared/world/terrain';
import { LEVEL_BAND } from '../../shared/world/levels';
// Sat down (server systems/seating.ts), the camera comes down out of the top-down view into your eyes,
// looking the way the seat faces, the way the bar games' screens put you at the oche; it stays there
// until you stand, then pulls back up. Sat there, you look round with the mouse (where it is on the
// screen) or the right stick (held over, springing back). The same view takes you out of your own
// eyes on foot or driving (\ or L3: first person, then a chase view behind you). Laid over the
// top-down camera (render/camera.ts), which keeps
// running underneath: the view blends from wherever it has the camera to your eyes and back, so
// leaving it lands exactly where top-down play picks up.
import * as THREE from 'three';
import type { Interior } from '../../shared/world/interiors';
import { ROOF_MIN } from '../../shared/sim/roofWalk';
import { fovZoom } from '../game/viewSettings';
import { SCOPE_ZOOM } from './camera';

/** How long the camera takes to come down to your eyes, and back up (s). */
const ZOOM_S = 0.9;
/** Eye height sitting (m), and how far forward of the middle of your head (clear of your face). */
const EYE_H = 1.18, EYE_FWD = 0.12;
/** Looking a little down, at the table or the bar in front of you (rad). */
const TILT = 0.12;
/** The near plane at your eyes (m): the chase camera's is far too far for a room. */
const NEAR = 0.05;
/** The ceiling: a dark plaster, run out over the tops of the walls. */
const CEILING = '#2b2723', OVER = 0.4;
/** How far your head turns, the mouse at the screen's edge or the stick all the way (rad): round
 *  over either shoulder, up to the ceiling, down at your lap; and how quickly it follows (1/s). */
const LOOK_YAW = 1.75, LOOK_UP = 0.6, LOOK_DOWN = 0.75, LOOK_RATE = 8;
/** How quickly a chase view swings round after a turning vehicle (1/s). */
const SWING = 4;
/** Aim held in first person: the view closes in this much (camera zoom, 1 + this), at this pace
 *  (1/s), the same in and out. In the chase view it goes over your right shoulder instead: this far
 *  out to the side (m), this share of the way in, and only a little zoom (you stay in shot). */
const AIM_ZOOM = 0.5, AIM_RATE = 8;
const SHOULDER = 0.6, SHOULDER_IN = 0.35, SHOULDER_ZOOM = 0.12;
/** Hugging cover, the view comes down this far (m). */
const HUG_DROP = 0.22;
/** Looking up from behind, the chase camera stays this far over the floor, and at least this far
 *  back from you (m). */
const FLOOR_GAP = 0.3, MIN_BACK = 0.6;
/** On foot with a weapon out (not aiming) the chase view stands this share of SHOULDER aside too,
 *  so you aren't in the middle of the screen over what you're pointing at. */
const ARMED_SIDE = 0.85;

/** Where you sit; the room round you, to put its ceiling back on (top-down play has it off). */
/** `eye`: the eye (or the chase camera's pivot) above the floor. `pitch`: the look down, set outright
 *  (the mouse's, walking) rather than eased. `back`: the chase view, this far behind the pivot along
 *  the look (orbiting up as you look down). `smooth`: the view swings after a turning vehicle.
 *  `fwd`/`side`: the eye this far ahead of / to the right of (x, y) along `angle` (a driver's seat);
 *  `turn`: the head turned from `angle` (rad, + right), with `pitch`. `clear`: the eye's kept out of
 *  vehicles and solid things (on foot, at street level). */
export interface SeatSpot {
  x: number; y: number; floor: number; angle: number; room?: Pick<Interior, 'room' | 'wallH' | 'stairs'>;
  /** Collision strip for walking upstairs. The camera itself stays in map coordinates. */
  storey?: number;
  eye?: number; pitch?: number; back?: number; ceiling?: number; smooth?: boolean;
  /** A hitch change swaps the body without changing the vehicle ID. */
  /** Aircraft clearance above terrain. The pivot floor already includes it. */
  flightAlt?: number;
  vehicle?: number; body?: string; rail?: boolean; rear?: number; roof?: number;
  fwd?: number; side?: number; turn?: number; clear?: boolean;
  /** The lens: under 1 sees wider than the game's own (a driver's seat, to take in the road past the dash). */
  wide?: number;
}
/** The first thing solid on the line from (x0, y0) to (x1, y1) at `z` over the ground: how far
 *  along it (0..1), or null when clear (the client's collision world, shared/world/collision.ts). */
export type Blocker = (x0: number, y0: number, x1: number, y1: number, z: number) => number | null;
/** A chase camera stops this far (m) short of a wall, and eases back out at this rate (1/s). */
const WALL_GAP = 0.35, PULL_OUT = 3;

export class SeatView {
  /** 0 top-down, 1 at your eyes. */
  k = 0;
  /** The head turned from the seat's way (rad, + to the right) and tipped (rad, + down). */
  private yaw = 0;
  private pitch = 0;
  /** The way the view faces before the head turns (eased after a vehicle in the chase view). */
  private heading = 0;
  /** Aim held, eased 0..1. */
  private aim = 0;
  /** The aim zoom of the optic on the gun in your hands (shared/weaponParts.ts gunStats; 0: none). */
  optic = 0;
  /** Up against cover, aiming: the lean out (m, + right) and the hug (0..1), eased (game/coverView.ts). */
  lean = { side: 0, hug: 0 };
  /** On foot with a weapon out: the chase view sits over a shoulder; `shoulder` which (1 right, -1
   *  left: the player swaps it). The camera slides across, eased. */
  armed = false;
  shoulder = 1;
  private side = 0;
  private spot: SeatSpot | null = null;
  private near: number;
  private from = new THREE.Vector3();
  private pivot = new THREE.Vector3();
  private inverse = new THREE.Quaternion();
  private orbitYaw = 0;
  private orbit = new THREE.Euler(0, 0, 0, 'YXZ');
  private eye = new THREE.Vector3();
  private look = new THREE.Vector3();
  private toQ = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private up = new THREE.Vector3(0, 1, 0);

  /** The room's ceiling, facing down only: from above, coming down into the room, it isn't there. */
  private ceiling = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: CEILING }),
  );

  constructor(private cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    this.near = cam.near;
    this.ceiling.visible = false;
    scene.add(this.ceiling);
  }

  /** Whether the view's yours (far enough down that your own head would be in the way). */
  get inside(): boolean { return this.k > 0.55; }

  /** Keep the street end of a pullback attached to the displayed player, not the last
   *  frame before the switch. Furniture seats have no explicit pitch and stay put. */
  follow(x: number, y: number, floor: number, angle: number, room?: SeatSpot['room'], ceiling?: number, storey = 0): void {
    if (!this.k || this.spot?.pitch === undefined) return;
    this.spot.x = x;
    this.spot.y = y;
    this.spot.floor = floor;
    this.spot.room = room;
    this.spot.ceiling = ceiling;
    this.spot.storey = storey;
    if (this.spot.smooth) this.spot.angle = angle;
  }

  /** After the chase camera's placed this frame: `seat` while you sit, null standing; `look` where
   *  you're turning your head, -1..1 across and down (the mouse or the right stick: game/input.ts);
   *  `aim`: Aim held (right mouse or the left trigger), closing the view in. */
  apply(dt: number, seat: SeatSpot | null, look: { x: number; y: number }, aim = false): void {
    this.closeFoot = false;
    // Never ease out from walking distance into the back of a newly occupied
    // truck. Recheck the wall on this very frame, including after hitching.
    if (seat && (seat.vehicle !== this.spot?.vehicle || seat.body !== this.spot?.body)) {
      this.reach = -1;
      this.heading = seat.angle;
    }
    if (seat) this.spot = seat;
    this.aim += ((aim && seat ? 1 : 0) - this.aim) * Math.min(1, dt * AIM_RATE);
    // Your head turns after the mouse or the stick, quickly but not snapping; facing front again stood up.
    const ease = Math.min(1, dt * LOOK_RATE), lx = seat ? look.x : 0, ly = seat ? look.y : 0;
    this.yaw += (lx * LOOK_YAW - this.yaw) * ease;
    this.pitch += (ly * (ly > 0 ? LOOK_DOWN : LOOK_UP) - this.pitch) * ease;
    // Walking in first person the mouse is your head already (the way's the spot's angle): no easing.
    if (seat?.pitch !== undefined) { this.yaw = seat.turn ?? 0; this.pitch = seat.pitch - TILT; }
    const was = this.k;
    this.k = Math.max(0, Math.min(1, this.k + (seat ? dt : -dt) / ZOOM_S));
    if (this.k <= 0 || !this.spot) {
      if (was > 0) { this.cam.near = this.near; this.cam.zoom = 1; this.aim = 0; this.cam.updateProjectionMatrix(); this.ceiling.visible = false; }
      return;
    }
    const s = THREE.MathUtils.smootherstep(this.k, 0, 1), { x, y, floor, angle, room } = this.spot;
    // This backing plane belongs to the ground room, never to the moving
    // eye height on a stair, upper floor or roof.
    // Rooms with stairs already have a fitted ceiling around the stair opening.
    const base = room && !room.stairs ? groundAt((room.room.x0 + room.room.x1) / 2, (room.room.y0 + room.room.y1) / 2) : 0;
    this.ceiling.visible = !!room && !room.stairs && floor - base < ROOF_MIN;
    if (room && this.ceiling.visible) {
      const r = room.room;
      this.ceiling.scale.set(r.x1 - r.x0 + 2 * OVER, 1, r.y1 - r.y0 + 2 * OVER);
      this.ceiling.position.set((r.x0 + r.x1) / 2, base + room.wallH, (r.y0 + r.y1) / 2);
    }
    // A chase view swings round after the vehicle, not snapping with every twitch of the wheel.
    if (!this.spot.smooth || was <= 0) this.heading = angle;
    else {
      const delta = Math.atan2(Math.sin(angle - this.heading), Math.cos(angle - this.heading)) * Math.min(1, dt * SWING);
      // A terminus reverses travel by half a turn. Limit the initial swing.
      this.heading += this.spot.rail ? THREE.MathUtils.clamp(delta, -3 * dt, 3 * dt) : delta;
    }
    // The eye stays over the seat, facing its way; the head turns from there. A chase view hangs
    // `back` behind that point, looking along the same line.
    const head = this.heading, h = head + this.yaw, chase = !!this.spot.back;
    let p = TILT + this.pitch;
    let back = (this.spot.back ?? 0) * (1 - SHOULDER_IN * this.aim);
    const over = SHOULDER * Math.max(this.aim, this.armed && seat ? ARMED_SIDE : 0) * this.shoulder;
    this.side += (over - this.side) * Math.min(1, dt * AIM_RATE);
    // Up against cover, the view leans out past its edge and comes down a little (game/coverView.ts).
    const side = (chase ? this.side : this.spot.side ?? 0) + this.lean.side;
    let dx = Math.cos(h) * Math.cos(p), dy = -Math.sin(p), dz = Math.sin(h) * Math.cos(p);
    if (chase) {
      // Collision heights are relative to terrain. Probe at the lower end of
      // an aircraft boom so orbiting below it still respects nearby rooftops.
      const eye = this.spot.eye ?? EYE_H;
      const z = this.spot.flightAlt !== undefined ? this.spot.flightAlt + eye - Math.max(0, dy * back)
        : this.spot.rail ? floor + eye : this.spot.vehicle ? 1.6 : eye;
      const reach = this.clearBack(x + (this.spot.storey ?? 0) * LEVEL_BAND, y, back, dx, dz, side, head, z, dt);
      if (this.spot.rail && reach < back) {
        // A building beside the track leaves no space to pull in behind
        // the rider. Swing up at constant radius, clear of the next car.
        const run = Math.max(0.001, Math.cos(p) * reach / back);
        p = Math.acos(run);
        dx = Math.cos(h) * run; dy = -Math.sin(p); dz = Math.sin(h) * run;
      } else back = reach;
    } else this.reach = -1;
    const fwd = chase ? 0 : this.spot.fwd ?? EYE_FWD;
    // Looking up from behind, the camera comes in under your head rather than into the ground.
    if (chase && dy > 0) back = Math.min(back, Math.max(MIN_BACK, ((this.spot.flightAlt ?? 0) + (this.spot.eye ?? EYE_H) - FLOOR_GAP) / dy));
    if (chase && dy < 0 && this.spot.ceiling !== undefined) {
      const headroom = this.spot.ceiling - FLOOR_GAP - (this.spot.eye ?? EYE_H) + HUG_DROP * this.lean.hug;
      back = Math.min(back, Math.max(0, headroom / -dy));
    }
    this.closeFoot = chase && !this.spot.vehicle && !this.spot.rail && back < 0.85;
    // Your right is a quarter turn clockwise from the way you face (y runs south).
    this.eye.set(
      x + Math.cos(head) * fwd - dx * back - Math.sin(head) * side,
      floor + (this.spot.eye ?? EYE_H) - dy * back - HUG_DROP * this.lean.hug,
      y + Math.sin(head) * fwd - dz * back + Math.cos(head) * side,
    );
    // When a wall shortens the boom, lift over the roof instead of entering
    // the cargo. Fade this floor away beyond the tail for low bumper orbits.
    if (this.spot.roof !== undefined && this.spot.rear !== undefined &&
        (!this.spot.flightAlt || back < this.spot.back!)) {
      const past = Math.max(0, back * Math.cos(p) - this.spot.rear);
      const safe = Math.min(this.spot.roof + 0.25, (this.spot.ceiling ?? Infinity) - FLOOR_GAP);
      this.eye.y = Math.max(this.eye.y, floor + safe - past * 0.5);
    }
    // On foot, a van parked against you or a container you're pressed to mustn't swallow your eyes.
    if (this.spot.clear && !this.spot.storey && this.pushOut) {
      const p = { x: this.eye.x, y: this.eye.z };
      this.pushOut(p, this.spot.eye ?? EYE_H);
      this.eye.x = p.x; this.eye.z = p.y;
    }
    this.look.set(this.eye.x + dx, this.eye.y + dy, this.eye.z + dz);
    this.m.lookAt(this.eye, this.look, this.up);
    this.toQ.setFromRotationMatrix(this.m);
    if (s === 1) {
      this.cam.position.copy(this.eye);
      this.cam.quaternion.copy(this.toQ);
    } else {
      // Blend the offsets in each camera's own axes. The overhead lead therefore
      // shrinks with distance instead of swinging the player out of frame.
      this.pivot.set(x, floor + (this.spot.eye ?? EYE_H) - HUG_DROP * this.lean.hug, y);
      this.from.subVectors(this.cam.position, this.pivot).applyQuaternion(this.inverse.copy(this.cam.quaternion).invert());
      this.eye.sub(this.pivot).applyQuaternion(this.inverse.copy(this.toQ).invert());
      // Top faces north, with a small roll from camera shake. Unwrap the heading
      // throughout the switch so crossing south cannot reverse a half-finished turn.
      const north = -Math.atan2(this.cam.up.x, -this.cam.up.z);
      const turn = -h - Math.PI / 2 - north;
      if (was === 0 || was === 1) this.orbitYaw = 0;
      const delta = turn - this.orbitYaw;
      this.orbitYaw += Math.atan2(Math.sin(delta), Math.cos(delta));
      // Tilt before swinging north. A long overhead radius at street pitch
      // would sweep through nearby buildings, especially on a narrow sidewalk.
      const tilt = s * s * s * s;
      const yaw = 1 - (1 - s) * (1 - s);
      this.orbit.set(THREE.MathUtils.lerp(-Math.PI / 2, -p, tilt), north + this.orbitYaw * yaw, 0);
      this.cam.quaternion.setFromEuler(this.orbit);
      this.cam.position.lerpVectors(this.from, this.eye, s).applyQuaternion(this.cam.quaternion).add(this.pivot);
    }
    // The near plane comes in as the camera does (only once it's close: from up high it'd cost depth).
    this.cam.near = THREE.MathUtils.lerp(this.near, NEAR, s * s);
    // In your eyes a fitted optic magnifies more the further its top-down zoom closes in (render/camera.ts).
    const mag = chase ? SHOULDER_ZOOM : (1 + AIM_ZOOM) * (this.optic ? (SCOPE_ZOOM / this.optic) ** 2 : 1) - 1;
    // In your eyes, the field of view you chose (game/viewSettings.ts); a seat's lens opens out from it.
    const lens = (this.spot.wide ?? 1) * (chase ? 1 : fovZoom());
    this.cam.zoom = THREE.MathUtils.lerp(1, lens, s) * (1 + mag * this.aim * s);
    this.cam.updateProjectionMatrix();
  }

  /** Hide the local body when the boom retracts inside the head. */
  closeFoot = false;
  /** Walls and other solid things between the camera and its pivot (set by the game). */
  blocker: Blocker | null = null;
  /** Moves a point at `z` over the ground out of anything solid it's inside (set by the game). */
  pushOut: ((p: { x: number; y: number }, z: number) => void) | null = null;
  /** How far back the chase camera is now (m), pulled in by a wall and easing back out. */
  private reach = -1;

  /** A chase camera behind a wall would show the wall: it comes in short of it at once, and eases
   *  back out once there's room. */
  private clearBack(x: number, y: number, back: number, dx: number, dz: number, side: number, head: number, z: number, dt: number): number {
    const flat = Math.hypot(dx, dz) || 1;
    const tx = x - dx * back - Math.sin(head) * side, ty = y - dz * back + Math.cos(head) * side;
    const t = this.blocker?.(x, y, tx, ty, Math.max(0.3, z - 0.4)) ?? null;
    const room = t === null ? back : Math.max(0, t * back - WALL_GAP / flat);
    this.reach = this.reach < 0 || room < this.reach ? room : this.reach + (room - this.reach) * Math.min(1, dt * PULL_OUT);
    return Math.min(back, this.reach);
  }
}
