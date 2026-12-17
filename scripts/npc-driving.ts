import { obstructsRoad } from '../src/server/game/ai/roadObstruction';
import { chooseCurb, cruisingCurb, vehicleBoxes, legallyParked } from '../src/server/game/ai/parking';
import { leaveParking, parkingGoal, startDetour, yieldToFlatbed } from '../src/server/game/ai/manoeuvres';
import { updateAi } from '../src/server/game/ai/brain';
import { driveways } from '../src/shared/world/driveway';
import { BAY_DEPTH, BAY_WIDTH, DRIVE_WIDTH, lotLayout } from '../src/shared/world/parkingLayout';
import { Breakables } from '../src/shared/world/breakables';
import { LEVEL_BAND } from '../src/shared/world/levels';
import { hasStopSign, lightState } from '../src/shared/world/traffic';
import { impoundAt } from '../src/shared/world/impound';
import { STREET_PROPS, VEHICLES, WEAPONS } from '../src/shared/packs';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { updateVehicles } from '../src/server/game/systems/movement';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { pedIndex, vehicleIndex, weaponIndex } from '../src/shared/packs';
import { SpatialHash } from '../src/server/game/spatial';
import { World } from '../src/server/game/world';
import { forwardSpeed, stepVehicle } from '../src/shared/sim/physics';
import { beginTrafficDecisions, endTrafficDecisions, cruise, newDrive, routeTo } from '../src/server/game/ai/driving';
import { planJunctionPass } from '../src/server/game/ai/junctionPass';
import { mayEnter, commitJunction, nextJunction } from '../src/server/game/ai/junctions';
import { findRoute, laneOf } from '../src/server/game/ai/route';
import { giveWeapon, removeVehicle, seatPed, spawnPed, spawnVehicle } from '../src/server/game/factory';
import { Rng } from '../src/shared/rng';
import { FX } from '../src/shared/protocol';
import { hitscan } from '../src/server/game/combat/ranged';
import { tryFire } from '../src/server/game/combat/fire';
import { Room } from '../src/server/room';

process.env.GRIDLOCK_DATA = 'data-smoke/npc-driving';
const room = new Room('LANE', 1337);
room.stop();
const w = room.world;

// Ordinary routing reuses its arrays. A nested route and a failed search must leave no stale path.
{
  const from = w.city.segs[0].a, to = w.city.segs[0].b;
  const direct = findRoute(w, from, to);
  assert.equal(direct.at(-1), to);
  assert.deepEqual(findRoute(w, from, to, to), []);
  const nested = findRoute(w, from, to, undefined, () => {
    assert.deepEqual(findRoute(w, to, from, from), []);
    return 0;
  });
  assert.deepEqual(nested, direct);
  assert.deepEqual(findRoute(w, from, to), direct);
}

// An outer travel lane can lie beyond the last grid line while still belonging to its road.
{
  const { xs, ys } = w.city;
  const east = xs.at(-1)!.pos, south = ys.at(-1)!.pos;
  const sites = [
    [east + 3.65, 1108.55], [east, 1108.55], [xs[0].pos - 3, 1108.55],
    [1000, south + 3], [1000, south], [1000, ys[0].pos - 3], [east + 3, south + 3]
  ];
  for (const [x, y] of sites) {
    assert.equal(w.map.cellAt(x, y), -1);
    const nearest = Math.min(...w.city.nodes.map(n => Math.hypot(n.x - x, n.y - y)));
    const roadDistance = Math.min(...w.city.segs.map(s =>
      Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1))));
    for (const projectedX of [x, x + LEVEL_BAND]) {
      const n = w.map.nearestNode(projectedX, y);
      assert(Math.abs(Math.hypot(n.x - x, n.y - y) - nearest) < 1e-8, 'use the junction on this edge of town');
      assert(Math.abs(w.map.nearestSegment(projectedX, y).d - roadDistance) < 1e-8, 'snap to the adjacent perimeter road');
    }
  }
}

const seg = w.city.segs.find(s => s.lanes > 1 && s.axis === 'h' && s.x1 - s.x0 > 90)!;
const lane = laneOf(w, seg, 1, 1);
function driver(x: number, y: number, angle: number, model = 'sedan') {
  const car = spawnVehicle(w, vehicleIndex(model), x, y, angle);
  const ped = spawnPed(w, pedIndex('civilian'), x, y);
  seatPed(w, ped, car, 0);
  return { car, ped };
}
const { car, ped } = driver(lane.sx + 10, lane.sy + 0.9, 0);
const d = newDrive(w, car);
assert.equal(d.lane, 1, 'start in the occupied outer lane');
ped.ai!.drive = d;
car.body.vx = 16.2;
let brakeTicks = 0, peakYawRate = 0;
for (let i = 0; i < 45; i++) {
  w.rebuildHashes();
  cruise(w, car, ped, 1/30);
  peakYawRate = Math.max(peakYawRate, Math.abs(car.body.av));
  if (car.ctl.throttle < 0 || car.ctl.handbrake) brakeTicks++;
  stepVehicle(car.body, car.spec, car.ctl, 1/30, w.statics, true);
}
assert(peakYawRate < 0.26, 'settle into the lane without a sharp heading correction');
assert(Math.abs(car.body.y - lane.sy) < 0.35, 'recover lane center before the next junction');
assert.equal(brakeTicks, 0, 'a slight cruise overshoot needs no brake lights');

// A stopped driver ahead stays in line longer than the old forced-pass timer.
const lead = driver(car.body.x + 22, lane.sy, 0);
let heldTicks = 0;
for (let i = 0; i < 600; i++) {
  w.time += 1 / 30;
  w.rebuildHashes();
  cruise(w, car, ped, 1 / 30);
  stepVehicle(car.body, car.spec, car.ctl, 1 / 30, w.statics, true);
  assert.equal(d.reverseT, 0);
  assert.equal(d.bypassT, 0);
  if (i >= 570 && car.ctl.handbrake) heldTicks++;
}
assert(lead.car.body.x - car.body.x > car.spec.length, 'stop behind the leader');
assert.equal(heldTicks, 30, 'steady brake lights at a stop');
w.vehicles.clear();
const node = lane.to;
node.lights = false;
const first = driver(node.x - node.wv/2 - 4, node.y + 1.8, 0).car;
const later = driver(node.x - 1.8, node.y - node.wh/2 - 3, Math.PI/2).car;
w.rebuildHashes();
mayEnter(w, first, node, 'h', null);
w.time += 0.25;
assert(!mayEnter(w, later, node, 'v', null), 'yield to the earlier arrival even when it is stopped');
assert(mayEnter(w, first, node, 'h', null));
commitJunction(w, first, node);
assert(!mayEnter(w, later, node, 'v', null), 'protect the gap from stop line to junction');
w.vehicles.delete(first.id);
w.rebuildHashes();
assert(mayEnter(w, later, node, 'v', null), 'next driver goes once clear');
console.log('NPC lane tracking, cruise braking and junction order passed');

// A blocked outbound lane must not give its waiting driver a veto on the cross street.
w.vehicles.set(first.id, first);
const exit = { x: node.x + node.wv / 2 + 1, y: node.y + 1.8 };
const jam = spawnVehicle(w, first.type, exit.x + 2, exit.y, 0);
w.rebuildHashes();
w.time += 3;
assert(!mayEnter(w, first, node, 'h', exit));
assert(mayEnter(w, later, node, 'v', null), 'cross traffic can leave while the first exit is full');
w.vehicles.delete(jam.id);
w.rebuildHashes();
w.time += 0.25;
assert(!mayEnter(w, first, node, 'h', exit), 'a newly clear approach rejoins behind the waiting driver');

assert(mayEnter(w, first, node, 'h', exit, true), 'a frightened driver takes a clear opening ahead of uncommitted traffic');
assert(!mayEnter(w, later, node, 'v', null), 'the other driver yields to the escaping car');
commitJunction(w, later, node);
assert(!mayEnter(w, first, node, 'h', exit, true), 'panic still respects a committed crossing');

// After unloading, an NPC-owned traffic car retains its VIN without becoming a driverless lane obstruction.
const traffic = driver(lane.sx + 28, lane.sy, 0);
const registration = w.registry.get(traffic.car)!;
traffic.car.authorizedDriver = traffic.ped.id;
w.registry.drive(traffic.ped, traffic.car);
removeVehicle(w, traffic.car, true);
const parked = w.registry.show(registration);
assert.equal(parked.vin, traffic.car.vin);
assert(registration.slot?.startsWith('parking:'));
assert.deepEqual(registration.parked, registration.at);
assert(Math.hypot(parked.body.x - traffic.car.body.x, parked.body.y - traffic.car.body.y) > 1);

// Tick a line of cars on both sides plus cross traffic from rest through a real four-way junction.
w.vehicles.clear(); w.peds.clear();
// A crossroads of streets (not where a back alley crosses one: it's a lane wide).
const four = w.city.nodes.find(n => n.segs.length === 4 && !n.lights && !n.segs.some(id => w.city.segs[id].alley))!;
const queues = four.segs.flatMap(id => {
  const seg = w.city.segs[id];
  const dir = seg.b === four.id ? 1 : -1;
  const l = laneOf(w, seg, dir, 0);
  return [4, 12].map(back => {
    const pair = driver(l.ex - l.hx * back, l.ey - l.hy * back, Math.atan2(l.hy, l.hx));
    return { ...pair, crossed: false };
  });
});
for (let tick = 0; tick < 30 * 45; tick++) {
  w.time += 1/30;
  w.rebuildHashes();
  for (const q of queues) {
    cruise(w, q.car, q.ped, 1/30);
    stepVehicle(q.car.body, q.car.spec, q.car.ctl, 1/30, w.statics, true);
    if (Math.abs(q.car.body.x - four.x) < four.wv/2 && Math.abs(q.car.body.y - four.y) < four.wh/2) q.crossed = true;
  }
}
assert(queues.every(q => q.crossed), 'all eight drivers get a turn through the intersection');

