import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLES } from '../src/shared/packs';
import { generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { register } from 'node:module';
import type { Input } from '../src/client/game/input';
import { SeatView } from '../src/client/render/seatView';
import { planeBank } from '../src/client/render/airportView';
import { ChaseCamera } from '../src/client/render/camera';

Object.assign(globalThis,{window:{}});
register('./tests/asset-url.mjs',import.meta.url);
const {viewSpot} = await import('../src/client/game/viewMode');
const city = generateCity(1337), world = new StaticWorld(city);
const hangar = city.buildings.find(b=>b.kind==='hangar')!;
const y = (hangar.rect.y0+hangar.rect.y1)/2;
const look = {x:0,y:0}, input = {fpYaw:0,fpPitch:0} as Input;
const fleet = VEHICLES.filter(v=>v.movement==='plane'||v.movement==='rotor');
let minimum = 1, frames = 0;
for (const spec of fleet) for(const hz of [30,60,144]) {
  const cam = new THREE.PerspectiveCamera(50,16/9,1.5,900);
  const view = new SeatView(cam,new THREE.Scene());
  view.blocker = (x,y,tx,ty,z)=>world.raycast(x,y,tx,ty,z)?.t ?? null;
  const own = {pid:1,vid:2,x:0,y,angle:0,alt:hangar.h+15,driving:true,vx:30,vy:0};
  function frame(x:number,alt:number,zoom=1,pitch=.24) {
    own.x=x; own.alt=alt;
    const spot = viewSpot('chase',own,own,alt,input,undefined,spec)!;
    spot.back! *= zoom;
    spot.pitch=pitch;
    view.apply(1/hz,spot,look);
    cam.updateMatrixWorld();
    const pivot = new THREE.Vector3(x,alt+spot.eye!,y);
    const fraction = cam.position.distanceTo(pivot)/spot.back!;
    pivot.project(cam);
    return {fraction,offset:Math.hypot(pivot.x,pivot.y)};
  }
  for(let i=0;i<hz;i++) frame(hangar.rect.x0-25,own.alt);
  for(let i=0;i<hz*3;i++) {
    const result = frame(hangar.rect.x0-15+30*i/hz,own.alt);
    assert(result.offset<1e-6,spec.id+' pivot drift');
    minimum = Math.min(minimum,result.fraction);
    frames++;
  }
  // Orbit below the aircraft at maximum distance, without treating the
  // aircraft's belly as ground. Let the normal zoom easing finish.
  for(let i=0;i<hz*5;i++) frame(hangar.rect.x1+2,own.alt,2,-.12);
  const low = frame(hangar.rect.x1+2,own.alt,2,-.12);
  assert(Math.abs(low.fraction-1)<1e-5 && low.offset<1e-6,spec.id+' low orbit '+JSON.stringify(low));
  // A hangar that actually reaches the boom must still block it.
  assert(frame(hangar.rect.x1+5,3).fraction<.85,spec.id+' clipped inside hangar');
}
console.log(fleet.length,'aircraft,',frames,'crossing frames, minimum chase distance ratio',minimum);
assert(minimum>.99999,'Chase camera pulled in over a hangar');

// The same speed and zoom should frame the aircraft the same way at every
// altitude, even above the old absolute 115 m cap.
for(const zoom of [.6,1,2]) {
  const cam = new THREE.PerspectiveCamera(50,16/9,1.5,900);
  const top = new ChaseCamera(cam);
  top.zoom = zoom;
  let reference = 0;
  for(let i=-360;i<=900;i++) {
    const alt = Math.max(0,i*8/60), x = i*.5;
    top.update(1/60,x,0,30,0,alt,x,0,true,false,0,false,alt);
    cam.updateMatrixWorld();
    if(i===0) reference = cam.position.y;
    if(i>0) {
      const center = new THREE.Vector3(x,alt,0).project(cam);
      assert(Math.abs(cam.position.y-alt-reference)<.001);
      assert(Math.abs(center.x)<.95 && Math.abs(center.y)<.95 && center.z<1);
    }
  }
}
for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]) for(const turn of [-.62,.62]) {
  const pose = new THREE.Euler(planeBank(turn),-yaw,.15,'YXZ');
  const right = new THREE.Vector3(0,0,5).applyEuler(pose);
  const left = new THREE.Vector3(0,0,-5).applyEuler(pose);
  assert(turn*(left.y-right.y)>0,'The inside wing must dip');
}
assert.equal(planeBank(0),0);
console.log('Low orbit, actual obstruction, overhead climb to 120 m and inside-wing bank passed.');
