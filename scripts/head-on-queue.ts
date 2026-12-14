// Reconstruct the reported Bayhaven queue with fixed poses and no ambient traffic.
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { cruise, newDrive } from '../src/server/game/ai/driving';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { pedIndex, vehicleIndex } from '../src/shared/packs';
import { stepVehicle } from '../src/shared/sim/physics';
import { obbVsObb } from '../src/shared/sim/dynamic';

process.env.GRIDLOCK_DATA = 'data-smoke/head-on-queue';
deterministic();
const room = new Room('WAIT', 1337);
room.stop();
const w = room.world, dt = 1 / 30;
function driver(y: number, direction: number) {
  const car = spawnVehicle(w, vehicleIndex('sedan'), 1124, y, direction * Math.PI / 2);
  const ped = spawnPed(w, pedIndex('civilian'), 1124, y);
  seatPed(w, ped, car, 0);
  return { car, ped, y, stopped: 0 };
}

function replay(gap: number, blocked = false) {
  w.vehicles.clear();
  w.peds.clear();
  // Give the vehicle in its own lane the lower ID. The oncoming driver
  // should still make room when both rear corridors are free.
  const north = driver(711, -1), south = driver(706, 1);
  const drivers = [south, north];
  if (gap) drivers.push(driver(706 - gap, 1), driver(711 + gap, -1));
  if (blocked) {
    spawnPed(w, pedIndex('civilian'), 1124, 706 - gap - 3.5);
    spawnPed(w, pedIndex('civilian'), 1124, 711 + gap + 3.5);
  }
  let longest = 0, passed = false;
  for (let i = 0; i < (blocked ? 6 : 20) * 30; i++) {
    w.time += dt;
    w.rebuildHashes();
    for (const { car, ped } of drivers) cruise(w, car, ped, dt);
    if (!i) {
      const a = south.ped.ai!.drive!.pts[0], b = north.ped.ai!.drive!.pts[0];
      assert(a.x < 1124 && a.y > 711 && b.x > 1124 && b.y < 706);
      console.log('South and north targets', a.x, a.y, b.x, b.y);
    }
    if (!gap && i === 60) assert(south.car.body.y < 706 && north.car.body.y === 711);
    for (const d of drivers) {
      const { car } = d;
      if (blocked) assert(Math.abs(car.body.y - d.y) < 0.01, 'hold with pedestrians behind');
      assert(!stepVehicle(car.body, car.spec, car.ctl, dt, w.statics, true));
      d.stopped = Math.hypot(car.body.vx, car.body.vy) < 0.5 ? d.stopped + dt : 0;
      longest = Math.max(longest, d.stopped);
    }
    // Check before contact resolution could hide a collision.
    const boxes = drivers.map(({ car }) => ({ ...car.body, hl: car.spec.length / 2, hw: car.spec.width / 2 }));
    for (let a = 0; a < boxes.length; a++) for (let b = 0; b < a; b++) assert(!obbVsObb(boxes[a], boxes[b]));
    w.rebuildHashes();
    resolveContacts(w);
    if (south.car.body.y > north.car.body.y + 5) {
      console.log('Spacing', gap, 'passed at', ((i + 1) * dt).toFixed(2), 's, longest stop', longest.toFixed(2), 's');
      passed = true;
      break;
    }
  }
  assert.equal(passed, !blocked);
  if (!blocked) assert(longest < 12, 'avoid a prolonged standstill');
}
for (const gap of [0, 6, 7, 9, 12]) replay(gap);
replay(6, true);

// Seed 1337 at 31 seconds. The hatchback already steered away, so its
// heading points across the verge. The wagon blocks the sweeper's reverse.
function sweeperQueue() {
  w.vehicles.clear();
  w.peds.clear();
  function at(model: string, x: number, y: number, angle: number) {
    const car = spawnVehicle(w, vehicleIndex(model), x, y, angle);
    const ped = spawnPed(w, pedIndex('civilian'), x, y);
    seatPed(w, ped, car, 0);
    return { car, ped };
  }
  const sweeper = at('sweeper', 1461.242, 457.718, -3.15177);
  const wagon = at('wagon', 1467.598, 456.600, -2.21455);
  const hatch = at('hatchback', 1454.943, 458.239, 5.94854);
  const drivers = [sweeper, wagon, hatch];
  for (let tick = 0; tick < 20 * 30; tick++) {
    w.time += dt;
    w.rebuildHashes();
    for (const { car, ped } of drivers) cruise(w, car, ped, dt);
    for (const { car } of drivers) assert(!stepVehicle(car.body, car.spec, car.ctl, dt, w.statics, true));
    const boxes = drivers.map(({ car }) => ({ ...car.body, hl: car.spec.length / 2, hw: car.spec.width / 2 }));
    for (const [i, box] of boxes.entries()) for (let j = 0; j < i; j++) assert(!obbVsObb(box, boxes[j]));
    if (hatch.car.body.x > sweeper.car.body.x + 6 && sweeper.car.body.x < 1456 && wagon.car.body.x < 1461) {
      console.log('Sweeper and hatchback passed and wagon resumed at', ((tick + 1) * dt).toFixed(2), 's');
      return;
    }
  }
  assert.fail('Sweeper, hatchback and following wagon must all make progress');
}
sweeperQueue();

