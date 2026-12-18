import { GRID } from '../../shared/world/mountainGrades';

type Point = {x:number;y:number};

// Clip both paint and pavement to the simulation triangles (x, y, x+y).
// Bisect long strips first so work stays local even on a long straight.
export function terrainCuts<T extends Point>(points:T[], mix:(a:T,b:T,t:number)=>T,
  emit:(polygon:T[])=>void, first=0):void {
  for(let axis=first;axis<3;axis++){
    let low=Infinity,high=-Infinity;
    for(const p of points){
      const v=axis===0?p.x:axis===1?p.y:p.x+p.y;
      low=Math.min(low,v);high=Math.max(high,v);
    }
    const start=Math.floor((low+1e-7)/GRID)+1,end=Math.ceil((high-1e-7)/GRID)-1;
    if(start>end)continue;
    const line=Math.floor((start+end)/2)*GRID;
    const a:T[]=[],b:T[]=[];
    for(let i=0;i<points.length;i++){
      const p=points[i],q=points[(i+1)%points.length];
      const d=(axis===0?p.x:axis===1?p.y:p.x+p.y)-line;
      const e=(axis===0?q.x:axis===1?q.y:q.x+q.y)-line;
      if(d<=0)a.push(p);
      if(d>=0)b.push(p);
      if(d*e<0){
        const m=mix(p,q,d/(d-e));
        a.push(m);b.push(m);
      }
    }
    terrainCuts(a,mix,emit,axis);
    terrainCuts(b,mix,emit,axis);
    return;
  }
  emit(points);
}
