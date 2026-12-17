import assert from 'node:assert/strict';
import {installUniverse,ITEMS,WEAPONS,itemIndex} from '../src/shared/packs';
import {loadAllUniverses,DEFAULT_UNIVERSE} from '../src/universes';
import {PK} from '../src/shared/protocol';
import {itemCells,gunCells,clear,turned} from '../src/shared/gearGrid';
import {footprint} from '../src/shared/modelFootprint';
import {loadGear,saveGear,viewGrid} from '../src/server/game/items/gearSave';
import {rectsOf} from '../src/server/game/items/gear';
import {rectsIn} from '../src/client/hud/inventory/view';
import {moveThing} from '../src/server/game/items/gearMove';
for(const [id,u] of await loadAllUniverses()){
  installUniverse(u);
  for(const [type,specs] of [[PK.item,ITEMS],[PK.weapon,WEAPONS]] as const){
    for(const [i,t] of specs.entries()){
      if(type===PK.weapon&&(WEAPONS[i].vehicleOnly||t.id==='fists'))continue;
      assert(t.model?.length,id+' needs a model for '+t.id);
      for(const p of t.model)for(const [lo,hi] of [p.x,p.y,p.z])assert(Number.isFinite(hi-lo)&&hi>lo,t.id);
      const cells=type===PK.item?itemCells(i):gunCells(i);
      assert(cells.every(n=>Number.isInteger(n)&&n>0),t.id);
      assert.deepEqual(turned(turned(cells,true),true),cells);
    }
  }
  console.log(id,ITEMS.length,'inventory models and all portable weapons checked');
}
installUniverse(DEFAULT_UNIVERSE);
const future={id:'sample',model:[{shape:'box',mat:'steel',x:[0,.45],y:[0,.13],z:[0,.1],tilt:Math.PI/2}]} as const;
assert.deepEqual(footprint(JSON.parse(JSON.stringify(future))),[1,3]);
const packed=Array.from({length:20},(_,i)=>[i%5,Math.floor(i/5),0,i?{i:'candy'}:{i:'catch_pike',catchId:'c'.repeat(36)}]);
let gear=loadGear({pockets:[packed]});
for(let step=0;step<3;step++){
  const g=gear.pockets[0];
  assert.equal(g.at.length,20);
  const received=rectsIn(viewGrid(g,()=>undefined));
  for(const [i,r] of rectsOf(g).entries()){
    assert(clear(g.w,g.h,rectsOf(g,g.at[i].t),r.x,r.y,r.w,r.h));
    assert.equal(r.w,received[i].w);assert.equal(r.h,received[i].h);
  }
  gear=loadGear(saveGear(gear));
}
assert(itemCells(itemIndex('catch_pike'))[0]>1);
const g=gear.pockets[0],uid=g.at[0].t.u;
moveThing(gear,null,uid,{box:'pockets',g:0,x:0,y:0,r:0});assert(g.at[0].legacy);
g.at.splice(1);
assert.equal(moveThing(gear,null,uid,{box:'pockets',g:0,x:0,y:0,r:0}),null);
assert(!g.at[0].legacy);
console.log('Model sizing, rotation and full legacy grid migration passed.');

import {ReelDeal} from '../src/client/hud/phoneReel';
import {localFish} from '../src/client/hud/phoneFishingLog';
import {FISHING_STOCK} from '../src/shared/fishSpecies';
import type {FishCommand,FishView} from '../src/shared/fishing';
const messages:FishCommand[]=[];
const app=new ReelDeal(m=>messages.push(m));
const stock=Object.fromEntries(FISHING_STOCK.map(it=>[it.id,1]));
const view:FishView={setup:true,hand:0,stock,configured:true,available:{...stock,reel_5000:0},
  rods:[{uid:97,model:2}],tackle:{rod:0,rig:0,bait:0,reel:0,line:0,depth:3},
  region:'atlantic',temp:65,bearing:0,kind:'river',total:0,best:[],entries:[],carried:[],note:'',page:0};
app.receive(view);
const pick=(id:string)=>{
  const row=app.rows().find(r=>r.item===id);
  assert(row?.run,id);row.run();
};
app.log.go('setup');
assert.equal(app.rows().filter(r=>r.state==='Equipped').length,5);
pick('reel_2500');
assert(!app.rows().find(r=>r.item==='reel_5000')?.run);
app.log.back();
pick('bait_worm');pick('bait_spoon');
assert.equal(app.rows().find(r=>r.item==='rig_snap')?.state,'Selected');
app.rows().find(r=>r.title==='Save setup')!.run!();
assert.equal(messages.at(-1)?.tackle?.bait,4);
assert.equal(messages.at(-1)?.tackle?.rig,2);
assert.equal(view.tackle.bait,0);
app.log.reset();app.log.go('local');
assert.equal(app.rows().length,localFish(view).length);
assert(!app.rows().some(row=>row.title==='Redtail surfperch'));
for(const row of app.rows()){
  assert(row.fish!==undefined);
  row.run!();
  assert(app.rows().some(r=>r.title==='How to fish'));
  app.log.back();
}
console.log('Tackle selection, reserved gear, spoon pairing and local fish guide passed.');