// The oncoming compact brakes just after both drivers see one another.
// Its two-second timeout used to put the bike back on a route behind it.
for (const scenario of ['calm', 'panic', 'interrupted']) {
  const panic = scenario === 'panic';
  w.vehicles.clear(); w.peds.clear();
  const bike = spawnVehicle(w, vehicleIndex('streetbike'), 879.27, 793.77, -1.68);
  const rider = spawnPed(w, pedIndex('civilian'), bike.body.x, bike.body.y);
  seatPed(w, rider, bike, 0);
  const compact = spawnVehicle(w, vehicleIndex('compact'), 876.49, 779.06, -4.99);
  for (const [v, speed] of [[bike, 1.43], [compact, 4.87]] as const) {
    v.body.vx = speed * Math.cos(v.body.angle);
    v.body.vy = speed * Math.sin(v.body.angle);
  }
  const hull = (v: typeof bike) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
  let released = false;
  for (let i = 0; i < 150; i++) {
    w.time += dt;
    w.rebuildHashes();
    // Another maneuver takes over for half a second during the pass.
    const interrupted = scenario === 'interrupted' && i === 66;
    if (interrupted) w.time += 0.5;
    cruise(w, bike, rider, dt, panic);
    if (interrupted) {
      assert.notEqual(rider.ai!.drive?.why, 'head-on avoidance', 'discard an expired maneuver');
      released = true;
      break;
    }
    if (rider.ai!.drive?.why !== 'head-on avoidance') {
      assert.notEqual(scenario, 'interrupted');
      assert(bike.body.y + bike.spec.length / 2 < compact.body.y - compact.spec.length / 2, 'finish passing before returning to the lane');
      released = true;
      break;
    }
    compact.body.vx = compact.body.vy = 0;
    stepVehicle(bike.body, bike.spec, bike.ctl, dt, w.statics, true);
    assert(!obbVsObb(hull(bike), hull(compact)));
  }
  assert(released, 'resume driving once clear');
}

// Straight road, but the route now points behind the coupe. Panic may
// increase cruising speed, never the speed through a reversal or a pedestrian.
for (const obstacle of ['clear', 'reverse', 'pedestrian', 'stopped car']) {
  w.vehicles.clear(); w.peds.clear();
  const coupe = spawnVehicle(w, vehicleIndex('coupe'), 1124.46, 735, -Math.PI / 2);
  const driver = spawnPed(w, pedIndex('civilian'), coupe.body.x, coupe.body.y);
  seatPed(w, driver, coupe, 0);
  driver.ai!.drive = newDrive(w, coupe);
  if (obstacle === 'reverse') coupe.body.angle = Math.PI / 2;
  if (obstacle === 'pedestrian') spawnPed(w, pedIndex('civilian'), coupe.body.x, 727);
  if (obstacle === 'stopped car') spawnVehicle(w, vehicleIndex('wagon'), coupe.body.x, 725, -Math.PI / 2);
  coupe.body.vy = obstacle === 'reverse' ? 9 : -9;
  w.rebuildHashes();
  cruise(w, coupe, driver, dt, true);
  if (obstacle === 'clear') assert(coupe.ctl.throttle > 0, 'still accelerates on an open road');
  else assert(coupe.ctl.throttle < 0, 'brake for ' + obstacle);
}
console.log('Stopped compact, recovery turn and panic braking controls passed');

// The lane itself is clear but a parked car is on the outside of the U-turn.
{
  w.vehicles.clear(); w.peds.clear();
  const sedan = spawnVehicle(w, vehicleIndex('sedan'), 1124.46, 735, -Math.PI / 2);
  const driver = spawnPed(w, pedIndex('civilian'), sedan.body.x, sedan.body.y);
  seatPed(w, driver, sedan, 0);
  driver.ai!.drive = newDrive(w, sedan);
  sedan.body.angle = Math.PI / 2 - 0.01;
  sedan.body.vy = 11.4;
  spawnVehicle(w, vehicleIndex('sedan'), sedan.body.x + 9, sedan.body.y + 1, 0);
  w.rebuildHashes();
  cruise(w, sedan, driver, dt);
  assert(sedan.ctl.throttle < 0, 'brake before swinging out toward the parked sedan');
  sedan.body.vy = 5;
  cruise(w, sedan, driver, dt);
  assert(sedan.ctl.throttle <= 0, 'a smaller turning radius must not restart acceleration');
  sedan.body.angle = -Math.PI / 2;
  sedan.body.vy = -5;
  cruise(w, sedan, driver, dt);
  assert(sedan.ctl.throttle > 0, 'return to cruising after the reversal');
  console.log('Wide turn braking and release passed');
}
