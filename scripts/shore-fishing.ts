import { spawnVehicle,seatPed,unseatPed } from '../src/server/game/factory';
import { Mode } from '../src/shared/protocol';
import { LAND_SIGHT, OFFSHORE_LIMIT, seaCourse } from '../src/shared/sim/offshore';
import { PhoneFishingLog } from '../src/client/hud/phoneFishingLog';
import { fishBoard } from '../src/server/game/systems/fishBoard';
import type { FishBoard } from '../src/shared/fishingLog';
import assert from 'node:assert/strict';
import { buyItem } from '../src/server/game/items/shop';
import { cleanSettings } from '../src/shared/roomSettings';
import { REGIONS } from '../src/shared/regions';
import { riverShare, WATER, waterAt, type WaterKind } from '../src/shared/world/waterways';
import { community, inventoryFor, speciesHere, FISH, type LineState } from '../src/shared/fishing';
import { Room } from '../src/server/room';
import { buyerAt, castAt, fishMarkets, type FishCommand, type FishView } from '../src/shared/fishing';
import { carried, everything, isGun, newGear, newU, placeIn, weightOf } from '../src/server/game/items/gear';
import { itemIndex, vehicleIndex } from '../src/shared/packs';
import { newBody } from '../src/shared/sim/physics';
import { CityMap } from '../src/shared/world/city';

function open() {
  const room=new Room('FISH',1337), w=room.world;
  let board:FishBoard|undefined;
  let line:LineState|undefined;
  let view:FishView|null=null;
  const pl=room.join('Angler',{send(s){const m=JSON.parse(s); if(m.t==='fishBoard')board=m.board; if(m.t==='line')line=m.line; if(m.t==='fish'){line=undefined;view=m.view;}},close(){}});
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
  return {room,w,pl,move,send,wait,fill,board:()=>board,line:()=>line,last:()=>view!,market:fishMarkets(w.map)[0].buyers[0]};
}
const a=open(), {w,send,last,wait}=a;
const {climateOdds}=await import('../src/server/game/systems/weather');
// The replay spans several tides and closes the original room. Choose
// a spot with access at both extremes and aim in the live room each time.
function shore(water:string) {
  const saved=w.gameMinutes;
  function accessible(x:number,y:number){
    try{
      for(const time of [360,0,saved]){
        w.gameMinutes=time;
        if(castAt(w.map,w.statics,x,y)?.kind!==water)return false;
      }
      return true;
    }finally{w.gameMinutes=saved;}
  }
  const r=w.map.river!;
  for (const rect of [...w.map.decks,...(r?[{...r,y0:r.y0-3,y1:r.y0}]:[])]) {
    for(let x=rect.x0+.6;x<rect.x1;x++) for(let y=rect.y0+.6;y<rect.y1;y++) {
      if((water!=='river'||(x>w.map.shore.lo+160 && x<w.map.shore.hiX-160)) && accessible(x,y) && !buyerAt(w.map,x,y) && !w.statics.resolveCircle({x,y},.36,0,true)) return {x,y};
    }
  }
  throw Error('Missing shore '+water);
}
const salt=shore('ocean'), fresh=shore('river');
const isolated=new CityMap({...w.city,lots:w.city.lots.map(l=>({...l,premises:undefined}))});
assert.equal(fishMarkets(isolated).length,0);
assert(castAt(isolated,w.statics,salt.x,salt.y));
a.move(fresh);
send('open');
assert.equal(last(),null,'No contextual fishing screen on shore');
send('setup');
assert.equal(last().kind,'river');
assert.equal(last().region,'atlantic');
assert.equal(cleanSettings({}).region,'atlantic');
assert.equal(cleanSettings({region:'constructor'}).region,'atlantic');
a.room.onMessage(a.pl,{t:'settings',settings:{...w.settings,region:'gulf'}});
assert.equal(w.city.region,'gulf');
assert.equal(climateOdds(w).snow,0);
a.room.onMessage(a.pl,{t:'settings',settings:{...w.settings,region:'atlantic'}});
for(const key of Object.keys(REGIONS)) for(const water of Object.keys(WATER))
  assert(speciesHere(key as keyof typeof REGIONS,water as WaterKind).length,key+' '+water);
