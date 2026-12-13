// A real Swiftbox stop, with enough straight road for an ambulance to approach.
import assert from 'node:assert/strict';
import { World } from '../src/server/game/world';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { updateAi } from '../src/server/game/ai/brain';
import { stepNpcPed } from '../src/server/game/systems/movement';
import { laneOf } from '../src/server/game/ai/route';
import { doorstep, homes, kerbFor, runStop } from '../src/server/game/systems/deliveryRounds';
import { pedIndex, vehicleIndex, SERVICES } from '../src/shared/packs';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { stepVehicle, forwardSpeed } from '../src/shared/sim/physics';
import type { Unit } from '../src/server/game/serviceRoster';

const w = new World(1337), dt = 1 / 30;
const depot = w.city.services.find(s => SERVICES[s.spec].rounds)!;
const home = homes(w.city).find(lot => {
  const at = kerbFor(w, lot, doorstep(lot));
  const road = w.map.nearestSegment(at.x, at.y).seg;
  const dir = (road.axis === 'h' ? Math.cos(at.angle) : Math.sin(at.angle)) > 0 ? 1 : -1;
  const lane = laneOf(w, road, dir, road.lanes - 1);
  return road.parking && Math.hypot(at.x - lane.sx, at.y - lane.sy) > 80;
})!;
const stop = kerbFor(w, home, doorstep(home));
const unit: Unit = {
  lot: depot.lot, kind: 'rounds', model: 'swiftbox_van', posts: [],
  beat: [stop], doors: [doorstep(home)], waypoint: 0,
};
const hx = Math.cos(stop.angle), hy = Math.sin(stop.angle);
const van = spawnVehicle(w, vehicleIndex(unit.model), stop.x - 55 * hx, stop.y - 55 * hy, stop.angle);
const b = van.body;
const courier = spawnPed(w, pedIndex('civilian'), b.x, b.y);
seatPed(w, courier, van, 0);
van.serviceGoal = { ...stop, stop: true };
b.vx = hx * 8; b.vy = hy * 8;
const ambulance = spawnVehicle(w, vehicleIndex('ambulance'), b.x - 22 * hx, b.y - 22 * hy, stop.angle);
function tick() {
  w.time += dt;
  w.rebuildHashes();
  updateAi(w, dt);
  assert(!stepVehicle(b, van.spec, van.ctl, dt, w.statics, true), 'no static impact');
}

// First a silent vehicle, then a siren on a parallel street, then back behind us.
for (const offset of [0, 40, 0]) {
  ambulance.siren = offset !== 0;
  ambulance.body.x = b.x - 22 * hx - offset * hy;
  ambulance.body.y = b.y - 22 * hy + offset * hx;
  tick();
  assert.equal(courier.ai!.drive!.yieldT, 0);
}
ambulance.siren = true;
for (let t = 0; t < 120; t++) tick();
assert.equal(courier.ai!.drive!.why, 'siren');
assert(Math.abs(forwardSpeed(b)) < 0.8, 'van stops');
const right = (b.y - stop.y) * hx - (b.x - stop.x) * hy;
assert(right > 0.6, 'pull toward the curb');

// Pass just left of the original lane center. Check the whole footprint
// before contact resolution could hide a sideswipe.
const box = (v: typeof van) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
for (let t = 0; t < 150; t++) {
  ambulance.body.x += hx * 12 * dt;
  ambulance.body.y += hy * 12 * dt;
  if (!t) { ambulance.body.x += hy; ambulance.body.y -= hx; }
  tick();
  assert(!obbVsObb(box(ambulance), box(van)), 'leave clearance for the ambulance');
}
ambulance.siren = false;
let resumed = false;
for (let t = 0; t < 900; t++) {
  tick();
  resumed ||= forwardSpeed(b) > 3;
  if (runStop(w, unit, van, courier)) break;
}
assert(resumed && unit.stopUntil !== undefined && !courier.vehicle, 'resume and dispatch courier at the original stop');
assert.equal(courier.ai!.post?.doing, 'Making a delivery');
console.log('Van pulled right', right.toFixed(2), 'm and reached delivery stop at', w.time.toFixed(2), 's');

const destination = doorstep(home);
let atDoor = false;
while (w.time < unit.stopUntil) {
  w.time += dt;
  w.rebuildHashes();
  updateAi(w, dt);
  stepNpcPed(w, courier, dt);
  atDoor ||= Math.hypot(courier.body.x - destination.x, courier.body.y - destination.y) <= 1;
}
assert(atDoor, 'courier reaches the original doorstep before leaving');
runStop(w, unit, van, courier);
assert.equal(unit.waypoint, 1, 'complete the original stop exactly once');
