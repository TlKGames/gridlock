import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { Router } from '../src/client/game/route';
import { reliefOf } from '../src/shared/world/districtRelief';
import { streetGrades } from '../src/shared/world/streetGrades';
import { LEVEL_BAND } from '../src/shared/world/levels';
import { streetLift } from '../src/shared/world/pavement';
import { pedIndex, vehicleIndex } from '../src/shared/packs';
import { stepVehicle } from '../src/shared/sim/physics';
import { cruise, newDrive } from '../src/server/game/ai/driving';
import { laneOf } from '../src/server/game/ai/route';
import { seatPed, spawnPed, spawnVehicle } from '../src/server/game/factory';
import type { S2C } from '../src/shared/protocol';

process.env.GRIDLOCK_DATA='data-smoke/district-relief';
const room=new Room('HILL',1337);
let stats:Extract<S2C,{t:'mapStats'}>|undefined;
const pl=room.join('Survey',{send(m){const msg=JSON.parse(String(m)) as S2C;if(msg.t==='mapStats')stats=msg;},close(){}});
room.stop();
if(typeof pl==='string')throw Error(pl);
const w=room.world,field=reliefOf(w.city)!,g=streetGrades(w.map),router=new Router(w.city);
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-5,a+' vs '+b);
assert(field.pads.length>30);
for(const pad of field.pads){
  const b=w.city.blocks[pad.block];
  for(const i of b.lots){
    const house=w.city.lots[i].building;
    if(!house)continue;
    const r=house.rect;
    for(const x of [r.x0,r.x1])for(const y of [r.y0,r.y1]){
      close(field.height(x,y),pad.height);
      close(field.height(x+LEVEL_BAND,y),pad.height);
    }
  }
}
const bends=[...field.bends.values()];
assert(bends.some(b=>b.seg.bridge)&&bends.some(b=>!b.seg.bridge));
for(const b of bends){
  const p=(a:number,d=0)=>b.horizontal?{x:a,y:b.center+d}:{y:a,x:b.center+d};
  const mid=(b.start+b.end)/2,top=p(mid,b.offset(mid));
  assert(Math.abs(b.offset(mid))>1);
  close(b.offset(b.start),0);close(b.offset(b.end),0);
  for(const side of [-1,1])for(const d of [0,b.half-.1,b.half+1.5]){
    const survey=p(mid,side*d),q=field.transform(survey.x,survey.y)!;
    const back=field.transform(q.x,q.y,true)!;
    close(back.x,survey.x);close(back.y,survey.y);
    if(d<b.half)assert(w.map.onRoad(q.x,q.y));
  }
  close(w.map.nearestSegment(top.x,top.y).d,0);
  close(w.statics.flightFloor(top.x,top.y),g.surface(top.x,top.y)+streetLift(w.map,top.x,top.y));
  for(const dir of [-1,1]){
    const path=router.route(p(mid-dir*20),p(mid+dir*20));
    assert(path.some(q=>Math.hypot(q.x-top.x,q.y-top.y)<1.6));
  }
}
room.onMessage(pl,{t:'mapStats'});
assert(stats);
const {residents,households}=room.census;
const living=residents.filter(r=>!r.deceased&&!r.moved&&!households[r.household-1]?.gone);
const sum=(a:number[])=>a.reduce((n,v)=>n+v,0);
assert.equal(stats.residents.length,w.city.blocks.length);
assert.equal(sum(stats.residents),living.filter(r=>w.city.lots[households[r.household-1]?.lot]).length);
assert.equal(sum(stats.jobs),living.filter(r=>r.job&&w.city.lots[r.job.lot]).length);
assert(sum(stats.jobs)>0);
console.log(field.pads.length,'blocks',bends.length,'bends',sum(stats.residents),'residents',sum(stats.jobs),'primary jobs');

const bend=bends.find(b=>b.horizontal)!;
const lane=laneOf(w,bend.seg,1,0);
const car=spawnVehicle(w,vehicleIndex('sedan'),bend.start,lane.sy,0);
const ped=spawnPed(w,pedIndex('civilian'),bend.start,lane.sy);
seatPed(w,ped,car,0);
ped.ai!.drive=newDrive(w,car);
car.body.vx=12;
let error=0;
for(let i=0;i<400&&car.body.x<bend.end-10;i++){
  w.rebuildHashes();
  cruise(w,car,ped,1/30);
  stepVehicle(car.body,car.spec,car.ctl,1/30,w.statics,true);
  error=Math.max(error,Math.abs(car.body.y-lane.sy-bend.offset(car.body.x)));
}
console.log('Max lateral deviation',error,'m',car.body.x,bend.end);
assert(car.body.x>=bend.end-10&&error<.65);
