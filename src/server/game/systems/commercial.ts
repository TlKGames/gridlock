import { catchKg, crewKg, weighBoat } from './boatLoad';
import { atYard, BOATS, METHODS, range, yard, type FleetCommand, type FleetView, type Point } from '../../../shared/commercial';
import { buyerAt } from '../../../shared/fishing';
import { vehicleIndex, VEHICLES } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { boxesOverlap } from '../../../shared/sim/dynamic';
import { afloat } from '../../../shared/sim/boat';
import { newBody } from '../../../shared/sim/physics';
import { DOCK_DEPTH } from '../../../shared/world/moorings';
import { uuid } from '../determinism';
import type { Player, Vehicle } from '../entities';
import { removeVehicle, seatPed, spawnVehicle, unseatPed } from '../factory';
import type { World } from '../world';
import type { Crews } from './crews';
import { payCashFirst } from './economy';
import { inHours } from './fishMarket';

interface SetGear extends Point { tag:string; index:number; ready:number; quantity:number }
interface Lot { index:number; quantity:number; hands:string[] }
export interface FishingBoat {
  vin:string; boat:number; gear:SetGear[]; lots:Lot[]; ticket?:string; cleared?:string;
}
const compass=(from:Point,to:Point)=>['E','SE','S','SW','W','NW','N','NE'][(Math.round(Math.atan2(to.y-from.y,to.x-from.x)*4/Math.PI)+8)%8];
const units=(f?:FishingBoat)=>f?.lots.reduce((n,l)=>n+l.quantity,0) ?? 0;

// A lot keeps the hauling crew even after an invitation expires or a player
// disconnects. Allocate whole dollars and leave the remainder with the skipper.
export function settlement(f:FishingBoat,key:string) {
  const shares=new Map<string,number>();
  for (const lot of f.lots) {
    const value=lot.quantity*METHODS[lot.index].rate, share=Math.floor(value/(1+lot.hands.length));
    for (const k of lot.hands) shares.set(k,(shares.get(k)??0)+share);
    shares.set(key,(shares.get(key)??0)+value-share*lot.hands.length);
  }
  return shares;
}

export class Commercial {
  // The room profile holds the title, tags and manifest. A hull is a live
  // representation only. Restarting the room returns it to its berth.
  private live=new Map<string,number>();
  constructor(private w:World,private crews:Crews,private save:(p:Player)=>void,
    private defer:(key:string,amount:number)=>void,private busy:(p:Player)=>boolean) {}

  private active(pl:Player) {
    const id=this.live.get(pl.ownerKey);
    return id ? this.w.vehicles.get(id) : undefined;
  }

  private dock(v:Vehicle) {
    const w=this.w, berth=yard(w.city)!.berths[0];
    for (const id of [...v.seats]) {
      const p=w.peds.get(id);
      if (!p) continue;
      unseatPed(w,p,false);
      Object.assign(p.body,newBody(berth.x-berth.nx,berth.y-berth.ny));
      if (p.player) w.notify('info','The fishing boat returned to the pier.',p.player);
    }
    removeVehicle(w,v);
    this.live.delete(v.skipper!);
  }

  leave(pl:Player) {
    const v=this.active(pl);
    if (v) this.dock(v);
    this.live.delete(pl.ownerKey);
  }

