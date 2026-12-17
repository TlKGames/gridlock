import assert from 'node:assert/strict';
import { Group } from 'three';
import { World } from '../src/server/game/world';
import { VEHICLES,vehicleIndex } from '../src/shared/packs';
import { at,LANE } from '../src/shared/world/marinas';
import { seaHeight } from '../src/shared/world/coastHeight';
import { newBody,emptyControls } from '../src/shared/sim/physics';
import { afloat,stepBoat } from '../src/shared/sim/boat';
import { clearance,displacement,draft,hullOffset,soundings } from '../src/shared/sim/hull';
import { floatBoat } from '../src/client/render/boats';
import type { Effects } from '../src/client/render/effects';

const types=VEHICLES.filter(s=>s.movement==='boat');
assert.deepEqual(types.map(s => s.id).sort(), [
  'bay_freighter', 'bay_liner', 'cruiser', 'lobster_boat', 'skiff', 'speedboat', 'trawler',
]);
const spec=VEHICLES[vehicleIndex('skiff')];
const w=new World(1337),{map,statics}=w;
const controls={...emptyControls(),throttle:1};
const tick=(b:ReturnType<typeof newBody>)=>stepBoat(b,spec,controls,1/30,statics,true);
for(const s of types){
  const empty=newBody(-20,300),loaded={...empty,payload:300};
  assert(draft(s)>0 && draft(s,300)>draft(s));
  assert(Math.abs(displacement(s,300)-displacement(s)-300/1025)<1e-10);
  for(const b of [empty,loaded])stepBoat(b,s,controls,1/30,statics,true);
  assert(empty.vx>loaded.vx && loaded.vx>0);
  console.log(s.id,draft(s).toFixed(3),draft(s,300).toFixed(3));
}
for(const m of map.marinas){
  const pose=(d:number)=>{
    const p=at(m,LANE,d);
    return newBody(p.x,p.y,Math.atan2(m.ny,m.nx));
  };
  w.gameMinutes=360;
  const b=pose(11.25);
  assert(afloat(b,spec,statics));
  b.payload=390;
  assert(!afloat(b,spec,statics),m.name);
  assert.match(soundings(map,b,spec),/Grounded/);
  const old={...b};
  for(let i=0;i<30;i++)tick(b);
  assert.deepEqual(b,old);
  b.payload=0;tick(b);assert(Math.hypot(b.vx,b.vy)>0);
  w.gameMinutes=0;
  const run=pose(11);
  run.payload=180;
  controls.throttle=-1;
  for(let i=0;i<120;i++)tick(run);
  const gap=clearance(map,run,spec);
  assert(gap>=0 && gap<.002 && Math.hypot(run.vx,run.vy)===0,String(gap));
  assert.match(soundings(map,run,spec),/Back off/);
  const fixed={...run},z=seaHeight(w.city)+hullOffset(map,run,spec);
  controls.throttle=1;
  for(const time of [180,360,540]){
    w.gameMinutes=time;
    assert(!afloat(run,spec,statics));
    assert(Math.abs(seaHeight(w.city)+hullOffset(map,run,spec)-z)<.002);
    for(const driven of [true,false])stepBoat(run,spec,controls,1/30,statics,driven);
    assert.deepEqual(run,fixed,'no teleport from exposed ramp');
  }
  w.gameMinutes=720;tick(run);
  assert(Math.hypot(run.vx,run.vy)>0 && afloat(run,spec,statics));
}
// An angled hull in the river can have ample water at its centre but foul a bank.
const r=map.river!;
let shallow=0;
w.gameMinutes=360;
for(let x=200;x<900 && !shallow;x+=20)for(let d=3;d<18;d+=.05){
  const b=newBody(x,r.y0+d,.72);
  if(afloat(b,spec,statics)&&!afloat({...b,payload:390},spec,statics)){
    assert(afloat(newBody(x,r.y0+d,0),spec,statics));
    shallow++;break;
  }
}
assert(shallow);
const root=new Group(),foam:number[][]=[];
const fx={foam:(...a:number[])=>foam.push(a)} as unknown as Effects;
floatBoat(root,fx,spec,0,1,0,0,0,12,0,false,-1);
const light=root.position.y;
floatBoat(root,fx,spec,0,1,0,0,0,12,0,false,-1,390,hullOffset(map,{x:-20,y:300,angle:0,payload:390},spec));
assert(root.position.y<light && foam.length===6 && foam[3][3]>foam[0][3]);
assert(foam[4][1]*foam[5][1]<0);
console.log(map.marinas.length,'ramps, channel, displacement, refloating and wakes passed');
