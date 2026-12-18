import { PedestrianPreview } from '../src/client/game/pedestrianPreview';
import { EntityStore, type ViewEntity } from '../src/client/net/entities';
import { EK, PF } from '../src/shared/protocol';
import { pedIndex } from '../src/shared/packs';
import { newRide, rideOver } from '../src/client/render/vehicleRide';
import assert from 'node:assert/strict';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { DT, emptyControls, newBody, stepVehicle, stepTrailer } from '../src/shared/sim/physics';
import { takeoff, rigMass } from '../src/shared/sim/launch';
import { bump } from '../src/shared/sim/dynamic';
import { stepThrown, throwPed } from '../src/shared/sim/pedImpact';
import { impactPose } from '../src/client/render/impactPose';
import type { StaticWorld } from '../src/shared/world/collision';
import type { PedView } from '../src/client/render/pedMesh';
import { Group } from 'three';

const sedan = VEHICLES[vehicleIndex('sedan')], rig = VEHICLES[vehicleIndex('semi')];
const road = (left=0,right=0) => ({
  flightFloor:(x:number)=>x*(x<0 ? left : right), groundAt:()=>0, gradeAt:()=>0,
  cliff:()=>null, resolveObb:()=>null, resolveCircle:()=>null,
}) as unknown as StaticWorld;
const flat=road(), ctl=emptyControls();
function crest(speed:number, left:number,right:number,s=sedan) {
  const b = newBody(speed*DT/2,0);
  b.vx=speed;
  takeoff(road(left,right),s,b,-b.x,0);
  return b;
}
for (const grade of [.04,.18,.55,-.1,0]) {
  const b=crest(30,grade,grade-.25);
  assert(Math.abs(b.flight!/b.vx-grade)<1e-6);
  assert(Math.abs(Math.hypot(b.vx,b.flight!)-30)<1e-6);
}
assert.equal(crest(5,0,-.1).flight,undefined);
assert.equal(crest(30,0,0).flight,undefined);
assert.equal(crest(30,0,.3).flight,undefined);
assert.equal(crest(30,0,-.1).flight,0);
assert.equal(crest(15,0,-.15,{...sedan,mass:10000}).flight,undefined);
assert.equal(crest(15,0,-.15).flight,0);
assert.equal(rigMass(rig),21000);
assert.equal(crest(20,0,-.2,rig).flight,undefined);
assert.equal(crest(20,0,-.2,{...rig,trailer:undefined}).flight,0);
const airborne=crest(26,.2,-.2,rig);
assert(airborne.flight!>0);
const before=airborne.vx;
stepTrailer(airborne,rig,.1,DT,flat,{braking:1});
assert.equal(airborne.vx,before);
const drop=newBody(-.2,0);
drop.vx=26;
let peak=0;
for(let i=0;i<90;i++){
  stepVehicle(drop,sedan,ctl,DT,road(0,-.15),true);
  peak=Math.max(peak,drop.alt);
  assert(drop.alt>=0);
}
assert(peak>.4 && drop.flight===undefined);
// Same vertical speed, three landing slopes. Matching the descent
// should make touchdown gentler, meeting an upslope should hit harder.
function land(slope:number){
  const b = newBody(0,0);
  b.vx=20; b.alt=.04; b.flight=-5;
  stepVehicle(b,sedan,ctl,DT,road(slope,slope),true);
  return b.landing!;
}
assert(land(-.15)<land(0) && land(0)<land(.15));
const ledge = {...flat,flightFloor:(x:number)=>x<0 ? 4 : 0,
  cliff:(b:{x:number},px:number)=>{b.x=px;return {nx:-1,ny:0};}} as unknown as StaticWorld;
