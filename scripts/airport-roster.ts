import assert from 'node:assert/strict';
import { RULES } from '../src/shared/packs';
import { Room } from '../src/server/room';
import { ServiceRoster } from '../src/server/game/serviceRoster';
import { airportPosts } from '../src/server/game/airportRoster';
import { openJobSlots } from '../src/server/game/census';
import { inspectBuilding, inspectEntity } from '../src/server/game/inspection';
import { StationFleet } from '../src/server/game/systems/stationFleet';

const room = new Room('AIRP', RULES.citySeed);
room.stop();
const w = room.world, city = w.city, ap = city.airports![0], staff = w.services!;
const list = (s: ServiceRoster) => [...s.posts.values()].filter(p => p.key.startsWith('airport/'));
const jobs = list(staff);
const ids = (s: ServiceRoster) => list(s).map(p => [p.lot, p.key, ...p.staff.map(r => r?.id)]);
const counts = { airport_screener: 4, gate_agent: 5, ramp_agent: 5, air_traffic_controller: 1, aircraft_mechanic: 2 };
for (const [role, count] of Object.entries(counts)) assert.equal(jobs.filter(j => j.profession === role).length, count, role);
const people = new Set<number>();
for (const spot of staff.airport) {
  const post = staff.posts.get(spot.lot + '/' + spot.duty)!;
  assert(!w.statics.resolveCircle({ x: spot.x, y: spot.y }, 0.4, 0, false), spot.duty + ' obstructed');
  assert.deepEqual(post.starts, [360, 840, 1320]);
  post.staff.forEach((r, i) => {
    assert(r?.identity?.name && r.job && room.census.households[r.household - 1]);
    assert(!people.has(r.id));
    people.add(r.id);
    assert.equal(r.job.post, post.key);
    assert.equal(r.job.lot, post.lot);
    assert.equal(r.job.start, post.starts[i]);
    assert.equal(r.job.duration, 480);
    assert.equal(r.profession, post.profession);
    assert(!r.job.firm, 'airport employees must not work for the terminal bar');
  });
  for (const [minute, slot] of [[1319, 1], [1320, 2], [0, 2], [359, 2], [360, 0], [839, 0], [840, 1]]) {
    w.gameMinutes = minute;
    assert.equal(staff.current(post)?.id, post.staff[slot]!.id);
  }
}
assert.equal(people.size, 51);
const capacity = (r: Room) => r.census.addresses.filter(a => a.airportShifts).map(a => [a.lot, a.jobs, a.airportShifts]);
const ordinary = (r: Room) => openJobSlots(r.census).filter(id => city.lots[id].airport);
const openings = ordinary(room);
room.persist();
const reopened = new Room('AIRP', RULES.citySeed);
reopened.stop();
assert.deepEqual(capacity(reopened), capacity(room));
assert.deepEqual(ids(reopened.world.services!), ids(staff));
console.log('PASS 17 clear posts, 51 distinct resident assignments, all boundaries and reload');

// Stage arrivals at the workplace to isolate shift relief from commute time.
const observer = room.join('Observer', { send() {}, close() {} });
room.stop();
if (typeof observer === 'string') throw Error(observer);
const gate = jobs.find(j => j.profession === 'gate_agent')!;
const spot = staff.airport.find(p => p.duty === gate.key)!;
Object.assign(w.peds.get(observer.pid)!.body, { x: spot.x, y: spot.y });
const building = inspectBuilding(w, room.census, ap.terminal, w.peds.get(observer.pid)!, () => undefined)!;
assert.equal(Object.fromEntries(building.rows)['Airport shifts'], '42 of 42 filled');
const onDuty = () => [...w.peds.values()].filter(p => p.duty === gate.key);
w.gameMinutes = 1319;
gate.staff[1]!.occupiedLot = gate.lot;
room['pop']['fixedSpawns']();
assert.equal(onDuty().length, 0, 'wait while a visitor occupies the desk');
w.peds.get(observer.pid)!.body.y += 2;
for (const [minute, slot] of [[1319, 1], [1320, 2], [0, 2], [360, 0]]) {
  w.gameMinutes = minute;
  const r = gate.staff[slot]!;
  r.occupiedLot = gate.lot;
  for (let i = 0; i < 3; i++) room['pop']['fixedSpawns']();
  const live = onDuty();
  assert.equal(live.length, 1, 'gate at minute ' + minute);
  assert.equal(live[0].resident?.id, r.id);
  assert(Object.fromEntries(inspectEntity(w, room.census, live[0].id)!.rows).Job.includes(gate.title));
}
console.log('PASS visible night handoff, midnight continuity and morning relief');

// A vacancy survives reload until the regular hiring review.
const lost = list(reopened.world.services!).find(p => p.profession === 'aircraft_mechanic')!;
const absent = lost.staff[0]!;
absent.job = null;
reopened.persist();
const retry = new Room('AIRP', RULES.citySeed);
retry.stop();
const roster = retry.world.services!, vacancy = roster.posts.get(lost.lot + '/' + lost.key)!;
retry.world.gameMinutes = 360;
assert(!roster.current(vacancy));
assert.deepEqual(ordinary(retry), openings, 'vacant specialist shift is not a generic opening');
new StationFleet(retry.world, roster).update();
assert(roster.current(vacancy)?.job?.post === lost.key);
assert.equal(new Set(list(roster).flatMap(p => p.staff.map(r => r!.id))).size, 51);
console.log('PASS saved vacancy and normal crew replacement');

const shortened = { ...city, airports: [{ ...ap, stands: ap.stands.filter(s => s.n !== 2) }] };
assert.deepEqual(airportPosts(shortened).map(p => p.duty), staff.airport.map(p => p.duty).filter(k => !/\/(gate_agent|ramp_agent)\/2$/.test(k)));
assert.equal(airportPosts({ ...city, airports: [{ ...ap, tower: -1 }] }).length, 16);
assert.equal(airportPosts({ ...city, airports: [] }).length, 0);
const fixture = retry.world;
const original = fixture.city.interiors;
fixture.city.interiors = original.filter(i => i.place.lot !== ap.terminal);
const stripped = new ServiceRoster(fixture, retry.census, true);
assert.equal(list(stripped).length, 0);
assert.deepEqual(capacity(retry), []);
assert.deepEqual(ordinary(retry), openings, 'closing airport posts creates no phantom vacancies');
assert(!retry.census.residents.some(r => r.job?.post?.startsWith('airport/')));
console.log('PASS removed stand, tower and terminal, including saved assignments');

// Restore the buildings with the saved census still lacking any airport assignments.
fixture.city.interiors = original;
retry.persist();
const upgraded = new Room('AIRP', RULES.citySeed);
upgraded.stop();
const hires = list(upgraded.world.services!).flatMap(post => post.staff);
assert.equal(hires.length, 51);
assert(hires.every(r => r?.identity?.name && r.job?.post?.startsWith('airport/')));
assert.deepEqual(capacity(upgraded), capacity(room));
console.log('PASS pre-roster save gets all named airport workers before the first tick');
