import { KERB_H } from './roadSurface';
import { linkAt,riverDistance,bed,deckHeight as roadDeck } from './watershed';
import { surge, floodLevel } from './flood';
import {channelOf,beachContour} from './shoreContours';
import {onLand,edge,center,borderHeight,highwaySection,shoreStart} from './frontier';
import {islandHeight} from './riverIslands';
import {reliefOf} from './districtRelief';
// Heights relative to the promenade. Each city owns its own clock, including
// when several server rooms share a process. No additional save state.
import type {City} from './cityTypes';
import type {CityMap} from './city';
import {LEVEL_BAND} from './levels';

export const MEAN_SEA=-1, TIDE_RANGE=.32, BEACH_GRADE=.09, APRON=6;
const levels=new WeakMap<City,number>();
export const tidal=(city:City)=>city.edge==='sea'&&!city.authored;
export function tideAt(minutes:number){
  return MEAN_SEA+TIDE_RANGE*Math.cos(minutes*Math.PI/360);
}
export function tideLabel(minutes:number){
  const phase=minutes%720;
  return phase<30||phase>=690?'High tide':Math.abs(phase-360)<30?'Low tide':phase<360?'Falling tide':'Rising tide';
}
export function setTide(city:City,minutes:number){
  if(tidal(city))levels.set(city,tideAt(minutes));
}
export const seaHeight=(city:City)=>tidal(city)?(levels.get(city)??MEAN_SEA)+surge(city):0;
export function waterLevel(map:CityMap,x:number,y:number){
  const s=map.shore,r=map.river;
  if(x>=LEVEL_BAND)return 0;
  if(riverDistance(map.city,x,y)>-5)return seaHeight(map.city);
  return x<s.lo||x>s.hiX||y<s.lo||y>s.hiY||r&&y>r.y0&&y<r.y1?seaHeight(map.city):(floodLevel(map,x,y)??reliefOf(map.city)?.height(x,y)??0);
}

// Keep the upper beach dry. A fixed intertidal slope continues six meters
// beyond the old shore, so falling water exposes sand rather than a hole.
export function sandHeight(out:number,depth:number,along=0,length=0){
  const d=out-depth;
  if(d>=-5)return MEAN_SEA-d*BEACH_GRADE;
  const u=Math.max(0,out/(depth-5));
  // A broad gap at the middle keeps a gentle route down through the berm.
  const shoulder=length?Math.min(1,Math.max(0,(Math.abs(along-length/2)-3)/9)):0;
  const crest=Math.max(0,1-((u-.33)/.33)**2);
  return (MEAN_SEA+5*BEACH_GRADE)*u*u+shoulder*crest*crest*(.73+.15*Math.cos(along*.34));
}
export function beachBed(city:City,x:number,y:number){
  for(const b of city.beaches??[]){
    const f=beachContour(b);
    const along=(f.horizontal?x:y)-f.start;
    if(along<0||along>f.length)continue;
    const out=((f.horizontal?y:x)-f.base)*f.sign;
    if(out<0||out>f.depth+10+APRON)continue;
    const depth=f.reach(along);
    if(out<=depth+APRON+1e-7)return sandHeight(out,depth,along,f.length);
  }
}
// One cross-section for the river mesh, feet and hull clearance. The five-meter
// construction bays stop at bridge abutments and dock landings.
export const BANK=[[0,0,'#92946c'],[.32,-.22,'#727955'],[.63,-.54,'#868077'],[.98,-.86,'#565949'],[1.25,-1.84,'#373e38']] as const;
export function bankLine(z:number){
  if(z>=0)return 0;
  for(let i=1;i<BANK.length;i++){
    const [a,h]=BANK[i-1],[b,t]=BANK[i];
    if(z>=t)return a+(b-a)*(z-h)/(t-h);
  }
  return BANK[BANK.length-1][0];
}
export function armored(map:CityMap,mid:number,y:number,level?:number){
  return !map.onDock(mid,y,level)&&!map.city.bridges.some(r=>mid>r.x0-2&&mid<r.x1+2);
}
export function bankBed(map:CityMap,x:number,y:number,level?:number){
  const {lo,hiX,river:r}=map.shore;
  if(!r||x<lo||x>hiX||!tidal(map.city))return;
  if(map.city.islands){
    const island=islandHeight(map.city.islands,x,y);
    if(island!==undefined)return island;
  }
  const north=y<(r.y0+r.y1)/2;
  const d=Math.min(y-r.y0,r.y1-y)/channelOf(map).scale(x,north);
  if(d<0||d>1.25)return;
  const span=(hiX-lo)/Math.ceil((hiX-lo)/5);
  const mid=lo+(Math.floor((x-lo)/span)+.5)*span;
  if(!armored(map,mid,north?r.y0+.12:r.y1-.12,level))return;
  for(let i=1;i<BANK.length;i++){
    const [a,h]=BANK[i-1],[b,z]=BANK[i];
    if(d<=b)return h+(z-h)*(d-a)/(b-a);
  }
}
// Walkable decks and bridges keep their original elevation. In open water,
// depthAt supplies the amount a wader stands below the water surface.
export function coastLift(map:CityMap,x:number,y:number){
  const {lo,hiX,hiY,river}=map.shore;
  if(x>=LEVEL_BAND||!tidal(map.city))return 0;
  if(map.city.geography?.valley){
    const exit=edge(map.city,x,y);
    if(exit?.road&&exit.d>=shoreStart())return highwaySection(exit.exit,exit.d).z;
    const road=linkAt(map.city,x,y,2);
    if(road)return road.bridge?roadDeck(road,(x-road.x0)*road.ux!+(y-road.y0)*road.uy!)+KERB_H:0;
    const d=riverDistance(map.city,x,y);
    if(d> -5)return bed(d);
  }
  if(onLand(map.city,x,y)){
    const e=edge(map.city,x,y)!;
    return borderHeight(map.city,e.exit,e.lateral+center(e.exit,e.d),e.d);
  }
  const marina=map.marinaHeight(x,y);
  if(marina!==undefined)return Math.max(marina,seaHeight(map.city));
  if(x<lo||x>hiX||y<lo||y>hiY){
    if(map.onDock(x,y))return 0;
    return beachBed(map.city,x,y)??seaHeight(map.city);
  }
  if(river&&y>river.y0&&y<river.y1&&!map.onDock(x,y)){
    const px=reliefOf(map.city)?.transform(x,y,true)?.x??x;
    if(!map.city.bridges.some(b=>px>=b.x0&&px<=b.x1))return bankBed(map,x,y)??seaHeight(map.city);
  }
  return 0;
}
