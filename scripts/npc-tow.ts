import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lightState, hasStopSign } from '../src/shared/world/traffic';
import { lotLayout } from '../src/shared/world/parkingLayout';
import { legallyParked } from '../src/server/game/ai/parking';
import type { Vehicle } from '../src/server/game/entities';
import { cancelDeparture, clearFlatbedSide, finishParking, leaveParking, preparePickupExit, pickupTurnState, turnToPickup, yieldToFlatbed } from '../src/server/game/ai/manoeuvres';
import { driveways, insideApron, restrictedCurb } from '../src/shared/world/driveway';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { drawTow } from '../src/client/hud/impoundIcon';
import { findRoute, laneOf } from '../src/server/game/ai/route';
import assert from 'node:assert/strict';
import { mock, type Mock } from 'node:test';
import { stepVehicle } from '../src/shared/sim/physics';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { cruise, driveTo, newDrive } from '../src/server/game/ai/driving';
import { World } from '../src/server/game/world';
import { impound } from '../src/shared/world/impound';
import { pedIndex, vehicleIndex, VEHICLES } from '../src/shared/packs';
import { removeVehicle, spawnVehicle, seatPed, spawnPed, unseatPed } from '../src/server/game/factory';
import { activeTow, recoveryMarker, towStatus, updateTowing } from '../src/server/game/systems/towing';
import { updateVehicles, updateNpcPeds } from '../src/server/game/systems/movement';
import { resolveContacts } from '../src/server/game/systems/contacts';
import { updateAi } from '../src/server/game/ai/brain';
import { createCensus, outAlone } from '../src/server/game/census';
import { RETIRE } from '../src/server/game/families';
import { HouseholdParking } from '../src/server/game/householdParking';
import { ResidentPool } from '../src/server/game/residentPool';
import { newGear } from '../src/server/game/items/gear';
import { mayEnter, obstructedTurn } from '../src/server/game/ai/junctions';
import { obstructsRoad } from '../src/server/game/ai/roadObstruction';
import { footDestination } from '../src/server/game/ai/commute';

// Worlds retain large city and collision graphs. Give each group a fresh
// heap and collect all failures, including a child killed by the OS.
const groups = new Set<string>();
const selected = process.argv[2];
function isolated(group: string, run: () => void) {
  groups.add(group);
  if (selected === group) run();
}

isolated('dispatch', () => {
  const w = new World(1337), yard = impound(w.city)!;
  assert(yard);
  const census = createCensus(w.city, w.seed);
  w.registry.setCensus(census);
  // The owners: the household nearest the yard with someone home on a weekday morning (a retiree:
  // the town's working adults are all employed, and the shop counters hire anyone who isn't).
  const retired = new Set(census.residents.filter(r => !r.deceased && (r.age ?? 30) >= RETIRE && outAlone(r)).map(r => r.household));
  const home = census.households.filter(h => retired.has(h.id)).reduce((a, b) => {
    function distance(lot: number) { const p = footDestination(w, lot).entrance; return Math.hypot(p.x - yard.x, p.y - yard.y); }
    return distance(a.lot) < distance(b.lot) ? a : b;
  });
  const node = w.map.nearestNode(yard.x + 420, yard.y - 250);
  const car = spawnVehicle(w, vehicleIndex('suv'), node.x, node.y, 0.3, 3, { owner: 'house:' + home.id });
  // Abandon a Bastion at a junction with a stationary line of cars on the shortest approach.
  const player = spawnPed(w, pedIndex('civilian'), node.x, node.y);
  player.player = { id: 1, pid: player.id, ownerKey: 'driver', gear: newGear() } as import('../src/server/game/entities').Player;
  seatPed(w, player, car, 0);
  unseatPed(w, player, false);
  player.body.x = node.x + node.wv; player.body.y = node.y + node.wh;
  const route = findRoute(w, w.map.nearestNode(yard.x, yard.y).id, node.id);
  const incoming = w.city.segs[node.segs.find(id => {
    const s = w.city.segs[id]; return s.a === route[route.length - 2] || s.b === route[route.length - 2];
  })!];
  const lane = laneOf(w, incoming, incoming.b === node.id ? 1 : -1, 0);
  for (const gap of [2, 9, 16]) {
    const vehicle = spawnVehicle(w, vehicleIndex('van'), lane.ex - gap * lane.hx, lane.ey - gap * lane.hy, Math.atan2(lane.hy, lane.hx));
    const occupant = spawnPed(w, pedIndex('civilian'), vehicle.body.x, vehicle.body.y);
    seatPed(w, occupant, vehicle, 0);
    occupant.player = player.player; // Keep the test line stationary.
  }
  const record = w.registry.get(car)!;
  record.taken = record.reported = true;
  let hitched = false, tracked = false, lifting = false, lowering = false;
  assert.equal(activeTow(w), undefined);
  updateTowing(w, 1 / 30);
  const standbyTruck = [...w.vehicles.values()].find(v => v.recoveryDriver)!;
  const standby = {x: standbyTruck.body.x, y: standbyTruck.body.y};
  const sideOffset = Math.abs((standby.x - yard.x) * yard.fy - (standby.y - yard.y) * yard.fx);
  assert(sideOffset - standbyTruck.spec.width / 2 > 2.5, 'entire flatbed clears the five-meter drive aisle');
  assert(yard.reserved.every(i => !yard.bays.includes(i)), 'dispatch never allocates the oversized bay');
  assert((yard.x - standby.x) * yard.fx + (yard.y - standby.y) * yard.fy > standbyTruck.spec.length / 2);
  for (let i = 0; i < 30 * 295; i++) {
    const before = {x: car.body.x, y: car.body.y, alt: car.body.alt};
    w.time += 1 / 30; w.rebuildHashes(); updateAi(w, 1 / 30); updateTowing(w, 1 / 30);
    if (car.body.alt < before.alt) {
      lowering = true;
      const dx = car.body.x-before.x, dy = car.body.y-before.y;
      const hx = Math.cos(standbyTruck.body.angle), hy = Math.sin(standbyTruck.body.angle);
      assert(dx*hx + dy*hy <= 0.001, 'load rolls off the rear of the bed');
      assert(Math.abs(dy*hx - dx*hy) < 0.001, 'load stays on the bed axis');
      assert(Math.cos(car.body.angle-standbyTruck.body.angle) > 0.999, 'load keeps its heading while descending');
      assert(Math.hypot(car.body.x-before.x, car.body.y-before.y) < 0.4, 'unload continuously into the bay');
    }
    updateVehicles(w, 1 / 30); w.rebuildHashes(); resolveContacts(w);
    const marker = activeTow(w);
    if (marker) {
      const truck = [...w.vehicles.values()].find(o => o.recoveryDriver)!;
      assert.equal(truck.id, standbyTruck.id);
      assert.deepEqual([marker.x, marker.y], [truck.body.x, truck.body.y]);
      assert.equal(marker.loaded, !!car.towedBy);
      if (!tracked) {
        assert(towStatus(w).includes('target #' + car.id) && towStatus(w).includes('since moving 1 m'));
        const observer = {pid: player.id, sent: new Map(), snapCount: 0, respect: {}} as import('../src/server/game/entities').Player;
        const snapshot = buildSnapshot(w, observer);
        assert(snapshot.t === 's' && snapshot.you.towTruck?.x === marker.x, 'dispatch is visible across town');
      }
      tracked ||= !marker.loaded;
    }
    if (car.towedBy && car.body.alt > 0 && car.body.alt < 1) {
      lifting = true;
      assert(standbyTruck.ctl.handbrake, 'flatbed holds position while winching');
    }
    if (car.towedBy && !hitched) {
      const pins: { x: number; y: number; label: string }[] = [];
      const ctx = new Proxy({}, { get: () => () => {} }) as CanvasRenderingContext2D;
      drawTow(ctx, marker, (x,y) => [x,y], false, pins);
      assert.equal(pins[0].label, 'Tow truck — returning to impound');
      const restarted = new World(1337);
      restarted.registry.load(structuredClone(w.registry.save()));
      const recovered = restarted.registry.find(car.vin)!;
      assert.equal(recovered.slot, 'parking:' + record.impoundBay);
      assert(recovered.reported && recovered.taken);
      hitched = true;
    }
    if (record.impoundBay !== undefined && record.slot) break;
  }
  assert(tracked && !activeTow(w), 'dispatch clears after delivery');
  assert(hitched && lifting && lowering, 'truck winched the car on and lowered it at the yard');
  assert(record.slot && record.impoundBay !== undefined, 'truck deposited the car at the impound');
  for (let i = 0; i < 1800; i++) {
    w.time += 1 / 30; w.rebuildHashes(); updateTowing(w, 1 / 30); updateVehicles(w, 1 / 30);
  }
  assert(w.vehicles.has(standbyTruck.id) && standbyTruck.ctl.handbrake);
  assert(Math.hypot(standbyTruck.body.x - standby.x, standbyTruck.body.y - standby.y) < 0.1, 'same truck parks back inside the yard');
  const saved = structuredClone(w.registry.save());
  const reloaded = new World(1337); reloaded.registry.load(saved);
  assert.equal(reloaded.registry.find(car.vin)?.slot, record.slot);
  assert.equal(reloaded.registry.find(car.vin)?.angle, car.body.angle);
  assert.equal(reloaded.registry.find(car.vin)?.owner, record.owner);
  // Reload a pre-side-bay save with one VIN in the converted row and another
  // already occupying the first regular stall. Neither claim may replace the other.
  const legacy = structuredClone(saved.find(r => r.vin === car.vin)!);
  legacy.vin += '-legacy';
  legacy.impoundBay = w.city.parking.length + 10;
  legacy.slot = 'parking:' + legacy.impoundBay;
  const migratedWorld = new World(1337);
  migratedWorld.registry.load([legacy, ...structuredClone(saved)]);
  const migrated = migratedWorld.registry.find(legacy.vin)!;
  assert(yard.bays.includes(migrated.impoundBay!) && migrated.impoundBay !== record.impoundBay);
  assert.equal(migratedWorld.registry.atSlot(migrated.slot!)?.vin, legacy.vin);
  assert.equal(migratedWorld.registry.atSlot(record.slot!)?.vin, car.vin);
  const pool = new ResidentPool(w, census, new HouseholdParking(w, census));
  const second = spawnVehicle(w, vehicleIndex('sedan'), node.x, node.y, -0.4, 3, {owner: 'test:second'});
  const secondRecord = w.registry.get(second)!;
  const site = w.city.lots[yard.lot].rect;
  let claimedByOwner = false, clearedYard = false, secondLoaded = false;
  for (let i = 0; i < 30 * 500; i++) {
    w.time += 1 / 30; w.rebuildHashes();
    if (i % 15 === 0) pool.update();
    updateAi(w, 1 / 30); updateNpcPeds(w, 1 / 30); updateTowing(w, 1 / 30);
    updateVehicles(w, 1 / 30); w.rebuildHashes(); resolveContacts(w);
    claimedByOwner ||= w.peds.get(car.seats[0])?.resident?.household === home.id;
    clearedYard ||= claimedByOwner && (car.body.x < site.x0 || car.body.x > site.x1 || car.body.y < site.y0 || car.body.y > site.y1);
    secondLoaded ||= second.towedBy === standbyTruck.id;
    if (clearedYard && secondRecord.slot && secondLoaded && Math.hypot(standbyTruck.body.x - standby.x, standbyTruck.body.y - standby.y) < 0.1) break;
  }
  assert(claimedByOwner && clearedYard, 'owner retrieves the original VIN and drives out while towing runs');
  assert.equal(record.impoundBay, undefined);
  assert(secondLoaded && secondRecord.slot && yard.bays.includes(secondRecord.impoundBay!), 'same truck completes second delivery');
  assert(Math.hypot(standbyTruck.body.x - standby.x, standbyTruck.body.y - standby.y) < 0.1, 'parks clear after second call');
  console.log('Two consecutive tows completed and the owner drove out of the impound.');

  const j = w.city.nodes.find(n => n.lights && n.segs.length === 4 && n.wv >= 12 && n.wh >= 12)!;
  const approach = spawnVehicle(w, vehicleIndex('sedan'), j.x - j.wv / 2 - 5, j.y + 1.8, 0);
  const exit = { x: j.x + j.wv / 2 + 1, y: j.y + 1.8 };
  const van = spawnVehicle(w, vehicleIndex('van'), j.x + j.wv / 2 - 0.25, j.y - j.wh / 2 + 0.25, 1.1);
  w.rebuildHashes();
  assert(obstructsRoad(w, van.body.x, van.body.y, van.body.angle, van.spec));
  assert(mayEnter(w, approach, j, 'h', exit));
  assert(!obstructedTurn(w, approach, j, [exit]), 'crosswalk obstruction leaves straight movement open');
  assert(obstructedTurn(w, approach, j, [van.body]), 'driver must avoid the blocked turn');
});

