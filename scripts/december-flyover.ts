import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { calendarDayOf } from '../src/shared/calendar';
import { WEAPONS } from '../src/shared/packs';
import { flightPath } from '../src/server/game/systems/flyover';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { damageVehicle } from '../src/server/game/combat/damage';
import { hitscan } from '../src/server/game/combat/ranged';

const room = new Room('XMAS', 1337, 'free'), w = room.world, f = w.flyover;
function join(name: string) {
  const pl = room.join(name, { send() {}, close() {} });
  if (typeof pl === 'string') throw Error(pl);
  room.stop();
  return pl;
}
const a = join('First');
const day = calendarDayOf(2026, 12, 1, w.calendar);
function at(d: number, minutes: number) {
  w.calendarShift = d - w.gameDay;
  w.gameMinutes = minutes;
  f.update(w);
  w.rebuildHashes();
}
function snap(pl: typeof a) {
  const m = buildSnapshot(w, pl);
  assert(m.t === 's');
  return m;
}
const fleet = () => [...w.vehicles.values()].filter(v => v.flightSlot !== undefined);
const aircraft = (slot: number) => fleet().find(v => v.flightSlot === slot)!;
const parcels = () => [...w.pickups.values()].filter(p => p.gift);
function empty() {
  assert.equal(fleet().length, 0);
  assert.equal(parcels().length, 0);
  assert.equal(snap(a).flyover, undefined);
}
at(day - 1, 1220);
empty();
at(day, 1199);
empty();
at(day, 1200);
const sleigh = aircraft(0);
assert.equal(sleigh.spec.id, 'nicky_sleigh');
assert.equal(aircraft(1).spec.id, 'heli_police');
assert.equal(fleet().length, 2);
const start = { ...sleigh.body };
for (let i = 0; i < 5; i++) room.tick();
assert.notEqual(start.x, sleigh.body.x);
assert.equal(aircraft(0), sleigh);
for (let i = 0; i < 180; i++) {
  const p = flightPath(w.city, i);
  assert(p.x > w.city.xs[0].pos && p.x < w.city.xs.at(-1)!.pos);
  assert(p.y > w.city.ys[0].pos && p.y < w.city.ys.at(-1)!.pos);
}
at(day, 1250);
assert.equal(fleet().length, 3);
at(day, 1300);
const b = join('Late');
assert.deepEqual(snap(a).flyover, snap(b).flyover);
assert.equal(snap(b).flyover?.count, 3);
assert.equal(fleet().length, 4);
assert(parcels().length > 0);
const gift = parcels()[0];
Object.assign(w.peds.get(a.pid)!.body, { x: gift.x, y: gift.y });
w.rebuildHashes();
const row = snap(a).e.find(e => e[0] === gift.id)!;
assert.equal(row[6], gift.gift!.start);
assert(row[9] >= 45);
const cash = a.cash;
room.econ.update();
assert(w.pickups.has(gift.id), 'cannot collect midair');
w.time += 3.1;
room.econ.update();
assert(!w.pickups.has(gift.id));
assert.equal(a.cash, cash + gift.value);
room.econ.update();
assert.equal(a.cash, cash + gift.value, 'one collection per parcel');
for (const pl of [a, b]) {
  const p = w.peds.get(pl.pid)!;
  Object.assign(p.body, { x: sleigh.body.x - 12, y: sleigh.body.y + (pl === a ? 0 : 10), alt: sleigh.body.alt });
  w.rebuildHashes();
  const m = snap(pl);
  for (const v of fleet()) assert(m.e.some(row => row[0] === v.id) || m.k.includes(v.id));
}
// Use the regular finite weapons trace, not just the outcome handler.
const gun = WEAPONS.findIndex(g => g.range > 60 && g.damage > 0 && g.vehicleMul > 0);
const shooter = w.peds.get(a.pid)!, hp = sleigh.hp;
hitscan(w, shooter, shooter.body.x, shooter.body.y, sleigh.body.alt + 1, 0, WEAPONS[gun], gun, 0);
assert(sleigh.hp < hp);
const police = aircraft(1);
damageVehicle(w, sleigh, 10000, a.pid);
damageVehicle(w, police, 10000, b.pid);
assert.equal(f.save()?.result, 'down');
const resolved = f.save()!;
assert.equal(resolved.hp[0], 0);
assert.equal(fleet().length, 0);
at(day, 1310);
assert.equal(fleet().length, 0);
room.leave(b);
at(day + 1, 480);
const back = join('Late');
empty();
assert.equal(snap(back).flyover, undefined);
at(day + 1, 1201);
const lead = aircraft(0), chaser = aircraft(1);
damageVehicle(w, chaser, 10000, back.pid);
damageVehicle(w, lead, 10000, a.pid);
assert.equal(f.save()?.result, 'escaped');
assert.equal(parcels().filter(p => p.value === 250).length, 1);
assert.equal(fleet().length, 0);
at(day + 1, 1380);
empty();
at(day + 2, 1200);
at(day + 2, 1320);
assert.equal(fleet().length, 4);
damageVehicle(w, aircraft(2), 10000, a.pid);
const saved = f.save()!;
at(day + 3, 600);
empty();
const other = new Room('BACK', 1337, 'free');
other.stop();
other.world.calendarShift = day + 2 - other.world.gameDay;
other.world.gameMinutes = 1320;
other.world.flyover.restore(other.world, saved);
assert.deepEqual(other.world.flyover.save(), saved);
assert.equal(other.world.flyover.mark()?.count, 2);
other.world.gameMinutes = 1371;
other.world.flyover.update(other.world);
assert.equal(other.world.flyover.save()?.result, 'escaped');
other.world.gameMinutes = 1380;
other.world.flyover.update(other.world);
assert(!other.world.flyover.mark() && ![...other.world.pickups.values()].some(p => p.gift));
console.log('PASS December chase, late join, weapon hit, both outcome orders, save recovery and cleanup');