  handle(pl:Player,msg:FleetCommand) {
    const w=this.w, p=w.peds.get(pl.pid), port=yard(w.city);
    const send=(view:FleetView|null)=>pl.send({t:'fleet',view} satisfies S2C);
    if (!port || !p || p.dead || p.down || p.move || p.body.alt>.2 || pl.jailed || pl.gone ||
        pl.mode!==Mode.Foot || w.players.get(pl.id)!==pl) return send(null);
    const onboard=w.vehicles.get(p.vehicle);
    const online=(key:string)=>[...w.players.values()].find(o=>o.ownerKey===key);
    const owner=onboard?.skipper ? online(onboard.skipper) : pl;
    if (!owner) return send(null);
    const guest=owner!==pl && !this.crews.together(owner,pl);
    const v=this.active(owner), b=onboard?.body ?? p.body;
    const market=!p.vehicle && buyerAt(w.map,b.x,b.y);
    const location=p.vehicle ? (onboard && v===onboard && !v.wrecked && v.burning<0 ? 'aboard' : null)
      : atYard(w.city,b.x,b.y) ? 'yard' : market ? 'market' : null;
    if (!location) return send(null);
    const trading=!!market && inHours(w.gameMinutes/60%24,[market.spec.open,market.spec.rush]);
    const now=w.gameDay*1440+w.gameMinutes;
    const crew=v ? this.crews.mates(owner).filter(o=>v.seats.includes(o.pid) && !o.gone) : [];
    const home=port.berths.reduce((a,m)=>range(b,a)<range(b,m)?a:m);
    const reply=(note='')=>{
      const f=guest?undefined:owner.fleet, shares=f ? settlement(f,owner.ownerKey) : new Map<string,number>();
      send({location,note,guest,home:{x:home.x,y:home.y},boat:f?.boat,active:!!this.active(owner),skipper:owner===pl,
        count:units(f),gross:[...shares.values()].reduce((n,k)=>n+k,0),share:shares.get(pl.ownerKey)??0,
        cleared:!!f?.ticket && f.cleared===f.ticket,trading,crew:crew.length,ticket:f?.ticket,
        distance:Math.ceil(range(b,home)),bearing:compass(b,home),
        gear:f?.gear.map(g=>({x:g.x,y:g.y,index:g.index,tag:g.tag,minutes:Math.max(0,Math.ceil(g.ready-now)),
          distance:Math.ceil(range(b,g)),bearing:compass(b,g)}))??[],
        quantities:METHODS.map((_,i)=>f?.lots.reduce((n,l)=>n+(l.index===i?l.quantity:0),0)??0)});
    };
    const changed=(note:string)=>{this.save(owner);reply(note);};
    if (guest || msg.op==='open') return reply();
    if (this.busy(owner)) return reply('Wait for the pending payment to finish.');
    const f=owner.fleet, index=msg.index??-1;
    if (location==='yard' && msg.op==='buy' && Number.isInteger(index) && BOATS[index]) {
      if (v || (f && (f.gear.length || f.lots.length || index<=f.boat))) return reply('Clear the hold and retrieve all gear before upgrading.');
      const price=BOATS[index].price-(f?BOATS[f.boat].price:0);
      if (!payCashFirst(pl,price)) return reply('Not enough money.');
      owner.fleet={vin:uuid(),boat:index,gear:[],lots:[]};
      return changed('Boat registered and moored at Herring Quay.');
    }
    if (!f) return reply('Buy a boat at the Boatyard first.');
    const spec=BOATS[f.boat];
    if (location==='yard' && msg.op==='launch' && !v) {
      const type=vehicleIndex(spec.model), hull=VEHICLES[type];
      if (!hull) return reply('Boat unavailable.');
      for (const m of port.berths) {
        const off=DOCK_DEPTH+hull.width/2+.5;
        const at=newBody(m.x+m.nx*off,m.y+m.ny*off,m.angle);
        at.payload=crewKg(pl)+catchKg(units(f));
        if (!afloat(at,hull,w.statics) || [...w.vehicles.values()].some(o=>o.spec.movement==='boat' &&
          boxesOverlap({...at,hl:hull.length/2+.5,hw:hull.width/2+.5},
            {...o.body,hl:o.spec.length/2,hw:o.spec.width/2}))) continue;
        const boat=spawnVehicle(w,type,at.x,at.y,at.angle,0,{publicService:true,vin:f.vin});
        boat.holdKg=catchKg(units(f));
        boat.skipper=pl.ownerKey;
        boat.persistent=true;
        this.live.set(pl.ownerKey,boat.id);
        seatPed(w,p,boat,0);
        return send(null);
      }
      return reply('Both slips are blocked. Try again when clear.');
    }
    if (location==='yard' && msg.op==='recall' && v) {
      if (v.seats.some(Boolean)) return reply('Everyone must step off before recall.');
      this.dock(v);
      return changed('Boat moored. Gear remains at sea.');
    }
    if (location==='aboard' && v) {
      if (Math.hypot(b.vx,b.vy)>2) return reply('Slow to a crawl first.');
      if (msg.op==='moor' && owner===pl) {
        if (range(b,home)>18) return reply('Return within 18 m of the home slip.');
        this.dock(v);
        this.save(owner);
        return send(null);
      }
      if (msg.op==='set' && Number.isInteger(index) && METHODS[index]) {
        const m=METHODS[index], s=w.map.shore;
        if (Math.max(s.lo-b.x,s.lo-b.y,b.x-s.hiX,b.y-s.hiY)<60 || !afloat(b,v.spec,w.statics))
          return reply('Warden · Protected water. Set gear at least 60 m offshore.');
        if (f.gear.some(g=>g.index===index)) return reply('That gear is already out.');
        if (units(f)+f.gear.reduce((n,g)=>n+METHODS[g.index].max,0)+m.max>spec.capacity)
          return reply('Insufficient hold space for a full haul.');
        // Roll once. No per-tick work, timers or off-screen entities.
        f.gear.push({index,tag:uuid(),x:b.x,y:b.y,ready:now+m.minutes,quantity:m.min+Math.floor(w.rng.next()*(m.max-m.min+1))});
        return changed(m.name+' set. Come back in '+m.minutes+' game minutes.');
      }
      if (msg.op==='haul') {
        const g=f.gear.find(g=>g.tag===msg.tag);
        if (!g || range(g,b)>12) return reply('Get within 12 m of your gear.');
        if (now<g.ready) return reply('The gear needs more time.');
        f.gear.splice(f.gear.indexOf(g),1);
        f.lots.push({index:g.index,quantity:g.quantity,hands:crew.map(o=>o.ownerKey)});
        v.holdKg=catchKg(units(f));
        weighBoat(w,v);
        f.ticket=uuid();
        delete f.cleared;
        return changed('Hauled '+g.quantity+' '+METHODS[g.index].catch+'. Return to the Boatyard for inspection.');
      }
    }
    if (location==='yard' && msg.op==='inspect' && !v && f.ticket && units(f)>0 && units(f)<=spec.capacity) {
      f.cleared=f.ticket;
      return changed('Warden · Tags and landing limit verified. Sell at the Fish Market from 4 AM to 8 AM.');
    }
    if (location==='market' && msg.op==='sell') {
      if (!trading || v || !f.ticket || msg.tag!==f.ticket || f.cleared!==f.ticket) return reply('Open hours, a moored boat and current Boatyard clearance are required.');
      const shares=settlement(f,pl.ownerKey);
      if ([...shares.keys()].some(key=>{const o=online(key);return o && this.busy(o);})) return reply('A crew payment is pending. Try again.');
      f.lots=[];
      delete f.ticket;
      delete f.cleared;
      for (const [key,amount] of shares) {
        const o=online(key);
        if (!o) {this.defer(key,amount);continue;}
        w.earn(o,amount);
        this.save(o);
        w.notify('money','Fishing share +$'+amount,o);
      }
      return reply('Sale settled. Your share +$'+shares.get(pl.ownerKey)+'.');
    }
    reply('Refresh to check your boat and gear.');
  }
}
