import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { newBody } from '../src/shared/sim/physics';
import { callId, cargo, duty, port, type ShipView } from '../src/shared/voyage';
import { character } from './players';
import { loadRoom } from './saveStore';

const code = 'CREW';
const cards = ['Ada','Jo','Sam','Lee'].map(name => character(name,{cash:100,bank:0}));
let room = new Room(code,1337);
function time(minutes: number) {
  room.world.gameMinutes = minutes;
  room.voyage.update();
}
function join(i: number) {
  const w = room.world, d = port(w.city)!, c = cards[i];
  let state: ShipView;
  const pl = room.join(c.name, {send(raw) {
    const m = JSON.parse(raw);
    if (m.t === 'save') Object.assign(c,m.p);
    if (m.t === 'ship') state = m.view;
  }, close(){}},c);
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const p = w.peds.get(pl.pid)!;
  const pier = () => Object.assign(p.body,newBody(d.x,d.y));
  const trip = (op:'board'|'cancel') => room.onMessage(pl,{ t:'voyage', op, id:callId(w.gameDay,w.gameMinutes) });
  const sign = (slot:number) => room.onMessage(pl,{t:'ship',op:'sign',call:state.call,slot});
  const work = (choice:number, step = state.shift!.step, call = state.shift!.call) =>
    room.onMessage(pl,{t:'ship',op:'work',call,step,choice});
  const answer = () => work(duty(state.shift!).answer);
  return {p,pl,pier,trip,sign,work,answer,view:()=>state};
}
function hull() {
  const ships = [...room.world.vehicles.values()].filter(v=>v.voyageDock);
  assert.equal(ships.length,1);
  return ships[0];
}
async function restart() {
  const before = room.voyage.save();
  for (const p of [...room.world.players.values()]) await room.leave(p);
  await room.persist();
  assert.deepEqual(loadRoom(code)?.voyage, before);
  room = new Room(code,1337);
  assert.deepEqual(room.voyage.save(), before);
}
time(602);
assert.equal(hull().spec.id,'bay_freighter');
let a=join(0), b=join(1), c=join(2);
a.sign(0);
assert(!a.view().shift);
for (const x of [a,b,c]) { x.pier(); x.trip('board'); }
a.sign(0); b.sign(0);
assert(!b.view().shift);
a.trip('cancel'); assert.equal(hull().holdKg,0);
b.sign(0); a.trip('board'); a.sign(1); c.sign(2);
assert.equal(hull().holdKg,3200);
assert.equal(hull().cargoMask,7);
buildSnapshot(room.world,a.pl);
assert.equal(a.pl.sent.get(hull().id)?.[15],7);
const frozen = room.voyage.save()!;
time(624);
a.work(2); assert.equal(a.view().shift?.step,0);
a.answer(); a.work(1,0);
assert.equal(a.view().shift?.step,1);
assert.equal(frozen.ledger!.assignments.find(([k])=>k===a.pl.ownerKey)![1].step,0);
const late = join(3);
late.pier(); late.trip('board'); late.sign(2);
assert(!late.p.vehicle && !late.view().shift);
await restart();
a=join(0); b=join(1);
assert(a.p.vehicle && b.p.vehicle);
assert.equal(a.view().shift?.step,1);
assert.equal(hull().holdKg,3200);
a.answer(); assert.equal(a.pl.cash,100);
time(656);
assert(!a.p.vehicle && !b.p.vehicle);
assert(a.view().shift?.returned);
a.p.body.x += 100; a.answer(); assert.equal(a.pl.cash,100);
a.pier();
const bay = cargo(10,1);
a.work((bay.yard+1)%3); assert.equal(a.pl.cash,100);
a.answer(); a.work(bay.yard,1,10);
assert.equal(a.pl.cash,240);
assert.equal(hull().cargoMask,5);
await restart();
a=join(0); c=join(2); b=join(1);
a.work(bay.yard,1,10); assert.equal(a.pl.cash,240);
assert(!c.p.vehicle && c.view().shift?.returned);
c.answer(); c.answer();
assert.equal(c.pl.cash,240);
time(662);
assert.equal(hull().spec.id,'bay_liner');
b.answer(); b.answer(); assert.equal(b.pl.cash,240);
for (const x of [a,b,c]) { x.pier(); x.trip('board'); }
a.sign(0); b.sign(1);
a.answer(); assert.equal(a.view().shift?.step,0);
time(677);
a.answer(); a.answer(); assert.equal(a.view().shift?.step,1);
b.answer();
await restart();
a=join(0); b=join(1); c=join(2);
assert(!c.view().shift && c.p.vehicle);
time(700);
a.answer(); b.answer();
assert.equal(b.view().shift?.step,2);
await room.leave(b.pl);
time(716);
assert(!c.p.vehicle && !a.p.vehicle);
assert.equal(c.pl.cash,240);
a.work(0); a.work(0,2,11);
assert.equal(a.pl.cash,330);
await restart();
a=join(0); b=join(1);
assert(!b.p.vehicle && b.view().shift?.returned);
b.work(0); b.work(0,2,11);
assert.equal(b.pl.cash,345);
assert.equal(a.pl.cash,330);
assert.equal(room.voyage.save()!.ledger!.assignments.length,0);
// An unfinished service shift cannot be redeemed, including after the next port call.
time(783);
a.pier(); a.trip('board'); a.sign(0);
time(800);
a.answer();
time(836);
assert(!a.p.vehicle && !a.view().shift);
a.work(0,2,13);
assert.equal(a.pl.cash,330);
console.log('Three containers, two cruise jobs, four restarts, missed sailing, passenger return and five single payments passed');
