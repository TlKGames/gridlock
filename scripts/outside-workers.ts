import assert from 'node:assert/strict';
import { RULES } from '../src/shared/packs';
import { Room } from '../src/server/room';
import { OutsideWorkers } from '../src/server/game/outsideWorkers';
import { openJobSlots, type Census } from '../src/server/game/census';
import { FirmBook } from '../src/server/game/firmBook';
import { onShift } from '../src/server/game/census';
import { staffOf, wageOf } from '../src/server/game/firms';
import { inspectEntity } from '../src/server/game/inspection';
import { updateAi } from '../src/server/game/ai/brain';
import { updateNpcPeds } from '../src/server/game/systems/movement';

// Exercise the station walk independently of Branch 19's upstream rides.
RULES.regionalCommute = null;
const room = new Room('TOWN', RULES.citySeed);
room.stop();
const c = room.census, w = room.world, outside = room['outside']!, crew = c.outside!;
const locals = c.residents.length, homes = c.households.length;
assert.equal(crew.length, 6);
assert.equal(new Set(crew.map(r => r.id)).size, crew.length);
assert.equal(new Set(crew.map(r => r.job!.lot)).size, crew.length);
const without = openJobSlots({ ...c, outside: [] });
assert.equal(openJobSlots(c).length, without.length - crew.length);
for (const r of crew) {
  assert(!r.household && !r.side && r.identity?.name && r.profession);
  assert(staffOf(c).get(r.job!.firm!)?.includes(r));
}
room.persist();
const reload = new Room('TOWN', RULES.citySeed);
reload.stop();
assert.deepEqual(reload.census.outside, crew);
assert.equal(reload.census.households.length, homes);
assert.equal(reload.census.residents.length, locals);
console.log('PASS separate identities, vacancies, firm staff and saved assignments');

const [a, b] = crew;
const address = { lot: a.job!.lot, jobs: 1, homes: 0 };
const single: Census = { addresses: [address], residents: [], households: [], firms: c.firms };
const isolated = new OutsideWorkers(w, single);
assert.equal(single.outside!.length, 1);
assert.deepEqual(openJobSlots(single), []);
const worker = single.outside![0];
worker.job = null;
isolated.update();
assert.deepEqual(openJobSlots(single), [address.lot]);
single.residents.push({ id: 1, household: 1, job: { ...a.job! } });
assert(!isolated.hire(openJobSlots(single)));
assert.equal(single.outside!.length, 0, 'local hire took the only opening');
single.residents = [];
assert(isolated.hire(openJobSlots(single)));
assert(!isolated.hire([address.lot]), 'a stale offer cannot double-book a position');
const repeated: Census = { ...single, addresses: [address, { ...address, lot: b.job!.lot }],
  outside: [a, { ...b, id: a.id }] };
new OutsideWorkers(w, repeated);
assert.equal(repeated.outside!.length, 1);
assert.deepEqual(openJobSlots(repeated), [b.job!.lot]);
const missing = { ...single, outside: [{ ...a, entry: 'Removed station' }] };
new OutsideWorkers(w, missing);
assert.deepEqual(openJobSlots(missing), [address.lot]);
console.log('PASS departure, local priority, reopening, duplicate identity and missing entry');

// Observe both ends of the line. Synchronize starts for this fixture, without
// moving any of the workers. Let the normal AI and collision code walk them.
const trips = [...outside['trips'].values()];
const observers = [0, 3].map(i => {
  const pl = room.join('Observer' + i, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const ped = w.peds.get(pl.pid)!;
  Object.assign(ped.body, trips[i].path.entry.entrance);
  ped.body.y += 8;
  return { pl, ped };
});
for (const r of crew) r.job!.start = 600;
const seen = new Set<number>(), last = new Map<number, number>();
function run(minute: number, seconds: number) {
  w.gameMinutes = minute;
  for (let i = 0; i < seconds * 30; i++) {
    w.time += 1 / 30;
    w.gameMinutes += 1 / 30;
    if (i % 6 === 0) {
      outside.update();
      for (const t of trips) {
        const p = w.peds.get(t.ped!);
        if (!p) continue;
        const e = t.path.entry.entrance, d = Math.hypot(p.body.x - e.x, p.body.y - e.y);
        if (!seen.has(t.person.id)) assert(d < 1, 'arrive through the station');
        seen.add(t.person.id);
        last.set(t.person.id, d);
      }
    }
    w.rebuildHashes();
    updateAi(w, 1 / 30);
    updateNpcPeds(w, 1 / 30);
  }
}
// Start before the longest inbound walk (96 minutes on Classic). Keep the 10:30 deadline.
run(430, 200);
assert.equal(seen.size, crew.length);
for (const t of trips) assert.equal(w.peds.get(t.ped!)?.arrivedAt, t.person.job!.lot);
const { pl, ped } = observers[0], npc = w.peds.get(trips[0].ped!)!;
const employer = c.firms![a.job!.firm! - 1];
employer.player = pl.ownerKey;
const book = new FirmBook(w, c, () => 'Owner');
book.update();
w.gameMinutes = 660;
book.update();
const localPay = staffOf(c).get(employer.id)!.filter(r => r.household && onShift(r.job!, 660, false))
  .reduce((total, r) => total + wageOf(r), 0);
assert.equal(employer.ledger!.wages, localPay + wageOf(a));
assert(wageOf(a) > 0);
console.log('PASS one hour of outside wages alongside local payroll');
const card = inspectEntity(w, c, npc.id)!;
assert(card.title.includes(a.origin) && Object.fromEntries(card.rows).Entry === a.entry);
Object.assign(ped.body, { x: npc.body.x + 1, y: npc.body.y });
room.onMessage(pl, { t: 'talk', ped: npc.id });
w.time++;
room.onMessage(pl, { t: 'ask', ped: npc.id, topic: 'Work' });
const answer = pl.journal?.[0].notes.Work;
assert(answer?.includes(a.origin) && answer.includes(a.entry) && answer.includes(a.job!.title!), answer);
ped.body.y += 8;
run(1080, 160);
for (const r of crew) assert(last.get(r.id)! < 2, r.identity!.name + ' ended ' + last.get(r.id) + ' m from station');
assert(![...w.peds.values()].some(p => p.outside));
assert.equal(c.households.length, homes);
console.log('PASS six physical arrivals, work, hometown conversation and return to both stations');
