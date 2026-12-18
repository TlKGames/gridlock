import type {City} from '../../shared/world/cityTypes';
import {center,point,spanOf,startOf} from '../../shared/world/frontier';

export function borderArt(ctx:CanvasRenderingContext2D,city:City){
  ctx.save();
  for(const e of city.exits??[]){
    if(e.kind==='ocean')continue;
    const start=startOf(city),span=spanOf(e);
    ctx.fillStyle={forest:'#233e29',mountains:'#504d47',prairie:'#777b4c',desert:'#965f42'}[e.kind];
    ctx.beginPath();
    for(const [at,d] of [[-start,start],[span+start,start],[span+650,650],[-650,650]]){
      const p=point(e.side,at,d);
      ctx.lineTo(p.x,p.y);
    }
    ctx.fill();
    ctx.strokeStyle='#ae8040';
    ctx.lineWidth=20;
    ctx.beginPath();
    for(let d=-88;d<=660;d+=8){
      const p=point(e.side,center(e,d),d);
      ctx.lineTo(p.x,p.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
