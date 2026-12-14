import { fitsFlatbed, towAxle } from '../src/shared/sim/wheelLift';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { heavyRecovery, type HeavyRecovery } from '../src/server/game/systems/heavyRecovery';
import { manoeuvre } from '../src/server/game/ai/wreckerManoeuvre';
import { angleDiff } from '../src/shared/math';
import { vehicle, vehicleIndex, pedIndex } from '../src/shared/packs';
import { heavyImpound, impound } from '../src/shared/world/impound';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { createCensus } from '../src/server/game/census';
import { inspectEntity } from '../src/server/game/inspection';
import type { RoadNode } from '../src/shared/world/cityTypes';
import { World } from '../src/server/game/world';
import { seatPed, spawnPed, spawnVehicle } from '../src/server/game/factory';
import { laneOf } from '../src/server/game/ai/route';
import { commitJunction, exitClear, mayEnter } from '../src/server/game/ai/junctions';
import { cruise, driveTo } from '../src/server/game/ai/driving';
import { clearBody, forkDistance, offset } from '../src/server/game/ai/wheelLift';
import { legallyParked } from '../src/server/game/ai/parking';
import { activeTow, towStatus, updateTowing } from '../src/server/game/systems/towing';
import { updateVehicles } from '../src/server/game/systems/movement';
import { resolveContacts } from '../src/server/game/systems/contacts';
import type { Vehicle } from '../src/server/game/entities';

const dt = 1 / 30;
// The recorded Bayhaven curb scenes below sit on a north-south street with a row of curb spaces
// along each side. Layout changes slide the spaces along the street, so find the space the scenes
// were recorded around (by place) and slide every pose with it.
const CURB = (() => {
  const w = new World(1337);
  let best = { dx: 0, dy: 0, d: Infinity };
  for (const p of w.city.parking) {
    const d = Math.hypot(p.x - 1049.774, p.y - 902.122);
    if (p.lot === undefined && d < best.d) best = { dx: p.x - 1049.774, dy: p.y - 902.122, d };
  }
  assert(best.d < 6, 'the recorded curb row is still there');
  return best;
})();
const box = (v: Vehicle) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
// Charge one simulated millisecond for each collision probe of a straight shunt.
// A long candidate must pause mid-curve and resume, then recheck live traffic before moving.
{
  const w = new World(1337);
  const road = w.city.segs.find(s => s.axis === 'h' && !s.bridge && s.x1 - s.x0 > 80)!;
  const lane = laneOf(w, road, 1, 0);
  const start = { x: lane.sx + 20 * lane.hx, y: lane.sy + 20 * lane.hy, angle: Math.atan2(lane.hy, lane.hx) };
  const truck = spawnVehicle(w, vehicleIndex('yardtractor'), start.x, start.y, start.angle);
  const goal = offset(start, 20);
  w.rebuildHashes();
  let elapsed = 0, beganMoving = false;
  const near = w.vehiclesNear.bind(w);
  const probe = mock.method(w, 'vehiclesNear', (...args: Parameters<typeof near>) => { elapsed++; near(...args); });
  const clock = mock.method(performance, 'now', () => elapsed);
  try {
    for (let tick = 0; tick < 120; tick++) {
      const before = elapsed;
      w.time += dt;
      manoeuvre(w, truck, goal, dt);
      // A completed search can also validate one immediate movement step.
      assert(elapsed - before <= 3, 'yield during a candidate when its collision checks exhaust the slice');
      if (!truck.ctl.handbrake) { beganMoving = true; break; }
    }
    assert(beganMoving && elapsed >= 35, 'resume the candidate until the clear path is ready');
    const block = spawnVehicle(w, vehicleIndex('sedan'), start.x, start.y, start.angle);
    w.rebuildHashes();
    manoeuvre(w, truck, goal, dt);
    assert(truck.ctl.handbrake && truck.recoveryPose?.x === start.x, 'hold when a vehicle moves into the planned path');
    w.vehicles.delete(block.id);
  } finally { clock.mock.restore(); probe.mock.restore(); }
}

