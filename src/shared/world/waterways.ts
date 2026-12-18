import { riverDistance, oceanOutlets, upstream, acrossMouth } from './watershed';
import { MEAN_SEA, seaHeight, TIDE_RANGE } from './coastHeight';
import type { City } from './cityTypes';
import type { CityMap } from './city';
import { inPoly, type Pt } from './mapTypes';
import { rinkClear } from './rinks';
import type { Rect } from '../math';

export const WATER = {
  ocean:{name:'Coastal surf',color:'#145476',wave:.32,flow:.2},
  river:{name:'Bayhaven River',color:'#396963',wave:.16,flow:.5},
  lake:{name:'Lake Alder',color:'#236885',wave:.12,flow:.02},
  pond:{name:'Willow Pond',color:'#526f46',wave:.065,flow:0},
  creek:{name:'Mill Creek',color:'#428b85',wave:.24,flow:.75},
};
export type WaterKind=keyof typeof WATER;
export interface Inland extends Rect {kind:'lake'|'pond'|'creek';outline:Pt[]}
export function inlandAt(waters:Inland[]|undefined,x:number,y:number) {
  if(waters) for(const a of waters) if(x>=a.x0 && x<=a.x1 && y>=a.y0 && y<=a.y1 && inPoly(a.outline,x,y)) return a;
}
export function waterAt(map:CityMap,x:number,y:number,level?:number):WaterKind|undefined {
  if(!map.isWater(x,y,level)) return;
  if(riverDistance(map.city,x,y)> -5)return 'river';
  const a=inlandAt(map.city.inland,x,y);
  if(a)return a.kind;
  const s=map.shore;
  if(x<s.lo || x>s.hiX || y<s.lo || y>s.hiY)return 'ocean';
  if(map.river && y>map.river.y0 && y<map.river.y1)return 'river';
  return map.city.terrain?'creek':'pond';
}

// Use unused lawn quadrants, leaving park paths, squares, rinks, zoo and
// saved building/lot indices intact. Physics, rendering and map share polygons.
export function addInland(city:City) {
  const parks=city.lots.filter(l=>l.use==='park' && l.square===undefined && l.service===undefined && l.property===undefined);
  const waters:Inland[]=[];
  const kinds:Inland['kind'][]=['lake','creek','pond'];
  if(city.geography)for(let i=1;i<city.geography.lakes;i++)kinds.push('lake','creek');
  for(const kind of kinds) {
    let best:Inland|undefined,score=0;
    for (const lot of parks) {
      const r=lot.rect, w=(r.x1-r.x0)/2, h=(r.y1-r.y0)/2;
      for(const sx of [0,1]) for(const sy of [0,1]) {
        const x=r.x0+w*(sx+.5),y=r.y0+h*(sy+.5);
        const rx=Math.min(kind==='pond'?12:45,w/2-6),ry=Math.min(kind==='pond'?10:32,h/2-6);
        if(Math.min(rx,ry)<6 || (kind==='creek' && Math.max(rx,ry)<15))continue;
        const value=kind==='creek'?Math.max(rx,ry):rx*ry;
        if(value<=score)continue;
        const bounds={x0:x-rx,y0:y-ry,x1:x+rx,y1:y+ry};
        if(waters.some(q=>q.x0<bounds.x1 && q.x1>bounds.x0 && q.y0<bounds.y1 && q.y1>bounds.y0))continue;
        if(city.grounds?.some(g=>g.rect.x0<bounds.x1 && g.rect.x1>bounds.x0 && g.rect.y0<bounds.y1 && g.rect.y1>bounds.y0))continue;
        const outline=Array.from({length:80},(_,i)=>{
          const a=i*Math.PI/40, u=Math.cos(a),v=Math.sin(a);
          if(kind==='creek'){
            const cross=Math.sin(5*u)*Math.min(5,Math.min(rx,ry)-4)+4*v;
            return rx>=ry?{x:x+rx*u,y:y+cross}:{x:x+cross,y:y+ry*u};
          }
          const d=.9+.06*Math.cos(a*5)+.035*Math.sin(a*3);
          return {x:x+d*rx*u,y:y+d*ry*v};
        });
        if (!rinkClear(lot,x,y) || !outline.every(p=>rinkClear(lot,p.x,p.y)))continue;
        best={kind,...bounds,outline};score=value;
      }
    }
    if(best)waters.push(best);
  }
  city.inland=waters;
  city.trees=city.trees.filter(t=>!inlandAt(waters,t.x,t.y));
}

// Both the old straight river and seeded outlets use the same tidal plume.
// Shape and tide modulation also drive waterSurface.ts.
export const MOUTH={upstream:110,offshore:85,spread:.58,deflection:.21};
const smooth=(t:number)=>t<=0?0:t>=1?1:t*t*(3-2*t);
function plume(d:number,side:number,level:number){
  const ebb=Math.max(-1,Math.min(1,(MEAN_SEA-level)/TIDE_RANGE));
  const share=smooth((d+MOUTH.offshore)/(MOUTH.upstream+MOUTH.offshore));
  return (share+.38*ebb*share*(1-share))*
    (1-smooth(side/(1+Math.max(0,-d)*MOUTH.spread)));
}
export function riverShare(map:CityMap,x:number,y:number,kind:WaterKind,level=seaHeight(map.city)){
  const r=map.river;
  if(map.city.edge!=='sea'||(kind!=='river'&&kind!=='ocean'))return kind==='river'?1:0;
  if(!r){
    for(const o of oceanOutlets(map.city)){
      const d=upstream(o,x,y);
      if(d<=-MOUTH.offshore||d>=MOUTH.upstream)continue;
      const across=acrossMouth(o,x,y);
      // Use the river's real footprint inland, even where the bank curves.
      if(kind==='river'){
        if(Math.abs(across)<MOUTH.upstream)return plume(d,0,level);
      }else if(d<=0){
        const side=Math.max(0,Math.abs(across+d*MOUTH.deflection)-o.radius);
        if(side<1-d*MOUTH.spread)return plume(d,side,level);
      }
    }
    return kind==='river'?1:0;
  }
  const d=Math.min(x-map.shore.lo,map.shore.hiX-x);
  if(d>0 && kind!=='river')return 0;
  const turn=(x<map.shore.lo?1:-1)*Math.max(0,-d)*MOUTH.deflection;
  const side=Math.max(0,Math.abs(y-(r.y0+r.y1)/2-turn)-(r.y1-r.y0)/2);
  return plume(d,side,level);
}
