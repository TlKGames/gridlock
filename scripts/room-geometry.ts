// The compact server layout must give the predictor exactly the same walls,
// doors and obstacles, including upstairs. Deliberately visit every cold box.
import assert from 'node:assert/strict';
import { CityMap, generateCity } from '../src/shared/world/city';
import { neighbours, roofDoors } from '../src/shared/world/roofDoors';
import { massesFor } from '../src/shared/world/massing';
import { StaticWorld } from '../src/shared/world/collision';
import { compactFloors } from '../src/server/game/compactFloors';

const city = generateCity(1337);
const regular = new StaticWorld(city);
const map = new CityMap(city);
const packed = new StaticWorld(city, true, map);
assert.equal(packed.launchMap, map);
assert.notEqual(packed.doors.swing, regular.doors.swing);
assert.deepEqual(packed.doors.list, regular.doors.list);
assert.equal(roofDoors(city), roofDoors(city));
for (const { bi } of roofDoors(city)) {
  const r = city.buildings[bi].rect;
  const expected = [];
  for (let i = 0; i < city.buildings.length; i++) {
    const b = city.buildings[i];
    if (i === bi || b.rect.x1 < r.x0 - 3 || b.rect.x0 > r.x1 + 3 ||
        b.rect.y1 < r.y0 - 3 || b.rect.y0 > r.y1 + 3) continue;
    expected.push(...massesFor(b, city.seed, i));
  }
  assert.deepEqual(neighbours(city, bi, r), expected, 'roof neighbours match a full scan in building order');
}
const old = city.interiors.flatMap(i => i.floors);
compactFloors(city);
const floors = city.interiors.flatMap(i => i.floors);
assert.ok(floors.length > 0 && floors.some((f, i) => f !== old[i]));
assert.equal(floors.length, old.length);
for (const [i, floor] of floors.entries()) {
  assert.deepEqual(floor.walls, old[i].walls);
  assert.deepEqual(floor.props, old[i].props);
  assert.equal(floor.props, floor.props);
  assert.equal(floor.walls, floor.walls);
}
assert.deepEqual(packed.boxes, regular.boxes);
assert.deepEqual(packed.circles, regular.circles);
console.log(`PASS ${floors.length} upper floors and ${regular.boxes.length} collision boxes match the client`);
