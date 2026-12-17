import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { newGear, newU, carried, everything, placeIn, stowItem } from '../src/server/game/items/gear';
import { saveGear,loadGear } from '../src/server/game/items/gearSave';
import { spawnVehicle,seatPed,unseatPed } from '../src/server/game/factory';
import { itemIndex,vehicleIndex } from '../src/shared/packs';
import { ROD_SLOTS } from '../src/shared/gearGrid';
import { Mode } from '../src/shared/protocol';
import { castAt,inventoryFor,type LineState,type FishCommand,type HolderPose } from '../src/shared/fishing';
import { newBody } from '../src/shared/sim/physics';

const room=new Room('RODS',1337),w=room.world;
const stands=new Map<number,HolderPose>(),seen=new Set<number>();
let line:LineState|undefined,note='';
const pl=room.join('Fisher',{send(raw){
  const m=JSON.parse(raw);
  if(m.t==='holder')m.pose?stands.set(m.slot,m.pose):stands.delete(m.slot);
  if(m.t==='line')line=m.line;
  if(m.t==='fish')note=m.view?.note;
  if(m.t==='bag')line=undefined;
},close(){}});
const other=room.join('Neighbor',{send(raw){
  const m=JSON.parse(raw);
  if(m.t==='holder')m.pose?seen.add(m.slot):seen.delete(m.slot);
},close(){}});
room.stop();
if(typeof pl==='string'||typeof other==='string')throw Error('join');
const p=w.peds.get(pl.pid)!,q=w.peds.get(other.pid)!;
const send=(op:FishCommand['op'],extra:Partial<FishCommand>={})=>room.onMessage(pl,{t:'fish',op,...extra});
const toggle=(slot:number)=>send('holder',{slot});
const wait=(dt:number)=>{w.time+=dt;room.fishing.update();};
const t={rod:0,line:1,reel:1,rig:0,bait:1,depth:3};
const kit=inventoryFor(t);
const give=(count:number)=>{
  pl.gear=newGear();
  for(const [i,it] of kit.entries())assert.equal(stowItem(carried(pl.gear),itemIndex(it.id),i===4?15:count),i===4?15:count);
};
const pole=()=>{
  const rod=[...everything(pl.gear)].find(({at,t})=>!('slot' in at)&&'i' in t&&t.i===itemIndex(kit[0].id))!;
  room.onMessage(pl,{t:'item',op:'equip',u:rod.t.u});
  assert.equal(pl.gear.slots.hand?.u,rod.t.u);
  send('saveRig',{tackle:t});
  assert.equal(note,'Setup saved.');
  return rod.t.u;
}
const cast=(aim:number)=>{send('cast',{aim,power:.6});assert.equal(line?.phase,'waiting',note);};
const find=(dock:boolean)=>{
  const boxes=dock?[...w.map.decks,...w.map.docks]:[{x0:w.map.shore.lo+1,x1:w.map.shore.hiX,y0:w.map.shore.lo,y1:w.map.shore.lo+1}];
  for(const r of boxes)for(let x=r.x0+.6;x<r.x1;x+=1)for(let y=r.y0+.6;y<r.y1;y++){
    const target=castAt(w.map,w.statics,x,y);
    if(target?.kind==='ocean' && w.map.onDock(x,y)===dock && !w.statics.resolveCircle({x,y},.36,0,true))return {x,y,aim:target.angle};
  }
  throw Error('No cast position');
};
const pier=find(true),coast=find(false);
const move=(a:typeof coast)=>{Object.assign(p.body,newBody(a.x,a.y,a.aim));Object.assign(q.body,newBody(a.x+1,a.y,a.aim));};
move(coast);give(3);
const ids:number[]=[];
for(let slot=0;slot<3;slot++){
  ids.push(pole());cast(coast.aim);toggle(slot);
  assert.equal(pl.gear.slots[ROD_SLOTS[slot]]?.u,ids[slot]);
  assert(!pl.gear.slots.hand);
}
assert.equal(stands.size,3);assert.equal(seen.size,3);
assert.equal(new Set(ids).size,3);
assert.equal(new Set([...stands.values()].map(a=>a.x+','+a.y)).size,3);
room.onMessage(other,{t:'fish',op:'holder',slot:0});
assert(!other.gear.slots.hand);
toggle(-1);toggle(3);toggle(.5);assert.equal(stands.size,3);
const roundtrip=loadGear(saveGear(pl.gear));
assert(ROD_SLOTS.every(k=>roundtrip.slots[k]));
const bite=()=>[...stands.values()].find(s=>s.bite);
for(let i=0;i<330&&!bite();i++)wait(.1);
const picked=bite()!.slot;
toggle(picked);
assert.equal(line?.phase,'bite');assert(line?.resume);
assert.equal(pl.gear.slots.hand?.u,ids[picked]);
assert.equal(stands.size,2);
send('control',{lift:true});wait(.1);
assert.equal(line?.phase,'fight');
toggle((picked+1)%3);assert.equal(stands.size,2);
const current=()=>line as LineState|undefined;
for(let i=0;i<990 && current()?.phase==='fight';i++){
  const tired=current()!.energy<.31;
  send('control',{wind:true,lift:tired,drag:tired?.22:.56});
  wait(.1);
}
assert.equal(current()?.phase,'landed',note);
send('keep');send('keep');wait(44);
assert.equal(stands.size,0);assert.equal(seen.size,0);
assert.equal(pl.fishing?.entries.length,1);
console.log('Coast: three physical rods, separate bites, ownership, gear save, pickup and fight isolation passed.');