// An occupied line of cars lies between the truck and its pickup. Check real contact
// resolution too: even a low throttle floor can shove a whole row of cars.
isolated('approach', () => {
  const scene = new World(1337);
  const s = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1 - s.x0 > 100)!;
  const x = s.x0 + 25, y = s.y0 + 1.8;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, 0);
  const operator = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const queue = [14, 19.5, 25].map(dx => {
    const car = spawnVehicle(scene, vehicleIndex('sedan'), x + dx, y, Math.PI);
    seatPed(scene, spawnPed(scene, pedIndex('civilian'), x + dx, y), car, 0);
    return car;
  });
  for (let tick = 0; tick < 450; tick++) {
    scene.time += 1 / 30; scene.rebuildHashes();
    driveTo(scene, truck, operator, x + 35, y, 1 / 30, {stopAt: 5, ram: false, speed: 14});
    updateVehicles(scene, 1 / 30); scene.rebuildHashes(); resolveContacts(scene);
  }
  assert(truck.body.x > x + 1 && (truck.ctl.handbrake || Math.abs(truck.body.y - y) > truck.spec.width),
    'flatbed holds or takes a path clear of the line');
  for (const [i, car] of queue.entries()) assert(Math.abs(car.body.x - (x + 14 + i * 5.5)) < 0.02, 'tow truck never pushes the line');
});

// A pickup across the centerline must yield to the sedan approaching that lane.
isolated('approach', () => {
  const scene = new World(1337);
  const s = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1 - s.x0 > 100)!;
  const x = s.x0 + 35;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, s.y0 + 1.8, 0);
  const operator = spawnPed(scene, pedIndex('civilian'), x, truck.body.y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const other = spawnVehicle(scene, vehicleIndex('sedan'), x + 18, s.y0 - 1.8, Math.PI);
  other.body.vx = -8;
  let waited = false, resumed = false;
  for (let tick = 0; tick < 240; tick++) {
    scene.time += 1 / 30; scene.rebuildHashes();
    driveTo(scene, truck, operator, x + 10, s.y0 - 2, 1 / 30, {stopAt: 2, ram: false, speed: 10});
    stepVehicle(truck.body, truck.spec, truck.ctl, 1 / 30, scene.statics, true);
    other.body.x += other.body.vx / 30;
    const box = (v: typeof truck) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
    assert(!obbVsObb(box(truck), box(other)), 'oncoming sedan has a clear passage');
    if (other.body.x > x) waited ||= truck.ctl.handbrake;
    if (other.body.x < x - 7) resumed ||= truck.body.x > x + 4;
  }
  assert(waited && resumed, 'tow operator waits for opposing traffic and resumes the pickup');
});

// A parked neighbor is just inside the flatbed's side safety margin at a
// mid-block driveway. Pulling straight ahead opens the gap without contact.
isolated('approach', () => {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === 'h' && s.parking && s.x1-s.x0 > 100)!;
  const x = road.x0 + 40, y = road.y0 + 1.8;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, 0);
  const operator = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const parked = spawnVehicle(scene, vehicleIndex('sedan'), x - 3, y, 0);
  parked.body.y += (parked.spec.width + truck.spec.width)/2 + 0.06;
  const pickup = spawnVehicle(scene, vehicleIndex('suv'), x+30, y, 0);
  for (let i = 0; i < 240 && truck.body.x < x + 12; i++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    driveTo(scene, truck, operator, pickup.body.x, y, 1/30, {stopAt: 6, ram: false, pickup});
    stepVehicle(truck.body, truck.spec, truck.ctl, 1/30, scene.statics, true);
    assert(!obbVsObb({...truck.body, hl: truck.spec.length/2, hw: truck.spec.width/2},
      {...parked.body, hl: parked.spec.length/2, hw: parked.spec.width/2}), 'flatbed clears parked neighbor');
  }
  assert(truck.body.x >= x+12, 'flatbed proceeds alongside parked neighbor');
});

// Also start bumper-close, where a forward lane change cannot clear the line.
isolated('approach', () => { for (const tight of [false, true]) {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1 - s.x0 > 100)!;
  const x = road.x0 + 25, y = road.y0 + 1.8;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, 0);
  const operator = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, operator, truck, 0); truck.recoveryDriver = operator.id;
  const queue = [tight ? 6.7 : 16, 23, 30].map(dx => spawnVehicle(scene, vehicleIndex('sedan'), x + dx, y, 0));
  const pickup = spawnVehicle(scene, vehicleIndex('suv'), x + 40, y, 0.5);
  const oncoming = spawnVehicle(scene, vehicleIndex('sedan'), x + (tight ? -20 : 55), road.y0 - 1.8, Math.PI);
  oncoming.body.vx = -8;
  let borrowed = false, reached = false, reversed = false;
  for (let tick = 0; tick < 1500 && !reached; tick++) {
    scene.time += 1 / 30; scene.rebuildHashes();
    const dist = driveTo(scene, truck, operator, pickup.body.x, pickup.body.y, 1 / 30, {stopAt: 7, ram: false, speed: 14, pickup});
    stepVehicle(truck.body, truck.spec, truck.ctl, 1 / 30, scene.statics, true);
    oncoming.body.x += oncoming.body.vx / 30;
    const box = (v: typeof truck) => ({...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2});
    for (const o of [...queue, oncoming, pickup]) assert(!obbVsObb(box(truck), box(o)), 'pass without contact');
    if (oncoming.body.x > truck.body.x - 4) assert(truck.body.y > road.y0, 'yield to opposing traffic first');
    reversed ||= truck.body.x < x - 1;
    borrowed ||= truck.body.y < road.y0;
    reached = dist < 8.5 && Math.hypot(truck.body.vx, truck.body.vy) < 3;
  }
  if (tight) assert(reversed, 'backs away before trying to pass from bumper range');
  assert(borrowed && reached, 'flatbed can cross centerline and reach SUV beside a line of cars');
} });

// An oncoming van enters only after the truck is alongside the line.
isolated('approach', () => {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1-s.x0 > 110)!;
  const x = road.x0+25, y = road.y0+1.8;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, 0);
  const driver = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, driver, truck, 0);
  truck.recoveryDriver = driver.id;
  const queue = [16,23,30].map(dx => spawnVehicle(scene, vehicleIndex('sedan'), x+dx, y, 0));
  const pickup = spawnVehicle(scene, vehicleIndex('suv'), x+40, road.y0-road.width/2-1, 0.7);
  let van: typeof truck | undefined, reversed = false, reclaimed = false, resumed = false;
  for (let i = 0; i < 30*60; i++) {
    if (!van && truck.body.y < road.y0-0.5) {
      van = spawnVehicle(scene, vehicleIndex('van'), truck.body.x+18, road.y0-1.8, Math.PI);
      van.body.vx = -3;
    }
    scene.time += 1/30; scene.rebuildHashes();
    driveTo(scene,truck,driver,pickup.body.x,pickup.body.y,1/30,{stopAt:6,ram:false,speed:12,pickup});
    stepVehicle(truck.body,truck.spec,truck.ctl,1/30,scene.statics,true);
    if (!van) continue;
    if (reclaimed) van.body.vx = -4;
    else if (van.body.x-truck.body.x < 10) van.body.vx = 0;
    van.body.x += van.body.vx/30;
    reversed ||= truck.body.vx < -0.5;
    const box = (v: typeof truck) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
    for (const other of [...queue,van]) assert(!obbVsObb(box(truck),box(other)), 'recovery keeps both lanes collision-free');
    const across = (Math.abs(Math.sin(truck.body.angle))*truck.spec.length +
      Math.abs(Math.cos(truck.body.angle))*truck.spec.width)/2;
    if (reversed && truck.body.x < x+9 && truck.body.y - across > road.y0) reclaimed = true;
    if (reclaimed && truck.body.x > x+30) { resumed = true; break; }
  }
  assert(van && reversed && reclaimed, 'late oncoming van makes the flatbed back behind the line');
  assert(resumed, 'flatbed resumes the approach after the van passes');
});

// Even when the destination is around a corner, keep the incoming lane
// throughout the open block. Check both axes and both directions.
isolated('approach', () => { for (const axis of ['h', 'v'] as const) for (const dir of [-1, 1] as const) {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === axis && s.x1 - s.x0 + s.y1 - s.y0 > 115 &&
    scene.city.nodes[dir === 1 ? s.b : s.a].segs.length >= 3)!;
  const lane = laneOf(scene, road, dir, 0);
  const bend = scene.city.segs[lane.to.segs.find(id => scene.city.segs[id].axis !== axis)!];
  const next = scene.city.nodes[bend.a === lane.to.id ? bend.b : bend.a];
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), lane.sx + lane.hx * 24, lane.sy + lane.hy * 24, Math.atan2(lane.hy, lane.hx));
  const operator = spawnPed(scene, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const pickup = spawnVehicle(scene, vehicleIndex('sedan'), next.x, next.y, 0);
  let progress = 0;
  for (let i = 0; i < 300 && progress < 52; i++) {
    scene.time += 1/30; scene.rebuildHashes();
    driveTo(scene, truck, operator, next.x, next.y, 1/30, {speed: 14, stopAt: 5, ram: false, pickup});
    stepVehicle(truck.body, truck.spec, truck.ctl, 1/30, scene.statics, true);
    const dx = truck.body.x - lane.sx, dy = truck.body.y - lane.sy;
    assert(Math.abs(dy * lane.hx - dx * lane.hy) < 0.4, 'track incoming lane on a clear road');
    progress = dx * lane.hx + dy * lane.hy;
  }
  assert(progress >= 52);
} });

