import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
// The beaches off the quay (world/beaches.ts): sand from dry at the promenade to wet at the
// waterline, dipping just under the sea's surface; the water shader handles the surf
// washing in and out; towels and umbrellas here and there. Looks only: the sand being dry land is
// CityMap.isWater's business.
import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { Beach } from '../../shared/world/beaches';
import type { City } from '../../shared/world/cityTypes';
import { WORLD } from '../../shared/world/worldSpec';
import { Batch, lambert, UNIT } from './instancing';

import {sandHeight,APRON,seaHeight,beachBed} from '../../shared/world/coastHeight';
import {shoreGrain} from './shoreWorks';
const TOWELS = ['#d94a3a', '#2f6fb8', '#e8c440', '#3aa070', '#e07ab0', '#f2f0e8', '#8a5ad0'];
const SHADES = ['#e8e4d8', '#d94a3a', '#2f6fb8', '#e8c440', '#3aa070'];

/** A beach in its own terms: where its quay edge starts, the unit vectors along it and out to sea. */
function frame(b: Beach) {
  const r = b.rect;
  const across = b.shore === 'n' || b.shore === 's';
  const len = across ? r.x1 - r.x0 : r.y1 - r.y0, depth = across ? r.y1 - r.y0 : r.x1 - r.x0;
  const out = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[b.shore] as [number, number];
  const along: [number, number] = across ? [1, 0] : [0, 1];
  const ox = b.shore === 'w' ? r.x1 : b.shore === 'e' ? r.x0 : r.x0;
  const oy = b.shore === 'n' ? r.y1 : b.shore === 's' ? r.y0 : r.y0;
  /** World point `u` m along the beach and `v` m out from the quay. */
  const at = (u: number, v: number): [number, number] => [ox + along[0] * u + out[0] * v, oy + along[1] * u + out[1] * v];
  return { len, depth, at };
}

/** A strip of quads `cols` × `rows`: corners from `pos(u, v)` (u, v 0..1), colors from `col`. */
function strip(cols: number, rows: number, pos: (u: number, v: number) => [number, number, number], col: (u: number, v: number) => [number, number, number, number]): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { p.push(...pos(i / cols, j / rows)); c.push(...col(i / cols, j / rows)); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + 1, d = a + cols + 1, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Faces must point up whichever way the beach runs.
  if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.map((_, k) => idx[k - (k % 3) + [0, 2, 1][k % 3]])); g.computeVertexNormals(); }
  return g;
}

export class Beaches {
  readonly level={value:0};
  constructor(scene: THREE.Scene, city: City) {
    const spec = WORLD.beaches;
    if (!spec || !city.beaches?.length) return;
    const sand = new THREE.Color(spec.sand), wet = new THREE.Color(spec.wet), tmp = new THREE.Color();
    this.level.value=seaHeight(city);
    const sandMat = new THREE.MeshLambertMaterial({ vertexColors: true,side:THREE.DoubleSide,map:shoreGrain(city.seed) });
    sandMat.onBeforeCompile=shader=>{
      shader.uniforms.tidalZ=this.level;
      shader.vertexShader='varying vec3 bankPos;\n'+shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbankPos=position;');
      shader.fragmentShader='varying vec3 bankPos; uniform float tidalZ;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float strand=bankPos.y-tidalZ+.025*sin(bankPos.x*1.2+bankPos.z*.7);
        float ripple=sin(bankPos.y*155.+sin(dot(bankPos.xz,vec2(1.4,.81)))*1.3);
        float damp=1.-smoothstep(.01,.24,strand);
        diffuseColor.rgb*=1.+.06*ripple*(1.-smoothstep(8.,32.,distance(cameraPosition,bankPos)));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.49,.59,.68),damp);
      `);
    };
    const towels:THREE.BufferGeometry[]=[];
    const poles = new Batch(UNIT.cyl(6), lambert());
    const shades = new Batch(new THREE.ConeGeometry(0.5, 1, 10, 1, true).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
    const rng = new Rng(city.seed ^ 0x5a4d);
    for (const b of city.beaches) {
      const { len, depth, at } = frame(b);
      const grain = Array.from({ length: 64 }, () => rng.range(-0.012, 0.012));
      const cols = Math.max(2, Math.ceil(len / 1.4)), rows = Math.ceil(depth+APRON);
      const sandGeo = strip(cols, rows, (u, v) => { const [x, y] = at(u * len, v * (depth+APRON)); return [x, sandHeight(v*(depth+APRON),depth,u*len,len)+.014, y]; }, (u, v) => {
        tmp.copy(sand).lerp(wet, THREE.MathUtils.smoothstep(v, 0.47, 0.8));
        const n = grain[Math.floor(u * 63)];
        return [tmp.r + n, tmp.g + n, tmp.b + n, 1];
      });
      const pos=sandGeo.attributes.position,uv=new THREE.BufferAttribute(new Float32Array(pos.count*2),2);
      for(let i=0;i<pos.count;i++)uv.setXY(i,pos.getX(i)*.55,pos.getZ(i)*.55);
      sandGeo.setAttribute('uv',uv);
      const m = new THREE.Mesh(sandGeo, sandMat);m.name='Beach slope';
      m.receiveShadow = true;
      m.renderOrder = -2;
      scene.add(m);
      // Close the exposed cross section against the end groynes at low tide.
      for(const end of [0,len]){
        const face=strip(rows,1,(u,v)=>{
          const out=u*(depth+APRON),[x,y]=at(end,out);
          return [x,v?-1.84:sandHeight(out,depth,end,len)+.014,y];
        },()=>[wet.r,wet.g,wet.b,1]);
        const p=face.attributes.position,uv=new THREE.BufferAttribute(new Float32Array(p.count*2),2);
        for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+p.getZ(i))*.55,p.getY(i)*.55);
        face.setAttribute('uv',uv);
        scene.add(new THREE.Mesh(face,sandMat));
      }
      // Towels, and an umbrella by about half of them, on the dry sand.
      for (let u = rng.range(6, 14); u < len - 6; u += rng.range(7, 18)) {
        const out=depth*rng.range(.2,.55),[x,y]=at(u,out);
        const rot = rng.range(-0.4, 0.4) + (b.shore === 'w' || b.shore === 'e' ? Math.PI / 2 : 0);
        // Fit each towel to the slope rather than balancing a horizontal box on the crest.
        const tint=new THREE.Color(rng.pick(TOWELS)),c=Math.cos(rot),s=Math.sin(rot);
        const cloth=strip(3,2,(i,j)=>{
          const a=(i-.5)*1.9,b=(j-.5)*.95,px=x+a*c+b*s,py=y-a*s+b*c;
          return [px,(beachBed(city,px,py)??0)+.044,py];
        },()=>[tint.r,tint.g,tint.b,1]);
        towels.push(cloth);
        if (rng.chance(0.5)) {
          const px = x + rng.range(-1.2, 1.2), py = y + rng.range(-1.2, 1.2);
          const z=beachBed(city,px,py)??0;
          poles.add(px,z,py, 0.06, 2.1, 0.06, '#d8d4cc');
          shades.add(px, z+1.75, py, 2.6, 0.55, 2.6, rng.pick(SHADES));
        }
      }
    }
    if(towels.length)scene.add(new THREE.Mesh(mergeGeometries(towels),new THREE.MeshLambertMaterial({vertexColors:true}))); poles.build(scene); shades.build(scene);
  }

}
