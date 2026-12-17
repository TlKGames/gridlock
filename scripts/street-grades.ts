import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CityMap,generateCity } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { Alignment } from '../src/shared/world/alignment';
import { GUTTER, RUN, streetGrades } from '../src/shared/world/streetGrades';
import { LEVEL_BAND, floorOf, groundOf, onFloor } from '../src/shared/world/levels';
import { KERB_H,streetLift } from '../src/shared/world/pavement';
import { installGroundLift,groundAt } from '../src/shared/world/terrain';
import { VEHICLES,vehicleIndex } from '../src/shared/packs';
import { newRide,rideOver } from '../src/client/render/vehicleRide';
import { streetGround } from '../src/client/render/streetGround';
import { GroundAtlas } from '../src/client/render/groundAtlas';
import { streetDrainage } from '../src/client/render/streetDrainage';

const close=(a:number,b:number,tolerance=1e-6)=>assert(Math.abs(a-b)<tolerance,a+' vs '+b);
const controls=[{x:0,y:0,z:0},{x:10,y:0,z:0},{x:20,y:0,z:2},{x:30,y:0,z:2},
  {x:40,y:0,z:2},{x:50,y:10,z:2},{x:50,y:20,z:2}];
const line=new Alignment(controls,.25);
close(line.at(15).z,1);close(line.at(15,3).y,3);close(line.at(1000).y,20);
close(line.project(15,-2).offset,-2);
assert(line.at(15).grade>.09&&line.length>58);
for(let d=0;d<line.length;d+=.35){
  const p=line.at(d,1),q=line.project(p.x,p.y);
  close(q.distance,d,.025);close(q.offset,1,.002);
}
assert.throws(()=>new Alignment(controls,0));
assert.throws(()=>new Alignment(controls.slice(1)));
const sedan=VEHICLES[vehicleIndex('sedan')];
for(const [seed,suburbanLayout] of [[1337,2],[1337,1],[42,2]] as const){
  const city=generateCity(seed,{suburbanLayout}),map=new CityMap(city),world=new StaticWorld(city,true);
  assert.equal(floorOf(map.shore.hiX),0);
  assert.deepEqual(groundOf(onFloor(2984,101,3).x,101),{x:2984,y:101,f:3});
  const g=streetGrades(map);
  assert(g.sites.length>=2);
  assert.deepEqual(g.sites,streetGrades(new CityMap({...city})).sites);
  installGroundLift((x,y)=>streetLift(map,x,y)+g.surface(x,y));
  for(const b of city.buildings){
    const r=b.rect;
    for(const x of [r.x0,r.x1])for(const y of [r.y0,r.y1])assert.equal(g.height(x,y),0);
  }
  for(const {x,y,rise,halfY} of g.sites){
    close(g.height(x,y),rise);close(g.height(x+LEVEL_BAND,y),0);
    const pad=g.district!.height(x,y);
    close(world.groundAt(x,y),pad+rise);close(world.flightFloor(x,y),pad+rise-KERB_H);
    assert(g.height(x+20,y+halfY-GUTTER)<g.height(x+20,y)-.06);
    close(g.height(x+20,y+halfY+3),0);
    for(let u=-RUN;u<=RUN;u+=.5){
      close(world.flightFloor(x+u,y),groundAt(x+u,y));
      close(world.flightFloor(x,y+u),groundAt(x,y+u));
      const padAt=(a:number)=>{
        const p=g.district!.transform(a,y,true)??{x:a,y};
        return g.district!.height(p.x,p.y);
      };
      const cross=padAt(x+u+.5)-padAt(x+u-.5);
      assert(Math.abs(world.gradeAt(x+u,y,1,0)-cross)<.035);
    }
    for(const sign of [-1,1]){
      const ride=rideOver(newRide(),sedan,x+sign*27,y,0,10,1/60);
      assert(ride.p*sign*rise<0);close(ride.z,groundAt(x+sign*27,y),.01);
    }
  }
  console.log(seed,suburbanLayout,g.sites.length,'graded intersections');
  if(seed!==1337||suburbanLayout!==2)continue;
  const scene=new THREE.Scene();
  streetDrainage(scene,map);
  assert.equal(scene.children.length,g.sites.length);
  const {lo,hiX,hiY}=map.shore,atlas=new GroundAtlas(lo,hiX,hiY,map);
  const base=new THREE.Mesh(atlas);
  base.position.set((lo+hiX)/2,-KERB_H,(lo+hiY)/2);base.updateMatrixWorld();
  const ray=new THREE.Raycaster();ray.ray.direction.set(0,-1,0);
  let worst=0,samples=0;
  for(const {x,y} of g.sites){
    const i=Math.floor(x/64),j=Math.floor(y/64);
    ray.ray.origin.set(x,10,y);
    for(let k=0;k<2;k++){
      close(ray.intersectObject(base)[0].point.y,groundAt(x,y),.001);
      atlas.setDetailed(i,j,true);assert.equal(ray.intersectObject(base).length,0);
      atlas.setDetailed(i,j,false);
    }
    for(let u=Math.floor((x-RUN)/64);u*64<x+RUN;u++)for(let v=Math.floor((y-RUN)/64);v*64<y+RUN;v++){
      const geo=streetGround(map,u*64,v*64,64)!;
      const p=geo.attributes.position,n=geo.attributes.normal;
      for(let a=0;a<p.count;a+=3){
        if(n.getY(a)<.87)continue;
        const avg=(k:number)=>(p.array[3*a+k]+p.array[3*a+k+3]+p.array[3*a+k+6])/3;
        const px=u*64+32+avg(0),py=v*64+32+avg(2);
        if(!g.surface(px,py))continue;
        const error=Math.abs(avg(1)-groundAt(px,py));
        worst=Math.max(worst,error);
        samples++;
      }
    }
  }
  console.log(samples,'graded triangles, max height error',worst);
  assert(samples>1000&&worst<.02);
}
installGroundLift(null);
