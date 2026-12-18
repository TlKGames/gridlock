import { offset,riverDistance,linkAt } from './watershed';
// A static spill field per city. Travel inland costs head, and crossing a
// ridge requires reaching its crest first. Only two water levels change
// during a storm, so no per-tick flood fill or per-cell network traffic.
import type {City,Segment} from './cityTypes';
import type {CityMap} from './city';
import {streetGrades} from './streetGrades';
import {streetLift} from './pavement';
import {reliefOf} from './districtRelief';
import {rectContains} from '../math';
import {beachContour} from './shoreContours';

export type FloodWire=[number,number]; // surge above tide, retained inland head (mm)
export const PEAK=1.36, CLOSED=.25;
const states=new WeakMap<City,FloodWire>();
export const floodWire=(city:City)=>states.get(city);
export const surge=(city:City)=>(states.get(city)?.[0]??0)/1000;
export const head=(city:City)=>(states.get(city)?.[1]??0)/1000;
export function setFlood(city:City,wire?:FloodWire){
  if(!wire || city.edge!=='sea' || !city.landscape || city.authored ||
      !Array.isArray(wire) || wire.length!==2 || !Number.isInteger(wire[0]) || !Number.isInteger(wire[1]) ||
      wire[0]<0 || wire[0]>1360 || wire[1]<0 || wire[1]>680 || !(wire[0]||wire[1]))states.delete(city);
  else states.set(city,[wire[0],wire[1]]);
}

export type Defense='opening'|'wall'|'levee'|'berm'|'bridge';
export function defense(map:CityMap,x:number,y:number,river:boolean):[Defense,number]{
  if(river && map.city.bridges.some(b=>x>=b.x0-1&&x<=b.x1+1))return ['bridge',.65];
  for(const rects of [map.marinaGaps,map.docks,map.decks])
    if(rects.some(r=>rectContains(r,x,y,2)))return ['opening',0];
  if(river)return ['levee',.43];
  for(const b of map.city.beaches??[]){
    const f=beachContour(b),along=(f.horizontal?x:y)-f.start;
    if(Math.abs((f.horizontal?y:x)-f.base)>.1||along<0||along>f.length)continue;
    return ['berm',.53*Math.min(1,Math.max(0,(Math.abs(along-f.length/2)-3)/9))];
  }
  return ['wall',.29];
}

