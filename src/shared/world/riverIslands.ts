import type { CityMap } from './city';
import { Rng } from '../rng';

export interface Island { x:number; y:number; rx:number; ry:number }
// A low grass terrace, a sandy slope and a submerged toe. The same
// cross-section supplies hull clearance, player heights, radar and mesh.
export const shelf = .72;
export const fall = 8;
export function islands(map:CityMap):Island[]{
  const {city,river:r}=map;
  if(!city.geography || !r)return [];
  const rng=new Rng(city.seed^0xcafe);
  const cuts=[map.shore.lo,...city.bridges.map(b=>(b.x0+b.x1)/2),map.shore.hiX];
  if(city.railway)cuts.push(city.railway.pos);
  cuts.sort((a,b)=>a-b);
  const gaps=cuts.slice(1).map((end,i)=>({x:(end+cuts[i])/2,width:end-cuts[i]}));
  return gaps.filter(g=>g.width>=145).sort((a,b)=>b.width-a.width).slice(0,city.geography.islands)
    .map(({x,width})=>({x,y:(r.y0+r.y1)/2+rng.range(-2,2),
      rx:Math.min(275,(width/2-36)*rng.range(.65,.98)),ry:(r.y1-r.y0)*rng.range(.105,.16)}));
}
export function islandHeight(list:Island[],x:number,y:number){
  for(const a of list){
    if(Math.abs(x-a.x)>a.rx || Math.abs(y-a.y)>a.ry)continue;
    const radius=Math.hypot((x-a.x)/a.rx,(y-a.y)/a.ry);
    if(radius<=1)return Math.min(0,(shelf-radius)*fall);
  }
}
