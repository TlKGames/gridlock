// Exercise an actual Bayhaven timetable without advancing the rest of the city.
import * as THREE from 'three';
import { passengerEye, sizeBasedEye, SEAT_BACK } from '../src/client/game/seatLayout';
import { ChaseOrbit } from '../src/client/game/chaseOrbit';
import { vehicleChase } from '../src/client/game/vehicleChase';
import { SeatView } from '../src/client/render/seatView';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { seatPed } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { stationEnter, trainLeave, trainPositions, updateTrains, fellowPassengers } from '../src/server/game/systems/trains';
import { Mode } from '../src/shared/protocol';
import { CAR_PITCH } from '../src/shared/world/railgen';
import { groundOf } from '../src/shared/world/levels';
import { installWays, heightAt } from '../src/shared/world/ways';
import { RailFade } from '../src/client/render/railFade';

deterministic();
const room = new Room('RAIL', 1337, 'free');
room.stop();
const w = room.world, rail = w.city.railway!;
installWays(w.city.ways);
function rider(name: string) {
  const pl = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  return { pl, ped: w.peds.get(pl.pid)! };
}
const end = rider('End'), middle = rider('Middle');
const riders = [end, middle];
const frames: unknown[] = [];
const fade = new class extends RailFade {
  get strength() { return this.focus.value.w; }
}(rail, w.city.ways.find(way => way.strip === rail.strip)!);
function capture(label: string, { pl, ped }: typeof end) {
  const car = w.vehicles.get(ped.vehicle);
  if (car) Object.assign(ped.body, { x: car.body.x, y: car.body.y, angle: car.body.angle, vx: car.body.vx, vy: car.body.vy });
  pl.snapCount = 0;
  const snap = buildSnapshot(w, pl);
  assert.ok(snap.t === 's' && !snap.k.length);
  assert.equal(snap.you.mode, car ? Mode.Passenger : Mode.Foot);
  if (car) {
    assert.equal(snap.you.fellowPassengers, 1);
    assert.deepEqual(snap.you.transit?.trains, trainPositions(w));
  }
  frames.push({ ...snap, label });
}
updateTrains(w, 1/30);
const cars = [...w.vehicles.values()].filter(v => v.spec.id === rail.spec.car).slice(0, 3);
// A bus-style seat would look into the sliding doors. Check the metro's
// central window span and sill against art/train.py for all eight seats.
const spec = cars[0].spec;
for (let seat = 1; seat < spec.seats; seat++) {
  const e = passengerEye(spec, sizeBasedEye(spec), seat);
  const toGlass = spec.width/2 - Math.abs(e.y);
  const along = e.x - SEAT_BACK + toGlass / Math.tan(1.25);
  assert.ok(toGlass > 0 && Math.abs(along) < spec.length * 0.28 - 0.85);
  assert.ok(e.z > 2.05 && e.z < spec.height - 0.75);
}
const start = rail.stations[0];
Object.assign(end.ped.body, start.exits[0]);
capture('street', end);
assert.ok(stationEnter(w, end.pl, end.ped));
assert.equal(end.ped.vehicle, cars[0].id);
seatPed(w, middle.ped, cars[1], 1);
function sample(name: string) {
  capture(name + 'End', end);
  capture(name + 'Middle', middle);
}
sample('board');
// The camera runs on projected map coordinates. The train body stays on its strip.
Object.assign(globalThis, { window: {} });
function camera() {
  const cam = new THREE.PerspectiveCamera(50, 16/9, 1.5, 900);
  const view = new SeatView(cam, new THREE.Scene());
  view.k = 1;
  const orbit = new ChaseOrbit(), input = { fpYaw: 0, fpPitch: 0 };
  const last = new THREE.Quaternion(), point = new THREE.Vector3();
  let started = false;
  function ride(car: typeof cars[number], angle = car.body.angle, zoom = 1, dt = 1/30) {
    const { x, y, vx, vy } = car.body;
    const at = groundOf(x, y), floor = heightAt(x, y);
    const heading = orbit.railHeading(car.id, angle, vx, vy);
    const spot = vehicleChase(at.x, at.y, floor, heading, car.id, car.spec, zoom, undefined, orbit, input, Math.hypot(vx, vy));
    view.apply(dt, spot, { x: 0, y: 0 });
    cam.updateMatrixWorld();
    assert.ok(cam.position.y > floor + car.spec.height + 0.5, 'eye below roof or platform canopy');
    // The adjacent roof starts one car pitch minus half a car away. Its
    // 30 cm rooftop equipment must sit below the ray to the occupied roof.
    const run = Math.hypot(cam.position.x - at.x, cam.position.z - at.y);
    const rise = cam.position.y - floor - car.spec.height;
    const gap = CAR_PITCH - car.spec.length / 2;
    assert.ok(run < gap || rise * gap > 0.3 * run, 'neighbor blocks sightline');
    point.set(at.x, floor + car.spec.height, at.y).project(cam);
    assert.ok(Math.abs(point.x) < 0.01 && Math.abs(point.y) < 0.01 && point.z < 1, 'lost car');
    if (started && zoom === 1) assert.ok(last.angleTo(cam.quaternion) <= 3 * dt + 0.001, 'abrupt turn');
    started = true;
    last.copy(cam.quaternion);
    return heading;
  }
  return { cam, view, input, ride, orbit };
}
const views = [camera(), camera()];
const visited = new Set<number>();
let outbound = false, inbound = false, done = false;
for (let tick = 0; tick < 30000; tick++) {
  updateTrains(w, 1/30);
  const b = cars[1].body, g = groundOf(b.x, b.y);
  const pos = trainPositions(w)[0];
  assert.deepEqual(pos, [Math.round(g.x), Math.round(g.y)]);
  if (!b.vy) visited.add(Math.round(g.y));
  for (const [i, view] of views.entries()) {
    const car = cars[i];
    const heading = view.ride(car);
    if (Math.abs(b.vy) > 0.25 || inbound) assert.ok(Math.sin(heading) * (b.vy < -0.25 || inbound ? -1 : 1) > 0.99);
    if (Math.abs(b.vy) > 5) assert.ok((view.cam.position.z - car.body.y) * b.vy < 0, 'camera ahead of train');
    const at = groundOf(car.body.x, car.body.y);
    assert.equal(at.f, rail.strip);
    assert.equal(fellowPassengers(w, car), 1);
    fade.update(at.x, at.y, heightAt(car.body.x, car.body.y), false);
    assert.equal(fade.strength, 0);
    fade.update(at.x, at.y, 0, true);
    assert.equal(fade.strength, 1);
  }
  if (!outbound && b.vy > 10) { outbound = true; sample('forward'); }
  if (!inbound && b.vy < -10) { inbound = true; sample('reverse'); }
  if (inbound && b.vy === 0 && Math.abs(g.y - start.a) < 0.1) { done = true; break; }
}
assert.ok(outbound && inbound && done);
assert.equal(visited.size, rail.stations.length);
sample('return');
// Bayhaven runs straight. Exercise a bend across the angle wrap separately.
for (const hz of [30, 60, 120]) {
  const v = camera(), car = cars[1];
  for (let i = 0; i <= hz * 2; i++) {
    const a = 2.5 + i / hz;
    v.ride(car, Math.atan2(Math.sin(a), Math.cos(a)), 1, 1/hz);
  }
  for (const zoom of [0.45, 2.2]) {
    v.input.fpPitch = -0.5;
    v.view.blocker = (_x, _y, _tx, _ty, z) => {
      assert.ok(z > rail.z, 'street obstacle treated as track obstacle');
      return 0.05;
    };
    v.ride(car, car.body.angle, zoom);
    assert.ok(v.cam.position.y > rail.z + 10, 'blocked orbit failed to rise');
  }
  assert.equal(v.orbit.railHeading(0, 0, 0, 0), 0);
}
for (const { pl, ped } of riders) {
  trainLeave(w, pl, ped, w.vehicles.get(ped.vehicle)!);
  assert.ok(!ped.vehicle && start.exits.some(e => e.x === ped.body.x && e.y === ped.body.y));
}
capture('exit', end);
if (process.env.TRAIN_CAPTURE) writeFileSync(process.env.TRAIN_CAPTURE, JSON.stringify(frames));
console.log('PASS round trip', rail.stations.length, 'stations, end and middle riders, map, fades, counts, exit');
