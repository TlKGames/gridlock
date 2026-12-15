// Reproduce the snapshot handoff on a long Bayhaven street with two real players.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as pathJoin } from 'node:path';
import { seatPed, spawnPed, spawnVehicle } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { seenFrom, SIGHT } from '../src/server/game/systems/sightLines';
import { LEVEL_BAND } from '../src/shared/world/levels';
import { RULES, pedIndex, vehicleIndex } from '../src/shared/packs';

const dir = mkdtempSync(pathJoin(tmpdir(), 'gridlock-walker-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const room = new Room('WALKER', 1337);
const w = room.world;
function join(name: string) {
  const player = room.join(name, { send() {}, close() {} });
  if (typeof player === 'string') throw Error(player);
  return player;
}
const driver = join('Driver'), witness = join('Witness');
room.stop();
const me = w.peds.get(driver.pid)!, other = w.peds.get(witness.pid)!;
const route = w.city.segs.find(s => s.axis === 'h' && !s.alley && !s.trail && !s.bridge && s.x0 > 500 && s.x0 < 1000 && s.y0 > 500
  && seenFrom(w, { x: s.x0 + 12, y: s.y0 }, s.x0 + 12 + SIGHT - 1, s.y0))!;
const x = route.x0 + 12, y = route.y0;
const between = (RULES.interestRadius + SIGHT) / 2;
me.body.x = x; me.body.y = y;
other.body.x = x + between; other.body.y = y;
const walker = spawnPed(w, pedIndex('civilian'), x + between + 1, y);
const upstairs = spawnPed(w, pedIndex('civilian'), walker.body.x + LEVEL_BAND, y);
const far = spawnPed(w, pedIndex('civilian'), x + SIGHT + 3, y);
const hidden = w.city.buildings.map(b => ({ x: (b.rect.x0 + b.rect.x1) / 2, y: (b.rect.y0 + b.rect.y1) / 2 }))
  .find(p => Math.hypot(p.x - x, p.y - y) > RULES.interestRadius && Math.hypot(p.x - x, p.y - y) < SIGHT && !seenFrom(w, me.body, p.x, p.y))!;
assert.ok(hidden, 'fixture has an occluded location outside the ordinary interest radius');
const behind = spawnPed(w, pedIndex('civilian'), hidden.x, hidden.y);
function observe(player = driver) {
  w.rebuildHashes();
  const packet = buildSnapshot(w, player);
  if (packet.t !== 's') throw Error('expected snapshot');
  return new Set(packet.e.map(row => row[0]).concat(packet.k));
}
assert.ok(seenFrom(w, me.body, walker.body.x, y));
const first = observe();
assert.ok(first.has(walker.id) && observe(witness).has(walker.id), 'both players receive the same visible walker');
assert.ok(first.has(other.id), 'the visible player shares the walker sight range');
for (const ped of [far, upstairs, behind]) assert.ok(!first.has(ped.id), 'range, floors and walls retain their boundaries');
walker.body.x = hidden.x; walker.body.y = hidden.y;
assert.ok(observe().has(walker.id), 'an occluder does not churn an existing walker');
walker.body.x = x + SIGHT + 3; walker.body.y = y;
assert.ok(!observe().has(walker.id) && observe(witness).has(walker.id), 'leaving one interest area preserves the second view');
walker.body.x = x + between;
const firstAgain = observe();
assert.ok(firstAgain.has(walker.id), 'returning to view preserves identity');
me.body.x = x + LEVEL_BAND;
assert.ok(!observe().has(walker.id), 'an upstairs observer keeps the ordinary radius on the street');
me.body.x = x + w.city.railway!.strip * LEVEL_BAND;
assert.ok(observe().has(walker.id), 'an elevated outdoor observer sees the street below');
// A car approaching a clear sidewalk should keep that specific walker alive past
// the ordinary population radius, even before the walker enters the snapshot.
const { Population } = await import('../src/server/game/systems/population');
const { LOAD_IN, LET_GO } = await import('../src/server/game/systems/streamIn');
const population = new Population(w);
me.body.x = x; me.body.y = y;
other.body.x = x - LET_GO - 10;
const car = spawnVehicle(w, vehicleIndex('sedan'), x, y, 0);
seatPed(w, me, car, 0);
walker.body.x = x + (LOAD_IN + LET_GO) / 2; walker.body.y = y;
assert.ok(seenFrom(w, me.body, walker.body.x, y, LET_GO));
function tick() { w.time++; w.rebuildHashes(); population.update(1); }
tick();
assert.ok(w.peds.has(walker.id), 'the approaching driver keeps the existing pedestrian alive');
walker.body.x = x + LET_GO + 5;
tick();
assert.ok(!w.peds.has(walker.id), 'farther walkers still return to the population pool');
const resident = spawnPed(w, pedIndex('civilian'), x + between, y);
const body = spawnPed(w, pedIndex('civilian'), resident.body.x, y);
body.dead = true; body.deadT = 200;
car.body.x = x - LET_GO - 50;
other.body.x = x; other.body.y = y;
tick();
assert.ok(w.peds.has(resident.id) && w.peds.has(body.id) && observe(witness).has(resident.id),
  'a player on foot retains the same living and dead NPCs down the street after the driver leaves');
other.body.x = body.body.x;
const { tablePerson, releaseTablePerson } = await import('../src/server/game/systems/tablePeople');
const { setTask } = await import('../src/server/game/ai/tasks');
const seat = { x: other.body.x + 1, y, angle: 0 };
const dealer = tablePerson(w, pedIndex('civilian'), seat);
setTask(dealer, 'stand');
dealer.ai!.post = seat;
releaseTablePerson(w, dealer);
assert.equal(tablePerson(w, dealer.arch, seat).id, dealer.id, 'rejoining the table keeps the same nearby regular');
tick();
assert.ok(w.peds.has(body.id), 'a cleanup timer cannot remove a body beside a player');
other.body.x = car.body.x;
tick();
assert.ok(!w.peds.has(dealer.id) && !w.peds.has(body.id) && !w.peds.has(resident.id), 'unobserved NPCs can still unload');
console.log('Visible walker handoff, occlusion, floors, railway, approaching car and unload passed.');
