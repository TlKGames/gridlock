import assert from 'node:assert/strict';
import * as THREE from 'three';
import { frontier } from '../src/client/render/frontier';
import { generationFor, landmarks, defaultLandscape, cleanLandscape, sameLandscape } from '../src/shared/landscape';
import { VEHICLES,SERVICES,ZONES } from '../src/shared/packs';
import { REGIONS,type Region } from '../src/shared/regions';
import { newBody,stepVehicle,emptyControls } from '../src/shared/sim/physics';
import { generateCity,CityMap } from '../src/shared/world/city';
import { StaticWorld } from '../src/shared/world/collision';
import { reliefOf } from '../src/shared/world/districtRelief';
import { bearing,center,edge,point,spanOf,terrain,shoreStart } from '../src/shared/world/frontier';

const regions=Object.keys(REGIONS) as Region[];
const on=Object.fromEntries(landmarks.map(k=>[k,'On']));
// Preserve the original regional generator regression suite for version 2 saves.
// New coastline cuts and bridge geometry are covered by watershed.ts.
const settings=(seed:number,region:Region)=>({...defaultLandscape(),generation:{...generationFor(seed,on,region)!,version:2 as const}});
assert(!sameLandscape(settings(8,'plains'),settings(8,'atlantic')));
assert(!sameLandscape(settings(8,'plains'),{...defaultLandscape(),generation:generationFor(8,on)}));
for(let i=0;i<256;i++){
  for(const region of ['plains','southwest','mountains'] as const)assert(!terrain(i,region).includes('ocean'));
  assert(!terrain(i,'gulf').includes('mountains'));
}
const corners=new Set<string>();
for(const [seed,region] of regions.entries()){
  const landscape=settings(seed,region);
  assert.deepEqual(cleanLandscape(JSON.parse(JSON.stringify(landscape))),landscape);
  const c=generateCity(seed,{landscape}),map=new CityMap(c);
  assert.equal(c.region,region);
  assert.deepEqual(c.exits!.map(e=>e.kind),terrain(seed,region));
  assert(c.airports?.length && c.circuits?.length && c.railway?.stations.length);
  const runway=c.airports[0].runway;
  corners.add([runway.x0>1500,runway.y0>1000].join());
  for(const key of ['prison','casino','swiftbox','zoo'])assert(c.services.some(p=>SERVICES[p.spec].id===key),key);
  assert(c.blocks.some(b=>ZONES[b.zone].id==='base'));
  assert([...reliefOf(c)!.bends.values()].some(b=>!b.seg.bridge));
  for(const e of c.exits!){
    if(e.kind==='ocean')continue;
    for(let d=shoreStart()+1;d<380;d+=5){
      const p=point(e.side,center(e,d),d),q=point(e.side,spanOf(e)/2,d);
      assert(edge(c,p.x,p.y)?.road && !map.isWater(p.x,p.y));
      assert(!map.isWater(q.x,q.y));
    }
    assert(Math.abs(center(e,94)-e.at)>=12);
    assert.equal(center(e,240),e.at);
  }
  if(region==='plains'){
    const scene=new THREE.Scene(),w=new StaticWorld(c);
    frontier(scene,c);
    scene.updateMatrixWorld(true);
    const ray=new THREE.Raycaster();
    for(const [i,e] of c.exits!.entries()){
      const ground=scene.children[i].children[2];
      for(const d of [2.24,62.8,193.2,318.66,379.9])for(const delta of [-158,-47,61,141]){
        const p=point(e.side,center(e,d)+delta,d);
        ray.set(new THREE.Vector3(p.x,100,p.y),new THREE.Vector3(0,-1,0));
        const hit=ray.intersectObject(ground)[0];
        assert(hit && Math.abs(hit.point.y-w.flightFloor(p.x,p.y))<.001,JSON.stringify({p,d,delta,side:e.side}));
      }
    }
    for(const node of c.nodes){
      if(node.x!==c.xs[0].pos && node.y!==c.ys[0].pos)continue;
      for(const dx of [-6,0,6])for(const dy of [-6,0,6])
        assert.equal(reliefOf(c)!.height(node.x+dx,node.y+dy),0);
    }
  }
  if(region!=='mountains')continue;
  const scene=new THREE.Scene();
  const advance=frontier(scene,c);
  advance(215,391);
  assert.equal(scene.children.length,4);
  for(const group of scene.children){
    const surfaces=group.children.filter(o=>o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) as THREE.Mesh[];
    const bounds=surfaces.map(s=>{s.geometry.computeBoundingBox();return s.geometry.boundingBox!;});
    assert(bounds[0].min.z<=shoreStart() && bounds[0].max.z>bounds[1].max.z);
  }
  const world=new StaticWorld(c);
  const heli=VEHICLES.find(v=>v.movement==='rotor')!;
  const e=c.exits!.find(e=>e.kind==='mountains')!;
  const angle=bearing(e.side),pos=point(e.side,e.at+190,0);
  const b=newBody(pos.x,pos.y,angle);
  b.alt=45-world.flightFloor(b.x,b.y);
  let high=0,low=Infinity;
  for(let i=0;i<425;i++){
    stepVehicle(b,heli,{...emptyControls(),throttle:1},1/30,world,true);
    const ground=world.flightFloor(b.x,b.y);
    high=Math.max(high,ground);low=Math.min(low,ground);
    assert(Math.abs(ground+b.alt-45)<1e-6);
    assert.equal(b.angle,angle);
  }
  assert(high-low>3);
}
assert(corners.size>=3);
console.log('Regional terrain, landmarks, highway geometry and level helicopter flight passed');
