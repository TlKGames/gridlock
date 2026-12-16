import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EK, FX, HIT } from '../src/shared/protocol';
import { RULES, vehicleIndex } from '../src/shared/packs';
import { stepVehicle } from '../src/shared/sim/physics';
import { gasLayout } from '../src/shared/world/gas';
import { seatPed, spawnVehicle, unseatPed } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { FuelStations, fuelLevel } from '../src/server/game/systems/fuel';
import { wallCrash } from '../src/server/game/combat/damage';
import { updateFires } from '../src/server/game/systems/projectiles';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-fuel-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const room = new Room('FUEL', RULES.citySeed);
const joinDriver = (name: string) => {
  const pl = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  return pl;
};
const a = joinDriver('Alex'), b = joinDriver('Blair');
const w = room.world, pa = w.peds.get(a.pid)!, pb = w.peds.get(b.pid)!;
const snap = (pl: typeof a) => {
  const s = buildSnapshot(w, pl);
  assert.equal(s.t, 's');
  return s;
};
const tick = (n = 1) => {
  for (let i = 0; i < n; i++) { w.time += 1 / 30; w.fuel.tick(w, 1 / 30); }
};
const stations = w.city.services.filter(s => s.verb === 'gas');
const car = spawnVehicle(w, vehicleIndex('sedan'), 0, 0, 0);
const bike = spawnVehicle(w, vehicleIndex('streetbike'), 0, 0, 0);
const money = () => [a.cash, a.bank, b.cash, b.bank];
const before = money();
assert.equal(w.fuel.eligible(spawnVehicle(w, vehicleIndex('semi_trailer'), 0, 0, 0)), false);
assert.equal(new FuelStations({ services: [], lots: [] }).eligible(car), false);
assert.equal(fuelLevel(NaN), 100);
assert.equal(fuelLevel(-1), 10);
assert.equal(fuelLevel(101), 100);
assert.equal(snap(a).you.fuel, undefined);
seatPed(w, pa, car, 0);
seatPed(w, pb, car, 1);
assert.equal(snap(a).you.fuel, 100);
car.body.vx = 20;
tick(300);
assert.equal(snap(b).you.fuel, 99);
unseatPed(w, pa, false);
seatPed(w, pb, car, 0);
assert.equal(snap(b).you.fuel, 99);
car.fuel = 10.01;
tick(300);
assert.equal(car.fuel, 10);
assert.equal(car.body.vx, 20);
car.body.vx = 0;
tick(30);
assert.equal(car.fuel, 10);
for (const station of stations) {
  car.fuel = 10;
  Object.assign(car.body, station.pad);
  tick(230);
  assert.equal(car.fuel, 100, station.name);
  assert.equal(car.pump, 'full');
}
console.log('PASS passenger, driver swap, reserve, six station pads, legacy defaults and no-station map');

const { pumps, dir: [dx, dy] } = gasLayout(w.city.lots[stations[0].lot]);
const p = pumps[0];
Object.assign(car.body, { x: p.x + dx * 2.4, y: p.y + dy * 2.4 });
Object.assign(bike.body, { x: p.x - dx * 2.4, y: p.y - dy * 2.4 });
car.fuel = 20; bike.fuel = 50;
seatPed(w, pa, bike, 0);
tick(30);
assert.equal(snap(a).you.pump, 'filling');
assert.equal(snap(b).you.pump, 'busy');
assert.equal(snap(a).you.fuel, 62);
assert.equal(car.fuel, 20);
unseatPed(w, pa, false);
assert.equal(bike.pump, undefined);
tick(3);
assert.equal(snap(b).you.pump, 'filling');
seatPed(w, pa, bike, 0);
tick();
assert.equal(snap(a).you.pump, 'busy');
assert.deepEqual(money(), before);
console.log('PASS one pump lease, handoff on exit and no charges');

const hit = (z = 1) => w.emit(FX.Shot, p.x, p.y, p.x, p.y, 0, HIT.wall, pa.id, z);
hit(); tick(151); hit(9); hit(); tick();
assert.equal(car.pump, 'filling');
const level = car.fuel;
hit(); hit(); tick();
for (const pl of [a, b]) {
  const s = snap(pl);
  assert.equal(s.you.pump, 'offline');
  assert.equal(s.fx.filter(e => e[0] === FX.Boom).length, 1);
  assert(s.e.some(e => e[1] === EK.Fire));
}
hit(); hit(); tick(30);
assert.equal(w.fx.filter(e => e[0] === FX.Boom).length, 1);
assert.equal(car.fuel, level);
updateFires(w, 15);
assert.equal(w.fires.size, 0);
unseatPed(w, pa, false);
assert.equal(bike.pump, undefined);
tick(860);
assert.equal(car.pump, 'offline');
tick(15);
assert.equal(car.pump, 'filling');
assert(car.fuel > level);
assert.deepEqual(money(), before);
console.log('PASS shared fire and blast, repeat suppression, refill interruption and recovery');

Object.assign(car.body, { x: p.x + dx * car.spec.length / 2, y: p.y + dy * car.spec.length / 2 });
wallCrash(w, car, 2, -dx * 2, -dy * 2);
tick();
assert.equal(car.pump, 'filling');
// Drive into the actual island rather than assuming the car's nose reaches its center.
Object.assign(car.body, { x: p.x + dx * 6, y: p.y + dy * 6, angle: Math.atan2(-dy, -dx), vx: -dx * 20, vy: -dy * 20 });
for (let i = 0; i < 15; i++) {
  const { vx, vy } = car.body;
  const impact = stepVehicle(car.body, car.spec, car.ctl, 1 / 30, w.statics, true);
  wallCrash(w, car, impact, vx, vy);
  tick();
  if (impact > 12) break;
}
assert.equal(w.fx.filter(e => e[0] === FX.Boom).length, 2);
console.log('PASS gentle parking, hard collision and repaired pump reactivation');