// A diagonal pickup on the crosswalk adjacent to the impound, as in the corner playtest.
function crosswalk(blocked: boolean) {
  const scene = new World(1337), yard = impound(scene.city)!;
  const corner = scene.map.nearestNode(yard.x, yard.y);
  const target = spawnVehicle(scene, vehicleIndex('pickup'), corner.x + 3, corner.y - corner.wh / 2, 0.45, 3, {owner: 'test:crosswalk'});
  updateTowing(scene, 1/30);
  const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
  const apron = driveways(scene.map).get(yard.lot)!;
  let returnedThroughGate = false;
  let crossedDrive = false, road = false, reversed = false, alternate = false;
  const obstacleX = corner.x + 14, obstacleY = corner.y - 1.8;
  const obstacle = blocked ? spawnVehicle(scene, vehicleIndex('sedan'), obstacleX, obstacleY, Math.PI) : undefined;
  const street = scene.map.nearestSegment(yard.x, yard.y);
  const dir = street.seg.axis === 'h' ? -yard.fy : yard.fx;
  const near = laneOf(scene, street.seg, dir > 0 ? 1 : -1, street.seg.lanes - 1);
  const across = street.d + street.seg.width / 2 - 1.2;
  const parked = spawnVehicle(scene, vehicleIndex('sedan'), yard.x + yard.fx * across,
    yard.y + yard.fy * across, Math.atan2(-near.hy, -near.hx));
  const initial = { ...parked.body };
  // A parked vehicle between the corner and the yard gate constrained the
  // return in the playtest. Leave the driveway itself open.
  const curbX = yard.x + near.hx * 11 + yard.fx * (street.d - street.seg.width / 2 + 1.2);
  const curbY = yard.y + near.hy * 11 + yard.fy * (street.d - street.seg.width / 2 + 1.2);
  const curbCar = spawnVehicle(scene, vehicleIndex('sedan'), curbX, curbY, Math.atan2(near.hy, near.hx));
  let passing: typeof parked | undefined, passed = false, loaded = false;
  const drivers: {car: typeof truck; driver: ReturnType<typeof spawnPed>; hx: number; hy: number}[] = [];
  let sentTraffic = false;
  const yielded = new Set<number>();
  for (let tick = 0; tick < 30 * 290; tick++) {
    const depth = (truck.body.x-yard.x)*yard.fx + (truck.body.y-yard.y)*yard.fy;
    if (!blocked && !passing && !passed && truck.departureBay !== undefined && depth > -1) {
      const along = (yard.x-near.sx)*near.hx + (yard.y-near.sy)*near.hy - 20;
      passing = spawnVehicle(scene, vehicleIndex('sedan'), near.sx + near.hx*along,
        near.sy + near.hy*along, Math.atan2(near.hy, near.hx));
    }
    if (!blocked && !sentTraffic && loaded && Math.hypot(truck.body.x-yard.x, truck.body.y-yard.y) < 13) {
      for (const direction of [-1, 1] as const) {
        const l = laneOf(scene, street.seg, direction, street.seg.lanes - 1);
        const along = (yard.x-l.sx)*l.hx + (yard.y-l.sy)*l.hy - 24;
        const car = spawnVehicle(scene, vehicleIndex('sedan'), l.sx+l.hx*along, l.sy+l.hy*along, Math.atan2(l.hy,l.hx));
        const driver = spawnPed(scene, pedIndex('civilian'), car.body.x, car.body.y);
        seatPed(scene, driver, car, 0);
        car.body.vx = 4*l.hx; car.body.vy = 4*l.hy;
        drivers.push({car,driver,hx:l.hx,hy:l.hy});
      }
      sentTraffic = true;
    }
    for (const actor of drivers) {
      cruise(scene, actor.car, actor.driver, 1/30);
      if (Number.isFinite(yieldToFlatbed(scene, actor.car, actor.driver.ai!.drive!.pts))) yielded.add(actor.car.id);
    }
    if (passing) {
      passing.body.vx = 7 * near.hx;
      passing.body.vy = 7 * near.hy;
      const along = (passing.body.x-yard.x)*near.hx + (passing.body.y-yard.y)*near.hy;
      if (along > 18) {
        removeVehicle(scene, passing);
        passing = undefined;
        passed = true;
      }
    }
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene, 1/30);
    updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    assert(Math.hypot(curbCar.body.x-curbX, curbCar.body.y-curbY) < 0.05, 'truck clears occupied near curb');
    assert(Math.hypot(parked.body.x-initial.x, parked.body.y-initial.y) < 0.05, 'far curb car stays untouched');
    if (passing) {
      const box = (v: typeof truck) => ({ ...v.body, hl: v.spec.length / 2 + 0.02, hw: v.spec.width / 2 + 0.02 });
      assert(!obbVsObb(box(truck), box(passing)), 'yield to moving traffic at the driveway');
    }
    for (const actor of drivers) {
      const box = (v: typeof truck) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
      assert(!obbVsObb(box(truck), box(actor.car)), 'approaching drivers give the loaded flatbed turning room');
    }
    loaded ||= target.towedBy === truck.id;
    if (loaded && scene.registry.get(target)?.slot) break;
    if (loaded) {
      const b = truck.body;
      const fromGate = (b.x-yard.x)*yard.fx + (b.y-yard.y)*yard.fy;
      if (fromGate > 0 && !scene.map.onRoad(b.x,b.y) && Math.hypot(b.x-yard.x,b.y-yard.y) < 16) {
        assert(insideApron(apron, b.x, b.y), 'loaded truck enters through driveway');
        returnedThroughGate = true;
      }
      continue;
    }
    const b = truck.body;
    if (!road || Math.hypot(b.x-yard.x,b.y-yard.y) < 16) {
      for (const end of [-1, 1]) for (const side of [-1, 1]) {
        const x = b.x + end * truck.spec.length*0.35 * Math.cos(b.angle) - side * truck.spec.width*0.46 * Math.sin(b.angle);
        const y = b.y + end * truck.spec.length*0.35 * Math.sin(b.angle) + side * truck.spec.width*0.46 * Math.cos(b.angle);
        if ((x-yard.x)*yard.fx+(y-yard.y)*yard.fy>0 && !scene.map.onRoad(x,y))
          assert(insideApron(apron, x, y), 'wheels cross the sidewalk on the apron');
      }
    }
    if (!road) {
      const depth = (b.x - yard.x) * yard.fx + (b.y - yard.y) * yard.fy;
      if (depth > 0 && !scene.map.onRoad(b.x,b.y)) {
        assert(insideApron(apron, b.x, b.y), 'exit through driveway instead of cutting across sidewalk');
        crossedDrive = true;
      }
      road = scene.map.onRoad(b.x,b.y);
    }
    if (obstacle) {
      assert(Math.hypot(obstacle.body.x-obstacleX, obstacle.body.y-obstacleY) < 0.05, 'recover without pushing the blocking car');
      reversed ||= b.vx*Math.cos(b.angle) + b.vy*Math.sin(b.angle) < -0.4;
      alternate ||= reversed && Math.abs(b.y-obstacle.body.y) > truck.spec.width;
    }
  }
  assert(crossedDrive && road && (blocked || passed), 'leave through the driveway after passing traffic clears');
  assert(loaded, 'load the adjacent crosswalk pickup');
  assert(returnedThroughGate, 'return through the driveway with the load');
  assert(scene.registry.get(target)?.slot, 'unload into the reserved impound slot within 290 seconds');
  console.log('Crosswalk', blocked ? 'blocked' : 'clear', scene.time.toFixed(2), 'seconds');
  if (!blocked) {
    assert(sentTraffic && yielded.size === 2, 'both approaches leave the flatbed room');
    const waiting = drivers.map(a => ({...a.car.body}));
    for (let tick = 0; tick < 600; tick++) {
      scene.time += 1/30; scene.rebuildHashes();
      updateTowing(scene, 1/30);
      for (const actor of drivers) cruise(scene, actor.car, actor.driver, 1/30);
      updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    }
    assert(drivers.every((a,i) => Math.hypot(a.car.body.x-waiting[i].x, a.car.body.y-waiting[i].y)>10),
      'waiting traffic resumes after the flatbed clears the entrance');
  }
  if (blocked) assert(obstacle && reversed && alternate, 'back out of blocked approach and use a different line');
}
// One ordinary run plus scarce planning time. Keep the same driving,
// clearance, delivery deadline and waiting-traffic assertions at every rate.
isolated('crosswalk', () => {
  for (const rate of [0, 2, 5]) for (const blocked of [false, true]) {
    let stamp = 0;
    const clock = rate ? mock.method(performance, 'now', () => stamp += rate) : undefined;
    try { crosswalk(blocked); } finally { clock?.mock.restore(); }
  }
});

// A flatbed angled across the western crosswalk, with a van beside
// its rear quarter and another car behind the van (night-time playtest).
isolated('merges', () => { for (const leg of ['pickup', 'delivery', 'standby']) {
  const loaded = leg === 'delivery';
  const scene = new World(1337);
  const yard = impound(scene.city)!;
  // The junction nearest the yard with a street running west from it, long enough for the job: the
  // pickup 80 m along it stays mid-block, well clear of the next corner.
  const west = (n: typeof scene.city.nodes[number]) => n.segs.some(id => {
    const s = scene.city.segs[id];
    return s.axis === 'h' && s.b === n.id && !s.alley && s.x1 - s.x0 > 120;
  });
  const junction = scene.city.nodes.filter(west).reduce((a, b) =>
    Math.hypot(a.x-yard.x, a.y-yard.y) < Math.hypot(b.x-yard.x, b.y-yard.y) ? a : b);
  const x = junction.x - 4, y = junction.y + 2;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, 0.8);
  const operator = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const dest = {x:junction.x - 80, y:junction.y};
  const jobCar = leg === 'standby' ? undefined : spawnVehicle(scene, vehicleIndex('pickup'), loaded ? x : dest.x, loaded ? y : dest.y, truck.body.angle);
  if (loaded && jobCar) jobCar.towedBy = truck.id;
  const van = spawnVehicle(scene, vehicleIndex('van'), x - 4.8, y + 2.4, 0);
  const follower = spawnVehicle(scene, vehicleIndex('sedan'), van.body.x - 6, van.body.y, 0);
  const goal = {speed:12, ram:false, stopAt:leg === 'pickup' ? 7 : 2,
    pickup:leg === 'pickup' ? jobCar : undefined, load:loaded ? jobCar : undefined};
  let arrived = false;
  for (let tick = 0; tick < 30 * 60; tick++) {
    scene.time += 1/30; scene.rebuildHashes();
    const dist = driveTo(scene, truck, operator, dest.x, dest.y, 1/30,
      goal);
    updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    assert(Math.hypot(van.body.x-(x-4.8), van.body.y-(y+2.4)) < 0.05, 'flatbed clears the leading van');
    assert(Math.hypot(follower.body.x-(x-10.8), follower.body.y-(y+2.4)) < 0.05, 'the line stays in place');
    if (dist < goal.stopAt + 2) { arrived = true; break; }
  }
  assert(arrived, `flatbed clears the diagonal junction on the ${leg} leg`);
} });

