import { riverDistance,bed as valleyBed,oceanOutlets,upstream,acrossMouth } from './watershed';
import { floodDepth } from './flood';
import { rectContains } from '../math';
import { out,GRADE } from './marinas';
import {channelOf,beachContour} from './shoreContours';
import {beachBed,seaHeight,MEAN_SEA,tidal,bankBed,armored,APRON,BEACH_GRADE} from './coastHeight';
import { MAP_W, MAP_H } from './worldSpec';
import { center, edge, half, horizontal, limit, point } from './frontier';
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
function ease(t:number){
  const u=clamp(t);
  return u*u*(3-2*u);
}
export function inlandDepth(kind:Inland['kind'],bank:number,x:number,y:number){
  const run=.5+.5*Math.sin(.28*x+.16*y)*Math.cos(.21*y-.1*x);
  const grain=.05*Math.sin(.62*x+.26*y)*Math.cos(y*.73);
  // Broad littoral benches, a steeper break and a rounded basin. Creeks
  // alternate between shallow riffles and scour pools along their run.
  if(kind==='creek')return Math.min(1.9,bank*.38)*(.78+.52*run+grain);
  const lake=kind==='lake';
  const shelf=Math.min(bank*(lake?.45:.36),1.08);
  const drop=ease((bank-2.7-run)/(lake?7:4));
  return (shelf+drop*(lake?3.7:1.15)+ease((bank-8)/11)*(lake?4.3:.25))*(.93+.2*run+grain);
}

// World height, independent of the tide and of walkable structures overhead.
// The same profile drives fishing soundings, wading and the near-field mesh.
export function seaFloor(map:CityMap,x:number,y:number,kind:'river'|'ocean',level?:number){
  const d=riverDistance(map.city,x,y);
  if(d> -5)return valleyBed(d);
  const r=map.river,s=map.shore;
  for(const m of map.marinas)if(rectContains(m.ramp,x,y))return -out(m,x,y)*GRADE;
  const bed=kind==='ocean'?beachBed(map.city,x,y):bankBed(map,x,y,level);
  if(bed!==undefined)return bed;
  const coast=Math.max(0,s.lo-x,x-s.hiX,s.lo-y,y-s.hiY);
  const c=r&&kind==='river'?channelOf(map):undefined;
  const north=c?.scale(x,true)??1,south=c?.scale(x,false)??1;
  const left=r?y-r.y0-north+1:0,right=r?r.y1-y-south+1:0;
  const channel=Math.max(0,Math.min(left,right));
  const baseEdge=Math.hypot(coast,channel);
  let sand=Infinity;
  for(const beach of map.city.beaches??[]){
    const f=beachContour(beach),u=(f.horizontal?x:y)-f.start;
    const along=Math.max(0,Math.min(f.length,u));
    const out=((f.horizontal?y:x)-f.base)*f.sign;
    sand=Math.min(sand,Math.hypot(u-along,Math.max(0,-out,out-f.reach(along))));
  }
  const edge=Math.min(baseEdge,sand);
  const mix=riverShare(map,x,y,kind,MEAN_SEA);
  const bar=Math.sin(.087*x+.04*y+map.city.seed)*Math.cos(.12*y-.031*x);
  // Low sandbar, continental shelf and a sloping face to deeper water.
  const ocean=.15*Math.min(edge,14)+.1*Math.max(0,edge-14)
    +3.7*ease((edge-16-2*bar)/9)+.27*Math.max(0,edge-26)
    -.46*ease((edge-6)/5)*(1-ease((edge-11)/5))*(.65+.35*bar);
  // The deepest line moves between bends, away from the inside gravel bar.
  const offset=(left-right)*.5-3*Math.sin(x*.039+map.city.seed);
  const trough=1-ease(Math.abs(offset)/12);
  const river=Math.min(3,edge*.4)+ease((edge-6)/7)*(1.2+trough*(3.8+bar));
  let depth=(ocean*(1-mix)+river*mix)*(1+.04*Math.sin(x*.23)*Math.cos(y*.27));
  // Even a vertical quay has water against it at low tide.
  depth=Math.max(.4,depth);
  if(c&&r){
    const nearNorth=y<(r.y0+r.y1)/2;
    const mid=s.lo+(Math.floor((x-s.lo)/c.step)+.5)*c.step;
    if(armored(map,mid,nearNorth?r.y0+.12:r.y1-.12,level)){
      const beyond=Math.min(y-r.y0-1.25*north,r.y1-y-1.25*south);
      depth=.84+(depth-.84)*ease(beyond/5);
    }
  }
  // Dredged quay faces and working berths. Preserve shelving sand and
  // the estuary, tapering back to the natural shelf beyond the fairway.
  if(kind==='ocean' && coast>0 && coast<23){
    const shore=y<s.lo?'n':y>s.hiY?'s':x<s.lo?'w':'e';
    const along=shore==='n'||shore==='s'?x:y;
    let cut=1.2;
    for(const h of map.city.harbours??[])if(h.shore===shore){
      cut=Math.max(cut,2.55-1.35*ease(Math.max(h.a-along,along-h.b)/12));
    }
    depth=Math.max(depth,cut*(1-mix)*ease((sand-APRON)/8)*(1-ease((coast-15)/8)));
  }
  if(edge<baseEdge&&edge>=APRON){
    const blend=ease((edge-APRON)/6);
    depth=edge*BEACH_GRADE*(1-blend)+depth*blend;
  }
  // Continue the last actual river cross-section below the plume. Fade
  // it into the ocean shelf over 40 m, keeping the navigable center deep.
  if(map.city.geography?.valley && coast>0)for(const o of oceanOutlets(map.city)){
    const out=-upstream(o,x,y);
    if(out<0||out>=40)continue;
    const bank=o.radius-Math.abs(acrossMouth(o,x,y));
    if(bank<=-5)continue;
    const blend=(1-ease(out/40))*ease((bank+5)/4);
    return valleyBed(bank)*blend+(MEAN_SEA-depth)*(1-blend);
  }
  return MEAN_SEA-depth;
}

