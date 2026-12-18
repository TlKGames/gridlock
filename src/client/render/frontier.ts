import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { bearing, point, horizontal, type Exit } from '../../shared/world/frontier';
import { MAP_H, MAP_W } from '../../shared/world/worldSpec';

// Local +Z points out of town. Repeat a full section of highway at the
// horizon so scenery moves while the vehicle stays inside the network grid.
export function frontier(scene:THREE.Scene,city:City){
  const bands:{exit:Exit;strip:THREE.Group}[]=[];
  for(const exit of city.exits??[]){
    if(exit.kind==='ocean')continue;
    const root=new THREE.Group(),strip=new THREE.Group();
    const origin=point(exit.side,exit.at,0);
    root.position.set(origin.x,0,origin.y);
    root.rotation.y=Math.PI/2-bearing(exit.side);
    scene.add(root);
    root.add(strip);
    bands.push({exit,strip});
    const span=horizontal(exit.side)?MAP_W:MAP_H;
    const offset=(span/2-exit.at)*(exit.side==='south'||exit.side==='west'?1:-1);
    const block=(w:number,h:number,d:number,x:number,y:number,z:number,color:number)=>{
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshLambertMaterial({color}));
      mesh.position.set(x,y,z);mesh.receiveShadow=true;root.add(mesh);
    };
    block(span+60,4,1200,offset,-2,630,exit.kind==='forest'?0x495634:0x666359);
    block(20,2,1180,0,-.96,502,0x383c40);
    for(const s of [-1,1]){
      block(.15,.012,1176,s*.16,.049,502,0xffcf55);
      block(.16,.012,1176,s*8,.049,502,0xf2efe0);
      block(.35,.85,1176,s*9.8,.43,502,0x8b9291);
    }
    const rng=new Rng(city.seed^Math.round(exit.at));
    const dummy=new THREE.Object3D();
    const batch=(group:THREE.Group,geo:THREE.BufferGeometry,count:number,place:(i:number)=>number)=>{
      const m=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({flatShading:true}),count);
      for(let i=0;i<count;i++){
        const color=place(i);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,new THREE.Color(color));
      }
      group.add(m);
    };
    batch(root,new THREE.BoxGeometry(),24,i=>{
      dummy.position.set(i%2?4:-4,.056,-88+12*Math.floor(i/2));
      dummy.scale.set(.16,.012,4);return 0xd6d6ca;
    });
    batch(strip,new THREE.BoxGeometry(),200,i=>{
      dummy.position.set(i%2?4:-4,.056,56+12*Math.floor(i/2));
      dummy.scale.set(.16,.012,4);return 0xd6d6ca;
    });
    batch(strip,new THREE.BoxGeometry(),200,i=>{
      dummy.position.set(i%2?9.6:-9.6,.97,56+12*Math.floor(i/2));
      dummy.scale.set(.22,.4,.24);return 0xffbc47;
    });
    // Dense roadside pines alternate in height and tint. Each 120m repeat
    // has the same silhouette at the wrap point.
    const forest=exit.kind==='forest';
    const trees=Array.from({length:96},(_,i)=>({x:(i%2?1:-1)*rng.range(17,98),z:rng.range(0,120),h:rng.range(7,forest?22:12),color:rng.pick([0x183c2a,0x315332,0x486340])}));
    batch(strip,new THREE.ConeGeometry(1,1,6),trees.length*9,i=>{
      const t=trees[i%trees.length];
      dummy.position.set(t.x,t.h*.48,156+t.z+120*Math.floor(i/trees.length));
      dummy.scale.set(t.h*.22,t.h,t.h*.22);return t.color;
    });
    batch(root,new THREE.ConeGeometry(1,1,forest?6:9),forest?7800:1300,()=>{
      const x=rng.range(-span/2,span/2)+offset;
      const d=rng.range(42,1060), radius=forest?rng.range(3,9):rng.range(41,103);
      const h=forest?radius*3:rng.range(35,71);
      dummy.position.set(Math.abs(x)<radius+15?Math.sign(x)*(radius+15):x,h/2-1,Math.max(d,radius+28));
      dummy.scale.set(radius,h,radius);dummy.rotation.y=rng.range(0,6);
      return forest?rng.pick([0x244128,0x345137,0x4a6038]):rng.pick([0x72716a,0x82796d,0x5b6359,0x656462]);
    });
  }
  return (dx:number,dy:number)=>{
    for(const {exit,strip} of bands){
      const a=bearing(exit.side);
      strip.position.z=-Math.max(0,dx*Math.cos(a)+dy*Math.sin(a))%120;
    }
  };
}
