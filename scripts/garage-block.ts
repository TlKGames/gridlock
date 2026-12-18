import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { SAVE_VERSION } from '../src/server/persist';
import { saveRoom } from './saveStore';
import { RULES, SERVICES, VEHICLES, vehicleIndex, itemIndex } from '../src/shared/packs';
import { generateCity } from '../src/shared/world/city';
import { doorsOf } from '../src/shared/world/doors';
import { Breakables } from '../src/shared/world/breakables';
import { DT, emptyControls, newBody, stepFoot, stepVehicle } from '../src/shared/sim/physics';
import { seatPed, unseatPed } from '../src/server/game/factory';
import { legallyParked, nearestParking } from '../src/server/game/ai/parking';
import { doorstep } from '../src/server/game/systems/deliveryRounds';
import { deliveryStop } from '../src/server/game/systems/roverHomes';
import { carried, stowItem, everything, isBought } from '../src/server/game/items/gear';
import { orderComing, runOrders } from '../src/server/game/systems/roverOrders';

const seed = RULES.citySeed, old = generateCity(seed, { garageBlock: false, swiftboxFloor: false, annexes: false });
const sedan = VEHICLES[vehicleIndex('sedan')], owner = 'guest:driver', vin = 'cafe0028';
const pad = old.properties[2].pad!, at = { x: pad.x, y: pad.y };
saveRoom('YARD', { seed, version: SAVE_VERSION, universe: 'bayhaven', gameMinutes: 1439,
  profiles: { [owner]: { cash: 5000, garage: [], owned: [2, 12], felonies: {}, deaths: 0 } }, owners: [[2, owner], [12, owner]], vehicles: [{ vin, owner: 'player:' + owner,
    model: sedan.id, hp: sedan.hp, color: 0, parked: at, at, angle: pad.angle, taken: false, reported: false, disguised: false }] });
