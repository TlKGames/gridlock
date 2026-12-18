import {floodDepth,head as floodHead} from '../world/flood';
// Deterministic movement steps shared by the server simulation and client prediction.
import { stepTrainer } from './trainer';
import { takeoff, stepRoll, roadBody } from './launch';
import { GRAVITY } from '../world/practiceRamp';
import {bound} from '../world/frontier';
import { approach, clamp, wrapAngle } from '../math';
import { CROUCH_PACE } from './combatStance';
import type { VehicleSpec } from '../packs';
import type { FenceStrike } from '../world/fenceRuns';
import type { StaticWorld } from '../world/collision';
import { slopeFactor } from '../world/terrain';
import { rebound } from './impact';
import { stepBoat } from './boat';
import { stepMount } from './mount';
import { handbrakeTurns, onSkis } from './kinds';
import { type Wear, wearPull, wearSpec } from './wear';
import { cornerLimit, snowDepthIn, snowSpec } from './snow';
import { airborne, kick, sledDrag, sledSpec, stepAir } from './sled';
export { type Wear, wearOf } from './wear';
export { backingSteer, hitchOffset, stepTrailer, trailerAxle, trailerBraking, trailerCentre, trailerFold, type TrailerMotion, type TrailerStep } from './trailer';
import { holdOnRoof, ROOF_MIN } from './roofWalk';
import { crossLanding } from '../world/stairs';

export const DT = 1 / 30;
export const PED_RADIUS = 0.35;
/** Sprint speed multiplier (Shift). */
export const SPRINT = 1.45;
/** Aiming at eye level (BTN.steady): this share of the pace, and no sprint. */
export const AIM_WALK = 0.6;
/** A player's pace on foot (server and the client's prediction alike). */
export const footPace = (run: number, sprint: boolean, steady: boolean, crouched = false): number =>
  run * (crouched ? Math.min(CROUCH_PACE, steady ? AIM_WALK : 1) : steady ? AIM_WALK : sprint ? SPRINT : 1);
export const HELI_MAX_ALT = 48;
export const HELI_CLIMB = 9;
const HELI_DRAG = 0.45;
/** Handbrake: share of the tires' grip left to pull a slide back in line, friction of the locked
 *  wheels (share of the brakes), how fast steering spins the car (share of its turn rate), and how
 *  much of the engine's pull a power slide gets. The grip and the brakes are the surface's (sim/
 *  snow.ts snowSpec), so on a wet or snowy street it slides further and scrubs off less. (The spin
 *  was 1.7: dialed back, a handbrake turn swings around less violently. The friction and the slew
 *  stay put: AI drivers stop and hold on the handbrake, and less bite there costs them.) */
const HANDBRAKE_GRIP = 0.16, HANDBRAKE_FRICTION = 0.65, HANDBRAKE_SPIN = 1.5, HANDBRAKE_POWER = 0.5;
/** A car knocked into a skid by a hit keeps this share of its grip (Body.skid). */
const SKID_GRIP = 0.15;
/** How much less the locked wheels scrub off while you steer (share of the brakes at full lock):
 *  a handbrake turn is a long, easy slide; held straight (traffic stopping on it) it still bites. */
const HANDBRAKE_SLEW = 0.5;
/** How near the middle of a roof a helicopter's center must be to set down on it (meters in from
 *  the edge it may hang over). */
const HELI_PAD = 0.8;
/** The share of gravity (m/s² per unit of grade) a wheeled vehicle feels along a slope. */
const ROLL = 9.8 * 0.6;

