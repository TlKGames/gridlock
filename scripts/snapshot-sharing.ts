import { updateVehicles } from '../src/server/game/systems/movement';
import { processPlayers } from '../src/server/game/systems/players';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { PF, VF } from '../src/shared/protocol';
// A broadcast can share entity rows without sharing what each player knows.
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { buildSnapshot, SnapshotRows } from '../src/server/game/systems/snapshot';
import { occupantDelta, occupantRow } from '../src/server/game/systems/occupants';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { damageLevels, packedDamage } from '../src/server/game/combat/damage';

const room = new Room('ROWS', 1337);
room.stop();
const join = (name: string) => {
  const p = room.join(name, { send() {}, close() {} });
  if (typeof p === 'string') throw Error(p);
  return p;
};
const a = join('first'), b = join('second'), w = room.world;
room.stop();
const center = w.peds.get(a.pid)!.body;
const observer = w.peds.get(b.pid)!;
Object.assign(w.peds.get(b.pid)!.body, { x: center.x, y: center.y });
const car = spawnVehicle(w, vehicleIndex('sedan'), center.x + 6, center.y, 0);
const walker = spawnPed(w, pedIndex('civilian'), center.x, center.y + 4);
w.rebuildHashes();
for (const f of [0, 0.06, 0.18, 0.35, 1]) {
  car.dents[2] = car.spec.hp * f;
  assert.equal(packedDamage(car), damageLevels(car).reduce((n, d, i) => n | (d << (2 + i * 2)), 0));
}
const shared = new SnapshotRows();
const firstView = buildSnapshot(w, a, shared);
const secondView = buildSnapshot(w, b, shared);
assert(firstView.t === 's' && secondView.t === 's');
assert(firstView.you.transit && firstView.you.transit === secondView.you.transit);
assert.equal(firstView.you.pid, a.pid);
assert.equal(secondView.you.pid, b.pid);

for (const id of [car.id, walker.id]) {
  assert(a.sent.has(id));
  assert.equal(a.sent.get(id), b.sent.get(id));
}
const prior = a.sent.get(car.id)!;
const nextView = buildSnapshot(w, a, new SnapshotRows());
assert(nextView.t === 's' && nextView.you.transit !== firstView.you.transit);
assert.equal(a.sent.get(car.id), prior, 'stationary car reuses the unchanged wire row');
car.siren = !car.siren;
buildSnapshot(w, b, new SnapshotRows());
assert.notEqual(b.sent.get(car.id)![7], prior[7], 'stationary flag changes still reach clients');
car.body.x += 2;
buildSnapshot(w, b, new SnapshotRows());
assert.notEqual(prior[3], b.sent.get(car.id)![3]);
assert.equal(a.sent.get(car.id), prior);
a.sentOcc = undefined;
const empty = [car.id], seated = [car.id, walker.id, walker.arch, 0];
assert.deepEqual(occupantDelta(a, [empty], false), []);
assert.deepEqual(occupantDelta(a, [seated], false), [seated]);
assert.deepEqual(occupantDelta(a, [seated.slice()], false), []);
assert.deepEqual(occupantDelta(a, [seated], true), [seated]);
assert.deepEqual(occupantDelta(a, [empty], false), [empty]);
// A same-size change to one seat must not modify a baseline shared
// by another player. Reuse resumes once the new passenger stays put.
const passenger = spawnPed(w, pedIndex('civilian'), center.x, center.y);
const original = car.seats.slice();
car.seats[0] = walker.id;
car.seats[1] = passenger.id;
const occupied = occupantRow(w, car);
const copy = occupied.slice();
assert.equal(occupantRow(w, car, occupied), occupied);
car.seats[1] = b.pid;
const swapped = occupantRow(w, car, occupied);
assert.deepEqual(occupied, copy);
assert.deepEqual(swapped, occupantRow(w, car));
assert.notEqual(swapped, occupied);
assert.equal(occupantRow(w, car, swapped), swapped);
car.seats[0] = 0;
assert.deepEqual(occupantRow(w, car, swapped), occupantRow(w, car));
car.seats.splice(0, car.seats.length, ...original);
w.peds.delete(passenger.id);
const first = occupantDelta(a, [occupied], false);
assert.deepEqual(first, [occupied]);
const priorSeats = a.sentOcc;
assert.deepEqual(occupantDelta(a, [occupied], false), []);
assert.equal(a.sentOcc, priorSeats);
assert.deepEqual(occupantDelta(a, [occupied], true), [occupied]);
assert.deepEqual(occupantDelta(a, [], false), []);
assert.deepEqual(occupantDelta(a, [occupied], false), [occupied]);