const off = newBody(-.25,0);
off.vx=20;
stepVehicle(off,sedan,ctl,DT,ledge,true);
assert(off.x>0 && off.alt>3.9 && off.flight!<0);
function crash(speed:number,angle:number,attacker=rig) {
  const a=newBody(-2,0), b=newBody(0,0,angle);
  a.vx=speed;
  bump(a,attacker,b,sedan,{nx:-1,ny:0,depth:0});
  let roll=0,alt=0;
  for(let i=0;i<300;i++){
    stepVehicle(b,sedan,ctl,DT,flat,false);
    roll=Math.max(roll,Math.abs(b.roll??0)); alt=Math.max(alt,b.alt);
  }
  console.log({speed,angle,roll,alt,end:b.roll,spin:b.spin});
  assert.equal(b.alt,0);
  assert(!b.spin);
  for(let i=0;i<300;i++) stepVehicle(b,sedan,{...ctl,throttle:1,handbrake:true},DT,flat,true);
  assert(!b.roll && !b.spin);
  return {roll,alt};
}
assert.equal(crash(3,1.57).alt,0);
const side=crash(30,Math.PI/2);
assert(side.roll>Math.PI/2 && side.alt>0);
assert.equal(crash(30,0).roll,0);
assert(crash(30,Math.PI/2,sedan).alt<side.alt);

for (const roll of [-Math.PI,Math.PI,Math.PI/2,-Math.PI/2]) {
  const stranded = {...newBody(0,0),roll};
  for(let i=0;i<300;i++) stepVehicle(stranded,sedan,{...ctl,throttle:1,handbrake:true},DT,flat,true);
  assert(!stranded.roll && !stranded.spin);
}
const ped=newBody(0,0);
throwPed(ped,sedan,17,2,1,0);
const actor=Object.fromEntries(['root','body','legL','legR','armL','armR','foreL','foreR','shinL','shinR'].map(k=>[k,new Group()])) as unknown as PedView;
let high=0, split=0;
for(let i=0;i<180;i++){
  if(ped.tumble!==undefined) stepThrown(ped,DT,flat);
  impactPose(actor,DT,1,true,ped.tumble,ped.alt,ped.vx,ped.vy);
  high=Math.max(high,ped.alt);
  split=Math.max(split,Math.abs(actor.legL.rotation.z-actor.legR.rotation.z));
  assert(actor.shinL.rotation.z<=0 && actor.foreR.rotation.z>=0);
}
assert(ped.x>8 && high>1 && split>.2);
assert.equal(ped.tumble,undefined);
assert.equal(ped.alt,0);
assert(Math.abs(Math.cos(actor.body.rotation.z))<.01);
impactPose(actor,DT,1,false,undefined,0,0,0);
assert.equal(actor.body.position.x,0);
console.log('Crests, drops, trailer loading, impact roll, recovery and pedestrian joints passed.');

// Free flight changes vertical velocity without applying a pitch torque.
const ramp=road(.25,0), flying=crest(25,.25,0);
flying.alt=1;
const nose=flying.pitch!;
assert(Math.abs(nose-Math.atan(.25))<1e-6);
for(let tick=0;tick<24;tick++){
  stepVehicle(flying,sedan,ctl,DT,ramp,true);
  assert(Math.abs(flying.pitch!-nose)<1e-6);
}
assert(flying.flight!<0);
flying.pitchRate=-.8;
stepVehicle(flying,sedan,ctl,DT,ramp,true);
assert(Math.abs(flying.pitch!-nose+.8*DT)<1e-6);
const suspended=newRide();
suspended.p=.31; suspended.r=-.24;
rideOver(suspended,sedan,0,0,0,24,DT,2);
assert.equal(suspended.p,.31); assert.equal(suspended.r,-.24);

