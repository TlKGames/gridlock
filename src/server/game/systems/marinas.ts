import { crewKg } from './boatLoad';
import { VEHICLES,vehicleIndex } from '../../../shared/packs';
import { newBody } from '../../../shared/sim/physics';
import { afloat } from '../../../shared/sim/boat';
import { at, LANE, launchAt, RUN, slipAt, type Marina } from '../../../shared/world/marinas';
import type { Ped, Player, Vehicle } from '../entities';
import { seatPed,spawnVehicle } from '../factory';
import type { World } from '../world';

// A shared ramp has one public skiff in circulation at a time. Use the
// live world here, including boats launched earlier in this same tick.
const launches=new WeakMap<Marina,{id:number;ready:number}>();
export function launchSkiff(w:World,pl:Player,p:Ped){
  const m=launchAt(w.map,p.body.x,p.body.y);
  if(!m||p.body.alt>.3||p.vehicle)return false;
  const last=launches.get(m);
  if(last&&(w.time<last.ready||w.vehicles.has(last.id))){
    w.notify('info','This ramp’s skiff is out. Try the slips beside the ramp.',pl);
    return true;
  }
  const type=vehicleIndex('skiff'),spec=VEHICLES[type];
  const {x,y}=at(m,LANE,RUN+spec.length/2+.6),angle=Math.atan2(m.ny,m.nx);
  const origin=newBody(x,y,angle);
  origin.payload=crewKg(pl);
  const busy=()=>{w.notify('info','Launch lane occupied. Wait for it to clear.',pl);return true;};
  if(!afloat(origin,spec,w.statics))return busy();
  for(const v of w.vehicles.values()){
    if(Math.hypot(x-v.body.x,y-v.body.y)<(spec.length+Math.hypot(v.spec.width,v.spec.length))/2+.6)return busy();
  }
  for(const other of w.peds.values()){
    if(other!==p&&!other.vehicle&&Math.hypot(x-other.body.x,y-other.body.y)<spec.length/2+1)return busy();
  }
  const v=spawnVehicle(w,type,x,y,angle);
  launches.set(m,{id:v.id,ready:w.time+150});
  seatPed(w,p,v,0);
  w.notify('info','Skiff launched. Stop inside a slip and get out to tie up.',pl);
  return true;
}


export function tieUp(w:World,v:Vehicle,pl:Player){
  const b=v.body;
  if(v.seats[0]||!slipAt(w.map,b.x,b.y)||!afloat(b,v.spec,w.statics))return;
  v.tie={x:b.x,y:b.y,angle:b.angle};
  b.vx=b.vy=b.av=0;
  w.notify('info','Tied up. Board to cast off.',pl);
}
export function holdLines(v:Vehicle){
  const anchor=v.tie;
  if(!anchor)return false;
  if(v.wrecked||v.seats[0]||Math.hypot(v.body.x-anchor.x,v.body.y-anchor.y)>1){
    v.tie=undefined;return false;
  }
  Object.assign(v.body,anchor,{vx:0,vy:0,av:0});
  return true;
}