move(pier);give(2);
const first=pole();cast(pier.aim);toggle(0);
const second=pole();cast(pier.aim);toggle(0);
assert.equal(pl.gear.slots.hand?.u,first);
assert.equal(pl.gear.slots.rod1?.u,second);
assert.equal(line?.phase,'waiting');
send('close');wait(.4);assert.equal(stands.size,1);
p.body.x+=5;toggle(0);assert.equal(stands.size,1);
p.body.x+=25;wait(.4);assert.equal(stands.size,0);
move(pier);give(1);pole();cast(pier.aim);toggle(1);
assert(placeIn(carried(pl.gear),{u:newU(),i:itemIndex(kit[0].id),n:1}));
const spare=[...everything(pl.gear)].find(({t,at})=>!('slot' in at)&&'i' in t&&t.i===itemIndex(kit[0].id))!;
room.onMessage(pl,{t:'item',op:'equip',u:spare.t.u});
send('cast',{aim:pier.aim,power:.7});assert.match(note,/own rod/);
assert.equal(stands.size,1);
delete pl.gear.slots.rod2;wait(.6);assert.equal(stands.size,0);
console.log('Pier: live swaps, reach, tackle reservations, gear removal and walk-away cleanup passed.');

for(const seat of [0,1]){
  const boat=spawnVehicle(w,vehicleIndex(seat?'trawler':'skiff'),350,36,0);
  seatPed(w,p,boat,seat);pl.mode=seat?Mode.Passenger:Mode.Driver;
  give(2);pole();cast(-Math.PI/2);toggle(0);pole();cast(-Math.PI/2);toggle(2);
  assert.equal(stands.size,2);
  assert.equal(stands.get(2)?.boat,boat.id);
  assert.notEqual(stands.get(0)?.x,stands.get(2)?.x);
  boat.body.vx=3;wait(.1);assert.equal(stands.size,0);
  assert(pl.gear.slots.rod1 && pl.gear.slots.rod3);
  toggle(0);assert(!pl.gear.slots.hand);
  boat.body.vx=0;toggle(0);cast(-Math.PI/2);toggle(0);
  unseatPed(w,p,false);pl.mode=Mode.Foot;wait(.1);assert.equal(stands.size,0);
}
move(pier);give(1);pole();cast(pier.aim);toggle(1);assert.equal(seen.size,1);
await room.leave(pl);assert.equal(seen.size,0);
await room.leave(other);
console.log('Boat: driver and passenger rail placement, movement, disembark and disconnect cleanup passed.');
