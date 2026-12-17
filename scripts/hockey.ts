import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TICK_HZ } from '../src/shared/protocol';
import { MATCH_SECONDS } from '../src/shared/hockey';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-hockey-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { RINK, RULES } = await import('../src/shared/packs');
const { rinks, toWorld } = await import('../src/shared/world/rinks');
const { buildSnapshot } = await import('../src/server/game/systems/snapshot');
const { skatesOn } = await import('../src/server/game/systems/rinks');
const room = new Room('HOCKEY', RULES.citySeed, undefined, 12);
room.stop();
try {
  const w = room.world, [r, other] = rinks(w.city);
  const connect = (i: number) => {
    const pl = room.join('Skater' + i, { send() {}, close() {} });
    if (typeof pl === 'string') throw Error(pl);
    room.stop();
    return pl;
  };
  const group = Array.from({ length: 6 }, (_, i) => connect(i));
  const body = (i: number) => w.peds.get(group[i].pid)!.body;
  const at = (i: number, x: number, y: number) => Object.assign(body(i), toWorld(r, x, y), { vx: 0, vy: 0 });
  const send = (i: number, op: 'join' | 'leave' | 'rent' | 'pass' | 'shoot', aim = r.angle, rink = r.id) =>
    room.onMessage(group[i], { t: 'rink', rink, op, aim });
  const tick = (n = 1) => { for (let i = 0; i < n; i++) { w.time += 1 / TICK_HZ; room.rinks.update(); } };
  const state = () => group[0].hockey!;
  const sync = () => {
    for (const pl of group) {
      const snap = buildSnapshot(w, pl);
      assert(snap.t === 's');
      assert.deepEqual(structuredClone(snap.you.hockey), state());
    }
  };
  const start = () => {
    for (const [i] of group.entries()) {
      Object.assign(body(i), r.window);
      send(i, 'join'); send(i, 'join');
    }
    assert.equal(state().phase, 'faceoff');
    assert.deepEqual(state().players, group.map(p => p.pid));
    assert.deepEqual(state().score, [0, 0]);
    assert.equal(state().owner, 0);
    assert.equal(state().seconds, MATCH_SECONDS);
    assert(room.rinks.hockey.reserved(r.id) && !room.rinks.hockey.reserved(other.id));
    room.tick();
    tick(3 * TICK_HZ + 1);
    assert.equal(state().phase, 'live');
    assert(group.every(p => skatesOn(w, p)));
  };
  at(0, 0, 0); send(0, 'join'); assert(!group[0].hockey);
  Object.assign(body(0), r.window); group[0].cash = 500;
  send(0, 'rent'); send(0, 'join'); send(0, 'leave');
  assert(!group[0].hockey && group[0].rinkRental === r.id);
  start();
  at(0, -0.4, 0); at(1, 0.4, 0); tick();
  assert.equal(state().owner, group[0].pid);
  sync();
  send(1, 'shoot'); send(0, 'shoot', NaN); send(0, 'shoot', r.angle, other.id);
  assert.equal(state().owner, group[0].pid);
  tick(20); send(1, 'pass'); assert.equal(state().owner, group[1].pid);
  at(0, -2, -3); at(3, 6, 0); send(1, 'pass'); tick(16);
  assert.equal(state().owner, group[3].pid);
  at(1, 1, 3); send(3, 'shoot', r.angle + Math.PI); tick(45);
  assert.deepEqual(state().score, [0, 1]);
  sync();
  assert.equal(state().phase, 'goal');
  send(3, 'shoot'); tick(6 * TICK_HZ);
  assert.equal(state().phase, 'live');
  assert.deepEqual(state().score, [0, 1]);
  tick(TICK_HZ * state().seconds);
  assert.equal(state().phase, 'final');
  tick(6 * TICK_HZ);
  const clean = () => {
    assert(group.every(p => !p.hockey));
    assert.equal(group[0].cash, 500 - RINK.rent);
    assert.equal(group[0].rinkRental, r.id);
    assert(!skatesOn(w, group[1]));
    assert(!room.rinks.hockey.reserved(r.id));
  };
  clean();
  console.log('PASS six skaters, contested puck, steal, pass, single goal, full match, loaner and rental cleanup');
  start();
  at(5, 0, 0); tick(); assert.equal(state().owner, group[5].pid);
  await room.leave(group[5]); clean();
  group[5] = connect(5);
  start();
  at(1, 2, 3); at(0, 0, 0); tick(); send(0, 'shoot'); tick(25);
  assert.deepEqual(state().score, [1, 0]);
  tick(6 * TICK_HZ);
  assert.equal(state().phase, 'live');
  tick(TICK_HZ * state().seconds);
  assert.equal(state().phase, 'final');
  assert.deepEqual(state().score, [1, 0]);
  tick(5 * TICK_HZ); clean();
  start();
  at(0, 0, 0); at(1, 2, -3); tick();
  send(0, 'shoot', r.angle + Math.atan2(3, 14)); tick(30);
  assert.deepEqual(state().score, [0, 0]);
  assert(state().x > 10 && state().x < 15, 'wide shot rebounded from the boards');
  sync();
  Object.assign(body(2), r.window);
  tick(); clean(); sync();
  assert.equal(w.peds.get(group[0].pid)!.skating, 1);
  start(); room.rinks.hockey.update(false); clean();
  console.log('PASS carrier disconnect, reconnect, clean rematch, opposite net, exit and free skating');
} finally { room.stop(); rmSync(dir, { recursive: true, force: true }); }