export interface Body {
  stalled?: boolean; // submerged intake, clears when water recedes
  roll?: number; spin?: number;
  tumble?: number; // vertical speed of a pedestrian thrown by a vehicle
  dive?: import('./diving').Dive;
  payload?: number; // boat crew, carried items and catch in kg
  /** Vertical velocity in world space, defined only in free flight. alt is clearance. */
  flight?: number;
  pitch?: number; pitchRate?: number;
  crashed?: boolean; // trainer awaiting server recovery
  /** Normal speed on this step's touchdown, consumed once by the server. */
  landing?: number;
  frameSide?: number; // first contact on bodywork, in damage panel order
  x: number; y: number; angle: number;
  vx: number; vy: number; av: number;
  alt: number;
  /** Seconds left of a skid after a hit (sim/dynamic.ts bump): the tires have lost their grip, so
   *  the car slides and spins the way it was knocked, then catches again. */
  skid?: number;
  /** A snowmobile in the air off a berm: its speed up (m/s); `bed`, the depth it last rode on
   *  (sim/sled.ts). */
  vz?: number;
  bed?: number;
}

export interface Controls {
  mx: number; my: number;   // on-foot move axes (screen space), -1..1
  throttle: number;         // vehicle: -1..1
  steer: number;            // vehicle: -1..1
  handbrake: boolean;
  sprint: boolean;
  up: boolean; down: boolean;
  /** A mount's gallop under its saddle (× its breed's; shared/tack.ts howItRides), absent: as bred. */
  pace?: number;
  /** Standing/crouched body clearance, when a player is on foot. */
  height?: number;
}

export const emptyControls = (): Controls => ({ mx: 0, my: 0, throttle: 0, steer: 0, handbrake: false, sprint: false, up: false, down: false });

export const newBody = (x: number, y: number, angle = 0): Body => ({ x, y, angle, vx: 0, vy: 0, av: 0, alt: 0 });

export function copyBody(dst: Body, src: Body): Body {
  dst.x = src.x; dst.y = src.y; dst.angle = src.angle; dst.vx = src.vx; dst.vy = src.vy; dst.av = src.av; dst.alt = src.alt;
  dst.stalled = src.stalled;
  dst.roll = src.roll; dst.spin = src.spin; dst.tumble = src.tumble;
  dst.crashed = src.crashed;
  dst.dive = src.dive;
  dst.payload = src.payload; dst.flight = src.flight; dst.pitch = src.pitch; dst.pitchRate = src.pitchRate; dst.landing = src.landing; dst.frameSide = src.frameSide;
  dst.skid = src.skid; dst.vz = src.vz; dst.bed = src.bed;
  return dst;
}

export const speedOf = (b: Body): number => Math.hypot(b.vx, b.vy);
export const forwardSpeed = (b: Body): number => b.vx * Math.cos(b.angle) + b.vy * Math.sin(b.angle);

/** Yaw rate at full steering lock for rolling wheels, in radians per second. */
export function rollingYawRate(spec: VehicleSpec, speed: number): number {
  if (spec.minTurnRadius)
    return Math.min(speed / spec.minTurnRadius, (spec.maxLateral ?? 4) / Math.max(speed, 0.5));
  return spec.turnRate * clamp(speed / 3.5, 0, 1) * (1.25 - 0.75 * ofTop(spec, speed));
}

/** How near its top speed it's going (0..1); something with none (a trailer left standing, which
 *  only rolls) is always at it, never 0 / 0. */
const ofTop = (spec: VehicleSpec, speed: number): number => spec.maxSpeed > 0 ? clamp(speed / spec.maxSpeed, 0, 1) : 1;

