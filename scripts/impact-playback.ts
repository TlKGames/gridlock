import assert from 'node:assert/strict';
import { VehicleImpacts, type Displacement } from '../src/client/game/vehicleImpacts';
import { EntityStore, type ViewEntity } from '../src/client/net/entities';
import { newRide } from '../src/client/render/vehicleRide';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { EK, FX } from '../src/shared/protocol';
import { newBody, DT, stepVehicle, emptyControls } from '../src/shared/sim/physics';
import { bump } from '../src/shared/sim/dynamic';
import type { StaticWorld } from '../src/shared/world/collision';

const flat={flightFloor:()=>0,groundAt:()=>0,gradeAt:()=>0,cliff:()=>null,
  resolveObb:()=>null,resolveCircle:()=>null} as unknown as StaticWorld;
const store=new EntityStore(), type=vehicleIndex('sedan'), spec=VEHICLES[type];
function vehicle(id:number,x:number):ViewEntity {
  const e:ViewEntity={id,x,y:0,angle:0,alt:0,vx:0,vy:0,kind:EK.Veh,turret:0,trailer:0,
    samples:[],data:[id,EK.Veh,type,0,0,0,0,0,0,0,0],seen:0};
  store.all.set(id,e);
  return e;
}
const own=vehicle(1,0), target=vehicle(2,spec.length);
const rides=[newRide(),newRide()];
let sparks=0;
const playback=new VehicleImpacts(store,flat,id=>rides[id-1],()=>sparks++);
const car=newBody(0,0), other=newBody(target.x,0);
car.vx=24;
const impact=bump(car,spec,other,spec,{nx:-1,ny:0,depth:0});
playback.hit({own:1,target:2,car,other,spec,nx:-1,ny:0,impact,
  ownDx:car.vx-24,ownDy:car.vy,dx:other.vx,dy:other.vy,time:0});
assert.ok(own.contactDamage!&12);
assert.ok(target.contactDamage!&48);
assert.equal(target.data[10],0);
assert.ok(rides[0].vp<0 && rides[1].vp>0);
assert.equal(sparks,1);
assert.equal(playback.echo([FX.Spark,0,0,1,3],100),false);
assert.equal(playback.echo([FX.Spark,0,0,2,1],120),true);
assert.equal(playback.echo([FX.Spark,0,0,2,1],125),false);
const start=target.x, coast=emptyControls();
let last=start, first=0;
for(let i=1;i<=20;i++) {
  stepVehicle(other,spec,coast,DT,flat,false);
  if(i>=4) {
    target.x=other.x; target.vx=other.vx;
    target.data[10]=48;
  }
  const out=new Map<number,Displacement>();
  playback.project(i*DT*1000,.12,out);
  const x=target.x+(out.get(2)?.dx??0);
  assert.ok(Math.abs(x-other.x)<1e-6,'packet doubled the hit at '+i);
  if(i===1) first=x-last;
  assert.ok(x>=last && x-last<=first+.001);
  if(i===20) { assert.ok(x-last<first); assert.equal(out.size,0); }
  last=x;
}
assert.equal(target.contactDamage,undefined);
assert.equal(target.contactRoll,undefined);
assert.equal(target.data[10],48);
console.log('Contact dents, suspension, spark echo and coast through delayed snapshots passed.');

// Project the same frame twice, as the game does before and after local input.
// The second pass must leave the first displacement intact, including yaw.
function corner(mass:number) {
  const a=newBody(0,.75), b=newBody(spec.length,0);
  target.x=b.x; target.angle=target.vx=0;
  a.vx=20;
  const attacker={...spec,mass};
  const speed=bump(a,attacker,b,spec,{nx:-1,ny:0,depth:0});
  playback.hit({own:1,target:2,car:a,other:b,spec:attacker,nx:-1,ny:0,impact:speed,
    ownDx:a.vx-20,ownDy:a.vy,dx:b.vx,dy:b.vy,time:1000});
  const before=new Map<number,Displacement>(), after=new Map<number,Displacement>();
  playback.project(1016,.12,before);
  const k=before.get(2)!;
  target.x+=k.dx; target.y+=k.dy; target.angle+=k.da;
  playback.project(1016,.12,after,before);
  const j=after.get(2)!;
  assert.ok(Math.abs(k.dx-j.dx)<1e-8 && Math.abs(k.da-j.da)<1e-8);
  assert.ok(Math.abs(k.da)>0 && k.dx>0);
  target.y=0;
  return k.dx;
}
assert.ok(corner(spec.mass*2)>corner(spec.mass*.5));
console.log('Off-center yaw, mass response and same-frame projection passed.');
