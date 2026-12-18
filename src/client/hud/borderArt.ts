import type {City} from '../../shared/world/cityTypes';
import {center,point,spanOf,startOf,highwaySection,corner} from '../../shared/world/frontier';

const palette={forest:'#233e29',mountains:'#504d47',prairie:'#777b4c',desert:'#965f42',ocean:'#0e2431'};

export function borderArt(ctx:CanvasRenderingContext2D,city:City){
  ctx.save();
  const start=startOf(city);
  for(const e of city.exits??[]){
    if(e.kind==='ocean')continue;
    const span=spanOf(e);
    ctx.fillStyle=palette[e.kind];
    ctx.beginPath();
    for(const [at,d] of [[-start,start],[span+start,start],[span+650,650],[-650,650]]){
      const p=point(e.side,at,d);
      ctx.lineTo(p.x,p.y);
    }
    ctx.fill();
  }
  // Shade across the whole diagonal in one pass. Shared corners have
  // equal colour at the seam even at high map magnification.
  for(const e of city.exits??[]){
    if(e.side!=='north'&&e.side!=='south')continue;
    const span=spanOf(e);
    for(const sign of [-1,1]){
      const at=sign===1?0:span;
      const {neighbour}=corner(city,e,at,start);
      if(e.kind===neighbour.kind||e.kind==='ocean'||neighbour.kind==='ocean')continue;
      const origin=point(e.side,at-sign*start,start);
      const dx=sign*125,dy=e.side==='north'?-125:125;
      const grad=ctx.createLinearGradient(origin.x-dx,origin.y-dy,origin.x+dx,origin.y+dy);
      grad.addColorStop(0,palette[neighbour.kind]);grad.addColorStop(1,palette[e.kind]);
      ctx.fillStyle=grad;
      ctx.beginPath();
      const extent=650-start;
      for(const [u,v] of [[0,0],[250,0],[250,extent],[0,extent],[-extent,extent],[-extent,0],[-extent,-250],[0,-250]]){
        ctx.lineTo(origin.x+sign*u,origin.y+Math.sign(dy)*v);
      }
      ctx.fill();
    }
  }
  for(const e of city.exits??[]){
    if(e.kind==='ocean')continue;
    ctx.beginPath();
    const begin=city.geography?.valley?start-12:-88;
    for(const side of [1,-1]){
      for(let i=0;i<=96;i++){
        const d=begin+(660-begin)*(side===1?i:96-i)/96;
        const p=point(e.side,center(e,d)+side*(city.geography?.valley?highwaySection(e,d).half:10),d);
        ctx.lineTo(p.x,p.y);
      }
    }
    ctx.fillStyle='#ae8040';ctx.fill();
  }
  ctx.restore();
}
