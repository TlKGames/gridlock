import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import type { CampLife } from '../src/server/game/campLife';
import { CAMPS, RULES } from '../src/shared/packs';
import type { S2C } from '../src/shared/protocol';
import { SNOW_STEP_IN } from '../src/shared/sim/snow';
import { campBed } from '../src/shared/world/campProps';
import { settled } from './saveStore';

function open() {
  const room = new Room('IGLO', RULES.citySeed);
  room.stop();
  const life = (room as unknown as { pop: { camps: CampLife } }).pop.camps;
  const w = room.world, camp = w.city.camps![0], census = room.census;
  const messages: S2C[] = [];
  const player = room.join('Watcher', { send(s) { messages.push(JSON.parse(s)); }, close() {} });
  room.stop();
  if (typeof player === 'string') throw Error(player);
  const updates = () => messages.filter(m => m.t === 'campRecovery');
  const depth = (inches: number) => { w.snow.ground = inches / SNOW_STEP_IN; life.update(); };
  const save = async () => { await room.leave(player); await room.persist(); await settled(); };
  const residents = life.residents().filter(r => census.households[r.household - 1].lot === camp.lot);
  return { life, w, camp, census, updates, depth, save, residents };
}

const a = open(), { w, camp, life } = a;
w.gameMinutes = 23 * 60 + 30;
const tents = camp.props.filter(p => CAMPS[camp.kind].props![p.p].igloo);
const person = a.residents.find(r => tents.some(p => p.spot === a.census.households[r.household - 1].unit - 1))!;
assert(person);
life.keep(camp.mouth.x, camp.mouth.y);
const ped = [...w.peds.values()].find(p => p.resident === person)!;
assert(ped);
const before = a.residents.map(r => life.rest(r));
const free = life.freeSpots(0, 0);
const beds = camp.spots.map(s => campBed(camp, s));
for (const inches of [0, 6, 10, 11.99]) a.depth(inches);
assert.equal(a.updates().length, 1);
a.depth(12);
assert(tents.every(p => p.igloo));
assert(ped.ai!.post?.doing?.includes('igloo'));
assert.equal(ped.ai!.post?.pose, 'lie');
assert.deepEqual(camp.spots.map(s => campBed(camp, s)), beds);
assert.deepEqual(life.freeSpots(0, 0), free);
for (const c of w.city.camps!) for (const p of c.props) {
  assert.equal(p.igloo === true, !!CAMPS[c.kind].props![p.p].igloo);
  if (!p.igloo) continue;
  assert(w.statics.resolveCircle({ x: p.x, y: p.y }, 0.3));
  const s = c.spots[p.spot!], q = c.way[s.join];
  for (let i = 0; i <= 20; i++) {
    assert(!w.statics.resolveCircle({ x: s.x + (q.x - s.x) * i / 20, y: s.y + (q.y - s.y) * i / 20 }, 0.35));
  }
}
for (let k = 0; k < 30; k++) for (const inches of [11.99, 12.01, 6.01, 9]) a.depth(inches);
assert.equal(a.updates().length, 2);
await a.save();

const b = open();
assert.equal(b.updates()[0].winter, true);
assert.equal(b.w.snow.ground * SNOW_STEP_IN, 9);
b.depth(6);
assert(!b.camp.props.some(p => p.igloo));
assert.deepEqual(b.residents.map(r => b.life.rest(r)), before);
for (const inches of [6.1, 5.9, 11.99, 9]) b.depth(inches);
assert.equal(b.updates().length, 2);
await b.save();

const c = open();
assert.equal(c.updates()[0].winter, false);
c.w.gameDay = c.census.campRecovery!.nextDay;
c.w.gameMinutes = 540;
c.depth(14);
assert.equal(c.updates().length, 2);
assert.equal(c.updates()[1].lot, c.camp.lot);
assert(c.updates()[1].winter);
for (const n of [5, 13, 9]) c.depth(n);
assert(c.camp.props.filter(p => p.spot !== undefined).every(p => p.cleared && !p.igloo));
assert(c.residents.every(r => !c.life.rest(r)));
c.w.gameDay++;
c.depth(9);
await c.save();

const d = open();
assert.deepEqual(d.updates()[0], c.life.recovery.message());
for (let day = 1; day <= 3; day++) {
  d.w.gameDay = c.w.gameDay + day - 1;
  const n = Math.floor(d.camp.spots.length * day / 3);
  for (const inches of [6, 12]) {
    d.depth(inches);
    for (const p of d.camp.props) if (p.spot !== undefined) {
      assert.equal(p.cleared, p.spot >= n);
      assert.equal(p.igloo, p.spot < n && inches === 12 && !!CAMPS[d.camp.kind].props![p.p].igloo);
    }
    for (const r of d.residents) assert.equal(!!d.life.rest(r), d.census.households[r.household - 1].unit <= n);
  }
}
assert.deepEqual(d.residents.map(r => r.id), a.residents.map(r => r.id));
console.log('Winter camps passed, including occupied beds, access paths, three reloads and a sweep during snowfall.');
