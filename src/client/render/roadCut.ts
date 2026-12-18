import type { Point } from '../../shared/world/watershed';
import type { Patch } from '../../shared/world/roadSurface';

// Split only the remaining grass. A triangle claimed by any approach
// is never drawn again, even where three corridors overlap.
export function cutRoads(cell:Point[],patches:Patch[],pave:(poly:Point[])=>void){
  let land=[cell];
  for(const p of patches){
    const rest:Point[][]=[];
    for(const polygon of land){
      if(polygon.every(v=>v.x<=p.x0)||polygon.every(v=>v.x>=p.x1)||
         polygon.every(v=>v.y<=p.y0)||polygon.every(v=>v.y>=p.y1)){
        rest.push(polygon);continue;
      }
      let inside=polygon;
      const outside:Point[][]=[];
      let a=p.points[p.points.length-1];
      for(const b of p.points){
        const side=(v:Point)=>(b.x-a.x)*(v.y-a.y)-(b.y-a.y)*(v.x-a.x);
        const left:Point[]=[],right:Point[]=[];
        let prev=inside[inside.length-1],d=side(prev);
        for(const v of inside){
          const e=side(v);
          if(d*e<0){
            const t=d/(d-e),q={x:prev.x+t*(v.x-prev.x),y:prev.y+t*(v.y-prev.y)};
            left.push(q);right.push(q);
          }
          if(e>=0)left.push(v);
          if(e<=0)right.push(v);
          prev=v;d=e;
        }
        inside=left;
        if(left.length<3)break;
        if(right.length>=3)outside.push(right);
        a=b;
      }
      if(inside.length>=3){pave(inside);rest.push(...outside);}
      else rest.push(polygon);
    }
    land=rest;
  }
  return land;
}

// Visible portions of an existing vertical curb once a new arm opens
// through it. Clip in parameter space to preserve the two end heights.
export function exposed(a:Point,b:Point,patches:Patch[]){
  let runs=[[0,1]];
  for(const p of patches){
    let lo=0,hi=1;
    let v=p.points[p.points.length-1];
    for(const q of p.points){
      const d=(q.x-v.x)*(a.y-v.y)-(q.y-v.y)*(a.x-v.x);
      const rate=(q.x-v.x)*(b.y-a.y)-(q.y-v.y)*(b.x-a.x);
      if(rate>1e-9)lo=Math.max(lo,-d/rate);
      else if(rate< -1e-9)hi=Math.min(hi,-d/rate);
      else if(d<0){hi=-1;break;}
      if(hi<=lo)break;
      v=q;
    }
    if(hi<=lo)continue;
    const next:number[][]=[];
    for(const [l,h] of runs){
      if(l<lo)next.push([l,Math.min(h,lo)]);
      if(h>hi)next.push([Math.max(l,hi),h]);
    }
    runs=next;
    if(!runs.length)break;
  }
  return runs;
}
