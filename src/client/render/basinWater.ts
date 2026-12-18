import { groundAt } from '../../shared/world/terrain';
import {reliefOf} from '../../shared/world/districtRelief';
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { parkPieces } from '../../shared/world/parkLayout';
import { WORLD } from '../../shared/world/worldSpec';
import { yardBack, type R } from './yardLayout';

// Pools and ornamental basins never enter the world's navigable water geometry.
export const basinClock={value:0};
type Basin='yard'|'fountain'|'exhibit';
function basinMaterial(kind:Basin){
  const mat=new THREE.MeshStandardMaterial({roughness:.17});
  mat.customProgramCacheKey=()=>'basin-'+kind;
  mat.onBeforeCompile=sh=>{
    sh.uniforms.uWaterSeconds=basinClock;
    sh.vertexShader='varying vec2 basinUV; varying vec2 poolXY;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      basinUV=uv*2.-1.;
      vec4 localPoint=vec4(position,1.);
      #ifdef USE_INSTANCING
        localPoint=instanceMatrix*localPoint;
      #endif
      poolXY=(modelMatrix*localPoint).xz;
    `);
    sh.fragmentShader='#define BASIN_'+kind+'\nvarying vec2 basinUV; varying vec2 poolXY; uniform float uWaterSeconds;\n'+sh.fragmentShader
      .replace('#include <color_fragment>',`
        float t=uWaterSeconds;
        vec2 u=basinUV;
        vec2 p=poolXY;
        float dist=length(vViewPosition);
        float nearby=1.-smoothstep(22.,70.,dist);
        vec2 ripple=vec2(sin(p.y*6.+t*1.3+sin(p.x*5.-t)),cos(p.x*4.+t*.97+cos(p.y*7.+t)));
        vec2 ripple2=sin(p.yx*13.+ripple+t);
        vec2 bent=ripple*.055+ripple2*.025;
        float edge=max(abs(u.x),abs(u.y));
        vec3 tint=vec3(.045,.57,.74);
        #ifdef BASIN_exhibit
          tint=vec3(.038,.32,.34);
        #endif
        #ifdef BASIN_fountain
          float rad=length(u);
          edge=rad;
          // Eighteen spill points coincide with the sculpted streams in art/park.py.
          float theta=atan(u.y,u.x);
          float arc=mod(theta,6.2831853/18.)-3.14159265/18.;
          float hit=length(vec2(rad-.465,arc*.465));
          float wave=sin(hit*117.-t*9.+ripple.x);
          bent+=normalize(u+vec2(.0001))*.14*wave*exp(-hit*5.);
          float froth=(1.-smoothstep(.015,.105,hit))*(.72+.21*ripple2.y);
          tint=mix(vec3(.055,.39,.43),vec3(.96,1.,1.),froth);
        #endif
        float depth=1.;
        #ifdef BASIN_yard
          float across=u.x*.5+.5;
          depth=.18+.68*clamp(across*5.,0.,1.)+1.52*clamp((across-.3)/.54,0.,1.);
          tint*=mix(1.21,.45,depth/2.38);
        #endif
        vec3 eyeRay=normalize(cameraPosition-vec3(p.x,.047,p.y));
        vec2 refractXY=p+(bent*.56-eyeRay.xz*.56)*depth;
        vec2 tile=abs(fract(refractXY*4.)-.5);
        float grout=nearby*smoothstep(.43,.5,max(tile.x,tile.y));
        float lightNet=1.-abs(sin(refractXY.x*5.+ripple2.y*.31+t*.55)+cos(refractXY.y*6.+ripple.x*.58-t*.46))*.5;
        float lightFocus=pow(max(0.,lightNet),8.)*nearby;
        #ifdef BASIN_yard
          tint=mix(tint,vec3(.37,.83,.88),grout*.47);
        #endif
        tint+=vec3(.18,.31,.27)*lightFocus;
        tint*=1.-.57*smoothstep(.78,.99,edge);
        diffuseColor.rgb=tint;
      `)
      .replace('#include <normal_fragment_maps>','normal=normalize(mat3(viewMatrix)*vec3(bent.x*nearby,1.,bent.y*nearby));')
      .replace('#include <opaque_fragment>',`
        #ifdef USE_FOG
          float glancing=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          outgoingLight=mix(outgoingLight,fogColor,.54*pow(glancing,3.));
        #endif
        #include <opaque_fragment>
      `);
  };
  return mat;
}

function rectPosition(p:R,h:number){
  return new THREE.Matrix4().makeScale(p.x1-p.x0,1,p.y1-p.y0).setPosition((p.x0+p.x1)/2,h,(p.y0+p.y1)/2);
}
export function exhibitPool(p:R){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),basinMaterial('exhibit'));
  mesh.applyMatrix4(rectPosition(p,.052));
  mesh.receiveShadow=true;
  mesh.userData.floor=true;
  return mesh;
}

export function addBasins(scene:THREE.Scene,city:City){
  if(!WORLD.modern)return;
  const pools:THREE.Matrix4[]=[],bowls:THREE.Matrix4[]=[],jets:THREE.Matrix4[]=[];
  for(const lot of city.lots)if(lot.use==='yard'){
    const p=yardBack(lot).pool;
    if(p)pools.push(rectPosition(p,.047+(reliefOf(city)?.height(p.x0,p.y0)??0)));
  }
  for(const p of parkPieces(city))if(p.kind==='fountain'){
    const z=groundAt(p.x,p.y),r=p.r??4,k=THREE.MathUtils.clamp(r/4,.45,1.25);
    for(const [radius,y] of [[r*.915,.414],[1.395*k,1.542*k],[.597*k,2.402*k]])
      bowls.push(new THREE.Matrix4().makeScale(radius,1,radius).setPosition(p.x,z+y,p.y));
    jets.push(new THREE.Matrix4().makeScale(k,k,k).setPosition(p.x,z,p.y));
  }
  const batch=(name:string,geometry:THREE.BufferGeometry,material:THREE.Material,poses:THREE.Matrix4[])=>{
    const mesh=new THREE.InstancedMesh(geometry,material,poses.length);
    poses.forEach((pose,i)=>mesh.setMatrixAt(i,pose));
    mesh.name=name;mesh.receiveShadow=true;scene.add(mesh);
  };
  if(pools.length)batch('Yard pools',new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),basinMaterial('yard'),pools);
  if(!jets.length)return;
  batch('Fountain bowls',new THREE.CircleGeometry(1,40).rotateX(-Math.PI/2),basinMaterial('fountain'),bowls);

  // Split the top jet into falling droplets. Stagger release times around
  // the finial, following ballistic paths from its apex to the upper cup.
  const spray=new THREE.MeshStandardMaterial({color:0xc2f5ff,roughness:.12});
  spray.customProgramCacheKey=()=>'fountain-spray';
  spray.onBeforeCompile=sh=>{
    sh.uniforms.jetSeconds=basinClock;
    sh.vertexShader='uniform float jetSeconds; attribute vec2 launch;\n'+sh.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      float a=launch.x;
      float age=fract(jetSeconds*1.92+launch.y);
      float radius=.035+.47*age;
      transformed+=vec3(cos(a)*radius,3.57+.16*age-1.33*age*age,sin(a)*radius);
    `);
  };
  const xyz:number[]=[],normals:number[]=[],launch:number[]=[];
  const drop=new THREE.OctahedronGeometry(.022);
  for(let i=0;i<42;i++){
    xyz.push(...drop.attributes.position.array);
    normals.push(...drop.attributes.normal.array);
    for(let j=0;j<drop.attributes.position.count;j++)launch.push(i*2.4,i/42);
  }
  drop.dispose();
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geo.setAttribute('launch',new THREE.Float32BufferAttribute(launch,2));
  geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,3,0),1);
  batch('Fountain spray',geo,spray,jets);
}
