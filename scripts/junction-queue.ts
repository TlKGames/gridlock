// Replay the four idle observers from traffic.ts, monitoring the stop line before
// contact resolution. A stationary vehicle disappearing cannot count as passing.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { Rng } from '../src/shared/rng';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { PED_RADIUS, stepVehicle } from '../src/shared/sim/physics';
import { obbVsCircle } from '../src/shared/world/shapes';
import { lightState } from '../src/shared/world/traffic';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { spawnPed, spawnVehicle, seatPed } from '../src/server/game/factory';
import { cruise, newDrive } from '../src/server/game/ai/driving';
import { laneOf } from '../src/server/game/ai/route';
import { yieldToTurn } from '../src/server/game/ai/manoeuvres';
import type { Vehicle } from '../src/server/game/entities';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-queue-'));
process.env.GRIDLOCK_DATA = dir;
deterministic();
const rng = new Rng(1337);
Math.random = () => rng.next();
const room = new Room('TRAF', 1337);
room.stop();
const w = room.world, dt = 1 / 30;
const shape = (v: Vehicle) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
function replay() {
  const spots = [[0.5, 0.42], [0.3, 0.42], [0.55, 0.22], [0.74, 0.3]];
  for (const [i, [u, v]] of spots.entries()) {
    const pl = room.join('watch' + i, { send() {}, close() {} });
    if (typeof pl === 'string') throw Error(pl);
    const p = w.peds.get(pl.pid)!;
    const b = w.map.blockAt(u * 2048, v * 2048) ?? w.city.blocks[0];
    p.body.x = b.rect.x0 + 1; p.body.y = b.rect.y0 + 1;
  }
  room.stop();
  const n = w.city.nodes[252], waiting = new Map<number, number>();
  const passed = new Set<number>();
  let backed = 0, checks = 0;
  w.traceStep = (subject, phase) => {
    if (subject !== 'room' || phase !== 'Entity collisions' || w.time < 16) return;
    checks++;
    for (const v of w.vehicles.values()) {
      const b = v.body;
      if (passed.has(v.id)) continue;
      const approach = b.x > n.x && b.x < n.x + 4 && b.y > n.y + 6 && b.y < n.y + 24 &&
        Math.sin(b.angle) < -0.9 && w.peds.get(v.seats[0])?.ai?.drive?.pts[0]?.stop === n.id;
      if (!waiting.has(v.id) && (v.id === 732 || approach && w.time < 150)) waiting.set(v.id, w.time);
      if (!waiting.has(v.id)) continue;
      if (v.id === 738) backed = Math.max(backed, b.y - 877.58);
      const box = shape(v);
      w.vehiclesNear(b.x, b.y, 20, o => {
        if (o !== v) assert(!obbVsObb(box, shape(o)), 'contact ' + [v.id, o.id, w.time]);
      });
      w.pedsNear(b.x, b.y, 8, p => {
        if (!p.vehicle && !p.dead) assert(!obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle),
          box.hl, box.hw, { x: p.body.x, y: p.body.y, r: PED_RADIUS }), 'pedestrian contact ' + [v.id, p.id, w.time]);
      });
      if (v.id === 732 ? b.y > n.y + 18 && b.x < n.x : b.y < n.y - 12 || Math.abs(b.x - n.x) > 12) {
        console.log('Cleared', v.id, v.spec.id, w.time.toFixed(2), 's after', (w.time - waiting.get(v.id)!).toFixed(2), 's in area');
        passed.add(v.id);
        waiting.delete(v.id);
      }
    }
  };
  for (let i = 0; i < 180 * 30; i++) room.tick();
  w.traceStep = undefined;
  assert(checks > 4800);
  assert(backed > 2 && backed < 3);
  for (const id of [732, 738, 781]) assert(passed.has(id), 'missing crossing ' + id);
  assert.deepEqual([...waiting.keys()], []);
  console.log('Junction 252', checks, 'checks, retreat', backed.toFixed(2), 'm');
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
