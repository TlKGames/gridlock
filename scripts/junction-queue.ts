// Replay the four idle observers from traffic.ts, monitoring the stop line before
// contact resolution. A stationary vehicle disappearing cannot count as passing.
import { advance, approach, arm, trace, fixture } from './junction-fixture';
import assert from 'node:assert/strict';
import { commitJunction } from '../src/server/game/ai/junctions';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stepVehicle } from '../src/shared/sim/physics';
import { lightState } from '../src/shared/world/traffic';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { removeVehicle, spawnPed, spawnVehicle, seatPed } from '../src/server/game/factory';
import { cruise, newDrive } from '../src/server/game/ai/driving';
import { laneOf } from '../src/server/game/ai/route';
import { yieldToTurn } from '../src/server/game/ai/manoeuvres';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-queue-'));
process.env.GRIDLOCK_DATA = dir;
const w = fixture(1337, process.argv.includes('--controls') ? 0 : 180, 'south'), dt = 1 / 30;
function replay() {
  const n = w.map.nearestNode(690, 867);
  assert(!n.lights && n.stopAxis === 'all');
  const south = arm(w, n, 'south'), north = arm(w, n, 'north'), east = arm(w, n, 'east');
  const front = approach(w, 'hatchback', south, north, 2.515);
  const follower = approach(w, 'sedan', south, north, 12);
  const turn = approach(w, 'pickup', east, south, 3);
  // Commit the pickup to its left turn, with its nose across the stop line.
  const exit = south.exit;
  Object.assign(turn.car.body, { x: n.x + 6.48, y: n.y + 8.415, angle: 2.79 });
  turn.d.pts = [{ x: exit.sx, y: exit.sy }, { x: exit.ex, y: exit.ey, axis: 'v', stop: exit.to.id }];
  turn.d.seg = south.road.id; turn.d.dir = 1;
  front.car.ctl.handbrake = turn.car.ctl.handbrake = true;
  commitJunction(w, turn.car, n);
  const queue = [front, turn, follower];
  const origin = front.car.body.y;
  let backed = 0, joined = false;
  const passed = new Set<number>();
  for (let i = 0; i < 180 * 30 && queue.length; i++) {
    advance(w, queue);
    if (i === 0) {
      assert.equal(front.d.blocker, turn.car.id);
      assert.equal(turn.d.blocker, front.car.id);
      assert.equal(front.d.pts.at(-1)?.stop, north.exit.to.id);
    }
    if (i % 60 === 0) for (const a of queue) trace(w, a.car, a === front ? turn.car : front.car);
    if (queue.includes(front)) {
      joined ||= follower.car.body.y > front.car.body.y && follower.d.blocker === front.car.id;
      backed = Math.max(backed, front.car.body.y - origin);
    }
    for (const a of [...queue]) {
      const b = a.car.body;
      if (a === turn ? b.y > n.y + 18 && b.x < n.x : b.y < n.y - 12) {
        passed.add(a.car.id);
        queue.splice(queue.indexOf(a), 1);
        removeVehicle(w, a.car);
      }
    }
  }
  console.log({ backed, joined, passed });
  assert(backed > 2 && backed < 3);
  assert(joined, 'missing queued follower');
  for (const a of [front, turn, follower]) assert(passed.has(a.car.id));
  assert.deepEqual(queue, []);
}
function driver(x: number, y: number, angle: number, model = 'sedan') {
  const car = spawnVehicle(w, vehicleIndex(model), x, y, angle);
  const ped = spawnPed(w, pedIndex('civilian'), x, y);
  seatPed(w, ped, car, 0);
  ped.ai!.drive = newDrive(w, car);
  return { car, ped, d: ped.ai!.drive };
}

function controls() {
  w.vehicles.clear(); w.peds.clear();
  const seg = w.city.segs.find(s => s.axis === 'h' && w.city.nodes[s.b].lights && s.x1 - s.x0 > 80)!;
  const lane = laneOf(w, seg, 1, 0);
  while (lightState(lane.to, 'h', w.time) || !lightState(lane.to, 'h', w.time - dt)) w.time += dt;
  const queue = [2.5, 9.5, 16.5].map(offset => driver(lane.ex - offset, lane.ey, 0));
  for (let i = 0; i < 8 * 30; i++) {
    assert.equal(lightState(lane.to, 'h', w.time), 0);
    w.rebuildHashes();
    for (const { car, ped, d } of queue) {
      cruise(w, car, ped, dt);
      stepVehicle(car.body, car.spec, car.ctl, dt, w.statics, true);
      assert(car.body.vx >= -0.01 && car.body.x < lane.ex);
      assert.notEqual(d.why, 'making room for turn');
    }
    w.time += dt;
  }
  for (const obstacle of ['pedestrian', 'car', 'trailer', 'clear']) {
    w.vehicles.clear(); w.peds.clear();
    const front = driver(691.72, 877.58, -Math.PI / 2, 'hatchback');
    const turn = driver(696.4, 875.78, 2.79, 'pickup');
    front.car.ctl.handbrake = turn.car.ctl.handbrake = true;
    Object.assign(front.d, { why: 'junction', blocker: turn.car.id });
    Object.assign(turn.d, { why: 'car', blocker: front.car.id, stoppedSince: w.time - 2, pts: [{ x: 688.12, y: 874.56 }] });
    if (obstacle === 'pedestrian') spawnPed(w, pedIndex('civilian'), 691.72, 880.3);
    if (obstacle === 'trailer') spawnVehicle(w, vehicleIndex('semi'), 701, 881, 0);
    if (obstacle === 'car') spawnVehicle(w, vehicleIndex('sedan'), 691.72, 882.3, -Math.PI / 2);
    w.rebuildHashes();
    assert(yieldToTurn(w, front.car, front.d));
    assert.equal(front.car.ctl.handbrake, obstacle !== 'clear', obstacle);
  }
  console.log('Red queue, pedestrian, rear vehicle, trailer and clear path controls passed');
}

try {
  if (!process.argv.includes('--controls')) replay();
  controls();
} finally { rmSync(dir, { recursive: true, force: true }); }
