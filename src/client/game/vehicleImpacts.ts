import { angleDiff, lerp, lerpAngle } from '../../shared/math';
import { VEHICLES, type VehicleSpec } from '../../shared/packs';
import { EK, FX, VF } from '../../shared/protocol';
import { materialOf } from '../../shared/materials';
import { crashDamage, damageSide, dentLevel } from '../../shared/sim/crash';
import { copyBody, DT, emptyControls, stepVehicle, type Body } from '../../shared/sim/physics';
import type { StaticWorld } from '../../shared/world/collision';
import type { EntityStore, ViewEntity } from '../net/entities';
import { jolt, type Ride } from '../render/vehicleRide';

export type Displacement = {dx:number;dy:number;da:number;vx:number;vy:number};
export interface Contact {
  own:number; target:number; hull?:number; car:Body; other:Body; spec:VehicleSpec;
  nx:number; ny:number; impact:number; ownDx:number; ownDy:number; dx:number; dy:number; time:number;
}
interface Track {
  e:ViewEntity; start:number; spec:VehicleSpec; before:Body; after:Body; tick:number;
  driver:boolean; rawAlt:number;
}
const coast=emptyControls();

// One short forecast per struck vehicle. Sample the shared physics at 30 Hz
// even on high refresh displays. Only the server changes health or parts.
export class VehicleImpacts {
  private tracks=new Map<number,Track>();
  private dents=new Map<ViewEntity,number>();
  private sounds=new Map<string,number>();

  constructor(private store:EntityStore, private world:StaticWorld,
      private ride:(id:number)=>Ride|undefined, private spark:(x:number,y:number)=>void,
      private protectedCar:(id:number)=>boolean=()=>false) {}

  hit(h:Contact) {
    const target=this.store.all.get(h.target), own=this.store.all.get(h.own);
    if (!target || target.kind!==EK.Veh) return;
    const spec=VEHICLES[target.data[2]];
    if (!spec) return;
    const {other,car,nx,ny,time,impact}=h;
    this.tracks.set(h.target,{e:target,start:time,spec,before:{...other},after:{...other},tick:0,
      rawAlt:target.alt,driver:!!(target.data[7]&VF.driven)});
    const protectedHit=this.protectedCar(h.target);
    const panel=(e:ViewEntity,s:VehicleSpec,opp:VehicleSpec,b:Body,sign:number) => {
      const side=damageSide(s,b.angle,sign*nx,sign*ny);
      const shift=2+side*2;
      const previous=((e.data[10]??0)>>shift)&3;
      const amount=crashDamage(impact,s,opp)*(sign<0 ? h.hull??1 : 1);
      const level=protectedHit || (e.data[7]&VF.wreck) ? 0 :
        dentLevel(amount+s.hp*[0,.06,.18,.35][previous],s.hp);
      if (level>previous && materialOf(s).dents) {
        const bits=e.contactDamage??0;
        e.contactDamage=(bits&~(3<<shift)) | (Math.max(level,(bits>>shift)&3)<<shift);
        this.dents.set(e,time);
      }
      const r=this.ride(e.id);
      if (r) {
        const c=Math.cos(b.angle), sn=Math.sin(b.angle);
        const dx=sign>0?h.dx:h.ownDx, dy=sign>0?h.dy:h.ownDy;
        const speed=Math.hypot(dx,dy), scale=Math.min(.18,2/Math.max(.1,speed));
        jolt(r,Math.min(.3,speed*.018),scale*(dx*c+dy*sn),scale*(dy*c-dx*sn));
      }
    };
    panel(target,spec,h.spec,other,1);
    if (own) panel(own,h.spec,spec,car,-1);
    if (impact>8 && materialOf(spec).dents && materialOf(h.spec).dents) {
      this.spark((car.x+other.x)/2,(car.y+other.y)/2);
      this.sounds.set(pair(h.own,h.target),time);
    }
  }

  withoutEchoes(events:number[][]) {
    if (!events.length || !this.sounds.size) return events;
    const now=performance.now();
    return events.filter(e=>!this.echo(e,now));
  }

  // Consume only the matching server echo, never another nearby crash.
  echo(event:number[], now:number) {
    if (event[0]!==FX.Spark || event.length<5) return false;
    const key=pair(event[3],event[4]),when=this.sounds.get(key);
    return when!==undefined && this.sounds.delete(key) && now-when<600;
  }

  project(now:number,lag:number,out:Map<number,Displacement>,prior?:Map<number,Displacement>) {
    if (!this.tracks.size && !this.dents.size && !this.sounds.size) return;
    for (const [e,time] of this.dents) if (now-time>1000*(lag+.14)) {
      e.contactDamage=undefined;
      this.dents.delete(e);
    }
    for (const [key,time] of this.sounds) if (now-time>600) this.sounds.delete(key);
    for (const [id,f] of this.tracks) {
      const age=Math.max(0,(now-f.start)/1000), e=f.e;
      const t=Math.max(0,(age-lag)/.34);
      if (t>=1 || this.store.all.get(id)!==e) {
        e.contactRoll=e.contactPitch=undefined;
        this.tracks.delete(id);
        continue;
      }
      const a=f.before,b=f.after;
      while (f.tick*DT<age) {
        copyBody(a,b);
        stepVehicle(b,f.spec,coast,DT,this.world,f.driver);
        f.tick++;
      }
      const u=f.tick ? 1+age/DT-f.tick : 0;
      const weight=1-t*t*(3-2*t);
      // Correct toward an absolute pose. A packet that already contains
      // the impulse must not add another displacement on top of it.
      const old=prior?.get(id);
      const dx=lerp(a.x,b.x,u)-e.x+(old?.dx??0), dy=lerp(a.y,b.y,u)-e.y+(old?.dy??0);
      if (dx*dx+dy*dy>400) {
        this.tracks.delete(id); e.contactRoll=e.contactPitch=undefined; continue;
      }
      const da=angleDiff(e.angle-(old?.da??0),lerpAngle(a.angle,b.angle,u));
      const roll=e.data[7]&VF.rolling ? e.data[16] : 0;
      const pitch=e.data[7]&VF.flight ? e.data[15] : 0;
      e.contactRoll=lerpAngle(roll,lerpAngle(a.roll??0,b.roll??0,u),weight);
      e.contactPitch=a.flight!==undefined || b.flight!==undefined ? lerp(pitch,lerp(a.pitch??0,b.pitch??0,u),weight) : undefined;
      if (!prior) f.rawAlt=e.alt;
      e.alt=lerp(f.rawAlt,lerp(a.alt,b.alt,u),weight);
      out.set(id,{dx:dx*weight,dy:dy*weight,da:da*weight,
        vx:(lerp(a.vx,b.vx,u)-e.vx)*weight,vy:(lerp(a.vy,b.vy,u)-e.vy)*weight});
    }
  }
}
const pair=(a:number,b:number)=>a<b ? a+':'+b : b+':'+a;
