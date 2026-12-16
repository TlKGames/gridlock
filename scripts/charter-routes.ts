import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { atDesk, flightDesk } from '../src/shared/sim/trainer';
import { newBody, DT } from '../src/shared/sim/physics';
import { BTN, FLIGHT_PAY, type FlightKind } from '../src/shared/protocol';
import { vehicleIndex } from '../src/shared/packs';
import { planFlight } from '../src/server/game/systems/flightJobs';
import { spawnVehicle, removeVehicle, unseatPed } from '../src/server/game/factory';
import { processPlayers } from '../src/server/game/systems/players';
import { updateVehicles } from '../src/server/game/systems/movement';
import { updateAirliners, flightView } from '../src/server/game/systems/airliners';
import { buildSnapshot } from '../src/server/game/systems/snapshot';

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
w.gameMinutes = 0;
let seq = 0;
function tick(power=0,turn=0,buttons=0) {
  pl.queue.push([++seq,0,0,power,turn,0,buttons,-1]);
  w.time+=DT;
  w.rebuildHashes();
  processPlayers(w,DT);
  updateVehicles(w,DT);
  updateAirliners(w,DT);
}
const job = () => flightView(w,pl);
const start = (op:FlightKind) => room.onMessage(pl,{t:'flight',op});
const cancel = (vid:number,who=pl) => room.onMessage(who,{t:'flight',op:'cancel',vid});
function snapshot() {
  const s = buildSnapshot(w,pl);
  assert(s.t==='s');
  return s.you;
}
const block = () => spawnVehicle(w,vehicleIndex('sedan'),ap.ends[0].x,ap.ends[0].y,0);
assert(!planFlight(w,{...ap,block:-1},0,'cargo'));
assert(!planFlight(w,{...ap,ends:[]},0,'charter'));
assert(planFlight(w,ap,0,'cargo') && planFlight(w,ap,1,'charter'));
ped.body.x+=20;
start('cargo');
assert(!job() && !ped.vehicle);
Object.assign(ped.body,desk);
assert.deepEqual(snapshot().hangar?.flights,['charter','cargo']);
assert(!pl.garage.length);
assert(!w.registry.owned('player:'+pl.ownerKey)?.size);
for(const kind of ['charter','cargo'] as const) {
  const money = pl.cash;
  const obstacle = block();
  start(kind);
  assert(!ped.vehicle);
  removeVehicle(w,obstacle);
  start(kind);
  const loan = w.vehicles.get(ped.vehicle)!;
  assert(!w.registry.get(loan));
  assert.equal(snapshot().flightJob?.kind,kind);
  const guest = loan.seats[1];
  if (kind==='charter') assert(guest && w.peds.get(guest)?.vehicle===loan.id);
  start(kind);
  cancel(loan.id,peer);
  assert.equal(ped.vehicle,loan.id);
  cancel(loan.id);
  assert(!job() && !ped.vehicle && !w.vehicles.has(loan.id) && !w.peds.has(guest));
  assert.equal(pl.cash,money);
  start(kind);
  cancel(loan.id);
  const v = w.vehicles.get(ped.vehicle)!;
  const b = v.body, y = b.y;
  assert.equal(v.spec.id,kind+'-plane');
  const speed = ()=>Math.hypot(b.vx,b.vy);
  const fly = (power=0,turn=0,buttons=0)=>{
    assert(ped.vehicle && seq<6500,JSON.stringify([seq,b,job(),messages.at(-1)]));
    tick(power,turn,buttons);
  };
  while(speed()<25) fly(1,0,BTN.up);
  while(b.alt<54) fly(0,0,BTN.up);
  while(b.y-y<525) fly();
  assert.equal(job()?.step,1);
  const target = job()!;
  const steps = Math.round(Math.PI*Math.abs(target.x-b.x)/(2*speed()*DT));
  const steer = Math.sign(b.x-target.x);
  function reverse() {
    for(let i=0;i<steps;i++) fly(0,steer*Math.PI/(steps*DT*v.spec.turnRate));
    for(let i=0;i<12;i++) fly();
  }
  reverse();
  while(b.y-y> -180) fly();
  assert.equal(job()?.step,2,JSON.stringify([target,b]));
  reverse();
  while(b.y-y< -140) fly();
  assert.equal(job()?.step,3);
  const car = block();
  while(b.alt>0) fly(0,0,BTN.down);
  while(speed()>0) fly(-1);
  assert(job()?.label.includes('blocked'));
  assert.equal(pl.cash,money);
  removeVehicle(w,car);
  tick();
  assert(!ped.vehicle && !job() && !w.vehicles.has(v.id));
  assert.equal(pl.cash,money+FLIGHT_PAY[kind]);
  cancel(v.id);
  tick();
  assert.equal(pl.cash,money+FLIGHT_PAY[kind]);
  console.log(kind,seq,pl.cash-money);
}

