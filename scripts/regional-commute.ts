import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { RULES, pedWith } from '../src/shared/packs';
import { feederRoute } from '../src/shared/world/busRoute';
import { Rng } from '../src/shared/rng';
import { openJobSlots } from '../src/server/game/census';
import { updateAi } from '../src/server/game/ai/brain';
import { updateNpcPeds, updateVehicles } from '../src/server/game/systems/movement';
import { updateBuses } from '../src/server/game/systems/buses';
import { updateTrains } from '../src/server/game/systems/trains';
import { spawnPed } from '../src/server/game/factory';

const room = new Room('RUSH', RULES.citySeed);
room.stop();
const w = room.world, outside = room['outside']!, c = room.census;
const crew = [...outside['trips'].values()];
assert.equal(crew.length, 6);
const spec = w.city.railway!.spec, trains = spec.trains;
const stops = feederRoute(w.city)!.stops;
const suspended = stops.splice(1);
outside.update();
assert.deepEqual(crew.map(t => t.leg?.mode), ['car', 'train', 'train', 'car', 'train', 'train']);
stops.push(...suspended);
outside.update();
assert.equal(crew.filter(t => t.leg?.mode === 'bus').length, 2);
spec.trains = 0;
outside.update();
assert(crew.every(t => t.leg?.mode === 'car'));
spec.trains = trains;
outside.update();
assert.deepEqual(crew.map(t => t.leg?.mode), ['car', 'train', 'bus', 'car', 'train', 'bus']);
console.log('PASS feeder and rail outages and service restoration');

// Keep the workplaces in view. Run real movement and transit without local traffic.
for (const t of crew) {
  const { x, y } = t.path.work.entrance;
  const obs = spawnPed(w, pedWith('civilian'), x + 6, y);
  obs.ai = null;
  w.players.set(obs.id, { pid: obs.id } as never);
}
const days = process.argv.includes('--week') ? 7 : 1, dt = 1 / 30;
for (let day = 0; day < days; day++) {
  w.gameDay = day;
  const seen = crew.map(() => new Set<string>()), arrived = new Set<number>(), timely = new Set<number>();
  const times: number[] = [];
  for (let min = 0; min < 1440; min++) {
    for (let j = 0; j < 30; j++) {
      const start = performance.now();
      w.time += dt;
      w.gameMinutes = min + j * dt;
      if (j % 4 === 0) outside.update();
      w.rebuildHashes();
      updateTrains(w, dt);
      updateBuses(w, dt);
      updateAi(w, dt);
      updateNpcPeds(w, dt);
      updateVehicles(w, dt);
      times.push(performance.now() - start);
    }
    crew.forEach((t, i) => {
      const p = t.ped && w.peds.get(t.ped), job = t.person.job!;
      if (!p || t.phase === 'returning') return;
      const v = w.vehicles.get(p.vehicle);
      if (v) seen[i].add(v.spec.id);
      if (p.arrivedAt === job.lot) {
        arrived.add(i);
        if (min <= job.start) timely.add(i);
      }
    });
  }
  times.sort((a, b) => a - b);
  console.log('Day', day + 1, seen.map(s => [...s].join('+')), 'arrived', [...arrived], 'by shift', timely.size,
    'p95/max ms', times[Math.floor(times.length * .95)].toFixed(3), times.at(-1)!.toFixed(2));
  assert.equal(arrived.size, 6);
  crew.forEach((t, i) => {
    assert(seen[i].has(t.person.mode === 'car' ? 'sedan' : 'metro'));
    if (t.person.mode === 'bus') assert(seen[i].has('bus'));
  });
  assert.equal(c.outside!.length, 6);
}

const town = new Room('MOVE', RULES.citySeed);
town.stop();
const market = town.housing!, roster = town['outside']!, census = town.census;
const homes = census.households.filter(h => h.sale && market.market(h) &&
  !census.residents.some(r => r.household === h.id && !r.deceased && !r.moved));
assert(homes.length >= 2);
const [home, other] = homes;
home.sale!.price = other.sale!.price = 1;
const locals = census.residents.length, slots = openJobSlots(census).length;
assert(!roster.buyer(home));
town.world.gameDay += RULES.regionalCommute!.settleDays;
town.world.gameMinutes = 0;
roster.update();
home.sale!.price = Number.MAX_SAFE_INTEGER;
assert(!roster.buyer(home));
home.sale!.price = 1;
const original = census.outside!.slice();
const next = 1 + census.residents.reduce((max, r) => Math.max(max, r.id), 0);
assert(market['moveIn'](home, new Rng(42), () => [], () => [], { nextId: () => next, hire: () => assert.fail() }));
assert.equal(census.residents.length, locals + 1);
assert.equal(census.outside!.length, original.length - 1);
assert.equal(openJobSlots(census).length, slots);
assert(!roster.buyer(other));
const worker = original.find(r => census.settledOutside?.[r.id] === next)!;
assert(worker);
town.persist();
const reload = new Room('MOVE', RULES.citySeed);
reload.stop();
const saved = reload.census;
assert.equal(saved.settledOutside?.[worker.id], next);
assert.equal(saved.residents.length, locals + 1);
const local = saved.residents.find(r => r.id === next)!;
assert.deepEqual(local.identity, worker.identity);
assert.equal(local.job?.firm, worker.job!.firm);
assert.equal(local.job?.lot, worker.job!.lot);
assert(local.household > 0);
reload['outside']!.hire(openJobSlots(saved));
assert(!saved.outside!.some(r => r.id === worker.id));
assert(!reload['outside']!.buyer(other));
console.log('PASS one settlement, saved job and household, no duplicate hire', locals, saved.residents.length);
