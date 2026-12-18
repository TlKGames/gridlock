import { feeding, hookDepth, readWater, spoonDepth, type Reading } from '../../../shared/fishHabitat';
import { hullOffset } from '../../../shared/sim/hull';
import {waterLevel,tidal,tideLabel} from '../../../shared/world/coastHeight';
import { fishBoard, type AnglerProfile } from './fishBoard';
import { RANKINGS, totals } from '../../../shared/fishingLog';
import { railDistance, BAITS, buyerAt, castAt, castPath, FISH, fishMarkets, inventoryFor, LINES, LOG_PAGE,
  REELS, RODS, community, temperature, type Catch, type FishCommand, type FishView, type LineState, type Tackle } from '../../../shared/fishing';
import { LAND_SIGHT, offshore } from '../../../shared/sim/offshore';
import { LEVEL_BAND } from '../../../shared/world/levels';
import { depthAt } from '../../../shared/world/bathymetry';
import { dateOf } from '../../../shared/calendar';
import { itemCells,ROD_SLOTS, spotFor } from '../../../shared/gearGrid';
import { ITEMS, itemIndex } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { WEATHER_KINDS } from '../../../shared/world/weather';
import { waterAt, type WaterKind } from '../../../shared/world/waterways';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import { accessible, carried, detach, isGun, newU, placeIn, rectsOf, takeOff } from '../items/gear';
import type { World } from '../world';
import { inHours } from './fishMarket';

interface Cast extends LineState {
  reading:Reading; hookFeet:number; sampled:number; interest:number; delay:number; roll:number; sizeRoll:number;
  boat?:number; speed:number; uid:number; share:number; x:number; y:number; bank:number; start:number; heading:number; kind:WaterKind; flow:number;
  catch:Catch; rig:Tackle; last:number; until:number; next:number; input:number;
  check:number; wind:boolean; lift:boolean; slack:number; strain:number; hook:number; chase:number;
}
const hour=(h:number)=>(h%12||12)+(h<12?' AM':' PM');
const free=(p:Player)=>carried(p.gear).some(g=>spotFor(g.w,g.h,rectsOf(g),[1,1]));
const clamp=(v:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,v));
function stock(pl:Player) {
  const result:Record<string,number>={};
  for(const {t} of accessible(pl.gear)) if(!isGun(t)) {
    const id=ITEMS[t.i].id;
    result[id]=(result[id]??0)+t.n;
  }
  return result;
}

