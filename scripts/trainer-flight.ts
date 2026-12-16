import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { atDesk, flightDesk, trainerPhase } from '../src/shared/sim/trainer';
import { newBody, stepVehicle, emptyControls, DT } from '../src/shared/sim/physics';
import { BTN, type InputMsg } from '../src/shared/protocol';
import { vehicleIndex } from '../src/shared/packs';
import { spawnVehicle, removeVehicle } from '../src/server/game/factory';
import { processPlayers } from '../src/server/game/systems/players';
import { updateVehicles } from '../src/server/game/systems/movement';
import { updateAirliners, airlinerStates } from '../src/server/game/systems/airliners';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { Predictor } from '../src/client/game/predict';
import { StaticWorld } from '../src/shared/world/collision';
import { EntityStore, interpolate } from '../src/client/net/entities';

const room = new Room('SKYY',1337);
room.stop();
const w = room.world, ap = w.city.airports![0], desk = flightDesk(w.city,ap)!;
const messages: string[] = [];
function join(name:string) {
  const pl = room.join(name,{send(s){ messages.push(s); },close(){}});
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  Object.assign(w.peds.get(pl.pid)!.body,newBody(desk.x,desk.y));
  return pl;
}
const pl = join('Pilot'), peer = join('Tower'), ped = w.peds.get(pl.pid)!;
assert.equal(atDesk(w.city,desk.x,desk.y),ap);
assert(!atDesk({...w.city,airports:[]},desk.x,desk.y));
assert(!flightDesk(w.city,{...ap,ends:[]}));
let seq = 0;
function tick(power=0,turn=0,buttons=0) {
  const input: InputMsg = [++seq,0,0,power,turn,0,buttons,-1];
  pl.queue.push(input);
  w.time += DT;
  w.rebuildHashes();
  processPlayers(w,DT);
  updateVehicles(w,DT);
  updateAirliners(w,DT);
  return input;
}
w.gameMinutes = 0;
const block = spawnVehicle(w,vehicleIndex('sedan'),ap.ends[0].x,ap.ends[0].y,0);
tick(0,0,BTN.enter);
assert(!ped.vehicle);
removeVehicle(w,block);
tick(0,0,BTN.enter);
const v = w.vehicles.get(ped.vehicle)!;
assert.equal(v.spec.id,'trainer');
const b = v.body, start = {...b}, fx = Math.cos(b.angle), fy = Math.sin(b.angle);
const along = () => (b.x-start.x)*fx+(b.y-start.y)*fy;
const speed = () => Math.hypot(b.vx,b.vy);
const snap = (user: typeof pl) => {
  const s = buildSnapshot(w,user);
  assert(s.t === 's');
  return s;
};
const predictor = new Predictor(new StaticWorld(w.city),w.map);
predictor.reconcile(snap(pl).you,pl.ack);
const store = new EntityStore();
const packet = () => ({due:seq+3,mine:snap(pl),other:snap(peer),pos:{...b}});
const packets: ReturnType<typeof packet>[] = [];
let worst = 0, remote = 0, samples = 0;
function fly(power=0,turn=0,buttons=0) {
  assert(seq<2500 && ped.vehicle,JSON.stringify([seq,b,messages.at(-1)]));
  predictor.apply(tick(power,turn,buttons));
  if (!(seq%2)) packets.push(packet());
  if (packets[0]?.due === seq) {
    const {mine,other,pos} = packets.shift()!;
    predictor.reconcile(mine.you,mine.ack);
    store.ingest(other.st,other.e,other.k);
    const entity = store.all.get(v.id)!;
    assert(entity,'The terminal observer lost the trainer');
    interpolate(entity,other.st);
    assert(Math.abs(Math.sin(entity.angle-pos.angle))<.011);
    assert(Math.abs(entity.data[14]-(pos.vz??0))<.011 && Math.abs(entity.data[15]-pos.av)<.011);
    remote = Math.max(remote,Math.hypot(entity.x-pos.x,entity.y-pos.y,entity.alt-pos.alt));
    samples++;
  }
  const p = predictor.body;
  worst = Math.max(worst,Math.hypot(p.x-b.x,p.y-b.y,p.alt-b.alt));
}
function reverse() {
  for(let i=0;i<157;i++) fly(0,Math.sign(fy)*.6/v.spec.turnRate);
  for(let i=0;i<12;i++) fly();
}
while(speed()<25) fly(1,0,BTN.up);
assert(b.alt>0);
fly(0,0,BTN.enter);
while(b.alt<54) fly(0,0,BTN.up);
while(along()<375) fly();
reverse();
while(along()>-180) fly();
reverse();
while(along()<-140) fly();
while(b.alt>0) fly(0,0,BTN.down);
while(speed()>0) fly(-1);
console.log({samples,worst,remote});
assert(samples>1000 && worst<.001 && remote<.012);
assert(!b.crashed && ped.vehicle);
tick(0,0,BTN.enter);
assert(!ped.vehicle && !w.vehicles.has(v.id));
assert(atDesk(w.city,ped.body.x,ped.body.y));
function borrow() {
  tick(0,0,BTN.enter);
  const loan = w.vehicles.get(ped.vehicle)!;
  assert(loan?.spec.id==='trainer',messages.at(-1));
  return loan;
}
const crash = borrow();
Object.assign(w.peds.get(peer.pid)!.body,desk);
peer.queue.push([1,0,0,0,0,0,BTN.enter,-1]);
tick();
assert(!w.peds.get(peer.pid)!.vehicle);
for(let i=0;i<162;i++) tick(1,0,BTN.up);
assert(crash.body.alt>0);
let stalled = false;
for(let i=0;i<250 && ped.vehicle;i++) {
  tick(-1);
  const c = crash.body;
  if (trainerPhase(c.alt,Math.hypot(c.vx,c.vy),c.vz??0).startsWith('Stall')) stalled = true;
}
assert(stalled && crash.body.crashed && !ped.vehicle && !w.vehicles.has(crash.id));
assert(atDesk(w.city,ped.body.x,ped.body.y));
const bare = new StaticWorld({...w.city,airports:[]});
const lost = {...start};
stepVehicle(lost,v.spec,emptyControls(),DT,bare,true);
assert(lost.crashed);
for (const [vx,vy,vz] of [[0,35,-4],[0,20,-9],[20,0,-4],[0,19,-4]]) {
  const approach = {...start,vx,vy,vz,angle:Math.atan2(vy,vx),alt:.01};
  stepVehicle(approach,v.spec,{...emptyControls(),down:true},DT,w.statics,true);
  assert.equal(!!approach.crashed,vy!==19);
}
const abandoned = borrow();
for(let i=0;i<150;i++) tick(1,0,BTN.up);
assert(abandoned.body.alt>0);
for(let i=0;i<160;i++) {
  w.time+=DT;
  processPlayers(w,DT);
  updateVehicles(w,DT);
  updateAirliners(w,DT);
}
assert(!ped.vehicle && !w.vehicles.has(abandoned.id));
const timeout = borrow();
w.gameMinutes = 720;
for(let i=0;i<8900;i++) {
  w.time+=DT;
  updateAirliners(w,DT);
  assert(!airlinerStates(w).some(f=>f.phase==='approach' || f.phase==='takeoff'));
}
assert(messages.some(m=>m.includes('30 seconds')));
w.gameMinutes = 0;
w.time+=5;
tick();
assert(!ped.vehicle && !w.vehicles.has(timeout.id));
// Flights queued at the hold line get priority after the loan expires.
let departed = false;
for (let i=0;i<5400;i++) {
  w.time += DT;
  updateAirliners(w,DT);
  if (airlinerStates(w).some(f=>f.phase==='takeoff')) departed = true;
}
assert(departed);
const leaving = borrow();
for(let i=0;i<150;i++) tick(1,0,BTN.up);
assert(leaving.body.alt>0);
w.gameMinutes=720;
tick();
const arriving = () => airlinerStates(w).some(f=>f.phase==='approach');
assert(!arriving());
await room.leave(pl);
assert(!w.vehicles.has(leaving.id));
updateAirliners(w,DT);
assert(arriving());
Object.assign(w.peds.get(peer.pid)!.body,desk);
peer.queue.push([2,0,0,0,0,0,BTN.enter,-1]);
processPlayers(w,DT);
assert(!w.peds.get(peer.pid)!.vehicle && messages.at(-1)?.includes('Runway occupied'));
