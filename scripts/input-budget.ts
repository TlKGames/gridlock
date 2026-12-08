// Client packets never create simulation time. Real RoomHost message admission and player stepping.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InputMsg } from '../src/shared/protocol';
import type { Player } from '../src/server/game/entities';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-input-budget-'));
process.env.GRIDLOCK_DATA = dir;
const { LocalRoom } = await import('../src/server/roomHost');
const { RULES } = await import('../src/shared/packs');
const { Mode, TICK_HZ } = await import('../src/shared/protocol');
const { processPlayers } = await import('../src/server/game/systems/players');
const { discardInputTime, INPUT_HOLD_TICKS } = await import('../src/server/playerInputs');
const host = new LocalRoom('IBUD', RULES.citySeed), room = host.room;
room.stop();
try {
  const joined = host.join('Budget Driver', { send() {}, close() {} }, undefined);
  if ('error' in joined) throw new Error(joined.error);
  const pl = joined.seat as Player;
  room.stop();
  const w = room.world, p = w.peds.get(pl.pid)!, origin = { ...p.body }, dt = 1 / TICK_HZ;
  let seq = 0;
  const input = (s = ++seq): InputMsg => [s, 1, 0, 0, 0, 0, 0, -1];
  const send = (inputs: InputMsg[]) => host.onMessage(pl, { t: 'in', i: inputs });
  const step = () => processPlayers(w, dt);
  const reset = () => {
    discardInputTime(pl); pl.queue.length = 0; pl.starved = 0; pl.mode = Mode.Foot;
    pl.last = [seq, 0, 0, 0, 0, 0, 0, -1];
    Object.assign(p.body, origin); p.dead = false; p.hp = p.spec.hp; p.fireCd = 10;
  };
  const run = (batch: number, ticks: number, gaps = false) => {
    reset();
    for (let k = 0; k < ticks; k++) {
      if (gaps) seq += 1_000_000;
      send(Array.from({ length: batch }, () => input())); step();
      assert.ok(10 - p.fireCd <= (k + 1) * dt + 1e-8, 'no more weapon time than server time');
    }
    return { x: p.body.x, y: p.body.y, elapsed: 10 - p.fireCd };
  };
  const ordinary = run(1, 30), flooded = run(30, 30), gaps = run(30, 30, true);
  assert.deepEqual(flooded, ordinary, 'a packet flood has exactly ordinary walking/cooldown speed');
  assert.deepEqual(gaps, ordinary, 'sequence gaps cannot purchase extra simulation time');
  console.log('PASS normal inputs, sustained 30-input batches, and large sequence gaps receive equal simulation time');

  reset();
  const repeated = input();
  send(Array.from({ length: 30 }, () => repeated));
  step();
  assert.equal(pl.queue.length, 0, 'duplicates within a packet are discarded before simulation');
  assert.equal(pl.ack, repeated[0]);
  send([repeated, input(seq - 1)]);
  step();
  assert.equal(pl.queue.length, 0, 'already received/out-of-order inputs cannot replay actions');
  for (const bad of [-1, 0, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) send([input(bad)]);
  step();
  assert.equal(pl.queue.length, 0);
  send([input()]); step();
  assert.ok(Math.abs(10 - p.fireCd - 2 * dt) < 1e-8, 'valid inputs still work after rejected replays');
  console.log('PASS duplicate, old, fractional, negative and unsafe input sequences are rejected');

  reset();
  for (let k = 0; k < 5; k++) step();
  send(Array.from({ length: 6 }, () => input()));
  step();
  assert.equal(pl.queue.length, 4, 'a delayed batch catches up two steps at a time');
  step(); step();
  assert.equal(pl.queue.length, 0);
  assert.ok(Math.abs(10 - p.fireCd - 6 * dt) < 1e-8);
  for (let k = 0; k < 20; k++) { send(Array.from({ length: 30 }, () => input())); step(); }
  assert.ok(10 - p.fireCd <= 28 * dt + 1e-8, 'jitter catch-up cannot turn into a sustained speedup');
  console.log('PASS delayed packets use bounded, previously held server time');

  reset();
  for (let k = 0; k < INPUT_HOLD_TICKS + 30; k++) step();
  const before = p.fireCd;
  send(Array.from({ length: 30 }, () => input())); step();
  assert.ok(Math.abs(before - p.fireCd - dt) < 1e-8, 'stale fallback time cannot be spent twice');
  assert.ok(pl.queue.length <= 1, 'a long-stall backlog must not leave controls permanently delayed');
  assert.equal(pl.ack, seq - 1, 'old excess inputs are retired when a recent one is processed');
  for (let k = 0; k < 10; k++) { send([input()]); step(); assert.ok(pl.queue.length <= 1); }
  reset(); pl.mode = Mode.Dead; p.dead = true; pl.respawnT = 1000;
  for (let k = 0; k < 60; k++) step();
  p.dead = false; pl.mode = Mode.Foot;
  const was = p.fireCd;
  send(Array.from({ length: 30 }, () => input())); step();
  assert.ok(Math.abs(was - p.fireCd - dt) < 1e-8, 'dead time cannot be banked for respawn');
  console.log('PASS long inactivity, stale fallback and death do not create a time reserve');
} finally { room.stop(); rmSync(dir, { recursive: true, force: true }); }
