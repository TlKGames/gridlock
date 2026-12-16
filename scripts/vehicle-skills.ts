import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialLock, lockChance, carLevel, attemptSeconds } from '../src/server/game/vehicleLocks';
import { RULES, UNIVERSE, pedWith, vehicleIndex, itemIndex } from '../src/shared/packs';
import { BTN } from '../src/shared/protocol';
import { vehicleAccess } from '../src/server/game/vehicleAccess';
import { processPlayers } from '../src/server/game/systems/players';
import { spawnPed, spawnVehicle, seatPed, unseatPed, removeVehicle } from '../src/server/game/factory';
import { buyStock } from '../src/server/game/items/shop';
import { carried, stowItem } from '../src/server/game/items/gear';
import { sanitizeCharacter, progressOf } from '../src/server/characters';

assert.equal(lockChance(6000), .35);
assert.equal(lockChance(180000), .95);
assert.ok(Math.abs(lockChance(93000) - .65) < 1e-10);
assert.equal(initialLock('abc', 'boat'), undefined);
for (const seed of [1337, 42, 20261216]) {
  let low = 0, high = 0;
  for (let n = 0; n < 10000; n++) {
    const vin = seed + '-' + n;
    const a = initialLock(vin, 'compact'), b = initialLock(vin, 'supercar');
    if (a === 'locked') { low++; assert.equal(b, 'locked'); }
    if (b === 'locked') high++;
  }
  assert.ok(Math.abs(low - 3500) < 180 && Math.abs(high - 9500) < 100);
  console.log('PASS seed', seed, 'compact', low, 'supercar', high, 'of 10000 each');
}
assert.equal(carLevel(3), 2);
assert.equal(attemptSeconds('lockpicking', 12, false), 2);
assert.equal(attemptSeconds('hotwiring', 12, true), 1.5);
const dir = mkdtempSync(join(tmpdir(), 'gridlock-skills-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const room = new Room('LOCK', RULES.citySeed);
const w = room.world;
function player(name: string) {
  const pl = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  return pl;
}
const owner = player('Ada'), o = w.peds.get(owner.pid)!;
let pl = player('Bo'), p = w.peds.get(pl.pid)!;
const seg = w.city.segs.find(s => s.axis === 'h' && s.x1 - s.x0 > 90)!;
const x = seg.x0 + 30, y = seg.y0 + 2;
let v = spawnVehicle(w, vehicleIndex('supercar'), x, y, 0, -1, { owner: 'player:' + owner.ownerKey });
const r = w.registry.get(v)!;
r.lock = 'locked';
assert.ok(vehicleAccess(w, o, v).ignition);
assert.equal(vehicleAccess(w, p, r).challenge, 'lockpicking');
function press() {
  Object.assign(p.body, { x: v.body.x, y: v.body.y + 1.5, alt: 0 });
  w.rebuildHashes();
  pl.queue.push([pl.ack + 1, 0, 0, 0, 0, 0, BTN.enter, -1]);
  advance(1);
}
function advance(n: number) {
  for (let i = 0; i < n; i++) { w.time += 1 / 30; processPlayers(w, 1 / 30); }
}
press();
assert.ok(pl.carAttempt && pl.carAttempt.remaining > 3.9);
p.body.x += 12;
advance(125);
assert.ok(!pl.carAttempt && !pl.skills.lockpicking && !r.taken);
pl.cash = 900; pl.bank = 0;
assert.ok(buyStock(w, pl, 'pickgun', 'verb:gas'));
assert.equal(buyStock(w, pl, 'pickgun', 'verb:chopshop'), null);
assert.equal(pl.cash, 300);
press(); advance(59);
assert.equal(pl.skills.lockpicking, 1);
assert.equal(r.lock as string, 'picked');
assert.equal(vehicleAccess(w, p, v).challenge, 'hotwiring');
assert.equal(v.seats[0], 0);
press();
assert.ok(!pl.carAttempt && !pl.skills.hotwiring);
press(); advance(20);
await room.leave(pl);
pl = player('Bo'); p = w.peds.get(pl.pid)!;
assert.equal(pl.skills.lockpicking, 1);
assert.ok(!pl.carAttempt && !pl.skills.hotwiring);
removeVehicle(w, v, true);
assert.equal(vehicleAccess(w, p, r).challenge, 'hotwiring');
await room.persist();
const restored = new Room('LOCK', RULES.citySeed);
restored.stop();
assert.equal(restored.world.registry.find(r.vin)?.lock, 'picked');
v = w.registry.show(r);
press(); advance(88);
assert.equal(p.vehicle, 0);
advance(1);
assert.equal(p.vehicle, v.id);
assert.equal(pl.skills.hotwiring, 1);
assert.ok(r.taken);
console.log('PASS interruption, purchase, two timed stages, rejoin, streamed VIN and disk snapshot');
const save = sanitizeCharacter({ ...progressOf(pl), universe: UNIVERSE.id, id: 'test', name: 'Bo' })!;
assert.deepEqual(save.skills, { lockpicking: 1, hotwiring: 1 });
assert.deepEqual(sanitizeCharacter({ ...save, skills: { pool: 100, hotwiring: 999, lockpicking: -3, bad: 7 } })!.skills,
  { pool: 100, lockpicking: 0, hotwiring: 12 });
const npc = spawnPed(w, pedWith('civilian'), x, y);
npc.resident = { id: 1, household: 1, job: null };
const next = spawnVehicle(w, vehicleIndex('sedan'), x + 30, y, 0, -1, { owner: 'house:1' });
const title = w.registry.get(next)!;
title.lock = 'locked';
seatPed(w, npc, next, 0);
unseatPed(w, p);
v = next;
press(); advance(10);
assert.equal(v.seats[0], npc.id);
v.body.vx = 3; advance(1); v.body.vx = 0;
assert.ok(!pl.carAttempt);
assert.equal(v.seats[0], npc.id);
press(); advance(59);
assert.equal(v.seats[0], p.id);
assert.equal(pl.skills.lockpicking, 2);
assert.equal(pl.skills.hotwiring, 1);
Object.assign(npc.body, title.parked);
npc.down = 0;
v.body.x += 30;
w.registry.checkSpot(npc);
assert.ok(title.reported && title.taken);
unseatPed(w, p);
assert.ok(vehicleAccess(w, p, v).ignition);
assert.ok(title.reported);
assert.ok(stowItem(carried(owner.gear), itemIndex('carkey'), 1, { vin: title.vin }));
assert.equal(vehicleAccess(w, o, v).role, 'key');
seatPed(w, npc, v, 0);
assert.equal(title.lock, 'locked');
assert.ok(!title.taken && !title.reported);
assert.equal(vehicleAccess(w, p, v).challenge, 'lockpicking');
console.log('PASS character skill bounds, NPC occupancy, moving interruption, report, key and household recovery');

// Losing the target to another human must not turn a delayed attempt into a carjack.
unseatPed(w, npc);
press();
assert.ok(pl.carAttempt);
seatPed(w, o, v, 0);
advance(125);
assert.equal(v.seats[0], o.id);
assert.ok(!pl.carAttempt && !p.vehicle);
assert.equal(pl.skills.lockpicking, 2);
unseatPed(w, o);
press();
assert.ok(pl.carAttempt);
removeVehicle(w, v, true);
advance(125);
assert.ok(!pl.carAttempt && !p.vehicle);
assert.equal(title.lock, 'locked');
assert.equal(pl.skills.lockpicking, 2);
const reopened = w.registry.show(title);
assert.equal(vehicleAccess(w, p, reopened).challenge, 'lockpicking');
console.log('PASS occupied seat and unloaded target cancel without practice or forced entry');

// An unlocked parked car still has an ignition stage. Simultaneous attempts
// cannot both earn practice or silently put the second player into a seat.
const rival = player('Cy'), rivalPed = w.peds.get(rival.pid)!;
v = spawnVehicle(w, vehicleIndex('compact'), x + 12, y, 0, -1, { owner: 'house:1' });
const open = w.registry.get(v)!;
open.lock = 'open';
assert.equal(vehicleAccess(w, p, open).challenge, 'hotwiring');
Object.assign(rivalPed.body, { x: v.body.x, y: y - 1.5, alt: 0 });
rival.queue.push([rival.ack + 1, 0, 0, 0, 0, 0, BTN.enter, -1]);
press();
assert.ok(pl.carAttempt && rival.carAttempt);
advance(89);
assert.equal(v.seats[0], p.id);
assert.equal(pl.skills.hotwiring, 2);
assert.ok(!rival.carAttempt && !rival.skills.hotwiring && !rivalPed.vehicle);
const legacy = structuredClone(open);
delete legacy.lock;
legacy.vin = 'legacy-vin';
legacy.holder = undefined;
legacy.lastDriver = undefined;
legacy.taken = false;
restored.world.registry.keep(legacy);
assert.equal(legacy.lock, initialLock(legacy.vin, legacy.model));
assert.equal(vehicleAccess(restored.world, rivalPed, legacy).challenge, legacy.lock === 'locked' ? 'lockpicking' : 'hotwiring');
console.log('PASS open car, competing players and stable migration of a legacy registration');
