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
  stepVehicle(b,sedan,ctl,DT,road(0,slope),true);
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
