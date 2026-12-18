import assert from 'node:assert/strict';
import { register } from 'node:module';
import * as THREE from 'three';
import { STREET_PROPS } from '../src/shared/packs';
import { Breakables } from '../src/shared/world/breakables';
import { generateCity } from '../src/shared/world/city';
import { Hedges } from '../src/shared/world/hedges';
import { newBody } from '../src/shared/sim/physics';
import { EntityStore } from '../src/client/net/entities';
register('./tests/asset-url.mjs',import.meta.url);
const { StreetPropsView }=await import('../src/client/render/breakables');
const { HedgeView }=await import('../src/client/render/hedgeView');
const { TileBatches }=await import('../src/client/render/tileBatches');
const city=generateCity(1337), props=new Breakables(city);
function hits(id:string,alt:number){
  const i=props.list.findIndex(p=>STREET_PROPS[p.kind].id===id);
  assert.ok(i>=0);
  const p=props.list[i], b=newBody(p.x-2,p.y);
  b.vx=1; b.alt=alt;
  props.meet(b,2,.8,k=>k===i,()=>assert.fail());
  return b.vx===0;
}
assert.ok(!hits('wall_lamp',0));
assert.ok(hits('hydrant',0) && !hits('hydrant',1));
assert.ok(hits('lamp',1));
const h=props.list.find(p=>STREET_PROPS[p.kind].id==='hydrant')!;
const scene=new THREE.Scene(), batches=new TileBatches();
const view=new StreetPropsView(scene,{list:[h]} as Breakables,batches);
const cam=new THREE.PerspectiveCamera(70,1,.1,150);
const m=new THREE.Matrix4();
function visible(x:number){
  cam.position.set(x,2,h.y+8);cam.lookAt(x,0,h.y);cam.updateMatrixWorld();
  view.update(.1,cam.position);
  batches.prepare(scene,cam,true,null);
  return scene.children.some(child=>{
    const mesh=child as THREE.InstancedMesh;
    if(!mesh.visible || !mesh.count) return false;
    mesh.getMatrixAt(0,m);
    return Math.abs(m.elements[12]-h.x)<.01 && Math.abs(m.elements[14]-h.y)<.01 && m.elements[5]>.5;
  });
}
let now=0;
const clock=Object.getOwnPropertyDescriptor(performance,'now');
Object.defineProperty(performance,'now',{configurable:true,value:()=>now});
try {
  assert.ok(visible(h.x) && !visible(h.x+900) && visible(h.x));
  view.setDown([]);
  view.knock(0,0);
  assert.ok(!view.standing(0));
  now+=2000;
  assert.ok(visible(h.x) && view.standing(0));
  view.knock(0,0); view.setDown([[0,0]]);
  now+=2000; visible(h.x);
  assert.ok(!view.standing(0));
  view.setDown([]);
  assert.ok(view.standing(0) && visible(h.x));
  const hedges=new Hedges(city), tiles=new TileBatches();
  const hedgeView=new HedgeView(hedges,tiles);
  tiles.build(new THREE.Scene());
  hedgeView.setFlat([[0,5]],20);
  hedgeView.broke(0);
  now+=2000;
  hedgeView.update(.1,new EntityStore(),{x0:0,x1:0,y0:0,y1:0});
  assert.equal(hedges.flat[0],.25);
  hedgeView.broke(1);
  hedgeView.setFlat([[1,20]],20);
  now+=2000;
  hedgeView.update(.1,new EntityStore(),{x0:0,x1:0,y0:0,y1:0});
  assert.equal(hedges.flat[1],1);
} finally {
  if(clock) Object.defineProperty(performance,'now',clock);
  else Reflect.deleteProperty(performance,'now');
}
console.log('Street prop clearance, distance return, prediction expiry and confirmed knockdowns passed.');
