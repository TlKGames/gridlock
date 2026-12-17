// Steering: on foot W/A/S/D move north/west/south/east on screen and you face your movement,
// or, while Aim (right mouse) is held, the way the mouse turns you; in vehicles W/S are gas/brake
// and A/D steer. A controller is fully analog and twin-stick: the left stick moves or steers, the
// right stick points where you aim (on foot, out of a car window, or a turret), triggers for fire
// or gas and brake. On a touch screen the thumb points where to go in a vehicle too, as on foot
// (game/pointDrive.ts). Weapons fire the way you aim, with auto-aim onto the nearest target in a cone.
import { viewPrefs } from './viewSettings';
import { roadBody } from '../../shared/sim/launch';
import { VEHICLES } from '../../shared/packs';
import { flies } from '../../shared/sim/kinds';
import { canFireFrom, withinArc } from '../../shared/sim/firingArc';
import { Mode, type YouState } from '../../shared/protocol';
import type { Input } from './input';
import { PointDrive } from './pointDrive';
import { analogDrive } from './analogDrive';
import { seatLook } from './viewMode';

const DEG = Math.PI / 180;
const TURRET_RATE = 1.5;
export const AUTO_AIM_CONE = 16 * DEG;
const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

export interface SteerOut { mx: number; my: number; throttle: number; steer: number; aim: number }

/** First person or the chase view on a controller: the auto-aim only nudges a shot onto someone
 *  this close to the crosshair (a shooter's aim assist), not the top-down view's wide cone. With
 *  the mouse, none: the shot goes where the crosshair is. */
const FP_PAD_ASSIST = 4 * DEG;

/** Finds an auto-aim target: returns the angle to aim at, or null. `cone`: how far off the facing
 *  someone can be (default AUTO_AIM_CONE). */
export type AimAssist = (x: number, y: number, facing: number, cone?: number) => number | null;

export class Steering {
  private wheel = 0;
  private car = 0;
  facing = 0;
  private turret = 0;
  private lastMode = -1;
  private lastHeading = 0;
  private point = new PointDrive();
  /** Out of your eyes or chasing a vehicle: where you point, from its heading (rad): where you look
   *  or the chase camera looks; null top-down. */
  private held: number | null = null;

