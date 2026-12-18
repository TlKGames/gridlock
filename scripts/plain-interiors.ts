// Every plain building on a street has a ground floor you can walk into (world/genericInteriors.ts):
// houses and apartments are homes in the census, offices and workshops are workplaces, the door is open,
// there's floor inside, and added districts can append places without moving earlier rooms.
import assert from 'node:assert/strict';
import { RULES } from '../src/shared/packs';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { DIR_VEC } from '../src/shared/world/cityTypes';
import { plainLayout } from '../src/shared/world/buildingUse';
import { closedCircuitLot } from '../src/server/game/circuitAddresses';
import { World } from '../src/server/game/world';
import { createCensus } from '../src/server/game/census';
import { roomAt } from '../src/server/game/ai/doors';

const cpuStart = process.threadCpuUsage?.();
const t0 = performance.now();
const w = new World(RULES.citySeed);
const ms = performance.now() - t0;
// Keep the wall-clock gate. Report work on the building thread separately on shared runners.
if (cpuStart) {
  const cpu = process.threadCpuUsage(cpuStart);
  console.log('World build (ms)', { elapsed: Math.round(ms), threadCPU: Math.round((cpu.user + cpu.system) / 1000) });
}
const { city } = w;
const census = createCensus(city, RULES.citySeed);
const homes = new Map<number, number>();
for (const a of census.addresses) homes.set(a.lot, (homes.get(a.lot) ?? 0) + a.homes);

const generic = city.interiors.filter((i) => i.generic);
// A farm has one residential address and separate stalls and sheds on the same lot.
const residential = new Set(generic.filter(i => i.layout === 'home' || i.layout === 'flats').map(i => i.place.lot));
assert(city.interiors.every(i => i.building < 0 || city.buildings[i.building]?.lot === i.place.lot), 'interior building indexes agree');
assert(generic.length > 1000, `plain interiors: ${generic.length}`);

const inside = new Set(city.interiors.map((i) => i.building));
let streetPlain = 0;
city.buildings.forEach((b, bi) => {
  const lot = city.lots[b.lot];
  if (lot.front < 0 || b.obb || lot.building !== b || !plainLayout(city.seed, lot, b)) return;
  if (closedCircuitLot(city, lot.id)) assert(inside.has(bi), 'speedway public entrance');
  streetPlain++;
  if (!inside.has(bi)) {
    const r = b.rect;
    // Only a building too small for a room is left solid.
    assert(r.x1 - r.x0 < 7.5 || r.y1 - r.y0 < 6.5, `building ${bi} on lot ${lot.id} has no interior`);
  }
});
assert(generic.length / streetPlain > 0.9, `${generic.length} of ${streetPlain} street-facing plain buildings`);

const by: Record<string, number> = {};
for (const i of generic) {
  by[i.layout] = (by[i.layout] ?? 0) + 1;
  const lot = city.lots[i.place.lot];
  // The census agrees with the floor plan.
  const lives = (homes.get(lot.id) ?? 0) > 0;
  assert.equal(lives, residential.has(lot.id), `lot ${lot.id} (${i.layout}) homes ${homes.get(lot.id)}`);
  // The door is open: the gap in the front wall and a step inside are clear, and you can see in.
  const [fx, fy] = DIR_VEC[city.buildings[i.building].front ?? lot.front];
  const gap = { x: i.place.x - fx * 0.9, y: i.place.y - fy * 0.9 };
  const step = { x: gap.x - fx * 1.5, y: gap.y - fy * 1.5 };
  assert(!w.statics.resolveCircle({ ...gap }, PED_RADIUS), `door of lot ${lot.id} blocked`);
  assert(!w.statics.resolveCircle({ ...step }, PED_RADIUS), `just inside lot ${lot.id} blocked`);
  // A shut street door hides the room (world/doors.ts); opened, you see in.
  let door = -1;
  w.statics.doors.near(gap.x, gap.y, 1.2, (d) => { if (d.street && d.k === w.city.interiors.indexOf(i)) door = d.id; });
  assert(door >= 0, `lot ${lot.id} has a street door`);
  w.statics.doors.open(door, 1);
  assert(!w.statics.raycast(i.place.x, i.place.y, step.x, step.y, 1.4), `can't see into lot ${lot.id}`);
  w.statics.doors.shut(door);
  assert.equal(roomAt(w, step.x, step.y), i, `lot ${lot.id}: a step in is in its room`);
  assert.equal(roomAt(w, i.place.x, i.place.y), undefined, `lot ${lot.id}: the doorstep is outside`);
  assert(i.props.length > 0 && i.walls.length >= 4, `lot ${lot.id} is furnished`);
}
for (const layout of ['home', 'flats', 'office', 'workshop']) assert(by[layout] > 50, `${layout}: ${by[layout]}`);
assert(ms < 1500, `world built in ${ms.toFixed(0)} ms`);

console.log(`${generic.length} plain interiors (${Object.entries(by).map(([k, n]) => `${n} ${k}`).join(', ')}) in a ${ms.toFixed(0)} ms build; doors open, census agrees passed.`);
