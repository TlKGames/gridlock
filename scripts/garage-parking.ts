// Exercise purchases, garage recalls and parking claims through a room save.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROPERTIES, RULES, SERVICES, VEHICLES, vehicleIndex } from '../src/shared/packs';
import { impound } from '../src/shared/world/impound';
import { removeVehicle, seatPed, spawnVehicle, unseatPed } from '../src/server/game/factory';
import { World } from '../src/server/game/world';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-garage-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
try {
  const room = new Room('PARK', RULES.citySeed);
  const pl = room.join('Driver', { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw new Error(pl);
  const w = room.world, registry = w.registry, ped = w.peds.get(pl.pid)!;
  const dealer = w.city.services.find(s => SERVICES[s.spec].verb === 'dealer' && SERVICES[s.spec].stock!.length >= 2)!;
  const home = w.city.properties.find(p => PROPERTIES[p.spec].kind === 'home')!;
  const [first, second] = SERVICES[dealer.spec].stock!;
  const pad = home.pad ?? { x: home.x, y: home.y, angle: 0 };
  pl.cash = 10_000_000;
  Object.assign(ped.body, { x: dealer.x, y: dealer.y });
  assert.equal(room.econ.buy(pl, 'vehicle', first, dealer.id), null);
  const car = w.vehicles.get(pl.garageCar)!;
  const title = registry.get(car)!;
  car.fuel = 41.75;
  seatPed(w, ped, car, 0);
  const index = w.city.parking.findIndex((s, i) => s.lot !== undefined && s.lot !== impound(w.city)?.lot &&
    w.city.lots[s.lot].use === 'parking' && registry.availableParking(car.spec, i)?.spaces.length === 1);
  assert(index >= 0);
  const bay = w.city.parking[index];
  Object.assign(car.body, { x: bay.x, y: bay.y, angle: bay.angle + Math.PI });
  unseatPed(w, ped);
  assert.equal(registry.atSlot('parking:' + index), title);
  removeVehicle(w, car, true);
  assert.equal(registry.availableParking(car.spec, index), undefined);
  const old = structuredClone(title);
  assert.equal(old.fuel, 41.75);
  delete old.fuel; // VIN saved before the fuel gauge
  delete old.slot;
  const migrated = new World(w.seed);
  migrated.registry.load([old]);
  assert.equal(migrated.registry.atSlot('parking:' + index)?.vin, title.vin);
  const { fuelLevel } = await import('../src/server/game/systems/fuel');
  assert.equal(fuelLevel(migrated.registry.show(migrated.registry.find(title.vin)!).fuel), 100);

  Object.assign(ped.body, { x: dealer.x, y: dealer.y });
  assert.equal(room.econ.buy(pl, 'vehicle', second, dealer.id), null);
  w.vehicles.get(pl.garageCar)!.fuel = 18.5;
  const other = registry.get(w.vehicles.get(pl.garageCar)!)!;
  Object.assign(ped.body, { x: home.x, y: home.y });
  assert.equal(room.econ.buy(pl, 'property', '', home.id), null);
  const recall = (model: string) => room.econ.buy(pl, 'garage', String(vehicleIndex(model)), home.id);
  const blocker = spawnVehicle(w, vehicleIndex(first), pad.x, pad.y, pad.angle, 0, { owner: 'house:1' });
  removeVehicle(w, blocker, true);
  assert.equal(recall(first), 'The delivery space is blocked.');
  assert.equal(registry.atSlot('parking:' + index), title);
  assert(registry.liveVehicle(other.vin));
  removeVehicle(w, registry.show(registry.find(blocker.vin)!));
  assert.equal(recall(first), null);
  assert.equal(registry.atSlot('parking:' + index), undefined);
  assert(other.stored && !registry.liveVehicle(other.vin));
  assert.equal(recall(second), null);
  assert(title.stored && !registry.liveVehicle(title.vin));
  assert.equal(registry.liveVehicle(other.vin)?.id, pl.garageCar);

  seatPed(w, ped, registry.liveVehicle(other.vin)!, 0);
  assert.equal(recall(first), 'The delivery space is blocked.');
  unseatPed(w, ped);
  const yardBay = impound(w.city)!.bays[0];
  const captured = registry.show(title);
  Object.assign(captured.body, w.city.parking[yardBay]);
  captured.spot = yardBay;
  title.impoundBay = yardBay;
  assert(registry.parkHousehold(title, yardBay));
  Object.assign(ped.body, { x: home.x, y: home.y });
  assert.equal(recall(first), null);
  assert.equal(registry.atSlot('parking:' + yardBay), undefined);
  assert.equal(title.impoundBay, undefined);
  assert.equal(captured.spot, -1);
  assert.equal(registry.liveVehicle(other.vin), undefined);

  room.persist();
  const reopened = new Room('PARK', RULES.citySeed);
  const restored = reopened.world.registry;
  assert.deepEqual(restored.find(title.vin)?.at, { x: pad.x, y: pad.y });
  assert(restored.find(other.vin)?.stored);
  assert.equal(restored.find(title.vin)?.fuel, 41.75);
  assert.equal(restored.find(other.vin)?.fuel, 18.5);
  const back = reopened.join('Driver', { send() {}, close() {} });
  reopened.stop();
  if (typeof back === 'string') throw new Error(back);
  Object.assign(reopened.world.peds.get(back.pid)!.body, { x: home.x, y: home.y });
  assert.equal(reopened.econ.buy(back, 'garage', String(vehicleIndex(second)), home.id), null);
  assert(restored.find(title.vin)?.stored);
  assert.equal(restored.liveVehicle(other.vin)?.fuel, 18.5);
  assert.equal(restored.liveVehicle(other.vin)?.spec, VEHICLES[vehicleIndex(second)]);
  console.log('Manual parking, garage swaps, blocked pads, impound recall and reconnect passed.');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