for(const edge of [w.map.shore.lo,w.map.shore.hiX]){
  const direction=edge===w.map.shore.lo?1:-1,mid=(w.map.river!.y0+w.map.river!.y1)/2;
  const profile=(d:number)=>riverShare(w.map,edge+d*direction,mid,d>=0?'river':'ocean');
  const shares=[-90,-45,0,45,115].map(profile);
  assert.equal(shares[0],0);assert.equal(shares[4],1);
  assert(shares.every((t,i)=>!i||t>shares[i-1]));
  assert(Math.abs(profile(-.01)-profile(.01))<.001);
  assert.equal(riverShare(w.map,edge,mid,'pond'),0);
  assert.equal(riverShare(w.map,edge-10*direction,mid+200,'ocean'),0);
  const fish=(region:keyof typeof REGIONS,d:number)=>community(region,'river',profile(d)).map(o=>o.f.id);
  assert(fish('atlantic',0).includes('striper'));
  assert(fish('gulf',0).includes('red_drum'));
  assert(!fish('gulf',115).includes('red_drum'));
  assert(!fish('greatLakes',0).includes('red_drum'));
  assert(fish('pacific',0).includes('starry'));
  assert(!fish('atlantic',0).includes('brook'));
}
assert(!speciesHere('gulf','ocean').some(f=>f.id==='lingcod'));
assert.equal(w.city.inland?.length,3);
for(const r of w.city.inland!)assert.equal(waterAt(w.map,(r.x0+r.x1)/2,(r.y0+r.y1)/2),r.kind);
const tackle={rod:0,line:1,bait:1,reel:1,rig:0,depth:3};
const aimAt=(site:typeof salt,world=w)=>{
  const target=castAt(world.map,world.statics,site.x,site.y);
  assert(target,'clear water for cast');
  return target.angle;
};
const cast=()=>send('cast',{power:.35,aim:aimAt(salt)});
function setup(player:ReturnType<typeof open>,t:typeof tackle){
  const item=[...everything(player.pl.gear)].find(({t:item})=>!isGun(item)&&item.i===itemIndex(inventoryFor(t)[0].id))!.t;
  player.room.onMessage(player.pl,{t:'item',op:'equip',u:item.u});
  assert.equal(player.pl.gear.slots.hand?.u,item.u);
  player.send('saveRig',{tackle:t});
  assert.equal(player.last().note,'Setup saved.');
  assert.deepEqual(player.last().tackle,t);
}
cast();assert.match(last().note,/tackle/);
const prop=w.city.properties.find(p=>p.name.includes('Bait'))!;
a.pl.cash=900;
w.gameMinutes=720;
a.move(prop.counter??prop);
for(const it of [...inventoryFor(tackle),...Array(6).fill(inventoryFor(tackle)[4])])
  assert.equal(buyItem(w,a.pl,it.id,true,prop.id),null,it.id);
