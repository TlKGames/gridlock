import { VEHICLES } from '../shared/packs';
import { generationFor } from '../shared/landscape';
import { terrain, sides, bearing, edge, horizontal, opposite, point, type Side, type Boundary } from '../shared/world/frontier';
import { hangars } from './game/hangars';
import { Rng } from '../shared/rng';
import { MAP_H, MAP_W } from '../shared/world/worldSpec';
import type { Player, Vehicle } from './game/entities';
import { removeVehicle, seatPed, spawnVehicle } from './game/factory';
import type { Conn, Room } from './room';

type Ride=Pick<Vehicle,'vin'|'type'|'color'|'hp'|'fuel'|'dents'|'parts'|'mods'|'radio'> & {garage?:boolean;hangar?:boolean;owner?:string;reported?:boolean;disguised?:boolean; altitude:number; speed:number};
export interface Link {code:string; seed:number}
export interface Arrival {
  clock?:{day:number;minutes:number;fresh:boolean;sky?:{from:number;to:number;t:number;remaining:number}};
  key:string; from:Link; side:Side; kind:Boundary; ride:Ride;
}
export interface Request {arrival:Arrival; route?:Link; mode:string; settings:import('../shared/roomSettings').RoomSettings}
export interface Atlas {links:Partial<Record<Side,Link>>; incoming:Arrival[]}

export class Crossing {
  readonly data:Atlas;
  private drivers=new WeakMap<Player,Conn>();
  private offers=new WeakMap<Player,{vin:string;side:Side;since:number;asked:boolean}>();
  private busy=new Set<Side>();
  private departing=new WeakSet<Player>();
  constructor(private room:Room,data?:Atlas){this.data=data??{links:{},incoming:[]};}

  private routes(){
    const w=this.room.world;
    for(const pl of w.players.values())pl.send({t:'routes',links:this.data.links});
  }

  async deliver(a:Arrival,seed:number){
    const {world:w}=this.room;
    const link=this.data.links[a.side];
    if(w.seed!==seed || !w.city.exits?.some(e=>e.side===a.side&&e.kind===a.kind) ||
       (link && link.code!==a.from.code) || this.data.incoming.some(p=>p.key===a.key || p.ride.vin===a.ride.vin) ||
       w.registry.find(a.ride.vin))return false;
    // A new town starts at departure time. Catch up a sleeping town without
    // rewinding its economy or changing the clock under other players.
    const old={weather:w.weather,gameMinutes:w.gameMinutes,calendarShift:w.calendarShift};
    const clock=a.clock;
    if(clock && !w.players.size && !this.data.incoming.length &&
      (clock.fresh || clock.day*1440+clock.minutes>w.calendarDay*1440+w.gameMinutes)){
      w.calendarShift=clock.day-w.gameDay;
      w.gameMinutes=clock.minutes;
      if(clock.fresh && clock.sky && !link){
        const {from,to,t,remaining}=clock.sky;
        w.weather={from,to,t,until:w.time+remaining};
      }
    }
    this.data.links[a.side]=a.from;
    this.data.incoming.push(a);
    try{await this.room.saveCrossing();this.routes();return true;}
    catch{
      this.data.incoming=this.data.incoming.filter(p=>p!==a);
      if(!w.players.size)Object.assign(w,old);
      if(!link)delete this.data.links[a.side];
      return false;
    }
  }

  join(pl:Player,conn:Conn){
    this.drivers.set(pl,conn);
    const {world:w}=this.room;
    const a=this.data.incoming.find(q=>q.key===pl.ownerKey);
    const p=w.peds.get(pl.pid);
    if(!a||!p||pl.jailed||pl.down||p.dead)return;
    const exit=w.city.exits!.find(e=>e.side===a.side)!;
    const r=a.ride, angle=bearing(opposite(a.side));
    const at=exit.kind==='ocean'?(horizontal(a.side)?MAP_W:MAP_H)/2:exit.at;
    const x=Math.cos(angle),y=Math.sin(angle);
    // Enter in the right-hand lane. Keep water and flight approaches centered.
    const lane=at+((VEHICLES[r.type].movement==='wheels'||VEHICLES[r.type].movement==='bike')&&exit.kind!=='ocean'?(horizontal(a.side)?-y:x)*2:0);
    let pos=point(a.side,lane,240);
    for(let d=240;d<=360;d+=20){
      pos=point(a.side,lane,d);
      if(!Array.from(w.vehicles.values()).some(v=>Math.hypot(v.body.x-pos.x,v.body.y-pos.y)<16))break;
    }
    const v=spawnVehicle(w,r.type,pos.x,pos.y,angle,r.color,{vin:r.vin,owner:r.owner});
    Object.assign(v,{hp:r.hp,fuel:r.fuel,parts:r.parts,dents:r.dents,mods:r.mods,radio:r.radio});
    if(r.garage)pl.garageCar=v.id;
    const reg=w.registry.get(v);
    // Seating recomputes possession and clears both flags if the owner is driving.
    if(reg){reg.reported=!!r.reported;reg.disguised=!!r.disguised;}
    if(reg && r.hangar)reg.hangar={key:hangars(w.city)[0]?.key??'',recover:false};
    const plane=v.spec.movement==='plane',air=plane||v.spec.movement==='rotor';
    const speed=plane?Math.max(34,r.speed):Math.min(r.speed,air?18:12);
    Object.assign(v.body,{alt:plane?Math.max(r.altitude,90):air?Math.min(48,Math.max(20,r.altitude))-w.statics.flightFloor(pos.x,pos.y):0,vx:speed*x,vy:speed*y});
    // Loading the renderer can take longer than a plane's approach.
    // Hold its pose until the driver's first live control packet.
    v.awaitingDriver=true;
    seatPed(w,p,v,0);
    this.data.incoming=this.data.incoming.filter(q=>q!==a);
    this.room.saveSoon();
    return v;
  }

