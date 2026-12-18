import assert from 'node:assert/strict';
import * as T from 'three';
import { generateCity,CityMap } from '../src/shared/world/city';
import { defaultLandscape,generationFor } from '../src/shared/landscape';
import { StaticWorld } from '../src/shared/world/collision';
import { LEVEL_BAND } from '../src/shared/world/levels';
import { reliefOf } from '../src/shared/world/districtRelief';
import { KERB_H, station, survey } from '../src/shared/world/roadSurface';
import { streetGround } from '../src/client/render/streetGround';
import { GroundAtlas } from '../src/client/render/groundAtlas';
import { terrainCuts } from '../src/client/render/terrainCuts';

const close=(a:number,b:number,eps=1e-5)=>assert(Math.abs(a-b)<eps,a+' vs '+b);
for(const seed of [0,22,42]){
  const landscape={...defaultLandscape(),elevation:100,generation:generationFor(seed,{},'mountains')};
  const city=generateCity(seed,{landscape}), map=new CityMap(city);
  const field=reliefOf(city)!.mountains!, world=new StaticWorld(city);
  const height=(x:number,y:number)=>field.height(x,y);
  const peak=field.z.reduce((a,b)=>Math.max(a,b),0);
  assert(peak>50);
  for(const p of city.geography!.valley!.channel)assert.equal(height(p.x,p.y),0);
  for(const {rect:r} of [...city.buildings,...city.obstacles.filter(o=>o.kind==='container')]){
    const z=height((r.x0+r.x1)/2,(r.y0+r.y1)/2);
    for(const x of [r.x0,r.x1])for(const y of [r.y0,r.y1]){
      close(height(x,y),z);
      close(reliefOf(city)!.height(x+LEVEL_BAND,y),z);
    }
  }
  const plan=survey(city),tilts:number[]=[];
  let climb=0,grade=0,high=0;
  const probes:{x:number;y:number}[]=[];
  for(const s of city.segs){
    const r=plan.roads.get(s.id);
    const len=Math.hypot(s.x1-s.x0,s.y1-s.y0),dx=(s.x1-s.x0)/len,dy=(s.y1-s.y0)/len;
    for(let t=0;t<len;t+=2){
      const {x,y,nx,ny,half}=r?station(r,t):{x:s.x0+dx*t,y:s.y0+dy*t,nx:-dy,ny:dx,half:s.width/2};
      const w=.8*half;
      tilts.push(Math.abs(height(x+nx*w,y+ny*w)-height(x-nx*w,y-ny*w))/(2*w));
      const g=Math.abs(height(x+ny,y-nx)-height(x-ny,y+nx))/2;
      high=Math.max(high,height(x,y));grade=Math.max(grade,g);
      if(g>.05)climb+=2;
      if(r&&!s.bridge&&g>.04&&t>16&&t<len-16&&probes.length<12&&!probes.some(p=>Math.hypot(p.x-x,p.y-y)<60))
        probes.push({x,y});
    }
  }
  tilts.sort((a,b)=>a-b);
  const p99=tilts[Math.floor(.99*tilts.length)];
  console.log({seed,peak,high,climb,grade,p99,worst:tilts.at(-1),probes:probes.length});
  assert(high>12&&climb>2000&&grade<.15);
  assert(p99<.035&&tilts.at(-1)!<.09);
  assert(probes.length>=6);
  const ray=new T.Raycaster(),mat=new T.MeshBasicMaterial({side:T.DoubleSide});
  for(const {x,y} of probes){
    const a=Math.floor(x/64),b=Math.floor(y/64);
    const mesh=new T.Mesh(streetGround(map,a*64,b*64,64)!,mat);
    mesh.position.set(64*a+32,0,64*b+32);
    mesh.updateMatrixWorld();
    ray.set(new T.Vector3(x,peak+1,y),new T.Vector3(0,-1,0));
    close(ray.intersectObject(mesh)[0].point.y,world.flightFloor(x,y),.001);
    mesh.geometry.dispose();
  }
  if(seed===0){
    const {lo,hiX,hiY}=map.shore;
    const atlas=new GroundAtlas(lo,hiX,hiY,map);
    const mesh=new T.Mesh(atlas,mat);
    mesh.position.set((lo+hiX)/2,-KERB_H,(lo+hiY)/2);mesh.updateMatrixWorld();
    const {x,y}=probes[0],a=Math.floor(x/64),b=Math.floor(y/64);
    ray.set(new T.Vector3(x,peak+1,y),new T.Vector3(0,-1,0));
    close(ray.intersectObject(mesh)[0].point.y,world.flightFloor(x,y),.001);
    atlas.setDetailed(a,b,true);
    assert.equal(ray.intersectObject(mesh).length,0);
    atlas.setDetailed(a,b,false);
    close(ray.intersectObject(mesh)[0].point.y,world.flightFloor(x,y),.001);
    atlas.dispose();
    // Paint must not bridge a crease between any two lattice triangles.
    terrainCuts([{x,y},{x,y:y+.15},{x:x+96,y:y+87.15},{x:x+96,y:y+87}],
      (p,q,t)=>({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)}),points=>{
        const mid=(k:'x'|'y')=>points.reduce((s,p)=>s+p[k],0)/points.length;
        close(height(mid('x'),mid('y')),points.reduce((s,p)=>s+height(p.x,p.y),0)/points.length);
      });
  }
  mat.dispose();
}
