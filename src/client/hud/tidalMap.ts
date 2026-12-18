import {point,horizontal,roadRect} from '../../shared/world/frontier';
import {MAP_H,MAP_W} from '../../shared/world/worldSpec';
import {shelf,fall} from '../../shared/world/riverIslands';
import { head, closedRoad, floodplain } from '../../shared/world/flood';
import {reliefOf} from '../../shared/world/districtRelief';
import type { CityMap } from '../../shared/world/city';
import { armored, bankLine, BEACH_GRADE, MEAN_SEA, seaHeight, tidal } from '../../shared/world/coastHeight';
import { beachContour, channelOf } from '../../shared/world/shoreContours';

// Cache only the changing shore strip. The full map and rotating radar share
// the same paths, without repainting buildings or reading back canvas pixels.
interface Contours { level:number; sand:Path2D; bank:Path2D }
const cache=new WeakMap<CityMap,Contours>();
function contours(map:CityMap,level:number){
  const bank=new Path2D(),sand=new Path2D(),r=map.river;
  for(const a of map.city.islands??[]){
    const radius=Math.min(1,shelf-level/fall);
    sand.moveTo(a.x+a.rx*radius,a.y);
    sand.ellipse(a.x,a.y,a.rx*radius,a.ry*radius,0,0,Math.PI*2);
  }
  for(const beach of map.city.beaches??[]){
    const f=beachContour(beach);
    const n=Math.ceil(f.length/2);
    sand.moveTo(...f.at(0,0));
    for(let i=0;i<=n;i++){
      const u=f.length*i/n;
      sand.lineTo(...f.at(u,Math.max(0,f.reach(u)+(MEAN_SEA-level)/BEACH_GRADE)));
    }
    sand.lineTo(...f.at(f.length,0));
    sand.closePath();
  }
  if(r){
    const c=channelOf(map),cut=bankLine(level);
    for(const sign of [1,-1]){
      const y=sign===1?r.y0:r.y1;
      let open=false;
      for(let i=0;i<c.count;i++){
        const x=map.shore.lo+i*c.step;
        if(armored(map,x+c.step/2,y+sign*.12)){
          if(!open){
            bank.moveTo(x,y);
            bank.lineTo(x,y+sign*cut*c.scale(x,sign===1));
          }
          bank.lineTo(x+c.step,y+sign*cut*c.scale(x+c.step,sign===1));
          open=true;
        }else if(open){
          bank.lineTo(x,y);bank.closePath();open=false;
        }
      }
      if(open){bank.lineTo(map.shore.hiX,y);bank.closePath();}
    }
  }
  return {level,bank,sand};
}

export function tidalMap(ctx:CanvasRenderingContext2D,map:CityMap,x:number,y:number,scale:number){
  if(!tidal(map.city))return;
  const level=seaHeight(map.city);
  let paths=cache.get(map);
  if(!paths||Math.abs(paths.level-level)>.01){
    paths=contours(map,level);
    cache.set(map,paths);
  }
  ctx.save();
  ctx.translate(x,y);ctx.scale(scale,scale);
  for(const e of map.city.exits??[]){
    if(e.kind==='ocean')continue;
    const start=point(e.side,0,30),end=point(e.side,horizontal(e.side)?MAP_W:MAP_H,650);
    ctx.fillStyle=e.kind==='forest'?'#233e29':'#504d47';
    ctx.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);
    const r=roadRect(e);
    ctx.fillStyle='#ae8040';
    ctx.fillRect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);
  }
  ctx.fillStyle='#8a7a58';ctx.fill(paths.sand);
  ctx.fillStyle='#777b5b';ctx.fill(paths.bank);
  if(head(map.city))drawFlood(ctx,map,scale);
  ctx.restore();
}

const alerts=new WeakMap<CityMap,{level:number;wet:Path2D;closed:Path2D}>();
function drawFlood(ctx:CanvasRenderingContext2D,map:CityMap,scale:number){
  const level=head(map.city);
  let paths=alerts.get(map);
  if(!paths || paths.level!==level){
    const wet=new Path2D(),closed=new Path2D(),field=reliefOf(map.city);
    for(const b of floodplain(map))for(const id of b.wet){
      if(b.costs[id]>=level*100)break;
      const x=b.x0+(id%b.cols)*b.dx,y=b.y0+Math.floor(id/b.cols)*b.dy;
      wet.rect(x-b.dx/2,y-b.dy/2,b.dx,b.dy);
    }
    for(const s of map.city.segs)if(closedRoad(map.city,s)){
      const steps=Math.ceil(Math.hypot(s.x1-s.x0,s.y1-s.y0)/6)||1;
      closed.moveTo(s.x0,s.y0);
      for(let i=1;i<=steps;i++){
        const x=s.x0+(s.x1-s.x0)*i/steps,y=s.y0+(s.y1-s.y0)*i/steps;
        const p=field?.transform(x,y)??{x,y};
        closed.lineTo(p.x,p.y);
      }
    }
    alerts.set(map,paths={level,wet,closed});
  }
  ctx.fillStyle='rgba(26,159,205,.44)';ctx.fill(paths.wet);
  ctx.lineWidth=Math.max(2.5/scale,3);
  ctx.strokeStyle='#ff593d';ctx.stroke(paths.closed);
}