  private trip(pl:Player){
    const w=this.room.world;
    const p=w.peds.get(pl.pid),v=p&&w.vehicles.get(p.vehicle);
    if(!p||!v||v.seats[0]!==p.id||v.wrecked||v.burning>=0||pl.down||pl.jailed||p.dead)return;
    const b=v.body,e=edge(w.city,b.x,b.y);
    if(!e||e.d<300)return;
    const {kind,side}=e.exit,m=v.spec.movement;
    const air=m==='plane'||m==='rotor';
    const altitude=m==='rotor'?b.alt+w.statics.flightFloor(b.x,b.y):b.alt;
    if(air ? altitude<(kind==='mountains'?(m==='rotor'?40:72):20) : m==='boat'?kind!=='ocean':!e.road || (m!=='wheels'&&m!=='bike'))return;
    const a=bearing(side);
    if(Math.cos(a)*b.vx+Math.sin(a)*b.vy<2)return;
    return {side,kind,v,verb:air?'Fly':m==='boat'?'Sail':'Drive'};
  }
  tick(){
    const w=this.room.world;
    for(const pl of w.players.values()){
      if(this.departing.has(pl)||!this.drivers.get(pl)?.cross)continue;
      const t=this.trip(pl),offer=this.offers.get(pl);
      if(!t || t.v.vin!==offer?.vin || offer.side!==t.side){
        if(offer?.asked)pl.send({t:'border',text:''});
        if(t)this.offers.set(pl,{vin:t.v.vin,side:t.side,since:w.time,asked:false});
        else this.offers.delete(pl);
      }else if(!offer.asked && w.time-offer.since>=5){
        offer.asked=true;
        const link=this.data.links[t.side];
        pl.send({t:'border',text:t.verb+' '+t.side+' to '+(link?link.code+' · seed '+link.seed:'a new town')+'?',side:t.side});
      }
    }
  }

  async accept(pl:Player,side:Side){
    const t=this.trip(pl),conn=this.drivers.get(pl),offer=this.offers.get(pl);
    if(!t||!conn?.cross||!offer?.asked||offer.vin!==t.v.vin||side!==t.side||this.departing.has(pl))return;
    const {v,kind}=t,{world:w}=this.room;
    const warn=(text:string)=>{pl.send({t:'border',text:''});this.offers.delete(pl);w.notify('warn',text,pl);};
    if(this.busy.has(side))return warn('Another driver is opening this route. Try again shortly.');
    if(w.registry.get(v)?.freight || w.registry.boxed(v.vin).length)return warn('Unload the trailer before leaving town.');
    if(v.seats.slice(1).some(Boolean)||v.towedBy||v.wheelLoad||v.voyageDock||v.raceLoaner||v.holdKg)
      return warn('Travel solo and unload passengers, cargo or tow equipment first.');
    this.busy.add(side);this.departing.add(pl);
    const route=this.data.links[side];
    const entry={side:opposite(side),kind};
    const rng=new Rng(w.seed ^ Math.imul(sides.indexOf(side)+1,0xabc312));
    let seed=route?.seed;
    // Select a seed whose natural entry matches. Pasting the number into
    // Custom Seed must reproduce the same border without a hidden override.
    const region=w.settings.landscape.generation?.region;
    let attempts=0;
    if(seed===undefined)do{
      if(++attempts>2048){
        this.busy.delete(side);this.departing.delete(pl);
        return warn('No matching route found.');
      }
      seed=rng.int(2000,0x7fffffff);
    }
      while(seed===w.seed || terrain(seed,region)[sides.indexOf(entry.side)]!==kind);
    const landscape={...w.settings.landscape,generation:generationFor(seed,{},region)};
    const {vin,type,color,hp,fuel,dents,parts,mods,radio,body:b}=v;
    const reg=w.registry.get(v);
    const ride={vin,type,color,hp,fuel,dents:[...dents],parts:{...parts},mods,radio,owner:reg?.owner,reported:reg?.reported,disguised:reg?.disguised,
      hangar:!!reg?.hangar,garage:pl.garageCar===v.id,altitude:b.alt+(v.spec.movement==='rotor'?w.statics.flightFloor(b.x,b.y):0),speed:Math.hypot(b.vx,b.vy)};
    v.crossing=true;
    let code:string|undefined;
    try{
      code=await conn.cross({arrival:{clock:{day:w.calendarDay,minutes:w.gameMinutes,fresh:!route,
        sky:{from:w.weather.from,to:w.weather.to,t:w.weather.t,remaining:Math.max(0,w.weather.until-w.time)}},key:pl.ownerKey,from:{code:this.room.code,seed:w.seed},...entry,ride},route,
        settings:{...w.settings,landscape},mode:this.room.rounds.mode.id});
      if(!code)return warn('Could not open that route. Your vehicle is still here.');
      this.data.links[side]={code,seed};
      if(reg)delete reg.hangar;
      if(pl.garageCar===v.id)pl.garageCar=0;
      removeVehicle(w,v);
      this.offers.delete(pl);
      await this.room.saveCrossing();
      this.routes();
      pl.send({t:'travel',code});
    }catch(err){
      console.error('Border crossing failed',err);
      warn(code?'Vehicle waiting in '+code+'. Rejoin there.':'Travel unavailable. Try again shortly.');
    }finally{
      this.busy.delete(side);v.crossing=false;
      if(!code)this.departing.delete(pl);
    }
  }
}
