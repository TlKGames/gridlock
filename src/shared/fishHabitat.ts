import { surge } from './world/flood';
import { community, preference, type Tackle } from './fishing';
import type { Region } from './regions';
import { bedNoise, vegetation } from './world/aquaticHabitat';
import { depthAt, seaFloor } from './world/bathymetry';
import { MEAN_SEA, seaHeight, TIDE_RANGE } from './world/coastHeight';
import type { CityMap } from './world/city';
import { WATER, riverShare, waterAt, type WaterKind } from './world/waterways';

export const coverNames = {grass:'Grass beds', rock:'Rocky bottom', ledge:'Drop-offs', seam:'Current seams', open:'Open water'};
type Cover = keyof typeof coverNames;
export interface Reading {
  deep?:boolean;
  cover: Cover;
  flow: number;
  feet: number;
  temp: number;
  river: number;
}
export const flowName = (flow:number) => flow < .16 ? 'Still' : flow < .38 ? 'Slow' : flow < .62 ? 'Moderate' : 'Fast';

// Gameplay preferences. Flow uses the waterway scale, speed is the retrieve
// multiplier on a standard spinning reel. Keep IDs independent of book order.
const profiles:Record<string,[Cover,number,number]> = {
  yellow_perch:['grass',.16,.7], channel_cat:['ledge',.29,.5], sea_trout:['grass',.24,1],
  red_drum:['seam',.34,1], largemouth:['grass',.12,.8], bluegill:['grass',.08,.5],
  smallmouth:['rock',.47,1], rainbow:['seam',.6,1], brook:['rock',.56,.8],
  walleye:['ledge',.23,.6], pike:['grass',.14,1.2], crappie:['grass',.09,.5],
  striper:['seam',.52,1.3], fluke:['ledge',.25,.5], snook:['seam',.42,1],
  surfperch:['open',.3,.8], lingcod:['rock',.3,.65], bluefish:['open',.37,1.4],
  gar:['grass',.1,.6], carp:['ledge',.1,.5], white_perch:['seam',.35,.7],
  yellowfin:['open',.24,1.35], mahi:['open',.18,1.45],
  albacore:['open',.22,1.3], bluefin:['open',.2,.85],
  mullet:['open',.18,.6], starry:['ledge',.24,.5],
};
export function habitatProfile(id:string){
  const [cover,flow,speed]=profiles[id]??['open',.25,1];
  return {cover,flow,speed};
}

// Sample the same half-meter lattice used by Submerged. A rising tide
// changes the sounding and current, never the placement of rooted plants.
export function readSite(map:CityMap,region:Region,kind:WaterKind,x:number,y:number,level?:number){
  const tideOffset=((level??(seaHeight(map.city)-surge(map.city)))-MEAN_SEA)/TIDE_RANGE;
  const tide=Math.sqrt(Math.max(0,1-tideOffset*tideOffset));
  const river=riverShare(map,x,y,kind,level), coastal=kind==='river'||kind==='ocean';
  const depth=depthAt(map,x,y,level),seed=map.city.seed;
  const u=Math.round(x*2)/2,v=Math.round(y*2)/2;
  let grass=0,rock=0,relief=0;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const a=u+i*.5,b=v+j*.5;
    if(waterAt(map,a,b,level)!==kind || (coastal && (map.marinaHeight(a,b,level)!==undefined||!map.isWater(a,b,level))))continue;
    const h=coastal?MEAN_SEA-seaFloor(map,a,b,kind,level):depthAt(map,a,b,level);
    if(h<.31||h>4.3)continue;
    if(vegetation(kind,h,a,b,seed,region))grass++;
    else if(h>(coastal?.68:.32)&&bedNoise(seed+83,a,b)>.93)rock++;
  }
  for(const [dx,dy] of [[2,0],[-2,0],[0,2],[0,-2]]){
    if(waterAt(map,x+dx,y+dy,level)===kind)relief=Math.max(relief,Math.abs(depth-depthAt(map,x+dx,y+dy,level)));
  }
  const mix=coastal?4*river*(1-river):0;
  const seam=mix>.45 || (kind==='river'||kind==='creek')&&relief>.38;
  // Keep strong estuary mixing distinct from a steep bank upstream.
  const ledge=relief>.65 && mix<=.45;
  const cover:Cover=grass>=2?'grass':rock?'rock':ledge?'ledge':seam?'seam':grass?'grass':'open';
  const base=coastal?river*WATER.river.flow+(1-river)*WATER.ocean.flow:WATER[kind].flow;
  const flow=Math.min(1,base*(coastal?.77+.46*tide:1)*(1-.055*grass)+mix*.16);
  return {river,cover,flow:Math.round(flow*100)/100,depth};
}
export function readWater(map:CityMap,region:Region,kind:WaterKind,x:number,y:number,baseTemp:number,minutes:number):Reading {
  const {river,cover,flow,depth}=readSite(map,region,kind,x,y);
  const sun=Math.cos((minutes-900)*Math.PI/720);
  const temp=Math.max(34,Math.round(baseTemp+sun*3/(1+depth)-Math.min(7,Math.max(0,depth-2)*.7)));
  return {river,cover,flow,feet:Math.max(1,Math.round(depth*3.28084)),temp};
}

export function hookDepth(t:Tackle,feet:number,spoon:number){
  return Math.min(feet,t.rig===1?feet:t.rig===2?spoon:t.depth??3);
}
export function spoonDepth(depth:number,dt:number,speed:number,lift:boolean,flow:number,feet:number){
  const rise=speed*(1.3+flow)+(lift?3:0);
  return Math.min(feet,Math.max(.3,depth+dt*(1.65-rise)));
}
export function affinity(id:string,r:Pick<Reading,'cover'|'flow'>){
  const p=habitatProfile(id);
  return (p.cover===r.cover?1.85:.83)*Math.max(.35,1.15-Math.abs(p.flow-r.flow)*1.5);
}
export function feeding(region:Region,kind:WaterKind,r:Reading,t:Tackle,hour:number,cloudy:boolean,hook:number,speed:number,lift:boolean){
  return community(region,kind,r.river,r.deep).map(({f,weight})=>{
    const p=habitatProfile(f.id);
    const action=t.rig===2?Math.max(.28,1.2-Math.abs(speed-p.speed))*(lift?(f.run==='dive'?.64:1.2):1):1;
    return {f,weight:weight*affinity(f.id,r)*action*preference(f,t,r.temp,hour,cloudy,r.feet,hook)};
  });
}