for (const shot of ['miss', 'direct', 'aimed']) {
  w.vehicles.clear(); w.peds.clear(); w.fx.length = 0;
  const target = driver(lane.sx + 40, lane.sy, 0);
  const shooter = spawnPed(w, pedIndex('civilian'), target.car.body.x - 22, lane.sy);
  const pistol = weaponIndex('pistol');
  shooter.wi = giveWeapon(shooter, pistol, 20);
  shooter.trigger = true;
  shooter.aim = shot === 'miss' ? 0.3 : 0;
  shooter.spec = { ...shooter.spec, accuracy: 1 };
  w.rebuildHashes();
  // A fixed, mid-door-height ray isolates the impact response from trigger spread.
  if (shot === 'direct') hitscan(w, shooter, shooter.body.x, shooter.body.y, 0.7, 0, WEAPONS[pistol], pistol, 0);
  else {
    // Accuracy removes aim error, but the gun still has a spread cone. Use
    // the same near-center draw for both trigger pulls, independent of traffic.
    const rng = w.rng;
    w.rng = new Rng(98);
    try { tryFire(w, shooter); } finally { w.rng = rng; }
  }
  const event = w.fx.find(e => e[0] === FX.Shot && e[7] === shooter.id);
  assert(event, 'pistol fired');
  const [, x, y, endX, endY, , material, , endZ, z] = event;
  const damage = target.car.spec.hp - target.car.hp, panic = target.ped.ai!.panicT;
  console.log({ shot, ray: [x, y, z, endX, endY, endZ], material, vehicle: damage ? target.car.id : null, damage, panic });
  if (shot === 'miss') {
    assert.equal(damage, 0);
    assert.equal(panic, 0);
    continue;
  }
  assert(Math.abs(endX - (target.car.body.x - target.car.spec.length / 2)) < 0.02);
  assert(Math.abs(endY - target.car.body.y) < target.car.spec.width / 2);
  assert(endZ >= 0 && endZ <= target.car.spec.height);
  assert(damage > 0, 'bullet must hit the target vehicle');
  assert(panic >= 6, 'a direct hit spooks a driver beyond the close gunfire radius');
  cruise(w, target.car, target.ped, 1/30, true);
  assert(target.car.ctl.throttle > 0 && !target.car.ctl.handbrake, 'the driver accelerates with a clear escape lane');
}
console.log('Blocked exits, restored traffic, four-way lines and driver gunfire reactions passed');

// A crooked parked car narrows a one-lane approach. A line of cars can pass inside
// its lane, and the parked car stays where the owner left it.
w.vehicles.clear(); w.peds.clear();
const narrow = w.city.segs.find(s => s.parking && s.axis === 'h' && s.x1 - s.x0 > 110)!;
const travel = laneOf(w, narrow, 1, 0);
const nose = spawnVehicle(w, vehicleIndex('sedan'), travel.sx + 45, travel.sy + 2.2, -0.33);
const line = [28, 18, 8].map(offset => driver(travel.sx + offset, travel.sy, 0));
for (let tick = 0; tick < 900 && line.some(q => q.car.body.x < nose.body.x + 6); tick++) {
  w.time += 1/30; w.rebuildHashes();
  for (const q of line) {
    cruise(w, q.car, q.ped, 1/30);
    stepVehicle(q.car.body, q.car.spec, q.car.ctl, 1/30, w.statics, true);
    assert(!obbVsObb({ ...nose.body, hl: nose.spec.length/2, hw: nose.spec.width/2 },
      { ...q.car.body, hl: q.car.spec.length/2, hw: q.car.spec.width/2 }), 'pass the protruding car without contact');
  }
}
assert(line.every(q => q.car.body.x > nose.body.x + 5), 'the whole line advances past the crooked car');

// Leave a stationary car in the selected exit for the entire test. The lead
// driver must pick a free, legal exit without waiting for that car to disappear.
w.vehicles.clear(); w.peds.clear();
const ingress = w.city.segs[four.segs.find(id => w.city.segs[id].lanes === 1)!];
const approach = laneOf(w, ingress, ingress.b === four.id ? 1 : -1, 0);
const front = driver(approach.ex - approach.hx * 4, approach.ey - approach.hy * 4, Math.atan2(approach.hy, approach.hx));
w.rebuildHashes();
cruise(w, front.car, front.ped, 1/30);
const exitPoint = nextJunction(w, front.ped.ai!.drive!)!.exit!;
const outgoing = w.map.nearestSegment(exitPoint.x, exitPoint.y).seg;
const heading = laneOf(w, outgoing, outgoing.a === four.id ? 1 : -1, 0);
spawnVehicle(w, front.car.type, exitPoint.x + heading.hx * 2, exitPoint.y + heading.hy * 2, Math.atan2(heading.hy, heading.hx));
let entered = false, cleared = false;
for (let i = 0; i < 30 * 50 && !cleared; i++) {
  w.time += 1/30; w.rebuildHashes();
  cruise(w, front.car, front.ped, 1/30);
  stepVehicle(front.car.body, front.car.spec, front.car.ctl, 1/30, w.statics, true);
  const inside = Math.abs(front.car.body.x - four.x) < four.wv/2 && Math.abs(front.car.body.y - four.y) < four.wh/2;
  entered ||= inside;
  cleared = entered && !inside;
}
assert(cleared, 'a permanently blocked exit does not strand traffic when a legal alternate is open');
console.log('Curbside line and blocked-exit recovery passed');

