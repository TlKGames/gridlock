import {waterLevel} from '../../shared/world/coastHeight';
import {community} from '../../shared/fishing';
import {DEFAULT_REGION} from '../../shared/regions';
import {affinity,readSite} from '../../shared/fishHabitat';
import { BufferGeometry,DoubleSide,Float32BufferAttribute,Group,Mesh,MeshBasicMaterial,Vector3,type Camera } from 'three';
import type {CityMap} from '../../shared/world/city';
import {waterAt} from '../../shared/world/waterways';

// A two-tone ribbon stays readable against both whitecaps and shadowed piers.
// Width is angular, so the far end does not vanish inside a single pixel.
export class Filament extends Group {
  private a=new Vector3();
  private b=new Vector3();
  private side=new Vector3();
  private strands=[1.9,1].map((width,i)=>{
    const g=new BufferGeometry(),pos=new Float32BufferAttribute(new Float32Array(17*6),3);
    const indices:number[]=[];
    for(let j=0;j<32;j+=2)indices.push(j,j+1,j+2,j+1,j+2,j+3);
    g.setAttribute('position',pos);g.setIndex(indices);
    const m=new Mesh(g,new MeshBasicMaterial({color:i?0xfff5c6:0x0b2431,transparent:true,opacity:i?.98:.62,depthWrite:false,side:DoubleSide}));
    m.frustumCulled=false;m.renderOrder=i+4;this.add(m);
    return {width,pos,m};
  });
  span(camera:Camera,from:Vector3,to:Vector3,sag:number,line:number){
    this.b.subVectors(to,from);
    this.strands[1].m.material.color.set([0xfff5c6,0xc6ff8f,0xe4fbff][line]);
    for(let j=0;j<=16;j++){
      const u=j/16,a=this.a.lerpVectors(from,to,u);
      a.y-=4*u*(1-u)*sag;
      this.side.subVectors(a,camera.position).cross(this.b).normalize();
      const w=.0013*a.distanceTo(camera.position);
      for(const {width,pos} of this.strands){
        const d=width*w;
        pos.setXYZ(j*2,a.x+d*this.side.x,a.y+d*this.side.y,a.z+d*this.side.z);
        pos.setXYZ(j*2+1,a.x-d*this.side.x,a.y-d*this.side.y,a.z-d*this.side.z);
      }
    }
    for(const l of this.strands)l.pos.needsUpdate=true;
  }
}

// Near-surface silhouettes are integrated with the opaque water by alpha blending.
// Never move a fish over dry land or let decorative fish award catches.
export class Shoal extends Group {
  private anchor=new Vector3();
  private lastProbe=-1;
  private habitat='';
  private bearing?:number;
  private nextHabitat=0;
  nearby(map:CityMap,origin:{x:number;y:number;angle:number},time:number){
    if(time-this.lastProbe>.55){
      this.lastProbe=time;this.bearing=undefined;
      for(const turn of [0,.7,-.7,1.57,-1.57,Math.PI]){
        const a=origin.angle+turn;
        if(waterAt(map,origin.x+5*Math.cos(a),origin.y+5*Math.sin(a))){this.bearing=a;break;}
      }
    }
    this.visible=this.bearing!==undefined;
    if(this.bearing!==undefined)this.swim(map,origin,this.bearing,5,time,false);
  }
  dispose(){
    this.removeFromParent();
    for(const {mesh} of this.members){mesh.geometry.dispose();mesh.material.dispose();}
  }
  private members=Array.from({length:5},(_,i)=>{
    const geo=new BufferGeometry(),p=new Float32BufferAttribute([
      .51,0,0,.28,0,.12,.28,0,-.12,0,0,.16,0,0,-.16,-.37,0,.033,-.37,0,-.033,
      -.57,0,.13,-.52,0,0,-.57,0,-.13,-.09,0,.24,-.09,0,-.24],3);
    geo.setAttribute('position',p);
    geo.setIndex([0,1,2,1,3,2,2,3,4,3,5,4,4,5,6,5,7,8,5,8,6,6,8,9,1,10,3,2,4,11]);
    const mesh=new Mesh(geo,new MeshBasicMaterial({color:0x123735,side:DoubleSide,transparent:true,depthWrite:false}));
    mesh.scale.setScalar(.43+.095*i);this.add(mesh);
    return {mesh,p};
  });
  swim(map:CityMap,origin:{x:number;y:number},angle:number,distance:number,time:number,bite:boolean){
    const range=Math.min(6,Math.max(2.1,distance));
    const x=origin.x+range*Math.cos(angle),z=origin.y+range*Math.sin(angle);
    if(Math.hypot(this.anchor.x-x,this.anchor.z-z)>5)this.anchor.set(x,0,z);
    if(time>=this.nextHabitat){
      this.nextHabitat=time+.6;
      const k=waterAt(map,x,z),region=map.city.region??DEFAULT_REGION;
      if(k){
        const site=readSite(map,region,k,x,z),mix=site.river;
        const key=region+k+site.cover+Math.round(mix*8)+'/'+Math.round(site.flow*10);
        if(key!==this.habitat){
          this.habitat=key;
          const fish=community(region,k,mix).sort((a,b)=>b.weight*affinity(b.f.id,site)-a.weight*affinity(a.f.id,site));
          this.members.forEach(({mesh},i)=>{
            const f=fish[i%fish.length]?.f;
            mesh.scale.set(f?.max?f.max*.023:.45,1,(f?.shape??.0005)*1050);
            mesh.material.color.set(f?.run==='dash'?0x193739:f?.run==='jump'?0x315558:0x24392d);
          });
        }
      }
    }
    for(const [i,{mesh,p}] of this.members.entries()){
      const a=time*(.35+i*.063)+i*1.22;
      const r=1.05+i*.34;
      const px=this.anchor.x+Math.cos(a)*r,pz=this.anchor.z+Math.sin(a)*r;
      const kind=waterAt(map,px,pz);
      mesh.visible=!!kind;
      if(!kind)continue;
      mesh.position.set(px,waterLevel(map,px,pz)+(kind==='ocean'?.127:.068),pz);
      mesh.rotation.x=.17*Math.cos(a*6);mesh.rotation.y=-a-Math.PI/2+.1*Math.sin(a*9);
      mesh.material.opacity=(kind==='ocean'?.39:.55)+.14*Math.cos(a*3);
      const w=.105*Math.sin(time*(bite?17:9)+i);
      p.setZ(7,.13+w);p.setZ(8,w);p.setZ(9,-.13+w);p.needsUpdate=true;
    }
  }
}
