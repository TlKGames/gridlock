import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { buyerAt, castAt, fishMarkets, type FishCommand, type FishView } from '../src/shared/fishing';
import { carried, everything, isGun, newGear, newU, placeIn, weightOf } from '../src/server/game/items/gear';
import { itemIndex } from '../src/shared/packs';
import { newBody } from '../src/shared/sim/physics';
import { CityMap } from '../src/shared/world/city';

function open() {
  const room=new Room('FISH',1337), w=room.world;
  let view:FishView|null=null;
  const pl=room.join('Angler',{send(s){const m=JSON.parse(s); if (m.t==='fish') view=m.view;},close(){}});
  room.stop();
  if (typeof pl==='string') throw Error(pl);
  const body=w.peds.get(pl.pid)!.body;
  const move=({x,y}:{x:number;y:number})=>Object.assign(body,newBody(x,y));
  const send=(op:FishCommand['op'],data:Partial<FishCommand>={})=>room.onMessage(pl,{t:'fish',op,...data});
  const wait=(s:number)=>{w.time+=s;room.fishing.update();};
  const fill=()=>{
    pl.gear=newGear();
    for (const grid of carried(pl.gear)) while(placeIn([grid],{i:itemIndex('candy'),n:1,u:newU()})) {}
  };
  return {room,w,pl,move,send,wait,fill,last:()=>view!,market:fishMarkets(w.map)[0].buyers[0]};
}
const a=open(), {w,send,last,wait}=a;
function shore(water:string) {
  const r=w.map.river!;
  for (const rect of [...w.map.decks,...(r?[{...r,y0:r.y0-3,y1:r.y0}]:[])]) {
    for(let x=rect.x0+.6;x<rect.x1;x++) for(let y=rect.y0+.6;y<rect.y1;y++) {
      if(castAt(w.map,w.statics,x,y)?.water===water && !buyerAt(w.map,x,y) && !w.statics.resolveCircle({x,y},.36,0,true)) return {x,y};
    }
  }
  throw Error('Missing shore '+water);
}
const salt=shore('salt'), fresh=shore('fresh');
const isolated=new CityMap({...w.city,lots:w.city.lots.map(l=>({...l,premises:undefined}))});
assert.equal(fishMarkets(isolated).length,0);
assert(castAt(isolated,w.statics,salt.x,salt.y));
a.move(fresh);
send('open');
assert.equal(last().water,'fresh');
const tackle={rod:1,line:1,bait:2};
const cast=()=>send('cast',{tackle});
send('cast',{tackle:{...tackle,line:-1}});
assert.equal(last().phase,'ready');
cast();send('strike');assert.equal(last().phase,'waiting');
wait(9);assert.equal(last().phase,'bite');
wait(7);assert.equal(last().phase,'ready');
cast();a.move(salt);wait(1);assert.equal(last().phase,'ready');
cast();wait(9);send('strike');
for(let i=0;i<4;i++) send('reel');
assert.match(last().note,/snapped/);
const original=a.pl.gear;
a.fill();cast();assert.match(last().note,/full/);
a.pl.gear=original;
cast();wait(9);send('strike');
for(let i=0;i<10 && last().phase==='fight';i++) send(last().pulling?'ease':'reel');
assert.equal(last().phase,'net');
a.fill();send('net');assert.match(last().note,/full/);assert.equal(last().total,0);
a.pl.gear=original;
send('net');send('net');
assert.equal(last().total,1);
const fish=last().entries[0], id=fish.id;
assert(fish.species>=2 && fish.inches>0 && fish.pounds>0 && fish.price>0);
assert.deepEqual(last().best,[fish]);
const cash=a.pl.cash;
w.gameMinutes=300;send('sell',{id});assert.equal(a.pl.cash,cash);
await a.room.leave(a.pl);await a.room.persist();
const b=open();
assert(buyerAt(b.w.map,b.market.x,b.market.y));
b.move(b.market);
b.w.gameMinutes=480;
b.send('open');
assert.equal(b.last().market,false);
assert.deepEqual(b.last().carried,[fish]);
assert.deepEqual(b.last().tackle,tackle);
b.send('sell',{id});assert.equal(b.pl.cash,cash);
b.w.gameMinutes=240;
b.send('sell',{id:'bogus'});assert.equal(b.pl.cash,cash);
// A handoff preserves the tag, but the second player has no matching log.
const peer=b.room.join('Neighbor',{send(){},close(){}});
b.room.stop();
if(typeof peer==='string') throw Error(peer);
Object.assign(b.w.peds.get(peer.pid)!.body,newBody(b.market.x,b.market.y));
const tag=(pl:typeof b.pl)=>[...everything(pl.gear)].find(({t})=>!isGun(t)&&t.catchId===id)!.t.u;
b.room.onMessage(b.pl,{t:'item',op:'give',u:tag(b.pl),n:1,to:peer.id});
const otherCash=peer.cash;
b.room.onMessage(peer,{t:'fish',op:'sell',id});
assert.equal(peer.cash,otherCash);
b.send('sell',{id});assert.equal(b.pl.cash,cash);
b.room.onMessage(peer,{t:'item',op:'give',u:tag(peer),n:1,to:b.pl.id});
assert(tag(b.pl));
const landed=[...everything(b.pl.gear)].find(({t})=>t.u===tag(b.pl))!.t;
assert.equal(weightOf([landed]),fish.pounds*0.45359237);
await b.room.leave(peer);
const gear=b.pl.gear;
b.pl.gear=newGear();b.send('sell',{id});assert.equal(b.pl.cash,cash);
b.pl.gear=gear;
b.send('sell',{id});b.send('sell',{id});
assert.equal(b.pl.cash,cash+fish.price);
assert(![...everything(b.pl.gear)].some(({t})=>!isGun(t)&&t.catchId===id));
await b.room.leave(b.pl);await b.room.persist();
const c=open();
c.move(c.market);c.w.gameMinutes=300;c.send('sell',{id});
assert.equal(c.pl.cash,cash+fish.price);
assert.equal(c.last().best[0].sold,true);
assert.equal(c.last().carried.length,0);
console.log('Shore fishing passed',salt,fresh,fish.species,fish.price);

// Every combination must be landable by following the line prompts.
// Empty pockets between casts to keep these checks independent of bag size.
for(const site of [salt,fresh]) {
  c.move(site);
  for(const rod of [0,1]) for(const line of [0,1]) for(const bait of [0,1,2]) {
    c.pl.gear=newGear();
    c.send('cast',{tackle:{rod,line,bait}});
    c.wait(9);c.send('strike');
    for(let i=0;i<10 && c.last().phase==='fight';i++) c.send(c.last().pulling?'ease':'reel');
    assert.equal(c.last().phase,'net');
    c.send('net');
    const caught=c.last().entries[0];
    assert.equal(caught.species>=2,site===salt);
    assert(c.last().best.some(f=>f.species===caught.species && f.pounds>=caught.pounds));
  }
}
assert.equal(c.last().total,25);
c.send('log',{page:4});assert.equal(c.last().entries[0].id,id);
assert.equal(c.last().entries.length,1);
console.log('All 24 water and tackle combinations, personal records and paginated history passed.');