// The recording shows a truck hooked at its rear axle, with an occupied
// Regent at the load's back corner and traffic waiting on both cross streets. Hooked at the front
// instead (the wrecker came the other way), the load is turned end for end: the same scene.
function stageJunction(w: World, node: RoadNode, truck: Vehicle, car: Vehicle) {
  const end = car.liftedEnd!;
  Object.assign(car.body, { x: node.x, y: node.y + 2, angle: end < 0 ? 0.96 : 0.96 + Math.PI, vx: 0, vy: 0, av: 0 });
  const axle = offset(car.body, towAxle(car.spec, end));
  Object.assign(truck.body, offset({ ...axle, angle: -1.17 }, forkDistance(truck, car, end)), { vx: 0, vy: 0, av: 0 });
  const spawn = (id: string, x: number, y: number, angle: number) => {
    const v = spawnVehicle(w, vehicleIndex(id), x, y, angle, 4, { publicService: true });
    const driver = spawnPed(w, pedIndex('civilian'), x, y);
    seatPed(w, driver, v, 0);
    v.ctl.handbrake = true;
    return { v, driver, x, y };
  };
  const sedan = spawn('sedan', car.body.x - 7, car.body.y - 1.6, -1.20);
  let clear = sedan.v.body.x, touches = car.body.x;
  for (let i = 0; i < 20; i++) {
    sedan.v.body.x = (clear + touches) / 2;
    if (obbVsObb(box(sedan.v), box(car))) touches = sedan.v.body.x;
    else clear = sedan.v.body.x;
  }
  sedan.x = sedan.v.body.x = clear - 0.015;
  const east = spawn('bus', node.x + node.wv / 2 + 7, node.y - 1.8, Math.PI);
  const west = spawn('muscle', node.x - node.wv / 2 - 4, node.y + 1.8, -0.76);
  w.rebuildHashes();
  assert(!obbVsObb(box(sedan.v), box(car)) && !clearBody(w, car, car.body, truck), 'real bumpers clear, planning margin occupied');
  assert(!clearBody(w, car, { ...car.body, x: car.body.x - 0.1 }, truck, car.body), 'reject movement into the occupied sedan');
  return [sedan, east, west];
}