const room = new Room('YARD', seed);
room.stop();
const w = room.world, city = w.city, court = city.garageBlocks![0];
assert.equal(city.suburbanLayout, 1);
assert.equal(city.garageBlocks!.length, 1);
assert.equal(court.homes.length, 2);
assert.deepEqual(city.properties, old.properties);
assert.deepEqual(city.parking.slice(0, old.parking.length), old.parking);
const oldDoors = doorsOf(old);
assert.deepEqual(w.statics.doors.list.slice(0, oldDoors.length), oldDoors);
assert.deepEqual(w.registry.find(vin)?.at, at);
assert.equal(room.econ.owners.get(2), owner);
const pl = room.join('Driver', { send() {}, close() {} });
room.stop();
if (typeof pl === 'string') throw Error(pl);
const ped = w.peds.get(pl.pid)!;
const fixtures = new Breakables(city);
const crash = () => assert.fail('street fixture blocking access');
function drive(x: number, y: number, angle: number, distance: number) {
  const b = newBody(x, y, angle), ctl = emptyControls(), dx = Math.cos(angle), dy = Math.sin(angle);
  for (let i = 0; i < distance / (3 * DT) && (b.x-x)*dx + (b.y-y)*dy < distance; i++) {
    b.vx = dx * 4; b.vy = dy * 4;
    assert.equal(stepVehicle(b, sedan, ctl, DT, w.statics, true), 0);
    fixtures.meet(b, sedan.length / 2, sedan.width / 2, () => true, crash, true, crash);
    assert.equal(w.statics.hedges.densityAt(b.x, b.y, 1), 0);
  }
  assert(Math.abs(Math.hypot(b.x - x, b.y - y) - distance) < .6);
}
const { mouth, bulb } = court;
drive(mouth.x, mouth.y - 6, Math.PI / 2, bulb.y - mouth.y + 6);
drive(mouth.x, bulb.y, -Math.PI / 2, bulb.y - mouth.y + 6);
for (let i = 0; i < 72; i++) {
  const a = Math.PI * i / 36, pose = { x: bulb.x + 7 * Math.cos(a), y: bulb.y + 7 * Math.sin(a), angle: a + Math.PI / 2 };
  assert(w.map.onRoad(pose.x, pose.y));
  assert(!w.statics.resolveObb(pose, sedan.length / 2, sedan.width / 2));
}
for (const g of court.homes) {
  const spot = city.parking[g.bay], lot = city.lots[g.lot], front = doorstep(lot);
  const id = lot.propertyId!, sign = Math.sign(g.gate.x - g.rear.x);
  assert.deepEqual(front, old.lots[g.lot].door);
  const stop = deliveryStop(w, pl, room.housing, 'p' + id);
  assert(stop && Math.hypot(stop.x - front.x, stop.y - front.y) < 1);
  drive(mouth.x, spot.y, spot.angle, Math.abs(mouth.x - spot.x));
  drive(spot.x, spot.y, spot.angle + Math.PI, Math.abs(mouth.x - spot.x));
  assert.equal(w.statics.floorAt(spot.x, spot.y), 3.15);
  assert.equal(nearestParking(w, spot.x, spot.y, s => !!s.garage), -1, 'private bays excluded from automatic parking');
  assert.equal(w.registry.availableParking({ ...sedan, height: 3.4 }, g.bay), undefined);
  assert(w.statics.resolveObb({ ...spot }, 2, 1, 0, undefined, 3.4), 'overheight vehicle');
  const b = newBody(front.x, front.y);
  const walk = (x: number, y: number) => {
    for (let i = 0; i < 160 && Math.hypot(b.x - x, b.y - y) > .1; i++)
      stepFoot(b, { ...emptyControls(), mx: x - b.x, my: y - b.y }, 3, DT, w.statics, false);
    assert(Math.hypot(b.x - x, b.y - y) < .15, 'blocked walking to ' + [x, y] + ' at ' + [b.x, b.y]);
  };
  walk(front.x + sign * 3, front.y);
  walk(b.x, g.rear.y);
  walk(g.rear.x + sign * 1.5, g.rear.y);
  walk(g.gate.x - sign * 2, g.gate.y);
  walk(g.gate.x + sign * 2, g.gate.y);
  walk(b.x, spot.y);
  walk(spot.x, spot.y);
  const doors = w.statics.doors;
  assert(doors.list.some(d => d.k === g.room && d.rear && doors.swing[d.id]));
  assert(doors.list.some(d => d.k === g.room && d.x === g.gate.x && doors.swing[d.id]));
}
const g = court.homes[0], bay = city.parking[g.bay], car = w.registry.show(w.registry.find(vin)!);
seatPed(w, ped, car, 0);
Object.assign(car.body, { x: bay.x, y: bay.y, angle: bay.angle });
unseatPed(w, ped);
assert(legallyParked(w, car));
assert.equal(w.registry.atSlot('parking:' + g.bay)?.vin, vin);
const shop = SERVICES.find(s => s.rovers?.shop)!.rovers!.shop!;
pl.bank = 100000;
assert(stowItem(carried(pl.gear), itemIndex('daypack'), 1, { gear: pl.gear }));
const stop = deliveryStop(w, pl, room.housing, 'p2')!;
Object.assign(ped.body, { x: stop.x, y: stop.y });
room.onMessage(pl, { t: 'order', item: shop.items[0], home: 'p2' });
assert(orderComing(w, pl));
// Isolate this block's last leg from the random cross-town launch point.
const full = process.argv.includes('--full-route');
if (!full) Object.assign(orderComing(w, pl)!, stop.curb);
const day = w.gameDay;
for (let i = 0; i < (full ? 18100 : 900) && orderComing(w, pl); i++) {
  pl.queue.push([i, 0, 0, 0, 0, 0, 0, -1]);
  room.tick();
}
runOrders(w);

assert(!orderComing(w, pl) && [...everything(pl.gear)].some(({ t }) => !('h' in t) && t.i === itemIndex(shop.items[0]) && isBought(t)));
assert(w.gameDay > day);
await room.persist();
const reopened = new Room('YARD', seed);
reopened.stop();
assert.equal(reopened.world.city.suburbanLayout, 1);
assert.equal(reopened.econ.owners.get(2), owner);
assert.equal(reopened.world.registry.atSlot('parking:' + g.bay)?.vin, vin);
console.log('Larchmont vehicle and pedestrian access, legacy IDs, front order and overnight VIN passed');