// A box truck must cross the center line to clear this crooked taxi near a stop line.
for (const traffic of [false, true]) {
  w.vehicles.clear(); w.peds.clear();
  const end = laneOf(w, narrow, -1, 0);
  const cab = spawnVehicle(w, vehicleIndex('taxi'), end.ex + 16, end.ey - 1.75, Math.PI + 0.39);
  if (traffic) seatPed(w, spawnPed(w, pedIndex('civilian'), cab.body.x, cab.body.y), cab, 0);
  const truck = spawnVehicle(w, vehicleIndex('boxtruck'), cab.body.x + 6.7, end.ey, Math.PI);
  const operator = spawnPed(w, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(w, operator, truck, 0);
  const other = traffic ? driver(cab.body.x - 30, narrow.y0 + 1.8, 0).car : undefined;
  if (other) other.body.vx = 9;
  let crossed = false;
  for (let tick = 0; tick < 900 && truck.body.x > end.ex + 1; tick++) {
    w.time += 1/30; w.rebuildHashes();
    cruise(w, truck, operator, 1/30);
    stepVehicle(truck.body, truck.spec, truck.ctl, 1/30, w.statics, true);
    if (other) other.body.x += other.body.vx / 30;
    if (other && other.body.x < truck.body.x + 5) assert(truck.body.y < narrow.y0, 'wait for the approaching car');
    crossed ||= truck.body.y > narrow.y0;
    for (const o of other ? [cab, other] : [cab]) {
      assert(!obbVsObb({ ...truck.body, hl: truck.spec.length/2, hw: truck.spec.width/2 },
        { ...o.body, hl: o.spec.length/2, hw: o.spec.width/2 }), 'truck passes without body contact');
    }
  }
  assert(crossed && truck.body.x < cab.body.x - 9 && Math.abs(truck.body.y - end.ey) < 0.7, 'truck clears taxi and returns before junction');
}
console.log('Box truck waits for oncoming traffic, clears an angled taxi and merges back');

// A distant car can reserve part of a pull-in. A nearby trailer can also
// swing into it while its tractor stays clear. Recheck both on each decision.
{
  const scene = new World(1337);
  const street = scene.city.segs.find(s => s.parking && s.axis === 'h' && s.x1 - s.x0 > 110)!;
  const lane = laneOf(scene, street, 1, street.lanes - 1);
  const x = (lane.sx + lane.ex) / 2, y = lane.sy;
  const car = spawnVehicle(scene, vehicleIndex('sedan'), x, y, 0);
  const target = { lot: 1, x: x + 20, y: y + 2, angle: 0 };
  const goal = { lot: 1, street, entrance: target, pullOver: target, curb: target, indoors: false };
  car.parkingTarget = target;
  const rig = spawnVehicle(scene, vehicleIndex('semi'), x + 150, y, 0);
  assert.equal(chooseCurb(scene, car, goal), target);
  rig.parkingTarget = { lot: 2, x: x + 10, y: y + 1, angle: 0 };
  assert.notEqual(chooseCurb(scene, car, goal), target, 'another pull-in reserves the middle of the path');
  delete rig.parkingTarget;
  rig.body.x = x + 12;
  rig.body.y = y + 10;
  assert.equal(chooseCurb(scene, car, goal), target, 'a parallel rig leaves the path clear');
  rig.trailer = Math.PI / 2;
  assert.notEqual(chooseCurb(scene, car, goal), target, 'the articulated trailer alone blocks the path');
  rig.trailer = 0;
  assert.equal(chooseCurb(scene, car, goal), target, 'the same target becomes usable as soon as the trailer clears');
  delete car.parkingTarget;
  rig.body.x = x + 150;
  const marked = chooseCurb(scene, car, goal);
  assert(marked?.index !== undefined, 'the driver finds a marked curb bay');
  // Force a yield between candidates. A remote reservation blocks the preferred bay.
  // Releasing it on the second tick must not restart the search from the first probe.
  const available = mock.method(scene.registry, 'availableParking');
  let stamp = 0;
  const clock = mock.method(performance, 'now', () => stamp += 1);
  try {
    rig.parkingTarget = marked;
    assert.equal(cruisingCurb(scene, car, goal), undefined);
    assert.equal(available.mock.callCount(), 1);
    assert.equal(cruisingCurb(scene, car, goal), undefined);
    assert.equal(available.mock.callCount(), 1, 'a repeated request cannot spend a second curb slice in the same tick');
    const first = available.mock.calls[0].arguments[1];
    scene.time += 1 / 30;
    delete rig.parkingTarget;
    const next = cruisingCurb(scene, car, goal);
    assert.equal(available.mock.callCount(), 2, 'pending search bypasses the miss cooldown');
    assert.notEqual(available.mock.calls[1].arguments[1], first, 'continues at the next bay');
    assert.notEqual(next?.index, first);
  } finally { clock.mock.restore(); available.mock.restore(); }
  scene.time += 0.3;
  rig.parkingTarget = marked;
  assert.notEqual(chooseCurb(scene, car, goal)?.index, marked.index, 'a new claim immediately excludes the bay');
  delete rig.parkingTarget;
  assert.equal(chooseCurb(scene, car, goal)?.index, marked.index, 'releasing it restores the preferred bay');
  car.parkingTarget = { ...target, x: x + 500 };
  assert.equal(chooseCurb(scene, car, goal)?.index, marked.index, 'a displaced driver reacquires a nearby marked bay');

  delete car.parkingTarget;
  car.body.angle = Math.PI / 2;
  assert.equal(cruisingCurb(scene, car, goal), undefined);
  car.body.angle = 0;
  assert.equal(cruisingCurb(scene, car, goal)?.index, marked.index, 'turning onto the street triggers a fresh search');

  const bays = scene.city.parking.filter(p => p.lot === undefined && p.angle === 0 &&
    p.x > x && p.x < x+25 && Math.abs(p.y-y) < 10);
  const blockers = bays.map(p => spawnVehicle(scene, vehicleIndex('sedan'), p.x, p.y, p.angle));
  assert.equal(cruisingCurb(scene, car, goal), undefined);
  for (const blocker of blockers) removeVehicle(scene, blocker);
  assert.equal(cruisingCurb(scene, car, goal), undefined, 'a stopped driver briefly holds off repeating a failed search');
  scene.time += 0.25;
  assert.equal(cruisingCurb(scene, car, goal)?.index, marked.index, 'a newly vacated space is noticed within a quarter second');
}

// A commuter leaving a perpendicular stall must get past the neighboring row.
// A parallel-parked commuter must make the same handoff with cars on both bumpers.
for (const inLot of [false, true]) {
  const scene = new World(1337);
  const spots = scene.city.parking;
  const index = spots.findIndex(s => {
    if (inLot) return s.lot !== undefined && scene.city.lots[s.lot].use === 'parking' &&
      scene.city.lots[s.lot].front !== -1 && spots.filter(o => o.lot === s.lot).length > 8;
    const { seg, t } = scene.map.nearestSegment(s.x, s.y);
    return s.lot === undefined && seg.axis === 'h' && t > 45;
  });
  const bay = spots[index], type = vehicleIndex('sedan');
  const car = spawnVehicle(scene, type, bay.x, bay.y, bay.angle);
  const resident = spawnPed(scene, pedIndex('civilian'), bay.x, bay.y);
  const neighbours = spots.filter(o => o !== bay && o.lot === bay.lot && o.angle === bay.angle &&
    Math.hypot(o.x - bay.x, o.y - bay.y) < (inLot ? 2 * BAY_WIDTH + 0.1 : 8)).map(o => spawnVehicle(scene, type, o.x, o.y, o.angle));
  assert(neighbours.length >= 2);
  if (inLot) {
    // Another car is already stopped nose-to-nose with this stall.
    const gap = car.spec.length + 0.08;
    neighbours.push(spawnVehicle(scene, type, bay.x + gap * Math.cos(bay.angle),
      bay.y + gap * Math.sin(bay.angle), bay.angle + Math.PI));
  }
  // Through traffic has priority over a car departing from the curb.
  const seg = scene.map.nearestSegment(bay.x, bay.y).seg;
  const direction = Math.cos(bay.angle) >= 0 ? 1 : -1;
  const outer = laneOf(scene, seg, direction, seg.lanes - 1);
  const passing = inLot ? undefined : spawnVehicle(scene, type, bay.x - direction * 13, outer.sy, bay.angle);
  if (passing) passing.body.vx = direction * 11;
  car.spot = index;
  seatPed(scene, resident, car, 0);
  if (!inLot) {
    // Force a budget boundary after the first expansion, even on a fast machine.
    // The same commuter must subsequently finish the maneuver around live traffic.
    car.body.vx = 0.12 * Math.cos(bay.angle);
    car.body.vy = 0.12 * Math.sin(bay.angle);
    scene.rebuildHashes();
    let elapsed = 0;
    const clock = mock.method(performance, 'now', () => elapsed += 5);
    try {
      assert(leaveParking(scene, car, 1 / 30));
      assert.equal(clock.mock.callCount(), 2, 'a rolling departure yields after its budget expires');
      assert(car.ctl.handbrake);
    } finally { clock.mock.restore(); }
  }
  let backedUp = false, departed = false;
  const shape = (v: typeof car) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
  for (let i = 0; i < 1800; i++) {
    scene.time += 1 / 30;
    if (passing) passing.body.x += passing.body.vx / 30;
    scene.rebuildHashes();
    cruise(scene, car, resident, 1 / 30);
    stepVehicle(car.body, car.spec, car.ctl, 1 / 30, scene.statics, true);
    if (inLot && !backedUp && Math.hypot(car.body.x - bay.x, car.body.y - bay.y) < 1) {
      assert(Math.cos(car.body.angle - bay.angle) > 0.999, 'starts backing straight between occupied stalls');
    }
    backedUp ||= forwardSpeed(car.body) < -0.5;
    assert(neighbours.every(o => !obbVsObb(shape(car), shape(o))), 'departure clears each parked car');
    if (passing) assert(!obbVsObb(shape(car), shape(passing)), 'departure yields to approaching traffic');
    if (car.departureBay === undefined && Math.hypot(car.body.x - bay.x, car.body.y - bay.y) > 12) {
      departed = true;
      break;
    }
  }
  assert(departed, 'driver joins traffic and continues down the road');
  if (inLot) assert(backedUp, 'driver uses reverse to maneuver out of the lot');
}
console.log('Occupied lot and curb departures passed.');

for (const model of ['sedan', 'streetbike']) {
  const scene = new World(1337);
  // A street (a back alley is wall to wall: nobody gets by anything there).
  const street = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1 - s.x0 > 95)!;
  const lane = laneOf(scene, street, 1, 0);
  const x = lane.sx + 25, y = lane.sy;
  const car = spawnVehicle(scene, vehicleIndex('sedan'), x, y, 0);
  const resident = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, resident, car, 0);
  const obstacle = spawnVehicle(scene, vehicleIndex(model), x + car.spec.length + 0.12, model === 'streetbike' ? y - 0.5 : y, 0);
  let reversed = false;
  for (let i = 0; i < 1500 && car.body.x < obstacle.body.x + 9; i++) {
    scene.time += 1 / 30; scene.rebuildHashes();
    cruise(scene, car, resident, 1 / 30);
    stepVehicle(car.body, car.spec, car.ctl, 1 / 30, scene.statics, true);
    reversed ||= forwardSpeed(car.body) < -0.4;
    const shape = (v: typeof car) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
    assert(!obbVsObb(shape(car), shape(obstacle)));
  }
  assert(car.body.x > obstacle.body.x + 8, 'driver passes the stationary ' + model);
  if (model === 'sedan') assert(reversed, 'boxed-in driver backs up to gain space');
}

// Test both approaching the line and discovering the blockage partway through the turn.
for (const scenario of ['bus at exit', 'bus mid-turn', 'SUV in junction']) {
  w.vehicles.clear(); w.peds.clear();
  // Streets both ways out of it (a back alley is one lane wall to wall: there's no other lane to borrow).
  const node = w.city.nodes.find(n => !n.lights && n.segs.length === 4 && !n.segs.some(id => w.city.segs[id].alley) && n.segs.some(id => {
    const s = w.city.segs[id];
    return s.a === n.id && s.axis === 'h' && s.lanes === 1 && s.x1 - s.x0 > 90;
  }))!;
  const east = w.city.segs[node.segs.find(id => w.city.segs[id].a === node.id && w.city.segs[id].axis === 'h')!];
  const south = w.city.segs[node.segs.find(id => w.city.segs[id].a === node.id && w.city.segs[id].axis === 'v')!];
  const approach = laneOf(w, south, -1, south.lanes - 1);
  const exit = laneOf(w, east, 1, 0);
  const {car, ped} = driver(approach.ex, approach.ey + 3, -Math.PI / 2);
  const drive = ped.ai!.drive = newDrive(w, car);
  drive.serviceRoads = [south.id, east.id];
  if (scenario === 'bus mid-turn') {
    w.rebuildHashes();
    cruise(w, car, ped, 1 / 30);
    drive.pts.shift();
    Object.assign(car.body, { x: drive.pts[0].x, y: drive.pts[0].y, angle: -Math.PI / 3 });
  }
  const obstacle = scenario === 'SUV in junction'
    ? spawnVehicle(w, vehicleIndex('suv'), exit.sx - 4, exit.sy + 1, -0.8)
    : spawnVehicle(w, vehicleIndex('bus'), exit.sx + 6, exit.sy, 0);
  const oncoming = driver(exit.sx + 48, 2 * node.y - exit.sy, Math.PI).car;
  oncoming.body.vx = -8;
  let borrowed = false, returned = false;
  const shape = (v: typeof car) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
  for (let tick = 0; tick < 1800 && !returned; tick++) {
    w.time += 1 / 30;
    oncoming.body.x += oncoming.body.vx / 30;
    w.rebuildHashes();
    cruise(w, car, ped, 1 / 30);
    stepVehicle(car.body, car.spec, car.ctl, 1 / 30, w.statics, true);
    if (oncoming.body.x > node.x - 4) assert(car.body.y >= node.y, 'yield before borrowing the opposing lane');
    assert(!obbVsObb(shape(car), shape(obstacle)) && !obbVsObb(shape(car), shape(oncoming)), 'clear both vehicles during the turn');
    borrowed ||= car.body.x > exit.sx && car.body.y < node.y;
    returned = car.body.x > obstacle.body.x + 18 && Math.abs(car.body.y - exit.sy) < 0.5;
  }
  assert((scenario === 'SUV in junction' || borrowed) && returned, 'clear ' + scenario + ' and return to the outbound lane');
}

