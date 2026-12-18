import type { Reading } from './fishHabitat';
import type { CityMap } from './world/city';
import type { StaticWorld } from './world/collision';
import { markets, type Market } from './world/fishMarket';
import { LEVEL_BAND } from './world/levels';

import { waterAt, type WaterKind } from './world/waterways';
import { FISH, RODS, LINES, REELS, BAITS, RIGS } from './fishSpecies';
import { REGIONS, type Region } from './regions';
export { FISH, RODS, LINES, REELS, BAITS, RIGS };
export interface Tackle { rod:number; line:number; bait:number; reel?:number; rig?:number; depth?:number }
export interface Catch {
  cover?:Reading['cover']; flow?:number; hookFeet?:number;
  id:string; species:number; inches:number; pounds:number; price:number; day:number; sold?:boolean;
  released?:boolean; minute?:number; feet?:number; temp?:number; weather?:string; setup?:Tackle;
  record?:boolean; rare?:boolean; region?:Region; kind?:WaterKind;
}
export interface FishingBook { entries:Catch[]; tackle:Tackle; setups?:Record<number,Tackle> }
export interface FishCommand {
  t:'fish'; op:'holder'|'board'|'setup'|'saveRig'|'open'|'cast'|'control'|'keep'|'release'|'sell'|'close'|'log';
  regional?:boolean; slot?:number; metric?:import('./fishingLog').Ranking; species?:number;
  tackle?:Tackle; id?:string; page?:number; aim?:number; power?:number;
  speed?:number; wind?:boolean; lift?:boolean; drag?:number;
}
export interface StrikeView {species?:number; jump:boolean; length:number; color:number}
export interface HolderPose {
  surface?:number;
  pid:number; slot:number; rod:number; rig:number; x:number; y:number; height:number;
  angle:number; distance:number; bite:boolean; boat?:number;
}
export interface LineState {
  hookFeet?:number; cover?:Reading['cover']; flow?:number; terminal?:Tackle;
  resume?:{rig:number;speed:number};
  strike?:StrikeView;
  phase:'waiting'|'bite'|'fight'|'landed'; angle:number; distance:number; tension:number;
  feet:number; energy:number; drag:number; running:boolean; fish?:Catch;
}
export interface AnglerPose {
  surface?:number;
  bite?:boolean; rig?:number; idle?:boolean;
  strike?:StrikeView;
  pid:number; angle:number; distance:number; tension:number; lift:boolean; wind:boolean; rod:number;
}
export interface FishView {
  reading?:Reading; tide?:string;
  rods?:{uid:number;model:number}[];
  available?:Record<string,number>; configured?:boolean; deployed?:boolean;
  stats?:Record<number,import('./fishingLog').SpeciesStats>;
  setup?:boolean; hand?:number; commercial?:boolean; market?:boolean; hours?:string; river?:number; kind?:WaterKind; region:Region;
  temp:number; bearing:number; stock:Record<string,number>; tackle:Tackle; note:string;
  total:number; page:number; entries:Catch[]; best:Catch[]; carried:Catch[];
}
export function inventoryFor(t:Tackle) {
  return [RODS[t.rod],LINES[t.line],REELS[t.reel??0],RIGS[t.rig??0],BAITS[t.bait]];
}
export function habitat(region:Region,kind:WaterKind) {
  // Inland-region islands have a freshwater coastline.
  return kind==='ocean' && ['greatLakes','mountains','southwest','plains'].includes(region)?'lake':kind;
}
export function speciesHere(region:Region,kind:WaterKind,deep=false) {
  const habitatKind=habitat(region,kind);
  return FISH.filter(f=>f.pelagic===deep && f.waters.includes(habitatKind) && (!f.regions.length || f.regions.includes(region)));
}
// Relative availability, separate from feeding preferences. Estuary residents
// peak in mixed water. Marine specialists stay offshore of the fresh plume.
export function community(region:Region,kind:WaterKind,river=kind==='river'?1:0,deep=false){
  if(deep)return speciesHere(region,kind,true).map(f=>({f,weight:1}));
  const inland=habitat(region,'ocean')==='lake';
  const single=kind!=='river' && kind!=='ocean';
  const fresh=speciesHere(region,single?kind:'river'),outer=speciesHere(region,'ocean');
  return FISH.map(f=>{
    const a=fresh.includes(f),b=outer.includes(f);
    let weight=0;
    if(single)weight=a?1:0;
    else if(inland)weight=(a?river:0)+(b?1-river:0);
    else if(a&&b)weight=.2+4*river*(1-river);
    else if(a)weight=Math.max(0,(river-.53)/.47)**2;
    else if(b){
      const tolerant=['red_drum','sea_trout','snook','fluke'].includes(f.id);
      weight=tolerant?Math.min(1,Math.max(0,(.93-river)/.47)):Math.max(0,1-river/.44)**2;
    }
    return {f,weight};
  }).filter(o=>o.weight>0);
}
export function temperature(region:Region,kind:WaterKind,month:number) {
  const climate=REGIONS[region];
  const winter=(1+Math.cos((month-1)*Math.PI/6))/2;
  return Math.max(34,Math.round(climate.summer-winter*(climate.cold?33:16)+(kind==='pond'?4:kind==='creek'?-9:0)));
}
export function preference(f:typeof FISH[number],t:Tackle,temp:number,hour:number,cloudy:boolean,feet=12,hook?:number) {
  const twilight=(hour>=5&&hour<9)||(hour>=17&&hour<21),night=hour<5||hour>=21;
  const light=f.light==='day'?(night?.28:1):f.light==='night'?(night?1.7:twilight?1:.38):twilight?1.8:cloudy?.94:.56;
  const depth=hook??Math.min(feet,t.rig===1?feet:t.rig===2?5:t.depth??3);
  return (f.food.includes(t.bait)?1:.055)*light*Math.max(.12,1-Math.abs(temp-f.temp)/36)*
    Math.max(.22,1-Math.abs(depth-f.depth)/14)*(f.rare?.16:1);
}
// Radial intersection with the hull footprint, measured from its center.
export function railDistance(spec:{length:number;width:number},relative:number) {
  return Math.min(spec.length*.5/Math.abs(Math.cos(relative)),spec.width*.5/Math.abs(Math.sin(relative)));
}
export const LOG_PAGE = 6;
const sites = new WeakMap<CityMap, Market[]>();
export function fishMarkets(map:CityMap) {
  let list = sites.get(map);
  if (!list) { list=markets(map.city); sites.set(map,list); }
  return list;
}
export function buyerAt(map:CityMap,x:number,y:number) {
  return fishMarkets(map).find(m=>m.stalls.some(s=>
    (x-s.x)*m.front.dx+(y-s.y)*m.front.dy>0 && Math.hypot(x-s.x,y-s.y)<3.5));
}
const rays = Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)]);
export function castAt(map:CityMap,world:StaticWorld,x:number,y:number) {
  if(x>=LEVEL_BAND || map.isWater(x,y))return;
  let best:{x:number;y:number;angle:number;kind:WaterKind}|undefined,score=-1;
  for(const [dx,dy] of rays) {
    if(!map.isWater(x+3*dx,y+3*dy))continue;
    const tx=x+5*dx,ty=y+5*dy,kind=waterAt(map,tx,ty);
    if(!kind)continue;
    // Face the bank head-on when possible, leaving room for a long cast.
    const room=Number(map.isWater(x+dx*2,y+dy*2))+Number(map.isWater(x+dx*10,y+dy*10))
      +Number(map.isWater(tx-dy*3,ty+dx*3))+Number(map.isWater(tx+dy*3,ty-dx*3));
    if(room>score && !world.raycast(x,y,tx,ty,1.8)){
      best={x:tx,y:ty,angle:Math.atan2(dy,dx),kind};
      score=room;
      if(room===4)break;
    }
  }
  return best;
}
// Stop at the far bank or an obstruction. Never cast across a strip of land.
export function castPath(map:CityMap,world:StaticWorld,x:number,y:number,angle:number,reach:number) {
  const dx=Math.cos(angle),dy=Math.sin(angle);
  let end:ReturnType<typeof castAt>,bank=0;
  for(let d=1;d<=reach;d+=.5) {
    const tx=x+d*dx,ty=y+d*dy,kind=waterAt(map,tx,ty);
    if(!kind){if(end || d>4)break;continue;}
    if(world.raycast(x,y,tx,ty,1.8))break;
    if(!bank)bank=d;
    end={x:tx,y:ty,kind,angle};
  }
  return end && Math.hypot(end.x-x,end.y-y)>=bank+1 ? {...end,bank}:undefined;
}