// The center is outside the old recovery radius, but the tail covers the
// western crosswalk. Neither bumper has clearance until the lead taxi moves.
isolated('merges', () => { for (const loaded of [false, true]) {
  const scene = new World(1337);
  const node = scene.city.nodes.find(n => n.lights && n.segs.length === 4)!;
  const x = node.x - node.wv / 2 - 4, y = node.y - 1.8;
  const angle = Math.PI + 0.14;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, angle);
  const driver = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, driver, truck, 0);
  truck.recoveryDriver = driver.id;
  const dest = { x: x - 43, y };
  const jobCar = spawnVehicle(scene, vehicleIndex('pickup'), loaded ? x : dest.x, y, angle);
  if (loaded) jobCar.towedBy = truck.id;
  const gap = (truck.spec.length + VEHICLES[vehicleIndex('taxi')].length) / 2 + 0.15;
  const taxis = [-1, 1].map(sign => spawnVehicle(scene, vehicleIndex('taxi'),
    x + sign * gap * Math.cos(angle), y + sign * gap * Math.sin(angle), angle));
  const parked = taxis.map(car => ({...car.body}));
  const through = spawnVehicle(scene, vehicleIndex('sedan'), x - 16, node.y + 1.8, 0);
  const throughDriver = spawnPed(scene, pedIndex('civilian'), through.body.x, through.body.y);
  seatPed(scene, throughDriver, through, 0);
  let recovered = false, cleared = false;
  for (let tick = 0; tick < 30 * 45; tick++) {
    if (tick === 180) removeVehicle(scene, taxis[1]);
    cruise(scene, through, throughDriver, 1/30);
    scene.time += 1/30;
    scene.rebuildHashes();
    const distance = driveTo(scene, truck, driver, dest.x, dest.y, 1/30,
      {stopAt: 7, ram:false, speed:12, pickup:loaded ? undefined : jobCar, load:loaded ? jobCar : undefined});
    if (tick < 180) {
      recovered ||= driver.ai!.drive!.why.startsWith('tow recovery');
      assert(Math.hypot(truck.body.x-x, truck.body.y-y) < 0.6, 'boxed truck waits');
    }
    updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    for (const [i, car] of taxis.entries()) {
      assert(Math.hypot(car.body.x-parked[i].x, car.body.y-parked[i].y) < 0.05, 'truck never pushes a taxi');
    }
    if (distance < 10) { cleared = true; break; }
  }
  assert(through.body.x > x, 'unaffected opposing driver passes the flatbed');
  assert(recovered && cleared, 'truck detects a crosswalk under its tail and leaves when the taxi moves');
} });

// A car left diagonally in a lot entrance is outside the travel lanes.
// A manually parked neighbor has no slot claim but fits within its stripes.
isolated('merges', () => { for (const angledExit of [false, true]) {
  const scene = new World(1337), yard = impound(scene.city)!;
  const [lot, gate] = [...driveways(scene.map)].filter(([id]) => id !== yard.lot)
    .sort(([,a], [,b]) => Math.hypot(a.x-yard.x, a.y-yard.y) - Math.hypot(b.x-yard.x, b.y-yard.y))[0];
  const bay = scene.city.parking.find(s => s.lot === lot)!;
  const sedan = vehicleIndex('sedan');
  const parked = spawnVehicle(scene, sedan, bay.x + 0.1, bay.y, bay.angle + Math.PI, 0, {owner:'house:1'});
  const car = spawnVehicle(scene, sedan, gate.x + gate.fx * gate.span / 2, gate.y + gate.fy * gate.span / 2,
    Math.atan2(gate.fy, gate.fx) + 0.78, 0, {owner:'house:2'});
  assert(!obstructsRoad(scene, car.body.x, car.body.y, car.body.angle, car.spec));
  const curb = scene.city.parking.filter(s => s.lot === undefined && !restrictedCurb(scene.map,s.x,s.y,5) &&
    (s.y-gate.y)*gate.fx-(s.x-gate.x)*gate.fy > 0 &&
    Math.abs((s.x-gate.x)*gate.fx+(s.y-gate.y)*gate.fy-gate.span) < 2.5)
    .sort((a,b) => Math.hypot(a.x-gate.x,a.y-gate.y)-Math.hypot(b.x-gate.x,b.y-gate.y)).slice(0,3);
  for (const spot of curb) spawnVehicle(scene,sedan,spot.x,spot.y,spot.angle,0,{owner:'house:3'});
  let approachTick: number | undefined;
  const occupant = spawnPed(scene, pedIndex('civilian'), car.body.x, car.body.y);
  seatPed(scene, occupant, car, 1);
  updateTowing(scene, 1/30);
  scene.time += 23;
  updateTowing(scene, 1/30);
  assert(!activeTow(scene), 'passenger and legally parked neighbor are left alone');
  unseatPed(scene, occupant, false);
  occupant.body.x = bay.x; occupant.body.y = bay.y;
  const record = scene.registry.get(car)!;
  let hitched = false, reversed = false, crossedApron = false, merged = false;
  for (let i = 0; i < 30 * 288 && !(record.impoundBay !== undefined && record.slot); i++) {
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene, 1/30);
    updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    const rig = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
    if (!hitched && Math.hypot(rig.body.x-car.body.x,rig.body.y-car.body.y) < 18) {
      approachTick ??= i;
      const vf = rig.body.vx*Math.cos(rig.body.angle) + rig.body.vy*Math.sin(rig.body.angle);
      assert(vf > -0.5, 'pull forward past the driveway without rocking across traffic');
      if (car.towedBy) assert(i-approachTick < 6*30, 'get the bed into reach on the first approach');
    }
    if (angledExit && car.towedBy) {
      const truck = scene.vehicles.get(car.towedBy)!;
      const b = truck.body;
      if (!hitched) {
        // Reproduce the loaded cab pointing at the sidewalk beside the opening.
        Object.assign(b, {x: gate.x - 4*gate.fx - 3*gate.fy, y: gate.y - 4*gate.fy + 3*gate.fx,
          angle: Math.atan2(gate.fy, gate.fx) + 0.75, vx: 0, vy: 0, av: 0});
      }
      if (!merged && b.vx*Math.cos(b.angle) + b.vy*Math.sin(b.angle) < -0.3) reversed = true;
      if (!merged) {
        const depth = (b.x-gate.x)*gate.fx + (b.y-gate.y)*gate.fy;
        if (depth > 0 && depth < gate.span) {
          assert(insideApron(gate, b.x, b.y), 'loaded truck crosses the sidewalk through the driveway');
          crossedApron = true;
        }
        if (crossedApron && truck.departureBay === undefined) {
          for (const end of [-1, 1]) for (const side of [-1, 1]) {
            const along = end * truck.spec.length / 2, across = side * truck.spec.width / 2;
            assert(scene.map.onRoad(b.x + along*Math.cos(b.angle) - across*Math.sin(b.angle),
              b.y + along*Math.sin(b.angle) + across*Math.cos(b.angle)), 'entire flatbed clears the curb before handoff');
          }
          merged = true;
        }
      }
    }
    hitched ||= !!car.towedBy;
    assert.equal(scene.registry.get(parked)!.towReservation, undefined);
  }
  assert(hitched && record.impoundBay !== undefined && record.slot === 'parking:' + record.impoundBay, 'driveway pickup delivered to impound');
  if (angledExit) assert(reversed && merged, 'loaded truck backs up, realigns and merges');
} });

// Stage the reported pickup with the truck's center already in the street
// and the target at its tail. Drive both approaches during the winch and merge.
isolated('driveways', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const [, gate] = [...driveways(scene.map)].filter(([id]) => id !== yard.lot)
    .sort(([,a], [,b]) => Math.hypot(a.x-yard.x, a.y-yard.y) - Math.hypot(b.x-yard.x, b.y-yard.y))[0];
  const road = scene.map.nearestSegment(gate.x,gate.y).seg;
  const heading = Math.atan2(gate.fy, gate.fx);
  const car = spawnVehicle(scene, vehicleIndex('sedan'), gate.x + (gate.span+0.5)*gate.fx,
    gate.y + (gate.span+0.5)*gate.fy, heading + 0.3, 0, {owner:'house:2'});
  const record = scene.registry.get(car)!;
  const traffic: {car: Vehicle; ped: ReturnType<typeof spawnPed>}[] = [];
  let staged = false, loaded = false, merged = false;
  for (let i = 0; i < 30*288 && !record.slot; i++) {
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene, 1/30);
    const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
    if (!staged && activeTow(scene) && truck.departureBay === undefined) {
      const gap = (truck.spec.length+car.spec.length)/2+0.7;
      Object.assign(truck.body, {x:car.body.x+gap*gate.fx, y:car.body.y+gap*gate.fy, angle:heading, vx:0, vy:0, av:0});
      for (const dir of [-1,1] as const) {
        const lane = laneOf(scene, road, dir, 0);
        const along = (gate.x-lane.sx)*lane.hx + (gate.y-lane.sy)*lane.hy - 26;
        const v = spawnVehicle(scene, car.type, lane.sx+along*lane.hx, lane.sy+along*lane.hy, Math.atan2(lane.hy,lane.hx));
        const ped = spawnPed(scene, pedIndex('civilian'), v.body.x, v.body.y);
        seatPed(scene,ped,v,0);
        traffic.push({car:v,ped});
      }
      staged = true;
    }
    for (const actor of traffic) cruise(scene, actor.car, actor.ped, 1/30);
    updateVehicles(scene,1/30); scene.rebuildHashes(); resolveContacts(scene);
    if (car.towedBy && !merged) {
      if (!loaded) assert(truck.departureBay !== undefined, 'reserve the street-side exit before winching');
      loaded = true;
      for (const actor of traffic) assert(!obbVsObb(
        {...truck.body, hl:truck.spec.length/2, hw:truck.spec.width/2},
        {...actor.car.body, hl:actor.car.spec.length/2, hw:actor.car.spec.width/2}), 'traffic clears the loaded truck');
      if (truck.departureBay === undefined) {
        assert(Math.abs(Math.cos(truck.body.angle-heading)) < 0.16, 'finish the turn before road routing');
        merged = true;
      }
    }
  }
  assert(staged && merged && record.slot === 'parking:' + record.impoundBay, 'deliver after a broadside driveway pickup');
});