// The player can deliberately block a lane while remaining at the wheel.
{
  w.vehicles.clear(); w.peds.clear();
  const lane = laneOf(w, narrow, 1, 0);
  const x = lane.sx + 30;
  const player = driver(x, lane.sy, 0);
  player.ped.player = {id: 1, pid: player.ped.id} as import('../src/server/game/entities').Player;
  const follower = driver(x - 14, lane.sy, 0);
  let passed = false;
  for (let tick = 0; tick < 1800; tick++) {
    w.time += 1 / 30; w.rebuildHashes();
    cruise(w, follower.car, follower.ped, 1 / 30);
    updateVehicles(w, 1 / 30);
    const shape = (v: typeof car) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
    assert(!obbVsObb(shape(follower.car), shape(player.car)), 'clear the occupied player car');
    if (tick < 210) assert(follower.car.body.y > narrow.y0, 'allow time for a brief player stop');
    if (follower.car.body.x > x + 12 && Math.abs(follower.car.body.y - lane.sy) < 0.6) { passed = true; break; }
  }
  assert(passed && player.car.seats[0] === player.ped.id, 'pass and rejoin while the player is still seated');
}

// A committed van stopped at the corner keeps its physical space, but an
// unobstructed straight movement must eventually get past the abandoned SUV.
{
  w.vehicles.clear(); w.peds.clear();
  const n = four;
  const van = driver(n.x - n.wv / 2 + 0.25, n.y - n.wh / 2 + 0.25, 1.15).car;
  const waiting = driver(n.x - n.wv / 2 - 4, n.y + 1.8, 0).car;
  spawnVehicle(w, vehicleIndex('suv'), n.x - n.wv / 4, n.y - n.wh / 4, -0.95);
  const clearExit = {x: n.x + n.wv / 2 + 1, y: waiting.body.y};
  commitJunction(w, van, n); w.rebuildHashes();
  assert(!mayEnter(w, waiting, n, 'h', clearExit, false, [clearExit]));
  w.time += 2.1;
  mayEnter(w, waiting, n, 'h', clearExit, false, [clearExit]);
  w.time += 4.1;
  assert(!mayEnter(w, waiting, n, 'h', clearExit, false, [van.body, clearExit]), 'a path through the stationary van stays blocked');
  assert(mayEnter(w, waiting, n, 'h', clearExit, false, [clearExit]), 'the independent lane resumes while the van and SUV are still there');
}

// A turning vehicle in the box can share the entrant's heading axis before its tail clears.
{
  w.vehicles.clear(); w.peds.clear();
  const n = four;
  const turning = driver(n.x, n.y + 1.8, 0.55).car;
  turning.body.vx = 2;
  turning.body.vy = 1;
  const waiting = driver(n.x - n.wv/2 - 4, n.y + 1.8, 0).car;
  const exit = {x: n.x + n.wv/2 + 1, y: waiting.body.y};
  w.rebuildHashes();
  assert(!mayEnter(w, waiting, n, 'h', exit, false, [exit]));
  turning.body.y = n.y - n.wh/2;
  w.rebuildHashes();
  assert(mayEnter(w, waiting, n, 'h', exit, false, [exit]));
}

// Both drivers meet on the centerline. Decide controls from the same frame.
{
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = seg.y0;
  const east = driver(x - 17, y, 0), west = driver(x + 17, y, Math.PI);
  east.car.body.vx = 10; west.car.body.vx = -10;
  const pair = [east, west];
  for (let i = 0; i < 330 && east.car.body.x < west.car.body.x + 6; i++) {
    w.time += 1 / 30; w.rebuildHashes();
    for (const {car, ped} of pair) cruise(w, car, ped, 1 / 30);
    if (!i) assert(pair.every(({car}) => car.ctl.steer > 0 && car.ctl.throttle < 0), 'both drivers brake and steer right');
    for (const {car} of pair) stepVehicle(car.body, car.spec, car.ctl, 1 / 30, w.statics, true);
    const box = (v: typeof car) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
    assert(!obbVsObb(box(east.car), box(west.car)));
  }
  assert(east.car.body.x > west.car.body.x + 5, 'both drivers pass and resume travel');
}

// In a decision pass the broad phase should retain a sliding opponent
// just inside the prediction horizon but omit a distant moving car.
{
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = seg.y0;
  const east = driver(x - 9, y, 0), west = driver(x + 15.9, y + 4.98, Math.PI);
  east.car.body.vx = 5;
  Object.assign(west.car.body, { vx: -5, vy: -2 });
  driver(x + 70, y, Math.PI).car.body.vx = -5;
  w.rebuildHashes();
  let checked = 0;
  w.traceWork = (name, units) => { if (name === 'oncoming' && units !== undefined) checked += units; };
  beginTrafficDecisions(w);
  try { cruise(w, east.car, east.ped, 1/30); }
  finally { endTrafficDecisions(); w.traceWork = undefined; }
  assert.equal(checked, 2, 'check self and sliding opponent only');
  assert.equal(east.ped.ai!.drive!.why, 'head-on avoidance');
}

// A former head-on threat has turned away while still ahead of the driver.
{
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = seg.y0;
  const east = driver(x - 9, y, 0), west = driver(x + 9, y, Math.PI);
  east.car.body.vx = 6; west.car.body.vx = -6;
  w.rebuildHashes();
  cruise(w, east.car, east.ped, 1/30);
  assert.equal(east.ped.ai!.drive!.why, 'head-on avoidance');
  // The route switches to a turn point while the threat is still present.
  east.ped.ai!.drive!.pts.unshift({x, y: y+2});
  w.time += 1/30;
  cruise(w, east.car, east.ped, 1/30);
  assert(east.car.ctl.throttle < 0 && !east.car.ctl.handbrake, 'yield on the bend without another straight-line swerve');
  Object.assign(west.car.body, {angle: 0, vx: 8});
  w.time += 1/30;
  w.rebuildHashes();
  cruise(w, east.car, east.ped, 1/30);
  assert.notEqual(east.ped.ai!.drive!.why, 'head-on avoidance');
}

{
  const bike = spawnVehicle(w, vehicleIndex('streetbike'), lane.sx + 28, lane.sy, 0);
  const rider = spawnPed(w, pedIndex('civilian'), bike.body.x, bike.body.y);
  bike.authorizedDriver = rider.id;
  seatPed(w, rider, bike, 0);
  const registration = w.registry.get(bike)!;
  removeVehicle(w, bike, true);
  assert(registration.slot?.startsWith('parking:'));
  const spot = w.city.parking[Number(registration.slot!.slice(8))];
  assert.deepEqual(registration.at, {x: spot.x, y: spot.y});
}

// A diagonal SUV clips the entry to a straight crossing from each compass direction.
for (const model of ['sedan', 'van']) for (const axis of ['h', 'v'] as const) for (const dir of [1, -1] as const) {
  w.vehicles.clear(); w.peds.clear();
  const node = four;
  const roads = node.segs.map(id => w.city.segs[id]).filter(s => s.axis === axis);
  const incoming = roads.find(s => (dir === 1 ? s.b : s.a) === node.id)!;
  const outgoing = roads.find(s => s !== incoming)!;
  const line = laneOf(w, incoming, dir, 0);
  const {car, ped} = driver(line.ex - line.hx * 8, line.ey - line.hy * 8, Math.atan2(line.hy, line.hx), model);
  const drive = ped.ai!.drive = newDrive(w, car);
  drive.serviceRoads = [incoming.id, outgoing.id];
  const suv = spawnVehicle(w, vehicleIndex('suv'), line.ex + line.hx * 3, line.ey + line.hy * 3, Math.atan2(line.hy, line.hx) + 0.67);
  const box = (v: typeof car) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
  const follower = driver(line.ex - line.hx * 17, line.ey - line.hy * 17, Math.atan2(line.hy, line.hx));
  follower.ped.ai!.drive = newDrive(w, follower.car);
  follower.ped.ai!.drive.serviceRoads = [incoming.id, outgoing.id];
  const progress = (v: typeof car) => (v.body.x - node.x) * line.hx + (v.body.y - node.y) * line.hy;
  const scenario = `${model} crossing ${axis} in direction ${dir}`;
  const queue = [{car, ped}, follower];
  for (let i = 0; i < 1500 && progress(follower.car) < 18; i++) {
    w.time += 1/30; w.rebuildHashes();
    for (const actor of queue) cruise(w, actor.car, actor.ped, 1/30);
    for (const actor of queue) {
      stepVehicle(actor.car.body, actor.car.spec, actor.car.ctl, 1/30, w.statics, true);
      assert(!obbVsObb(box(actor.car), box(suv)), `${scenario} clipped the SUV at tick ${i}`);
    }
    assert(!obbVsObb(box(car), box(follower.car)), `${scenario} rear-ended at tick ${i}`);
  }
  for (const actor of queue) {
    const d = actor.ped.ai!.drive!;
    assert(progress(actor.car) >= 18, `${scenario} stalled: ${d.why}, blocker ${d.blocker}, last rejection ${d.lastPass?.reason}`);
  }
}

console.log('Sedan and courier van cleared diagonal SUV on all four approaches');