send('setup');
assert.equal(last().hand,-1);
send('saveRig',{tackle});
assert.equal(last().note,'Check the rod and rig.');
setup(a,tackle);
a.move(salt);
send('cast',{tackle:{...tackle,line:-1},power:1,aim:0});
assert(!a.line());
const play=(player:ReturnType<typeof open>,miss=false)=>{
  for(let i=0;i<350&&player.line()?.phase==='waiting';i++)player.wait(.1);
  assert.equal(player.line()?.phase,'bite',player.last().note);
  if(miss){player.wait(4);assert(!player.line());return;}
  for(let i=0;i<990 && player.line() && player.line()?.phase!=='landed';i++){
    player.send('control',{wind:true,lift:i===0||player.line()!.energy<.31,drag:player.line()!.energy<.31?.22:.56});
    player.wait(.1);
  }
  assert.equal(player.line()?.phase,'landed',player.last().note);
};
cast();play(a,true);
cast();a.move(fresh);wait(1);assert(!a.line());
a.move(salt);
const poses:number[]=[];
const bystander=a.room.join('Onlooker',{send(raw){const m=JSON.parse(raw);if(m.t==='angler')poses.push(m.pose.pid);},close(){}});
a.room.stop();
if(typeof bystander==='string')throw Error(bystander);
Object.assign(w.peds.get(bystander.pid)!.body,newBody(salt.x+1,salt.y));
const gearBefore=a.pl.gear;
cast();a.fill();wait(1);assert.match(last().note,/removed/);
assert(poses.includes(a.pl.pid));
await a.room.leave(bystander);
a.pl.gear=gearBefore;
cast();play(a);
send('keep');send('keep');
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
assert.equal(b.last().hand,0,'Rod stays in the main hand after rejoining');
assert.deepEqual(b.pl.fishing?.setups?.[0],tackle);
b.send('sell',{id});assert.equal(b.pl.cash,cash);
b.w.gameMinutes=240;
b.send('sell',{id:'bogus'});assert.equal(b.pl.cash,cash);
// A handoff preserves the tag, but the second player has no matching log.
const peer=b.room.join('Neighbor',{send(){},close(){}});
b.room.stop();
if(typeof peer==='string') throw Error(peer);
Object.assign(b.w.peds.get(peer.pid)!.body,newBody(b.market.x,b.market.y));
const tag=(pl:typeof b.pl)=>[...everything(pl.gear)].find(({t})=>!isGun(t)&&t.catchId===id)!.t.u;
// A buyer must see the original-angler restriction before paying.
b.room.onMessage(b.pl,{t:'item',op:'offer',price:5,u:tag(b.pl),n:1,to:peer.id});
const offer=b.room.items.trades.offerTo(peer);
assert(offer?.item.taggedFish);
b.room.onMessage(peer,{t:'item',op:'decline',offerId:offer.id});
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

for(const site of [salt,fresh]) {
  c.move(site);
  for(const rod of [0,1]) for(const line of [0,1]) for(const bait of [0,1,2]){
    c.pl.gear=newGear();
    const rig={...tackle,rod,line,bait};
    for(const it of inventoryFor(rig))assert(placeIn(carried(c.pl.gear),{u:newU(),i:itemIndex(it.id),n:1}));
    setup(c,rig);
    c.send('cast',{power:.4,aim:aimAt(site,c.w)});
    play(c);
    c.send('keep');
    const caught=c.last().entries[0];
    const expected=Math.round((8+FISH[caught.species].rate*caught.pounds)*(caught.rare?2:1)*(caught.record?1.5:1));
    assert.equal(caught.price,expected);
    assert.equal(caught.kind,site===salt?'ocean':'river');
    assert(speciesHere('atlantic',site===salt?'ocean':'river').includes(FISH[caught.species]));
    assert(c.last().best.some(f=>f.species===caught.species && f.pounds>=caught.pounds));
  }
}
assert.equal(c.last().total,25);
c.send('log',{page:4});assert.equal(c.last().entries[0].id,id);
assert.equal(c.last().entries.length,1);
console.log('All 24 water and tackle combinations, personal records and paginated history passed.');

// A snapped light line, loose hook, and lure retrieval all use elapsed time.
c.move(salt);
const startLine=(rod:number,line:number,bait:number,rig:number)=>{
  c.pl.gear=newGear();
  const t={rod,line,bait,rig,reel:0,depth:3};
  for(const it of inventoryFor(t))assert(placeIn(carried(c.pl.gear),{u:newU(),i:itemIndex(it.id),n:1}));
  setup(c,t);
  c.send('cast',{aim:aimAt(salt,c.w),power:.85});
  assert.equal(c.line()?.phase,'waiting');
};
startLine(1,2,1,0);
for(let i=0;i<350&&c.line()?.phase==='waiting';i++)c.wait(.1);
assert.equal(c.line()?.phase,'bite');
for(let i=0;i<15&&c.line();i++){
  c.send('control',{wind:true,lift:true,drag:1});
  c.wait(.1);
}
assert.match(c.last().note,/broke/);
startLine(1,1,4,2);
const splashDepth=c.line()!.hookFeet!;
for(let i=0;i<340;i++)c.wait(.1);
assert.ok(c.line()!.hookFeet!>splashDepth && c.line()!.hookFeet!<=c.line()!.feet);
assert.equal(c.line()?.phase,'waiting');
for(let i=0;i<15&&c.line()?.phase==='waiting';i++){
  c.send('control',{wind:true,lift:false,drag:.2});c.wait(.1);
}
assert.equal(c.line()?.phase,'bite');
c.send('control',{wind:false,lift:true,drag:.08});c.wait(.1);
for(let i=0;i<45&&c.line();i++){
  c.send('control',{wind:false,lift:false,drag:.08});c.wait(.1);
}
assert.match(c.last().note,/slipped/);
assert.equal(c.last().stock.bait_spoon,1);
assert.equal(c.last().total,25);
console.log('Light line breaks, lure movement, slack, reusable spoons and nearby angler replication passed.');

