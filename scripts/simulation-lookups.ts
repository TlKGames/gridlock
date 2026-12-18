// Check query work counts as well as outputs. Wall-clock timings depend on host load.
import assert from 'node:assert/strict';
import { generationFor } from '../src/shared/landscape';
import { CityMap, generateCity } from '../src/shared/world/city';
import { DoorWorld } from '../src/shared/world/doorState';
import { Doorways } from '../src/server/game/systems/doorways';
import { LEVEL_BAND, WAY0 } from '../src/shared/world/levels';
import { SpatialHash } from '../src/server/game/spatial';
import type { World } from '../src/server/game/world';

const seed = 683927;
const city = generateCity(seed, { landscape: { elevation: 100, coast: 100, river: 100,
  generation: { ...generationFor(seed, { rail: 'On' }, 'mountains')!, version: 7 } } });
const map = new CityMap(city);
const junction = map.nearestNode.bind(map);
let searches = 0;
map.nearestNode = (x, y) => { searches++; return junction(x,y); };
const diagonal = city.segs.find(s => s.ux !== undefined)!;
const x = (diagonal.x0 + diagonal.x1) / 2, y = (diagonal.y0 + diagonal.y1) / 2;
const first = map.nearestSegment(x, y);
const expected = { ...first };
first.d = -1; // A caller must never be able to mutate the cached answer.
for (let i = 0; i < 1000; i++) assert.deepEqual(map.nearestSegment(x, y), expected);
assert.equal(searches, 1);
const fresh = new CityMap(city);
// Nearby points in the same slot, deliberate hash collisions and upper floors.
for (const dx of [0.0001, 256, 0, LEVEL_BAND, -1, 0]) {
  assert.deepEqual(map.nearestSegment(x + dx, y), fresh.nearestSegment(x + dx, y));
}
for (let i = 0; i < 3000; i++) {
  const a = (i * 31.7) % 2900, b = (i * 53.13) % 2048;
  if (!map.isWater(a, b)) assert.equal(map.onDryRoad(a,b), map.onRoad(a,b));
}

const list = Array.from({length: 36000}, (_, id) => ({
  id, k: 0, f: 0, x: id === 0 ? 7.99 : id === 1 ? 4096.1 : 50, y: 8.1,
  ux: 0, uy: 1, half: 1, thick: .1, h: 2, z: 0, leaves: 1 as const,
  street: true, locked: false, sliding: id === 5, roof: id === 6,
}));
const doors = new DoorWorld(list);
const fixture = { time: 0, statics: { doors } };
const system = new Doorways(fixture as unknown as World);
doors.open(6, 1);
doors.open(5, -1);
doors.open(2, 1);
doors.open(2, -1);
for (const x of [8.1, 4095.9]) doors.ahead({x,y:7.99,vx:0,vy:0}, .35, true);
assert.deepEqual([...doors.openIds].sort(), [0,1,2,5,6]);
assert.deepEqual(doors.encode().map(n => n >> 1), [0,1,2,5,6]);
fixture.time = 1.2;
system.update();
assert.deepEqual(doors.encode().map(n => n >> 1), [0,1,2,5]);
fixture.time = 2;
system.update();
assert.deepEqual(doors.encode(), [10]);
doors.mirror([7, 2]);
assert.deepEqual(doors.encode(), [2, 7]);
doors.open(9, 1);
doors.mirror([]);
assert.deepEqual(doors.encode(), [19]);
doors.clock++;
doors.mirror([]);
assert.equal(doors.openIds.size, 0);

const hash = new SpatialHash<{id:number}>();
for (const centre of [40, WAY0 * LEVEL_BAND, -750, 4096, 40]) {
  hash.clear();
  for (const id of [7, 1, 4]) hash.insert({id}, centre, 40);
  for (const at of [40, WAY0 * LEVEL_BAND, -750, 4096]) {
    const seen: number[] = [];
    hash.query(at, 40, 1, e => seen.push(e.id));
    assert.deepEqual(seen, at === centre ? [7, 1, 4] : []);
  }
}
console.log('Repeated road queries, dry paths, automatic door closure, prediction and spatial rebuilds passed.');
