// Prints generation stats for a seed: `npx tsx scripts/citystats.ts [seed]`
import assert from 'node:assert/strict';
import { doorOf } from '../src/server/game/ai/doors';
import { Heap } from '../src/shared/heap';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { StaticWorld } from '../src/shared/world/collision';
import { circuitSpec, toWorld } from '../src/shared/world/circuit';
import { SERVICES, ZONES } from '../src/shared/packs';
import { CityMap, generateCity } from '../src/shared/world/city';
import { DIR_VEC, type Dir, SIDEWALK_W } from '../src/shared/world/cityTypes';

const seed = Number(process.argv[2] ?? 1337);
const t0 = performance.now();
const c = generateCity(seed);
const ms = performance.now() - t0;
console.log(`seed ${seed}: ${ms.toFixed(0)} ms`);
console.log(`lines ${c.xs.length}x${c.ys.length}, nodes ${c.nodes.length}, segs ${c.segs.length}, bridges ${c.bridges.length}`);
console.log(`blocks ${c.blocks.length}, lots ${c.lots.length}, buildings ${c.buildings.length}, obstacles ${c.obstacles.length}, trees ${c.trees.length}, parking ${c.parking.length}`);
const zoneCount = new Map<string, number>();
for (const b of c.blocks) zoneCount.set(ZONES[b.zone].id, (zoneCount.get(ZONES[b.zone].id) ?? 0) + 1);
console.log('blocks per zone', Object.fromEntries(zoneCount));
const svc = new Map<string, number>();
for (const s of c.services) svc.set(SERVICES[s.spec].id, (svc.get(SERVICES[s.spec].id) ?? 0) + 1);
console.log('services', Object.fromEntries(svc));
console.log('properties', c.properties.length, c.properties.slice(0, 4).map((p) => p.name));
const maxH = Math.max(...c.buildings.map((b) => b.h));
console.log('tallest', maxH.toFixed(1));
// Every building fronts a street or a back alley (world/frontage.ts, alleys.ts): past its lot's front
// edge (and the sidewalk, if any) is road. Not a compound's, which face its yard inside the walls,
// nor a hand-made map's, which carry their own door.
const map = new CityMap(c);
const fronts = (b: (typeof c.buildings)[number]) => {
  const l = c.lots[b.lot], r = l.rect;
  if (l.front === -1) return false;
  const [dx, dy] = DIR_VEC[l.front as Dir];
  const x = dx > 0 ? r.x1 : dx < 0 ? r.x0 : (r.x0 + r.x1) / 2, y = dy > 0 ? r.y1 : dy < 0 ? r.y0 : (r.y0 + r.y1) / 2;
  return [1, SIDEWALK_W + 1.5].some((d) => map.onRoad(x + dx * d, y + dy * d));
};
// Check a continuous chain of pedestrian positions out from each public entrance.
// Prioritise points near the arrival, allowing detours around walls and fences.
const statics = new StaticWorld(c);
type Point = { x: number; y: number };
function publicStreet(x: number, y: number) {
  const road = map.roadUnder(x, y, false);
  return road && !road.alley;
}
function accessible(door: Point, block: number, pit?: Point) {
  const r = c.blocks[block].rect, stride = Math.ceil((r.x1 - r.x0 + 30) * 2);
  const queue = new Heap(), seen = new Set<number>(), points: Point[] = [];
  function visit(x: number, y: number) {
    if (x < r.x0 - 10 || x > r.x1 + 10 || y < r.y0 - 10 || y > r.y1 + 10) return;
    const id = Math.round((y - door.y) * 2) * stride + Math.round((x - door.x) * 2);
    if (seen.has(id)) return;
    seen.add(id);
    if (map.isWater(x, y) || statics.resolveCircle({ x, y }, PED_RADIUS)) return;
    const d = pit ? Math.hypot(x - pit.x, y - pit.y) : Math.min(x - r.x0, r.x1 - x, y - r.y0, r.y1 - y);
    queue.push(points.push({ x, y }) - 1, d);
  }
  visit(door.x, door.y);
  while (queue.size) {
    const { x, y } = points[queue.pop()[0]];
    if (pit ? Math.hypot(x - pit.x, y - pit.y) < 0.4 : map.onRoad(x, y) && publicStreet(x, y)) return true;
    visit(x + 0.5, y); visit(x - 0.5, y); visit(x, y + 0.5); visit(x, y - 0.5);
  }
  return false;
}

// Closed sheds and hangars share the site's public approach. Only exempt the
// lots belonging to a verified site, never a whole zone or an unrelated campus.
const special = new Set<number>();
function entrance(lot: number, layouts: string[], pit?: Point) {
  const i = c.interiors.find(i => i.place.lot === lot && layouts.includes(i.layout));
  assert(i, `seed ${seed}: missing public entrance on lot ${lot}`);
  const gap = doorOf({ city: c }, i);
  const along = (d: number) => ({ x: gap.x + gap.fx * d, y: gap.y + gap.fy * d });
  for (let d = -1; d <= 1; d += 0.25) {
    const p = along(d);
    assert(!map.isWater(p.x, p.y) && !statics.resolveCircle(p, PED_RADIUS), `seed ${seed}: blocked ${i.layout} doorway`);
  }
  assert(accessible(along(1), c.lots[lot].block, pit), `seed ${seed}: unreachable ${i.layout} on lot ${lot}`);
  console.log(i.layout, 'accessible from', pit ? 'pit road' : 'street');
}
if (!c.authored) {
  for (const a of c.airports ?? []) {
    entrance(a.terminal, ['terminal']);
    for (const l of c.lots) if (l.block === a.block && l.airport) special.add(l.id);
  }
  for (const site of c.sites ?? []) {
    entrance(site.lot, ['sale', 'plant']);
    special.add(site.lot);
  }
  for (const site of c.circuits ?? []) {
    const { office, oval, pit } = circuitSpec(site);
    const [x, y] = toWorld(site, office.at[0], oval.radius - oval.width / 2 - pit.offset - pit.width / 2);
    entrance(site.lot, ['race_office'], { x, y });
    for (const l of c.lots) if (l.block === c.lots[site.lot].block && l.campus === site.service) special.add(l.id);
  }
}
const landlocked = c.authored ? [] : c.buildings.filter(b => !special.has(b.lot) && !fronts(b) && ZONES[c.blocks[c.lots[b.lot].block].zone].layout !== 'compound');
const alleys = c.segs.filter(s => s.alley).length, onAlleys = c.buildings.filter(b => c.lots[b.lot].alley).length;
console.log(`back alleys ${alleys} segs, ${onAlleys} buildings facing one`);
console.log('Ordinary buildings without street or alley frontage:', landlocked.length);
assert.deepEqual(landlocked.map(b => b.lot), [], `seed ${seed}: lots without frontage`);
