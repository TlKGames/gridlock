import assert from 'node:assert/strict';
import { DISTRICTS, FACTIONS, GANG_CALLERS, GANGS, MISSIONS, PEDS, RESPECT, ZONES, hostile } from '../src/shared/packs';
import { CityMap, generateCity } from '../src/shared/world/city';
import { gangSpots } from '../src/shared/world/gangSpots';
import { gangMember, pedPool, turfDistrict, turfGang, turfOf } from '../src/shared/world/gangTurf';
import { sanitizeCharacter } from '../src/server/characters';
import { Room } from '../src/server/room';
import { Missions } from '../src/server/game/missions/engine';

const respect = { v22: 47, d9: -12, oro7: 61 };
const met = ['nico', 'lupe', 'declan', 'danny', 'eleni', 'game:v22', 'invite:d9'];
const saved = sanitizeCharacter({ universe: 'bayhaven', id: 'legacy', name: 'Tester', respect, met });
assert.deepEqual(saved?.respect, respect);
assert.deepEqual(saved?.met, met);
const crews = FACTIONS.filter(f => f.gang);
assert.deepEqual(GANGS, ['v22', 'd9', 'oro7']);
assert.deepEqual(GANG_CALLERS, { v22: ['nico', 'lupe'], d9: ['declan', 'danny'], oro7: ['eleni'] });
assert.equal(new Set(crews.map(f => f.brand?.symbol)).size, 4);
assert.equal(new Set(crews.map(f => f.color)).size, 4);
for (const f of crews) {
  assert.equal(PEDS[gangMember(f.id)].faction, f.id);
  assert(f.street && f.brand);
  for (const other of crews) assert.equal(hostile(f.id, other.id), f !== other);
  assert(!hostile(f.id, 'civ'));
}
const district = (name: string) => DISTRICTS.findIndex(d => d.name === name);
const changes = new Set<string>();
for (const seed of [1337, 1338, 4242, 7]) {
  const city = generateCity(seed), map = new CityMap(city);
  const owner = (i: number) => turfGang(city, i);
  const claims = crews.map(f => turfOf(city, f.id));
  assert.deepEqual(claims, crews.map(f => turfOf({ seed, blocks: [...city.blocks].reverse() }, f.id)));
  assert.equal(new Set(claims.flat()).size, 6);
  assert.equal(owner(district('San Isidro')), 'v22');
  for (const name of ['The Pits', 'Ashgrove']) assert.equal(owner(district(name)), 'd9');
  assert.deepEqual(turfOf(city, 'oro7').map(i => DISTRICTS[i].zone), ['downtown', 'docks']);
  assert.equal(DISTRICTS[turfOf(city, 'bhs')[0]].zone, 'suburbs');
  assert.equal(owner(-1), null);
  changes.add(JSON.stringify(claims.slice(2)));
  for (const b of city.blocks) {
    const d = b.reserve === undefined && b.campus === undefined ? b.district : -1;
    assert.equal(turfDistrict(b), d);
    const id = owner(d), r = b.rect;
    assert.equal(map.turfDistrictAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2), d);
    const pool = pedPool(city, b.zone, d);
    if (id) assert.equal(pool.at(-1)?.id, PEDS[gangMember(id)].id);
    else assert.equal(pool, ZONES[b.zone].peds);
  }
  const { booths } = gangSpots(city);
  assert.equal(booths.length, GANGS.length * RESPECT.phonesPerGang);
  for (const b of booths) {
    assert(GANGS.includes(b.gang));
    assert.equal(owner(map.districtAt(b.x, b.y)), b.gang);
    assert.equal(owner(map.turfDistrictAt(b.x, b.y)), b.gang);
  }
  for (const t of city.tables) if (t.gang) {
    const pos = city.interiors[t.interior!].place;
    assert.equal(owner(map.turfDistrictAt(pos.x, pos.y)), t.gang);
    assert(GANGS.includes(t.gang));
  }
  console.log(seed, claims.map(group => group.map(i => DISTRICTS[i].name).join('/')).join(', '), booths.length, 'phones');
}
assert(changes.size > 1);
const room = new Room('TURF', 1337);
room.stop();
const w = room.world;
const pl = room.join('Tester', { send() {}, close() {} });
room.stop();
if (typeof pl === 'string') throw new Error(pl);
const without = (...zones: string[]) => ({ ...w.city, blocks: w.city.blocks.filter(b => !zones.includes(ZONES[b.zone].id)) });
const reduced = without('barrio', 'projects', 'downtown', 'midtown');
const jobs = new Missions(Object.assign(Object.create(w), { city: reduced }));
assert.deepEqual(jobs.jobsFrom('bhs'), []);
for (const gang of GANGS) {
  const booth = jobs.booths.find(b => b.gang === gang)!;
  assert(booth && jobs.jobsFrom(gang).length);
  assert.equal(turfGang(reduced, w.map.districtAt(booth.x, booth.y)), gang);
  const body = w.peds.get(pl.pid)!.body;
  body.x = booth.x; body.y = booth.y;
  assert.equal(jobs.answer(pl, booth.id), null);
  assert.equal(pl.mission?.giver, gang);
  jobs.drop(pl);
}
for (const [id, giver] of Object.entries({ v22_wheels: 'v22', d9_haul: 'd9', d9_cop_car: 'd9', oro7_limo: 'oro7' })) {
  assert.equal(MISSIONS.find(m => m.id === id)?.giver, giver);
}
const tiny = without('barrio', 'projects', 'downtown', 'midtown', 'docks', 'residential', 'commercial', 'suburbs', 'trailers');
assert.equal(gangSpots(tiny).booths.length, 0);
const isolated = new Missions(Object.assign(Object.create(w), { city: tiny }));
assert(!isolated.jobsFrom('v22').some(i => MISSIONS[i].kind === 'frenzy'));
assert.equal(turfGang(w.city, district('San Isidro')), 'v22');
console.log('Fallback payphones started all three jobs. Original city unchanged. No booths without eligible turf.');