for (const [model, queue] of [['bus'], ['limo'], ['boxtruck'], ['boxtruck', 'hold'], ['boxtruck', 'cruise']]) {
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const node = w.map.nearestNode(yard.x + 160, yard.y - 80);
  // Rear toward the wrecker, which arrives from the west on this layout: the queue cases need it
  // hooked at the rear axle (stageJunction).
  const car = spawnVehicle(w, vehicleIndex(model), node.x, node.y, 0.67, 3, { owner: 'house:test' });
  const record = w.registry.get(car)!;
  const census = createCensus(w.city, w.seed);
  let traffic: ReturnType<typeof stageJunction> | undefined;
  let stagedAt = 0, clearedAt = 0, inspected = false;
  record.taken = record.reported = true;
  const road = node.segs.map(i => w.city.segs[i]).find(s => s.axis === 'v' && s.b === node.id)!;
  const lane = laneOf(w, road, 1, 0);
  let waiting: Vehicle | undefined, crossed = false, swung = false, hitched = false, reserved = false, returned = false;
  for (let tick = 0; tick < 30 * 380; tick++) {
    // A commuter reaches the stop line as the operator backs onto the bus axle.
    if (model === 'bus' && !waiting && towStatus(w, true).includes(': hook,')) {
      waiting = spawnVehicle(w, vehicleIndex('sedan'), lane.ex, lane.ey - 2, Math.PI / 2);
      seatPed(w, spawnPed(w, pedIndex('civilian'), waiting.body.x, waiting.body.y), waiting, 0);
    }
    w.time += dt; w.rebuildHashes();
    if (waiting) cruise(w, waiting, w.peds.get(waiting.seats[0])!, dt);
    if (queue === 'cruise') for (const actor of traffic ?? []) cruise(w, actor.v, actor.driver, dt);
    updateTowing(w, dt); updateVehicles(w, dt); w.rebuildHashes(); resolveContacts(w);
    const truck = [...w.vehicles.values()].find(v => v.spec.id === 'wrecker')!;
    if (queue && !traffic && towStatus(w, true).includes(': haul,')) {
      traffic = stageJunction(w, node, truck, car); stagedAt = w.time;
    }
    if (traffic) {
      if (queue === 'hold') {
        for (const actor of traffic) {
          assert(Math.hypot(actor.v.body.x - actor.x, actor.v.body.y - actor.y) < 0.02, 'keep the waiting vehicles in place');
          assert(!obbVsObb(box(car), box(actor.v)) && !obbVsObb(box(truck), box(actor.v)));
        }
      }
      const junction = { x: node.x, y: node.y, angle: 0, hl: node.wv / 2, hw: node.wh / 2 };
      if (!clearedAt && !obbVsObb(box(car), junction) && !obbVsObb(box(truck), junction)) clearedAt = w.time;
      if (!inspected && towStatus(w, true).includes('clearing the intersection')) {
        for (const id of [truck.id, truck.recoveryDriver!]) {
          const rows = inspectEntity(w, census, id)?.rows;
          assert.equal(rows?.find(([key]) => key === 'Activity')?.[1], 'Clearing the intersection with the load');
          assert.equal(rows?.find(([key]) => key === 'Job')?.[1], 'Tow operator');
        }
        inspected = true;
      }
      if (!clearedAt) assert(w.time - stagedAt < 45, 'cab and load both clear the occupied intersection');
    }
    const flatbed = [...w.vehicles.values()].find(v => v.spec.id === 'towtruck')!;
    assert(Math.hypot(flatbed.body.x - impound(w.city)!.standby.x, flatbed.body.y - impound(w.city)!.standby.y) < 0.1);
    if (activeTow(w, true)) assert(activeTow(w, true)!.heavy);
    if (!reserved && record.towReservation !== undefined) {
      assert.equal(record.towReservation, yard.bays[0]); reserved = true;
      for (const i of yard.longBays[0].spaces) assert(!w.registry.availableParking(vehicle('compact'), i, 'another-vin'));
      const restart = new World(1337);
      restart.registry.load(structuredClone(w.registry.save()));
      restart.rebuildHashes(); updateTowing(restart, dt);
      assert(activeTow(restart, true)?.heavy, 'pending heavy call survives restart');
    }
    if (waiting && !hitched && !car.towedBy) assert(waiting.body.y < node.y, 'the line of cars stays upstream of the diagonal bus');
    if (car.towedBy) {
      if (!hitched) {
        const restart = new World(1337); restart.registry.load(structuredClone(w.registry.save()));
        const saved = restart.registry.find(car.vin)!;
        for (const i of yard.longBays[0].spaces) assert.equal(restart.registry.atSlot('parking:' + i)?.vin, car.vin);
        assert(saved.taken && saved.reported && saved.owner === record.owner);
      }
      hitched = true;
      assert.equal(car.towedBy, truck.id);
      if (truck.wheelLoad) {
        const fork = offset(truck.body, -forkDistance(truck, car, car.liftedEnd!)), axle = offset(car.body, towAxle(car.spec, car.liftedEnd!));
        assert(Math.hypot(fork.x - axle.x, fork.y - axle.y) < 0.08, 'axle stays on the fork');
        assert(!obbVsObb(box(truck), box(car)), 'load clears the wrecker');
        const yaw = Math.abs(angleDiff(truck.body.angle, car.body.angle + (car.liftedEnd! < 0 ? Math.PI : 0)));
        if (car.body.alt > 0.3 && yaw > 0.3) swung = true;
      }
      if (waiting && waiting.body.y > node.y + node.wh / 2 + 3 && !record.slot) crossed = true;
    }
    if (record.slot && !activeTow(w, true) && towStatus(w, true).includes('standing by')) {
      assert(Math.hypot(truck.body.x - yard.standby.x, truck.body.y - yard.standby.y) < 0.2);
      returned = true; break;
    }
  }
  assert(reserved && hitched && swung && returned, model + ' completes heavy recovery and returns to standby, ' + towStatus(w, true));
  if (model === 'bus') assert(crossed, 'cross traffic resumes before the bus reaches the yard');
  assert(legallyParked(w, car) && car.body.alt === 0 && record.reported && record.taken);
  assert.deepEqual(record.parkingSpaces, yard.longBays[0].spaces);
  if (queue) {
    assert(inspected && clearedAt && returned);
    if (queue === 'cruise') assert(Math.hypot(traffic![0].v.body.x - node.x, traffic![0].v.body.y - node.y) > 12,
      'the occupied sedan resumes its trip');
    console.log('Occupied junction cleared in ' + (clearedAt - stagedAt).toFixed(1) + 's (' + queue + ')');
  }
  console.log(model + ' delivered and wrecker back at standby');
}

