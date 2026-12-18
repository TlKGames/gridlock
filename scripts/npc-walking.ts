import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { obbVsCircle } from '../src/shared/world/shapes';
import { pedIndex, RULES, vehicleIndex } from '../src/shared/packs';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { World } from '../src/server/game/world';
import { spawnPed, spawnVehicle } from '../src/server/game/factory';
import { advanceFootRoutes } from '../src/server/game/ai/footNavigation';
import { doorOf } from '../src/server/game/ai/doors';
import { moveToward, setTask } from '../src/server/game/ai/tasks';
import { stepPedBody } from '../src/server/game/systems/movement';
import { resolveContacts } from '../src/server/game/systems/contacts';

const w = new World(RULES.citySeed);
const dt = 1 / 30;
// Plain buildings now have interiors too. Select by the actual obstacle and
// the two clear endpoints, regardless of whether there's a door on another wall.
const fixture = w.city.buildings.find(({rect: r}) => {
  if (r.x1 - r.x0 <= 8 || r.x1 - r.x0 >= 14 || r.y1 - r.y0 >= 16) return false;
  const y = (r.y0 + r.y1) / 2;
  return [r.x0 - 1, r.x1 + 1].every(x => !w.map.isWater(x, y) &&
    !w.statics.resolveCircle({x, y}, PED_RADIUS)) && w.statics.raycast(r.x0 - 1, y, r.x1 + 1, y);
});
assert(fixture, 'No small building with a blocked path between clear endpoints');
const block = fixture.rect;
const y = (block.y0 + block.y1) / 2;
const ped = spawnPed(w, pedIndex('tourist'), block.x0 - 1, y);
setTask(ped, 'stand');
const dest = { x: block.x1 + 1, y };
assert(w.statics.raycast(ped.body.x, y, dest.x, y), 'building blocks the direct path');
for (let i = 0; i < 600 && Math.hypot(ped.body.x - dest.x, ped.body.y - y) > 0.3; i++) {
  w.time += dt;
  w.rebuildHashes();
  moveToward(w, ped, dest.x, y, ped.spec.runSpeed, dt);
  stepPedBody(w, ped, dt, ped.spec.runSpeed);
}
assert(Math.hypot(ped.body.x - dest.x, ped.body.y - y) < 0.3, 'runner rounds the building and reaches the far side');

// Concurrent requests share one tick budget. A changed destination cancels a
// pending route, and the other walker can resume and finish the original trip.
w.peds.clear();
const first = spawnPed(w, pedIndex('tourist'), block.x0 - 1, y);
const second = spawnPed(w, pedIndex('tourist'), block.x0 - 1, y + 1.5);
for (const walker of [first, second]) setTask(walker, 'stand');
w.time += dt;
w.rebuildHashes();
let elapsed = 0;
const clock = mock.method(performance, 'now', () => elapsed += 5);
try {
  for (const walker of [first, second]) {
    moveToward(w, walker, dest.x, y, 2, dt);
    assert.equal(Math.hypot(walker.ctl.mx, walker.ctl.my), 0, 'hold while the route is pending');
  }
  assert.equal(clock.mock.callCount(), 2, 'two walkers share a single expired search slice');
  const probes = mock.method(w, 'vehiclesNear');
  try {
    for (let i = 0; i < 12; i++) {
      const before = probes.mock.callCount();
      w.time += dt;
      advanceFootRoutes(w);
      assert(probes.mock.callCount() - before <= 2, 'return to the deadline between pairs of detour clearance checks');
    }
    assert(probes.mock.callCount() > 0, 'both pending routes can make progress');
  } finally { probes.mock.restore(); }
} finally { clock.mock.restore(); }
const back = first.body.x - 1;
setTask(first, 'stand');
w.time += dt;
moveToward(w, first, back, y, 2, dt);
assert(first.ctl.mx < 0, 'a walker can immediately follow a new clear route');
w.peds.delete(first.id);
for (let i = 0; i < 750 && Math.hypot(second.body.x - dest.x, second.body.y - y) > 0.3; i++) {
  w.time += dt;
  w.rebuildHashes();
  moveToward(w, second, dest.x, y, second.spec.runSpeed, dt);
  stepPedBody(w, second, dt, second.spec.runSpeed);
}
assert(Math.hypot(second.body.x - dest.x, second.body.y - y) < 0.3, 'remaining walker completes the queued detour');

