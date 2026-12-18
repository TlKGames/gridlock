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
import { World } from '../src/server/game/world';
import { processPlayers } from '../src/server/game/systems/players';
import { BTN } from '../src/shared/protocol';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { seatPed, spawnPed } from '../src/server/game/factory';
import { busEnter, otherBusPassengers, updateBuses } from '../src/server/game/systems/buses';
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

// A blocked bus must still offer an exit. Replay the measured standoff position,
// keeping the wheels still while the feeder clock advances at the server tick rate.
function checkExit(seed: number, stuck: boolean) {
  const city = new World(seed, 2, {
    elevation: stuck ? 100 : 65, coast: 100, river: stuck ? 100 : 50,
    generation: { seed, version: 7, region: stuck ? 'mountains' : 'atlantic' },
  });
  const route = feederRoute(city.city)!;
  updateBuses(city, 0);
  const vehicle = [...city.vehicles.values()].find(v => v.feeder?.next === 0)!;
  const state = vehicle.feeder!, start = route.stops[0];
  const passenger = spawnPed(city, pedWith('civilian'), start.x, start.y);
  const player = { ...pl, pid: passenger.id, queue: [...pl.queue], send() {} };
  passenger.player = player;
  passenger.ai = null;
  city.players.set(player.id, player);
  assert(busEnter(city, player, passenger));
  assert.equal(passenger.vehicle, vehicle.id);
  const leave = () => {
    player.queue.push([player.ack + 1, 0, 0, 0, 0, 0, BTN.enter, -1]);
    processPlayers(city, 1 / 30);
  };
  const safe = (p: typeof passenger) => {
    assert.equal(p.vehicle, 0);
    assert(!vehicle.seats.includes(p.id));
    const { x, y } = p.body;
    assert(!city.map.onRoad(x, y) && !city.map.isWater(x, y));
    assert(!city.statics.resolveCircle({ x, y }, PED_RADIUS, 0, true));
    assert(Math.hypot(x - vehicle.body.x, y - vehicle.body.y) < 20);
  };
  if (stuck) {
    Object.assign(vehicle.body, { x: 276, y: 1025, angle: 0 });
    state.dwell = 0;
    city.rebuildHashes();
    const hold = (seconds: number) => {
      for (let i = 0; i < 30 * seconds; i++) updateBuses(city, 1 / 30);
    };
    hold(14); leave();
    assert.equal(passenger.vehicle, vehicle.id, 'wait through a short stop');
    vehicle.body.vx = 2;
    hold(1); leave();
    assert.equal(passenger.vehicle, vehicle.id, 'no exit while moving');
    vehicle.body.vx = 0;
    hold(14); leave();
    assert.equal(passenger.vehicle, vehicle.id, 'moving resets the stop clock');
    hold(1); leave();
    safe(passenger);
  } else {
    // Audit G22. Keep the original bad marker even if route selection moves.
    const target = { x: 1081.8328790225717, y: 1837.9317990161287 };
    assert(city.statics.resolveCircle({ ...target }, PED_RADIUS, 0, true), 'legacy marker is obstructed');
    state.next = 2;
    Object.assign(route.stops[state.next], target);
    Object.assign(vehicle.body, { x: target.x, y: target.y - 2.4, angle: 0 });
    const others = [2, 3].map(seat => {
      const rider = spawnPed(city, pedWith('civilian'), start.x, start.y);
      rider.busTrip = { from: 0, to: state.next, entrance: pickupDestination(city, -1, start) };
      seatPed(city, rider, vehicle, seat);
      return rider;
    });
    // Block the entire curb with the other service bus. Nobody should lose
    // their seat until a landing opens, including NPCs due to transfer.
    const otherBus = [...city.vehicles.values()].find(v => v.feeder && v !== vehicle)!;
    const previous = { ...otherBus.body };
    Object.assign(otherBus.body, target, { angle: 0 });
    city.rebuildHashes();
    updateBuses(city, 1 / 30);
    leave();
    for (const rider of [passenger, ...others]) assert.equal(rider.vehicle, vehicle.id);
    Object.assign(otherBus.body, previous);
    city.rebuildHashes();
    updateBuses(city, 1 / 30);
    leave();
    const group = [passenger, ...others];
    for (const rider of group) {
      safe(rider);
      for (const other of group) if (other !== rider)
        assert(Math.hypot(rider.body.x - other.body.x, rider.body.y - other.body.y) >= 2 * PED_RADIUS);
    }
  }
  console.log('PASS bus exit', seed, passenger.body.x, passenger.body.y);
}
checkExit(683927, true);
checkExit(760764, false);
