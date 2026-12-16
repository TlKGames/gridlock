import assert from 'node:assert/strict';
import { vehicleIndex, pedIndex, VEHICLES } from '../src/shared/packs';
import { generateCity } from '../src/shared/world/city';
import { courtAt } from '../src/shared/world/garageBlock';
import { Breakables } from '../src/shared/world/breakables';
import { DT, emptyControls, newBody, stepFoot } from '../src/shared/sim/physics';
import { World } from '../src/server/game/world';
import { Room } from '../src/server/room';
import { driveTo } from '../src/server/game/ai/driving';
import { findRoute } from '../src/server/game/ai/route';
import { doorstep } from '../src/server/game/systems/deliveryRounds';
import { updateVehicles } from '../src/server/game/systems/movement';
import { spawnPed, spawnVehicle, seatPed, removeVehicle, removePed, unseatPed } from '../src/server/game/factory';
import { loadRoom } from './saveStore';
import { MOVE, planMove } from '../src/shared/sim/parkour';

function checkSeed(seed: number) {
  const w = new World(seed), city = w.city, old = generateCity(seed, { suburbanLayout: 1 });
  const courts = city.garageBlocks!, props = new Breakables(city);
  assert(courts.length > 1);
  assert.equal(old.garageBlocks?.length ?? 0, seed === 1337 ? 1 : 0);
  assert.deepEqual(city.properties, old.properties);
  assert.deepEqual(city.services, old.services);
  assert.deepEqual(city.parking.slice(0, old.parking.length), old.parking);
  assert.deepEqual(city.nodes, old.nodes);
  assert.deepEqual(city.segs, old.segs);
  assert.deepEqual(city.lots.map(l => l.door), old.lots.map(l => l.door));
  let homes = 0;
  for (const c of courts) {
    const { mouth: m, bulb } = c, road = city.segs[m.segment];
    const label = seed + '/' + c.block;
    assert.equal(m.kind, 'through');
    assert.equal(bulb.kind, 'local');
    assert(findRoute(w, road.a, road.b).length > 1);
    assert(!w.map.onRoad(bulb.x, bulb.y + bulb.radius + 1));
    const clear = (model: string, x: number, y: number, angle: number) => {
      const s = VEHICLES[vehicleIndex(model)], b = newBody(x, y, angle);
      const why = [label, model, x, y].join(' ');
      assert(!w.statics.resolveObb(b, s.length / 2, s.width / 2, 0, undefined, s.height), why);
      const hit = () => assert.fail('fixture ' + why);
      props.meet(b, s.length / 2, s.width / 2, () => true, hit, true, hit);
      assert.equal(w.statics.hedges.densityAt(x, y, 1.3), 0, 'hedge ' + why);
    };
    for (const model of ['ambulance', 'towtruck', 'firetruck']) {
      for (let y = road.y0; y < bulb.y; y += .5) for (const side of [-1.7, 1.7])
        clear(model, m.x + side, y, Math.PI / 2);
      for (let i = 0; i < 72; i++) {
        const a = Math.PI * i / 36;
        clear(model, bulb.x + 7 * Math.cos(a), bulb.y + 7 * Math.sin(a), a + Math.PI / 2);
      }
    }
    for (const g of c.homes) {
      homes++;
      const l = city.lots[g.lot], front = doorstep(l), s = city.parking[g.bay];
      assert.deepEqual(front, doorstep(old.lots[g.lot]));
      assert(!courtAt(w.map, front.x, front.y));
      assert.equal(courtAt(w.map, s.x, s.y), c);
      const sign = Math.sign(m.x - s.x);
      for (let d = 0; d < Math.abs(m.x - s.x); d += .4) clear('sedan', s.x + sign * d, s.y, s.angle);
      const b = newBody(front.x, front.y);
      function walk(x: number, y: number) {
        for (let i = 0; i < 200 && Math.hypot(x - b.x, y - b.y) > .1; i++)
          stepFoot(b, { ...emptyControls(), mx: x - b.x, my: y - b.y }, 3, DT, w.statics, false);
        assert(Math.hypot(x - b.x, y - b.y) < .15, 'walk ' + label + '/' + g.lot + ' at ' + [b.x,b.y]);
      }
      walk(front.x + sign * 3, front.y);
      walk(b.x, g.rear.y);
      walk(g.rear.x + sign * 1.5, g.rear.y);
      walk(g.gate.x - sign * 2, g.gate.y);
      walk(g.gate.x + sign * 2, g.gate.y);
      walk(b.x, s.y);
      walk(s.x, s.y);
      assert(w.statics.doors.list.some(d => d.k === g.room && d.rear && w.statics.doors.swing[d.id]));
      assert.equal([...w.statics.fences.keys()].filter(k => k.startsWith('yard/' + l.id + '/')).length, 3);
    }
    // Follow real service controls from the through road to the turnaround.
    for (const model of ['ambulance', 'towtruck', 'firetruck']) {
      const x = m.x - 24, y = road.y0 + 1.8;
      const v = spawnVehicle(w, vehicleIndex(model), x, y, 0, 0, { publicService: true });
      const driver = spawnPed(w, pedIndex('civilian'), x, y);
      seatPed(w, driver, v, 0);
      if (model === 'towtruck') v.recoveryDriver = driver.id;
      for (let i = 0; i < 900 && Math.hypot(v.body.x - bulb.x, v.body.y - bulb.y) > 4; i++) {
        w.time += DT; w.rebuildHashes();
        driveTo(w, v, driver, bulb.x, bulb.y, DT, { stopAt: 2, ram: false, speed: 8 });
        updateVehicles(w, DT);
      }
      assert(Math.hypot(v.body.x - bulb.x, v.body.y - bulb.y) < 5, label + ' ' + model + ' stopped ' + [v.body.x, v.body.y]);
      for (let i = 0; i < 900 && v.body.y > m.y; i++) {
        w.time += DT; w.rebuildHashes();
        driveTo(w, v, driver, x, y, DT, { stopAt: 2, ram: false, speed: 8, returning: true });
        updateVehicles(w, DT);
        assert(Math.abs(v.body.x - m.x) < 11, label + ' ' + model + ' left turnaround');
      }
      assert(v.body.y <= m.y, label + ' ' + model + ' failed exit ' + [v.body.x,v.body.y]);
      removePed(w, driver); removeVehicle(w, v);
    }
  }
  console.log(seed, courts.length, 'courts', homes, 'homes');
}

