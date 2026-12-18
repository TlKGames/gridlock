import assert from 'node:assert/strict';
import {Room} from '../src/server/room';
import {localEnv} from '../src/server/db/roomStorage';
import {generationFor} from '../src/shared/landscape';
import {bearing} from '../src/shared/world/frontier';
import {waterAt} from '../src/shared/world/waterways';
import {seatPed,spawnVehicle} from '../src/server/game/factory';
import {Mode,type S2C} from '../src/shared/protocol';
import {inventoryFor,type FishView} from '../src/shared/fishing';
import {itemIndex,vehicleIndex} from '../src/shared/packs';
import {carried,newGear,everything,stowItem} from '../src/server/game/items/gear';
import {offshore,openOcean} from '../src/shared/sim/offshore';
import {afloat} from '../src/shared/sim/boat';
import {stepVehicle,DT,emptyControls} from '../src/shared/sim/physics';

const seed=638334;
const current=generationFor(seed,{},'mountains')!;
for(const version of [7,current.version] as const){
  const code=version===7?'FRVA':'FRVB';
  const landscape={elevation:100,coast:100,river:100,generation:{...current,version}};
  const room=new Room(code,seed,undefined,undefined,undefined,false,{...localEnv(code),landscape});
  const w=room.world;
  let view:FishView|null=null,phase='';
  const pl=room.join('Visitor',{send(raw){
    const m=JSON.parse(raw) as S2C;
    if(m.t==='fish')view=m.view;
    if(m.t==='line')phase=m.line.phase;
  },close(){}});
  room.stop();
  assert(typeof pl!=='string');
  const guide=():FishView=>{assert(view);return view;};
  const p=w.peds.get(pl.pid)!;
  const valley=w.city.geography!.valley!, first=valley.channel[0],e=w.city.exits![valley.from];
  const angle=bearing(e.side),boot=spawnVehicle(w,vehicleIndex('skiff'),first.x,first.y,angle);
  seatPed(w,p,boot,0);pl.mode=Mode.Driver;
  const t={rod:0,line:1,reel:1,rig:0,bait:1,depth:3};
  pl.gear=newGear();
  const kit=inventoryFor(t);
  for(const [i,it] of kit.entries())stowItem(carried(pl.gear),itemIndex(it.id),i===4?15:1);
  const rod=[...everything(pl.gear)].find(({at,t})=>!('slot' in at)&&'i' in t&&t.i===itemIndex(kit[0].id))!;
  room.onMessage(pl,{t:'item',op:'equip',u:rod.t.u});
  room.onMessage(pl,{t:'fish',op:'saveRig',tackle:t});

  const b=boot.body;
  for(const d of [160,205]){
    let i=0;
    while(offshore(b.x,b.y)<d&&i++<1200)stepVehicle(b,boot.spec,{...emptyControls(),throttle:1},DT,w.statics,true);
    for(let j=0;j<200&&Math.hypot(b.vx,b.vy)>.3;j++)stepVehicle(b,boot.spec,{...emptyControls(),throttle:-1},DT,w.statics,true);
    phase='';
    p.body.x=b.x;p.body.y=b.y;
    room.onMessage(pl,{t:'fish',op:'setup'});
    assert.equal(afloat(b,boot.spec,w.statics),true);
    assert.equal(waterAt(w.map,b.x,b.y),'river');
    assert.equal(offshore(b.x,b.y)>=200,d>=200);
    assert.equal(openOcean('river',b.x,b.y),false);
    assert.equal(guide().kind,'river');
    assert.equal(guide().reading?.river,1);
    assert(!guide().reading?.deep);
    room.onMessage(pl,{t:'fish',op:'cast',aim:angle,power:.6});
    assert.equal(phase,'waiting',guide().note);
    console.log(seed,version,b.x,b.y,phase);
    room.onMessage(pl,{t:'fish',op:'close'});
  }
  await room.leave(pl);
}