// The Bayhaven box truck has traffic at each end and an SUV across the street.
{
  const w = new World(1337), yard = heavyImpound(w.city)!, bay = yard.longBays[0];
  const x = 1049.824 + CURB.dx, y = 912.022 + CURB.dy, north = -Math.PI/2;
  const spawn = (model: string, dx: number, dy: number, angle = north) =>
    spawnVehicle(w, vehicleIndex(model), x+dx, y+dy, angle);
  const truck = spawn('wrecker', -3.05, 17.79), load = spawn('boxtruck', 0, 0);
  const driver = spawnPed(w, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(w, driver, truck, 0);
  truck.recoveryDriver = driver.id;
  const neighbours = [spawn('minivan', -0.05, -9.9, north+0.05),
    spawn('hatchback', -1, 7.27, -1.999), spawn('suv', -9.65, -9.9, -north)];
  for (const v of neighbours) v.ctl.handbrake = true;
  const axle = offset(load.body, towAxle(load.spec, 1));
  const opening = offset({ ...axle, angle: north-0.625 }, forkDistance(truck, load, 1));
  const pedestrian = spawnPed(w, pedIndex('civilian'), opening.x, opening.y);
  let scans = 0;
  w.traceStep = (_, operation) => { if (operation === 'Check wheel-lift access') scans++; };
  const job: HeavyRecovery = { phase: 'approach', elapsed: 0 };
  let stored = false, lastMove = 0, last = { ...truck.body };
  for (let i = 0; i < 200/dt && !stored; i++) {
    if (i === 30) {
      assert.equal(job.phase, 'approach', 'wait until the pedestrian clears the only opening');
      assert(scans > 0 && scans <= 2, 'avoid searching a closed gap on every tick');
      w.peds.delete(pedestrian.id);
    }
    w.time += dt;
    w.rebuildHashes();
    if (Math.hypot(truck.body.x-last.x, truck.body.y-last.y) >= 1) {
      last = { ...truck.body }; lastMove = w.time;
    }
    stored = heavyRecovery(w, yard, truck, load, driver, job, dt, w.time-lastMove, bay.pose);
    updateVehicles(w, dt);
    w.rebuildHashes();
    for (const other of neighbours) {
      assert(!obbVsObb(box(truck), box(other)) && !obbVsObb(box(load), box(other)),
        'reach the clear axle without pushing a neighbor');
    }
    resolveContacts(w);
  }
  assert(stored && Math.hypot(load.body.x-bay.pose.x, load.body.y-bay.pose.y) < 0.1,
    'deliver the box truck from the crowded curb to the assigned bay');
}

// A stopped taxi blocks a two-meter run-up but leaves the front axle accessible.
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const spawn = (model: string, x: number, y: number, a: number) => spawnVehicle(w, vehicleIndex(model), x + CURB.dx, y + CURB.dy, a);
  const truck = spawn('wrecker', 1045.426, 902.536, -1.7434), load = spawn('boxtruck', 1049.824, 912.022, -Math.PI/2);
  const driver = spawnPed(w, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(w, driver, truck, 0); truck.recoveryDriver = driver.id;
  const neighbours = [spawn('minivan', 1049.774, 902.122, -1.5208), spawn('hatchback', 1048.824, 919.291, -1.9985),
    spawn('taxi', 1042.365, 898.081, 1.421), spawn('wagon', 1048.482, 892.101, -1.9564)];
  for (const v of neighbours) v.ctl.handbrake = true;
  const job: HeavyRecovery = { phase: 'approach', elapsed: 0 };
  for (let i = 0; i < 20/dt && !truck.wheelLoad; i++) {
    w.time += dt; w.rebuildHashes();
    heavyRecovery(w, yard, truck, load, driver, job, dt, 0, yard.longBays[0].pose);
    if (i === 0) assert(job.goal && job.hook && Math.abs(Math.hypot(job.goal.x-job.hook.x, job.goal.y-job.hook.y)-1) < 0.01);
    updateVehicles(w, dt); w.rebuildHashes();
    for (const v of neighbours) assert(!obbVsObb(box(truck), box(v)) && !obbVsObb(box(load), box(v)));
    resolveContacts(w);
  }
  assert.equal(truck.wheelLoad, load.id);
}

// A clear staging pose can be unreachable from the truck. Retry the
// approaches between standard angles even when their endpoints are open.
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const north = -Math.PI/2;
  const load = spawnVehicle(w, vehicleIndex('boxtruck'), 1049.824 + CURB.dx, 912.022 + CURB.dy, north);
  const truck = spawnVehicle(w, vehicleIndex('wrecker'), 1046.77 + CURB.dx, 928 + CURB.dy, north);
  const driver = spawnPed(w, pedIndex('civilian'), truck.body.x, truck.body.y);
  seatPed(w, driver, truck, 0); truck.recoveryDriver = driver.id;
  w.rebuildHashes();
  const job: HeavyRecovery = { phase: 'approach', elapsed: 0 };
  const tried = new Set<number>();
  for (let attempt = 0; attempt < 26; attempt++) {
    job.phase = 'approach'; job.attempt = attempt;
    heavyRecovery(w, yard, truck, load, driver, job, dt, 0, yard.longBays[0].pose);
    assert.equal(job.phase, 'stage');
    if (job.tightCurb) break;
    assert(!tried.has(job.hook!.angle), 'try an alternative before repeating an unreachable pose');
    tried.add(job.hook!.angle);
  }
  assert(tried.size > 0 && job.tightCurb);
}