// Released catches count once but are never tagged, marketed or paid.
startLine(0,1,1,0);
play(c);
c.send('release');c.send('release');c.send('keep');
c.send('setup');
const released=c.last().entries[0];
assert(released.released && released.setup && released.feet && released.weather && released.temp);
assert.ok(released.cover && released.hookFeet && released.flow!==undefined);
assert.equal(c.last().total,26);
const summary=Object.values(c.last().stats!);
assert.equal(summary.reduce((n,s)=>n+s.earned,0),fish.price);
assert.equal(summary.reduce((n,s)=>n+s.released,0),1);
assert.equal(summary.reduce((n,s)=>n+s.count,0),26);
c.move(c.market);
const balance=c.pl.cash;
c.send('sell',{id:released.id});
assert.equal(c.pl.cash,balance);
c.send('board',{metric:'count'});
assert.equal(c.board()!.rows[0].score,26);
assert(c.board()!.rows[0].me);
c.send('board',{metric:'biggest',species:fish.species});
assert.equal(c.board()!.rows[0].species,fish.species);
assert(!JSON.stringify(c.board()).includes('ownerKey'));
await c.room.leave(c.pl);await c.room.persist();
const d=open();
d.send('setup');
assert(d.last().entries[0].released);
assert.equal(d.last().entries[0].cover,released.cover);
assert.equal(d.last().entries[0].hookFeet,released.hookFeet);
assert.equal(d.last().total,26);
await d.room.leave(d.pl);
let offline:FishBoard|undefined;
const rival=d.room.join('Rival',{send(raw){const m=JSON.parse(raw);if(m.t==='fishBoard')offline=m.board;},close(){}});
d.room.stop();
if(typeof rival==='string')throw Error(rival);
d.room.onMessage(rival,{t:'fish',op:'board',metric:'count'});
assert.equal(offline!.rows[0].name,'Angler');
assert.equal(offline!.rows[0].score,26);
assert.equal(offline!.rows[0].me,false);
const players=Array.from({length:14},(_,i)=>({ownerKey:'key'+i,name:'Angler '+i,
  fishing:{tackle,entries:[{...fish,pounds:i<2?14:14-i,rare:i===0}]}}));
const profiles={key0:{name:'Old name',fishing:players[0].fishing}};
const top=fishBoard(profiles,players,'key13','weight');
assert.equal(top.entrants,14);
assert.equal(top.rows.length,11);
assert.deepEqual(top.rows.slice(0,3).map(r=>r.rank),[1,1,3]);
assert.equal(top.rows[10].rank,14);
assert(top.rows[10].me);
assert.equal(fishBoard(profiles,players,'key13','rare').entrants,1);
assert.equal(fishBoard(profiles,players,'key13','species').rows[0].score,1);
assert.equal(fishBoard(profiles,players,'key13','longest').rows[0].score,fish.inches);
console.log('Release accounting, saved log, offline standings, ties and personal rank passed.');