/** On-foot movement. Returns true if the ped bumped into static geometry. */
/** `key`: may open locked doors (everyone but players: world/doors.ts). */
export function stepFoot(b: Body, c: Controls, speed: number, dt: number, world: StaticWorld, key = true): boolean {
  let mx = c.mx, my = c.my;
  const m = Math.hypot(mx, my);
  if (m > 1) { mx /= m; my /= m; }
  // Slower up a hill, a little quicker down one (world/terrain.ts).
  if (m > 1e-3) speed *= slopeFactor(world.gradeAt(b.x, b.y, c.mx / m, c.my / m));
  // Pushing through a hedge (world/hedges.ts): a crawl, quicker where it's been flattened.
  if (m > 1e-3 && b.alt <= ROOF_MIN) speed *= world.hedges.footPace(b.x, b.y, PED_RADIUS);
  // GTA2-style: full speed the instant a key is down, dead stop when released.
  b.vx = mx * speed;
  b.vy = my * speed;
  // A door you're walking into swings open ahead of you (world/doorState.ts).
  if (b.alt <= ROOF_MIN) world.doors.ahead(b, PED_RADIUS, key);
  const px = b.x, py = b.y;
  if (b.alt > ROOF_MIN) { b.x += b.vx * dt; b.y += b.vy * dt; } // up on a roof: no ground under you
  else moveOnGround(b, dt, world);
  if (c.height !== undefined && world.headroomAt(b.x, b.y, b.alt, PED_RADIUS) < c.height) {
    b.x = px; b.y = py; b.vx = b.vy = 0;
  }
  const hit = world.resolveCircle(b, PED_RADIUS, b.alt, true);
  // Round the turn of a stairwell's half-landing, onto the next floor's flight (world/stairs.ts).
  if (b.alt <= ROOF_MIN) crossLanding(world.stairs, b, px, py);
  holdOnRoof(b, px, py, world);
  if (hit) {
    const vn = b.vx * hit.nx + b.vy * hit.ny;
    if (vn < 0) { b.vx -= vn * hit.nx; b.vy -= vn * hit.ny; }
  }
  return hit !== null;
}

const QUARTER = Math.PI / 2;
const ASSIST_CONE = (25 * Math.PI) / 180;
/** A fully banked turn: how much tighter a car turns on it, and how much more cornering its tires
 *  hold before it slides (shares). */
const BANK_TURN = 0.3, BANK_HOLD = 0.6;

/**
 * Vehicle movement (wheels, bikes, tracks, rotors). Returns impact speed against static geometry.
 * `onRoad`, when given, enables GTA2's steer assist: with gas on and no steering, a car on a road
 * within 25° of the road's axis is eased straight along it. `wear`, when given, is how beaten up it
 * is (its engine and parts: sim/wear.ts). `snow`: the surface code under it (sim/snow.ts).
 */
export function stepVehicle(b: Body, spec: VehicleSpec, c: Controls, dt: number, world: StaticWorld, driven: boolean, onRoad?: (x: number, y: number) => boolean, wear?: Wear, snow = 0, strike?: FenceStrike): number {
  if(world.launchMap?.city.exits && driven && spec.movement!=='boat' && spec.movement!=='rotor')bound(world.launchMap.city,b,spec.movement==='plane');
  if (spec.movement === 'plane') {
    if (strike) strike.runs.length = 0;
    return stepTrainer(b, spec, c, dt, world, driven);
  }
  if (b.landing !== undefined) b.landing = b.frameSide = undefined;
  if (b.flight !== undefined) {
    if (strike) strike.runs.length = 0;
    const z = world.flightFloor(b.x, b.y) + b.alt;
    b.x += b.vx * dt; b.y += b.vy * dt;
    b.angle += b.av * dt;
    stepRoll(b, spec, dt, 0, false);
    fall(b, spec, world, z, dt);
    return collideStatic(b, spec, world, b.alt);
  }
  if (Math.abs(b.roll ?? 0) > .8) {
    if (strike) strike.runs.length = 0;
    const drag = Math.max(0, 1 - .65*GRAVITY*dt/Math.max(.01,speedOf(b)));
    b.vx *= drag; b.vy *= drag; b.av *= drag;
    b.x += b.vx*dt; b.y += b.vy*dt; b.angle += b.av*dt;
    stepRoll(b, spec, dt, 0, driven && c.handbrake && c.throttle > 0);
    return collideStatic(b, spec, world, 0);
  }
  const x = b.x, y = b.y, vx = b.vx, vy = b.vy;
  const impact = stepSurface(b, spec, c, dt, world, driven, onRoad, wear, snow, strike);
  if (roadBody(spec)) {
    const lateral = ((b.vy-vy)*Math.cos(b.angle)-(b.vx-vx)*Math.sin(b.angle))/Math.max(.001,dt);
    // Yaw assist and axle pivots can change velocity faster than tire
    // friction can load the springs. Only transmit the available grip.
    const limit = Math.min(spec.grip, spec.maxLateral ?? Infinity);
    stepRoll(b, spec, dt, impact ? 0 : clamp(lateral,-limit,limit), false);
  }
  if (!impact) {
    const left = takeoff(world, spec, b, x, y);
    if (b.flight !== undefined) {
      const z = world.flightFloor(b.x + (x-b.x)*left, b.y + (y-b.y)*left);
      fall(b, spec, world, z, dt * left);
    }
  }
  return impact;
}