  /** One sim tick. `heading` is the current vehicle (or ped) angle, `from` the player's position. */
  step(input: Input, you: YouState, heading: number, dt: number, from: { x: number; y: number; vx?: number; vy?: number }, assist: AimAssist): SteerOut {
    const mode = you.mode;
    if (mode !== Mode.Driver || this.car !== you.vid || input.driveStick) this.wheel = 0;
    this.car = you.vid;
    const inCar = mode === Mode.Driver || mode === Mode.Passenger;
    if (mode !== this.lastMode) {
      // Out of a vehicle you face the way it was facing, out of your own eyes too (where you'd
      // turned your head in the seat doesn't come with you).
      if (mode === Mode.Foot) {
        const out = this.lastMode === Mode.Driver || this.lastMode === Mode.Passenger;
        this.facing = out ? this.lastHeading : you.body[2];
        if (out) { input.fpYaw = this.facing; input.fpPitch = 0; input.facingHint = this.facing; }
      }
      this.turret = 0;
      this.point.reset();
      this.lastMode = mode;
    }
    const pad = input.pad;
    input.triggerFires = !inCar;
    // Each kind of moving has its own keys: on foot, driving, flying.
    const air = inCar && you.vt >= 0 && flies(VEHICLES[you.vt]);
    const turn = !inCar ? input.axis('footLeft', 'footRight') : air ? input.axis('heliLeft', 'heliRight') : input.axis('steerLeft', 'steerRight');
    const fwd = !inCar ? input.axis('footDown', 'footUp') : air ? input.axis('heliBack', 'heliForward') : input.axis('brake', 'gas');
    const firing = input.held('fire');
    // Twin-stick: the right stick (or the mouse while Aim is held) points where you aim, in screen
    // directions, wherever you're moving or facing.
    const mouse = input.mouseAim();
    const stick = pad.rx || pad.ry ? Math.atan2(pad.ry, pad.rx) : null;
    // In a vehicle the mouse aims all the time (where the crosshair is); on foot only with Aim held,
    // or readying a throw (it goes toward the cursor: game/throwAim.ts).
    const pointed = mouse ?? stick ?? (inCar || (input.throwing && firing) ? input.mouseDirection() : null);
    input.aimingNow = mouse !== null || stick !== null;
    input.fireBlocked = false;
    input.driveHandbrake = false;
    if (inCar) {
      this.lastHeading = heading;
      // Out of your own eyes the right stick (or the mouse) turns your head in the seat (game/carEye.ts,
      // every frame: game/padLook.ts) and you point where you look; it stays there when you let go.
      // In the chase view they swing the camera round the vehicle (game/chaseOrbit.ts), and you
      // point where it looks.
      const look = seatLook();
      this.held = look;
      const where = input.fp && this.held !== null ? heading + this.held : pointed;
      const spec = you.vt >= 0 ? VEHICLES[you.vt] : null;
      const rate = spec?.turret ?? 0;
      const tank = rate > 0; // any vehicle with a turret aims it (tanks, gun trucks)
      // A turret swings toward where you point (at its own speed, on the server) and holds that
      // angle to the hull when you let go; the turret keys turn it bit by bit.
      if (tank && where !== null) this.turret = where - heading;
      else if (tank) this.turret += input.axis('turretLeft', 'turretRight') * Math.max(TURRET_RATE, rate) * dt;
      // Otherwise you shoot out of the window: where you point, or ahead when you don't; never
      // behind you (shared/sim/firingArc.ts: the trigger does nothing there, the crosshair says so).
      // A passenger can turn round and fire out of the back.
      const back = mode === Mode.Passenger;
      let aim = tank ? heading + this.turret : where ?? heading;
      if (!tank && spec && !flies(spec)) {
        input.fireBlocked = !canFireFrom(spec, heading, aim, back);
        aim = withinArc(spec, heading, aim, back);
      }
      if (input.aimHelp && !tank && firing && !input.fireBlocked) aim = assist(from.x, from.y, aim) ?? aim;
      if (!tank && spec && !flies(spec)) aim = withinArc(spec, heading, aim, back);
      this.facing = aim;
      if (mode !== Mode.Driver) return { mx: 0, my: 0, throttle: 0, steer: 0, aim };
      // Touch. Out of your eyes and in the chase view the thumb is an analog stick read from the
      // camera: up gas, down brake then reverse, across steers on a curve (game/analogDrive.ts).
      // Top-down it points where to go on the map (game/pointDrive.ts).
      if (input.driveStick && spec && input.fp) {
        const vf = (from.vx ?? 0) * Math.cos(heading) + (from.vy ?? 0) * Math.sin(heading);
        return { mx: 0, my: 0, ...analogDrive(input.driveStick, vf, spec), aim };
      }
      if (input.driveStick && spec) {
        const d = this.point.step(input.driveStick, heading, from.vx ?? 0, from.vy ?? 0, spec, dt);
        input.driveHandbrake = d.handbrake;
        return { mx: 0, my: 0, throttle: d.throttle, steer: d.steer, aim };
      }
      // Pad: left stick steers in proportion, RT/LT are progressive gas and brake.
      const target = clamp1(turn + pad.lx);
      let steer = target;
      if (spec && roadBody(spec)) {
        const speed = Math.hypot(from.vx ?? 0, from.vy ?? 0);
        const rate = (5 - Math.min(2.6,speed*.09))*viewPrefs().driving/100;
        const step = dt*(target*this.wheel <= 0 ? Math.max(7,rate) : rate);
        const limit = !this.wheel ? rate*dt : step;
        steer = this.wheel += Math.max(-limit, Math.min(limit,target-this.wheel));
      }
      return { mx: 0, my: 0, throttle: clamp1(fwd + pad.rt - pad.lt), steer, aim };
    }
    // First person (\): W/S walk the way you look, A/D sidestep; the mouse turns you (game/input.ts).
    // On a controller the left stick walks and sidesteps the same way, analog (push further to go
    // faster); the right stick turns you, every frame (game/padLook.ts).
    if (input.fp) {
      const ahead = fwd || -pad.ly, side = turn || pad.lx, yaw = input.fpYaw;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      let mx = c * ahead - s * side, my = s * ahead + c * side;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      this.facing = yaw;
      input.facingHint = yaw;
      input.aimingNow = input.scoped;
      const aim = firing && input.aimHelp ? assist(from.x, from.y, yaw, FP_PAD_ASSIST) ?? yaw : yaw;
      return { mx, my, throttle: 0, steer: 0, aim };
    }
    // On foot the keys are screen directions: W north, D east, S south, A west (diagonals too).
    // The left stick moves any direction, its push setting the pace; the right stick aims.
    // You face the way you're moving (or aiming) and keep that facing when you stop.
    let mx = turn, my = -fwd;
    const len = Math.hypot(mx, my);
    if (len > 0) { mx /= len; my /= len; } else { mx = pad.lx; my = pad.ly; }
    // Aiming (right mouse or right stick) turns you freely while you move any way. Aim held (the
    // left trigger) with nothing pointing keeps you facing where you were as you walk: a strafe.
    if (input.scoped) input.aimingNow = true;
    if (pointed !== null) this.facing = pointed;
    else if (!input.aimingNow && (mx || my)) this.facing = Math.atan2(my, mx);
    input.facingHint = this.facing;
    // A throw goes where you point it, no auto-aim.
    const aim = input.aimHelp && firing && !input.throwing ? assist(from.x, from.y, this.facing) ?? this.facing : this.facing;
    return { mx, my, throttle: 0, steer: 0, aim };
  }
}
