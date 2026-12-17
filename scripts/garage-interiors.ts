// Saved placements address rooms by array index. Keep the expected IDs independent
// of the generator, otherwise a reorder on both sides of a reload would pass.
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { SAVE_VERSION } from '../src/server/persist';
import type { SavedThing } from '../src/server/game/items/placements';
import { generateCity } from '../src/shared/world/city';
import { fits } from '../src/shared/placing';
import { loadRoom, saveRoom } from './saveStore';

// Bayhaven #697. Every appended garage interior across the harbor test seeds,
// given as [room, lot, building]. Most homes reuse their original interior.
const appended: Record<number, number[][]> = {
  1337: [[2633,112,38], [2634,117,43], [2635,308,186], [2636,993,780]],
  1338: [[2608,981,776], [2609,3073,2486]],
  1339: [[2689,338,212], [2690,2656,2162]],
  1340: [[2634,779,607]],
  1341: [],
  1342: [[2570,104,37]],
  1343: [[2738,757,571], [2739,1402,1137], [2740,2164,1788]],
  1344: [[2659,542,403], [2660,569,430]],
  1345: [],
  1346: [],
};

function checkRooms(seed: number) {
  const pilot = generateCity(seed, { suburbanLayout: 1 });
  const city = generateCity(seed, { suburbanLayout: 2 });
  for (const [k, before] of pilot.interiors.entries()) {
    const after = city.interiors[k], label = `seed ${seed}, saved room ${k}`;
    assert(after, label);
    assert.equal(after.place.lot, before.place.lot, label);
    assert.equal(after.building, before.building, label);
    assert.equal(after.layout, before.layout, label);
  }
  const homes = city.garageBlocks!.flatMap(c => c.homes);
  const rooms = new Set<number>();
  for (const h of homes) {
    const room = city.interiors[h.room], label = `seed ${seed}, garage lot ${h.lot}, room ${h.room}`;
    assert(!rooms.has(h.room), label);
    rooms.add(h.room);
    assert.equal(room.layout, 'home', label);
    assert.deepEqual(room.place.counter, { x: room.counter.x, y: room.counter.y }, label);
    assert.equal(room.place.lot, h.lot, label);
    assert.equal(city.buildings[room.building].lot, h.lot, label);
  }
  for (const [k, lot, building] of appended[seed]) {
    assert(rooms.has(k), `seed ${seed}, missing saved garage room ${k}`);
    assert.equal(city.interiors[k].place.lot, lot, `seed ${seed}, saved room ${k}`);
    assert.equal(city.interiors[k].building, building, `seed ${seed}, saved room ${k}`);
  }
  return homes.length;
}

const total = Object.keys(appended).reduce((n, seed) => n + checkRooms(Number(seed)), 0);
console.log('Verified garage home interiors across ten seeds:', total);

// Load a pre-versioned save (pilot) and an expanded save. These four pots
// use fixed positions inside their original homes, including both pilot bays.
const owner = 'guest:keeper';
const pots: SavedThing[] = [
  ['pot_plastic',2633,228.75,142.75,0,owner,1,-1],
  ['pot_plastic',2634,303.25,123.25,0,owner,1,-1],
  ['pot_plastic',2635,2088.75,143.75,0,owner,1,-1],
  ['pot_plastic',2636,108.75,618.25,0,owner,1,-1],
];
for (const layout of [1, 2] as const) {
  const code = layout === 1 ? 'PILT' : 'FULL';
  const placed = pots.slice(0, layout * 2), owned = [2,12,6,14].slice(0, placed.length);
  saveRoom(code, { seed: 1337, version: SAVE_VERSION, universe: 'bayhaven', gameMinutes: 540,
    ...(layout === 2 ? { suburbanLayout: 2 } : {}), placed, owners: owned.map(id => [id, owner]),
    profiles: { [owner]: { cash: 5000, garage: [], owned, felonies: {}, deaths: 0 } } });
  for (let pass = 0; pass < 2; pass++) {
    const room = new Room(code, 1337);
    room.stop();
    const city = room.world.city;
    assert.equal(city.suburbanLayout, layout);
    assert.deepEqual(room.placements.save(), placed);
    for (const [i, item] of room.placements.placed.entries()) {
      const lot = appended[1337][i][1];
      assert.equal(city.interiors[item.k].place.lot, lot);
      assert.equal(city.interiors[item.k].place.id, owned[i]);
      assert.equal(room.econ.owners.get(owned[i]), item.owner);
      assert.equal(room.placements.countOn(lot), 1);
      assert(fits(city,item.k,item.i,item.r,item.x,item.y,[]).ok);
    }
    if (!pass) {
      await room.persist();
      assert.equal(loadRoom(code)?.suburbanLayout, layout);
      assert.deepEqual(loadRoom(code)?.placed, placed);
    }
  }
}
console.log('Garage room IDs, ownership and placed items survived load, save and reopen on both layouts.');
