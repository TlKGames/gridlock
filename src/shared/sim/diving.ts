import { depthAt, SWIM_DEPTH } from '../world/bathymetry';
import type { CityMap } from '../world/city';
import type { Body } from './physics';
import { approach } from '../math';

// Drop is relative to the moving surface. Keep world altitude for roofs,
// vehicles and collision layers. Replace the tuple on each predicted step.
export type Dive = readonly [drop:number, velocity:number, air:number, recovering:boolean];
export const BREATH=25;
export const swimming=(map:CityMap,b:{x:number;y:number;alt:number})=>
  b.alt<=.3 && depthAt(map,b.x,b.y)>=SWIM_DEPTH;

export function stepDive(b:Body,depth:number,down:boolean,up:boolean,dt:number){
  if(depth<SWIM_DEPTH || b.alt>.3){b.dive=undefined;return;}
  if(!b.dive && (!down || up))return;
  let [drop,v,air,recover]=b.dive??[0,0,BREATH,false];
  // Leave clearance below the swimmer's chest and a margin to reach air.
  const limit=Math.min(18,depth-.84);
  if(air<=1+drop/2.2)recover=true;
  const target=recover?-2.45:up?-2:down?1.65:drop<.48?-.9:0;
  v=approach(v,target,dt*(recover?10:7));
  drop=Math.max(0,Math.min(limit,drop+v*dt));
  if(drop===0 || drop===limit)v=0;
  air=drop>.36?Math.max(0,air-dt):Math.min(BREATH,air+dt*5);
  if(recover && drop===0 && air>=BREATH && !down)recover=false;
  b.dive=drop===0 && air===BREATH && !recover?undefined:[drop,v,air,recover];
}
