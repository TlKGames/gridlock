import * as THREE from 'three';
import type {CityMap} from '../../shared/world/city';
import {floodplain,head,prepareFlood} from '../../shared/world/flood';

// Static positions carry the same spill costs as the wading and road
// queries. Move the sheet by the retained water level and clip dry edges.
export class FloodWater {
  readonly mesh:THREE.Mesh;
  private clock={value:0};
  constructor(scene:THREE.Scene,private map:CityMap){
    prepareFlood(map);
    const positions:number[]=[],indices:number[]=[];
    for(const basin of floodplain(map)){
      const {cols,rows,dx,dy,x0,y0,costs}=basin;
      const ids=new Int32Array(costs.length).fill(-1);
      for(let k=0;k<costs.length;k++){
        const i=k%cols,j=Math.floor(k/cols);
        if(i===cols-1||j===rows-1||Math.min(costs[k],costs[k+1],costs[k+cols],costs[k+cols+1])>=68)continue;
        for(const p of [k,k+cols,k+1,k+1,k+cols,k+cols+1]){
          if(ids[p]<0){
            ids[p]=positions.length/3;
            positions.push(x0+(p%cols)*dx,-costs[p]/100,y0+Math.floor(p/cols)*dy);
          }
          indices.push(ids[p]);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    g.setIndex(indices);g.computeVertexNormals();
    const mat=new THREE.MeshLambertMaterial({transparent:true,depthWrite:false});
    mat.onBeforeCompile=sh=>{
      sh.uniforms.floodTime=this.clock;
      sh.vertexShader='varying vec3 sheet;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        sheet=(modelMatrix*vec4(position,1.)).xyz;
      `);
      sh.fragmentShader='varying vec3 sheet; uniform float floodTime;\n'+sh.fragmentShader.replace('#include <color_fragment>',`
        if(sheet.y<=0.)discard;
        vec2 p=sheet.xz;
        float t=floodTime;
        float wave=sin(p.x*3.2+p.y*7.+t*2.+sin(p.x*2.-t));
        float ripple=sin(p.y*11.-p.x*4.-t*3.+wave*1.6);
        float depth=smoothstep(0.,.35,sheet.y);
        vec3 mud=mix(vec3(.18,.26,.23),vec3(.046,.142,.155),depth);
        float foam=(1.-smoothstep(.005,.052,sheet.y))*(.6+.3*ripple);
        diffuseColor=vec4(mud+vec3(.32,.40,.4)*(foam+.22*max(0.,wave+ripple-1.15)),
          smoothstep(0.,.024,sheet.y)*(.47+.32*depth));
      `);
    };
    this.mesh=new THREE.Mesh(g,mat);
    this.mesh.name='Storm runoff';
    this.mesh.receiveShadow=true;this.mesh.visible=false;
    scene.add(this.mesh);
  }
  update(dt:number){
    this.clock.value+=dt;
    this.mesh.position.y=head(this.map.city);
    this.mesh.visible=this.mesh.position.y>0;
  }
}
