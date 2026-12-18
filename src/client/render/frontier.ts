import { withSnow } from './seasonLook';
import { riverDistance } from '../../shared/world/watershed';
import { cutValley } from './valleyMask';
import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { highwaySection,shoreStart,bearing, point, center, borderHeight, borderVertex, station, columns, rowStep, corner, spanOf, startOf, type Exit } from '../../shared/world/frontier';

const palette={forest:0x496134,mountains:0x777467,prairie:0x989554,desert:0xbe9063,ocean:0xb29e76};
const horizon=1800;
function surface(root:THREE.Group,p:number[],rgb:number[],idx:number[],city?:City){
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide}));
  if(city)cutValley(mesh.material,city);
  else withSnow(mesh.material);
  mesh.receiveShadow=true;
  root.add(mesh);
}
function quad(indices:number[],i:number,n:number){
  indices.push(i,i+n,i+1,i+1,i+n,i+n+1);
}

// Local +Z points out of town. The axis sign converts map stations to local X.
function countryside(root:THREE.Group,city:City,e:Exit,sign:number){
  const start=startOf(city);
  const p:number[]=[],rgb:number[]=[],idx:number[]=[];
  // Pin columns to the road to keep the flat shoulder intact at all
  // distances, including where coarse triangles span an entire hillside.
  const left=columns(e,true),right=columns(e,false);
  const extra=city.geography?.valley?2:0;
  const count=left+right+1+extra;
  for(let d=start; ;d=Math.min(horizon,d+(d<540?rowStep:45))){
    for(let i=0;i<=count;i++){
      const under=i>left&&i<=left+extra;
      const at=under?center(e,d)+(i===left+1?-1:1)*highwaySection(e,d).half:
        station(e,d,i<=left,i<=left?i:i-left-1-extra);
      const {neighbour,mix}=corner(city,e,at,d);
      const world=point(e.side,at,d);
      const color=new THREE.Color(palette[e.kind]).lerp(new THREE.Color(palette[neighbour.kind]),mix);
      const z=under?Math.min(0,highwaySection(e,d).z-.025):borderVertex(city,e,at,d);
      const prairie=(e.kind==='prairie'?1-mix:0)+(neighbour.kind==='prairie'?mix:0);
      if(prairie){
        const patch=.5+.25*Math.sin(world.x*.035+world.y*.022)+.25*Math.cos(world.y*.056-world.x*.01);
        color.lerp(new THREE.Color(0x648244),prairie*(.55*patch+.32*Math.max(0,1-(d-start)/80)));
      }
      color.multiplyScalar(.92+.105*Math.cos(world.x*.071+world.y*.05)+z*.009);
      if(i<count&&d<horizon)quad(idx,p.length/3,count+1);
      p.push(sign*(at-e.at),z,d);
      rgb.push(color.r,color.g,color.b);
    }
    if(d===horizon)break;
  }
  surface(root,p,rgb,idx,city);
}

