import {Shoal} from './fishingWater';
import { riverDistance } from '../../shared/world/watershed';
import { caustics } from './caustics';
import * as THREE from 'three';
import { bedNoise, vegetation } from '../../shared/world/aquaticHabitat';
import { depthAt, seaFloor } from '../../shared/world/bathymetry';
import { MEAN_SEA } from '../../shared/world/coastHeight';
import type { CityMap } from '../../shared/world/city';
import { waterAt, type WaterKind } from '../../shared/world/waterways';
import { bedGLSL, bedField, RADIUS, SIDE, STEP } from './bedField';

const count=SIDE*SIDE;
const tones={eelgrass:0x70964b,turtlegrass:0x8eae38,tapegrass:0x648b32,pondweed:0x54753b,waterweed:0x478044};
const widths={eelgrass:.06,turtlegrass:.09,tapegrass:.07,pondweed:.082,waterweed:.054};

// Five tapered ribbons per clump. The root stays fixed as the tips sway.
function grass(){
  const positions:number[]=[],indices:number[]=[],colors:number[]=[];
  for(let i=0;i<5;i++){
    const a=i*2.4,dx=Math.cos(a),dz=Math.sin(a),base=positions.length/3;
    for(let j=0;j<=3;j++){
      const t=j/3,r=.7+2.4*t*t;
      for(const side of [-1,1]){
        const width=side*(1-t*t*.96)*.5;
        positions.push(dx*r-dz*width,t*(1-i*.09),dz*r+dx*width);
        colors.push(.28+.72*t,.38+.62*t,.31+.58*t);
      }
      const k=base+j*2;
      if(j)indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  return g;
}

const sand=new THREE.Color(0xc5b37b),silt=new THREE.Color(0x706247),slate=new THREE.Color(0x455755);
// Match the wet beach material at the end of the six-meter apron.
const wetSand=new THREE.Color(0xa8916a).multiply(new THREE.Color(.49,.59,.68)).multiplyScalar(.8);
const stone=new THREE.DodecahedronGeometry(1,0);
const clump=grass();
const size=SIDE-1;
export class Submerged {
  readonly floor=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshLambertMaterial({vertexColors:true}));
  readonly weeds=new THREE.InstancedMesh(clump,new THREE.MeshLambertMaterial({side:THREE.DoubleSide,vertexColors:true}),count);
  readonly rocks=new THREE.InstancedMesh(stone,new THREE.MeshLambertMaterial({flatShading:true}),count);
  private fish=new Shoal();
  private clock={value:0};
  private region?:string;
  private lastX=NaN;
  private lastY=NaN;
  private samples=new Float32Array(count);
  private next=new Float32Array(count);
  private kinds:(WaterKind|undefined)[]=new Array(count);
  private nextKinds:(WaterKind|undefined)[]=new Array(count);
  private field;
  constructor(scene:THREE.Scene,private map:CityMap){
    scene.add(this.fish);
    this.field=bedField(map);
    const g=this.floor.geometry;
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(count*3),3));
    g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(count*3),3));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(size*size*6),1));
    this.floor.material.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,this.field);
      sh.uniforms.causticTime=this.clock;
      sh.vertexShader='varying vec3 bedPoint;\n'+sh.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nbedPoint=position;');
      sh.fragmentShader=caustics+bedGLSL+'varying vec3 bedPoint;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        diffuseColor.rgb*=causticLight(bedPoint.xz,max(0.,-bedPoint.y));
        // The bank and the floor must use the very same cutout.
        if(bedPoint.y>-.3 && localBed(bedPoint.xz).y<=.95)discard;
      `);
    };
    this.weeds.material.onBeforeCompile=sh=>{
      sh.uniforms.bedTime=this.clock;
      sh.vertexShader='uniform float bedTime;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.x+=position.y*position.y*.94*sin(1.8*bedTime+instanceMatrix[3].x*1.24+instanceMatrix[3].z);
      `);
    };
    // The local window moves with the camera. No world-sized bounding
    // volumes or per-frame plant allocations are needed.
    this.weeds.material.forceSinglePass=true;
    for(const mesh of [this.floor,this.weeds,this.rocks]){
      mesh.visible=false;
      mesh.frustumCulled=false;
      mesh.receiveShadow=true;
      scene.add(mesh);
    }
  }

  update(dt:number,camera:THREE.Vector3){
    this.clock.value+=dt;
    this.fish.visible=camera.y<32;
    if(this.fish.visible)this.fish.nearby(this.map,camera,this.clock.value);
    const x=Math.round(camera.x/2)*2,y=Math.round(camera.z/2)*2;
    const origin=this.field.bedOrigin.value;
    if(this.lastX===x&&this.lastY===y&&this.region===this.map.city.region)return;
    this.lastX=x;this.lastY=y;
    this.region=this.map.city.region;
    const {city,river,shore}=this.map;
    const near=riverDistance(city,x,y)>-25||(river&&y+RADIUS>river.y0&&y-RADIUS<river.y1)||
      x-RADIUS<shore.lo||x+RADIUS>shore.hiX||y-RADIUS<shore.lo||y+RADIUS>shore.hiY||
      [city.inland,city.ponds].some(group=>group?.some(p=>x+RADIUS>p.x0&&x-RADIUS<p.x1&&y+RADIUS>p.y0&&y-RADIUS<p.y1));
    if(!near){
      this.floor.visible=this.weeds.visible=this.rocks.visible=false;
      origin.set(-1e6,-1e6);
      return;
    }
    const ox=(x-origin.x)/STEP,oy=(y-origin.y)/STEP;
    const {position,color}=this.floor.geometry.attributes;
    const index=this.floor.geometry.index!;
    const pixels=this.field.bedGrid.value.image.data;
    const matrix=new THREE.Matrix4(),shade=new THREE.Color(),scale=new THREE.Vector3();
    let used=0;
    this.weeds.count=this.rocks.count=0;
    for(let j=0,k=0;j<SIDE;j++)for(let i=0;i<SIDE;i++,k++){
      const u=x-RADIUS+STEP*i,v=y-RADIUS+STEP*j;
      // Reuse overlapping rows and columns. Only newly exposed strips
      // require expensive curve projections or polygon distance tests.
      const old=(j+oy)*SIDE+i+ox;
      const cached=i+ox>=0&&i+ox<SIDE&&j+oy>=0&&j+oy<SIDE;
      const marine=u<shore.lo||u>shore.hiX||v<shore.lo||v>shore.hiY;
      const kind=this.nextKinds[k]=cached?this.kinds[old]:marine?'ocean':
        river&&v>river.y0&&v<river.y1?'river':waterAt(this.map,u,v);
      const coast=kind==='ocean'||kind==='river';
      const h=this.next[k]=cached?this.samples[old]:!kind?0:coast?
        MEAN_SEA-seaFloor(this.map,u,v,kind):depthAt(this.map,u,v);
      pixels[4*k]=Math.min(255,Math.max(0,h*25.5));
      pixels[4*k+1]=!coast&&h>0?255:0;
      pixels[4*k+2]=h>0?255:0;
      // Extend the submerged triangles one sample under the bank so
      // angled views do not see a staircase through the water's edge.
      if(i&&j){
        const a=k-SIDE-1,b=k-SIDE,c=k-1;
        const wet=this.next[a]>0&&this.next[b]>0&&this.next[c]>0&&h>0;
        if(wet||pixels[4*a+1]||pixels[4*b+1]||pixels[4*c+1]||pixels[4*k+1]){
          index.array[used++]=a;index.array[used++]=c;index.array[used++]=b;
          index.array[used++]=b;index.array[used++]=c;index.array[used++]=k;
        }
      }
      if(!kind||h<=0){
        position.setXYZ(k,u,coast?MEAN_SEA:-.16,v);
        color.setXYZ(k,silt.r,silt.g,silt.b);
        continue;
      }
      const z=(coast?MEAN_SEA:0)-h;
      position.setXYZ(k,u,z,v);
      const grain=bedNoise(city.seed+83,u,v);
      const ridge=Math.sin(u*.83+v*1.31+Math.cos(v*.39));
      shade.copy(marine?sand:silt).lerp(slate,.35+.22*ridge+.16*grain)
        .multiplyScalar((.79+.36*grain)*Math.exp(-h*.21));
      if(marine&&h<1.1)shade.lerp(wetSand,1-THREE.MathUtils.smoothstep(h,.54,1.1));
      color.setXYZ(k,shade.r,shade.g,shade.b);
      if(h<.31||h>4.3||(coast&&(this.map.marinaHeight(u,v)!==undefined||!this.map.isWater(u,v))))continue;
      const plant=vegetation(kind,h,u,v,city.seed,city.region);
      if(plant){
        const w=widths[plant.type],height=plant.height;
        matrix.makeScale(w,height,w);
        matrix.elements[4]=height*plant.current*.58;
        matrix.elements[6]=height*.13*Math.sin(u+v);
        matrix.setPosition(u,z-.025,v);
        this.weeds.setMatrixAt(this.weeds.count,matrix);
        this.weeds.setColorAt(this.weeds.count++,shade.setHex(tones[plant.type]).multiplyScalar(.74+.54*plant.variety));
      }else if(grain>.93&&h>(coast?.68:.32)){
        const r=.09+.18*bedNoise(city.seed+12,u,v);
        matrix.makeRotationY(u*13+v).scale(scale.set(r,r*.65,r*.8)).setPosition(u,z,v);
        this.rocks.setMatrixAt(this.rocks.count,matrix);
        this.rocks.setColorAt(this.rocks.count++,shade.copy(slate).lerp(silt,r*3));
      }
    }
    [this.samples,this.next]=[this.next,this.samples];
    [this.kinds,this.nextKinds]=[this.nextKinds,this.kinds];
    origin.set(x,y);
    this.field.bedGrid.value.needsUpdate=true;
    const g=this.floor.geometry;
    // Normal generation uses the full index buffer, including its unused tail.
    index.array.fill(0,used);
    index.needsUpdate=position.needsUpdate=color.needsUpdate=true;
    g.setDrawRange(0,used);
    g.computeVertexNormals();
    this.floor.visible=used>0;
    for(const batch of [this.weeds,this.rocks]){
      batch.visible=batch.count>0;
      batch.instanceMatrix.needsUpdate=true;
      if(batch.instanceColor)batch.instanceColor.needsUpdate=true;
    }
  }
}
