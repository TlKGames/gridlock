import type { CityMap } from '../../shared/world/city';
import { armored, bankLine, BEACH_GRADE, MEAN_SEA, seaHeight, tidal } from '../../shared/world/coastHeight';
import { beachContour, channelOf } from '../../shared/world/shoreContours';

// Cache only the changing shore strip. The full map and rotating radar share
// the same paths, without repainting buildings or reading back canvas pixels.
interface Contours { level:number; sand:Path2D; bank:Path2D }
const cache=new WeakMap<CityMap,Contours>();
function contours(map:CityMap,level:number){
  const bank=new Path2D(),sand=new Path2D(),r=map.river;
  for(const beach of map.city.beaches??[]){
    const f=beachContour(beach);
    const n=Math.ceil(f.length/2);
    sand.moveTo(...f.at(0,0));
    for(let i=0;i<=n;i++){
      const u=f.length*i/n;
      sand.lineTo(...f.at(u,f.reach(u)+(MEAN_SEA-level)/BEACH_GRADE));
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
  ctx.fillStyle='#8a7a58';ctx.fill(paths.sand);
  ctx.fillStyle='#777b5b';ctx.fill(paths.bank);
  ctx.restore();
}
