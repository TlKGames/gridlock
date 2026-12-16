// Compare three eastbound AI cars with and without a countdown speed restriction.
// Isolate the restriction from physical racer traffic. Release at tick 90.
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { seatPed, spawnPed, spawnVehicle } from '../src/server/game/factory';
import { cruise, beginTrafficDecisions, endTrafficDecisions } from '../src/server/game/ai/driving';
import { stepVehicle } from '../src/shared/sim/physics';
import { RULES, UNIVERSE, vehicleIndex } from '../src/shared/packs';
import { streetLoops } from '../src/shared/world/streetLoop';

function approach(staged: boolean) {
  deterministic();
  const room = new Room(staged ? 'GRID' : 'OPEN', RULES.citySeed);
  room.stop();
  const w = room.world;
  const route = streetLoops(w.city, UNIVERSE.id).find(l => l.id === 'west')!;
  const at = route.slots[0];
  const cars = [0, 1, 2].map(i => {
    const x = at.x - 16 - 8 * i;
    const v = spawnVehicle(w, vehicleIndex('muscle'), x, at.y, 0);
    const p = spawnPed(w, 0, x, at.y);
    seatPed(w, p, v, 0);
    v.body.vx = 4;
    return { p, v };
  });
  if (staged) w.streetGrid = { x: at.x - 3, y: route.gates[0].y };
  let peak = 0, green = 0, after = 0;
  const dt = 1 / 30;
  for (let i = 0; i < 300; i++) {
    if (i === 90) delete w.streetGrid;
    w.time += dt;
    w.rebuildHashes();
    beginTrafficDecisions(w);
    for (const { p, v } of cars) cruise(w, v, p, dt);
    endTrafficDecisions();
    for (const { v } of cars) stepVehicle(v.body, v.spec, v.ctl, dt, w.statics, true);
    const stopped = cars.filter(({ v: { body: b } }) =>
      b.x > at.x - 38 && b.x < at.x && Math.hypot(b.vx, b.vy) < 1).length;
    if (i < 90) peak = Math.max(peak, stopped);
    if (i === 89) green = stopped;
    if (i === 119) after = stopped;
  }
  assert.ok(cars.every(({ v }) => v.body.x > at.x), 'every car eventually passes the start');
  return { peak, green, after };
}

const normal = approach(false), held = approach(true);
assert.ok(held.green > normal.green);
assert.equal(held.after, 0);
console.log('PASS approaching queue, at green and one second later', { normal, held });
