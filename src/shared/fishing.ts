import type { CityMap } from './world/city';
import type { StaticWorld } from './world/collision';
import { markets, type Market } from './world/fishMarket';
import { LEVEL_BAND } from './world/levels';

export { FISH } from './fishSpecies';
export const RODS = ['Light spinning','Surf rod'];
export const LINES = ['8 lb mono','20 lb braid'];
export const BAITS = ['Worms','Shrimp','Cut bait'];
export interface Tackle { rod:number; line:number; bait:number }
export interface Catch {
  id:string; species:number; inches:number; pounds:number; price:number; day:number; sold?:boolean;
}
export interface FishingBook { entries:Catch[]; tackle:Tackle }
export type FishAction = 'open'|'cast'|'strike'|'reel'|'ease'|'net'|'release'|'sell'|'close'|'log';
export interface FishCommand { t:'fish'; op:FishAction; tackle?:Tackle; id?:string; page?:number }
export interface FishView {
  phase:'ready'|'waiting'|'bite'|'fight'|'net';
  commercial?:boolean; water?:'salt'|'fresh'; market?:boolean; hours?:string;
  tackle:Tackle; note:string; tension?:number; distance?:number; pulling?:boolean;
  total:number; page:number; entries:Catch[]; best:Catch[]; carried:Catch[];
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
const rays = Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
// Look for a contiguous patch of water within casting distance. The ray
// clears the low quay rail but not a building, wall or tall fence.
export function castAt(map:CityMap, world:StaticWorld, x:number,y:number) {
  if (x>=LEVEL_BAND || map.isWater(x,y)) return;
  for (const [dx,dy] of rays) {
    if (!map.isWater(x+4*dx,y+4*dy)) continue;
    const tx=x+6*dx, ty=y+6*dy;
    if (!map.isWater(tx,ty) || world.raycast(x,y,tx,ty,1.8)) continue;
    const s=map.shore;
    return {x:tx,y:ty, water:tx<s.lo || tx>s.hiX || ty<s.lo || ty>s.hiY ? 'salt' as const : 'fresh' as const};
  }
}