// Southbound taxi passing an obstruction in the box of a signalized intersection.
{
  const w = new World(1337);
  const node = w.city.nodes.find(n => n.lights && n.segs.length === 4)!;
  const roads = node.segs.map(id => w.city.segs[id]).filter(s => s.axis === 'v');
  const incoming = roads.find(s => s.b === node.id)!;
  const outgoing = roads.find(s => s.a === node.id)!;
  const lane = laneOf(w, incoming, 1, 0);
  const car = spawnVehicle(w, vehicleIndex('taxi'), lane.ex, lane.ey - 6, Math.PI/2);
  const ped = spawnPed(w, pedIndex('civilian'), car.body.x, car.body.y);
  seatPed(w, ped, car, 0);
  const d = ped.ai!.drive = newDrive(w, car);
  d.serviceRoads = [incoming.id, outgoing.id];
  const blocker = spawnVehicle(w, vehicleIndex('suv'), lane.ex, node.y, 0.3);
  const shape = (v: typeof blocker) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
  let maxYaw = 0, usedBend = false;
  for (let i = 0; i < 2100 && car.body.y < node.y + 24; i++) {
    w.time += 1/30; w.rebuildHashes(); cruise(w, car, ped, 1/30);
    usedBend ||= d.pts.some(p => p.crossingPoints !== undefined);
    stepVehicle(car.body, car.spec, car.ctl, 1/30, w.statics, true);
    assert(!obbVsObb(shape(car), shape(blocker)), 'taxi clears the obstructed crosswalk');
    maxYaw = Math.max(maxYaw, Math.acos(Math.sin(car.body.angle)));
  }
  assert(usedBend && maxYaw < Math.PI/3, 'take the clear bend without swinging across the junction');
  assert(car.body.y >= node.y + 24 && Math.abs(car.body.x - lane.ex) < 0.5, 'rejoin southbound lane');
}
// Compare generated physical signs with the approaches the traffic AI obeys.
{
  const scene = new World(1337);
  const signs = new Breakables(scene.city).list.filter(p => STREET_PROPS[p.kind].id === 'stop');
  const counts = new Set<number>();
  let approaches = 0;
  for (const n of scene.city.nodes) {
    // A back alley stops at its dropped curb like any driveway, with no sign up (world/alleys.ts).
    const arms = n.segs.map(id => scene.city.segs[id]).filter(s => hasStopSign(n, s.axis) && !s.alley);
    counts.add(arms.length);
    approaches += arms.length;
    for (const s of arms) {
      const dir = s.b === n.id ? 1 : -1;
      const lane = laneOf(scene, s, dir, 0);
      assert(signs.some(p => p.ox === -lane.hx && p.oy === -lane.hy &&
        Math.abs((p.x-lane.ex)*lane.hx + (p.y-lane.ey)*lane.hy) < 0.1 &&
        Math.abs((p.y-lane.ey)*lane.hx - (p.x-lane.ex)*lane.hy - (s.width/2 + 0.65 - 1.8)) < 0.1));
    }
  }
  assert.equal(signs.length, approaches);
  for (const count of [1,2,3,4]) assert(counts.has(count), 'generated ' + count + ' signed approaches');
  const n = scene.city.nodes.find(n => n.segs.length === 4 && n.stopAxis !== 'all' && n.stopAxis)!;
  const signedRoad = scene.city.segs[n.segs.find(id => hasStopSign(n, scene.city.segs[id].axis))!];
  const lane = laneOf(scene, signedRoad, signedRoad.b === n.id ? 1 : -1, 0);
  const car = spawnVehicle(scene, vehicleIndex('sedan'), lane.ex - 18 * lane.hx, lane.ey - 18 * lane.hy, Math.atan2(lane.hy, lane.hx));
  const npc = spawnPed(scene, pedIndex('civilian'), car.body.x, car.body.y);
  seatPed(scene, npc, car, 0);
  car.body.vx = lane.hx * 8; car.body.vy = lane.hy * 8;
  let dwell = 0, longest = 0, crossed = false;
  for (let i = 0; i < 600 && !crossed; i++) {
    scene.time += 1/30; scene.rebuildHashes(); cruise(scene,car,npc,1/30);
    stepVehicle(car.body,car.spec,car.ctl,1/30,scene.statics,true);
    const ahead = (lane.ex-car.body.x)*lane.hx + (lane.ey-car.body.y)*lane.hy;
    dwell = ahead >= 0 && ahead < car.spec.length/2 + 1.1 && Math.hypot(car.body.vx,car.body.vy) < 0.2 ? dwell + 1/30 : 0;
    longest = Math.max(longest, dwell);
    crossed = ahead < -1;
  }
  assert(crossed && longest >= 0.75, 'full stop at the signed line before proceeding');
  const through = scene.city.segs[n.segs.find(id => !hasStopSign(n, scene.city.segs[id].axis))!];
  const main = laneOf(scene, through, through.b === n.id ? 1 : -1, 0);
  const moving = spawnVehicle(scene, vehicleIndex('sedan'), main.ex - 14*main.hx, main.ey - 14*main.hy, Math.atan2(main.hy,main.hx));
  moving.body.vx = 10*main.hx; moving.body.vy = 10*main.hy;
  Object.assign(car.body, {x:lane.ex-2*lane.hx, y:lane.ey-2*lane.hy, vx:0, vy:0});
  scene.rebuildHashes();
  assert(!mayEnter(scene,car,n,signedRoad.axis,null), 'signed side yields to approaching through traffic');
}

// A close stationary pair must coordinate even though there is no closing speed.
for (const blockedRear of [false, true]) {
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = seg.y0;
  const east = driver(x-2.6,y,0), west = driver(x+2.6,y,Math.PI);
  const rear = blockedRear ? spawnVehicle(w,vehicleIndex('sedan'), x-8,y,0) : undefined;
  const box = (v: typeof car) => ({...v.body,hl:v.spec.length/2,hw:v.spec.width/2});
  // Charge 0.01 ms per collision probe to exercise the planning deadline on any host.
  let probes = 0, peak = 0;
  const resolve = w.statics.resolveObb.bind(w.statics);
  const collisions = mock.method(w.statics, 'resolveObb', (...args: Parameters<typeof resolve>) => {
    probes++;
    return resolve(...args);
  });
  const clock = mock.method(performance, 'now', () => probes / 100);
  let reversed = false, passed = false;
  for (let i = 0; i < 1800 && !passed; i++) {
    w.time += 1/30; w.rebuildHashes();
    for (const {car,ped} of [east,west]) {
      const before = probes;
      cruise(w,car,ped,1/30);
      peak = Math.max(peak, probes-before);
    }
    if (i < 89) assert(east.car.ctl.handbrake && west.car.ctl.handbrake);
    for (const {car} of [east,west]) stepVehicle(car.body,car.spec,car.ctl,1/30,w.statics,true);
    reversed ||= forwardSpeed((blockedRear ? west : east).car.body) < -0.5;
    assert(!obbVsObb(box(east.car),box(west.car)), 'no bumper contact during recovery');
    if (rear) assert(!obbVsObb(box(east.car),box(rear)), 'yielding driver clears the car behind');
    passed = east.car.body.x > x+8 && west.car.body.x < x-8;
  }
  clock.mock.restore();
  collisions.mock.restore();
  assert(peak > 0 && peak <= 224, 'bound each decision while both drivers recover');
  assert(reversed && passed, 'reverse, pass and resume both routes');
}

// The higher-id driver has room to swing around an angled, occupied car.
{
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = lane.sy;
  const peer = driver(x + 4.3, y + 0.5, -0.42);
  const mover = driver(x - 2, y, 0);
  const follower = driver(x - 15, y, 0);
  const drive = mover.ped.ai!.drive = newDrive(w, mover.car);
  peer.ped.ai!.drive = newDrive(w, peer.car);
  w.rebuildHashes();
  drive.blockT = 5;
  peer.ped.ai!.drive.why = 'car';
  let probes = 0, peak = 0, ready = false;
  const resolve = w.statics.resolveObb.bind(w.statics);
  const collisions = mock.method(w.statics, 'resolveObb', (...args: Parameters<typeof resolve>) => {
    probes++;
    return resolve(...args);
  });
  const clock = mock.method(performance, 'now', () => probes / 100);
  try {
    for (let i = 0; i < 120 && !ready; i++) {
      w.time += 1/30;
      const before = probes;
      ready = startDetour(w, mover.car, drive, peer.car, true);
      peak = Math.max(peak, probes-before);
    }
    assert(ready && peak <= 224, 'resume a coordinated detour within the collision-probe budget');
  } finally { clock.mock.restore(); collisions.mock.restore(); }
  let held = false, cleared = false;
  for (let tick = 0; tick < 900; tick++) {
    w.time += 1/30; w.rebuildHashes();
    for (const a of [mover, peer, follower]) cruise(w, a.car, a.ped, 1/30);
    if (peer.ped.ai!.drive?.why === 'yielding to detour') {
      held = true;
      assert(peer.car.ctl.handbrake);
    }
    for (const a of [mover, peer, follower]) stepVehicle(a.car.body,a.car.spec,a.car.ctl,1/30,w.statics,true);
    const box = (v: typeof car) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
    assert(!obbVsObb(box(mover.car),box(peer.car)) && !obbVsObb(box(mover.car),box(follower.car)));
    if (mover.car.body.x > x+10 && peer.ped.ai!.drive?.why !== 'yielding to detour') { cleared = true; break; }
  }
  assert(held && cleared, 'one driver yields until the detour clears');
}

// Both reverse corridors are initially occupied. Moving the pedestrian
// opens only the westbound driver's retreat.
{
  w.vehicles.clear(); w.peds.clear();
  const x = (seg.x0 + seg.x1) / 2, y = seg.y0;
  const east = driver(x - 2.6, y, 0), west = driver(x + 2.6, y, Math.PI);
  spawnVehicle(w, vehicleIndex('sedan'), x - 8, y, 0);
  const pedestrian = spawnPed(w, pedIndex('civilian'), x + 6.4, y);
  let reversed = false;
  for (let i = 0; i < 300; i++) {
    if (i === 180) pedestrian.body.y += 8;
    w.time += 1/30; w.rebuildHashes();
    for (const {car, ped} of [east, west]) {
      cruise(w, car, ped, 1/30);
      stepVehicle(car.body, car.spec, car.ctl, 1/30, w.statics, true);
    }
    if (i < 180) assert(east.car.ctl.handbrake && west.car.ctl.handbrake, 'both wait for safe backing space');
    else reversed ||= forwardSpeed(west.car.body) < -0.5;
  }
  assert(reversed, 'retry when pedestrian clears the reverse path');
}