function fall(b: Body, spec: VehicleSpec, world: StaticWorld, z: number, dt: number): void {
  const up = b.flight!;
  const floor = world.flightFloor(b.x, b.y), rise = floor - (z-b.alt);
  b.alt = z + (up - GRAVITY * dt / 2) * dt - floor;
  b.flight = up - GRAVITY * dt;
  // Gravity acts through the center of mass and produces no torque.
  b.pitch = (b.pitch ?? 0) + (b.pitchRate ?? 0)*dt;
  const roadRate = rise/Math.max(dt,1e-6);
  const normalSpeed = roadRate-b.flight;
  if (b.alt>0 && (normalSpeed<=0 || b.alt>spec.length*.5)) return;
  // Test the axles and the overhangs against the surface under each,
  // including the transition between a slope and its flat runout.
  const pitch=b.pitch, sin=Math.sin(pitch), cos=Math.cos(pitch);
  const xAxis=Math.cos(b.angle)*cos, yAxis=Math.sin(b.angle)*cos;
  const clearance=clamp(spec.height*.16,.14,.38);
  let contact=0, lever=0, support=floor;
  for (let i=0;i<4;i++) {
    const distance=(i<2 ? .34 : .5)*spec.length*(i%2 ? -1 : 1);
    const ground=world.flightFloor(b.x+distance*xAxis,b.y+distance*yAxis);
    const height=ground-floor-distance*sin-(i<2 ? 0 : clearance*cos);
    if (height>contact) { contact=height; lever=distance; support=ground; }
  }
  if (b.alt>contact) return;
  const roll=b.roll??0;
  if (Math.cos(roll)<.45) b.frameSide=Math.sin(roll)>0 ? 3 : 2;
  else if (Math.abs(lever)>.4*spec.length) b.frameSide=lever<0 ? 1 : 0;
  let rate=roadRate;
  if (lever && dt>1e-6) {
    const x=b.x+lever*xAxis, y=b.y+lever*yAxis;
    rate=(support-world.flightFloor(x-b.vx*dt,y-b.vy*dt))/dt;
  }
  const grade=rate/Math.max(.01,speedOf(b));
  const closing=Math.max(0,rate-b.flight-lever*cos*(b.pitchRate??0));
  // Subtract the distance integrated beyond first contact.
  b.landing=Math.sqrt(Math.max(0,closing*closing-2*GRAVITY*Math.min(contact-b.alt,closing*dt/2))/(1+grade*grade));
  b.alt = 0;
  b.flight = b.pitch = b.pitchRate = undefined;
}

// Approximate intake height from body height, bounded for tall box bodies.
// A small restart margin avoids toggling on uneven submerged pavement.
export const intakeHeight = (spec: VehicleSpec) => clamp(spec.height*.32,.32,.66);

export function waterResistance(b: Body, spec: VehicleSpec, depth: number, dt: number) {
  const fraction = depth / intakeHeight(spec);
  b.stalled = fraction >= (b.stalled ? .85 : 1) || undefined;
  // Mushier throttle and lateral resistance as the submerged area grows.
  const keep = Math.exp(-dt*Math.min(8, .4*fraction+4*fraction*fraction));
  b.vx *= keep; b.vy *= keep;
}

