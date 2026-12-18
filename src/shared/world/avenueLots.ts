import { insetRect, type Rect } from '../math';
import { ZONES } from '../packs';
import { Dir,type Block,type City } from './cityTypes';
import type { LotBuilder } from './lotgen';
import { survey,station } from './roadSurface';
import { riverDistance } from './watershed';

const overlap=(a:Rect,b:Rect,gap:number)=>a.x0<b.x1+gap&&a.x1>b.x0-gap&&a.y0<b.y1+gap&&a.y1>b.y0-gap;
function cell(lines:City['xs'],v:number){
  let i=0;
  while(i<lines.length-2&&lines[i+1].pos<=v)i++;
  return i;
}

// Use the same axis-aligned building footprints as interiors and collision.
// Step their setbacks along the normal of the surveyed avenue. Reject lots
// crossing a walk, bank, neighbouring lot, railway or reserved campus.
export function avenueLots(c:City,lb:LotBuilder){
  const plan=survey(c),rng=lb.rng,nx=c.xs.length-1;
  const roads=c.segs.filter(s=>s.ux===undefined).map(s=>{
    const h=s.width/2+2;
    return {x0:s.x0-h,y0:s.y0-h,x1:s.x1+h,y1:s.y1+h};
  });
  const rail=c.railway;
  for(const r of plan.roads.values()){
    if(r.seg.bridge)continue;
    for(const sign of [-1,1]){
      const start=Math.max(14,r.start.trim+12),end=r.length-Math.max(14,r.end.trim+12);
      const count=Math.max(0,1+Math.floor((end-start)/25));
      for(let i=0;i<count;i++){
        const p=station(r,count===1?(start+end)/2:start+i*(end-start)/(count-1));
        const dx=p.nx*sign,dy=p.ny*sign,h=Math.abs(dy)>=Math.abs(dx);
        const front=h?(dy>0?Dir.N:Dir.S):(dx>0?Dir.W:Dir.E);
        const w=h?10:12,d=h?12:10;
        const off=p.half+2.6+w*Math.abs(dx)+d*Math.abs(dy);
        const x=p.x+dx*off,y=p.y+dy*off;
        const rect={x0:x-w,y0:y-d,x1:x+w,y1:y+d};
        if(rect.x0<c.xs[0].pos+12||rect.y0<c.ys[0].pos+12||
          rect.x1>c.xs[nx].pos-12||rect.y1>c.ys[c.ys.length-1].pos-12)continue;
        if(rail&&Math.abs((rail.axis==='h'?y:x)-rail.pos)<30)continue;
        if(riverDistance(c,x,y)>-25||c.ponds.some(q=>overlap(q,rect,4)))continue;
        if(c.blocks.some(b=>overlap(b.rect,rect,1))||roads.some(q=>overlap(q,rect,1)))continue;
        const k=cell(c.ys,y)*nx+cell(c.xs,x),zone=c.cellZone[k],z=ZONES[zone];
        if(!z||['base','airport','harbour','park'].includes(z.id))continue;
        // A separating axis on the patch handles diagonals whose bounding
        // box alone could exclude several hundred metres of frontage.
        if(plan.nearby(x-w-2,y-d-2,x+w+2,y+d+2).some(q=>{
          let a=q.points.at(-1)!;
          for(const b of q.points){
            const u=a.y-b.y,v=b.x-a.x;
            if((x-a.x)*u+(y-a.y)*v+Math.abs(u)*(w+2)+Math.abs(v)*(d+2)<0)return false;
            a=b;
          }
          return true;
        }))continue;
        const block:Block={id:c.blocks.length,rect,zone,district:c.cellDistrict[k],lots:[],frontage:r.seg.id};
        c.blocks.push(block);
        const house=z.id==='suburbs'||z.id==='barrio';
        const lot=lb.addLot(block,insetRect(rect,3),house?'yard':'building',front);
        const height=rng.range(z.lot.height[0],z.lot.height[1]);
        const kind=house?'house':z.warehouses||z.layout==='docks'?'warehouse':height>21?'tower':'block';
        const footprint=insetRect(lot.rect,house?2.5:1.6);
        c.buildings.push(lb.addBuilding(lot,footprint,height,z,kind));
      }
    }
  }
}
