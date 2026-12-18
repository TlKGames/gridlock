// Fit openings to the real perimeter, never to a painted grid. Walls stay
// solid to physics. Each visible room shares a single batch of glass.
import { facadeGlass, paneYaw } from './facadeGlass';
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import type { City } from '../../shared/world/cityTypes';
import type { Interior, Box } from '../../shared/world/interiors';
import { fireEscapes } from '../../shared/world/fireEscapes';
import { WORLD } from '../../shared/world/worldSpec';
import { Batch, UNIT } from './instancing';

type Add=(r:Rect,y:number,h:number,c:string)=>void;
type Profile={sill:number; pitch:number; width:number; trim:string; frontOnly?:boolean};
const shop={sill:.48,pitch:3.8,width:3.38,trim:'#36474c'};
const home={sill:.94,pitch:3.3,width:1.58,trim:'#ece4d1'};
const civic={sill:1.12,pitch:3.1,width:1.7,trim:'#71695c'};
const high={sill:1.82,pitch:4.4,width:2.65,trim:'#485055'};
const privateRoom={sill:1.48,pitch:4,width:1.1,trim:'#4a3836',frontOnly:true};
const office={sill:.83,pitch:3,width:2.36,trim:'#374752'};
const styles:Record<string,Profile>={
  shop,kiosk:shop,showroom:{...shop,sill:.25},sale:shop,seafood:shop,terminal:shop,
  home,flats:home,apartments:home,orphanage:home,
  office,race_office:office,tower:office,newsroom:office,law_office:office,bail_bonds:office,
  hospital:{...office,sill:1.15,trim:'#578883'},vet:office,
  precinct:{...civic,sill:1.3,frontOnly:true},courthouse:civic,city_hall:civic,post_office:civic,
  bank:{...civic,frontOnly:true},jail:privateRoom,prison:privateRoom,cells:privateRoom,
  diner:{...shop,sill:1.08,trim:'#933e35'},mess:civic,
  saloon:{...home,sill:1.24},barroom:{...home,sill:1.24,trim:'#553529'},
  casino:privateRoom,club:privateRoom,stripclub_dive:privateRoom,stripclub:privateRoom,arcade:privateRoom,
  warehouse:high,workshop:high,plant:high,stalls:high,barn:high,
};
export const streetProfile=(i:Interior)=>styles[i.layout]??(i.layout.startsWith('stripclub')?privateRoom:civic);
const glass=new THREE.MeshStandardMaterial({color:'#a2cdda',transparent:true,opacity:.21,roughness:.14,
  metalness:.08,depthWrite:false});
const hallGlass=facadeGlass(glass.clone(),true);
facadeGlass(glass);
const unit=UNIT.box();
export function hasStreetShell(city:City,i:Interior){
  const b=city.buildings[i.building];
  return WORLD.modern&&!!b&&!i.model&&!b.obb;
}
const touches=(a:Rect,b:Rect,m:number)=>a.x0<b.x1+m&&a.x1>b.x0-m&&a.y0<b.y1+m&&a.y1>b.y0-m;
export type Opening = { rect: Rect; sill: number; head: number };
export function streetPlan(city:City,i:Interior):Map<Box,Opening[]> {
  const walls = new Map<Box,Opening[]>();

  if(!hasStreetShell(city,i))return walls;
  const b=city.buildings[i.building],r=b.rect;
  const style=streetProfile(i);
  const ladder=fireEscapes(city).find(l=>l.bi===i.building);

  for(const w of i.walls){
    if(w.glass)continue;
    const q=w.rect,h=q.x1-q.x0>q.y1-q.y0;
    const lo=h?q.x0:q.y0,hi=h?q.x1:q.y1;
    const neg=Math.abs((h?q.y0-r.y0:q.x0-r.x0))<.01;
    if(!neg&&Math.abs(h?q.y1-r.y1:q.x1-r.x1)>.01)continue;
    const edge=h?(neg?r.y0:r.y1):(neg?r.x0:r.x1);
    const front=Math.abs((h?i.place.y:i.place.x)-edge)<1.2;
    const span=(a:number,z:number)=>h?{...q,x0:a,x1:z}:{...q,y0:a,y1:z};
    const openings:Opening[]=[];
    walls.set(w,openings);
    const sill=style.sill,head=Math.min(i.wallH-.28,i.terminal ? i.wallH-.35 : style===high?3.45:2.42);
    const count=style.frontOnly&&!front?0:Math.max(1,Math.round((hi-lo)/style.pitch));
    const pitch=(hi-lo)/Math.max(1,count),width=Math.min(style.width,pitch-.96);

    for(let j=0;j<count&&width>=.78&&head-sill>.42;j++){
      const mid=lo+(j+.5)*pitch,a=mid-width/2,z=mid+width/2,p=span(a,z);
      if(i.layout==='stalls' && front && Math.abs(mid-(h?i.place.x:i.place.y)) < 3.85+width/2)continue;
      if(ladder&&touches(p,{x0:ladder.at.x,x1:ladder.at.x,y0:ladder.at.y,y1:ladder.at.y},.58))continue;
      if(i.walls.some(other=>other!==w&&touches(p,other.rect,.14))||
         i.props.some(o=>(o.h+(o.on??0)>sill||o.kind==='stairs'||o.kind==='step')&&touches(p,o.rect,.27))||
         (i.vault&&touches(p,i.vault.room,.35)))continue;
      openings.push({rect:p,sill,head});
    }
  }
  return walls;
}

export function streetWindows(city:City,i:Interior,group:THREE.Group,paint:Add,add:Add,inner:string){
  const done=new Set<Box>(),holes:Rect[]=[];
  const panes=new Batch(unit,i.terminal?hallGlass:glass,{cast:false,receive:false});
  const style=streetProfile(i);
  for (const [w,openings] of streetPlan(city,i)) {
    const q=w.rect,h=q.x1-q.x0>q.y1-q.y0;
    const lo=h?q.x0:q.y0,hi=h?q.x1:q.y1;
    const span=(a:number,z:number)=>h?{...q,x0:a,x1:z}:{...q,y0:a,y1:z};
    const solid=(piece:Rect,y:number,height:number)=>paint(piece,y,height,inner);
    let at=lo;
    for(const {rect:p,sill,head} of openings){
      const a=h?p.x0:p.y0,z=h?p.x1:p.y1,width=z-a,mid=(a+z)/2;
      solid(span(at,a),0,i.wallH);
      solid(p,0,sill);solid(p,head,i.wallH-head);
      add(p,sill,.065,style.trim);add(p,head-.065,.065,style.trim);
      for(const u of [a+.04,z-.04,...(width>1.5?[mid]:[])])add(span(u-.04,u+.04),sill,head-sill,style.trim);
      panes.add((p.x0+p.x1)/2,sill,(p.y0+p.y1)/2,width,head-sill,.012,'#ffffff',
        paneYaw(h,h?p.y0<i.room.y0:p.x0<i.room.x0));
      holes.push(p);at=z;
    }
    if(hi>at)solid(span(at,hi),0,i.wallH);
    done.add(w);
  }
  panes.buildTile(group);
  return {done,holes};
}