// Exercise normal arrivals and an already opposed pair at the driveway.
for (const scenario of ['street', 'nose-to-nose', 'blocked rear']) {
  const jam = scenario !== 'street';
  const scene = new World(1337);
  const gateEntry = [...driveways(scene.map)].find(([i, a]) => a.fy === 1 && lotLayout(scene.city.lots[i])!.rows === 2 && lotLayout(scene.city.lots[i])!.count >= 5 && Math.abs(scene.map.nearestNode(a.x, a.y).x - a.x) > 25)!;
  const [id, gate] = gateEntry;
  const layout = lotLayout(scene.city.lots[id])!;
  const street = scene.map.nearestSegment(gate.x, gate.y).seg;
  const bays = scene.city.parking.map((spot, index) => ({ spot, index })).filter(b => b.spot.lot === id);
  const lot = { ...layout, street, bays };
  const goal = { lot: id, publicLot: lot, street, curb: gate, entrance: gate, pullOver: gate, indoors: false };
  const lane = laneOf(scene, street, -1, street.lanes - 1);
  function actor(x: number, y: number, angle: number, model: string) {
    const car = spawnVehicle(scene, vehicleIndex(model), x, y, angle), ped = spawnPed(scene, pedIndex('civilian'), x, y);
    seatPed(scene, ped, car, 0); return { car, ped };
  }
  const bay = bays[0];
  const van = actor(jam ? gate.x : bay.spot.x, jam ? gate.y - 2 : bay.spot.y, jam ? Math.PI / 2 : bay.spot.angle, 'van');
  van.car.departureBay = bay.index;
  const cab = actor(gate.x + (jam ? 0 : 10), jam ? gate.y + 4 : lane.sy, jam ? -Math.PI / 2 : Math.PI, 'taxi');
  const parked = bays.slice(-2).map(({ spot }) => spawnVehicle(scene, vehicleIndex('sedan'), spot.x, spot.y, spot.angle));
  if (scenario === 'blocked rear') parked.push(spawnVehicle(scene, vehicleIndex('sedan'), gate.x, gate.y + 8.5, Math.PI));
  let reversed = false, departed = false, parkedCab = false;
  for (let tick = 0; tick < 30 * 100; tick++) {
    scene.time += 1 / 30; scene.rebuildHashes();
    cruise(scene, cab.car, cab.ped, 1 / 30, false, goal);
    cruise(scene, van.car, van.ped, 1 / 30);
    for (const a of [cab, van]) stepVehicle(a.car.body, a.car.spec, a.car.ctl, 1 / 30, scene.statics, true);
    reversed ||= forwardSpeed(cab.car.body) < -0.5;
    if (!departed && !jam) assert(scene.map.onRoad(cab.car.body.x, cab.car.body.y), 'incoming car waits on the street');
    departed ||= van.car.departureBay === undefined;
    const b = cab.car.parkingTarget;
    parkedCab = !!b && Math.hypot(b.x - cab.car.body.x, b.y - cab.car.body.y) < 1;
    const box = (v: typeof van.car) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
    for (const other of [van.car, ...parked]) assert(!obbVsObb(box(cab.car), box(other)), 'arrival keeps clear');
    for (const other of parked) assert(!obbVsObb(box(van.car), box(other)), 'departure clears parked cars');
    if (departed && parkedCab) break;
  }
  assert(departed && parkedCab, scenario + ' clears the driveway and reaches the stall');
  if (scenario === 'nose-to-nose') assert(reversed, 'inbound taxi backs out for the van');
}
console.log('Driveway priority, opposed drivers and blocked-rear recovery passed.');

// A long lead car has an open travel lane alongside a diagonal driveway pickup.
{
  const scene = new World(1337);
  const [gate, road] = [...driveways(scene.map).values()].map(g => [g, scene.map.nearestSegment(g.x,g.y).seg] as const)
    .find(([g, s]) => s.axis === 'h' && s.lanes === 1 && g.x > s.x0+32 && g.x < s.x1-32)!;
  const dir = gate.fy > 0 ? -1 : 1;
  const lane = laneOf(scene, road, dir, 0);
  const x = gate.x-dir*14, y = lane.sy;
  const lead = spawnVehicle(scene,vehicleIndex('limo'),x,y,Math.atan2(lane.hy,lane.hx));
  const driver = spawnPed(scene,pedIndex('civilian'),x,y);
  seatPed(scene,driver,lead,0);
  const target = spawnVehicle(scene,vehicleIndex('suv'),gate.x,gate.y+gate.fy*gate.span/2,0.7);
  for (let tick=0; tick<30*10 && (lead.body.x-gate.x)*dir < 5; tick++) {
    scene.time += 1/30; scene.rebuildHashes();
    cruise(scene,lead,driver,1/30);
    stepVehicle(lead.body,lead.spec,lead.ctl,1/30,scene.statics,true);
    assert(Math.abs(lead.body.y-y)<0.6, 'lead car stays in its clear travel lane');
    assert(Math.hypot(target.body.x-lead.body.x,target.body.y-lead.body.y)>lead.spec.width, 'driveway vehicle remains clear');
  }
  assert((lead.body.x-gate.x)*dir >= 5, 'long vehicle drives past the driveway');
}

// An abandoned car across the entrance used to keep the first commuter
// (and every through driver behind them) waiting indefinitely.
{
  const scene = new World(1337);
  const [id, gate] = [...driveways(scene.map)].find(([, g]) => {
    const road = scene.map.nearestSegment(g.x, g.y).seg;
    return g.fy === 1 && g.x > road.x0 + 35 && g.x < road.x1 - 35;
  })!;
  const street = scene.map.nearestSegment(gate.x, gate.y).seg;
  const lane = laneOf(scene, street, -1, street.lanes - 1);
  const bays = scene.city.parking.map((spot, index) => ({ spot, index })).filter(b => b.spot.lot === id);
  const lot = { ...lotLayout(scene.city.lots[id])!, street, bays };
  const goal = { lot: id, street, publicLot: lot, curb: gate, entrance: gate, pullOver: gate,
    fallback: { pullOver: {x: gate.x - 60, y: lane.sy}, parkingStreet: street }, indoors: false };
  const obstruction = spawnVehicle(scene, vehicleIndex('suv'), gate.x + DRIVE_WIDTH / 4, gate.y + gate.span / 2, 1.2);
  const cars = [10, 18].map(dx => {
    const car = spawnVehicle(scene, vehicleIndex('sedan'), gate.x + dx, lane.sy, Math.PI);
    const ped = spawnPed(scene, pedIndex('civilian'), car.body.x, car.body.y);
    seatPed(scene, ped, car, 0);
    return { car, ped };
  });
  const box = (v: typeof obstruction) => ({...v.body, hl: v.spec.length/2, hw: v.spec.width/2});
  for (let tick = 0; tick < 30 * 30 && cars[1].car.body.x > gate.x - 3; tick++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    for (const [i, { car, ped }] of cars.entries()) {
      cruise(scene, car, ped, 1/30, false, i === 0 ? goal : undefined);
      if (tick === 0 && i === 0) assert(!parkingGoal(scene, car, goal)?.publicLot,
        'choose alternate parking before turning toward a diagonal obstruction in the inbound half');
      stepVehicle(car.body, car.spec, car.ctl, 1/30, scene.statics, true);
      assert(!obbVsObb(box(car), box(obstruction)), 'pass the blocked mouth without contact');
    }
    assert(!obbVsObb(box(cars[0].car), box(cars[1].car)), 'follower keeps its distance');
  }
  assert(cars.every(({car}) => car.body.x < gate.x - 3), 'commuter and through traffic clear the obstructed entrance');
}

// Two consecutive arrivals use adjacent stalls beside a parked car.
{
  const scene = new World(1337);
  const [id, gate] = [...driveways(scene.map)].find(([id, g]) =>
    g.fy === 1 && !scene.map.nearestSegment(g.x, g.y).seg.alley && lotLayout(scene.city.lots[id])!.rows === 1 &&
    lotLayout(scene.city.lots[id])!.count >= 3 && Math.abs(scene.map.nearestNode(g.x,g.y).x-g.x) > 25)!;
  const layout = lotLayout(scene.city.lots[id])!;
  const street = scene.map.nearestSegment(gate.x, gate.y).seg;
  const bays = scene.city.parking.map((spot, index) => ({spot, index})).filter(b => b.spot.lot === id);
  const parked = bays.slice(0, 1).map(({spot}) => spawnVehicle(scene, vehicleIndex('sedan'), spot.x, spot.y, spot.angle));
  const goal = {lot: id, street, curb: gate, entrance: gate, pullOver: gate, indoors: false,
    publicLot: {...layout, street, bays}};
  const lane = laneOf(scene, street, -1, street.lanes - 1);
  for (const bayIndex of [1, 2]) {
    const taxi = spawnVehicle(scene, vehicleIndex('taxi'), gate.x + 15, lane.sy, Math.PI, -1, {owner: 'house:test'});
    const ped = spawnPed(scene, pedIndex('civilian'), taxi.body.x, taxi.body.y);
    seatPed(scene, ped, taxi, 0);
    ped.commute = goal;
    const target = bays[bayIndex].spot;
    let reversals = 0, steerChanges = 0, gear = 1, lock = 0;
    for (let i = 0; i < 30 * 30 && ped.vehicle; i++) {
      scene.time += 1/30;
      scene.rebuildHashes();
      updateAi(scene, 1/30);
      updateVehicles(scene, 1/30);
      const speed = forwardSpeed(taxi.body);
      if (Math.abs(speed) > 0.3 && Math.sign(speed) !== gear) {
        gear = Math.sign(speed);
        if (gear < 0) reversals++;
      }
      if (Math.abs(taxi.ctl.steer) > 0.16 && Math.abs(speed) > 0.3) {
        const sign = Math.sign(taxi.ctl.steer);
        if (lock && lock !== sign) steerChanges++;
        lock = sign;
      }
      const box = (v: typeof taxi) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
      for (const other of parked) assert(!obbVsObb(box(taxi),box(other)), 'taxi clears neighboring stalls');
    }
    assert.equal(reversals, 0, 'clear stall can be entered in forward gear');
    assert(steerChanges <= 1, 'no repeated countersteering while parking');
    const dx = taxi.body.x-target.x, dy = taxi.body.y-target.y;
    const c = Math.cos(target.angle), s = Math.sin(target.angle);
    const angle = taxi.body.angle-target.angle;
    const length = taxi.spec.length*Math.abs(Math.cos(angle)) + taxi.spec.width*Math.abs(Math.sin(angle));
    const width = taxi.spec.width*Math.abs(Math.cos(angle)) + taxi.spec.length*Math.abs(Math.sin(angle));
    assert(2*Math.abs(dx*c + dy*s) + length <= BAY_DEPTH && 2*Math.abs(dy*c - dx*s) + width <= BAY_WIDTH,
      'entire vehicle stops between the stripes');
    assert(!ped.vehicle && taxi.spot === bays[bayIndex].index, 'taxi settles in assigned stall');
    parked.push(taxi);
  }
}

