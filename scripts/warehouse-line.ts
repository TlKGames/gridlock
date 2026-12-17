import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { newBody } from '../src/shared/sim/physics';
import { BATCH, destination, INLET, lineFloor, VAN, type Line, type LineCommand, type Tool } from '../src/shared/warehouse';

const room = new Room('BELT', 1337), w = room.world;
const floor = lineFloor(w.city)!;
assert(floor);
function join(name: string) {
  let current: Line, note = '';
  const pl = room.join(name, { send(raw) {
    const msg = JSON.parse(raw);
    if (msg.t === 'warehouse') { current = msg.line; note = msg.note ?? ''; }
  }, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const p = w.peds.get(pl.pid)!;
  Object.assign(p.body, newBody((floor.x0 + floor.x1) / 2, floor.y1 + (name === 'Sam' ? 2 : 1)));
  assert(!w.statics.resolveCircle({ x: p.body.x, y: p.body.y }, .4));
  const send = (m: LineCommand) => room.onMessage(pl, m);
  const edit = (at: number, tool: Tool, revision = current.revision) => send({ t: 'warehouse', op: 'edit', at, tool, revision });
  const control = (op: 'start' | 'pause' | 'next', revision = current.revision) => send({ t: 'warehouse', op, revision });
  return { view: () => current, note: () => note, edit, control, p, pl };
}
const a = join('Sam'), b = join('Jo');
const check = () => {
  const state = a.view();
  assert.deepEqual(b.view(), state);
  assert.equal(state.parcels.length, BATCH);
  assert.equal(new Set(state.parcels.map(p => p.id)).size, BATCH);
  const belt = state.parcels.filter(p => typeof p.at === 'number');
  assert.equal(new Set(belt.map(p => p.at)).size, belt.length);
  return state;
};
function step() {
  const before = check();
  w.time += .76;
  room.warehouse.update();
  const after = check();
  for (const prev of before.parcels) {
    const p = after.parcels.find(q => q.id === prev.id)!;
    assert.equal(p.lane, prev.lane);
    if (p.at === prev.at) continue;
    if (prev.at === 'truck') assert.equal(p.at, INLET);
    else {
      assert.equal(typeof prev.at, 'number');
      const at = prev.at as number;
      if (p.at === 'van') { assert.equal(at, VAN[p.lane]); assert(p.sorted); }
      else assert.equal(p.at, destination(at, before.cells[at], p.lane));
    }
  }
  room.warehouse.update();
  assert.deepEqual(check(), after, 'same tick cannot advance twice');
}
function drain() {
  for (let i = 0; i < 60 && check().running; i++) step();
  assert(check().parcels.every(p => p.at === 'van' && p.sorted));
}

const initial = check();
a.p.body.x += 50;
a.edit(20, 'empty');
a.p.body.x -= 50;
for (const i of [INLET, VAN.A, VAN.B, -1, .5, 45]) a.edit(i, 'empty');
a.edit(0, 'north');
a.edit(20, 'bogus' as Tool);
a.control('next');
assert.deepEqual(check(), initial);

// Same revision, same square. Only the first command commits.
a.edit(20, 'empty', initial.revision);
b.edit(20, 'south', initial.revision);
assert.match(b.note(), /changed/);
assert.equal(check().revision, 1);
assert.equal(check().cells[20], 'empty');
b.control('start');
step(); step(); step();
assert.equal(check().jam?.at, 19);
const stalled = check();
for (let i = 0; i < 10; i++) step();
assert.deepEqual(check(), stalled);
a.edit(19, 'empty');
assert.deepEqual(check(), stalled, 'occupied belt cannot be scrapped');
const late = join('Taylor');
assert.deepEqual(late.view(), stalled);
b.edit(20, 'east');
a.control('start');
step();
b.control('pause');
const paused = check();
step();
assert.deepEqual(check(), paused);
a.control('start');
drain();
assert.deepEqual(late.view(), check());
const delivered = check();
b.control('next');
a.control('next', delivered.revision);
assert(check().parcels.every(p => p.at === 'truck' && !delivered.parcels.some(q => q.id === p.id)));

// Replace the whole starter line with an earlier sort and longer parallel runs.
for (const [i, part] of check().cells.entries()) if (part === 'sort' || part === 'east') a.edit(i, 'empty');
a.edit(19, 'east'); a.edit(20, 'sort');
for (const end of [VAN.A, VAN.B]) for (let i = end - 6; i < end; i++) b.edit(i, 'east');
a.control('start');
drain();
assert.deepEqual(late.view(), check());
console.log('Two builders, late join, jam repair, rerouting and 16 unique parcel handoffs passed');
