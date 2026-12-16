// A called car driven up to you (systems/carDelivery.ts): it starts on a road out of sight and a
// valet drives it to a free parking space near you, parks it and walks off. You see it coming on the
// map (YouState.cc). The driver has exclusive use until delivery or cancellation.
import { PEDS, VEHICLES } from '../../../shared/packs';
import { emptyControls, newBody } from '../../../shared/sim/physics';
import { parkingFits } from '../ai/parking';
import { setTask } from '../ai/tasks';
import { assignDriver, releaseDriver } from '../vehicleAccess';
import { seatPed, spawnPed, unseatPed } from '../factory';
import type { Ped, Player, Vehicle } from '../entities';
import type { Registration } from '../vehicleRegistry';
import type { World } from '../world';
import { laneSpawn } from './spawnPoints';
import { fixPart } from './mechanic';
import { LANE_W } from '../../../shared/world/cityTypes';

export interface Pose { x: number; y: number; angle: number }
export interface Valet { car: number; driver: number; bay: Pose; since: number }

/** It's parked in a space this far from you (m), the nearest free one. */
const NEAR = 10, FAR = 90;
/** Where the valet sets off from, by road from you (m). */
const START = [120, 175] as const;
/** Still not there after this long (s): the car's left in the space. */
const GIVE_UP = 90;

/** The nearest free parking space this car fits, NEAR..FAR from `pos`. */
export function freeSpace(w: World, r: Registration, pos: { x: number; y: number }): Pose | null {
  const spec = VEHICLES.find((s) => s.id === r.model)!;
  const car = w.registry.liveVehicle(r.vin);
  // A space at the curb first (driven straight into off the street); one in a lot only if there's none.
  const spaces = w.city.parking
    .map((s) => ({ s, d: Math.hypot(s.x - pos.x, s.y - pos.y) + (s.lot === undefined ? 0 : 1000) }))
    .filter((c) => c.d % 1000 > NEAR && c.d % 1000 < FAR)
    .sort((a, b) => a.d - b.d);
  for (const { s } of spaces) {
    const pose = newBody(s.x, s.y, s.angle);
    if (w.statics.resolveObb(pose, spec.length / 2, spec.width / 2) || !parkingFits(w, spec, pose, car ?? r, undefined, true)) continue;
    return { x: s.x, y: s.y, angle: s.angle };
  }
  return null;
}

/** Puts the car (shown if it's in storage) at `pose`, stopped, as `pl`'s. It comes out of your
 *  garage repaired, as GTA's do: engine, parts and bodywork. */
export function placeCar(w: World, pl: Player, r: Registration, pose: Pose): Vehicle {
  w.registry.clearParking(r);
  const car = w.registry.show(r);
  fixPart(car, 'all');
  car.dents = [0, 0, 0, 0];
  Object.assign(car.body, newBody(pose.x, pose.y, pose.angle));
  car.trailer = car.turret = pose.angle;
  car.ctl = emptyControls();
  car.spot = -1;
  car.owner = pl.id;
  car.persistent = true;
  pl.garageCar = car.id;
  return car;
}

/** Sets a valet off with the car from a road out of sight; null when there's no space or road. */
export function startValet(w: World, pl: Player, r: Registration, pos: { x: number; y: number }): Valet | null {
  const bay = freeSpace(w, r, pos);
  const from = bay && laneSpawn(w, bay.x, bay.y, START[0], START[1], bay);
  const arch = PEDS.findIndex((s) => s.behaviour === 'civilian');
  if (!bay || !from || arch < 0) return null;
  const car = placeCar(w, pl, r, from);
  const driver = spawnPed(w, arch, from.x, from.y, from.angle);
  driver.persistent = true;
  assignDriver(w, car, driver.id, 'valet'); // drives it as the owner's: not stolen
  seatPed(w, driver, car, 0);
  setTask(driver, 'drive');
  aim(w, car, bay);
  return { car: car.id, driver: driver.id, bay, since: w.time };
}

/** Heads for the lane beside the space, a car length short of it on its side of the road (going
 *  the way that side's traffic goes), and parks from there, not from wherever it first gets near. */
function aim(w: World, car: Vehicle, bay: Pose): void {
  const { seg, d } = w.map.nearestSegment(bay.x, bay.y);
  let x = bay.x, y = bay.y;
  if (d < seg.width / 2 + 4) {
    const h = seg.axis === 'h', side = Math.sign(h ? bay.y - seg.y0 : bay.x - seg.x0) || 1;
    // Traffic keeps to the right: the curb on `side` has traffic going +x (h) / -y (v) when side > 0.
    const hx = h ? side : 0, hy = h ? 0 : -side, lane = (seg.lanes - 0.5) * LANE_W;
    x = (h ? bay.x : seg.x0 + side * lane) - hx * 9;
    y = (h ? seg.y0 + side * lane : bay.y) - hy * 9;
  }
  car.serviceGoal = { x, y, stop: true, bay };
  car.serviceParked = false;
}

/** The valet's done with it: out (if still in) and off down the street. */
function release(w: World, car: Vehicle | undefined, driver: Ped | undefined): void {
  if (car) { releaseDriver(w, car, 'valet'); delete car.serviceGoal; delete car.serviceParked; car.ctl = emptyControls(); car.ctl.handbrake = true; }
  if (!driver || driver.dead) return;
  if (car && driver.vehicle === car.id) unseatPed(w, driver, true);
  driver.persistent = false;
  setTask(driver, 'wander');
}

/** The caller left while the valet was en route. */
export function cancelValet(w: World, val: Valet, r?: Registration): void {
  release(w, w.vehicles.get(val.car), w.peds.get(val.driver));
  if (r) releaseDriver(w, r, 'valet');
}

/** Each tick: 'going', 'parked' (it's there), or 'lost' (wrecked, or someone else took it). */
export function stepValet(w: World, pl: Player, r: Registration, val: Valet): 'going' | 'parked' | 'lost' {
  const car = w.vehicles.get(val.car), driver = w.peds.get(val.driver);
  if (!car || car.wrecked || car.burning >= 0 || !driver || driver.dead || car.seats[0] !== driver.id) { cancelValet(w, val, r); return 'lost'; }
  // You've moved on: a space near where you are now.
  const p = w.peds.get(pl.pid);
  const you = p && w.pedPos(p);
  if (you && Math.hypot(you.x - val.bay.x, you.y - val.bay.y) > FAR + 60) {
    const bay = freeSpace(w, r, you);
    if (bay) { val.bay = bay; val.since = w.time; aim(w, car, bay); }
  }
  if (!car.serviceParked && w.time - val.since < GIVE_UP) return 'going';
  if (!car.serviceParked) {
    // Took too long (stuck in traffic, lost): it's left in the space.
    unseatPed(w, driver, true);
    placeCar(w, pl, r, val.bay);
  }
  release(w, car, driver);
  r.at = { x: car.body.x, y: car.body.y };
  r.parked = { ...r.at };
  r.angle = car.body.angle;
  return 'parked';
}

/** Where it is on its way (for the map). */
export const valetAt = (w: World, val: Valet): { x: number; y: number } | null => w.vehicles.get(val.car)?.body ?? null;