// A clear curb departure is a forward merge, with the car straight in the
// receiving lane before cruise takes over.
for (const throughTraffic of [false, true]) {
  const scene = new World(1337);
  const index = scene.city.parking.findIndex(spot => {
    if (spot.lot !== undefined || spot.angle !== 0) return false;
    const {seg, t} = scene.map.nearestSegment(spot.x, spot.y);
    return t > 30 && seg.x1 - spot.x > 30;
  });
  const spot = scene.city.parking[index];
  const car = spawnVehicle(scene, vehicleIndex('sedan'), spot.x, spot.y, spot.angle);
  const driver = spawnPed(scene, pedIndex('civilian'), spot.x, spot.y);
  car.spot = index;
  seatPed(scene, driver, car, 0);
  const street = scene.map.nearestSegment(spot.x, spot.y).seg;
  const lane = laneOf(scene, street, 1, street.lanes - 1);
  const passing = throughTraffic ? spawnVehicle(scene, vehicleIndex('van'), spot.x-10, lane.sy, 0) : undefined;
  if (passing) passing.body.vx = 7;
  for (let i = 0; i < 30*15 && car.departureBay !== undefined; i++) {
    if (passing) passing.body.x += passing.body.vx/30;
    scene.time += 1/30; scene.rebuildHashes();
    cruise(scene, car, driver, 1/30);
    stepVehicle(car.body, car.spec, car.ctl, 1/30, scene.statics, true);
    if (passing && passing.body.x < spot.x)
      assert(Math.abs(car.body.x-spot.x) < 0.1, 'yield at the curb until the approaching van passes');
    assert(forwardSpeed(car.body) >= -0.1, 'no reverse correction when the curb ahead is free');
  }
  assert(car.departureBay === undefined && car.body.x > spot.x + 5 && Math.cos(car.body.angle) > 0.98,
    'finish the forward curb merge aligned with traffic');
}

// Measure turns with a clear exit, including junctions with a vehicle in the opposing lane.
for (const layout of ['clear', 'signal', 'T']) for (const model of ['sedan', 'van', 'towtruck']) for (const dir of [1, -1] as const) {
  const scene = new World(1337);
  const node = scene.city.nodes.find(n => Boolean(n.lights) === (layout === 'signal') &&
    n.segs.length === (layout === 'T' ? 3 : 4) && !n.segs.some(id => scene.city.segs[id].alley) &&
    n.segs.some(id => scene.city.segs[id].axis === 'v' && scene.city.segs[id].a === n.id) &&
    n.segs.filter(id => scene.city.segs[id].axis === 'h').length === 2)!;
  // A light's phase follows its node id (traffic.ts), so start the clock where the cross street has
  // just gone green: the turn is measured pulling away from the stop line, whatever the node is
  // numbered (a city that gains alleys renumbers its junctions).
  if (layout === 'signal') while (!(lightState(node, 'h', scene.time) === 2 && lightState(node, 'h', scene.time - 0.1) === 0)) scene.time += 0.1;
  const south = scene.city.segs[node.segs.find(id => scene.city.segs[id].axis === 'v' && scene.city.segs[id].a === node.id)!];
  const outgoing = scene.city.segs[node.segs.find(id => scene.city.segs[id].axis === 'h' && (dir === 1 ? scene.city.segs[id].a : scene.city.segs[id].b) === node.id)!];
  const entry = laneOf(scene, south, -1, model !== 'towtruck' && dir === 1 ? south.lanes - 1 : 0);
  const exit = laneOf(scene, outgoing, dir, model !== 'towtruck' && dir === 1 ? outgoing.lanes - 1 : 0);
  if (layout !== 'clear') {
    const opposite = laneOf(scene, outgoing, dir === 1 ? -1 : 1, 0);
    spawnVehicle(scene, vehicleIndex('sedan'), exit.sx + dir*6, opposite.ey, dir === 1 ? Math.PI : 0);
  }
  const car = spawnVehicle(scene, vehicleIndex(model), entry.ex, entry.ey + 20, -Math.PI/2);
  const ped = spawnPed(scene, pedIndex('civilian'), car.body.x, car.body.y);
  seatPed(scene, ped, car, 0);
  const drive = ped.ai!.drive = newDrive(scene, car);
  drive.serviceRoads = [south.id, outgoing.id];
  const towing = model === 'towtruck';
  const load = towing ? spawnVehicle(scene, vehicleIndex('sedan'), car.body.x, car.body.y, car.body.angle) : undefined;
  if (load) {
    load.towedBy = car.id;
    load.body.alt = 1;
    car.recoveryDriver = ped.id;
    drive.route = [node.id, exit.to.id];
    drive.routeT = 10;
  }
  const north = layout === 'clear' && towing && dir === 1
    ? node.segs.map(id => scene.city.segs[id]).find(s => s.axis === 'v' && s.b === node.id) : undefined;
  const taxiLane = north && laneOf(scene, north, 1, 0);
  let taxi: ReturnType<typeof spawnVehicle> | undefined;
  let cabbie: ReturnType<typeof spawnPed> | undefined;
  let waited = false, protectedTurn = false;
  let drift = 0, counterYaw = 0;
  for (let i = 0; i < 900 && dir*(car.body.x-exit.sx) < 15; i++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    if (load) {
      load.body.x = car.body.x - 1.5*Math.cos(car.body.angle);
      load.body.y = car.body.y - 1.5*Math.sin(car.body.angle);
      routeTo(scene, car, drive, exit.ex, exit.ey, 1/30, {stopAt: 2, ram: false, speed: 12, load});
    } else cruise(scene, car, ped, 1/30);
    if (north && taxiLane && !taxi && car.body.y < entry.ey && car.body.y > node.y) {
      taxi = spawnVehicle(scene, vehicleIndex('taxi'), taxiLane.ex, taxiLane.ey-3.5, Math.PI/2);
      cabbie = spawnPed(scene, pedIndex('civilian'), taxi.body.x, taxi.body.y);
      seatPed(scene,cabbie,taxi,0);
      const state = cabbie.ai!.drive = newDrive(scene,taxi);
      state.serviceRoads = [north.id,outgoing.id];
    }
    if (taxi && cabbie && taxiLane) {
      cruise(scene,taxi,cabbie,1/30);
      protectedTurn ||= Number.isFinite(yieldToFlatbed(scene,taxi,cabbie.ai!.drive!.pts));
      stepVehicle(taxi.body,taxi.spec,taxi.ctl,1/30,scene.statics,true);
      if (car.body.x < exit.sx) {
        assert(taxi.body.y + taxi.spec.length/2 <= taxiLane.ey+0.2, 'taxi waits behind the line during the flatbed turn');
        waited = true;
      }
      assert(!obbVsObb({...taxi.body,hl:taxi.spec.length/2,hw:taxi.spec.width/2},
        {...car.body,hl:car.spec.length/2,hw:car.spec.width/2}), 'cab and flatbed keep clearance');
    }
    stepVehicle(car.body, car.spec, car.ctl, 1/30, scene.statics, true);
    if (dir*(car.body.x-exit.sx) >= 0) {
      drift = Math.max(drift, Math.abs(car.body.y - exit.sy));
      counterYaw += Math.max(0, -dir*car.body.av)/30;
    }
  }
  assert(dir*(car.body.x-exit.sx) >= 15, model + ' completes junction turn');
  const maxDrift = towing ? 0.85 : layout === 'signal' ? 0.65 : 0.5;  assert(drift < maxDrift, model + ' exits on its lane center at ' + layout);
  assert(counterYaw < 0.02, model + ' unwinds steering without a second sharp correction');
  if (north) {
    assert(taxi && cabbie && waited);
    assert(protectedTurn, "turning traffic can see the flatbed’s remaining swing");
    for (let tick=0; tick<900 && taxi.body.x < exit.sx+5; tick++) {
      scene.time += 1/30;
      scene.rebuildHashes();
      cruise(scene,taxi,cabbie,1/30);
      stepVehicle(taxi.body,taxi.spec,taxi.ctl,1/30,scene.statics,true);
    }
    assert(taxi.body.x >= exit.sx+5, 'taxi clears the turn after the flatbed leaves');
  }
}

