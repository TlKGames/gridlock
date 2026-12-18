import type { City } from './cityTypes';
import type { CityMap } from './city';
import type { Body } from '../sim/physics';
import { LAND0, MAP_H, MAP_W } from './worldSpec';
import { Rng } from '../rng';

export const sides=['north','east','south','west'] as const;
export type Side=typeof sides[number];
export const kinds=['ocean','mountains','forest'] as const;
export type Boundary=typeof kinds[number];
export interface Exit {side:Side; kind:Boundary; at:number}
export const opposite=(s:Side)=>sides[(sides.indexOf(s)+2)%4];
export const horizontal=(side:Side)=>side==='north'||side==='south';
export const bearing=(side:Side)=>(sides.indexOf(side)-1)*Math.PI/2;
export const limit=380, half=10;
export function point(side:Side,at:number,d:number){
  switch(side){
    case 'north':return {x:at,y:-d};
    case 'south':return {x:at,y:MAP_H+d};
    case 'east':return {x:MAP_W+d,y:at};
    case 'west':return {x:-d,y:at};
  }
}
export function terrain(seed:number){
  const rng=new Rng(seed^0x1fface);
  return rng.shuffle<Boundary>(['mountains','forest','ocean','ocean']);
}
export function borders(map:CityMap):Exit[]{
  const c=map.city;
  const types:Boundary[]=c.geography ? terrain(c.seed) : sides.map(()=>'ocean');
  return sides.map((side,i)=>{
    const h=horizontal(side),length=h?MAP_W:MAP_H;
    const candidates=c.nodes.filter(n=>{
      const end=side==='north'?n.y:side==='south'?MAP_H-n.y:side==='west'?n.x:MAP_W-n.x;
      return end<LAND0+12 && n.segs.some(k=>c.segs[k].axis===(h?'v':'h'));
    });
    const hazards=[...map.docks,...map.decks,...map.marinaGaps,...(c.beaches??[]).map(b=>b.rect)];
    let best=Infinity,at=length/2;
    for(const n of candidates){
      const a=h?n.x:n.y;
      if(a<200||a>length-200)continue;
      const path=roadRect({side,kind:types[i],at:a});
      const blocked=hazards.some(r=>path.x1>r.x0-5&&path.x0<r.x1+5&&path.y1>r.y0-5&&path.y0<r.y1+5)
        || c.harbours?.some(port=>port.shore===side[0] && a>port.a-20 && a<port.b+20);
      const line=h?c.xs[n.i]:c.ys[n.j];
      const score=Math.abs(a-length/2)+(blocked?10000:0)+(line.highway?0:line.arterial?2000:4000);
      if(score<best){best=score;at=a;}
    }
    return {side,kind:types[i],at};
  });
}
export function edge(c:City,x:number,y:number){
  if(!c.exits || x>MAP_W+490 || (x>100 && y>100 && x<MAP_W-100 && y<MAP_H-100))return;
  const d=Math.max(-y,x-MAP_W,y-MAP_H,-x);
  const exit=c.exits[d===-y?0:d===x-MAP_W?1:d===y-MAP_H?2:3];
  const lateral=(horizontal(exit.side)?x:y)-exit.at;
  return {exit,d,lateral,road:exit.kind!=='ocean'&&Math.abs(lateral)<=half};
}
export function onLand(c:City,x:number,y:number){
  const e=edge(c,x,y);
  return !!e && (e.road || (e.d>=30 && e.exit.kind!=='ocean'));
}
export function roadRect(e:Exit){
  const a=point(e.side,e.at-half,-90),b=point(e.side,e.at+half,limit+650);
  return {x0:Math.min(a.x,b.x),x1:Math.max(a.x,b.x),y0:Math.min(a.y,b.y),y1:Math.max(a.y,b.y)};
}
// Keep simulated distances in the base-world strip. Radial velocity survives
// the scrolling section, so steering back immediately closes on the skyline.
export function bound(c:City,b:Body,air:boolean){
  const e=edge(c,b.x,b.y);
  if(!e || e.d< -72)return;
  const {exit,d,lateral}=e;
  if(!air && exit.kind==='ocean')return;
  const side=exit.side;
  let cross=lateral;
  if(!air){
    if(Math.abs(cross)>half+4 && d<30)return;
    if(Math.abs(cross)>half-1.5){
      cross=Math.sign(cross)*(half-1.5);
      if(horizontal(side))b.vx=0;else b.vy=0;
    }
  }
  if(d>limit || cross!==lateral)Object.assign(b,point(side,exit.at+cross,Math.min(d,limit)));
}