// The cab straddles the curb at hitch time, with a parked taxi ahead.
isolated('driveways', () => {
  const scene = new World(1337);
  const gate = [...driveways(scene.map).values()].find(g => g.fy === 1 &&
    Math.abs(scene.map.nearestNode(g.x, g.y).x - g.x) > 30)!;
  const y = gate.y + gate.span - 0.1;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), gate.x, y, Math.PI);
  const target = spawnVehicle(scene, vehicleIndex('sedan'), gate.x + 4, y, 0.5);
  const taxi = spawnVehicle(scene, vehicleIndex('taxi'), gate.x - 13, y + 0.8, Math.PI);
  scene.rebuildHashes();
  let stamp = 0;
  const clock = mock.method(performance, 'now', () => stamp += 5);
  try {
    assert.equal(preparePickupExit(scene, truck, target), undefined, 'yield before exhausting the loaded merge search');
    assert.equal(truck.departureBay, undefined, 'no commitment to an incomplete merge');
  } finally { clock.mock.restore(); }
  let ready: boolean | undefined;
  for (let i = 0; i < 300 && ready === undefined; i++) {
    scene.time += 1 / 30;
    ready = preparePickupExit(scene, truck, target);
  }
  assert(ready && truck.departureBay !== undefined,
    'plan the curbside merge at pickup');
  target.towedBy = truck.id;
  for (let i = 0; i < 30*15 && truck.departureBay !== undefined; i++) {
    scene.time += 1/30;
    scene.rebuildHashes();
    leaveParking(scene, truck, 1/30);
    stepVehicle(truck.body, truck.spec, truck.ctl, 1/30, scene.statics, true);
    assert(!obbVsObb({...truck.body, hl: truck.spec.length/2, hw: truck.spec.width/2},
      {...taxi.body, hl: taxi.spec.length/2, hw: taxi.spec.width/2}), 'merge without contacting the taxi');
  }
  assert.equal(truck.departureBay, undefined, 'finish the loaded merge while the taxi remains parked');
});

// A driveway pickup one block from a flatbed whose rear corner overhangs
// the sidewalk. The lead sedan clears after six seconds of bumper-to-bumper traffic.
isolated('driveways', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const [, gate] = [...driveways(scene.map)].filter(([id, g]) => {
    const road = scene.map.nearestSegment(g.x, g.y).seg;
    const upstream = scene.city.nodes[g.fx - g.fy > 0 ? road.a : road.b];
    const along = (g.y - upstream.y) * g.fx - (g.x - upstream.x) * g.fy;
    return id !== yard.lot && along > 40 && along < 50;
  }).sort(([,a], [,b]) => Math.hypot(a.x-yard.x, a.y-yard.y) - Math.hypot(b.x-yard.x, b.y-yard.y))[0];
  const road = scene.map.nearestSegment(gate.x, gate.y).seg;
  const hx = -gate.fy, hy = gate.fx;
  const node = scene.city.nodes[hx + hy > 0 ? road.a : road.b];
  const along = (road.axis === 'h' ? node.wv : node.wh) / 2 + 4.5;
  const side = road.width / 2 - 0.8;
  const x = node.x + along * hx - side * hy, y = node.y + along * hy + side * hx;
  const angle = Math.atan2(hy, hx) - 0.24;
  const sedan = vehicleIndex('sedan');
  const car = spawnVehicle(scene, sedan, gate.x + gate.fx * gate.span / 2,
    gate.y + gate.fy * gate.span / 2, Math.atan2(hy, hx) + 0.15, 0, {owner:'house:2'});
  const record = scene.registry.get(car)!;
  let sceneTick: number | undefined, lead: typeof car | undefined, rear: typeof car | undefined;
  let hitched = false;
  for (let tick = 0; tick < 30 * 288 && !record.slot; tick++) {
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene, 1/30);
    const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
    if (activeTow(scene) && truck.departureBay === undefined && sceneTick === undefined) {
      Object.assign(truck.body, {x, y, angle, vx:0, vy:0, av:0});
      const gap = (truck.spec.length + car.spec.length) / 2 + 0.2;
      const dx = Math.cos(angle) * gap, dy = Math.sin(angle) * gap;
      lead = spawnVehicle(scene, sedan, x + dx, y + dy, angle);
      rear = spawnVehicle(scene, sedan, x - dx, y - dy, angle);
      sceneTick = tick;
    }
    if (sceneTick !== undefined && tick - sceneTick === 180) removeVehicle(scene, lead!);
    updateVehicles(scene, 1/30); scene.rebuildHashes(); resolveContacts(scene);
    if (rear) assert(Math.hypot(rear.body.vx, rear.body.vy) < 0.1, 'truck leaves rear bumper clear');
    hitched ||= !!car.towedBy;
  }
  assert(sceneTick !== undefined && hitched && record.slot === 'parking:' + record.impoundBay,
    'flatbed leaves the curb after the line clears and delivers the driveway pickup');
});

// Civilian AI asks for the shared planner before municipal services each tick.
isolated('driveways', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const spot = scene.city.parking.find(s => s.lot !== undefined && Math.hypot(s.x-yard.x, s.y-yard.y) > 100)!;
  const commuter = spawnVehicle(scene, vehicleIndex('sedan'), spot.x, spot.y, spot.angle + 0.3);
  const stand = yard.standby;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), stand.x, stand.y, stand.angle);
  const operator = spawnPed(scene, pedIndex('civilian'), stand.x, stand.y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  truck.departureBay = yard.reserved[1];
  scene.rebuildHashes();
  let probes = 0;
  const resolve = scene.statics.resolveObb.bind(scene.statics);
  scene.statics.resolveObb = (...args) => { probes++; return resolve(...args); };
  const clock = mock.method(performance, 'now', () => probes * 0.01);
  try {
    for (let tick = 1; tick <= 3; tick++) {
      scene.time += 1/30;
      const start = probes;
      // A fresh request on each tick models continuously waiting civilian drivers.
      finishParking(scene, commuter, { ...spot }, 1/30);
      const afterCivilian = probes;
      leaveParking(scene, truck, 1/30);
      if (tick === 2) {
        assert(afterCivilian-start < 10 && probes-afterCivilian >= 10, 'blocked flatbed receives the next shared search');
      } else {
        assert(afterCivilian-start >= 10 && probes-afterCivilian < 10, 'civilian drivers retain the surrounding search turns');
      }
    }
  } finally { clock.mock.restore(); }
});

// In a saved Bayhaven room a sedan stopped across the flatbed's lane
// 36 m before an all-way stop. The truck still owes a full stop after passing.
isolated('driveways', () => {
  const scene = new World(1337);
  const node = scene.map.nearestNode(1381, 850);
  const road = scene.city.segs[node.segs.find(i => scene.city.segs[i].axis === 'h' && scene.city.segs[i].b === node.id)!];
  const lane = laneOf(scene, road, 1, 0);
  assert(hasStopSign(node, 'h'));
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), lane.ex - 40.32, lane.ey, 0);
  const driver = spawnPed(scene, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(scene, driver, truck, 0);
  truck.recoveryDriver = driver.id;
  const blocker = spawnVehicle(scene, vehicleIndex('sedan'), truck.body.x + 6.14, truck.body.y + 0.19, Math.PI/2);
  seatPed(scene, spawnPed(scene, pedIndex('civilian'), blocker.body.x, blocker.body.y), blocker, 0);
  const target = spawnVehicle(scene, vehicleIndex('van'), node.x + 90, lane.ey, 0);
  const box = (v: Vehicle) => ({ ...v.body, hl:v.spec.length/2, hw:v.spec.width/2 });
  let stopped = 0, completedStop = false, reachedPickup = false;
  for (let tick = 0; tick < 30*135 && !reachedPickup; tick++) {
    scene.time += 1/30;
    blocker.idleT += 1/30;
    scene.rebuildHashes();
    driveTo(scene, truck, driver, target.body.x, target.body.y, 1/30, { stopAt: 6, ram: false, speed: 14, pickup: target });
    stepVehicle(truck.body, truck.spec, truck.ctl, 1/30, scene.statics, true);
    assert(!obbVsObb(box(truck), box(blocker)), 'pass the sideways sedan without contact');
    const front = truck.body.x + truck.spec.length/2 * Math.cos(truck.body.angle);
    stopped = Math.abs(front-lane.ex) < 2 && Math.hypot(truck.body.vx, truck.body.vy) < 0.2 ? stopped+1/30 : 0;
    completedStop ||= stopped >= 0.8;
    if (front > lane.ex+0.2) assert(completedStop, 'stop at the line after clearing the obstruction');
    reachedPickup = Math.hypot(truck.body.x-target.body.x, truck.body.y-target.body.y) < 10;
  }
  assert(reachedPickup, 'drive past the stop sign to the pickup');
});

// The flatbed approaches a driveway on the next street. A stationary line of cars
// fills the exit lane. Depending on the scenario it clears or forces a detour.
isolated('queues', () => { for (const scenario of ['queue opens', 'queue stays', 'plan alternate', 'original reopens']) {
  const persistentQueue = scenario !== 'queue opens';
  const scene = new World(1337);
  const [gate, road, node] = [...driveways(scene.map).values()].flatMap(gate => {
    const road = scene.map.nearestSegment(gate.x, gate.y).seg;
    return [road.a, road.b].map(id => [gate, road, scene.city.nodes[id]] as const);
  }).find(([gate, road, n]) => road.lanes === 1 && n.segs.length === 4 &&
    Math.hypot(n.x-gate.x, n.y-gate.y) < 42 && Math.hypot(n.x-gate.x, n.y-gate.y) > 22)!;
  const out = laneOf(scene, road, road.a === node.id ? 1 : -1, 0);
  const incoming = node.segs.map(id => scene.city.segs[id]).find(seg => {
    const dir = seg.b === node.id ? 1 : -1;
    const cross = seg.axis === 'h' ? dir*out.hy : -dir*out.hx;
    return cross > 0;
  })!;
  const lane = laneOf(scene, incoming, incoming.b === node.id ? 1 : -1, 0);
  const x = lane.ex - lane.hx*6, y = lane.ey - lane.hy*6;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), x, y, Math.atan2(lane.hy, lane.hx));
  const operator = spawnPed(scene, pedIndex('civilian'), x, y);
  seatPed(scene, operator, truck, 0);
  truck.recoveryDriver = operator.id;
  const target = spawnVehicle(scene, vehicleIndex('sedan'), gate.x, gate.y, 0.5);
  const queue = [3, 10, 17].map(d => spawnVehicle(scene, vehicleIndex('sedan'),
    out.sx + d*out.hx, out.sy + d*out.hy, Math.atan2(out.hy,out.hx)));
  let cleared = false;
  const box = (v: typeof truck) => ({...v.body, hl:v.spec.length/2, hw:v.spec.width/2});
  const clearedLane = (exit: typeof lane) => {
    const dx = truck.body.x - exit.sx, dy = truck.body.y - exit.sy;
    return dx*exit.hx + dy*exit.hy > truck.spec.length/2 && Math.abs(dx*exit.hy - dy*exit.hx) < 1 &&
      Math.cos(truck.body.angle - Math.atan2(exit.hy, exit.hx)) > 0.98;
  };
  const otherExits = node.segs.filter(id => id !== incoming.id && id !== road.id)
    .map(id => laneOf(scene, scene.city.segs[id], scene.city.segs[id].a === node.id ? 1 : -1, 0));
  if (scenario === 'plan alternate' || scenario === 'original reopens') {
    // Charge each physics clearance probe 0.01 ms. The flatbed must yield
    // inside an expensive turn search regardless of host speed.
    const drive = newDrive(scene, truck);
    const resolve = scene.statics.resolveObb.bind(scene.statics);
    let checks = 0, clockMs = 0, slices = 0;
    scene.statics.resolveObb = (...args) => { checks++; clockMs += 0.01; return resolve(...args); };
    const clock = mock.method(performance, 'now', () => clockMs);
    try {
      for (let tick = 0; tick < 30*40; tick++) {
        scene.time += 1/30;
        scene.rebuildHashes();
        checks = 0;
        const turning = turnToPickup(scene, truck, drive, target, 1/30);
        assert(checks <= 250, 'one update yields before exhausting a pickup turn search');
        const turn = pickupTurnState(drive);
        if (checks >= 100 && truck.ctl.handbrake && !turn?.via) {
          slices++;
          if (slices === 1 && scenario === 'original reopens') {
            assert(turn?.alternatives?.length, 'the line clears while an alternative is still being planned');
            for (const car of queue) removeVehicle(scene, car);
          }
        }
        if (scenario === 'original reopens' && slices > 1) {
          assert(turn && !turn.alternatives && !turn.via, 'discard the pending detour when the original exit opens');
          break;
        }
        if (!turning) break;
        updateVehicles(scene, 1/30);
        for (const car of queue) if (scene.vehicles.has(car.id)) assert(!obbVsObb(box(truck), box(car)));
      }
      assert(slices > 1, 'the stopped truck resumes its search on later ticks');
      if (scenario === 'plan alternate') {
        const turn = pickupTurnState(drive);
        assert(turn?.via && turn.cleared !== undefined, 'the truck finishes the alternate turn past the line');
      }
    } finally { clock.mock.restore(); }
    if (scenario === 'original reopens') {
      operator.ai!.drive = drive;
      for (let tick = 0; tick < 30*45 && !cleared; tick++) {
        scene.time += 1/30;
        scene.rebuildHashes();
        driveTo(scene, truck, operator, target.body.x, target.body.y, 1/30, { stopAt: 6, ram: false, speed: 14, pickup: target });
        updateVehicles(scene, 1/30);
        cleared = clearedLane(out);
      }
      assert(cleared, 'the flatbed takes the reopened pickup lane with its original dispatch');
    }
    continue;
  }
  for (let tick = 0; tick < 30*28; tick++) {
    if (!persistentQueue && tick === 150) for (const vehicle of queue) removeVehicle(scene, vehicle);
    scene.time += 1/30;
    scene.rebuildHashes();
    driveTo(scene, truck, operator, target.body.x, target.body.y, 1/30,
      {stopAt: 6, ram:false, speed:14, pickup:target});
    updateVehicles(scene, 1/30);
    if (tick < 150) assert(Math.hypot(truck.body.x-x,truck.body.y-y) < 0.5, 'wait outside the blocked pickup turn');
    if (persistentQueue || tick < 150) {
      for (const car of queue) assert(!obbVsObb(box(truck), box(car)), 'the line is never pushed aside');
    }
    cleared = persistentQueue ? otherExits.some(clearedLane) : clearedLane(out);
    if (cleared) break;
  }
  assert(cleared, persistentQueue ? 'take a clear alternate exit past a persistent line of cars' : 'finish the pickup turn when the gap opens');
} });