// Separate banks prevent flood propagation across a river or its bridges.
// Bucketed shortest paths, in cm. The grid covers only reachable ground.
export class Basin {
  readonly cols:number;
  readonly rows:number;
  readonly dx:number;
  readonly dy:number;
  readonly costs:Uint8Array;
  readonly wet:number[]=[];
  constructor(map:CityMap,readonly x0:number,readonly x1:number,readonly y0:number,readonly y1:number){
    const nx=Math.ceil((x1-x0)/8),ny=Math.ceil((y1-y0)/8);
    this.cols=nx+1;this.rows=ny+1;this.dx=(x1-x0)/nx;this.dy=(y1-y0)/ny;
    const costs=this.costs=new Uint8Array(this.cols*this.rows).fill(80);
    const buckets:number[][]=Array.from({length:69},()=>[]);
    const grades=streetGrades(map);
    // Raised abutments and storm drains protect the arterial approaches.
    // Extend the apron inland so water cannot bypass it one cell back.
    const r=map.river,aprons=map.city.bridges.filter(b=>b.x1-b.x0>=10);
    const relax=(id:number,cost:number)=>{
      if(cost>68||cost>=costs[id])return;
      const x=x0+(id%this.cols)*this.dx,y=y0+Math.floor(id/this.cols)*this.dy;
      const bank=r?Math.min(Math.abs(y-r.y0),Math.abs(y-r.y1)):Infinity;
      const apron=bank<72 && aprons.some(b=>x>b.x0-12&&x<b.x1+12);
      const threshold=Math.max(cost,Math.ceil(100*grades.surface(x,y)),apron?Math.round(65-bank*.45):0);
      if(threshold>=costs[id]||threshold>68)return;
      costs[id]=threshold;buckets[threshold].push(id);
    };
    // Seed both sloping banks at their actual positions. Keep water off
    // the bridge deck even while the channel below it is flooding.
    if(map.city.geography?.valley)for(const p of map.city.geography.valley.channel){
      for(const side of [-1,1]){
        const q=offset(p,side*(p.radius+5));
        const i=Math.round((q.x-x0)/this.dx),j=Math.round((q.y-y0)/this.dy);
        if(i<0||i>nx||j<0||j>ny||linkAt(map.city,q.x,q.y,3)?.bridge)continue;
        relax(i+j*this.cols,5);
      }
    }
    const sea=(i:number)=>!map.city.geography?.edges||map.city.geography.edges[i]==='ocean';
    for(let i=0;i<=nx;i++){
      const x=x0+i*this.dx;
      if(y0!==map.shore.lo||sea(0))relax(i,Math.round(100*defense(map,x,y0,y0!==map.shore.lo)[1]));
      if(y1!==map.shore.hiY||sea(2))relax(i+ny*this.cols,Math.round(100*defense(map,x,y1,y1!==map.shore.hiY)[1]));
    }
    for(let j=1;j<ny;j++){
      const y=y0+j*this.dy;
      if(sea(3))relax(j*this.cols,Math.round(100*defense(map,x0,y,false)[1]));
      if(sea(1))relax(j*this.cols+nx,Math.round(100*defense(map,x1,y,false)[1]));
    }
    for(let h=0;h<buckets.length;h++)for(const id of buckets[h]){
      if(costs[id]!==h)continue;
      this.wet.push(id);
      const col=id%this.cols;
      // Drainage and infiltration remove 4–6 cm of head per cell.
      const next=h+4+((Math.floor(col/9)+Math.floor(id/this.cols/9)+map.city.seed)>>>0)%3;
      if(col>0)relax(id-1,next);
      if(col<nx)relax(id+1,next);
      if(id>=this.cols)relax(id-this.cols,next);
      if(id<ny*this.cols)relax(id+this.cols,next);
    }
  }
  cost(x:number,y:number){
    const u=(x-this.x0)/this.dx,v=(y-this.y0)/this.dy;
    const i=Math.min(this.cols-2,Math.floor(u)),j=Math.min(this.rows-2,Math.floor(v));
    const a=u-i,b=v-j,k=i+j*this.cols,l=k+this.cols,c=this.costs;
    // Same diagonal as the rendered triangles.
    return (a+b<=1 ? c[k]*(1-a-b)+c[k+1]*a+c[l]*b :
      c[l+1]*(a+b-1)+c[k+1]*(1-b)+c[l]*(1-a))/100;
  }
}
const fields=new WeakMap<City,Basin[]>();
export function floodplain(map:CityMap){
  let list=fields.get(map.city);
  if(!list){
    const {lo,hiX,hiY,river:r}=map.shore;
    list=[new Basin(map,lo,hiX,lo,r?.y0??hiY)];
    if(r)list.push(new Basin(map,lo,hiX,r.y1,hiY));
    fields.set(map.city,list);
  }
  return list;
}
function spillCost(map:CityMap,x:number,y:number){
  const s=map.shore,r=map.river;
  if(x<s.lo||x>s.hiX||y<s.lo||y>s.hiY||r&&y>r.y0&&y<r.y1)return Infinity;
  if(map.city.geography?.valley && linkAt(map.city,x,y,2)?.bridge)return Infinity;
  if(Math.min(x-s.lo,s.hiX-x,y-s.lo,s.hiY-y,-riverDistance(map.city,x,y),r?Math.abs(y-r.y0):Infinity,r?Math.abs(y-r.y1):Infinity)>150)return Infinity;
  return floodplain(map)[r&&y>=r.y1?1:0].cost(x,y);
}
export function floodLevel(map:CityMap,x:number,y:number){
  const h=head(map.city);
  if(!h)return;
  const level=h-spillCost(map,x,y);
  if(level>0)return level;
}
export function floodDepth(map:CityMap,x:number,y:number){
  const z=floodLevel(map,x,y);
  return z===undefined?0:Math.max(0,z-streetGrades(map).surface(x,y)-streetLift(map,x,y));
}

const roads=new WeakMap<City,Map<number,number>>();
// Cache the first inland head that makes any part of this road unsafe.
export function closedRoad(city:City,s:Segment){
  const h=head(city);
  if(!h)return false;
  return h>=(roads.get(city)?.get(s.id)??Infinity);
}
export function prepareFlood(map:CityMap){
  const city=map.city;
  if(!city.landscape || city.authored || city.edge!=='sea' || roads.has(city))return;
  const limits=new Map<number,number>(),field=reliefOf(city),grades=streetGrades(map);
  for(const s of city.segs){
    const n=Math.ceil(Math.hypot(s.x1-s.x0,s.y1-s.y0)/4)||1;
    let limit=Infinity;
    for(let i=0;i<=n;i++){
      const a=s.x0+(s.x1-s.x0)*i/n,b=s.y0+(s.y1-s.y0)*i/n;
      const {x,y}=field?.transform(a,b)??{x:a,y:b};
      const cost=spillCost(map,x,y);
      if(cost>.68)continue;
      limit=Math.min(limit,cost+Math.max(.001,CLOSED+grades.surface(x,y)+streetLift(map,x,y)));
    }
    if(limit<=.68)limits.set(s.id,limit);
  }
  roads.set(city,limits);
}