const road = w.city.segs.find(s => s.axis === 'h' && s.x1 - s.x0 > 80)!;
const x = (road.x0 + road.x1) / 2;
// A previously clear stretch must immediately see a newly placed obstacle,
// including one at the far end across a 32 m occupancy word boundary.
const seam = Math.ceil((road.x0 + 8) / 32) * 32;
const empty = () => w.statics.vacant(seam - 1.5, road.y0 - 0.4, seam + 1.5, road.y0 + 0.4);
assert(empty());
w.statics.placed.set([{ x0: seam + 1, x1: seam + 2, y0: road.y0 - 1, y1: road.y0 + 1, h: 2 }], 'walking-test');
assert(!empty());
assert(w.statics.resolveCircle({ x: seam + 0.9, y: road.y0 }, PED_RADIUS));
w.statics.placed.set([], 'walking-test');
assert(empty());

const sidewalkY = road.y0 + road.width / 2 + 1.5;
assert(w.map.blockAt(x, sidewalkY));
w.peds.clear();
const a = spawnPed(w, pedIndex('tourist'), x - 5, sidewalkY);
const b = spawnPed(w, pedIndex('tourist'), x + 5, sidewalkY);
setTask(a, 'wander'); setTask(b, 'wander');
let closest = Infinity;
for (let i = 0; i < 150; i++) {
  w.time += dt;
  w.rebuildHashes();
  moveToward(w, a, x + 5, sidewalkY, 2, dt);
  moveToward(w, b, x - 5, sidewalkY, 2, dt);
  for (const p of [a, b]) stepPedBody(w, p, dt, p.spec.runSpeed);
  assert(!w.map.onRoad(a.body.x, a.body.y) && !w.map.onRoad(b.body.x, b.body.y), 'keep to the sidewalk');
  closest = Math.min(closest, Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y));
  w.rebuildHashes(); resolveContacts(w);
}
assert(a.body.x > x + 3 && b.body.x < x - 3, 'both walkers pass and continue');
assert(closest >= 2 * PED_RADIUS - 0.01, 'pass before body contact');
Object.assign(b.body, a.body);
w.rebuildHashes(); resolveContacts(w);
assert(Math.hypot(a.body.x - b.body.x, a.body.y - b.body.y) >= 2 * PED_RADIUS - 0.001, 'coincident pedestrians separate');
// Two people reach a single apartment entrance from opposite sides.
const apartment = w.city.interiors.find(i => i.layout === 'apartments')!;
const door = doorOf(w, apartment);
const atDoor = (out: number) => ({ x: door.x + door.fx * out, y: door.y + door.fy * out });
Object.assign(a.body, atDoor(3)); Object.assign(b.body, atDoor(-3));
setTask(a, 'stand'); setTask(b, 'stand');
const inGoal = atDoor(-3), outGoal = atDoor(3);
for (let i = 0; i < 300; i++) {
  w.time += dt; w.rebuildHashes();
  moveToward(w, a, inGoal.x, inGoal.y, 2, dt);
  moveToward(w, b, outGoal.x, outGoal.y, 2, dt);
  for (const p of [a, b]) stepPedBody(w, p, dt, p.spec.runSpeed);
  w.rebuildHashes(); resolveContacts(w);
}
assert(Math.hypot(a.body.x - inGoal.x, a.body.y - inGoal.y) < 0.3 &&
  Math.hypot(b.body.x - outGoal.x, b.body.y - outGoal.y) < 0.3, 'opposing walkers clear the same doorway');
console.log('Building detour, sidewalk and doorway passing, and overlap recovery passed');

// A car protruding onto the sidewalk changes the walking route before contact.
w.peds.clear();
const van = spawnVehicle(w, vehicleIndex('van'), x, sidewalkY - 0.6, 0.12);
const walker = spawnPed(w, pedIndex('tourist'), x - 7, sidewalkY);
setTask(walker, 'wander');
for (let i = 0; i < 420 && walker.body.x < x + 6; i++) {
  w.time += dt; w.rebuildHashes();
  moveToward(w, walker, x + 7, sidewalkY, 2, dt);
  stepPedBody(w, walker, dt, walker.spec.runSpeed);
  assert(!obbVsCircle(van.body.x, van.body.y, Math.cos(van.body.angle), Math.sin(van.body.angle),
    van.spec.length / 2, van.spec.width / 2, { ...walker.body, r: PED_RADIUS }));
  assert(!w.map.onRoad(walker.body.x, walker.body.y));
}
assert(walker.body.x > x + 5, 'pedestrian walks around the van on the sidewalk');
