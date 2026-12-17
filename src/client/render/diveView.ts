import { caustics } from './caustics';
import * as THREE from 'three';
import type { Stage } from './scene';
import { depthAt, poolAt, poolDepth } from '../../shared/world/bathymetry';
import type { CityMap } from '../../shared/world/city';
import { waterAt, riverShare, type WaterKind } from '../../shared/world/waterways';
import type { Rect } from '../../shared/math';

const optics:Record<WaterKind|'pool',[number,number]>={
  ocean:[0x166482,15],river:[0x3d675c,6.5],lake:[0x256879,11],
  creek:[0x467971,5],pond:[0x526844,4],pool:[0x49b3cb,18],
};
export function visibility(map:CityMap,x:number,y:number,depth:number,storm:number,night:number){
  const kind=waterAt(map,x,y)??'pool';
  const marine=kind==='ocean'||kind==='river';
  const [tint,distance]=optics[marine?'ocean':kind];
  const mix=marine?riverShare(map,x,y,kind):0;
  const light=Math.exp(-depth*.082)*(1-.63*night)*(1-.26*storm);
  const color=new THREE.Color(tint).lerp(new THREE.Color(optics.river[0]),mix).multiplyScalar(light);
  const far=(distance+(optics.river[1]-distance)*mix)*(.56+.44*light)*(1-.32*storm);
  return {color,far,light};
}

// Clip the camera boom at the first dry bank or bed along its path.
export function clearDiveCamera(map:CityMap,eye:THREE.Vector3,b:{x:number;y:number},level:number,drop:number){
  const dx=eye.x-b.x,dz=eye.z-b.y,start=level+.36-drop,dy=eye.y-start;
  const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.22));
  for(let i=1;i<=steps;i++){
    const t=i/steps,x=b.x+dx*t,y=b.y+dz*t;
    const depth=depthAt(map,x,y);
    if(!depth || start+dy*t<level-depth+.23){
      const k=Math.max(0,(i-1)/steps-.12/Math.max(.12,Math.hypot(dx,dz)));
      eye.set(b.x+dx*k,start+dy*k,b.y+dz*k);
      break;
    }
  }
}

// A camera-centred shell bounds distant scenery and shades the underside
// of the water. The bright overhead window narrows towards grazing angles.
function shell(){
  const mat=new THREE.ShaderMaterial({
    side:THREE.BackSide,
    uniforms:{tint:{value:new THREE.Color()},clock:{value:0},light:{value:1},height:{value:0}},
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 ray;uniform vec3 tint;uniform float clock,light,height;
      void main(){
        vec3 d=normalize(ray);
        vec2 q=cameraPosition.xz+d.xz*(height+.3)/max(.12,d.y);
        float r=sin(4.*q.x+clock+sin(q.y*6.-clock))*.6+sin(8.*q.y-clock*1.3+q.x*3.)*.4;
        float pane=smoothstep(.61,.75,d.y+.065*r);
        vec3 c=tint*(.92+.22*d.y)+light*vec3(.47,.68,.77)*pane*(.8+.2*r);
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(1,32,20),mat);
}

// Yard pools have a painted footprint above ground. Supply their sloping
// tiled floor and walls only when a swimmer is actually inside one.
function basin(p:Rect){
  const vertices:number[]=[];
  const quad=(a:number[],b:number[],c:number[],d:number[])=>vertices.push(...a,...b,...c,...a,...c,...d);
  const xs=[0,.2,.3,.84,1].map(t=>p.x0+(p.x1-p.x0)*t);
  const point=(x:number,y:number)=>[x,-poolDepth(p,x),y];
  for(let i=1;i<xs.length;i++){
    const x=xs[i-1],u=xs[i];
    quad(point(x,p.y0),point(x,p.y1),point(u,p.y1),point(u,p.y0));
    for(const y of [p.y0,p.y1])quad(point(x,y),point(u,y),[u,0,y],[x,0,y]);
  }
  for(const x of [p.x0,p.x1])quad(point(x,p.y0),point(x,p.y1),[x,0,p.y1],[x,0,p.y0]);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  return geo;
}

export class DiveView {
  private dome=shell();
  private clock={value:0};
  private pool?:Rect;
  private tiles=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshLambertMaterial({color:0x90d8e4,side:THREE.DoubleSide}));
  constructor(){
    this.tiles.material.onBeforeCompile=sh=>{
      sh.uniforms.causticTime=this.clock;
      sh.vertexShader='varying vec3 tile;\n'+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntile=position;');
      sh.fragmentShader=caustics+'varying vec3 tile;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
        vec2 uv=fract(vec2(tile.x+tile.y,tile.z+tile.y)*5.);
        diffuseColor.rgb*=(.68+.32*smoothstep(.01,.06,min(uv.x,uv.y)))*causticLight(tile.xz,-tile.y);`);
    };
  }
  render(stage:Stage,map:CityMap,z:number,time:number,storm:number){
    const {scene,camera,sun,hemi}=stage,eye=camera.position;
    const depth=z-eye.y,night=stage.lighting.night;
    const {color,far,light}=visibility(map,eye.x,eye.z,depth,storm,night);
    const fog=scene.fog,day=sun.intensity,ambient=hemi.intensity;
    const pool=poolAt(map,eye.x,eye.z);
    if(pool){
      if(pool!==this.pool){
        this.tiles.geometry.dispose();this.tiles.geometry=basin(pool);this.pool=pool;
      }
      this.tiles.position.y=z;scene.add(this.tiles);
    }
    this.clock.value=time;
    const u=this.dome.material.uniforms;
    u.tint.value.copy(color);u.light.value=light;u.clock.value=time;u.height.value=depth;
    this.dome.position.copy(eye);this.dome.scale.setScalar(far*1.65);
    scene.add(this.dome);
    scene.fog=new THREE.Fog(color,.18,far);
    const direct=sun.color.clone(),sky=hemi.color.clone();
    sun.color.lerp(color,.32);hemi.color.lerp(color,.46);
    sun.intensity*=light;hemi.intensity*=.46+.54*light;
    try{stage.render();}
    finally{
      scene.remove(this.dome,this.tiles);
      sun.color.copy(direct);hemi.color.copy(sky);
      scene.fog=fog;sun.intensity=day;hemi.intensity=ambient;
    }
  }
}
