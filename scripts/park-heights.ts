import assert from 'node:assert/strict';
import {register} from 'node:module';
import * as THREE from 'three';
import {generateCity, CityMap} from '../src/shared/world/city';
import {parkPieces} from '../src/shared/world/parkLayout';
import {outdoorSeatsNear} from '../src/shared/world/seats';
import {streetLift} from '../src/shared/world/pavement';
import {streetGrades} from '../src/shared/world/streetGrades';
import {groundAt,installGroundLift,installTerrain} from '../src/shared/world/terrain';
import {coastLift} from '../src/shared/world/coastHeight';
import {buildParkBenches} from '../src/client/render/parkBenches';
import {addBasins} from '../src/client/render/basinWater';
import type {Model} from '../src/client/render/models';
register('./tests/asset-url.mjs',import.meta.url);
const {buildParks}=await import('../src/client/render/parkView');
const city=generateCity(1337), map=new CityMap(city), grades=streetGrades(map);
installTerrain(city.terrain);
installGroundLift((x,y)=>streetLift(map,x,y)+grades.surface(x,y)+coastLift(map,x,y));
const pieces=parkPieces(city), benches=pieces.filter(p=>p.kind==='bench'), fountains=pieces.filter(p=>p.kind==='fountain');
for(const items of [benches,fountains]) {
  const heights=items.map(p=>groundAt(p.x,p.y));
  console.log(items[0].kind,items.length,'height range',Math.min(...heights),Math.max(...heights),'over 1m',heights.filter(h=>h>1).length);
}
const scene=new THREE.Scene(), test:Model={parts:[{geometry:new THREE.BoxGeometry(),color:new THREE.Color(),role:'fixed',material:'bench'}],anim:[]};
assert.ok(buildParkBenches(scene,pieces,()=>test));
const matrix=new THREE.Matrix4();
for(const group of scene.children){
  assert.equal(group.children.length,3);
  for(const child of group.children) {
    const mesh=child as THREE.InstancedMesh;
    for(let i=0;i<mesh.count;i++){
      mesh.getMatrixAt(i,matrix);
      const [x,y,z]=new THREE.Vector3().setFromMatrixPosition(matrix).toArray();
      assert.ok(outdoorSeatsNear(city,x,z,1).length>=2);
      assert.ok(Math.abs(y-groundAt(x,z))<.005,'buried bench');
    }
  }
}
const fallback=new THREE.Scene();
buildParks(fallback,city);
addBasins(scene,city);

// Waterfront plaza between Ashgrove and Herring Quay. The seat query
// used these positions before the models were raised to the same level.
const plaza=fountains.find(p=>Math.hypot(p.x-1021.4,p.y-1905)<.5)!;
assert.ok(plaza && groundAt(plaza.x,plaza.y)>2.5);
const seats=benches.filter(p=>Math.hypot(p.x-plaza.x,p.y-plaza.y)<7);
assert.equal(seats.length,4);
const spray=scene.getObjectByName('Fountain spray') as THREE.InstancedMesh;
const bowls=scene.getObjectByName('Fountain bowls') as THREE.InstancedMesh;
assert.equal(spray.count,fountains.length);
assert.equal(bowls.count,3*fountains.length);
for(const [i,p] of fountains.entries()){
  const z=groundAt(p.x,p.y);
  spray.getMatrixAt(i,matrix);
  assert.ok(Math.abs(matrix.elements[13]-z)<.001);
  bowls.getMatrixAt(3*i,matrix);
  assert.ok(Math.abs(matrix.elements[13]-z-.414)<.001);
}
const bases=new Set<string>();
const key=(x:number,y:number,z:number)=>[x,y,z].map(n=>Math.round(n*10)).join(',');
for(const child of fallback.children){
  if(!(child instanceof THREE.InstancedMesh))continue;
  for(let i=0;i<child.count;i++){
    child.getMatrixAt(i,matrix);
    const e=matrix.elements;
    bases.add(key(e[12],e[13],e[14]));
  }
}
for(const p of [...seats,plaza])assert.ok(bases.has(key(p.x,groundAt(p.x,p.y),p.y)));
console.log('Herring Quay benches, fountain base, water and jets aligned at',groundAt(plaza.x,plaza.y));
