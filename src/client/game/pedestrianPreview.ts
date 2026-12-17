import { angleDiff } from '../../shared/math';
import { untouchable } from '../../shared/kids';
import { PEDS, type VehicleSpec } from '../../shared/packs';
import { EK, PF, REVIVE_SLOT } from '../../shared/protocol';
import { roadBody } from '../../shared/sim/launch';
import { stepThrown, sweepPed, throwPed } from '../../shared/sim/pedImpact';
import { newBody, PED_RADIUS, type Body } from '../../shared/sim/physics';
import type { StaticWorld } from '../../shared/world/collision';
import type { EntityStore, ViewEntity } from '../net/entities';
import type { OwnState } from '../render/worldView';

// A visual prediction only. No changes to the server's health, hit credit,
// input history, raw snapshot samples or the obstacles used by a replay.
export class PedestrianPreview {
  private last?: OwnState;
  private active = new Map<ViewEntity,{body:Body; age:number}>();

  frame(store:EntityStore,world:StaticWorld,own:OwnState|null,s:VehicleSpec|undefined,
      dt:number,lag:number,friendlyFire:boolean) {
    const prev = this.last;
    this.last = own?.driving ? own : undefined;
    for (const [e,f] of this.active) {
      f.age += dt;
      const t = Math.min(1,Math.max(0,(f.age-lag)/Math.max(.32,lag*2)));
      const blend = t*t*(3-2*t);
      if (blend===1 || store.all.get(e.id)!==e || e.data[8] || e.data[6] & (PF.jump|PF.stretcher)) {
        e.preview=undefined;
        this.active.delete(e);
        continue;
      }
      stepThrown(f.body,dt,world);
      const b=f.body, shown=e.preview!;
      shown.x=b.x+(e.x-b.x)*blend; shown.y=b.y+(e.y-b.y)*blend;
      shown.alt=b.alt+(e.alt-b.alt)*blend;
      shown.vx=b.vx; shown.vy=b.vy;
      shown.tumble=e.data[REVIVE_SLOT]<-5000 && blend>.5 ? (e.data[REVIVE_SLOT]+10000)/100 : b.tumble??0;
    }
    if (!prev || !own?.driving || prev.vid!==own.vid || !s || !roadBody(s)) return;
    const dx=own.x-prev.x,dy=own.y-prev.y,speed=Math.hypot(prev.vx,prev.vy);
    if (speed<=5 || Math.hypot(dx,dy)>speed*dt+1) return;
    const step={x:prev.x,y:prev.y,dx,dy,angle:prev.angle,turn:angleDiff(prev.angle,own.angle),vx:prev.vx,vy:prev.vy};
    const reach=(s.length+s.width)/2+PED_RADIUS+Math.hypot(dx,dy);
    for (const e of store.all.values()) {
      if (e.kind!==EK.Ped || e.id===own.pid || e.preview || e.data[8] ||
          Math.abs(e.x-own.x)>reach || Math.abs(e.y-own.y)>reach) continue;
      const flags=e.data[6], ped=PEDS[e.data[2]];
      if (!ped || ped.rover || untouchable(ped) || flags & (PF.down|PF.dead|PF.jump|PF.stretcher) ||
          (flags & PF.player && !friendlyFire)) continue;
      const hit=sweepPed(step,s.length/2,s.width/2,{x:e.x,y:e.y,r:PED_RADIUS});
      if (!hit || (flags & PF.player && -hit.nx*step.vx-hit.ny*step.vy<=7)) continue;
      const z=world.groundAt(own.x,own.y)+own.alt, foot=world.groundAt(e.x,e.y)+e.alt;
      if (foot>=z+s.height || foot+1.8<=z) continue;
      const body=newBody(e.x,e.y);
      body.vx=e.vx; body.vy=e.vy; body.alt=e.alt;
      throwPed(body,s,hit.vx,hit.vy,-hit.nx,-hit.ny);
      const age=dt*hit.remaining;
      if (age>0) stepThrown(body,age,world);
      e.preview={...body};
      this.active.set(e,{body,age});
    }
  }
}
