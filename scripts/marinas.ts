import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Room } from '../src/server/room';
import { World } from '../src/server/game/world';
import { at, END, HEAD, GRADE, HINGE, LANE, RUN, SLIPS, FREEBOARD, launchAt } from '../src/shared/world/marinas';
import { seaHeight } from '../src/shared/world/coastHeight';
import { depthAt } from '../src/shared/world/bathymetry';
import { MarinaView,mooringLines } from '../src/client/render/marinas';
import { placePins } from '../src/client/hud/placePins';
import { castPath, inventoryFor } from '../src/shared/fishing';
import { vehicleIndex,VEHICLES,itemIndex } from '../src/shared/packs';
import { newBody,stepVehicle,emptyControls } from '../src/shared/sim/physics';
import { afloat } from '../src/shared/sim/boat';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { BTN,Mode,VF } from '../src/shared/protocol';
import { spawnVehicle,removeVehicle } from '../src/server/game/factory';
import { newGear,carried,stowItem,everything } from '../src/server/game/items/gear';

let probes=0,slips=0,sites=0;
for(const seed of [1337,42,99]){
  const w=new World(seed),{map,statics}=w;
  assert(map.marinas.length>=4);
  const pins=placePins(w.city,[],[]).filter(p=>p.key==='marina');
  assert.equal(pins.length,map.marinas.length);
  for(const m of map.marinas){
    sites++;
    const view=new MarinaView(new THREE.Scene(),m),angle=Math.atan2(m.ny,m.nx);
    const pin=pins.find(p=>p.label.startsWith(m.name))!;
    assert.equal(launchAt(map,pin.x,pin.y),m);
    for(const time of [0,360]){
      w.gameMinutes=time;
      const z=seaHeight(w.city);
      view.update(z);view.root.updateMatrixWorld(true);
      for(const u of [0,LANE]){
        const start=at(m,u,-.5);
        assert(!statics.resolveCircle(start,.35),'clear quay access');
        for(let d=0;d<=(u?RUN:END);d+=.125){
          const {x,y}=at(m,u,d);
          const h=u?-GRADE*d:(z+FREEBOARD)*Math.min(1,d/HINGE);
          assert.equal(map.isWater(x,y),h<z,[seed,m.name,time,u,d,h,z].join(' '));
          assert.equal(statics.boatWater(x,y),h<z);
          assert(Math.abs(statics.groundAt(x,y)-Math.max(h,z))<1e-5);
          assert(Math.abs(depthAt(map,x,y)-Math.max(0,z-h))<1e-5);
          assert(!statics.resolveCircle({x,y},.35),'walkable center');
          if(!u){
            const vertex=new THREE.Vector3(0,0,d).applyMatrix4((d<=HINGE?view.gangway:view.floats).matrixWorld);
            assert(vertex.distanceTo(new THREE.Vector3(x,h,y))<.0001);
          }
          probes++;
        }
      }
      assert(statics.resolveCircle(at(m,1.15,3),.35),'gangway handrail');
      for(const u of SLIPS){
        const {x,y}=at(m,u,(HEAD+END)/2),b=newBody(x,y,angle);
        const spec=VEHICLES[vehicleIndex('skiff')];
        for(let i=0;i<75;i++){
          assert(afloat(b,spec,statics),m.name);
          assert.equal(stepVehicle(b,spec,{...emptyControls(),throttle:1},1/30,statics,true),0);
        }
        assert(Math.hypot(b.x-x,b.y-y)>9);
        slips++;
      }
      const tip=at(m,0,END-.45);
      assert(castPath(map,statics,tip.x,tip.y,angle,12));
    }
  }
}
console.log({sites,probes,slips});
for(const time of [0,360]){
  const room=new Room('MR'+time,1337),w=room.world;
  let casts=0,note='';
  const pl=room.join('Angler',{send(s){
    const msg=JSON.parse(s);
    if(msg.t==='line'&&msg.line?.phase==='waiting')casts++;
    if(msg.t==='fish')note=msg.view?.note;
  },close(){}});
  room.stop();
  if(typeof pl==='string')throw Error(pl);
  const p=w.peds.get(pl.pid)!,m=w.map.marinas.find(m=>m.name==='North Shore')!;
  w.gameMinutes=time;
  let seq=0;
  const action=()=>{pl.queue.push([++seq,0,0,0,0,0,BTN.enter,-1]);room.tick();};
  const ramp=at(m,LANE,2),target=at(m,LANE,RUN+2.7),angle=Math.atan2(m.ny,m.nx);
  Object.assign(p.body,newBody(ramp.x,ramp.y,angle));
  const block=spawnVehicle(w,vehicleIndex('skiff'),target.x,target.y,angle);
  action();assert(!p.vehicle,'occupied launch refused');
  removeVehicle(w,block);
  pl.gear=newGear();assert(stowItem(carried(pl.gear),itemIndex('crowbar'),1));
  action();assert(p.vehicle,'launch');
  const v=w.vehicles.get(p.vehicle)!;
  assert.equal(v.spec.id,'skiff');
  const launch=buildSnapshot(w,pl);assert(launch.t==='s');
  assert.equal(v.body.payload,85);assert.equal(launch.you.payload,v.body.payload);
  assert.equal(pl.sent.get(v.id)![14],v.body.payload);
  assert(afloat(v.body,v.spec,w.statics));
  const berth=at(m,SLIPS[1],13.5);
  Object.assign(v.body,newBody(berth.x,berth.y,angle),{vx:.15});
  pl.mode=Mode.Driver;action();
  assert(v.tie&&!p.vehicle&&w.map.onDock(p.body.x,p.body.y),'tie up');
  const tied=()=>{
    buildSnapshot(w,pl);
    return !!(pl.sent.get(v.id)![7]&VF.moored);
  };
  assert(tied(),'mooring shared in vehicle snapshot');
  assert.equal(v.body.payload,0);assert.equal(pl.sent.get(v.id)!.length,14);
  const root=new THREE.Group();
  root.position.set(v.body.x,seaHeight(w.city)-.2,v.body.y);
  root.rotation.y=-angle;
  mooringLines(root,w.map,true,v.spec);
  assert(root.children[0].visible&&root.children[0].children.length===2);
  for(const rope of root.children[0].children)assert(rope.scale.y>.1&&rope.scale.y<5);
  v.body.vx=.7;room.tick();assert.equal(v.body.vx,0);
  action();assert(p.vehicle===v.id&&!v.tie,'cast off');
  assert(!tied(),'lines released in snapshot');
  mooringLines(root,w.map,false,v.spec);
  assert(!root.children[0].visible);
  pl.mode=Mode.Driver;action();
  Object.assign(p.body,ramp);pl.mode=Mode.Foot;
  action();assert(!p.vehicle,'no duplicate launch');
  Object.assign(p.body,at(m,0,END-.4));
  const tackle={rod:0,reel:1,line:1,rig:0,bait:1,depth:3};
  const kit=inventoryFor(tackle);
  pl.gear=newGear();
  for(const it of kit)assert(stowItem(carried(pl.gear),itemIndex(it.id),1));
  const pole=[...everything(pl.gear)].find(o=>'i' in o.t&&o.t.i===itemIndex(kit[0].id))!;
  room.onMessage(pl,{t:'item',op:'equip',u:pole.t.u});
  room.onMessage(pl,{t:'fish',op:'saveRig',tackle});
  room.onMessage(pl,{t:'fish',op:'cast',aim:angle,power:.45});
  assert(casts,note);
  console.log(time,'ramp blocking, launch, tie-up, reboarding, duplicate rejection and live cast passed');
}