function stepSurface(b: Body, spec: VehicleSpec, c: Controls, dt: number, world: StaticWorld, driven: boolean, onRoad?: (x: number, y: number) => boolean, wear?: Wear, snow = 0, strike?: FenceStrike): number {
  if (strike) strike.runs.length = 0;
  let pull = 0;
  // A snowmobile (sim/sled.ts): in the air off a berm it just flies; on the ground snow is its
  // element and bare ground bogs it down.
  const skis = onSkis(spec);
  if (skis) {
    if (airborne(b)) { stepAir(b, dt); moveOnGround(b, dt, world); return collideStatic(b, spec, world, 0); }
    kick(b, snow);
    spec = sledSpec(spec, snow);
  }
  const limit = snow ? cornerLimit(spec, snow) : Infinity;
  if (snow) spec = snowSpec(spec, snow);
  if (wear) { pull = wearPull(spec, b, wear); spec = wearSpec(spec, wear); }
  // A ridden animal moves in gaits (sim/mount.ts); Sprint asks for a gallop (the caller clears it
  // when the mount is blown).
  if (spec.gaits) return stepMount(b, spec, c, dt, world, driven, snowDepthIn(snow));
  if (spec.movement === 'rotor') return stepHeli(b, spec, c, dt, world, driven);
  if (spec.movement === 'boat') return stepBoat(b, spec, c, dt, world, driven);
  const water = world.launchMap && floodHead(world.launchMap.city) && roadBody(spec)
    ? Math.max(0,floodDepth(world.launchMap,b.x,b.y)-b.alt) : 0;
  if (water>0) waterResistance(b,spec,water,dt);
  else if (b.stalled) b.stalled=undefined;
  if (b.stalled && c.throttle) {
    // Preserve braking into opposing motion. Disable gas, reverse and burnouts.
    const speed = forwardSpeed(b);
    if (speed*c.throttle>=0 || Math.abs(speed)<=.5 || c.handbrake) c={...c,throttle:0};
  }
  if (driven && c.handbrake && handbrakeTurns(spec)) {
    return stepHandbrake(b, spec, c, dt, world);
  }
  const fx = Math.cos(b.angle), fy = Math.sin(b.angle);
  // Vehicles that pivot on their rear axle: the center's sideways motion from turning is part of
  // the turn, not a skid, so it's taken out before grip acts on the slip.
  const pivot = spec.rearAxle ?? 0;
  let vf = b.vx * fx + b.vy * fy;
  let vl = -b.vx * fy + b.vy * fx - b.av * pivot;
  const throttle = driven ? c.throttle : 0;
  // A beaten-up car pulls to one side (worse the more it's hurt) whenever it's moving.
  const steer = driven ? clamp(c.steer + pull, -1, 1) : 0;
  const hand = driven && c.handbrake;

  if (throttle > 0) {
    if (vf < -0.5) vf = approach(vf, 0, spec.brake * dt);
    else vf += spec.accel * throttle * clamp(1 - (vf / spec.maxSpeed) ** 2, 0, 1) * dt;
  } else if (throttle < 0) {
    if (vf > 0.5) vf = approach(vf, 0, spec.brake * -throttle * dt);
    else vf = Math.max(-spec.reverse, vf - spec.accel * 0.7 * -throttle * dt);
  } else {
    vf = approach(vf, 0, (driven ? 2.2 : 6) * dt);
  }
  // An articulated rig scrubs speed at hard lock. Ease toward its tightest
  // sustainable turn speed without changing the steering limit or reverse.
  if (spec.trailer && spec.minTurnRadius && spec.maxLateral && vf > 0) {
    const corner = Math.sqrt(spec.minTurnRadius * spec.maxLateral);
    if (vf > corner) vf = approach(vf, corner, Math.min(spec.maxLateral, vf * 0.8) * steer ** 4 * dt);
  }
  vf -= vf * 0.04 * dt;
  if (skis) vf = sledDrag(vf, snow, dt);
  // Gravity along the slope: it labors up a hill and rolls on down one (world/terrain.ts).
  vf -= ROLL * world.gradeAt(b.x, b.y, fx, fy) * dt;
  // Apply the parking brake after gravity so stopped cars hold on a grade while planning.
  if (hand) vf = approach(vf, 0, spec.brake * 0.45 * dt);

  const speedK = ofTop(spec, Math.abs(vf));
  // Oversteer while turning (GTA2 turn_in): the rear lets go a little as you steer at speed.
  const turnIn = spec.turnIn ?? 0.15;
  let grip = spec.grip * (1 - turnIn * Math.abs(steer) * speedK * 1.6);
  if(water>0)grip*=Math.max(.45,1-1.6*water);
  if (hand) grip = spec.grip * 0.12;
  // Knocked into a skid by a hit: the tires hardly hold, so it slides the way it was hit.
  const skid = b.skid ?? 0;
  if (skid > 0) { grip *= SKID_GRIP; b.skid = Math.max(0, skid - dt); }
  vl *= Math.exp(-Math.max(0.3, grip) * dt);

  let targetAv: number;
  if (spec.movement === 'tracks') {
    targetAv = steer * spec.turnRate * (vf < -0.5 ? -1 : 1);
  } else {
    const skid = hand ? (spec.minTurnRadius ? 1.3 : 1.5) : 1;
    targetAv = steer * rollingYawRate(spec, Math.abs(vf)) * Math.sign(vf) * skid;
  }
  // A banked turn (a speedway's: world/circuitTrack.ts) holds the car into it: it turns tighter
  // and holds on harder before it slides, the more so the steeper the bank.
  // (A stand-in world for a check may have no circuits to ask.)
  const bank = world.bankAt?.(b.x, b.y) ?? 0;
  if (bank) targetAv *= 1 + BANK_TURN * bank;
  // Skidding, the spin a hit gave it carries on (the steering barely bites).
  b.av += (targetAv - b.av) * Math.min(1, (skid > 0 ? 2 : 12) * dt);
  b.angle += b.av * dt;
  // On snow the tires hold only so much around a corner (sim/snow.ts): turning harder than that,
  // its way doesn't swing all the way around with its nose, and the rest slides wide (as fast).
  const demand = Math.abs(vf * b.av), hold = limit * (1 + BANK_HOLD * bank);
  if (demand > hold) {
    const was = vf * vf + vl * vl;
    vl -= (1 - hold / demand) * vf * Math.sin(b.av * dt);
    vf = Math.sign(vf) * Math.sqrt(Math.max(0, was - vl * vl));
  }
  if (onRoad && steer === 0 && throttle > 0 && vf > 3 && !hand && onRoad(b.x, b.y)) {
    const axis = Math.round(b.angle / QUARTER) * QUARTER;
    const off = wrapAngle(axis - b.angle);
    if (Math.abs(off) < ASSIST_CONE) b.angle += clamp(off, -spec.turnRate * 0.5 * dt, spec.turnRate * 0.5 * dt);
  }

  const nfx = Math.cos(b.angle), nfy = Math.sin(b.angle);
  const lat = vl + b.av * pivot;
  b.vx = nfx * vf - nfy * lat;
  b.vy = nfy * vf + nfx * lat;
  moveOnGround(b, dt, world, spec);
  if (!strike || spec.movement !== 'wheels') return collideStatic(b, spec, world, 0);
  strike.vx = b.vx; strike.vy = b.vy;
  const impact = collideStatic(b, spec, world, 0, strike);
  // A car can straddle a seam. Charge one speed loss for the whole contact.
  if (strike.runs.length) fenceDrag(b);
  return impact;
}

