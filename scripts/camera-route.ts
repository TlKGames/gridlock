// Record the same westbound driver snapshots for each camera. The scripted
// positions isolate rendering from traffic, collision response and player input.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { vehicleIndex, DISTRICTS } from '../src/shared/packs';
import { Mode, type S2C } from '../src/shared/protocol';
import { deterministic } from '../src/server/game/determinism';
import { seatPed, spawnVehicle } from '../src/server/game/factory';
import { Room } from '../src/server/room';

const count = Number(process.argv[2]), path = process.argv[3];
assert(process.env.GRIDLOCK_STORE === 'memory' && count >= 2 && path);
deterministic();
const room = new Room('VIEW', 1337, 'free');
room.stop();
type Snapshot = Extract<S2C, { t: 's' }>;
const frames: Snapshot[] = [];
const driver = room.join('Guard', { send(s) {
  const m: S2C = JSON.parse(s);
  if (m.t === 's' && m.you.mode === Mode.Driver) frames.push(m);
}, close() {} });
room.stop();
if (typeof driver === 'string') throw Error(driver);
const w = room.world;
const car = spawnVehicle(w, vehicleIndex('compact'), 900, 781, Math.PI, 1);
seatPed(w, w.peds.get(driver.pid)!, car, 0);
// Prime local traffic, retaining one complete keyframe for repeated playback.
const known = new Map<number, number[]>();
for (let tick = 0; tick < 80; tick++) {
  Object.assign(car.body, { x: 900, y: 781, angle: Math.PI, vx: 0, vy: 0 });
  room.tick();
}
for (const f of frames) for (const e of f.e) known.set(e[0], e);
frames.length = 0;
for (let i = 0; i <= count; i++) {
  const x = 900 - 330 * i / count;
  assert(w.map.onRoad(x, 781));
  for (let t = 0; t < 10 && frames.length === i; t++) {
    Object.assign(car.body, { x, y: 781, angle: Math.PI, vx: -15, vy: 0, av: 0 });
    room.tick();
  }
  const frame = frames[i];
  assert(frame && frame.you.vid === car.id && Math.abs(frame.you.body[0] - x) < 3, 'driver snapshot at ' + x);
}
for (const id of frames[0].k) {
  const row = known.get(id);
  assert(row);
  frames[0].e.push(row);
}
frames[0].k.length = 0;
assert.equal(DISTRICTS[w.map.districtAt(570, 781)].name, 'Market Street');
writeFileSync(path, JSON.stringify(frames));
console.log('Captured', frames.length, 'compact driver snapshots beside Crown Center to Market Street');
