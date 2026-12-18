import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { localEnv } from '../src/server/db/roomStorage';
import { defaultLandscape, generationFor } from '../src/shared/landscape';
import { SERVICES } from '../src/shared/packs';

function check(room: Room) {
  const { census, housing, world: { city } } = room;
  // Scenery can have a walk-in interior. Only the staffed service is open for business.
  const closed = new Set(city.lots.filter(lot => lot.campus !== undefined &&
    SERVICES[lot.campus]?.id === 'speedway' && lot.building && lot.service === undefined).map(lot => lot.id));
  assert.equal(closed.size, 4);
  assert(housing && housing.homes().length && census.residents.length);
  assert(!housing.homes().some(h => closed.has(h.lot)));
  assert(!census.addresses.some(a => closed.has(a.lot) && (a.homes || a.jobs)));
  assert(!census.households.some(h => closed.has(h.lot)));
  assert(!census.residents.some(r => [r.job, r.side].some(j => j && closed.has(j.lot))));
  assert(!census.firms?.some(f => closed.has(f.lot)));
  return census.households.map(h => [h.id, h.lot, h.unit]);
}

// The Gulf seed exhausted the stock of spare apartments at household 962.
const gulf = generationFor(589392602, {}, 'gulf')!;
for (const [code, generation] of [['LOTS', undefined], ['GULF', gulf], ['PREV', {...gulf, version: 7}]] as const) {
  const landscape = {...defaultLandscape(), generation};
  const room = new Room(code, 1337, undefined, 1, 14, false, {...localEnv(code), landscape});
  room.stop();
  assert.equal(room.world.seed, generation?.seed ?? 1337);
  const homes = check(room);
  await room.persist();
  const restored = new Room(code, 1337, undefined, undefined, undefined, true);
  restored.stop();
  assert.equal(restored.world.city.landscape?.generation?.version, generation?.version);
  assert.deepEqual(check(restored), homes);
}
console.log('Classic and Gulf speedway homes, jobs and firms checked before and after reload');