// A previously valid curb slot at a corner stays addressable in old saves,
// but an empty car there is dispatched for towing. A legal neighbor stays.
isolated('curbs', () => {
  const scene = new World(1337);
  const curb = scene.city.parking.filter(p => p.lot === undefined);
  const spec = VEHICLES[vehicleIndex('sedan')];
  const illegal = curb.find(p => restrictedCurb(scene.map, p.x, p.y, spec.length))!;
  const legal = curb.find(p => !restrictedCurb(scene.map, p.x, p.y, spec.length))!;
  const cars = [illegal, legal].map(p => spawnVehicle(scene, vehicleIndex('sedan'),
    p.x, p.y, p.angle, -1, {owner:'house:test'}));
  assert(!legallyParked(scene, cars[0]) && legallyParked(scene, cars[1]));
  for (let i = 0; i < 24 && !activeTow(scene); i++) {
    scene.time++; scene.rebuildHashes(); updateTowing(scene, 1/30);
  }
  assert(scene.registry.get(cars[0])?.towReservation !== undefined);
  assert(scene.registry.get(cars[1])?.towReservation === undefined);
});

// Recover an unoccupied sedan deep in a full public lot through its driveway.
isolated('curbs', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const [lot, gate] = [...driveways(scene.map)].filter(([id]) => id !== yard.lot && lotLayout(scene.city.lots[id])!.length > 18)
    .sort(([,a], [,b]) => Math.hypot(a.x-yard.x, a.y-yard.y) - Math.hypot(b.x-yard.x, b.y-yard.y))[0];
  const depth = lotLayout(scene.city.lots[lot])!.length * 0.65;
  const car = spawnVehicle(scene, vehicleIndex('sedan'), gate.x - depth*gate.fx - gate.fy,
    gate.y - depth*gate.fy + gate.fx, Math.atan2(gate.fy,gate.fx)+0.1, 0, {owner:'house:2'});
  const record = scene.registry.get(car)!;
  const neighbours = scene.city.parking.filter(s => s.lot === lot).map(s =>
    spawnVehicle(scene, vehicleIndex('sedan'), s.x, s.y, s.angle, 1, {owner:'house:1'}));
  let hitched = false;
  for (let i = 0; i < 30*299 && !record.slot; i++) {
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene, 1/30);
    updateVehicles(scene,1/30); scene.rebuildHashes(); resolveContacts(scene);
    hitched ||= !!car.towedBy;
  }
  assert(hitched && record.slot === 'parking:' + record.impoundBay, 'remove the abandoned car from a full lot aisle and deliver it');
  assert(neighbours.every(v => legallyParked(scene,v)), 'the parked row stays in its stalls');
});

// A driver boxed against the side of a stopped flatbed must check the
// adjacent lane, then steer out when the oncoming vehicle clears.
isolated('curbs', () => {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === 'h' && s.parking && s.lanes === 1 && !s.alley && s.x1-s.x0 > 70)!;
  const lane = laneOf(scene, road, -1, 0), x = (road.x0+road.x1)/2;
  const truck = spawnVehicle(scene,vehicleIndex('towtruck'),x,lane.sy,Math.PI);
  const operator = spawnPed(scene,pedIndex('civilian'),x,lane.sy);
  seatPed(scene,operator,truck,0); truck.recoveryDriver = operator.id;
  const pickup = spawnVehicle(scene,vehicleIndex('pickup'),x+1.4,lane.sy+2.65,Math.PI);
  const driver = spawnPed(scene,pedIndex('civilian'),pickup.body.x,pickup.body.y);
  seatPed(scene,driver,pickup,0);
  const oncoming = spawnVehicle(scene,vehicleIndex('van'),x-10,pickup.body.y+1.5,0);
  oncoming.body.vx = 5;
  scene.rebuildHashes();
  assert(!clearFlatbedSide(scene,pickup,truck),'wait while oncoming traffic occupies the escape path');
  removeVehicle(scene,oncoming);
  let steeredOut = false;
  for (let tick = 0; tick < 30*10 && pickup.body.x > x-9; tick++) {
    scene.time += 1/30; scene.rebuildHashes(); cruise(scene,pickup,driver,1/30);
    steeredOut ||= driver.ai!.drive?.why === 'clearing side of flatbed';
    stepVehicle(pickup.body,pickup.spec,pickup.ctl,1/30,scene.statics,true);
    assert(!obbVsObb({...pickup.body, hl: pickup.spec.length/2, hw: pickup.spec.width/2},
      {...truck.body, hl: truck.spec.length/2, hw: truck.spec.width/2}), 'pickup clears the bed without contact');
  }
  assert(steeredOut && pickup.body.x < x-8,'occupied pickup drives clear of the stopped truck');
});

// Dispatch to a truck-sized obstruction near a junction, with the flatbed
// already parallel to it and another vehicle occupying the curb strip.
isolated('curbs', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const road = scene.city.segs.filter(s => s.axis === 'h' && s.parking && s.x1-s.x0 > 70)
    .sort((a,b) => Math.hypot(a.x0-yard.x,a.y0-yard.y)-Math.hypot(b.x0-yard.x,b.y0-yard.y))[0];
  const lane = laneOf(scene,road,-1,0), x = road.x0 + 23;
  const target = spawnVehicle(scene,vehicleIndex('pickup'),x,road.y0,Math.PI-0.16,0,{owner:'house:2'});
  const taxi = spawnVehicle(scene,vehicleIndex('taxi'),x-4,road.y0-road.width/2+1,Math.PI,0,{owner:'house:3'});
  const record = scene.registry.get(target)!;
  let staged = false, hitched = false;
  for (let tick=0; tick<30*299 && !record.slot; tick++) {
    scene.time += 1/30; scene.rebuildHashes(); updateTowing(scene,1/30);
    const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
    if (!staged && activeTow(scene) && truck.departureBay === undefined) {
      Object.assign(truck.body,{x:x-2, y:lane.sy-1, angle:target.body.angle, vx:0, vy:0, av:0});
      staged = true;
    }
    updateVehicles(scene,1/30); scene.rebuildHashes(); resolveContacts(scene);
    hitched ||= target.towedBy === truck.id;
  }
  assert(staged && hitched && record.slot === 'parking:'+record.impoundBay,'complete the parallel street pickup and delivery');
  assert(Math.abs(taxi.body.x-(x-4)) < 0.2,'flatbed leaves the curbside taxi in place');
});

