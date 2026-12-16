// Reproduce the curb-to-seat change with real snapshot and occupant deltas.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RULES, pedWith } from '../src/shared/packs';
import { deterministic } from '../src/server/game/determinism';
import { feederRoute } from '../src/shared/world/busRoute';
import { pickupDestination } from '../src/server/game/ai/commute';
import { spawnPed } from '../src/server/game/factory';
import { otherBusPassengers, updateBuses } from '../src/server/game/systems/buses';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { EntityStore } from '../src/client/net/entities';
import { BusBoarding } from '../src/client/render/busBoarding';
import type { PedView } from '../src/client/render/pedMesh';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-boarding-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
deterministic();
const room = new Room('DOOR', RULES.citySeed), w = room.world;
const joined = room.join('Observer', { send() {}, close() {} });
assert(typeof joined !== 'string');
const pl = joined;
room.stop();
const stop = feederRoute(w.city)!.stops[0];
Object.assign(w.peds.get(pl.pid)!.body, { x: stop.x, y: stop.y });
updateBuses(w, 0);
const bus = [...w.vehicles.values()].find(v => v.feeder?.next === 0)!;
const people = [-2, -1, 0, 1, 3].map(dx => {
  const p = spawnPed(w, pedWith('civilian'), stop.x + dx, stop.y);
  p.ai!.task = 'wander';
  p.busTrip = { from: 0, to: 1, entrance: pickupDestination(w, -1, stop) };
  return p;
});
function snapshot() {
  w.rebuildHashes();
  const s = buildSnapshot(w, pl);
  assert(s.t === 's');
  return s;
}
const before = snapshot();
w.time += 1 / 15;
updateBuses(w, 1 / 15);
const after = snapshot();
const ids = people.map(p => p.id);
const store = new EntityStore();
store.ingest(before.st, before.e, before.k, before.names, before.oc);
for (const id of ids) assert(store.all.has(id));
store.ingest(after.st, after.e, after.k, after.names, after.oc);
const e = store.all.get(bus.id)!;
e.x = bus.body.x; e.y = bus.body.y; e.angle = bus.body.angle;
assert.deepEqual(e.occ!.filter((_, i) => i >= 3 && i % 3 === 0), ids);
for (const p of people) {
  assert(!store.all.has(p.id));
  assert.equal(p.vehicle, bus.id);
  assert.equal(otherBusPassengers(bus, p.id), 4);
}
assert.equal(bus.feeder!.dwell, 8 - 1 / 15);

// Retain only models the observer could see before the snapshot. The regular
// seat pass takes over when a model disappears from the walking set.
const boarding = new BusBoarding(), peds = new Map<number, PedView>();
const players = new Map<number, unknown>();
function frame(t: number) {
  boarding.begin();
  boarding.update(e, 0, t, peds, store.all, players, () => {});
  boarding.end();
}
function reset() {
  boarding.begin(); boarding.end();
  peds.clear();
  for (const p of people) {
    const root = new THREE.Group();
    const row = before.e.find(d => d[0] === p.id)!;
    root.position.set(row[3], 0, row[4]);
    peds.set(p.id, { root } as PedView);
  }
}
frame(0);
assert.equal(boarding.walking.size, 0, 'late join has no approach');
reset();
const arrivals: number[] = [], seats = e.occ!.slice();
for (let tick = 0; tick < 300; tick++) {
  frame(tick / 60);
  if (!tick) assert.deepEqual([...boarding.walking], ids);
  for (const [id, ped] of peds) {
    const p = ped.root.position;
    assert(p.z - e.y >= 1.3, 'outside the bus until handoff');
    if (boarding.walking.has(id)) continue;
    assert(Math.abs(p.x - e.x - (id === ids[4] ? 4.715 : -.805)) < .01);
    assert(p.z - e.y < 1.35 && p.y > .39);
    arrivals.push(tick);
    peds.delete(id);
  }
  assert.deepEqual(e.occ, seats);
}
assert.equal(arrivals.length, 5);
assert.equal(new Set(arrivals).size, 5);
assert.equal(peds.size, 0);

// Opposite heading, a single ordinary boarding and repeated unchanged seats.
reset();
const id = ids[0];
e.occ = seats.slice(0, 6);
e.angle = Math.PI;
peds.get(id)!.root.position.set(e.x - 4, 0, e.y - 4);
e.vx = -2.6;
frame(0);
assert.deepEqual([...boarding.walking], [id]);
e.vx = 0;
e.x -= .4;
frame(.5);
assert(peds.get(id)!.root.position.z > e.y - 4);
frame(4);
assert.equal(boarding.walking.size, 0, 'late frame catches up');
e.angle = 0; e.x += .4;
for (const cancel of ['player', 'alight', 'empty', 'departure', 'hidden', 'lost']) {
  reset();
  e.occ = seats.slice(0, 6);
  frame(0);
  assert(boarding.walking.has(id));
  if (cancel === 'player') players.set(id, {});
  if (cancel === 'alight') store.all.set(id, e);
  if (cancel === 'empty') e.occ = undefined;
  if (cancel === 'departure') e.x += 2;
  if (cancel === 'hidden') peds.get(id)!.root.visible = false;
  if (cancel === 'lost') { boarding.begin(); boarding.end(); } else frame(.1);
  assert.equal(boarding.walking.size, 0, cancel);
  players.clear(); store.all.delete(id); e.x = bus.body.x;
}
console.log('PASS five stable rider IDs, door handoffs at frames', arrivals, 'and interrupted boarding');
