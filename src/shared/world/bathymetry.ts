import {channelOf,beachContour} from './shoreContours';
import {beachBed,seaHeight,MEAN_SEA,tidal,bankBed,APRON,BEACH_GRADE} from './coastHeight';
import { MAP_W, MAP_H } from './worldSpec';
import { LEVEL_BAND } from './levels';
import type { CityMap } from './city';
import type { Rect } from '../math';
import { inlandAt, riverShare, waterAt, type Inland } from './waterways';
import { yardBack } from './yardLayout';
import { WORLD } from './worldSpec';

export const SWIM_DEPTH=1.32;
const poolIndex=new WeakMap<CityMap,Map<number,Rect[]>>();
const cell=(x:number,y:number)=>Math.floor(x/32)*4096+Math.floor(y/32);
export function poolAt(map:CityMap,x:number,y:number){
  if(!WORLD.modern)return;
  let index=poolIndex.get(map);
  if(!index){
    index=new Map();poolIndex.set(map,index);
    for(const l of map.city.lots){
      if(l.use!=='yard')continue;
      const p=yardBack(l).pool;
      if(!p)continue;
      for(const k of new Set([cell(p.x0,p.y0),cell(p.x1,p.y0),cell(p.x0,p.y1),cell(p.x1,p.y1)])){
        const group=index.get(k)??[];
        group.push(p);index.set(k,group);
      }
    }
  }
  return index.get(cell(x,y))?.find(p=>x>=p.x0&&x<=p.x1&&y>=p.y0&&y<=p.y1);
}

export function bankDistance(a:Inland,x:number,y:number){
  let closest=Infinity;
  for(let i=0;i<a.outline.length;i++){
    const p=a.outline[i],q=a.outline[(i+1)%a.outline.length],dx=q.x-p.x,dy=q.y-p.y;
    const t=Math.min(1,Math.max(0,((x-p.x)*dx+(y-p.y)*dy)/(dx*dx+dy*dy||1)));
    closest=Math.min(closest,(x-p.x-t*dx)**2+(y-p.y-t*dy)**2);
  }
  return Math.sqrt(closest);
}
const clamp=(t:number)=>Math.max(0,Math.min(1,t));
export function poolDepth(p:Rect,x:number){
  // Broad shallow steps, a sloping floor and a level deep end.
  const u=(x-p.x0)/(p.x1-p.x0);
  return .18+.68*clamp(u*5)+1.52*clamp((u-.3)/.54);
}
export function inlandDepth(kind:Inland['kind'],bank:number,x:number,y:number){
  const bed=1+.12*Math.sin(.62*x+.26*y)*Math.cos(y*.73);
  return Math.min(kind==='lake'?10:kind==='pond'?2.65:1.58,
    bank*(kind==='lake'?.57:kind==='pond'?.4:.31))*bed;
}

// Positive meters below the surface. The wet apron and the seabed share the same tide.
export function depthAt(map:CityMap,x:number,y:number):number{
  const kind=waterAt(map,x,y);
  if(!kind){
    const p=poolAt(map,x,y);
    return p?poolDepth(p,x):0;
  }
  const r=map.river;
  if(kind==='ocean'||kind==='river'){
    const s=map.shore;
    const tide=tidal(map.city)?seaHeight(map.city)-MEAN_SEA:0;
    const bed=kind==='ocean'?beachBed(map.city,x,y):bankBed(map,x,y);
    if(bed!==undefined)return Math.max(0,seaHeight(map.city)-bed);
    const coast=Math.max(0,s.lo-x,x-s.hiX,s.lo-y,y-s.hiY);
    // Distance to the closer curved bank. Switching sides on the old
    // midpoint would put a depth step down the middle of a bend.
    const c=r&&kind==='river'?channelOf(map):undefined;
    const north=c?.scale(x,true)??1,south=c?.scale(x,false)??1;
    const channel=r?Math.max(0,Math.min(y-r.y0-north+1,r.y1-y-south+1)):0;
    const baseEdge=Math.hypot(coast,channel);
    let edge=baseEdge;
    for(const beach of map.city.beaches??[]){
      const f=beachContour(beach),u=(f.horizontal?x:y)-f.start;
      const along=Math.max(0,Math.min(f.length,u));
      const out=((f.horizontal?y:x)-f.base)*f.sign;
      edge=Math.min(edge,Math.hypot(u-along,Math.max(0,-out,out-f.reach(along))));
    }
    const mix=riverShare(map,x,y,kind);
    const ocean=edge*.146+Math.max(0,edge-12)*.41;
    const river=Math.min(7,edge*.38);
    const deep=(ocean*(1-mix)+river*mix)*(1+.09*Math.sin(x*.23)*Math.cos(y*.27));
    if(c&&r&&(north>1||south>1)){
      const beyond=Math.min(y-r.y0-1.25*north,r.y1-y-1.25*south);
      const blend=clamp(beyond/6);
      return (.84+tide)*(1-blend)+(deep+tide)*blend;
    }
    if(edge<baseEdge&&edge>=APRON){
      const blend=clamp((edge-APRON)/6);
      return edge*BEACH_GRADE*(1-blend)+deep*blend+tide;
    }
    return deep+tide*clamp(edge/3);
  }
  const a=inlandAt(map.city.inland,x,y);
  if(a)return inlandDepth(a.kind,bankDistance(a,x,y),x,y);
  for(const p of map.city.ponds)if(x>p.x0&&x<p.x1&&y>p.y0&&y<p.y1)
    return inlandDepth('pond',Math.min(x-p.x0,p.x1-x,y-p.y0,p.y1-y),x,y);
  return 1.5;
}

export function waterPace(map:CityMap,b:{x:number;y:number;alt:number},speed:number,sprint:boolean){
  if(b.alt>.3||speed<=0)return speed;
  const h=depthAt(map,b.x,b.y);
  if(!h)return speed;
  const swim=sprint?2.24:1.45;
  return Math.min(speed,speed+(swim-speed)*clamp(h/SWIM_DEPTH));
}

// Keep a swimmer inside the original coastal swimming area. The upper-floor
// coordinate bands are beyond the surface map and must not be clamped.
export function limitSwimmer(map:CityMap,b:{x:number;y:number;vx:number;vy:number}){
  if(b.x>=LEVEL_BAND || map.city.edge!=='sea')return;
  if(b.x<.4||b.x>MAP_W-.4){b.vx=0;b.x=Math.max(.4,Math.min(MAP_W-.4,b.x));}
  if(b.y<.4||b.y>MAP_H-.4){b.vy=0;b.y=Math.max(.4,Math.min(MAP_H-.4,b.y));}
}
