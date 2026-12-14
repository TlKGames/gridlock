import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RULES, SERVICES, ZONES } from '../src/shared/packs';
import { removePed, removeVehicle } from '../src/server/game/factory';
import { deterministic } from '../src/server/game/determinism';
import { Dispatch } from '../src/server/game/systems/dispatch';
import { doors, keepRovers, nearbyDoors, outsideRoverArea, stepOf } from '../src/server/game/systems/rovers';
import { orderRover, runOrders } from '../src/server/game/systems/roverOrders';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-east-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
deterministic();
const room = new Room('EAST', RULES.citySeed);
const pl = room.join('Driver', { send() {}, close() {} });
room.stop();
if (typeof pl === 'string') throw new Error(pl);
const w = room.world, me = w.peds.get(pl.pid)!, c = w.city;
// Compare both delivery radii with a full scan, including cell edges.
const allDoors = doors(c).map(lot => ({ lot, ...stepOf(lot) }));
for (let x = 0; x <= 2560; x += 160) for (let y = 0; y <= 2080; y += 160) {
  for (const radius of [80, 160]) {
    const inRange = (d: typeof allDoors[number]) => Math.hypot(d.x - x, d.y - y) <= radius;
    assert.deepEqual(nearbyDoors(c, x, y).filter(inRange).map(d => d.lot.id),
      allDoors.filter(inRange).map(d => d.lot.id), 'same doors in seeded choice order');
  }
}
const office = c.services.find(p => SERVICES[p.spec].ruralPatrol)!;
assert(office.name.includes('Clover Bend'));
const village = c.lots.filter(l => l.name?.includes('Clover Bend'));
assert(village.some(l => l.use === 'yard'));
assert.equal(c.properties.filter(p => village.includes(c.lots[p.lot]) && p.counter).length, 2);
for (const l of village) {
  assert(l.door && c.interiors.some(i => i.place.lot === l.id), l.name);
  assert(outsideRoverArea(w, l.door.x, l.door.y));
}
let samples = 0;
for (const farm of c.farms ?? []) for (const r of farm.tracks ?? []) {
  const dx = r.x1 - r.x0, dy = r.y1 - r.y0;
  assert(Math.abs(Math.min(dx, dy) - 6) < 0.01);
  for (let t = 1.5; t < Math.max(dx, dy); t += 2) {
    const x = r.x0 + (dx > dy ? t : 3), y = r.y0 + (dx > dy ? 3 : t);
    assert(!w.statics.resolveCircle({ x, y }, 1.25), `Blocked track at ${x}, ${y}`);
    samples++;
  }
}
assert(samples > 0);
const roads = c.segs.map(s => ({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2 }));
const rural = roads.filter(p => outsideRoverArea(w, p.x, p.y));
const suburbs = roads.filter(p => ZONES[w.map.zoneAt(p.x, p.y)]?.id === 'suburbs').sort((a, b) => b.x - a.x);
assert(rural.length && suburbs.length);
const sub = suburbs[0];
assert(!outsideRoverArea(w, sub.x, sub.y));
pl.cash = 5000;
const money = pl.cash + pl.bank, item = SERVICES.find(s => s.rovers?.shop)!.rovers!.shop!.items[0];
Object.assign(me.body, sub);
w.rebuildHashes();
assert.equal(orderRover(w, pl, item), null);
me.body.x = office.x; me.body.y = office.y;
runOrders(w);
assert.match(orderRover(w, pl, item)!, /suburbs/);
assert.equal(pl.cash + pl.bank, money);
const n = w.peds.size;
keepRovers(w, office.x, office.y);
assert.equal(w.peds.size, n);

const dispatch = new Dispatch(w);
pl.wanted = 1;
w.time++; w.rebuildHashes(); dispatch.update(1);
for (const u of w.services!.units.filter(u => u.kind === 'patrol')) {
  assert.equal(u.beat.length, 4);
  for (const p of u.beat) assert.equal(outsideRoverArea(w, p.x, p.y), u.lot === office.lot);
  if (u.lot !== office.lot) continue;
  const squad = w.squads.get(u.squad!)!;
  assert.equal(squad.members.length, 2);
  for (const id of squad.members) assert.equal(w.peds.get(id)!.spec.id, 'deputy');
}
w.time += 30; w.rebuildHashes(); dispatch.update(1);
const responder = [...w.squads.values()].find(s => s.player === pl.id)!;
assert.equal(w.vehicles.get(responder.vehicle)!.spec.id, 'county_suv');
w.time += 10; w.rebuildHashes(); dispatch.update(1);
assert([...w.squads.values()].some(s => s.player === pl.id && w.vehicles.get(s.vehicle)?.spec.id === 'police'));
assert([...w.squads.values()].some(s => s.key === 'patrol' && w.vehicles.get(s.vehicle)?.spec.id === 'county_suv'));

// Sample actual drive-ahead spawns, excluding parked vehicles and roster vans.
const before = new Set(w.vehicles.keys()), pop = room['pop'];
const seen = new Set<string>();
for (const p of rural) {
  pop['traffic'](p.x, p.y, p);
  for (const v of w.vehicles.values()) {
    if (before.has(v.id)) continue;
    const driver = w.peds.get(v.seats[0])!;
    const country = outsideRoverArea(w, v.body.x, v.body.y);
    if (country && driver) seen.add(v.spec.id);
    if (v.spec.id === 'farm_tractor') {
      assert(country);
      assert.equal(driver.spec.id, 'ranch_hand');
      assert.equal(v.spec.maxSpeed, 10);
    }
    // Free the per-player traffic budget before sampling the next road.
    for (const id of [...v.seats]) if (id) removePed(w, w.peds.get(id)!);
    removeVehicle(w, v, true);
  }
}
for (const id of ['farm_tractor', 'swiftbox_van', 'swiftbox_truck', 'pickup']) assert(seen.has(id), id);
console.log(`Clover Bend, ${samples} clear track samples, county dispatch, rural traffic and robot refunds passed.`);
