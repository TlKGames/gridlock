// Buy every articulated Prestige Motors rig and check both halves after delivery.
import assert from 'node:assert/strict';
import type { Vehicle } from '../src/server/game/entities';
import { seatPed, unseatPed } from '../src/server/game/factory';
import { toggleHitch } from '../src/server/game/systems/hitching';
import { SERVICES, VEHICLES, vehicleIndex } from '../src/shared/packs';

process.env.GRIDLOCK_DATA = 'data-smoke/dealer-rigs';
const { Room } = await import('../src/server/room');
const room = new Room('RIGS', 1337, 'free');
const player = room.join('Driver', { send() {}, close() {} });
room.stop();
if (typeof player === 'string') throw Error(player);
const w = room.world, ped = w.peds.get(player.pid)!;
const dealers = w.city.services.filter(p => SERVICES[p.spec].id === 'dealer');
assert.equal(dealers.length, 2);
const stock = SERVICES[dealers[0].spec].stock!;
assert.equal(stock.length, 24);
const rigs = stock.filter(id => VEHICLES[vehicleIndex(id)].trailer);
assert.deepEqual(rigs.slice().sort(), ['goose_rig', 'horse_rig', 'semi']);
for (const shop of dealers) for (const id of rigs) {
  const type = vehicleIndex(id), spec = VEHICLES[type], hitch = spec.hitch!;
  Object.assign(ped.body, { x: shop.x, y: shop.y });
  player.cash = spec.price;
  assert.equal(room.econ.buy(player, 'vehicle', id, shop.id), null);
  assert.equal(player.cash, 0);
  assert(player.garage.includes(type));
  const rig: Vehicle = w.vehicles.get(player.garageCar)!;
  assert.equal(rig.spec.id, id);
  const vin = rig.vin;
  seatPed(w, ped, rig, 0);
  const before = new Set(w.vehicles.keys());
  toggleHitch(w, player, rig);
  assert.equal(rig.spec.id, hitch.team);
  const detached = [...w.vehicles.values()].find(v => !before.has(v.id) && v.spec.id === hitch.wagon)!;
  assert(detached);
  toggleHitch(w, player, rig);
  assert.equal(rig.spec.id, id);
  assert.equal(rig.vin, vin);
  assert.equal(rig.seats[0], ped.id);
  assert(!w.vehicles.has(detached.id));
  unseatPed(w, ped, true);
  console.log('PASS', shop.id, id, 'purchase, delivery, detach and reattach');
}

// Even the alternate positions must reject an obstructed site before taking money.
const blocked = dealers[0], lot = w.city.lots[blocked.lot].building!.rect;
const x = (lot.x0 + lot.x1) / 2, y = (lot.y0 + lot.y1) / 2;
blocked.pad = { x, y, angle: 0 };
Object.assign(ped.body, { x: blocked.x, y: blocked.y });
const oldCar = player.garageCar, funds = player.cash = 1_000_000;
assert.equal(room.econ.buy(player, 'vehicle', 'semi', blocked.id), 'The delivery space is blocked.');
assert.equal(player.cash, funds);
assert.equal(player.garageCar, oldCar);
