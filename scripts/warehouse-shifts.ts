import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { Warehouse } from '../src/server/game/systems/warehouse';
import { newBody } from '../src/shared/sim/physics';
import { lineFloor, MOTORS, type Line } from '../src/shared/warehouse';
import { loadRoom } from './saveStore';

const code = 'WHSE';
function open(roomCode = code) {
  const room = new Room(roomCode, 1337), w = room.world, floor = lineFloor(w.city)!;
  let line: Line, packets = 0;
  function join(name: string) {
    const pl = room.join(name, { send(s) {
      const m = JSON.parse(s);
      if (m.t === 'warehouse') { line = m.line; packets++; }
    }, close() {} });
    room.stop();
    if (typeof pl === 'string') throw Error(pl);
    Object.assign(w.peds.get(pl.pid)!.body, newBody((floor.x0 + floor.x1) / 2, floor.y1 + 1));
    return pl;
  }
  const pl = join('Pat');
  const act = (op: 'next' | 'start' | 'pause') => room.onMessage(pl, { t: 'warehouse', op, revision: line.revision });
  const edit = (tool: 'south' | 'east') => room.onMessage(pl, { t: 'warehouse', op: 'edit', at: 19, tool, revision: line.revision });
  const buy = (motor: number, buyer = pl, revision = line.revision) =>
    room.onMessage(buyer, { t: 'warehouse', op: 'upgrade', motor, revision });
  function step(seconds = MOTORS[line.motor].seconds) {
    w.time += seconds;
    room.warehouse.update();
    assert.equal(new Set(line.parcels.map(p => p.id)).size, 8);
    const cells = line.parcels.filter(p => typeof p.at === 'number');
    assert.equal(new Set(cells.map(p => p.at)).size, cells.length);
  }
  return { room, w, pl, join, act, edit, buy, step, view: () => line, packets: () => packets };
}
let g = open();
async function reload() {
  const before = g.view(), snapshot = g.room.warehouse.save()!;
  await g.room.leave(g.pl);
  await g.room.persist();
  assert.deepEqual(loadRoom(code)?.warehouse, snapshot);
  g = open();
  assert.deepEqual(g.view(), before);
  assert.deepEqual(g.room.warehouse.save()?.trails, snapshot.trails);
}
function finish() {
  for (let i = 0; i < 30 && g.view().running; i++) g.step();
  assert(g.view().parcels.every(p => p.at === 'van'));
}
assert.equal(g.room.warehouse.save(), undefined);
g.pl.cash = 500;
g.buy(1);
assert.equal(g.pl.cash, 500);
g.act('start');
for (let i = 0; i < 11; i++) g.step();
assert.equal(g.view().delivered, 1);
assert(g.view().parcels.some(p => p.at === 'truck'));
g.edit('south');
g.step();
g.step();
assert.equal(g.view().jam?.at, 19);
await reload();
const frozen = g.room.warehouse.save()!;
g.edit('east');
g.act('start');
g.step(.5);
await reload();
const index = g.packets();
g.step(.24);
assert.equal(g.packets(), index);
g.step(.02);
assert.equal(g.packets(), index + 1);
finish();
assert.equal(frozen.line.jam?.at, 19);
assert.equal(frozen.line.cells[19], 'south');
assert.equal(g.view().delivered, 8);
const bad = structuredClone(frozen);
bad.line.parcels[2].id = bad.line.parcels[1].id;
assert.equal(new Warehouse(g.w, bad).save(), undefined);
g.pl.cash = g.pl.bank = 0;
g.buy(1);
assert.equal(g.view().motor, 0);
const rival = g.join('Lee'), rev = g.view().revision;
rival.cash = 400;
g.pl.cash = 40;
g.pl.bank = 100;
g.buy(1);
g.buy(1, rival, rev);
g.buy(2, rival);
assert.equal(rival.cash, 400);
assert.equal(g.pl.cash + g.pl.bank, 40);
assert.equal(g.view().motor, 1);
await g.room.leave(rival);
for (let i = 1; i <= 2; i++) {
  g.act('next');
  assert.equal(g.view().parcels[0].id, i * 8 + 1);
  g.act('start');
  const n = g.packets();
  g.step(60);
  assert.equal(g.packets(), n + 1);
  assert.equal(g.view().parcels[0].at, 19);
  g.step(0);
  assert.equal(g.packets(), n + 1);
  finish();
  assert.equal(g.view().delivered, (i + 1) * 8);
}
g.w.gameDay++;
g.w.gameMinutes = 360;
assert(g.room.warehouse.needsUpdate);
g.step(0);
assert.equal(g.view().delivered, 0);
await reload();
assert.equal(g.view().best, 24);
g.pl.cash = 300;
g.buy(2);
assert.equal(g.pl.cash, 100);
g.act('next');
g.act('start');
g.step(.3);
await reload();
assert.equal(g.view().motor, 2);
assert.equal(g.view().parcels[0].id, 25);
finish();
assert.equal(g.view().delivered, 8);
// The overnight shift spans midnight. Credit the first post-6 AM handoff to the new shift.
g.w.gameMinutes = 1439;
g.step(0);
g.act('next');
g.act('start');
for (let i = 0; i < 11; i++) g.step();
assert.equal(g.view().delivered, 1);
g.w.gameDay++;
g.w.gameMinutes = 0;
g.step();
assert.equal(g.view().delivered, 1);
g.w.gameMinutes = 360;
g.step();
assert.equal(g.view().delivered, 1);
finish();
assert.equal(g.view().delivered, 7);
await g.room.leave(g.pl);
console.log('Swiftbox active and jammed restarts, 40 handoffs, shared purchases, shift reset and bounded recovery passed');

// Opt in on an otherwise idle machine. Timings are observations, never assertions.
if (process.argv.includes('--bench')) {
  const { room, w, pl, view, act, buy } = open('RATE');
  pl.cash = 1000;
  w.gameMinutes = 370;
  for (let i = 0; i < 300; i++) room.tick();
  let peak = 0;
  const update = room.warehouse.update.bind(room.warehouse);
  room.warehouse.update = () => {
    const start = performance.now();
    update();
    peak = Math.max(peak, performance.now() - start);
  };
  for (const [level, motor] of MOTORS.entries()) {
    if (level) buy(level);
    assert.equal(view().motor, level);
    peak = 0;
    const times: number[] = [];
    let bytes = 0, slowest = 0, phase = '';
    let last = 0;
    const mark = (name: string) => {
      const now = performance.now();
      if (now - last > slowest) { slowest = now - last; phase = name; }
      last = now;
    };
    for (let truck = 0; truck < 3; truck++) {
      if (level || truck) act('next');
      act('start');
      assert(view().running);
      while (view().running && times.length < 2000) {
        const before = view();
        const start = last = performance.now();
        room.tick(mark);
        mark('End of tick');
        times.push(last - start);
        if (view() !== before) bytes = Math.max(bytes, Buffer.byteLength(JSON.stringify(room.warehouse.save())));
      }
      assert(view().parcels.every(p => p.at === 'van'));
    }
    assert.equal(view().delivered, (level + 1) * 24);
    times.sort((a, b) => a - b);
    console.log(motor.name, { delivered: view().delivered, ticks: times.length, bytes,
      p99: times[Math.floor(times.length * .99)], worstTick: times.at(-1), worstWarehouse: peak, phase, slowest });
  }
  await room.leave(pl);
}
