import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { stepPedBody } from '../src/server/game/systems/movement';
import { depthAt, SWIM_DEPTH, poolAt, waterPace } from '../src/shared/world/bathymetry';
import { yardBack } from '../src/shared/world/yardLayout';
import { newBody, stepFoot, DT } from '../src/shared/sim/physics';
import { castAt } from '../src/shared/fishing';

const room=new Room('SWIM',1337),w=room.world;
const player=room.join('Brook',{send(){},close(){}});
room.stop();
if(typeof player==='string')throw Error(player);
const p=w.peds.get(player.pid)!,b=p.body,map=w.map;
const pool=w.city.lots.filter(l=>l.use==='yard').map(l=>yardBack(l).pool).find(Boolean)!;
const y=(pool.y0+pool.y1)/2,x=pool.x1-.6;
assert(poolAt(map,x,y));
assert(depthAt(map,x,y)>SWIM_DEPTH && depthAt(map,pool.x0+.4,y)<SWIM_DEPTH);
assert.equal(depthAt(map,pool.x0-.1,y),0);
assert(!map.isWater(x,y)&&!castAt(map,w.statics,x,y));
const r=w.map.river!;
assert(depthAt(map,map.shore.lo+2,(r.y0+r.y1)/2)>2);
for(const a of w.city.inland!){
  const x=(a.x0+a.x1)/2,y=(a.y0+a.y1)/2;
  assert(depthAt(map,x,y)>.5,a.kind);
  assert(depthAt(map,a.outline[0].x,a.outline[0].y)<.1);
}
const beach=w.city.beaches![0],q=beach.rect;
const dx=beach.shore==='w'?-1:beach.shore==='e'?1:0,dy=beach.shore==='n'?-1:beach.shore==='s'?1:0;
const px=dx<0?q.x0:dx>0?q.x1:(q.x0+q.x1)/2;
const py=dy<0?q.y0:dy>0?q.y1:(q.y0+q.y1)/2;
const h=(d:number)=>depthAt(map,px+d*dx,py+d*dy);
assert(h(-1)===0&&h(1)>0&&h(1)<SWIM_DEPTH&&h(16)>SWIM_DEPTH&&h(24)>h(16));
Object.assign(b,newBody(px-dx,py-dy));
p.ctl.mx=dx;p.ctl.my=dy;
const pred={...b};
for(let i=0;i<360;i++){
  stepFoot(pred,p.ctl,waterPace(map,pred,4,false),DT,w.statics,false);
  stepPedBody(w,p,DT,4);
}
assert.equal(b.x,pred.x);assert.equal(b.y,pred.y);
assert(p.swimT>1.5&&!p.dead);
assert(waterPace(map,b,4,true)>waterPace(map,b,4,false));
p.ctl.mx=p.ctl.my=0;
for(let i=0;i<180;i++)stepPedBody(w,p,DT,4);
assert(!p.dead);
p.ctl.mx=-dx;p.ctl.my=-dy;
for(let i=0;i<400&&depthAt(map,b.x,b.y)>0;i++)stepPedBody(w,p,DT,4);
assert(!p.dead && !p.swimT && depthAt(map,b.x,b.y)===0);
console.log('Pool, lake, river, creek, pond and sloping beach depths, predicted entry, swim, tread and exit passed.');