// No payout or ghost fleet on cancellation, invalid payload, abandonment,
// crash, stale controls, expiry or leave. The next pilot can use the strip.
const paid = pl.cash;
for(const reason of ['cancel','guest','abandon','crash','starve','expire','leave']) {
  start(reason==='crash' || reason==='expire' ? 'cargo':'charter');
  const loan = w.vehicles.get(ped.vehicle)!;
  assert(loan);
  const rider = loan.seats[1];
  for(let i=0;i<150;i++) tick(1,0,BTN.up);
  assert(loan.body.alt>0 && job()?.step===0);
  switch(reason) {
    case 'cancel': cancel(loan.id); break;
    case 'guest': unseatPed(w,w.peds.get(rider)!,false); break;
    case 'abandon': unseatPed(w,ped,false); break;
    case 'crash': loan.body.crashed = true; break;
    case 'starve': pl.starved = 151; break;
    case 'expire': w.time+=301; break;
    case 'leave': await room.leave(pl); break;
  }
  updateAirliners(w,DT);
  assert(!job() && !w.vehicles.has(loan.id) && !w.peds.has(rider),reason);
  assert.equal(pl.cash,paid);
  assert(!w.registry.find(loan.vin));
  if(reason!=='leave') {
    assert(atDesk(w.city,ped.body.x,ped.body.y) && !ped.vehicle,reason);
    tick();
  }
}
room.onMessage(peer,{t:'flight',op:'cargo'});
assert(flightView(w,peer));
cancel(flightView(w,peer)!.vid,peer);
assert(!flightView(w,peer));
console.log('Job cleanup and runway reuse passed.');

// Check both fleet configurations under the complete room loop, including
// population streaming, automatic airport traffic and NPC updates.
{
  const live = new Room('FLYY',1337);
  const pilot = live.join('Aviator',{send(){},close(){}});
  live.stop();
  if (typeof pilot==='string') throw Error(pilot);
  const world = live.world, body = world.peds.get(pilot.pid)!.body;
  world.gameMinutes = 0;
  const airport = world.city.airports![0];
  Object.assign(body,newBody(desk.x,desk.y));
  let n = 0;
  for(const op of ['charter','cargo'] as const) {
    live.onMessage(pilot,{t:'flight',op});
    const id: number = flightView(world,pilot)!.vid;
    const vehicle = world.vehicles.get(id)!;
    const guest = vehicle.seats[1];
    for(let i=0;i<180;i++) {
      pilot.queue.push([++n,0,0,1,0,0,BTN.up,-1]);
      live.tick();
    }
    assert(vehicle.body.alt>0 && flightView(world,pilot)?.kind===op);
    if(guest) assert.equal(world.peds.get(guest)?.vehicle,id);
    live.onMessage(pilot,{t:'flight',op:'cancel',vid:id});
    assert(!world.vehicles.has(id) && !world.peds.has(guest));
    assert.equal(atDesk(world.city,body.x,body.y),airport);
  }
  console.log('Both company planes took off and returned in the full room simulation.');
}
