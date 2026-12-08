// Inputs enter through the production room host used by workers and in-process sockets. No live server.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Player } from '../src/server/game/entities';
import { Mode, type InputMsg, TICK_HZ } from '../src/shared/protocol';

const previous = process.env.GRIDLOCK_DATA, dir = mkdtempSync(join(tmpdir(), 'gridlock-input-budget-'));
process.env.GRIDLOCK_DATA = dir;
const { LocalRoom } = await import('../src/server/roomHost');
const { RULES } = await import('../src/shared/packs');
const { processPlayers } = await import('../src/server/game/systems/players');
const { HOLD_TICKS } = await import('../src/server/game/inputQueue');
const host = new LocalRoom('IBGT', RULES.citySeed), room = host.room;
room.stop();
const dt = 1 / TICK_HZ;
let serial = 0;
const input = (seq: number): InputMsg => [seq, 1, 0, 0, 0, 0, 0, -1];
const send = (pl: Player, inputs: InputMsg[]) => host.onMessage(pl, { t: 'in', i: inputs });
const step = () => processPlayers(room.world, dt);
const closeTo = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function scenario(run: (pl: Player) => void): void {
  const pl = room.join(`Input${++serial}`, { send() {}, close() {} });
  assert.notEqual(typeof pl, 'string');
  if (typeof pl === 'string') throw new Error(pl);
  room.stop();
  try { run(pl); } finally { room.leave(pl); room.stop(); }
}
try {
  let normal = 0;
  scenario((pl) => {
    const p = room.world.peds.get(pl.pid)!, x = p.body.x;
    p.fireCd = 1000;
    send(pl, [input(1)]); step();
    normal = p.body.x - x;
    closeTo(1000 - p.fireCd, dt);
    assert.equal(pl.ack, 1);
  });
  scenario((pl) => {
    const p = room.world.peds.get(pl.pid)!, x = p.body.x;
    p.fireCd = 1000;
    send(pl, Array.from({ length: 30 }, (_, k) => input(k + 1)));
    assert.equal(pl.queue.length, 30);
    step();
    assert.equal(pl.ack, 1);
    closeTo(1000 - p.fireCd, dt);
    closeTo(p.body.x - x, normal);
    // Sustained messages with ever-new sequences must not create extra simulation time.
    let seq = 30;
    for (let tick = 0; tick < 180; tick++) {
      for (let batch = 0; batch < 4; batch++) send(pl, Array.from({ length: 30 }, () => input(++seq)));
      assert.ok(pl.queue.length <= 30);
      const before = p.fireCd;
      step();
      closeTo(before - p.fireCd, dt);
    }
    closeTo(1000 - p.fireCd, 181 * dt);
  });
  console.log('PASS single-tick movement/cooldown parity and sustained input-flood time budget');

  scenario((pl) => {
    send(pl, [input(1), input(1), input(3), input(2), input(3)]);
    assert.deepEqual(pl.queue.map((i) => i[0]), [1, 3]);
    step(); step();
    assert.equal(pl.ack, 3);
    send(pl, [input(2), input(3), input(0), input(-1), input(1.5), input(Infinity), input(NaN), input(Number.MAX_SAFE_INTEGER + 1)]);
    assert.equal(pl.queue.length, 0);
    const p = room.world.peds.get(pl.pid)!, before = p.fireCd;
    step();
    closeTo(p.fireCd, before);
    send(pl, [input(4)]); step();
    assert.equal(pl.ack, 4);
    send(pl, [input(Number.MAX_SAFE_INTEGER)]); step();
    assert.equal(pl.ack, Number.MAX_SAFE_INTEGER, 'large sequence gaps grant no extra steps');
  });
  console.log('PASS duplicate, out-of-order and malformed sequences rejected at network admission');

  scenario((pl) => {
    const p = room.world.peds.get(pl.pid)!;
    p.fireCd = 1000;
    for (let tick = 0; tick < HOLD_TICKS; tick++) step();
    closeTo(p.fireCd, 1000);
    send(pl, Array.from({ length: HOLD_TICKS + 1 }, (_, k) => input(k + 1)));
    step();
    assert.equal(pl.ack, 2, 'a short packet gap can catch up two earned steps');
    closeTo(1000 - p.fireCd, 2 * dt);
    for (let tick = 0; pl.queue.length && tick < 20; tick++) {
      const before = p.fireCd;
      step();
      assert.ok(before - p.fireCd <= 2 * dt + 1e-7);
    }
    assert.equal(pl.ack, HOLD_TICKS + 1);
    closeTo(1000 - p.fireCd, (HOLD_TICKS + 1) * dt);
  });
  scenario((pl) => {
    const p = room.world.peds.get(pl.pid)!;
    p.fireCd = 1000;
    for (let tick = 0; tick < 120; tick++) step();
    const before = p.fireCd;
    send(pl, Array.from({ length: 30 }, (_, k) => input(k + 1))); step();
    closeTo(before - p.fireCd, dt);
    assert.equal(pl.ack, 1, 'a long idle/stale period cannot bank a burst');
  });
  console.log('PASS bounded delayed-packet catch-up; stale simulation cannot be replayed');

  scenario((pl) => {
    const p = room.world.peds.get(pl.pid)!;
    for (let tick = 0; tick < HOLD_TICKS; tick++) step();
    pl.mode = Mode.Busted; pl.respawnT = 1000;
    send(pl, [input(10)]); step();
    assert.equal(pl.ack, 10);
    assert.equal(pl.queue.length, 0);
    for (let tick = 0; tick < 30; tick++) step();
    pl.mode = Mode.Foot; p.fireCd = 1000;
    send(pl, [input(10)]);
    assert.equal(pl.queue.length, 0, 'discarded inputs stay rejected after respawn');
    send(pl, Array.from({ length: 30 }, (_, k) => input(k + 11))); step();
    closeTo(1000 - p.fireCd, dt);
    assert.equal(pl.ack, 11);
  });
  console.log('PASS arrest/death path discards credit without forgetting admitted sequence numbers');
} finally {
  room.stop(); rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