// One physical vehicle owns both halves even while streamed out. An arriving
// car also claims the pair before handing it over to its parked registration.
{
  const scene = new World(1337);
  for (const model of ['limo','boxtruck','bus','semi']) {
    const type = vehicleIndex(model);
    const first = scene.city.parking.findIndex((p,i) => p.lot === undefined &&
      (scene.registry.availableParking(VEHICLES[type],i)?.spaces.length ?? 0) > 1);
    assert(first >= 0);
    const pose = scene.registry.availableParking(VEHICLES[type],first)!;
    const car = spawnVehicle(scene,type,pose.x,pose.y,pose.angle,0,{owner:'test:pair'});
    car.parkingTarget = {...pose,lot:0};
    const sedan = VEHICLES[vehicleIndex('sedan')];
    assert.equal(pose.spaces.length, model === 'semi' ? 3 : 2);
    for (const i of pose.spaces) assert(!scene.registry.availableParking(sedan,i));
    assert(scene.registry.parkHousehold(scene.registry.get(car)!,first));
    delete car.parkingTarget;
    assert(legallyParked(scene,car));
    const saved = new World(1337);
    saved.registry.load(structuredClone(scene.registry.save()));
    assert.equal(saved.registry.atSlot('parking:'+first)?.vin,car.vin);
    for (const i of pose.spaces) assert.equal(saved.registry.atSlot('parking:'+i)?.vin,car.vin);
    scene.registry.leaveSlot(car);
    for (const i of pose.spaces) assert(scene.registry.availableParking(sedan,i));
    removeVehicle(scene,car);
  }
}
// A limo bound for a lot parks at the curb instead (long vehicles never turn across a lot's stalls:
// vehicleRegistry.ts availableParking), on a pair of curb spaces, and releases both pulling out.
{
  const scene = new World(1337);
  // (On a street with curb parking to fall back on.)
  const [id, gate] = [...driveways(scene.map)].find(([id, g]) =>
    g.fy === 1 && !scene.map.nearestSegment(g.x, g.y).seg.alley && scene.map.nearestSegment(g.x, g.y).seg.parking &&
    lotLayout(scene.city.lots[id])!.rows === 1 &&
    lotLayout(scene.city.lots[id])!.count >= 3 && Math.abs(scene.map.nearestNode(g.x,g.y).x-g.x) > 25)!;
  const layout = lotLayout(scene.city.lots[id])!;
  const street = scene.map.nearestSegment(gate.x, gate.y).seg;
  const bays = scene.city.parking.map((spot, index) => ({spot, index})).filter(b => b.spot.lot === id);
  const goal = {lot: id, street, curb: gate, entrance: gate, pullOver: gate, indoors: false,
    publicLot: {...layout, street, bays}};
  const lane = laneOf(scene, street, -1, street.lanes - 1);

  const car = spawnVehicle(scene,vehicleIndex('limo'),gate.x+15,lane.sy,Math.PI,0,{owner:'test:limo'});
  const driver = spawnPed(scene,pedIndex('civilian'),car.body.x,car.body.y);
  seatPed(scene,driver,car,0);
  driver.commute = goal;
  for (let i=0; i<30*90 && driver.vehicle; i++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    updateAi(scene,1/30);
    updateVehicles(scene,1/30);
  }
  assert(!driver.vehicle && legallyParked(scene,car), 'limo finishes inside its two curb spaces');
  const record = scene.registry.get(car)!;
  assert(record.slot && record.parkingSpaces?.length === 2);
  assert(record.parkingSpaces.every(i => scene.city.parking[i].lot === undefined), 'a limo never parks across a lot\'s stalls');
  const primary = record.slot, secondary = 'parking:'+record.parkingSpaces[1];
  assert.equal(scene.registry.atSlot(primary),record);
  assert.equal(scene.registry.atSlot(secondary),record);
  seatPed(scene,driver,car,0);
  assert(!scene.registry.atSlot(primary) && !scene.registry.atSlot(secondary));
  driver.commute = undefined;
  for (let i=0; i<30*90 && car.departureBay !== undefined; i++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    cruise(scene,car,driver,1/30);
    updateVehicles(scene,1/30);  }
  assert(car.departureBay === undefined && scene.map.onRoad(car.body.x,car.body.y),
    'limo leaves its paired curb spaces and rejoins traffic');
}

// A straight tractor and trailer spans three curb spaces in a row (rigs never turn across a lot's
// stalls: vehicleRegistry.ts availableParking). Occupying even the middle space breaks the run.
{
  const scene = new World(1337);
  const rig = VEHICLES[vehicleIndex('semi')], sedan = VEHICLES[vehicleIndex('sedan')];
  assert(!scene.city.parking.some((p,i) => p.lot !== undefined && !impoundAt(scene.city,p.lot) && scene.registry.availableParking(rig,i)), 'no rig across lot stalls');
  const anchor = scene.city.parking.findIndex((p,i) => p.lot === undefined &&
    scene.registry.availableParking(rig,i)?.spaces.length === 3);
  assert(anchor >= 0);
  const pose = scene.registry.availableParking(rig,anchor)!;
  const truck = spawnVehicle(scene,vehicleIndex('semi'),pose.x,pose.y,pose.angle,0,{owner:'test:rig'});
  assert(legallyParked(scene,truck));
  truck.trailer += Math.PI/2;
  assert(!legallyParked(scene,truck),'an articulated trailer must also stay between the stripes');
  removeVehicle(scene,truck);
  const middle = pose.spaces[1], spot = scene.city.parking[middle];
  spawnVehicle(scene,vehicleIndex('sedan'),spot.x,spot.y,spot.angle,0,{owner:'test:neighbour',slot:'parking:'+middle});
  assert(!scene.registry.availableParking(rig,anchor));
  assert(scene.registry.availableParking(sedan,anchor));
}


// The cab can clear a travel lane while its attached trailer still blocks it.
{
  const scene = new World(1337);
  const road = scene.city.segs.find(r => r.axis === 'h' && r.x1-r.x0 > 80 && !r.bridge && !r.trail)!;
  const rig = spawnVehicle(scene,vehicleIndex('semi'),(road.x0+road.x1)/2,road.y0+road.width/2+4,
    Math.PI/2,0,{owner:'house:1'});
  rig.trailer = 1.15;
  const reg = scene.registry.get(rig)!;
  reg.lastDriver = reg.owner;
  const [cab, trailer] = vehicleBoxes(rig.spec,rig.body,rig.trailer);
  assert(!obstructsRoad(scene,cab.x,cab.y,cab.angle,rig.spec));
  assert(obstructsRoad(scene,trailer.x,trailer.y,trailer.angle,rig.spec.trailer!));
  removeVehicle(scene,rig,true);
  const parked = scene.registry.show(reg);
  assert(reg.slot && legallyParked(scene,parked),'offscreen traffic parks the entire rig clear of the road');
  assert.equal(parked.trailer,parked.body.angle);
}

// Exhaust the AI allowance before any drivers run. Moving traffic keeps its
// controller and stopped civilians take turns even on consecutive late ticks.
{
  const scene = new World(1337);
  const seg = scene.city.segs.find(s => s.axis === 'h' && s.x1-s.x0 > 100)!;
  const lane = laneOf(scene,seg,1,0);
  const drivers = Array.from({length: 5}, (_, i) => {
    const car = spawnVehicle(scene,vehicleIndex('sedan'),lane.sx + 10 + 12*i,lane.sy,0);
    const ped = spawnPed(scene,pedIndex('civilian'),car.body.x,car.body.y);
    seatPed(scene,ped,car,0);
    ped.ai!.task = 'drive';
    ped.ai!.think = 20;
    car.parkingTarget = {x: car.body.x + 12, y: car.body.y, angle: 0, lot: 0};
    return {car, ped};
  });
  drivers[4].car.body.vx = 3;
  let elapsed = 0;
  const order: number[] = [];
  const clock = mock.method(performance,'now',() => elapsed);
  scene.traceStep = (id, name) => {
    if (name === 'Pending walking routes') elapsed += 10;
    if (name === 'Resume stopped driver') order.push(Number(id));
  };
  try {
    const tick = () => { scene.time += 1/30; scene.rebuildHashes(); updateAi(scene,1/30); };
    tick();
    assert(drivers[4].ped.ai!.drive, 'the moving driver updates in the original tick');
    assert(drivers.slice(0,4).every(({car,ped}) => car.ctl.handbrake && !ped.ai!.drive));
    removeVehicle(scene,drivers[1].car);
    for (let i=0; i<3; i++) tick();
    assert.deepEqual(order, [drivers[0],drivers[2],drivers[3]].map(({ped}) => ped.id));
  } finally { clock.mock.restore(); }
}


// A query spanning strip boundaries keeps row, column and insertion order.
{
  const grid = new SpatialHash<{ id: number }>();
  const collect = () => {
    const ids: number[] = [];
    grid.query(0,0,256, v => ids.push(v.id));
    return ids;
  };
  for (const [id,x,y] of [[1,256,0],[2,-256,0],[3,0,-16],[4,0,0],[5,0,0],[6,-257,0]]) {
    grid.insert({id},x,y);
  }
  assert.deepEqual(collect(),[3,2,4,5,1]);
  grid.clear();
  grid.insert({id:7},-1,0);
  assert.deepEqual(collect(),[7]);
}


// A van has to borrow a lane to get around a bus. Charge for each pavement
// probe so that the turn spans several decisions on any test machine.
{
  const scene = new World(1337);
  const junction = scene.city.nodes.find(n => !n.lights && n.segs.length === 4 && !n.segs.some(id => scene.city.segs[id].alley) && n.segs.some(id => {
    const s = scene.city.segs[id];
    return s.a === n.id && s.axis === 'h' && s.lanes === 1 && s.x1-s.x0 > 90;
  }))!;
  const outgoing = scene.city.segs[junction.segs.find(id => scene.city.segs[id].a === junction.id && scene.city.segs[id].axis === 'h')!];
  const incoming = scene.city.segs[junction.segs.find(id => scene.city.segs[id].a === junction.id && scene.city.segs[id].axis === 'v')!];
  const entry = laneOf(scene,incoming,-1,incoming.lanes-1), exit = laneOf(scene,outgoing,1,0);
  const van = spawnVehicle(scene,vehicleIndex('van'),entry.ex,entry.ey+3,-Math.PI/2);
  const driver = spawnPed(scene,pedIndex('civilian'),van.body.x,van.body.y);
  seatPed(scene,driver,van,0);
  const route = driver.ai!.drive = newDrive(scene,van);
  route.serviceRoads = [incoming.id,outgoing.id];
  scene.rebuildHashes(); cruise(scene,van,driver,1/30);
  spawnVehicle(scene,vehicleIndex('bus'),exit.sx+6,exit.sy,0);
  scene.rebuildHashes();
  let elapsed = 0, checks = 0, peak = 0, approvals = 0;
  const onRoad = scene.map.onRoad.bind(scene.map);
  const clock = mock.method(performance,'now',() => elapsed);
  const pavement = mock.method(scene.map,'onRoad',(x: number,y: number) => {
    checks++; elapsed += 0.03;
    return onRoad(x,y);
  });
  try {
    for (let i=0; i<180 && approvals<2; i++) {
      scene.time += 1/30;
      checks = 0;
      if (planJunctionPass(scene,van,route,false)) approvals++;
      peak = Math.max(peak,checks);
    }
    assert.equal(approvals,2,'finish the bend and revalidate it at the line');
    assert(peak > 0 && peak <= 48,'bound the pavement work of each decision');
    const car = spawnVehicle(scene,vehicleIndex('sedan'),exit.sx+20,2*junction.y-exit.sy,Math.PI);
    car.body.vx = -8;
    scene.time += 1/30; scene.rebuildHashes();
    assert.equal(planJunctionPass(scene,van,route,false),false,'check new oncoming traffic before committing');
  } finally { pavement.mock.restore(); clock.mock.restore(); }
}
