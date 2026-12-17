import { fishBoard, type AnglerProfile } from './fishBoard';
import { RANKINGS, totals } from '../../../shared/fishingLog';
import { BAITS, buyerAt, castAt, castPath, FISH, fishMarkets, inventoryFor, LINES, LOG_PAGE,
  preference, REELS, RODS, community, temperature, type Catch, type FishCommand, type LineState, type Tackle } from '../../../shared/fishing';
import { LEVEL_BAND } from '../../../shared/world/levels';
import { depthAt } from '../../../shared/world/bathymetry';
import { dateOf } from '../../../shared/calendar';
import { spotFor } from '../../../shared/gearGrid';
import { ITEMS, itemIndex } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { WEATHER_KINDS } from '../../../shared/world/weather';
import { riverShare, waterAt, WATER, type WaterKind } from '../../../shared/world/waterways';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import { accessible, carried, detach, isGun, newU, placeIn, rectsOf, takeOff } from '../items/gear';
import type { World } from '../world';
import { inHours } from './fishMarket';

interface Cast extends LineState {
  speed:number; uid:number; share:number; x:number; y:number; bank:number; start:number; heading:number; kind:WaterKind; flow:number;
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
  leave(pl:Player){this.active.delete(pl);}
  private angler(pl:Player) {
    const p=this.w.peds.get(pl.pid);
    if(!p || this.w.players.get(pl.id)!==pl || pl.mode!==Mode.Foot || pl.jailed || pl.gone ||
      p.body.x>=LEVEL_BAND || p.dead || p.down || p.vehicle || p.move || p.body.alt>.2 || this.w.map.isWater(p.body.x,p.body.y))return;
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
    const owned=stock(pl);
    if(!inventoryFor(t).every(i=>i && owned[i.id]))return this.reply(pl,'Missing tackle or bait.',0,true);
    const rig={rod,line:t.line,reel:t.reel,rig:t.rig,bait:t.bait,depth:t.depth};
    const book=pl.fishing??={entries:[],tackle:rig};
    (book.setups??={})[rod]=book.tackle=rig;
    this.checkpoint();
    this.reply(pl,'Setup saved.',0,true);
  }
  private reply(pl:Player,note='',page=0,setup=false) {
    const w=this.w,b=this.angler(pl),m=b&&buyerAt(w.map,b.x,b.y);
    const spot=b&&castAt(w.map,w.statics,b.x,b.y);
    if(!setup && !m && !spot && !note) {
      this.leave(pl);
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
    const saved=pl.fishing?.setups?.[hand]??pl.fishing?.tackle;
    pl.send({t:'fish',view:{setup,hand,stats:setup?totals(entries):undefined,commercial:!!pl.fleet,market,kind:spot?.kind,river:spot&&riverShare(w.map,spot.x,spot.y,spot.kind),bearing:spot?.angle??0,
      region:w.settings.region,temp:this.temp(spot?.kind??'ocean'),stock:stock(pl),
      hours:shop&&hour(shop.spec.open)+'–'+hour(shop.spec.rush),note,
      tackle:saved && (hand<0||saved.rod===hand)?saved:{rod:Math.max(0,hand),line:0,bait:0,reel:0,rig:0,depth:3},
      total:entries.length,page,entries:entries.slice(Math.max(0,end-LOG_PAGE),end).reverse(),
      best:best.filter(Boolean),carried:setup?[]:held}} satisfies S2C);
  }
  private finish(pl:Player,note:string){this.leave(pl);this.reply(pl,note);}
  private push(pl:Player,a:Cast) {
    const {phase,angle,distance,tension,energy,drag,running,feet}=a;
    const strike=phase==='fight'||phase==='landed'?{jump:FISH[a.catch.species].run==='jump',length:a.catch.inches*.0254,color:a.catch.species%4}:undefined;
    if(this.w.time>=a.share && phase!=='landed'){
      a.share=this.w.time+.24;
      const pose={strike,bite:phase==='bite',rig:a.rig.rig,pid:pl.pid,angle,distance,tension,lift:a.lift,wind:a.wind,rod:a.rig.rod};
      for(const other of this.w.players.values()){
        if(other===pl)continue;
        const b=this.w.peds.get(other.pid)?.body;
        if(b && (b.x-a.x)**2+(b.y-a.y)**2<125**2)other.send({t:'angler',pose} satisfies S2C);
      }
    }
    pl.send({t:'line',line:{strike,feet,phase,angle,distance,tension,energy,drag,running,
      fish:phase==='landed'?a.catch:undefined}} satisfies S2C);
    a.next=phase==='landed'?Infinity:this.w.time+.1;
  }
  private cast(pl:Player,b:{x:number;y:number},msg:FishCommand) {
    const w=this.w,hand=this.hand(pl);
    const t=pl.fishing?.setups?.[hand]??pl.fishing?.tackle;
    if(hand<0 || !t || t.rod!==hand || msg.tackle)return this.reply(pl,'Equip your rod and save tackle in Reel Deal.');
    if(![t.rod,t.line,t.bait,t.rig,t.reel,t.depth].every(Number.isInteger) ||
        t.depth!<1 || t.depth!>12 || !Number.isFinite(msg.power) || !Number.isFinite(msg.aim))return this.reply(pl,'Check your rig.');
    const kit=inventoryFor(t),owned=stock(pl);
    if(!kit.every(it=>it && owned[it.id]) || (t.rig===2)!==(t.bait===4))
      return this.reply(pl,'Match your tackle and bait at Bait & Tackle.');
    if(!free(pl))return this.reply(pl,'Free an inventory cell for your catch.');
    const angle=msg.aim!;
    const path=castPath(w.map,w.statics,b.x,b.y,angle,5+clamp(msg.power!,0,1)*(RODS[t.rod].reach-5));
    if(!path)return this.reply(pl,'Cast into clear water.');
    const region=w.settings.region,kind=path.kind,temp=this.temp(kind);
    const cloudy=WEATHER_KINDS[w.weather.to]!=='clear';
    const river=riverShare(w.map,path.x,path.y,kind);
    const flow=kind==='river'||kind==='ocean'?river*WATER.river.flow+(1-river)*WATER.ocean.flow:WATER[kind].flow;
    const feet=Math.max(1,Math.round(depthAt(w.map,path.x,path.y)*3.28084));
    const options=community(region,kind,river).map(({f,weight})=>({f,weight:weight*preference(f,t,temp,w.gameMinutes/60,cloudy,feet)}));
    const sum=options.reduce((n,o)=>n+o.weight,0);
    if(!sum)return this.reply(pl,'No fish in this water.');
    let roll=w.rng.next()*sum;
    const f=(options.find(o=>(roll-=o.weight)<=0)??options[0]).f;
    const bait=[...accessible(pl.gear)].find(({t:item})=>!isGun(item)&&item.i===itemIndex(BAITS[t.bait].id));
    if(!bait)return this.reply(pl,'Out of bait.');
    if(t.bait!==4)takeOff(pl.gear,bait.t.u,1);
    const rig={rod:t.rod,line:t.line,bait:t.bait,rig:t.rig,reel:t.reel,depth:t.depth};
    const book=pl.fishing??={entries:[],tackle:rig};
    book.tackle=rig;
    const species=FISH.indexOf(f);
    const inches=Math.round(10*(f.min+(f.max-f.min)*w.rng.next()**1.65))/10;
    const pounds=Math.max(.1,Math.round(f.shape*inches**3*10)/10);
    const previous=book.entries.filter(e=>e.species===species);
    const record=previous.length>0 && previous.every(e=>e.pounds<pounds || (e.pounds===pounds && e.inches<inches));
    const rare=f.rare || inches>=f.max*.96;
    const price=Math.round((8+f.rate*pounds)*(rare?2:1)*(record?1.5:1));
    const distance=Math.hypot(path.x-b.x,path.y-b.y);
    const a:Cast={speed:1,uid:pl.gear.slots.hand!.u,feet,share:0,x:b.x,y:b.y,heading:angle,angle,distance,start:distance,bank:path.bank,kind,flow,rig,
      catch:{species,inches,pounds,price,record,rare,region,kind,id:uuid(),day:w.gameDay+1},
      phase:'waiting',energy:1,tension:0,drag:.48,running:false,slack:0,strain:0,hook:0,chase:0,
      check:0,wind:false,lift:false,input:0,last:w.time,next:0,until:w.time+clamp((3+6*w.rng.next())/Math.sqrt(sum),2,32)};
    this.active.set(pl,a);
    w.onGear(pl);
    this.push(pl,a);
  }
  update() {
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
  private advance(pl:Player,a:Cast) {
    const w=this.w,b=this.angler(pl),now=w.time;
    if(pl.gear.slots.hand?.u!==a.uid)return this.finish(pl,'Rod removed.');
    if(!b || Math.hypot(b.x-a.x,b.y-a.y)>1 || w.settings.region!==a.catch.region)
      return this.finish(pl,'Line retrieved.');
    if(now>=a.check){
      const owned=stock(pl);
      if(inventoryFor(a.rig).some((it,i)=>(i<4||a.rig.bait===4)&&!owned[it.id]))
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
      if(a.wind){
        a.distance-=dt*a.speed*REELS[a.rig.reel!].speed*.65;
        a.chase+=dt*a.speed;
        if(a.distance<=a.bank+.3)return this.finish(pl,'Line in. Try another cast.');
      }
      // A weight holds bottom. A lifted spoon darts sideways and then settles.
      const drift=a.heading+(a.rig.rig===1?0:a.rig.rig===2?
        Math.sin(now*7)*(a.lift?.06:.012):Math.sin(now*.45)*a.flow*.12);
      a.angle=wet(drift,a.distance)?drift:a.heading;
      if(a.rig.rig===2 ? a.wind && a.chase>=1.1 && now>=a.until-3 : now>=a.until){
        a.phase='bite';a.until=now+(a.rig.rig===2?1.9:3.2);a.next=0;
      }
    } else if(a.phase==='fight'){
      const elapsed=now-a.hook,fish=FISH[a.catch.species],rod=RODS[a.rig.rod],test=LINES[a.rig.line].test;
      const cycle=fish.run==='dash'?3.4:fish.run==='jump'?4.6:5.4;
      const burst=elapsed%cycle;
      a.running=a.energy>.1 && burst<cycle*(fish.run==='dive'?.5:.32);
      const pull=(.9+Math.sqrt(a.catch.pounds)*.83)*(a.running?1.75:.65)*(.23+.77*a.energy);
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
      if(a.distance>rod.reach+16)return this.finish(pl,'Spool empty. Try heavier line.');
      a.energy=Math.max(0,a.energy-dt*(.04+a.tension*.22+(a.lift?.07:0))/(1+Math.sqrt(a.catch.pounds)*.22));
      const turn=a.heading+Math.sin(elapsed*2*Math.PI/cycle)*(.05+.15*a.energy);
      a.angle=wet(turn,a.distance)?turn:a.heading;
      if(a.distance<=a.bank+.5 && a.energy<.32 && a.lift){
        // A release or disconnect still counts once. Keeping the fish
        // converts this entry into a tagged catch without appending again.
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
      a.feet=Math.max(1,Math.round(depthAt(w.map,a.x+Math.cos(a.angle)*a.distance,a.y+Math.sin(a.angle)*a.distance)*3.28084));
      this.push(pl,a);
    }
  }
  handle(pl:Player,msg:FishCommand) {
    if(msg.op==='board'){
      const metric=msg.metric,species=msg.species;
      if(typeof metric!=='string'||!Object.hasOwn(RANKINGS,metric))return;
      if(species!==undefined && (!Number.isInteger(species)||!FISH[species]||metric!=='biggest'))return;
      pl.send({t:'fishBoard',board:fishBoard(this.profiles(),this.w.players.values(),pl.ownerKey,metric,species)} satisfies S2C);
      return;
    }
    if(msg.op==='setup'||msg.op==='saveRig')return this.setup(pl,msg);
    if(msg.op==='close')return this.leave(pl);
    const w=this.w,b=this.angler(pl);
    if(!b)return this.finish(pl,'Stand on dry ground to fish.');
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
          a.catch.feet=a.feet;
          a.catch.temp=this.temp(a.kind);
          a.catch.weather=WEATHER_KINDS[w.weather.to];
          a.catch.setup={...a.rig};
          a.phase='fight';a.hook=w.time;a.until=w.time+100;a.next=0;
        }
        a.wind=msg.wind===true;a.lift=lift;a.input=w.time;
      }
      if(msg.op==='keep' && a.phase==='landed'){
        const c=a.catch,i=itemIndex('catch_'+FISH[c.species].id);
        if(i<0 || !placeIn(carried(pl.gear),{u:newU(),i,n:1,catchId:c.id,catchLb:c.pounds}))
          return w.notify('warn','Inventory full. Make space or release.',pl);
        delete c.released;
        this.leave(pl);w.onGear(pl);this.checkpoint();
        this.reply(pl,FISH[c.species].name+' · '+c.inches+' in · '+c.pounds+' lb · $'+c.price);
      }
      return;
    }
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