// Both vehicles have stopped while a wagon is pulling out of a Bayhaven curb space.
// The whole box truck must clear the wagon before the rig returns to road steering.
function stalledDeparture(step: number, interrupt = false) {
  const w = new World(1337), yard = heavyImpound(w.city)!;
  const north = -Math.PI/2;
  // One curb space farther from the corner than recorded: this layout's spaces sit a little nearer
  // the stop sign, and the loaded rig needs its whole length before the line to pull around.
  const SPACE = 6.6;
  const spawn = (model: string, x: number, y: number, angle = north) =>
    spawnVehicle(w, vehicleIndex(model), x + CURB.dx, y + CURB.dy + SPACE, angle);
  const truck = spawn('wrecker', 1046.035, 900.620, -1.530);
  const load = spawn('boxtruck', 1046.963, 908.656, -2.013);
  const wagon = spawn('wagon', 1048.482, 892.101, -1.956);
  const occupy = (car: Vehicle) => {
    const p = spawnPed(w, pedIndex('civilian'), car.body.x, car.body.y);
    seatPed(w, p, car, 0);
    return p;
  };
  const driver = occupy(truck);
  occupy(wagon);
  // The curb space it's pulling out of, found by place: layout changes renumber the parking list.
  wagon.departureBay = w.city.parking.findIndex(p => p.lot === undefined && Math.hypot(p.x-1049.774-CURB.dx, p.y-895.522-CURB.dy-SPACE) < 0.1);
  assert(wagon.departureBay >= 0);
  truck.recoveryDriver = driver.id;
  truck.wheelLoad = load.id; load.towedBy = truck.id; load.liftedEnd = 1; load.body.alt = 0.32;
  const parked = [wagon, spawn('minivan', 1049.774, 902.122, -1.521),
    spawn('mrap', 1049.849, 885.622), spawn('hatchback', 1047.938, 916.935, -1.856),
    spawn('suv', 1040.174, 902.122, -north), spawn('wagon', 1040.174, 908.722, -north)];
  for (const v of parked) v.ctl.handbrake = true;
  const job: HeavyRecovery = { phase: 'haul', elapsed: 0 };
  const approaching = spawn('sedan', 1043.17, 860, -north);
  const drop = yard.longBays[0].pose;
  let passed = false, testedOncoming = false, selected = 0, moving = 0;
  let last = { ...truck.body }, lastMove = 0, slices = 0, rejected = 0, invalidated = 0;
  let elapsed = 0, attempts = 0, sliceStart = 0;
  const halfY = (v: Vehicle) => (Math.abs(Math.sin(v.body.angle))*v.spec.length + Math.abs(Math.cos(v.body.angle))*v.spec.width)/2;
  w.traceStep = (_, event) => {
    if (event === 'Curb pass eligible') { attempts++; selected ||= w.time; }
    if (event === 'Curb pass unavailable') rejected++;
    if (event === 'Local maneuver search' && job.exit?.curb) { slices++; sliceStart = elapsed; }
    if (event === 'Follow local maneuver' && job.exit?.curb && step) {
      // One initial clock read and at most one read past the two-ms deadline.
      assert(elapsed - sliceStart <= 2 + 2 * step + 1e-6, 'preserve the local planning slice');
    }
    if (event === 'Curb search invalidated') invalidated++;
    if (event === 'Curb path ready') moving = w.time;
    assert(event !== 'Curb search expired' && event !== 'Loaded exit stalled', event);
  };
  // Limit work by charging the AI clock per read, without changing simulation dt.
  const clock = step ? mock.method(performance, 'now', () => elapsed += step) : undefined;
  try {
    for (let i = 0; i < 60/dt && !passed; i++) {
      w.time += dt;
      w.rebuildHashes();
      if (Math.hypot(last.x-truck.body.x, last.y-truck.body.y) >= 1) { last = { ...truck.body }; lastMove = w.time; }
      const drive = driver.ai!.drive;
      // Also exercise a controller which never reports the recovery-specific reason.
      if (interrupt && drive?.blocker === wagon.id) drive.why = 'waiting for traffic';
      if (!testedOncoming && drive?.blocker === wagon.id &&
          (drive.why === 'tow recovery waiting for space' || w.time - lastMove > 12)) {
        approaching.body.vy = 10;
        heavyRecovery(w, yard, truck, load, driver, job, dt, w.time-lastMove, drop);
        assert(!job.exit?.curb && rejected > 0, 'yield during a real eligibility check');
        w.vehicles.delete(approaching.id);
        testedOncoming = true;
        w.rebuildHashes();
      }
      const change = interrupt && job.exit && (slices === 30 || slices === 60);
      if (change) {
        if (slices === 30) w.vehicles.set(approaching.id, approaching);
        else wagon.body.x += 0.25;
        w.rebuildHashes();
      }
      heavyRecovery(w, yard, truck, load, driver, job, dt, w.time-lastMove, drop);
      if (change) {
        assert(!job.exit && truck.ctl.handbrake, 'discard the old search before any movement');
        if (slices === 30) w.vehicles.delete(approaching.id);
        else wagon.body.x -= 0.25;
      }
      updateVehicles(w, dt);
      w.rebuildHashes();
      assert.equal(truck.wheelLoad, load.id);
      assert.equal(load.towedBy, truck.id);
      assert(!obbVsObb(box(truck), box(load)));
      for (const v of parked) assert(!obbVsObb(box(truck), box(v)) && !obbVsObb(box(load), box(v)));
      resolveContacts(w);
      if (moving && !job.exit) {
        const gap = wagon.body.y - halfY(wagon) - load.body.y - halfY(load);
        assert(gap > 0, 'both angled corners must clear before road steering resumes');
        passed = true;
      }
    }
  } finally { clock?.mock.restore(); }
  console.log('Curb pass', step || 'real', 'selected', selected.toFixed(2), 'slices', slices, 'invalidated', invalidated,
    'moving', moving.toFixed(2), 'clear', w.time.toFixed(2));
  assert(testedOncoming && selected && moving && passed, 'clear the stalled curb departure with the load attached');
  assert.equal(invalidated, interrupt ? 2 : 0);
  assert.equal(attempts, invalidated + 1, 'one search per stable traffic configuration');
  if (step >= 1) assert(moving - selected > 5, 'preserve work past the old movement timeout');
}

