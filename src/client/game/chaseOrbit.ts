// The chase view behind a vehicle, swung round it by the right stick or the mouse (they turn
// `input.fpYaw`/`fpPitch` every frame: game/input.ts, game/padLook.ts), the way a third-person driving
// game does: all the way round, and up over it or down to bumper height. Leave it alone for a moment
// while you're moving and it eases back behind the vehicle; parked, it stays where you put it. A
// drive-by fires where it looks (game/steering.ts through viewMode's seatLook()).

/** How far it tips, from the view's own look down (rad): up toward the bumper, down over the roof. */
const UP = 0.36, DOWN = 0.85;
/** Untouched this long (s) while going at least this fast (m/s), it eases back behind at this rate (1/s). */
const IDLE = 1.2, MOVING = 2.5, RETURN = 1.8;

export class ChaseOrbit {
  /** Swung round from behind the vehicle (rad, + right) and tipped from its rest (rad, + down). */
  yaw = 0;
  pitch = 0;
  private lastYaw = 0;
  private lastPitch = 0;
  private idle = 0;
  private last = 0;
  private on = false;

  private railCar = 0;
  private railTurn = 0;

  /** Cars don't rotate at the terminal. Keep the last direction through a
   * stop and ignore small interpolation errors until movement resumes. */
  railHeading(car: number, angle: number, vx: number, vy: number): number {
    if (car !== this.railCar) {
      this.railCar = car;
      this.railTurn = 0;
    }
    if (car) {
      const along = vx * Math.cos(angle) + vy * Math.sin(angle);
      if (Math.abs(along) > 0.25) this.railTurn = along < 0 ? Math.PI : 0;
    }
    return angle + this.railTurn;
  }

  /** Each frame in the vehicle chase view; `speed` the vehicle's (m/s). `maxPitch`: the most it
   *  may tip down from rest here (a ceiling over you), or Infinity. */
  step(input: { fpYaw: number; fpPitch: number }, speed: number, maxPitch = Infinity): { yaw: number; pitch: number } {
    const now = performance.now() / 1000;
    if (!this.on) {
      this.on = true; this.yaw = 0; this.pitch = 0; this.idle = 0;
      this.lastYaw = input.fpYaw; this.lastPitch = input.fpPitch; this.last = now;
    }
    const dt = Math.min(0.1, now - this.last);
    this.last = now;
    const dy = input.fpYaw - this.lastYaw, dp = input.fpPitch - this.lastPitch;
    this.lastYaw = input.fpYaw; this.lastPitch = input.fpPitch;
    if (dy || dp) this.idle = 0;
    else this.idle += dt;
    this.yaw = Math.atan2(Math.sin(this.yaw + dy), Math.cos(this.yaw + dy));
    this.pitch = Math.max(-UP, Math.min(DOWN, maxPitch, this.pitch + dp));
    if (this.idle > IDLE && speed > MOVING) {
      const k = Math.min(1, dt * RETURN);
      this.yaw -= this.yaw * k;
      this.pitch -= this.pitch * k;
    }
    return { yaw: this.yaw, pitch: this.pitch };
  }

  /** Swung round from behind while chasing a vehicle, else null. */
  get looking(): number | null { return this.on ? this.yaw + this.railTurn : null; }

  /** Out of the vehicle chase view: next time, it starts behind. */
  off(): void { this.on = false; }
}