// An equal-size swap at the edge of interest must expire the old ID.
const distant = spawnVehicle(w, vehicleIndex('sedan'), center.x + 1000, center.y, 0);
buildSnapshot(w, a, new SnapshotRows());
const baseline = a.sent;
buildSnapshot(w, a, new SnapshotRows());
assert.equal(a.sent, baseline);
[car.body.x, distant.body.x] = [distant.body.x, car.body.x];
buildSnapshot(w, a, new SnapshotRows());
assert.equal(a.sent.size, baseline.size);
assert(!a.sent.has(car.id) && a.sent.has(distant.id));
assert(b.sent.has(car.id) && !b.sent.has(distant.id));
[car.body.x, distant.body.x] = [distant.body.x, car.body.x];
console.log('Shared visible rows, independent deltas, seat changes and vehicle damage passed.');

// Drive a real player through the outer edge of the bumper. The final overlap
// points sideways, so using only that normal used to give zero impact speed.
const driver = w.peds.get(a.pid)!;
w.vehicles.clear();
w.peds.clear();
w.peds.set(driver.id, driver);
w.peds.set(observer.id, observer); Object.assign(observer.body, { x: 396.53, y: 1240 });
w.vehicles.set(car.id, car);
seatPed(w, driver, car, 0);
const x = 396.53, y = 1233.65;
const testPass = (offset: number, speed: number, jumping = false) => {
  w.time += 1;
  Object.assign(car.body, { x, y, angle: 0, vx: speed, vy: 0, av: 0 });
  const p = spawnPed(w, pedIndex('civilian'), x + car.spec.length / 2 + PED_RADIUS + 0.05, y + offset);
  if (jumping) p.jumpT = 0.3;
  a.queue.push([Math.round(w.time * 30), 0, 0, 0, 0, 0, 0, -1]);
  processPlayers(w, 1 / 30);
  w.rebuildHashes();
  resolveContacts(w);
  w.peds.delete(p.id);
  return p;
};
const edge = car.spec.width / 2;
for (const p of [testPass(edge + PED_RADIUS + 0.05, 26), testPass(0, -12), testPass(0, 0), testPass(0, 26, true)]) {
  assert.equal(p.hp, p.spec.hp);
  assert.equal(p.down, 0);
}
const hit = testPass(edge - 0.04, 26);
assert(hit.hp < hit.spec.hp && hit.down > 0);
assert.equal(hit.lastHitBy, driver.id);
w.peds.set(hit.id, hit);
Object.assign(center, { x, y });
w.rebuildHashes();
assert(hit.body.tumble!>0);
car.body.roll = 1.25; car.body.spin = -2.5;
const afterImpact = new SnapshotRows();
for (const pl of [a, b]) {
  buildSnapshot(w, pl, afterImpact);
  assert(pl.sent.get(hit.id)![9] < -5000);
  const row = pl.sent.get(car.id)!;
  assert(row[7] & VF.rolling);
  assert.deepEqual(row.slice(16),[1.25,-2.5]);
  assert(pl.sent.get(hit.id)![6] & (PF.down | PF.dead));
}
console.log('Bumper impact, driver credit, near misses, jumping and replicated impact passed.');

// A responding driver can still leave after an overturned ambulance stops.
const ambulance = spawnVehicle(w, vehicleIndex('ambulance'), x, y, 0);
const npc = spawnPed(w, pedIndex('civilian'), x, y);
seatPed(w,npc,ambulance,0);
ambulance.body.roll = -Math.PI/2;
for (let i=0; i<180; i++) updateVehicles(w,1/30);
assert(!ambulance.body.roll && !ambulance.body.spin);
console.log('Stranded NPC righted the ambulance.');
