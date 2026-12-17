import assert from 'node:assert/strict';
import { World } from '../src/server/game/world';
import { depthAt } from '../src/shared/world/bathymetry';
import { bankBed, beachBed, coastLift, seaHeight, setTide, tideAt, waterLevel } from '../src/shared/world/coastHeight';
import { LEVEL_BAND } from '../src/shared/world/levels';

const w=new World(1337), {map,city,statics}=w, {lo}=map.shore, r=map.river!;
const close=(a:number,b:number)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
const other={...city};
setTide(other,360);
const bridge=city.bridges[0],bx=(bridge.x0+bridge.x1)/2,by=(r.y0+r.y1)/2;
const deck=statics.groundAt(bx,by),d=map.docks[0],dx=(d.x0+d.x1)/2,dy=(d.y0+d.y1)/2;
const lake=city.inland![0],lx=(lake.x0+lake.x1)/2,ly=(lake.y0+lake.y1)/2;
const inland=depthAt(map,lx,ly);
assert(city.beaches?.length);
for(const t of [0,180,360,540,720]){
  w.gameMinutes=t;
  const z=seaHeight(city);
  close(z,tideAt(t+720));close(seaHeight(other),-1.32);
  close(waterLevel(map,lo-40,by),z);close(waterLevel(map,bx,by),z);
  close(waterLevel(map,lx,ly),0);close(depthAt(map,lx,ly),inland);
  close(statics.groundAt(bx,by),deck);close(coastLift(map,dx,dy),0);
  close(coastLift(map,LEVEL_BAND+1,by),0);
  assert(!map.isWater(dx,dy)&&!map.isWater(bx,by)&&statics.boatWater(bx,by));
  const rx=lo+35,ry=r.y0+.98;
  close(bankBed(map,rx,ry)!,-.86);
  close(statics.groundAt(rx,ry),-.86);
  close(depthAt(map,rx,ry),Math.max(0,z+.86));
  for(const {rect:q,shore} of city.beaches){
    const ax=shore==='w'?-1:shore==='e'?1:0,ay=shore==='n'?-1:shore==='s'?1:0;
    const x=ax<0?q.x0:ax>0?q.x1:(q.x0+q.x1)/2;
    const y=ay<0?q.y0:ay>0?q.y1:(q.y0+q.y1)/2;
    const depth=ax?q.x1-q.x0:q.y1-q.y0;
    const at=(s:number,u=0):[number,number]=>[x+s*ax+u*Math.abs(ay),y+s*ay+u*Math.abs(ax)];
    const ridge=(depth-5)*.33-depth;
    assert(statics.groundAt(...at(ridge,15))>statics.groundAt(...at(ridge))+.5);
    close(statics.gradeAt(x,y,ax,ay),-.09);
    for(let s=-5;s<=6;s+=.25){
      const p=at(s),bed=beachBed(city,...p)!;
      close(bed,-1-.09*s);close(statics.groundAt(...p),bed);
      close(depthAt(map,...p),Math.max(0,z-bed));
      if(Math.abs(z-bed)>.001){
        assert.equal(map.isWater(...p),bed<z);
        assert.equal(statics.boatWater(...p),bed<z);
      }
    }
    close(depthAt(map,...at(6)),depthAt(map,...at(6.000001)));
  }
}
console.log('Tidal beaches, grades, banks, boat clearance, river, bridges, docks and isolated water passed.');