export class ShoreFishing {
  private active=new Map<Player,Cast>();
  private nextIdle=0;
  constructor(private w:World,private checkpoint:()=>void,private profiles:()=>Record<string,AnglerProfile>=()=>({})) {}
  private racks=new Map<Player,Map<number,Cast>>();
  private boat(pl:Player){
    const p=this.w.peds.get(pl.pid);
    if(!p?.vehicle || (pl.mode!==Mode.Driver && pl.mode!==Mode.Passenger))return;
    const v=this.w.vehicles.get(p.vehicle);
    if(v?.spec.movement==='boat' && v.seats[p.seat]===p.id && v.hp>0 && !v.sinkT)return v;
  }
  // Every live line needs a separate set of non-consumable components.
  private available(pl:Player,except?:Cast){
    const owned=stock(pl);
    for(const a of this.racks.get(pl)?.values()??[]){
      if(a===except)continue;
      for(const item of inventoryFor(a.rig).slice(0,4))owned[item.id]=(owned[item.id]??0)-1;
    }
    return owned;
  }
  private broadcast(pl:Player,slot:number,a?:Cast){
    const v=a?.boat?this.w.vehicles.get(a.boat):undefined;
    let pose:import('../../../shared/fishing').HolderPose|undefined;
    if(a){
      // Spread three rod rests along the bank or gunwale, without moving
      // the actual float or re-rolling the fish when a rod is picked up.
      const direction=a.heading+(v?(slot-1)*.42:0);
      const side=v?0:(slot-1)*.65;
      const length=v?railDistance(v.spec,direction-v.body.angle):0;
      let x=(v?.body.x??a.x)+Math.cos(direction)*length-Math.sin(direction)*side;
      let y=(v?.body.y??a.y)+Math.sin(direction)*length+Math.cos(direction)*side;
      if(!v && this.w.map.isWater(x,y)){x=a.x;y=a.y;}
      const dx=a.x+Math.cos(a.angle)*a.distance-x,dy=a.y+Math.sin(a.angle)*a.distance-y;
      pose={pid:pl.pid,slot,rod:a.rig.rod,rig:a.rig.rig??0,x,y,
        surface:waterLevel(this.w.map,x+dx,y+dy),angle:Math.atan2(dy,dx),distance:Math.hypot(dx,dy),bite:a.phase==='bite',boat:a.boat,
        height:v?waterLevel(this.w.map,x,y)+hullOffset(this.w.map,v.body,v.spec)+Math.max(.6,v.spec.height*.45):this.w.statics.groundAt(x,y)};
    }
    for(const other of this.w.players.values()){
      const b=this.w.peds.get(other.pid)?.body;
      if(other===pl || (b && (!a || (b.x-a.x)**2+(b.y-a.y)**2<110**2)))
        other.send({t:'holder',pid:pl.pid,slot,pose} satisfies S2C);
    }
  }
  private clearSlot(pl:Player,slot:number,note?:string){
    const rack=this.racks.get(pl);
    if(!rack?.delete(slot))return;
    if(!rack.size)this.racks.delete(pl);
    this.broadcast(pl,slot);
    if(note)this.w.notify('info','Rod '+(slot+1)+' · '+note,pl);
  }
  private switchRod(pl:Player,slot:number){
    const w=this.w,at=ROD_SLOTS[slot],slots=pl.gear.slots;
    if(!Number.isInteger(slot)||!at)return;
    const warn=(s:string)=>w.notify('warn',s,pl);
    const b=this.angler(pl);
    if(!b)return warn('Stand on shore or stop your boat first.');
    const held=this.active.get(pl),out=this.racks.get(pl)?.get(slot);
    if(held && (held.phase!=='waiting'||held.rig.rig===2))
      return warn('Only waiting float and bottom rigs can go in a holder.');
    if(held && (held.uid!==slots.hand?.u || held.boat!==this.boat(pl)?.id || Math.hypot(b.x-held.x,b.y-held.y)>1))
      return warn('Retrieve your line first.');
    if(out){
      if(out.uid!==slots[at]?.u || out.boat!==this.boat(pl)?.id || Math.hypot(b.x-out.x,b.y-out.y)>1.8)
        return warn('Move closer to rod '+(slot+1)+'.');
      if(out.phase==='bite' && w.time>=out.until)return this.clearSlot(pl,slot,'Fish got away.');
    }
    if(!held && !slots[at] && !slots.hand)return warn('Equip a rod and cast first.');
    // Exchange the actual items, including on a full grid. No item is copied
    // into the world. The gear save keeps the rods if a session ends.
    const hand=slots.hand,stored=slots[at];
    if(hand)slots[at]=hand;else delete slots[at];
    if(stored)slots.hand=stored;else delete slots.hand;
    this.active.delete(pl);
    if(out)this.clearSlot(pl,slot);
    if(held){
      held.lift=held.wind=false;
      held.share=w.time+.35;
      const rack=this.racks.get(pl)??new Map<number,Cast>();
      rack.set(slot,held);this.racks.set(pl,rack);
      this.broadcast(pl,slot,held);
    }
    w.onGear(pl);
    if(out){
      // Preserve the endpoint when the angler stands beside the holder.
      const dx=out.x+out.distance*Math.cos(out.angle)-b.x,dy=out.y+out.distance*Math.sin(out.angle)-b.y;
      const dist=Math.hypot(dx,dy);
      out.bank=Math.max(.5,out.bank+dist-out.distance);
      out.start+=dist-out.distance;
      out.distance=dist;out.angle=out.heading=Math.atan2(dy,dx);
      out.x=b.x;out.y=b.y;out.last=w.time;out.check=out.share=0;
      this.active.set(pl,out);
      this.push(pl,out,true);
    }else w.notify('info','Rod '+(slot+1)+(held?' · Line set':stored?' · In hand':' · Stored'),pl);
  }
  private tickRacks(){
    const w=this.w,now=w.time;
    for(const [pl,rack] of this.racks){
      const b=this.angler(pl),boat=this.boat(pl);
      for(const [slot,a] of rack){
        if(!b || a.boat!==boat?.id || w.settings.region!==a.catch.region ||
          Math.hypot(b.x-a.x,b.y-a.y)>(boat?1:18) || pl.gear.slots[ROD_SLOTS[slot]]?.u!==a.uid){
          this.clearSlot(pl,slot,'Line retrieved.');continue;
        }
        if(now>=a.check){
          const available=this.available(pl,a);
          if(inventoryFor(a.rig).slice(0,4).some(i=>!(available[i.id]>0))){
            this.clearSlot(pl,slot,'Tackle removed.');continue;
          }
          a.check=now+.5;
        }
        if(a.phase==='waiting' && now>=a.until+10){
          this.clearSlot(pl,slot,'Line retrieved.');continue;
        }
        if(a.phase==='waiting' && this.feedingNow(a)){
          a.phase='bite';a.until=now+10;a.share=0;
          w.notify('info','Bite on rod '+(slot+1)+'!',pl);
        }else if(a.phase==='bite' && now>=a.until){
          this.clearSlot(pl,slot,'Fish got away.');continue;
        }
        if(now<a.share)continue;
        if(a.rig.rig===0){
          const angle=a.heading+Math.sin(now*.45)*a.flow*.12;
          if(waterAt(w.map,a.x+Math.cos(angle)*a.distance,a.y+Math.sin(angle)*a.distance))a.angle=angle;
        }
        a.share=now+.35;
        this.broadcast(pl,slot,a);
      }
    }
  }
  leave(pl:Player){
    this.active.delete(pl);
    for(const slot of this.racks.get(pl)?.keys()??[])this.clearSlot(pl,slot);
  }
  private angler(pl:Player) {
    const p=this.w.peds.get(pl.pid);
    if(!p || this.w.players.get(pl.id)!==pl || pl.jailed || pl.gone || p.dead || p.down)return;
    const v=this.boat(pl);
    if(v)return Math.hypot(v.body.vx,v.body.vy)<.65 && Math.abs(v.body.av)<.15?v.body:undefined;
    if(pl.mode!==Mode.Foot ||
      p.body.x>=LEVEL_BAND || p.vehicle || p.move || p.body.alt>.2 || this.w.map.isWater(p.body.x,p.body.y))return;
    return p.body;
  }
  private temp(kind:WaterKind) {
    const w=this.w;
    return temperature(w.settings.region,kind,dateOf(w.calendarDay,0,w.calendar).month);
  }
  private hand(pl:Player){
    const item=pl.gear.slots.hand;
    return item && !isGun(item)?RODS.findIndex(r=>r.id===ITEMS[item.i].id):-1;
  }
  private setup(pl:Player,msg:FishCommand){
    const rod=this.hand(pl),t=msg.tackle;
    if(msg.op==='setup')return this.reply(pl,'',msg.page,true);
    if(this.active.has(pl))return this.reply(pl,'Retrieve your line first.',0,true);
    if(!t || rod<0 || t.rod!==rod || ![t.line,t.bait,t.rig,t.reel,t.depth].every(Number.isInteger)
      || t.depth!<1 || t.depth!>12 || (t.rig===2)!==(t.bait===4))
      return this.reply(pl,'Check the rod and rig.',0,true);
    const owned=this.available(pl);
    if(!inventoryFor(t).every(i=>i && owned[i.id]>0))return this.reply(pl,'Missing tackle or bait.',0,true);
    const rig={rod,line:t.line,reel:t.reel,rig:t.rig,bait:t.bait,depth:t.depth};
    const book=pl.fishing??={entries:[],tackle:rig};
    (book.setups??={})[rod]=book.tackle=rig;
    this.checkpoint();
    this.reply(pl,'Setup saved.',0,true);
  }
  private reply(pl:Player,note='',page=0,setup=false) {
    const w=this.w,b=this.angler(pl),m=b&&pl.mode===Mode.Foot?buyerAt(w.map,b.x,b.y):undefined;
    const water=b && this.boat(pl) && waterAt(w.map,b.x,b.y);
    const spot=b&&(water?{x:b.x,y:b.y,angle:b.angle,kind:water}:castAt(w.map,w.statics,b.x,b.y));
    if(!setup && !m && !spot && !note) {
      this.active.delete(pl);
      pl.send({t:'fish',view:null} satisfies S2C);
      return;
    }
    const market=m&&inHours(w.gameMinutes/60%24,[m.spec.open,m.spec.rush]);
    const shop=m??fishMarkets(w.map)[0];
    const entries=pl.fishing?.entries??[],ids=new Set<string>();
    for(const {t} of accessible(pl.gear)) if(!isGun(t)&&t.catchId)ids.add(t.catchId);
    const best:Catch[]=[],held:Catch[]=[];
    for(const c of entries){
      if(!c.released && !c.sold && ids.has(c.id))held.push(c);
      if(!best[c.species] || c.pounds>best[c.species].pounds ||
          c.pounds===best[c.species].pounds && c.inches>best[c.species].inches)best[c.species]=c;
    }
    page=clamp(page|0,0,Math.max(0,Math.ceil(entries.length/LOG_PAGE)-1));
    const end=entries.length-page*LOG_PAGE;
    const hand=this.hand(pl);
    const rods:NonNullable<FishView['rods']>=[];
    if(setup)for(const {at,t} of accessible(pl.gear)){
      if('slot' in at||isGun(t))continue;
      const model=RODS.findIndex(r=>r.id===ITEMS[t.i].id);
      if(model>=0)rods.push({uid:t.u,model});
    }
    const live=this.active.get(pl);
    const reading=spot&&readWater(w.map,w.settings.region,spot.kind,spot.x,spot.y,this.temp(spot.kind),w.gameMinutes);
    if(reading && water && b && offshore(b.x,b.y)>=LAND_SIGHT)reading.deep=true;
    const saved=live?.rig??pl.fishing?.setups?.[hand]??pl.fishing?.tackle;
    pl.send({t:'fish',view:{setup,hand,rods,stats:setup?totals(entries):undefined,commercial:!!pl.fleet,market,kind:spot?.kind,reading,river:reading?.river,bearing:spot?.angle??0,
      tide:tidal(w.city)?tideLabel(w.gameMinutes):undefined,region:w.settings.region,temp:reading?.temp??this.temp('ocean'),stock:stock(pl),available:this.available(pl),configured:hand>=0 && saved?.rod===hand,deployed:!!live,
      hours:shop&&hour(shop.spec.open)+'–'+hour(shop.spec.rush),note,
      tackle:saved && (hand<0||saved.rod===hand)?saved:{rod:Math.max(0,hand),line:0,bait:0,reel:0,rig:0,depth:3},
      total:entries.length,page,entries:entries.slice(Math.max(0,end-LOG_PAGE),end).reverse(),
      best:best.filter(Boolean),carried:setup?[]:held}} satisfies S2C);
  }
  private finish(pl:Player,note:string){this.active.delete(pl);this.reply(pl,note);}
  private push(pl:Player,a:Cast,resumed=false,initial=false) {
    const {phase,angle,distance,tension,energy,drag,running,feet}=a;
    const strike=phase==='fight'||phase==='landed'?{jump:FISH[a.catch.species].run==='jump',length:a.catch.inches*.0254,species:a.catch.species,color:a.catch.species%4}:undefined;
    if(this.w.time>=a.share && phase!=='landed'){
      a.share=this.w.time+.24;
      const pose={surface:waterLevel(this.w.map,a.x+Math.cos(angle)*distance,a.y+Math.sin(angle)*distance),strike,bite:phase==='bite',rig:a.rig.rig,pid:pl.pid,angle,distance,tension,lift:a.lift,wind:a.wind,rod:a.rig.rod};
      for(const other of this.w.players.values()){
        if(other===pl)continue;
        const b=this.w.peds.get(other.pid)?.body;
        if(b && (b.x-a.x)**2+(b.y-a.y)**2<125**2)other.send({t:'angler',pose} satisfies S2C);
      }
    }
    pl.send({t:'line',line:{...(phase==='waiting'?{hookFeet:Math.round(a.hookFeet*10)/10,cover:a.reading.cover,flow:a.flow}:{}),
      terminal:resumed||initial?a.rig:undefined,resume:resumed?{rig:a.rig.rig??0,speed:a.speed}:undefined,strike,feet,phase,angle,distance,tension,energy,drag,running,
      fish:phase==='landed'?a.catch:undefined}} satisfies S2C);
    a.next=phase==='landed'?Infinity:this.w.time+.1;
  }
  private cast(pl:Player,b:{x:number;y:number},msg:FishCommand) {
    const w=this.w,hand=this.hand(pl);
    const t=pl.fishing?.setups?.[hand]??pl.fishing?.tackle;
    if(hand<0 || !t || t.rod!==hand || msg.tackle)return this.reply(pl,'Equip your rod and save tackle in Reel Deal.');
    if(![t.rod,t.line,t.bait,t.rig,t.reel,t.depth].every(Number.isInteger) ||
        t.depth!<1 || t.depth!>12 || !Number.isFinite(msg.power) || !Number.isFinite(msg.aim))return this.reply(pl,'Check your rig.');
    const kit=inventoryFor(t),owned=this.available(pl);
    if(!kit.every(it=>it && owned[it.id]>0) || (t.rig===2)!==(t.bait===4))
      return this.reply(pl,'Each line needs its own rod, reel, line, rig and bait.');
    if(!free(pl))return this.reply(pl,'Free an inventory cell for your catch.');
    const angle=msg.aim!;
    const boat=this.boat(pl);
    const deep=!!boat && offshore(b.x,b.y)>=LAND_SIGHT;
    if(deep && !community(w.settings.region,'ocean',0,true).length)
      return this.reply(pl,'Freshwater region. Return toward mainland for lake fish.');
    if(deep && (t.rod!==1 || t.reel!==1 || LINES[t.line].test<50))
      return this.reply(pl,'Open ocean needs a heavy surf rod, 5000 reel and 50 lb braid.');
    if(deep && !carried(pl.gear).some(g=>spotFor(g.w,g.h,rectsOf(g),[5,2])))
      return this.reply(pl,'Clear a 5×2 space for an offshore catch.');
    const rail=boat?railDistance(boat.spec,angle-boat.body.angle):0;
    const path=castPath(w.map,w.statics,b.x,b.y,angle,rail+5+clamp(msg.power!,0,1)*(RODS[t.rod].reach-5));
    if(!path || depthAt(w.map,path.x,path.y)<=0 || Math.hypot(path.x-b.x,path.y-b.y)<rail+1)return this.reply(pl,'Cast into clear water.');
    const region=w.settings.region,kind=path.kind,temp=this.temp(kind);
    const reading=readWater(w.map,region,kind,path.x,path.y,temp,w.gameMinutes);
    const {feet,flow}=reading;
    reading.deep=deep;
    if(!community(region,kind,reading.river,deep).length)return this.reply(pl,'No fish in this water.');
    const bait=[...accessible(pl.gear)].find(({t:item})=>!isGun(item)&&item.i===itemIndex(BAITS[t.bait].id));
    if(!bait)return this.reply(pl,'Out of bait.');
    if(t.bait!==4)takeOff(pl.gear,bait.t.u,1);
    const rig={rod:t.rod,line:t.line,bait:t.bait,rig:t.rig,reel:t.reel,depth:t.depth};
    const book=pl.fishing??={entries:[],tackle:rig};
    book.tackle=rig;
    // Reserve the three random draws at cast time. Sampling frequency and
    // control packets must not change the world's random stream.
    const roll=w.rng.next(),sizeRoll=w.rng.next(),delay=3+6*w.rng.next();
    const distance=Math.hypot(path.x-b.x,path.y-b.y);
    const a:Cast={boat:boat?.id,speed:1,uid:pl.gear.slots.hand!.u,feet,share:0,x:b.x,y:b.y,heading:angle,angle,distance,start:distance,bank:Math.max(rail,path.bank),kind,flow,rig,
      reading,roll,sizeRoll,delay,interest:0,sampled:w.time,hookFeet:hookDepth(t,feet,.3),
      catch:{species:-1,inches:0,pounds:0,price:0,region,kind,id:uuid(),day:w.gameDay+1},
      phase:'waiting',energy:1,tension:0,drag:.48,running:false,slack:0,strain:0,hook:0,chase:0,
      check:0,wind:false,lift:false,input:0,last:w.time,next:0,until:w.time+32};
    this.active.set(pl,a);
    w.onGear(pl);
    this.push(pl,a,false,true);
  }
  update() {
    this.tickRacks();
    for(const [pl,a] of this.active)this.advance(pl,a);
    if(this.w.time<this.nextIdle)return;
    this.nextIdle=this.w.time+.45;
    for(const pl of this.w.players.values()){
      if(!pl.gear.slots.hand || this.active.has(pl))continue;
      const rod=this.hand(pl),b=this.angler(pl);
      if(!b||rod<0)continue;
      const pose={pid:pl.pid,idle:true,rod,angle:b.angle,distance:0,tension:0,lift:false,wind:false};
      for(const other of this.w.players.values()){
        if(other===pl)continue;
        const q=this.w.peds.get(other.pid)?.body;
        if(q && (q.x-b.x)**2+(q.y-b.y)**2<125**2)other.send({t:'angler',pose} satisfies S2C);
      }
    }
  }
  private retrieve(a:Cast){
    return a.wind?a.speed*REELS[a.rig.reel!].speed/REELS[0].speed:0;
  }
  // Shared by the hand and every holder. Accumulate feeding opportunity
  // over the retrieve, then resolve the strike at the current endpoint.
  private feedingNow(a:Cast){
    const w=this.w,now=w.time,elapsed=now-a.sampled,spoon=a.rig.rig===2;
    const working=spoon && a.wind && a.chase>=1.1;
    const due=now>=a.until && a.sampled<a.until;
    if(!due && elapsed<(spoon && a.wind ? .18 : .5))return false;
    a.sampled=now;
    const x=a.x+Math.cos(a.angle)*a.distance,y=a.y+Math.sin(a.angle)*a.distance;
    const kind=waterAt(w.map,x,y);
    if(!kind || depthAt(w.map,x,y)<=0)return false;
    const region=w.settings.region;
    const r=readWater(w.map,region,kind,x,y,this.temp(kind),w.gameMinutes);
    // Grounds follow the anchored hull. Casting toward land cannot switch pools.
    r.deep=a.reading.deep;
    a.reading=r;
    a.feet=r.feet;a.flow=r.flow;
    a.hookFeet=hookDepth(a.rig,r.feet,a.hookFeet);
    const choices=feeding(region,kind,r,a.rig,w.gameMinutes/60,WEATHER_KINDS[w.weather.to]!=='clear',a.hookFeet,this.retrieve(a),a.lift);
    const sum=choices.reduce((n,c)=>n+c.weight,0);
    if(!sum)return false;
    // A resting spoon can sink but cannot trigger a strike. Retain the
    // existing maximum soak time before an active retrieve gets a bite.
    if(!spoon || a.wind)a.interest+=elapsed*Math.min(1.5,Math.sqrt(sum));
    if((spoon&&!working) || (a.interest<a.delay && now<a.until))return false;
    let roll=a.roll*sum;
    const f=(choices.find(c=>(roll-=c.weight)<=0)??choices[0]).f;
    const inches=Math.round(10*(f.min+(f.max-f.min)*a.sizeRoll**1.65))/10;
    const pounds=Math.max(.1,Math.round(f.shape*inches**3*10)/10);
    a.kind=kind;
    Object.assign(a.catch,{species:FISH.indexOf(f),inches,pounds,rare:f.rare||inches>=f.max*.96,
      kind,feet:r.feet,temp:r.temp,cover:r.cover,flow:r.flow,hookFeet:Math.round(a.hookFeet*10)/10,weather:WEATHER_KINDS[w.weather.to]});
    return true;
  }
  private advance(pl:Player,a:Cast) {
    const w=this.w,b=this.angler(pl),now=w.time;
    if(pl.gear.slots.hand?.u!==a.uid)return this.finish(pl,'Rod removed.');
    if(!b || a.boat!==this.boat(pl)?.id || Math.hypot(b.x-a.x,b.y-a.y)>1 || w.settings.region!==a.catch.region)
      return this.finish(pl,'Line retrieved.');
    if(now>=a.check){
      const owned=this.available(pl);
      if(inventoryFor(a.rig).some((it,i)=>(i<4||a.rig.bait===4)&&!(owned[it.id]>0)))
        return this.finish(pl,'Tackle removed.');
      a.check=now+.5;
    }
    const wet=(angle:number,d:number)=>{
      const k=waterAt(w.map,a.x+Math.cos(angle)*d,a.y+Math.sin(angle)*d);
      return k===a.kind || ((a.kind==='ocean'||a.kind==='river')&&(k==='ocean'||k==='river'));
    };
    const dt=clamp(now-a.last,0,.25);a.last=now;
    if(now-a.input>.85)a.wind=a.lift=false;
    if(a.phase==='waiting'){
      if(a.rig.rig===2)a.hookFeet=spoonDepth(a.hookFeet,dt,this.retrieve(a),a.lift,a.flow,a.feet);
      if(a.wind){
        a.distance-=dt*a.speed*REELS[a.rig.reel!].speed*.65;
        a.chase+=dt*a.speed;
        if(a.distance<=a.bank+.3)return this.finish(pl,'Line in. Try another cast.');
      }
      // A weight holds bottom. A lifted spoon darts sideways and then settles.
      const drift=a.heading+(a.rig.rig===1?0:a.rig.rig===2?
        Math.sin(now*7)*(a.lift?.06:.012):Math.sin(now*.45)*a.flow*.12);
      a.angle=wet(drift,a.distance)?drift:a.heading;
      if(this.feedingNow(a)){
        a.phase='bite';a.until=now+(a.rig.rig===2?1.9:3.2);a.next=0;
      }
    } else if(a.phase==='fight'){
      const elapsed=now-a.hook,fish=FISH[a.catch.species],rod=RODS[a.rig.rod],test=LINES[a.rig.line].test;
      const cycle=fish.run==='dash'?3.4:fish.run==='jump'?4.6:5.4;
      const burst=elapsed%cycle;
      a.running=a.energy>.1 && burst<cycle*(fish.run==='dive'?.5:.32);
      const pull=(fish.pelagic?1.8:1)*(.9+Math.sqrt(a.catch.pounds)*.83)*(a.running?1.75:.65)*(.23+.77*a.energy);
      const drag=a.drag*test;
      const load=Math.min(pull,drag)+(a.wind?test*.29*a.speed:0)+(a.lift?test*.35:0);
      const pressure=load/test*(.8+rod.flex*.24);
      a.tension+=(pressure-a.tension)*Math.min(1,dt*6);
      a.strain=a.tension>=1?a.strain+dt:Math.max(0,a.strain-dt*2);
      if(a.strain>.32)return this.finish(pl,'Line broke. Back off the drag during a run.');
      a.slack=a.tension<.12 && !a.wind && !a.lift?a.slack+dt:0;
      if(a.slack>2.4)return this.finish(pl,'The hook slipped. Keep pressure on the fish.');
      const slip=Math.max(0,pull-drag)*.68;
      const gain=a.wind?a.speed*REELS[a.rig.reel!].speed*rod.flex*clamp(drag/(pull+.1),.1,1):0;
      const next=Math.max(a.bank+.4,a.distance+dt*(slip-gain));
      if(next<=a.start || wet(a.heading,next))a.distance=next;
      if(a.distance>(fish.pelagic?120:rod.reach+16))return this.finish(pl,'Spool empty. Try heavier line.');
      a.energy=Math.max(0,a.energy-dt*(fish.pelagic?.72:1)*(.04+a.tension*.22+(a.lift?.07:0))/(1+Math.sqrt(a.catch.pounds)*.22));
      const turn=a.heading+Math.sin(elapsed*2*Math.PI/cycle)*(.05+.15*a.energy);
      a.angle=wet(turn,a.distance)?turn:a.heading;
      if(a.distance<=a.bank+.5 && a.energy<.32 && a.lift){
        // A release or disconnect still counts once. Keeping the fish
        // converts this entry into a tagged catch without appending again.
        // Several lines may have gone out before any of them landed.
        const c=a.catch,previous=pl.fishing!.entries.filter(e=>e.species===c.species);
        c.record=previous.length>0 && previous.every(e=>e.pounds<c.pounds || (e.pounds===c.pounds && e.inches<c.inches));
        c.price=Math.round((8+fish.rate*c.pounds)*(c.rare?2:1)*(c.record?1.5:1));
        a.catch.released=true;
        a.catch.day=w.gameDay+1;
        a.catch.minute=Math.floor(w.gameMinutes)%1440;
        pl.fishing!.entries.push(a.catch);
        this.checkpoint();
        a.phase='landed';a.until=now+60;a.next=0;
      }
    }
    if(this.active.has(pl) && now>=a.until && (a.phase!=='waiting' || now-a.until>45))
      return this.finish(pl,a.phase==='landed'?'Released.':'Fish got away.');
    if(now>=a.next){
      if(a.phase==='fight')a.feet=Math.max(1,Math.round(depthAt(w.map,a.x+Math.cos(a.angle)*a.distance,a.y+Math.sin(a.angle)*a.distance)*3.28084));
      this.push(pl,a);
    }
  }
  handle(pl:Player,msg:FishCommand) {
    if(msg.op==='board'){
      const metric=msg.metric,species=msg.species;
      if(typeof metric!=='string'||!Object.hasOwn(RANKINGS,metric))return;
      if(species!==undefined && (!Number.isInteger(species)||!FISH[species]||metric!=='biggest'))return;
      pl.send({t:'fishBoard',board:fishBoard(this.profiles(),this.w.players.values(),pl.ownerKey,metric,species,msg.regional===true?this.w.settings.region:undefined)} satisfies S2C);
      return;
    }
    if(msg.op==='setup'||msg.op==='saveRig')return this.setup(pl,msg);
    if(msg.op==='holder')return this.switchRod(pl,msg.slot!);
    if(msg.op==='close')return this.active.delete(pl);
    const w=this.w,b=this.angler(pl);
    if(!b)return this.finish(pl,'Stand on shore or stop your boat to fish.');
    const a=this.active.get(pl);
    if(msg.op==='release')return this.finish(pl,'Released.');
    if(a){
      if(msg.op==='keep')a.check=0;
      this.advance(pl,a);
      if(!this.active.has(pl))return;
      if(msg.op==='control'){
        if(Number.isFinite(msg.speed))a.speed=clamp(msg.speed!,.3,1.5);
        if(Number.isFinite(msg.drag))a.drag=clamp(msg.drag!,.08,1);
        const lift=msg.lift===true;
        if(a.phase==='bite' && lift && !a.lift){
          a.catch.setup={...a.rig};
          a.phase='fight';a.hook=w.time;a.until=w.time+100;a.next=0;
        }
        a.wind=msg.wind===true;a.lift=lift;a.input=w.time;
      }
      if(msg.op==='keep' && a.phase==='landed'){
        const c=a.catch,i=itemIndex('catch_'+FISH[c.species].id);
        if(i<0 || !placeIn(carried(pl.gear),{u:newU(),i,n:1,catchId:c.id,catchLb:c.pounds}))
          return w.notify('warn','This catch needs '+itemCells(i).join('×')+' cells. Make space or release.',pl);
        delete c.released;
        this.active.delete(pl);w.onGear(pl);this.checkpoint();
        this.reply(pl,FISH[c.species].name+' · '+c.inches+' in · '+c.pounds+' lb · $'+c.price);
      }
      return;
    }
    if(pl.mode!==Mode.Foot && msg.op!=='cast')return;
    if(msg.op==='open'||msg.op==='log'){
      if(!buyerAt(w.map,b.x,b.y)){
        if(msg.op==='log')return this.reply(pl,'',msg.page,true);
        return pl.send({t:'fish',view:null} satisfies S2C);
      }
      return this.reply(pl,'',msg.page);
    }
    if(msg.op==='cast')return this.cast(pl,b,msg);
    if(msg.op!=='sell')return;
    const m=buyerAt(w.map,b.x,b.y);
    if(!m || !inHours(w.gameMinutes/60%24,[m.spec.open,m.spec.rush]))return this.reply(pl,'The buyer is unavailable.');
    const fish=pl.fishing?.entries.find(c=>c.id===msg.id && !c.sold && !c.released);
    if(!fish)return this.reply(pl,'No unsold catch with that tag.');
    for(const {t,at} of accessible(pl.gear)){
      if(isGun(t)||t.catchId!==fish.id||t.i!==itemIndex('catch_'+FISH[fish.species].id))continue;
      detach(pl.gear,at);fish.sold=true;w.earn(pl,fish.price);w.onGear(pl);this.checkpoint();
      return this.reply(pl,FISH[fish.species].name+' sold · +$'+fish.price);
    }
    this.reply(pl,'Bring the tagged catch to the stall.');
  }
}