function highway(root:THREE.Group,e:Exit,sign:number,formed:boolean){
  const p:number[]=[],rgb:number[]=[],idx:number[]=[];
  const band=(from:number,to:number,left:number,right:number,h:number,top:number,tint:number)=>{
    const color=new THREE.Color(tint);
    if(formed)from=Math.max(from,shoreStart());
    for(let d=from; ;d=Math.min(to,d+3)){
      const x=sign*(center(e,d)-e.at);
      const taper=1+(Math.min(1,(e.width??20)/20)-1)*Math.max(0,(-d-40)/48);
      if(d<to)quad(idx,p.length/3,2);
      const guard=Math.abs(left)>9.5 && Math.abs(right)>9.5 && left*right>0;
      const ramp=guard?Math.min(1,Math.max(0,(d+57)/24)):1;
      const flare=guard?Math.sign(left)*1.6*(1-ramp)**2:0;
      const section=highwaySection(e,d);
      const across=(v:number)=>{
        if(!formed)return v*taper;
        const a=Math.abs(v);
        if(a<1)return v;
        if(a<5)return Math.sign(v)*(section.divider+a-4.03);
        if(a<9)return Math.sign(v)*(section.edge+a-8.08);
        return v*section.half/10;
      };
      const rise=formed?section.z-.025:0;
      p.push(x+across(left)+flare,h*ramp+rise,d,x+across(right)+flare,top*ramp+rise,d);
      for(let i=0;i<2;i++)rgb.push(color.r,color.g,color.b);
      if(d===to)break;
    }
  };
  const start=formed?shoreStart():-74;
  band(-88,1450,-10,10,.025,.025,formed?0x36393e:0x383c40);
  for(const side of [-1,1]){
    band(start,1450,side*(formed?.125:.08),side*(formed?.275:.24),.04,.04,formed?0xe2b93b:0xffcf55);
    band(start,1450,side*8,side*8.16,.04,.04,formed?0xe8e6df:0xf2efe0);
    band(-57,1450,side*9.8,side*9.8,0,.83,0x858986);
    band(-57,1450,side*9.65,side*9.95,.83,.83,0xb5bab9);
    band(formed?-61:-68,1450,side*8.18,side*9.8,.029,.029,0x484b48);
    for(let d=formed?(e.lanes===1?-48:-72):-60;d<228;d+=12)band(d,d+4,side*3.95,side*4.11,.04,.04,0xe1dfd2);
  }
  surface(root,p,rgb,idx);
}