for (const seed of [1337, 42, 99, 1340]) checkSeed(seed);

const room = new Room('SUBR', 1337);
room.stop();
const w = room.world, messages: { t: string; suburbanLayout?: number }[] = [];
const pl = room.join('Keeper', { send: s => messages.push(JSON.parse(s)), close() {} });
room.stop();
if (typeof pl === 'string') throw Error(pl);
assert.equal(messages.find(m => m.t === 'welcome')?.suburbanLayout, 2);
const ped = w.peds.get(pl.pid)!;
const g = w.city.garageBlocks!.flatMap(c => c.homes).find(h => h.lot === 308)!;
const home = w.city.properties[w.city.lots[g.lot].propertyId!], bay = w.city.parking[g.bay];
pl.cash = 1000000;
Object.assign(ped.body, { x: home.x, y: home.y });
assert.equal(room.econ.buy(pl, 'property', '', home.id), null);
const sedan = vehicleIndex('sedan');
const car = spawnVehicle(w, sedan, bay.x, bay.y, bay.angle, 0, { owner: 'player:' + pl.ownerKey });
seatPed(w, ped, car, 0);
unseatPed(w, ped);
const vin = w.registry.get(car)!.vin;
assert.equal(w.registry.atSlot('parking:' + g.bay)?.vin, vin);

const f = w.statics.fences.get('yard/' + g.lot + '/0/0')!, x = (f.x0 + f.x1) / 2;
assert.equal(planMove(w.statics, newBody(x, f.y0 - .65), 0, 1, 6, () => false).k, MOVE.vault);
const v = spawnVehicle(w, sedan, x, f.y1 + VEHICLES[sedan].length / 2 + .02, -Math.PI / 2);
v.body.vy = -16;
const hp = v.hp;
updateVehicles(w, DT);
w.fences.update();
assert(f.down && v.hp < hp);
assert.equal(w.statics.fences.get('yard/' + g.lot + '/1/0')!.down, 0);
removeVehicle(w, v);
await room.persist();
assert.equal(loadRoom('SUBR')!.suburbanLayout, 2);
const reopened = new Room('SUBR', 1337);
reopened.stop();
assert.equal(reopened.econ.owners.get(home.id), pl.ownerKey);
assert.equal(reopened.world.registry.atSlot('parking:' + g.bay)?.vin, vin);
assert.equal(reopened.world.statics.fences.get(f.id)?.down, f.down);
assert.deepEqual(reopened.world.city.garageBlocks, w.city.garageBlocks);
console.log('New layout negotiation, home purchase, parking, vault, timber impact and reload passed');