for (const step of [0, 0.01, 0.1, 1, 2, 5]) stalledDeparture(step);
stalledDeparture(1, true);

// Southbound bus tow at a four-way stop. The cab from the east has edged past
// its stop line and holds the crossing, with occupied cars lined up on both arms.
for (const scenario of ['clear', 'moving traffic', 'blocked exit', 'inside of turn'] as const) {
  const w = new World(1337);
  const node = w.city.nodes.find(n => n.segs.length === 4 && n.stopAxis === 'all' && !n.lights)!;
  const {x, y} = node;
  const spawn = (model: string, dx: number, dy: number, angle: number) =>
    spawnVehicle(w, vehicleIndex(model), x+dx, y+dy, angle, 3, { publicService: true });
  const occupy = (v: Vehicle) => {
    const p = spawnPed(w, pedIndex('civilian'), v.body.x, v.body.y);
    seatPed(w, p, v, 0);
    v.ctl.handbrake = true;
    return p;
  };
  const truck = spawn('wrecker', -1.8, -node.wh/2-1.5-vehicle('wrecker').length/2-0.4, Math.PI/2);
  const driver = occupy(truck);
  const live = scenario === 'moving traffic';
  const end = live ? -1 : 1;
  const bus = spawn('bus', 0, 0, truck.body.angle + (live ? Math.PI : 0));
  truck.recoveryDriver = driver.id;
  truck.wheelLoad = bus.id; bus.towedBy = truck.id; bus.liftedEnd = end; bus.body.alt = 0.32;
  const fork = offset(truck.body, -forkDistance(truck, bus, end));
  Object.assign(bus.body, offset({ ...fork, angle: bus.body.angle }, -towAxle(bus.spec, end)));

  const cab = spawn('taxi', node.wv/2+0.55, -1.8, Math.PI+0.13);
  const queue = [cab, spawn('sedan', node.wv/2+7.5, -1.8, Math.PI),
    spawn('sedan', -node.wv/2-3.9, 1.8, 0), spawn('sedan', -node.wv/2-10, 1.8, 0)];
  const commuters = queue.map(occupy);
  commitJunction(w, cab, node);
  const turn = scenario === 'inside of turn';
  const goal = turn ? {x: x-65, y: y-1.8} : {x: x-1.8, y: y+35};
  const obstacle = turn ? spawn('compact', -8, -6, 0) :
    scenario === 'blocked exit' ? spawn('sedan', -1.8, node.wh/2+16, Math.PI/2) : undefined;
  if (obstacle) {
    occupy(obstacle);
    w.rebuildHashes();
    // A cab on its own would fit in the receiving lane in both cases.
    delete truck.wheelLoad;
    assert(exitClear(w, truck, node, turn ? {x:x-node.wv/2-1, y:y-1.8} : {x:x-1.8,y:y+node.wh/2+1}));
    truck.wheelLoad = bus.id;
  }
  const start = {...truck.body};
  const junction = {x, y, angle: 0, hl: node.wv/2, hw: node.wh/2};
  let tailProtected = false, cleared = false, cabEnteredFirst = false;
  for (let i=0; i<30*45; i++) {
    w.time += dt;
    if (obstacle && i === 30*15) obstacle.body.x += 50; // waiting vehicle vacates the lane
    w.rebuildHashes();
    if (live) queue.forEach((v,i) => cruise(w, v, commuters[i], dt));
    driveTo(w, truck, driver, goal.x, goal.y, dt, { stopAt: 1, speed: 8, ram: false, load: bus });
    updateVehicles(w, dt); w.rebuildHashes();
    for (const other of obstacle ? [...queue, obstacle] : queue) {
      assert(!obbVsObb(box(truck), box(other)) && !obbVsObb(box(bus), box(other)), 'both bodies clear waiting traffic');
    }
    resolveContacts(w);    if (live && Math.abs(cab.body.x-x) < node.wv/2 && Math.abs(cab.body.y-y) < node.wh/2 && truck.body.y < y-node.wh/2) cabEnteredFirst = true;
    if (w.time < 0.8 || (obstacle && i < 30*15)) {
      assert(Math.hypot(truck.body.x-start.x, truck.body.y-start.y) < 0.03, 'hold at the stop line');
      if (obstacle && w.time > 7) assert.equal(driver.ai!.drive!.blocker, obstacle.id);
    } else if (scenario === 'clear' && w.time > 1 && w.time < 2) assert.equal(driver.ai!.drive!.blocker, cab.id);
    if (!turn && !live && !obbVsObb(box(truck), junction) && bus.body.y > y+node.wh/2+0.5 && obbVsObb(box(bus), junction)) {
      assert(!mayEnter(w, cab, node, 'h', null), 'cross traffic waits for the rolling load');
      tailProtected = true;
    }
    if ((turn ? bus.body.x < x-node.wv/2 : bus.body.y > y+node.wh/2) && !obbVsObb(box(bus), junction) && !obbVsObb(box(truck), junction)) {
      if (!live) assert(mayEnter(w, cab, node, 'h', null), 'release cross traffic once the tail clears');
      else assert(cabEnteredFirst && !obbVsObb(box(cab), junction), 'the driver with priority crossed first');
      assert(turn || live || tailProtected);
      cleared = true;
      console.log('Bus cleared four-way stop in ' + w.time.toFixed(1) + 's (' + scenario + ')');
      break;
    }
  }
  assert(cleared, 'resume when the whole route through the junction is clear: ' + scenario);
}