export function frontier(scene:THREE.Scene,city:City){
  const bands:{exit:Exit;strip:THREE.Group;paint:THREE.Group}[]=[];
  for(const exit of city.exits??[]){
    if(exit.kind==='ocean')continue;
    const root=new THREE.Group(),strip=new THREE.Group(),paint=new THREE.Group();
    const origin=point(exit.side,exit.at,0);
    const sign=exit.side==='south'||exit.side==='west'?1:-1;
    root.position.set(origin.x,0,origin.y);
    root.rotation.y=Math.PI/2-bearing(exit.side);
    scene.add(root);
    root.add(strip,paint);
    bands.push({exit,strip,paint});
    countryside(root,city,exit,sign);
    highway(root,exit,sign,!!city.geography?.valley);
    const rng=new Rng(city.seed^Math.round(exit.at));
    const dummy=new THREE.Object3D();
    const batch=(group:THREE.Group,geo:THREE.BufferGeometry,count:number,place:(i:number)=>number)=>{
      const m=new THREE.InstancedMesh(geo,new THREE.MeshLambertMaterial({flatShading:true}),count);
      for(let i=0;i<count;i++){
        const color=place(i);dummy.updateMatrix();m.setMatrixAt(i,dummy.matrix);m.setColorAt(i,new THREE.Color(color));
      }
      group.add(m);
    };
    batch(paint,new THREE.BoxGeometry(),400,i=>{
      const post=i%4>=2;
      dummy.position.set((i%2?1:-1)*(post?9.8:4.03),post ? .92 : .043,(city.geography?.valley?242:230)+12*Math.floor(i/4));
      dummy.scale.set(post ? .22 : .16,post ? .32 : .012,post ? .24 : 4);
      return post?0xffbc47:0xd6d6ca;
    });
    const forest=exit.kind==='forest',dry=exit.kind==='desert',open=exit.kind==='prairie';
    const plant=()=>({
      h:dry?rng.range(.6,3):open?rng.range(.25,1.15):rng.range(6,forest?22:12),
      color:rng.pick(dry?[0x966447,0x815335]:open?[0x778244,0x9a934a,0x576d38,0x828a46]:[0x183c2a,0x315332,0x486340])
    });
    const geometry=()=>dry||open?new THREE.DodecahedronGeometry(1):new THREE.LatheGeometry(
      [[.10,-.48],[.08,-.24],[1,-.26],[.52,-.03],[.8,-.07],[.34,.18],[.56,.13],[0,.58]]
        .map(([x,y])=>new THREE.Vector2(x,y)),6);
    const place=(x:number,d:number,t:ReturnType<typeof plant>,moving=false)=>{
      const z=moving?0:borderHeight(city,exit,exit.at+x*sign,d);
      const here=point(exit.side,exit.at+x*sign,d);
      if(z<-.05||riverDistance(city,here.x,here.y)>-6){dummy.scale.setScalar(0);return t.color;}
      const r=t.h*(dry||open ? .65 : .22);
      dummy.position.set(x,z+t.h*.42,d);
      dummy.scale.set(r,dry||open?t.h*.6:t.h,r);
      return t.color;
    };
    const span=spanOf(exit);
    batch(root,geometry(),forest?6700:1800,()=>{
      const d=rng.range(startOf(city)+5,860);
      const at=rng.range(8-d,span+d-8);
      const lane=center(exit,d),clear=d>=228?28:17;
      const {mix,neighbour}=corner(city,exit,at,d);
      // Feather the tree line across the same strip as the terrain.
      const bare=neighbour.kind==='prairie'||neighbour.kind==='desert'||neighbour.kind==='ocean';
      if(Math.abs(at-lane)<clear||(!dry&&!open&&bare&&rng.next()<2*mix)){
        dummy.scale.setScalar(0);return 0;
      }
      return place((at-exit.at)*sign,d,plant());
    });
    if(open){
      // Windbreaks break up the exposed city edge. Leave the approach clear.
      const trees=Array.from({length:Math.ceil(span/52)},()=>{
        const at=rng.range(35,span-35),d=rng.range(startOf(city)+21,128);
        return {at,d};
      }).flatMap(group=>Array.from({length:rng.int(3,9)},()=>{
        const at=group.at+rng.range(-17,17),d=group.d+rng.range(-10,10);
        return {at,d,h:rng.range(3.3,8),z:borderHeight(city,exit,at,d)};
      })).filter(t=>Math.abs(t.at-center(exit,t.d))>28 && t.z>=0);
      for(const crown of [false,true]){
        batch(root,crown?new THREE.IcosahedronGeometry(1):new THREE.CylinderGeometry(.09,.16,1,5),trees.length,i=>{
          const {at,d,h,z}=trees[i];
          dummy.position.set((at-exit.at)*sign,z+h*(crown ? .68 : .27),d);
          if(crown)dummy.scale.set(h*.32,h*.39,h*.32);else dummy.scale.set(1,h*.6,1);
          return crown?rng.pick([0x516d37,0x718242,0x697338]):0x584334;
        });
      }
      batch(root,new THREE.ConeGeometry(1,1,4),3600,()=>{
        const at=rng.range(0,span),d=rng.range(startOf(city)+4,600);
        const z=borderHeight(city,exit,at,d);
        dummy.position.set((at-exit.at)*sign,z+.09,d);
        dummy.scale.set(rng.range(.2,.8),Math.abs(at-center(exit,d))<14?0:rng.range(.25,.65),.34);
        return rng.pick([0xb0a05b,0x79813f,0x98944f]);
      });
    }
    // The moving shoulder repeats inside the flat verge. Both ends of each
    // repeat have identical instances, with the far end well beyond the fog.
    const row=Array.from({length:forest?32:14},(_,i)=>({...plant(),x:(i%2?1:-1)*rng.range(15,23),d:rng.range(0,96)}));
    batch(strip,geometry(),row.length*13,i=>{
      const t=row[i%row.length];
      return place(t.x,324+t.d+96*Math.floor(i/row.length),t,true);
    });
  }
  return (dx:number,dy:number)=>{
    for(const {exit,strip,paint} of bands){
      const a=bearing(exit.side);
      const travel=Math.max(0,Math.round(Math.cos(a))*dx+Math.round(Math.sin(a))*dy);
      paint.position.z=-(travel%12);
      strip.position.z=-(travel%96);
    }
  };
}
