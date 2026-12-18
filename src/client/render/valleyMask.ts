import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { MAP_W,MAP_H } from '../../shared/world/worldSpec';
import { course } from '../../shared/world/watershed';

// Cache a signed shoreline mask per city. The bank mesh overlaps the cut by
// several metres, including between survey stations and across chunk seams.
const masks=new WeakMap<City,THREE.DataTexture>();
const padding=1100,step=2;
function mask(c:City){
  const w=Math.ceil((MAP_W+2*padding)/step),h=Math.ceil((MAP_H+2*padding)/step);
  const data=new Uint8Array(w*h);
  for(const p of course(c)){
    const x=(p.x+padding)/step-.5,y=(p.y+padding)/step-.5,r=(p.radius+5)/step;
    for(let j=Math.max(0,Math.floor(y-r-2));j<=Math.min(h-1,y+r+2);j++)
      for(let i=Math.max(0,Math.floor(x-r-2));i<=Math.min(w-1,x+r+2);i++){
        const k=i+j*w;
        data[k]=Math.max(data[k],Math.min(255,128+48*(r-Math.hypot(i-x,j-y))));
      }
  }
  const tex=new THREE.DataTexture(data,w,h,THREE.RedFormat);
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  masks.set(c,tex);
  return tex;
}
export function cutValley(mat:THREE.Material,c:City){
  if(!c.geography?.valley)return;
  const tex=masks.get(c)??mask(c);
  const compile=mat.onBeforeCompile.bind(mat),key=mat.customProgramCacheKey();
  mat.customProgramCacheKey=()=>key+'|valley';
  mat.onBeforeCompile=(sh,renderer)=>{
    compile(sh,renderer);
    sh.uniforms.valleyCut={value:tex};
    sh.vertexShader='varying vec2 vValley;\n'+sh.vertexShader.replace('#include <project_vertex>',
      'vValley=(modelMatrix*vec4(transformed,1.)).xz;\n#include <project_vertex>');
    sh.fragmentShader='varying vec2 vValley;uniform sampler2D valleyCut;\n'+sh.fragmentShader.replace('#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
      if(texture2D(valleyCut,(vValley+vec2(${padding}.))/(${step}.*vec2(textureSize(valleyCut,0)))).r>.5)discard;`);
  };
}