// Both rigs are upstream of a stop sign. Wait for a driver in line, or
// maneuver the cab and load around a parked obstruction before the junction.
for (const parked of [false, true]) {
  const w = new World(1337);
  const node = w.city.nodes.find(n => n.segs.length === 4 && n.stopAxis === 'all' && !n.lights)!;
  const road = w.city.segs[node.segs[0]], lane = laneOf(w, road, road.b === node.id ? 1 : -1, 0);
  const line = { x: lane.ex, y: lane.ey, angle: Math.atan2(lane.hy, lane.hx) };
  const start = offset(line, -(parked ? 36 : 20)-vehicle('wrecker').length/2);
  const truck = spawnVehicle(w, vehicleIndex('wrecker'), start.x, start.y, start.angle);
  const driver = spawnPed(w, pedIndex('civilian'), start.x, start.y);
  seatPed(w, driver, truck, 0); truck.recoveryDriver = driver.id;
  const load = spawnVehicle(w, vehicleIndex('boxtruck'), start.x, start.y, start.angle);
  truck.wheelLoad = load.id; load.towedBy = truck.id; load.liftedEnd = 1; load.body.alt = 0.32;
  const fork = offset(truck.body, -forkDistance(truck, load, 1));
  Object.assign(load.body, offset(fork, -towAxle(load.spec, 1)));
  const front = offset(start, (truck.spec.length+vehicle('compact').length)/2+1.2);
  const side = parked ? 1.05 : 0;
  const leader = spawnVehicle(w, vehicleIndex('compact'), front.x-lane.hy*side, front.y+lane.hx*side, front.angle);
  if (!parked) seatPed(w, spawnPed(w, pedIndex('civilian'), front.x, front.y), leader, 0);
  const goal = offset(line, 30);
  let passed = false;
  for (let i = 0; i < (parked ? 60 : 5)/dt; i++) {
    w.time += dt;
    w.rebuildHashes();
    driveTo(w, truck, driver, goal.x, goal.y, dt, { stopAt: 2, ram: false, speed: 8, load });
    if (!parked || i === 0) {
      assert(truck.ctl.handbrake && driver.ai!.drive?.why === 'waiting for traffic');
      assert.equal(driver.ai!.drive.blocker, leader.id);
    }
    updateVehicles(w, dt);
    w.rebuildHashes();
    assert(!obbVsObb(box(truck), box(leader)) && !obbVsObb(box(load), box(leader)), 'clear the car with both bodies');
    resolveContacts(w);
    const ahead = (load.body.x-leader.body.x)*lane.hx + (load.body.y-leader.body.y)*lane.hy;
    if (ahead > (load.spec.length+leader.spec.length)/2) { passed = true; break; }
  }
  assert.equal(passed, parked, 'pass only the unattended obstruction with room upstream');
}

