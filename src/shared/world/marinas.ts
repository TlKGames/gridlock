import { rectContains, type Rect } from '../math';
import type { CityMap } from './city';
import { moorings } from './moorings';
import type { City } from './cityTypes';
import { waterfront } from './waterfront';
import { inHarbour } from './harbour';
import type { Shore } from './beaches';

// Local coordinates run along the quay (u) and out toward open water (d).
// Keep the original timber landing and its saved berth intact beside each site.
export const HINGE=7, HEAD=9.5, END=17.5, FREEBOARD=.44;
export const RUN=12, GRADE=.16, LANE=9;
export const SLIPS=[-2.25,2.25] as const;
export interface Marina {
  x:number; y:number; nx:number; ny:number; name:string;
  decks:Rect[]; ramp:Rect; bounds:Rect;
}
type Frame=Pick<Marina,'x'|'y'|'nx'|'ny'>;
export const at=(m:Frame,u:number,d:number)=>({x:m.x-m.ny*u+m.nx*d,y:m.y+m.nx*u+m.ny*d});
export const along=(m:Frame,x:number,y:number)=>(y-m.y)*m.nx-(x-m.x)*m.ny;
export const out=(m:Frame,x:number,y:number)=>(x-m.x)*m.nx+(y-m.y)*m.ny;
function rect(m:Frame,u:number,d:number,v:number,e:number){
  const a=at(m,u,d),b=at(m,v,e);
  return {x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)};
}
export function marinaSites(city:City,shore=waterfront(city),landings=moorings(city).filter(m=>!m.berth)){
  const sites:Marina[]=[];
  const {river}=shore;
  if(!city.landscape||city.authored||city.edge!=='sea')return sites;
  for(const p of landings){
    const riverbank=river&&(p.y===river.y0||p.y===river.y1);
    const side:Shore=p.nx?(p.nx>0?'e':'w'):(p.ny>0?'s':'n');
    const name=riverbank?(p.ny>0?'North Bank':'South Bank'):
      ({n:'North Shore',s:'South Shore',e:'East Shore',w:'West Shore'})[side];
    if(sites.some(s=>s.name===name))continue;
    const m={...at(p,15,0),nx:p.nx,ny:p.ny,name};
    if(riverbank){
      if(river.y1-river.y0<55||city.bridges.some(b=>m.x>b.x0-32&&m.x<b.x1+32))continue;
      if(city.railway?.axis==='v'&&Math.abs(m.x-city.railway.pos)<32)continue;
    }else{
      if(inHarbour(city,side,p.nx?m.y:m.x,44))continue;
      if(p.nx&&river&&m.y>river.y0-38&&m.y<river.y1+38)continue;
    }
    if(m.x<shore.lo||m.x>shore.hiX||m.y<shore.lo||m.y>shore.hiY)continue;
    const decks=[rect(m,-1.25,0,1.25,HINGE),rect(m,-5.15,HINGE,5.15,HEAD),
      ...[-4.5,0,4.5].map(u=>rect(m,u-.65,HEAD,u+.65,END))];
    sites.push({...m,decks,ramp:rect(m,LANE-2,0,LANE+2,RUN),bounds:rect(m,-5.2,0,LANE+2,END)});
  }
  return sites;
}
export function deckHeight(m:Marina,x:number,y:number,tide:number){
  if(!rectContains(m.bounds,x,y))return;
  if(rectContains(m.ramp,x,y))return -out(m,x,y)*GRADE;
  if(m.decks.some(d=>rectContains(d,x,y)))return (tide+FREEBOARD)*Math.min(1,out(m,x,y)/HINGE);
}
export function handrails(m:Marina){
  return [-1.19,1.19].map(u=>rect(m,u-.04,.08,u+.04,HINGE-.1));
}
export function launchAt(map:CityMap,x:number,y:number){
  return map.marinas.find(m=>rectContains(m.ramp,x,y)&&out(m,x,y)>=1&&out(m,x,y)<=3.8);
}
export function slipAt(map:CityMap,x:number,y:number){
  for(const m of map.marinas){
    if(!rectContains(m.bounds,x,y))continue;
    const u=along(m,x,y),d=out(m,x,y);
    if(d<HEAD+1||d>END-.5)continue;
    for(const center of SLIPS)if(Math.abs(u-center)<1.6)return {m,center};
  }
}