// Moving under the bumper should trigger the ragdoll even if no server
// sample has arrived. The preview must leave the network buffers untouched.
const store=new EntityStore(), preview=new PedestrianPreview();
const driver={pid:1,vid:2,driving:true,x:0,y:0,vx:24,vy:0,angle:0,alt:0};
const person=(id:number,flags:number,y=0) => {
  const x=sedan.length/2+.45;
  const e:ViewEntity={id,x,y,angle:0,alt:0,vx:0,vy:0,kind:EK.Ped,turret:0,trailer:0,
    samples:[],seen:1,data:[id,EK.Ped,pedIndex('civilian'),x,y,0,flags,-1,0,0]};
  store.all.set(id,e);
  return e;
};
const walker=person(3,0), jumper=person(4,PF.jump), missed=person(5,0,3), protectedPed=person(6,PF.player);
preview.frame(store,flat,driver,sedan,DT,.16,false);
preview.frame(store,flat,{...driver,x:.8},sedan,DT,.16,false);
assert(walker.preview && walker.preview.vx>10 && walker.preview.x>walker.x && walker.preview.alt>0);
assert.equal(walker.data[6],0);
for (const e of [jumper,missed,protectedPed]) assert.equal(e.preview,undefined);
for(let i=0;i<18;i++) preview.frame(store,flat,null,undefined,DT,.16,false);
assert.equal(walker.preview,undefined);
console.log('Pitch and bank retained through apex. First-frame pedestrian response and handoff passed.');

// A glancing collision transfers angular momentum through a shared
// contact point. Check the combined linear and angular momentum about
// an arbitrary origin independently of the contact solver.
const a=newBody(4,2,.2), b=newBody(8.5,2.9,-.12);
a.vx=15; a.vy=3; a.av=.7; b.vx=-4; b.vy=2; b.av=-.4;
const van={...sedan,mass:2600,length:5.3,width:2.1};
const momentum=(q:typeof a, spec:typeof sedan)=>{
  const m=rigMass(spec), inertia=m*(spec.length**2+spec.width**2)/12;
  return [m*q.vx,m*q.vy,m*(q.x*q.vy-q.y*q.vx)+inertia*q.av,
    (m*(q.vx*q.vx+q.vy*q.vy)+inertia*q.av*q.av)/2];
};
const total=()=>momentum(a,sedan).map((n,i)=>n+momentum(b,van)[i]);
const start=total();
assert(bump(a,sedan,b,van,{nx:-1,ny:0,depth:0})>0);
const end=total();
for (let i=0;i<3;i++) assert(Math.abs(end[i]-start[i])<1e-6);
assert(end[3]<start[3]);
const walkerBody=newBody(0,0), carBody=newBody(-2,0);
carBody.vx=19;
throwPed(walkerBody,sedan,19,0,1,0,carBody);
assert(Math.abs(78*walkerBody.vx+sedan.mass*(carBody.vx-19))<1e-6);
console.log('Glancing contact and pedestrian recoil conserve planar momentum.');

// Cover the whole curb crossing, including the tick after the front
// has climbed the step and the high part is behind the center.
for(const speed of [4,9,15,25,40]) for(const sign of [-1,1]) {
  const curb={...flat,flightFloor:(x:number)=>x<0 ? 0 : sign*.13} as unknown as StaticWorld;
  const b=newBody(-4,0);
  b.vx=speed;
  for(let i=0;i<Math.ceil(9/(speed*DT));i++) {
    const x=b.x; b.x+=speed*DT;
    takeoff(curb,sedan,b,x,0);
    assert.equal(b.flight,undefined);
    assert.equal(b.pitchRate,undefined);
  }
}
for(const speed of [4,7,10]) assert.equal(crest(speed,.25,-.25).flight,undefined);
for(const fps of [30,60,144]) {
  const ride=newRide();
  rideOver(ride,sedan,100,100,0,14,1/fps,.2,-6);
  let bottom=0, rebound=0;
  for(let i=0;i<fps;i++){
    rideOver(ride,sedan,100,100,0,14,1/fps);
    bottom=Math.min(bottom,ride.z-ride.tz);
    rebound=Math.max(rebound,ride.z-ride.tz);
  }
  assert.ok(bottom<-.05 && bottom>-.14 && rebound>.01 && rebound<.06);
  assert.ok(Math.abs(ride.z-ride.tz)<.002);
  console.log(fps,'fps landing travel (cm)',(bottom*100).toFixed(1),(rebound*100).toFixed(1));
}