// Loaded flatbed across a two-way street, parked car by its cab and lines of cars
// approaching from both sides. Let each driver run its own normal controller.
isolated('loaded', () => { for (const [angle, atCurb] of [[1.3,false], [2.88,false], [2.88,true]] as const) {
  const scene = new World(1337), yard = impound(scene.city)!;
  const road = scene.city.segs.filter(s => s.axis === 'h' && s.parking && s.lanes === 1 && !s.alley && s.x1-s.x0 > 95)
    .sort((a,b) => Math.hypot(a.x0-yard.x,a.y0-yard.y)-Math.hypot(b.x0-yard.x,b.y0-yard.y))[0];
  const x = (road.x0+road.x1)/2, y = road.y0, dt = 1/30;
  const startY = angle === 1.3 ? y+0.9 : y+road.width/2-2.7;
  const parkedX = x - (angle === 1.3 ? 5 : 8);
  const target = spawnVehicle(scene,vehicleIndex('pickup'),x,y,0,0,{owner:'house:1'});
  const parked = spawnVehicle(scene,vehicleIndex('sedan'),parkedX,y+road.width/2-1.25,0);
  const record = scene.registry.get(target)!;
  const traffic: {car:Vehicle; dir:number; crossed:boolean}[] = [];
  let staged = false, start = 0, clearTime = Infinity, gear = 0, changes = 0, revisits = 0, leftStart = false;
  const pedestrian = atCurb ? spawnPed(scene,pedIndex('civilian'),x+2,y+road.width/2+0.4) : undefined;
  for (let tick=0; tick<30*300 && !record.slot; tick++) {
    scene.time += dt; scene.rebuildHashes(); updateTowing(scene,dt);
    const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
    if (!staged && target.towedBy && truck.body.alt === 0 && target.body.alt === 1) {
      Object.assign(truck.body,{x,y:startY,angle,vx:0,vy:0,av:0});
      for (const dir of [1,-1] as const) for (const gap of [8,16]) {
        const lane = laneOf(scene,road,dir,0);
        const car = spawnVehicle(scene,vehicleIndex('sedan'),x-dir*gap,lane.sy,dir===1?0:Math.PI);
        seatPed(scene,spawnPed(scene,pedIndex('civilian'),car.body.x,car.body.y),car,0);
        traffic.push({car,dir,crossed:false});
      }
      staged = true; start = scene.time; scene.rebuildHashes();
    }
    for (const actor of traffic) {
      cruise(scene,actor.car,scene.peds.get(actor.car.seats[0])!,dt);
      actor.crossed ||= (actor.car.body.x-x)*actor.dir > 7;
    }
    updateVehicles(scene,dt); scene.rebuildHashes(); resolveContacts(scene);
    if (staged && clearTime === Infinity) {
      const b = truck.body;
      const along = b.vx*Math.cos(b.angle)+b.vy*Math.sin(b.angle);
      if (Math.abs(along) > 0.4) {
        if (gear && gear !== Math.sign(along)) changes++;
        gear = Math.sign(along);
      }
      const displacement = Math.hypot(b.x-x,b.y-startY);
      if (displacement > 2.5) leftStart = true;
      if (leftStart && displacement < 1 && Math.cos(b.angle-angle) > 0.97) { revisits++; leftStart = false; }
      if (Math.abs(b.x-x) > 10 && Math.abs(Math.sin(b.angle)) < 0.3) clearTime = scene.time-start;
      if (pedestrian) assert(!obbVsObb({...b, hl:truck.spec.length/2, hw:truck.spec.width/2},
        {...pedestrian.body, hl:0.45, hw:0.45}), 'keep the full flatbed clear of the pedestrian');
    }
    if (staged) assert(Math.hypot(parked.body.x-parkedX,parked.body.y-(y+road.width/2-1.25)) < 0.15,'leave the curbside car in place');
  }
  assert(clearTime < 25, 'clear the lane within 25 seconds of staging');
  assert(changes <= (atCurb ? 5 : 2) && revisits === 0, 'avoid repeated forward/reverse cycles');
  assert(staged && record.slot === 'parking:'+record.impoundBay,'deliver the crosswise street pickup');
  assert(traffic.every(actor => actor.crossed),'both lines clear the pickup site');
} });
// A stationary car immediately in front leaves the angled bed over the line.
// The only clear way back into lane starts behind the truck.
isolated('loaded', () => { for (const leg of ['pickup', 'standby']) {
  const scene = new World(1337);
  const road = scene.city.segs.find(s => s.axis === 'h' && s.lanes === 1 && !s.alley && s.x1-s.x0 > 80 && scene.city.nodes[s.b].lights)!;
  const lane = laneOf(scene,road,1,0);
  const x = lane.ex-18, y = road.y0+0.8;
  const truck = spawnVehicle(scene,vehicleIndex('towtruck'),x,y,0.22);
  const operator = spawnPed(scene,pedIndex('civilian'),x,y);
  seatPed(scene,operator,truck,0); truck.recoveryDriver = operator.id;
  const lead = spawnVehicle(scene,vehicleIndex('sedan'),x+(truck.spec.length+4.8)/2+0.6,lane.ey,0);
  seatPed(scene,spawnPed(scene,pedIndex('civilian'),lead.body.x,lead.body.y),lead,0);
  const pickup = leg === 'pickup' ? spawnVehicle(scene,vehicleIndex('sedan'),lane.to.x+45,lane.ey,0) : undefined;
  const rear = leg === 'standby' ? spawnVehicle(scene,vehicleIndex('sedan'),x-7.3,y,0) : undefined;
  let reversed = false, clear = false, inspectedSlice = false;
  for (let tick = 0; tick < 30*35 && !clear; tick++) {
    if (rear && tick === 180) removeVehicle(scene,rear);
    scene.time += 1/30; scene.rebuildHashes();
    // On a boxed-in standby truck, force one search expansion per slice.
    // Releasing the rear later must still let the same truck complete its turn.
    let elapsed = 0;
    const clock: Mock<typeof performance.now> | undefined = rear && !inspectedSlice ? mock.method(performance, 'now', () => elapsed += 5) : undefined;
    try {
      driveTo(scene,truck,operator,lane.to.x+45,lane.ey,1/30,{stopAt:2,ram:false,speed:10,pickup});
      if (clock && clock.mock.callCount()) {
        assert.equal(clock.mock.callCount(), 2, 'realignment yields after the first expansion hits the deadline');
        assert(truck.ctl.handbrake);
        inspectedSlice = true;
      }
    } finally { clock?.mock.restore(); }
    stepVehicle(truck.body,truck.spec,truck.ctl,1/30,scene.statics,true);
    const b = truck.body;
    const box = (v:Vehicle) => ({...v.body,hl:v.spec.length/2,hw:v.spec.width/2});
    assert(!obbVsObb(box(truck),box(lead)), 'hold clear of the stopped driver');
    assert(b.x+truck.spec.length/2 < lane.ex,'stay upstream of the junction');
    if (rear && tick < 180) {
      assert(!obbVsObb(box(truck),box(rear)), 'rear clearance is checked before reversing');
      assert(Math.abs(b.x-x)<0.6, 'hold until the rear opens');
    }
    reversed ||= b.vx < -0.4;
    clear = b.y-road.y0 > (Math.abs(Math.sin(b.angle))*truck.spec.length + Math.abs(Math.cos(b.angle))*truck.spec.width)/2 &&
      Math.abs(b.angle)<0.12;
  }
  if (rear) assert(inspectedSlice, 'the blocked standby truck used an incremental search');
  assert(reversed && clear, 'flatbed backs into its lane on '+leg);
} });
// A normal line at a signal is not a recovery job. Hold for longer than the
// road-escape timer, then follow both cars across when they move on green.
isolated('loaded', () => { for (const control of ['queue', 'red', 'stop']) {
  const scene = new World(1337);
  const node = scene.city.nodes.find(n => n.segs.length === 4 &&
    (control === 'stop' ? hasStopSign(n, 'h') : n.lights))!;
  const incoming = scene.city.segs[node.segs.find(id => scene.city.segs[id].axis === 'h' && scene.city.segs[id].b === node.id)!];
  const lane = laneOf(scene, incoming, 1, 0);
  const start = control === 'queue' ? 22 : 14;
  const truck = spawnVehicle(scene, vehicleIndex('towtruck'), lane.ex-start, lane.ey, 0);
  const driver = spawnPed(scene, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(scene,driver,truck,0);
  truck.recoveryDriver = driver.id;
  const load = spawnVehicle(scene, vehicleIndex('sedan'),truck.body.x,truck.body.y,0);
  load.towedBy = truck.id;
  const queue = (control === 'queue' ? [4,12] : []).map(gap => {
    const car = spawnVehicle(scene,vehicleIndex('sedan'),lane.ex-gap,lane.ey,0);
    seatPed(scene,spawnPed(scene,pedIndex('civilian'),car.body.x,car.body.y),car,0);
    return car;
  });
  scene.time = 22 - (node.id*3.7)%22 + 10;
  let stoppedTime = 0, crossed = false;
  for (let tick = 0; tick < 30*24 && !crossed; tick++) {
    const red = lightState(node,'h',scene.time) === 0;
    for (const car of queue) {
      if (!red) car.body.vx = 6;
      car.body.x += car.body.vx/30;
    }
    scene.rebuildHashes();
    driveTo(scene,truck,driver,node.x+45,lane.ey,1/30,{stopAt:1,ram:false,speed:10,load});
    stepVehicle(truck.body,truck.spec,truck.ctl,1/30,scene.statics,true);
    scene.time += 1/30;
    const bumper = truck.body.x + truck.spec.length/2;
    if (red) assert(bumper < lane.ex+0.2, 'front bumper remains behind red stop line');
    if (Math.abs(truck.body.vx)<0.2 && bumper > lane.ex-1.2) stoppedTime += 1/30;
    assert(Math.abs(truck.body.y-lane.ey)<0.7 && truck.body.vx > -0.1,'wait and proceed in the approach lane');
    if (control === 'stop' && bumper > lane.ex) assert(stoppedTime >= 0.78, 'stop before entering');
    crossed = truck.body.x > node.x + node.wv/2 + 3;
  }
  assert(crossed, 'tow truck clears the '+control+' approach');
} });

// A dispatched flatbed and a civilian approach two occupied cars wedged
// diagonally in a signalized box. Test both an open path and a blocked exit.
isolated('signals', () => { for (const scenario of ['clear lane', 'blocked exit', 'all exits blocked', 'held load']) {
  const blockedExit = scenario !== 'clear lane';
  const sealed = scenario === 'all exits blocked';
  const scene = new World(1337), yard = impound(scene.city)!;
  const distance = (p: {x: number; y: number}) => Math.hypot(p.x-yard.x, p.y-yard.y);
  // The nearest signalized crossing that isn't on the yard's own street: the wedged cars stand
  // between the truck and the job, not across the yard's gate.
  const yardStreet = scene.map.nearestSegment(yard.x, yard.y).seg.id;
  const node = scene.city.nodes.filter(n => n.lights && n.segs.length === 4 && n.wv >= 12 && n.wh >= 12 && !n.segs.includes(yardStreet))
    .sort((a,b) => distance(a)-distance(b))[0];
  const roads = node.segs.map(id => scene.city.segs[id]);
  const incoming = roads.find(r => r.axis === 'h' && r.b === node.id)!;
  const outgoing = roads.find(r => r.axis === 'h' && r.a === node.id)!;
  const entry = laneOf(scene, incoming, 1, 0), exit = laneOf(scene, outgoing, 1, 0);
  const target = spawnVehicle(scene, vehicleIndex('sedan'), exit.sx+35, exit.sy, 0, 3, {owner: 'test:stranded'});
  const record = scene.registry.get(target)!;
  const dt = 1/30;
  while (record.towReservation === undefined && scene.time < 120) {
    scene.time += dt; scene.rebuildHashes(); updateTowing(scene, dt);
  }
  const westbound = laneOf(scene, outgoing, -1, 0);
  const dispatched = scene.time;
  const bay = record.towReservation;
  assert(bay !== undefined, 'flatbed accepted the original call');
  // Start the assigned unit on the approach. Everything after this uses the
  // service controller, vehicle physics, contacts and the live impound registry.
  const truck = [...scene.vehicles.values()].find(v => v.recoveryDriver)!;
  cancelDeparture(truck);
  Object.assign(truck.body, {x: entry.ex-18, y: entry.ey, angle: 0, vx: 0, vy: 0, av: 0});
  const occupied = (x: number, y: number, angle: number) => {
    const car = spawnVehicle(scene, vehicleIndex('sedan'), x, y, angle);
    seatPed(scene, spawnPed(scene, pedIndex('civilian'), x, y), car, 0);
    car.ctl.handbrake = true;
    return car;
  };
  const blockers = blockedExit
    ? [occupied(exit.sx-2, exit.sy, 1.25), occupied(exit.sx+3, exit.sy, -0.25)]
    : [occupied(node.x-2, node.y-node.wh/2+2, 1.25), occupied(node.x+3, node.y-node.wh/2+2, -0.25)];
  const sideQueues = sealed ? roads.filter(r => r.axis === 'v').map(road => {
    const lane = laneOf(scene, road, road.a === node.id ? 1 : -1, 0);
    return occupied(lane.sx + 3*lane.hx, lane.sy + 3*lane.hy, Math.atan2(lane.hy, lane.hx));
  }) : [];
  const follower = occupied(entry.ex-32, entry.ey, 0), driver = scene.peds.get(follower.seats[0])!;
  driver.ai!.drive = newDrive(scene, follower);
  driver.ai!.drive.serviceRoads = [incoming.id, outgoing.id];
  const box = (v: Vehicle) => ({...v.body, hl: v.spec.length/2, hw: v.spec.width/2});
  let diverted = false, pickedUp = false, civilianCleared = false, shifted = false;
  let lastReason = '';
  // Four minutes: a detour around the wedged cars and the block back to the yard are each a lap of
  // Bayhaven's long blocks.
  for (let tick = 0; tick < 240/dt && !record.slot; tick++) {
    if (sealed && tick === 42/dt) {
      // The two drivers have cleared the planned lane. The side streets are still backed up.
      Object.assign(blockers[0].body, {x: node.x-2, y: node.y-node.wh/2+2});
      Object.assign(blockers[1].body, {x: node.x+3, y: node.y-node.wh/2+2});
    }
    scene.time += dt; scene.rebuildHashes();
    cruise(scene, follower, driver, dt); updateTowing(scene, dt); updateVehicles(scene, dt);
    scene.rebuildHashes();
    if (sealed && tick < 42/dt) {
      assert(truck.body.x + truck.spec.length/2 < entry.ex+0.3, 'hold behind the line while all exits are blocked');
    }
    for (const car of [...blockers, ...sideQueues]) {
      assert(!obbVsObb(box(truck), box(car)) && !obbVsObb(box(follower), box(car)), 'clear the wedged cars without contact');
    }
    assert(!obbVsObb(box(truck), box(follower)), 'the following driver leaves room for the truck');
    resolveContacts(scene);
    if (!pickedUp && !target.towedBy) diverted ||= Math.abs(truck.body.y-node.y) > node.wh/2+4;
    pickedUp ||= target.towedBy === truck.id;
    const drive = scene.peds.get(truck.seats[0])?.ai?.drive;
    if (pickedUp && drive && drive.route[0] === node.id && drive.why !== lastReason) {
      lastReason = drive.why;
      console.log(scenario, (scene.time - dispatched).toFixed(2), drive.why,
        { signal: lightState(node, 'h', scene.time), next: drive.route[1], blocker: drive.blocker,
          stopLineGap: truck.body.x - westbound.ex - truck.spec.length / 2,
          occupied: blockers.filter(v => Math.abs(v.body.y - westbound.ey) < node.wh / 2).map(v => v.id) });
    }
    if (pickedUp && drive?.why === 'changing lanes before blocked junction') {
      shifted = true;
      const b = truck.body;
      const front = b.x - (Math.abs(Math.cos(b.angle)) * truck.spec.length + Math.abs(Math.sin(b.angle)) * truck.spec.width) / 2;
      assert(front >= westbound.ex - 0.01, 'stay behind the westbound stop line during the lane change');
    }
    if (pickedUp && !record.slot) {
      assert.equal(record.impoundBay, bay);
      assert.equal(target.towedBy, truck.id);
    }
    if (scenario === 'held load' && pickedUp && drive?.why === 'yielding at junction' && truck.ctl.handbrake) {
      // Skip the stationary interval only in this extra watchdog check.
      updateTowing(scene, dt);
      scene.time += 301;
      updateTowing(scene, dt);
      assert(activeTow(scene)?.loaded && target.towedBy === truck.id && record.impoundBay === bay);
      break;
    }
    civilianCleared ||= follower.body.x > node.x+node.wv/2+6 || Math.abs(follower.body.y-node.y) > node.wh/2+6;
    assert(record.slot || activeTow(scene), 'keep the call until delivery');
  }
  const seconds = scene.time - dispatched;
  console.log(scenario, { bay, diverted, pickedUp, civilianCleared, shifted, seconds });
  if (scenario === 'held load') {
    assert(seconds > 300, 'exercise the stalled-load watchdog');
    continue;
  }
  assert(seconds <= 240 + 1e-6);
  if (scenario === 'blocked exit') assert(shifted, 'replan the loaded return');
  assert.equal(diverted, blockedExit && !sealed, 'take a side street only when the exit is obstructed');
  assert(pickedUp && civilianCleared, 'both the tow call and following traffic make progress');
  assert.equal(record.slot, 'parking:' + bay, 'deliver the dispatched vehicle to the reserved bay');
} });

// A canceled job left an empty flatbed diagonally on a forecourt. A second
// report must survive the drive back to standby and result in a real delivery.
isolated('cancellation', () => {
  const scene = new World(1337), yard = impound(scene.city)!;
  const node = scene.map.nearestNode(yard.x + 420, yard.y - 250);
  const first = spawnVehicle(scene, vehicleIndex('sedan'), node.x,node.y,0,3,{owner:'test:first'});
  function tick() {
    scene.time += 1/30; scene.rebuildHashes();
    updateAi(scene,1/30); updateTowing(scene,1/30); updateVehicles(scene,1/30);
    scene.rebuildHashes(); resolveContacts(scene);
  }
  for (let i=0; i<900 && !activeTow(scene); i++) tick();
  assert(activeTow(scene));
  const truck = [...scene.vehicles.values()].find(v=>v.recoveryDriver)!;
  removeVehicle(scene,first);
  const gate = driveways(scene.map).get(yard.lot)!;
  const road = scene.map.nearestSegment(gate.x,gate.y).seg;
  const dir = road.axis === 'h' ? -gate.fy : gate.fx;
  const near = laneOf(scene,road,dir > 0 ? 1 : -1,0);
  const heading = Math.atan2(near.hy+gate.fy,near.hx+gate.fx);
  // About 44 m up the frontage from the gate, on the forecourt: the nearest spot there that's clear
  // of the road and of anything built (layout changes move hydrants and planters about).
  const spot = (along: number) => ({x:gate.x-along*near.hx-gate.fx, y:gate.y-along*near.hy-gate.fy, angle:heading});
  const start = [44, 40, 48, 36, 52, 32, 56].map(spot).find(p =>
    !scene.map.onRoad(p.x,p.y) && !scene.statics.resolveObb({...p},truck.spec.length/2,truck.spec.width/2))!;
  assert(start, 'a clear spot on the forecourt');
  Object.assign(truck.body,start,{vx:0,vy:0,av:0});
  const next = spawnVehicle(scene,vehicleIndex('sedan'),node.x,node.y,0.3,3,{owner:'test:next'});
  const registration = scene.registry.get(next)!;
  let rejoined = false, parked = false, collected = false;
  for (let i=0;i<30*500 && !registration.slot;i++) {
    tick();
    rejoined ||= scene.map.onRoad(truck.body.x,truck.body.y);
    parked ||= rejoined && Math.hypot(truck.body.x-yard.standby.x,truck.body.y-yard.standby.y)<0.2;
    collected ||= parked && next.towedBy === truck.id;
  }
  assert(rejoined && parked && collected && registration.slot && yard.bays.includes(registration.impoundBay!),
    'stranded flatbed rejoins the road, parks in the yard and delivers the waiting car');
});

// A flatbed boxed in beside an intersection pickup releases the VIN and remains visible on its return.
isolated('cancellation', () => {
  const city = new World(1337), lot = impound(city.city)!;
  const crossing = city.map.nearestNode(lot.x+180,lot.y);
  const abandoned = spawnVehicle(city,vehicleIndex('sedan'),crossing.x,crossing.y,0,-1,{owner:'house:1'});
  updateTowing(city,1/30);
  const bed = [...city.vehicles.values()].find(v => v.spec.id === 'towtruck')!;
  const observe = (time: number) => { city.time = time; city.rebuildHashes(); updateTowing(city,1/30); };
  observe(21);
  assert(activeTow(city));
  Object.assign(bed.body,{x:crossing.x-7,y:crossing.y,angle:0});
  delete bed.departureBay;
  let blocker: number | undefined;
  for (const [dx,dy] of [[-6.5,0],[0,2.7],[0,-2.7]]) {
    const car = spawnVehicle(city,vehicleIndex('sedan'),bed.body.x+dx,bed.body.y+dy,0);
    blocker = car.id;
    seatPed(city,spawnPed(city,pedIndex('civilian'),car.body.x,car.body.y),car,0);
  }
  observe(22); observe(50); observe(71);
  assert(activeTow(city) && city.vehicles.has(blocker!));
  observe(73);
  assert.equal(city.registry.get(abandoned)!.towReservation,undefined);
  assert.equal(abandoned.towedBy,undefined);
  assert.equal(recoveryMarker(city,'regular')?.state,'returning');
  assert(city.vehicles.has(bed.id) && city.vehicles.has(abandoned.id));
  console.log('A blocked flatbed yields the pickup and retains its map marker.');
});

// One block upstream, price a junction held by two opposed drivers. A signal
// wait and a newly reported standoff still take the direct route.
isolated('cancellation', () => {
  const scene = new World(1337);
  scene.time = 45;
  const junction = scene.map.nearestNode(1123,850);
  const truck = spawnVehicle(scene,vehicleIndex('towtruck'),junction.x-113,junction.y+1.8,0);
  const driver = spawnPed(scene,pedIndex('civilian'),truck.body.x,truck.body.y);
  seatPed(scene,driver,truck,0);
  truck.recoveryDriver = driver.id;
  const van = spawnVehicle(scene,vehicleIndex('van'),junction.x+157,junction.y+1.8,0);
  const cab = spawnVehicle(scene,vehicleIndex('taxi'),junction.x+2,junction.y,-0.3);
  const other = spawnPed(scene,pedIndex('civilian'),cab.body.x,cab.body.y);
  seatPed(scene,other,cab,0);
  const reported = other.ai!.drive = newDrive(scene,cab);
  scene.rebuildHashes();
  for (const [reason,seconds,direct] of [['light',20,true],['head-on standoff',1,true],['head-on standoff',20,false]] as const) {
    reported.why = reason;
    reported.stoppedSince = scene.time-seconds;
    driver.ai!.drive = newDrive(scene,truck);
    driveTo(scene,truck,driver,van.body.x,van.body.y,1/30,{stopAt:4,ram:false,pickup:van});
    assert.equal(driver.ai!.drive.route.includes(junction.id),direct,reason+' for '+seconds+' seconds');
  }
});

if (selected) {
  assert(groups.has(selected), 'unknown npc-tow group ' + selected);
} else {
  const failed: string[] = [];
  for (const group of groups) {
    console.log('Running npc-tow', group);
    const result = spawnSync(process.execPath, ['--max-old-space-size=1536', '--import', 'tsx',
      fileURLToPath(import.meta.url), group], { stdio: 'inherit' });
    if (result.status !== 0) failed.push(group + ' (' + (result.error ?? result.signal ?? result.status) + ')');
  }
  assert.deepEqual(failed, [], 'npc-tow failures: ' + failed.join(', '));
}