export function depthAt(map:CityMap,x:number,y:number,level?:number):number{
  const kind=waterAt(map,x,y,level);
  if(!kind){
    const p=poolAt(map,x,y);
    return p?poolDepth(p,x):floodDepth(map,x,y);
  }
  if(kind==='ocean'||kind==='river'){
    if(tidal(map.city))return Math.max(0,(level??seaHeight(map.city))-seaFloor(map,x,y,kind,level));
    const s=map.shore,r=map.river;
    const edge=Math.max(0,s.lo-x,x-s.hiX,s.lo-y,y-s.hiY);
    return (kind==='river'&&r?Math.min(7,.38*Math.min(y-r.y0,r.y1-y)):
      .146*edge+.41*Math.max(0,edge-12))*(1+.09*Math.sin(x*.23)*Math.cos(y*.27));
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
  if(b.x>=.4 && b.x<=MAP_W-.4 && b.y>=.4 && b.y<=MAP_H-.4)return;
  // An interstate continues beyond the swimming rectangle. Keep walkers
  // inside its shoulders, even when they step out of the outer lane.
  const e=edge(map.city,b.x,b.y);
  if(e && e.exit.kind!=='ocean' && Math.abs(e.lateral)<=half+4){
    const d=Math.min(e.d,limit), cross=Math.max(.4-half,Math.min(half-.4,e.lateral));
    const across=horizontal(e.exit.side);
    if(cross!==e.lateral)b[across?'vx':'vy']=0;
    if(d!==e.d)b[across?'vy':'vx']=0;
    Object.assign(b,point(e.exit.side,center(e.exit,d)+cross,d));
    return;
  }
  if(b.x<.4||b.x>MAP_W-.4){b.vx=0;b.x=Math.max(.4,Math.min(MAP_W-.4,b.x));}
  if(b.y<.4||b.y>MAP_H-.4){b.vy=0;b.y=Math.max(.4,Math.min(MAP_H-.4,b.y));}
}