const commands:FishCommand[]=[];
const log=new PhoneFishingLog(msg=>commands.push(msg));
const view=d.last();
const select=(title:string)=>log.rows(view).find(row=>row.title.startsWith(title))!.run!();
select('Species checklist');
assert.equal(log.rows(view).length,FISH.length+1);
select('Show');
assert.equal(log.rows(view).length,view.best.length+1);
select('Show');
assert.equal(log.rows(view).length,FISH.length-view.best.length+1);
assert(log.back());
select('Server leaderboard');
select('Most catches');
assert.equal(commands.at(-1)?.metric,'count');
assert(log.receiveBoard(offline!));
assert(log.rows(view).some(r=>r.title.includes('Angler') && r.detail==='26'));
assert(log.back() && log.back());
select('Catch log');
select(FISH[released.species].name);
assert(log.rows(view).some(row=>row.detail.includes('Released')));
assert(log.rows(view).some(row=>row.detail.includes('ft of water')));
console.log('Phone checklist filters, leaderboard navigation and catch detail passed.');
assert(log.rows(view).some(row=>row.detail.includes('current · Hook')));
log.reset();
select('Server leaderboard');
select('Regional records');
assert.equal(commands.at(-1)?.regional,true);
assert.equal(log.receiveBoard(offline!),false);
d.room.onMessage(rival,commands.at(-1)!);
assert.equal(offline!.region,view.region);
assert(log.receiveBoard(offline!));
assert.equal(offline!.rows[0].name,'Angler');
console.log('Regional record request and saved hook conditions passed.');

for(const region of Object.keys(REGIONS) as (keyof typeof REGIONS)[]){
  const deep=community(region,'ocean',0,true);
  assert.equal(deep.length>0,!['greatLakes','mountains','southwest','plains'].includes(region));
  assert(deep.every(({f})=>f.pelagic && f.regions.includes(region)));
  assert(community(region,'ocean').every(({f})=>!f.pelagic));
}
await d.room.leave(rival);
const e=open(),ped=e.w.peds.get(e.pl.pid)!;
const boat=spawnVehicle(e.w,vehicleIndex('skiff'),350,-OFFSHORE_LIMIT,0);
const heavy={...tackle,rod:1,line:3,bait:2,depth:12};
e.pl.gear=newGear();
for(const it of inventoryFor(heavy))assert(placeIn(carried(e.pl.gear),{u:newU(),i:itemIndex(it.id),n:1}));
assert(placeIn(carried(e.pl.gear),{u:newU(),i:itemIndex('line_braid'),n:1}));
setup(e,{...heavy,line:1});
seatPed(e.w,ped,boat,0);e.pl.mode=Mode.Driver;
const offshoreCast=()=>e.send('cast',{aim:-Math.PI/2,power:.65});
assert.match(seaCourse(350,-LAND_SIGHT),/Mainland S/);
offshoreCast();
assert.match(e.last().note!,/50 lb/);
e.send('saveRig',{tackle:heavy});
assert.equal(e.last().reading?.deep,true);
boat.body.vx=3;
offshoreCast();assert(!e.line());
boat.body.vx=0;
// Force the rarest and largest Atlantic catch through the normal fight.
const next=e.w.rng.next;
try{e.w.rng.next=()=>.99999;offshoreCast();}finally{e.w.rng.next=next;}
assert.equal(e.line()?.phase,'waiting',e.last().note);
e.send('holder',{slot:0});
assert(e.pl.gear.slots.rod1);
e.wait(2);
e.send('holder',{slot:0});
assert(e.pl.gear.slots.hand);
play(e);
e.send('keep');
assert.equal(e.last().total,27,e.last().note);
const trophy=e.last().entries[0];
assert.equal(FISH[trophy.species].id,'bluefin');
assert(trophy.pounds>150 && trophy.rare && !trophy.released);
unseatPed(e.w,ped,false);e.pl.mode=Mode.Foot;
e.move(e.market);
await e.room.leave(e.pl);await e.room.persist();
const home=open();
const tagged=[...everything(home.pl.gear)].find(({t})=>!isGun(t)&&t.catchId===trophy.id);
assert(tagged && !isGun(tagged.t) && tagged.t.catchLb===trophy.pounds);
home.move(home.market);home.w.gameMinutes=300;
const money=home.pl.cash;
home.send('sell',{id:trophy.id});home.send('sell',{id:trophy.id});
assert.equal(home.pl.cash,money+trophy.price);
console.log('Offshore gear, regional pools, trophy fight, reload and single payout passed',trophy.pounds,trophy.price);