export function fenceDrag(b: Body): void { b.vx *= 0.78; b.vy *= 0.78; }

/** Handbrake on (cars and bikes; heavy rigs just brake harder through the normal step): the rear
 *  wheels lock, so the car stops carrying its speed round with it. It keeps sliding the way it was
 *  going, slowed by the locked tires, with only a little grip pulling the slide back in line, while
 *  steering swings it round on the spot (steer right, it spins clockwise): hold it through a half
 *  turn and let go facing back the way you came, still sliding, for a handbrake 180. Gas while
 *  sliding pushes along the way it now points (a power slide); the brakes add to the friction. */
function stepHandbrake(b: Body, spec: VehicleSpec, c: Controls, dt: number, world: StaticWorld): number {
  const fx = Math.cos(b.angle), fy = Math.sin(b.angle);
  let vf = b.vx * fx + b.vy * fy;
  let vl = -b.vx * fy + b.vy * fx;
  if (burningOut(spec, c, Math.abs(vf))) return stepBurnout(b, spec, c, dt, world, vf, vl);
  vl *= Math.exp(-spec.grip * HANDBRAKE_GRIP * dt);
  if (c.throttle > 0) vf += spec.accel * c.throttle * HANDBRAKE_POWER * dt;
  b.vx = fx * vf - fy * vl;
  b.vy = fy * vf + fx * vl;
  // Locked tires scrubbing along the road, whichever way it's sliding.
  const speed = Math.hypot(b.vx, b.vy);
  // Straight on, it slams the car to a stop; steering, the car slews round on the locked wheels and
  // scrubs off less, so it can swing right round.
  const lock = HANDBRAKE_FRICTION - HANDBRAKE_SLEW * Math.abs(c.steer);
  const friction = spec.brake * (lock + (c.throttle < 0 ? -c.throttle * 0.5 : 0)) * dt;
  const k = speed > 0 ? Math.max(0, speed - friction) / speed : 0;
  b.vx *= k; b.vy *= k;
  const targetAv = c.steer * spec.turnRate * HANDBRAKE_SPIN * clamp(speed / 2, 0, 1);
  b.av += (targetAv - b.av) * Math.min(1, 10 * dt);
  b.angle += b.av * dt;
  moveOnGround(b, dt, world, spec);
  return collideStatic(b, spec, world, 0);
}

