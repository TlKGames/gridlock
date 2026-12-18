// Recorded opposing lane claims and reconstructed feeder encounter on the
// original generation. Exercise cruise, steering, collision and braking at 30 Hz.
import assert from 'node:assert/strict';
import { generationFor } from '../src/shared/landscape';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { stepVehicle } from '../src/shared/sim/physics';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { feederRoute } from '../src/shared/world/busRoute';
import { World } from '../src/server/game/world';
import { deterministic } from '../src/server/game/determinism';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { cruise } from '../src/server/game/ai/driving';
import { resolveContacts } from '../src/server/game/systems/contacts';

deterministic();
const seed = 683927, dt = 1 / 30;
const w = new World(seed, 2, {generation: {...generationFor(seed, {rail:'On'}, 'mountains')!, version:7},
  elevation:100, coast:100, river:100});
function driver(type: string, x: number, y: number, angle: number) {
  const car = spawnVehicle(w, vehicleIndex(type), x, y, angle);
  const ped = spawnPed(w, pedIndex('civilian'), x, y);
  seatPed(w, ped, car, 0);
  return {car,ped,x,y};
}
function reset() {
  w.peds.clear(); w.vehicles.clear(); w.rebuildHashes();
}
function step(drivers: ReturnType<typeof driver>[]) {
  w.time += dt;
  w.rebuildHashes();
  for (const {car,ped} of drivers) cruise(w,car,ped,dt);
  for (const {car} of drivers) assert(!stepVehicle(car.body,car.spec,car.ctl,dt,w.statics,true));
  const hulls = drivers.map(({car}) => ({...car.body,hl:car.spec.length/2,hw:car.spec.width/2}));
  for (const [i,a] of hulls.entries()) for (const b of hulls.slice(i+1)) assert(!obbVsObb(a,b), 'contact before resolution');
  w.rebuildHashes();
  resolveContacts(w);
}
for (const order of ['normal','reversed','blocked']) {
  reset();
  const drivers = [driver('sedan',1686.278601,539.670941,-1.63063545),driver('wagon',1683.757594,539.428079,-1.34460248)];
  if (order === 'reversed') drivers.reverse();
  if (order === 'blocked') for (const {car,x,y} of drivers) {
    spawnPed(w,pedIndex('civilian'),x-3.2*Math.cos(car.body.angle),y-3.2*Math.sin(car.body.angle));
  }
  for (let i=0; i<30*12; i++) {
    step(drivers);
    if (i === 30) for (const [j,{ped}] of drivers.entries()) assert.equal(ped.ai!.drive?.blocker, drivers[1-j].car.id);
  }
  for (const {car,x,y} of drivers) {
    if (order === 'blocked') assert(Math.hypot(car.body.x-x,car.body.y-y)<.05, 'no reversing through pedestrians');
    else assert(car.body.y < y-15, order + ' merge should clear');
  }
}
const stop = feederRoute(w.city)!.stops[0].lane;
for (const heading of [-.28,-.38,-.45,-.56]) {
  reset();
  const bus = driver('bus',276,1025,heading);
  bus.car.feeder = {next:0,dwell:0};
  const queue = [bus,driver('lowrider',284,1021,Math.PI-.45),driver('pickup',295,1022,Math.PI)];
  let reached = false;
  for (let i=0; i<30*30; i++) {
    step(queue);
    const b = bus.car.body;
    if (Math.hypot(b.x-stop.x,b.y-stop.y)<3 && Math.hypot(b.vx,b.vy)<2) { reached=true; break; }
  }
  assert(reached, 'feeder should reach the next stop');
}
console.log('Reciprocal merge, protected pedestrians and feeder standoffs passed');
