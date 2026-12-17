import * as THREE from 'three';
import type { CityMap } from '../../shared/world/city';

// The ground cutout and surface shader read the same moving window.
// Texel centers coincide with the vertices of the submerged mesh.
export const SIDE=65, STEP=.5, RADIUS=(SIDE-1)*STEP/2;
function createField(){
  const texture=new THREE.DataTexture(new Uint8Array(SIDE*SIDE*4),SIDE,SIDE);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  return {bedGrid:{value:texture},bedOrigin:{value:new THREE.Vector2(-1e6,-1e6)}};
}
const fields=new WeakMap<CityMap,ReturnType<typeof createField>>();
export function bedField(map:CityMap){
  let field=fields.get(map);
  if(!field){field=createField();fields.set(map,field);}
  return field;
}
export const bedGLSL=`
  uniform sampler2D bedGrid;
  uniform vec2 bedOrigin;
  vec3 localBed(vec2 xy){
    vec2 delta=xy-bedOrigin;
    float edge=max(abs(delta.x),abs(delta.y));
    if(edge>=${RADIUS}.0)return vec3(0.);
    vec3 data=texture2D(bedGrid,.5+delta/${STEP*SIDE}).rgb;
    return vec3(data.r*10.,data.g,data.b*(1.-smoothstep(10.,15.,edge)));
  }
`;