/** Gas and handbrake together at a standstill or a crawl (`speed`: forward speed; the tail swinging
 *  round in a donut doesn't count): a burnout (cars only; a bike or a rig just brakes). The same test
 *  tells the renderer to smoke (VF.burnout). */
export const burningOut = (spec: VehicleSpec, c: Controls, speed: number): boolean =>
  spec.movement === 'wheels' && !spec.minTurnRadius && c.handbrake && c.throttle > 0.5 && speed < BURNOUT_MAX;
const BURNOUT_MAX = 5;
/** Seconds of burnout before the rear tires blow and catch (server systems/burnout.ts); the
 *  renderer's tire smoke thickens up to it. */
export const TYRES_BLOW_S = 10;

/** A burnout: the driven wheels spin against the brakes, so the car barely creeps forward; steering
 *  swings the tail round the front wheels (a donut). Let go of the handbrake and it launches. */
function stepBurnout(b: Body, spec: VehicleSpec, c: Controls, dt: number, world: StaticWorld, vf: number, vl: number): number {
  vf = approach(vf, 0.6 * c.throttle, 6 * dt);
  // The tail swings round the front axle: the center moves sideways with the turn.
  const targetAv = c.steer * spec.turnRate * 1.3;
  b.av += (targetAv - b.av) * Math.min(1, 6 * dt);
  vl = approach(vl, -b.av * spec.length * 0.4, 20 * dt);
  b.angle += b.av * dt;
  const fx = Math.cos(b.angle), fy = Math.sin(b.angle);
  b.vx = fx * vf - fy * vl;
  b.vy = fy * vf + fx * vl;
  moveOnGround(b, dt, world, spec);
  return collideStatic(b, spec, world, 0);
}

/** Whether a mount is galloping flat out (spending its wind): Sprint held, going faster than a canter. */
export const galloping = (b: Body, spec: VehicleSpec, sprint: boolean): boolean =>
  !!spec.stamina && !!spec.gaits && sprint && Math.hypot(b.vx, b.vy) > spec.gaits.canter * 1.02;