const flatbed = vehicle('towtruck');
assert(fitsFlatbed(vehicle('pickup'), flatbed));
assert(!fitsFlatbed(vehicle('monster'), flatbed), 'wide wheels would overhang the deck');
assert(!fitsFlatbed(vehicle('ambulance'), flatbed), 'a regular bay can fit a vehicle that overhangs the deck');

// An occupied bus, an articulated rig, and a heavy call with a full bay
// leave both trucks available for an ordinary abandoned sedan.
{
  const w = new World(1337), yard = heavyImpound(w.city)!;
  for (const bay of yard.longBays) {
    const p = bay.pose;
    const occupied = spawnVehicle(w,vehicleIndex('bus'),p.x,p.y,p.angle,2,{owner:'test:parked'});
    assert(w.registry.parkHousehold(w.registry.get(occupied)!,bay.spaces[0]));
  }
  const n = w.map.nearestNode(yard.x + 110, yard.y + 130);
  const spawn = (id: string, dx: number) => spawnVehicle(w, vehicleIndex(id), n.x + dx, n.y, 0, 3, { owner: 'house:' + id });
  const occupied = spawn('bus', 0);
  seatPed(w, spawnPed(w, pedIndex('civilian'), n.x, n.y), occupied, 0);
  spawn('semi', 30); spawn('limo', 55);
  for (let tick = 0; tick <= 25; tick++) { w.time = tick; w.rebuildHashes(); updateTowing(w, dt); }
  assert(!activeTow(w, true));
  const sedan = spawn('sedan', 80);
  for (let tick = 26; tick < 55; tick++) { w.time = tick; w.rebuildHashes(); updateTowing(w, dt); }
  assert(activeTow(w) && !activeTow(w, true) && w.registry.get(sedan)?.towReservation !== undefined);
}
