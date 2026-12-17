import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { tickSledYards } from '../src/server/game/systems/sledYards';
import { processPlayers } from '../src/server/game/systems/players';
import { updateTrailers } from '../src/server/game/systems/trailers';
import { setSnow } from '../src/server/game/systems/roadSnow';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { hitch } from '../src/server/game/systems/hitching';
import { BTN } from '../src/shared/protocol';
import { trailerCentre } from '../src/shared/sim/trailer';

const room = new Room('RIDE', 1337), w = room.world;
function join(name: string) {
  const pl = room.join(name, { send() {}, close() {} });
  if (typeof pl === 'string') throw Error(pl);
  return pl;
}
const riders = Array.from({ length: 6 }, (_, i) => join('Rider' + i));
room.stop();
const all = () => [...w.vehicles.values()];
function yards(inches: number) {
  w.time += 6;
  setSnow(w, inches);
  tickSledYards(w, room.census);
}
yards(0);
assert(!all().some(v => v.spec.runners));
yards(4);
const rig = all().find(v => v.spec.id === 'bob_sleigh')!;
const cutter = all().find(v => v.spec.id === 'cutter_sleigh')!;
assert(rig && cutter);
const count = all().filter(v => v.spec.runners).length;
let seq = 0;
function input(i: number, btn: number, gas = 0, turn = 0) {
  w.time += 1 / 30;
  w.rebuildHashes();
  riders[i].queue.push([++seq, 0, 0, gas, turn, 0, btn, -1]);
  processPlayers(w, 1 / 30);
  updateTrailers(w, 1 / 30);
}
const ped = (i: number) => w.peds.get(riders[i].pid)!;
function board(i: number, v = rig) {
  const at = trailerCentre(v.body, v.spec, v.trailer), side = i % 2 ? -1.6 : 1.6;
  Object.assign(ped(i).body, { x: at.x - side * Math.sin(v.trailer), y: at.y + side * Math.cos(v.trailer) });
  input(i, BTN.enter);
  assert.equal(ped(i).vehicle, v.id);
  assert.equal(v.seats[i], ped(i).id);
  assert.equal(v.stolenBy, 0);
}
board(0);
board(1);
input(0, BTN.hitch);
assert.equal(rig.seats.length, 1);
assert.equal(ped(1).vehicle, 0);
const parked = all().find(v => v.spec.hitchAs === 'bob_sleigh')!;
assert(parked?.persistent);
// A one-horse harness cannot take the pair's runners, even at its pole.
input(0, BTN.enter);
board(0, cutter);
input(0, BTN.hitch);
const original = { ...cutter.body };
Object.assign(cutter.body, rig.body);
assert(!hitch(w, cutter, parked));
Object.assign(cutter.body, original);
input(0, BTN.hitch);
input(0, BTN.enter);
Object.assign(ped(0).body, { x: rig.body.x, y: rig.body.y + 1 });
input(0, BTN.enter);
assert.equal(ped(0).vehicle, rig.id);
input(0, BTN.hitch);
assert(!w.vehicles.has(parked.id));
assert.equal(rig.seats.length, 6);
for (let i = 1; i < 6; i++) board(i);
const start = rig.body.angle;
for (let i = 0; i < 25; i++) input(0, 0, 1, 0.4);
const speed = () => Math.hypot(rig.body.vx, rig.body.vy);
assert(speed() > 1 && Math.abs(rig.body.angle - start) > 0.1);
assert(Math.abs(rig.trailer - rig.body.angle) > 0.01);
input(2, BTN.enter);
assert.equal(ped(2).vehicle, rig.id);
input(0, BTN.hitch);
assert(rig.spec.runners);
for (const pl of riders) {
  const snap = buildSnapshot(w, pl);
  assert(snap.t === 's');
  assert.equal(snap.you.vid, rig.id);
}
yards(0);
for (let i = 0; i < 80; i++) input(0, 0, 1);
assert(speed() < 0.01);
input(0, 0, -1, 1);
assert(speed() < 0.01);
input(1, BTN.enter);
assert.equal(ped(1).vehicle, 0);
board(1);
yards(4);
for (let i = 0; i < 30; i++) input(0, 0, 1);
assert(speed() > 1);
room.leave(riders[0]);
assert(!rig.seats.some(Boolean));
assert.equal(speed(), 0);
for (let i = 1; i < 6; i++) {
  assert.equal(ped(i).vehicle, 0);
  const p = ped(i).body;
  assert(!w.map.isWater(p.x, p.y) && !w.statics.resolveCircle({ x: p.x, y: p.y }, 0.35));
  for (let j = 1; j < i; j++) assert(Math.hypot(p.x - ped(j).body.x, p.y - ped(j).body.y) >= 0.8);
}
riders[0] = join('Rider0');
room.stop();
yards(4);
assert.equal(all().filter(v => v.spec.runners).length, count);
board(0, cutter);
board(1, cutter);
room.leave(riders[1]);
assert.deepEqual(cutter.seats, [ped(0).id, 0]);
input(0, BTN.enter);
assert(!cutter.seats.some(Boolean));
console.log('Sleighs passed: ranch supply, both sides, hitch, turn, melt, release and reconnect.');
