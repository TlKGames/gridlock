// Input floods and replays use the same ingress and player simulation as worker-hosted rooms.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Player } from '../src/server/game/entities';
import type { InputMsg } from '../src/shared/protocol';
import { freshInputs } from '../src/server/inputSequence';
import { inputSteps, INPUT_HOLD_TICKS, MAX_INPUT_STEPS, resetInputBudget } from '../src/server/game/systems/inputBudget';

const dt = 1 / 30;
const input = (seq: number): InputMsg => [seq, 1, 0, 0, 0, 0, 0, -1];
const stub = () => ({ queue: [], ack: 0, starved: 0 }) as unknown as Player;
{
  const pl = stub();
  assert.deepEqual(freshInputs(pl, [input(1), input(1), input(3), input(2)]).map((i) => i[0]), [1, 3]);
  assert.deepEqual(freshInputs(pl, [input(3), input(2), input(4)]).map((i) => i[0]), [4]);
  const malformed = input(1000); malformed[2] = NaN;
  assert.deepEqual(freshInputs(pl, [input(-1), input(0), input(4.5), input(Infinity), input(Number.MAX_SAFE_INTEGER + 1), malformed, input(5)])
    .map((i) => i[0]), [5], 'invalid rows do not poison the sequence high-water mark');
  for (const raw of [null, {}, 42, 'inputs', [null, {}, [], [6]]]) assert.deepEqual(freshInputs(pl, raw), []);
  assert.deepEqual(freshInputs(stub(), [input(1)]).map((i) => i[0]), [1], 'a rejoined player has a fresh sequence space');
}
{
  const pl = stub();
  let simulated = 0;
  for (let tick = 0; tick < 600; tick++) {
    pl.queue = Array.from({ length: 30 }, (_, i) => input(30 * tick + i + 1));
    const steps = inputSteps(pl, dt);
    simulated += steps;
    assert.equal(steps, 1, 'continuous input flooding gets only one server timestep per tick');
  }
  assert.equal(simulated, 600);
}
{
  const pl = stub();
  for (let i = 0; i < INPUT_HOLD_TICKS; i++) { assert.equal(inputSteps(pl, dt), 0); pl.starved!++; }
  pl.queue = Array.from({ length: 30 }, (_, i) => input(i + 1));
  assert.equal(inputSteps(pl, dt), MAX_INPUT_STEPS, 'a delayed batch can spend previously held time');
  resetInputBudget(pl);
  assert.equal(inputSteps(pl, dt), 1, 'respawning cannot spend time saved in the previous life');
}
{
  const pl = stub();
  let simulated = 0;
  for (let tick = 1; tick <= 300; tick++) {
    // Alternate long silent intervals with floods, counting stale simulation as well as inputs.
    pl.queue = tick % 50 < 35 ? [] : Array.from({ length: 30 }, (_, i) => input(i + 1));
    const steps = inputSteps(pl, dt);
    if (steps) { simulated += steps; pl.starved = 0; }
    else { pl.starved = (pl.starved ?? 0) + 1; if (pl.starved > INPUT_HOLD_TICKS) simulated++; }
    assert.ok(steps <= MAX_INPUT_STEPS);
    assert.ok(simulated <= tick, `tick ${tick}: stale and real steps must share one time budget`);
  }
}
console.log('PASS input sequences, sustained flood limits, bounded catch-up and stale/death accounting');

const previous = process.env.GRIDLOCK_DATA;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-input-budget-'));
process.env.GRIDLOCK_DATA = dir;
const { LocalRoom } = await import('../src/server/roomHost');
const { RULES } = await import('../src/shared/packs');
const { processPlayers } = await import('../src/server/game/systems/players');
const host = new LocalRoom('TIME', RULES.citySeed), room = host.room;
room.stop();
try {
  const enter = (name: string): Player => {
    const got = host.join(name, { send: () => {}, close: () => {} }, undefined);
    assert.ok(!('error' in got)); room.stop(); return got.seat as Player;
  };
  const normal = enter('Normal'), flood = enter('Flood');
  const a = room.world.peds.get(normal.pid)!, b = room.world.peds.get(flood.pid)!;
  Object.assign(b.body, a.body);
  const x = a.body.x;
  a.fireCd = b.fireCd = 1000;
  host.onMessage(normal, { t: 'in', i: [input(1)] });
  host.onMessage(flood, { t: 'in', i: Array.from({ length: 30 }, (_, i) => input(i + 1)) });
  processPlayers(room.world, dt);
  assert.ok(a.body.x > x, 'the ordinary player actually moved');
  assert.ok(Math.abs(a.body.x - b.body.x) < 1e-8, '30 inputs do not move farther on the first tick');
  assert.ok(Math.abs(a.fireCd - b.fireCd) < 1e-8, 'weapon timers cannot run faster through batching');
  for (let k = 1; k < 120; k++) {
    host.onMessage(normal, { t: 'in', i: [input(k + 1)] });
    host.onMessage(flood, { t: 'in', i: Array.from({ length: 30 }, (_, i) => input(k * 30 + i + 1)) });
    processPlayers(room.world, dt);
  }
  assert.ok(Math.abs(a.fireCd - b.fireCd) < 1e-8, 'sustained floods do not advance weapon timers faster');
  assert.ok(Math.abs(1000 - b.fireCd - 120 * dt) < 1e-8);
  flood.queue.length = 0;
  host.onMessage(flood, { t: 'in', i: [input(3600), input(3599), input(3601), input(3601)] });
  assert.deepEqual(flood.queue.map((i) => i[0]), [3601], 'the production room ingress discards replayed and backwards inputs');
  // The internal Room handler is also time-bounded, even when called without the network adapter.
  resetInputBudget(flood); flood.queue.length = 0;
  room.onMessage(flood, { t: 'in', i: Array.from({ length: 30 }, () => input(9999)) });
  const before = b.fireCd;
  processPlayers(room.world, dt);
  assert.ok(Math.abs(before - b.fireCd - dt) < 1e-8);
  console.log('PASS production room ingress and simulation: movement/cooldowns stay at server speed');
} finally {
  room.stop(); rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