function stepHeli(b: Body, spec: VehicleSpec, c: Controls, dt: number, world: StaticWorld, driven: boolean): number {
  // alt on the wire is local clearance, shared with passengers and roof
  // contacts. Integrate in world space and rebase only after horizontal motion.
  const base=world.flightFloor(b.x,b.y);
  const floor = world.floorAt(b.x, b.y, HELI_PAD);
  const flying = b.alt > floor + 1.5;
  if (driven && c.up) b.alt = Math.max(b.alt, Math.min(HELI_MAX_ALT-base, b.alt + HELI_CLIMB * dt));
  else if (driven && c.down) b.alt = Math.max(floor, b.alt - HELI_CLIMB * dt);
  else if (!driven) b.alt = Math.max(floor, b.alt - HELI_CLIMB * 0.8 * dt);
  if (b.alt < floor) b.alt = floor;

  const fx = Math.cos(b.angle), fy = Math.sin(b.angle);
  if (flying && driven) {
    const t = c.throttle;
    b.vx += fx * spec.accel * t * dt;
    b.vy += fy * spec.accel * t * dt;
    const targetAv = c.steer * spec.turnRate;
    b.av += (targetAv - b.av) * Math.min(1, 4 * dt);
  } else {
    b.av *= Math.exp(-6 * dt);
  }
  // Air drag sets the real top speed (accel / drag) below the spec's hard cap.
  const drag = flying ? HELI_DRAG : 6;
  b.vx *= Math.exp(-drag * dt);
  b.vy *= Math.exp(-drag * dt);
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > spec.maxSpeed) { b.vx *= spec.maxSpeed / sp; b.vy *= spec.maxSpeed / sp; }
  b.angle += b.av * dt;
  const altitude=base+b.alt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if(driven && world.launchMap?.city.exits)bound(world.launchMap.city,b,true);
  const hit=collideStatic(b,spec,world,b.alt);
  b.alt=Math.max(world.floorAt(b.x,b.y,HELI_PAD),altitude-world.flightFloor(b.x,b.y));
  return hit;
}

/** Moves a body on the ground by its velocity; a cliff (world/terrain.ts) stops it like a wall,
 *  sliding along the edge, with no crash (nothing hit hard). */
export function moveOnGround(b: Body, dt: number, world: StaticWorld, spec?: VehicleSpec): void {
  const px = b.x, py = b.y;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const x = b.x, y = b.y;
  const hit = world.cliff(b, px, py);
  // Ground walkers stop at a cliff. A rolling body can clear a descending
  // edge if the same contact test used for ordinary hills unloads its tires.
  if (hit && spec && roadBody(spec) && world.flightFloor &&
      world.flightFloor(x,y) < world.flightFloor(px,py)) {
    const probe = { ...b, x, y };
    takeoff(world,spec,probe,px,py);
    if (probe.flight !== undefined) { b.x=x; b.y=y; return; }
  }
  if (!hit) return;
  const vn = b.vx * hit.nx + b.vy * hit.ny;
  if (vn < 0) { b.vx -= vn * hit.nx; b.vy -= vn * hit.ny; }
}

export function collideStatic(b: Body, spec: VehicleSpec, world: StaticWorld, z: number, strike?: FenceStrike): number {
  const hl = spec.length / 2, hw = spec.width / 2;
  const hit = world.resolveObb(b, hl, hw, z, strike, spec.height);
  if (!hit) return 0;
  if (spec.movement === 'wheels' || spec.movement === 'bike' || onSkis(spec))
    return rebound(b, hit.nx, hit.ny, spec.length, false);
  const vn = b.vx * hit.nx + b.vy * hit.ny;
  if (vn >= 0) return 0;
  const e = 0.22;
  b.vx -= (1 + e) * vn * hit.nx;
  b.vy -= (1 + e) * vn * hit.ny;
  b.vx *= 0.92; b.vy *= 0.92;
  b.av *= 0.5;
  return -vn;
}
