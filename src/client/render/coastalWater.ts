import {beachContour} from '../../shared/world/shoreContours';
// Mesh each coast as one draw. The inner edge follows the waterline around each beach.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MAP_W, MAP_H } from '../../shared/world/worldSpec';
import type { Beach, Shore } from '../../shared/world/beaches';

export const WATER_Y = 0.03;

export function coastalWater(shore: Shore, from: number, to: number, quay: number, outer: number, beaches: Beach[]): THREE.BufferGeometry {
  const across = shore === 'n' || shore === 's';
  const first = (b: Beach) => across ? b.rect.x0 : b.rect.y0;
  const spans = beaches.filter(b => b.shore === shore).sort((a, b) => first(a) - first(b));
  const pieces: THREE.BufferGeometry[] = [];
  // Concentrate vertices in the playable strip. The horizon stays coarse.
  let sandDepth=0,beach:Beach|undefined;
  function band(a:number,b:number,inner:number,strip?:Beach){
    beach=strip;
    if(a>=b)return;
    sandDepth=inner===quay?0:Math.abs(quay-inner)+5;
    const cut=inner+Math.sign(outer-inner)*Math.min(112,Math.abs(outer-inner));
    const left=Math.max(a,-128),right=Math.min(b,(across?MAP_W:MAP_H)+128);
    if(left>=right){sheet(a,b,inner,outer,512);return;}
    sheet(a,left,inner,outer,512);
    sheet(right,b,inner,outer,512);
    sheet(left,right,inner,cut,4);
    sheet(left,right,cut,outer,512);
  }
  function sheet(a: number, b: number, inner: number, outer:number,step:number): void {
    if (a >= b || inner===outer) return;
    const width = across ? b - a : Math.abs(outer - inner);
    const depth = across ? Math.abs(outer - inner) : b - a;
    // Very large triangles clipped against the eye-level camera lose precision along the shore.
    const geo = new THREE.PlaneGeometry(width, depth, Math.ceil(width / step), Math.ceil(depth / step));
    const along = (a + b) / 2, off = (inner + outer) / 2;
    geo.rotateX(-Math.PI / 2).translate(across ? along : off, WATER_Y, across ? off : along);
    const pos=geo.attributes.position,sand=new Float32Array(pos.count).fill(sandDepth);
    if(beach&&step===4){
      const f=beachContour(beach);
      // Keep the far seam fixed. The first row starts below the upper beach,
      // leaving water under the entire tidal strip even in a recessed cove.
      for(let i=0;i<pos.count;i++){
        const u=(across?pos.getX(i):pos.getZ(i))-f.start;
        const d=f.reach(u),off=across?pos.getZ(i):pos.getX(i);
        const delta=f.sign*(d-f.depth)*(outer-off)/(outer-inner);
        if(across)pos.setZ(i,off+delta);else pos.setX(i,off+delta);
        sand[i]=d;
      }
    }
    // Carry the distance to the nearest end of a groyne onto the adjoining
    // sea sheet. Wrap foam around its tip instead of cutting off at the seam.
    const ends=new Float32Array(pos.count*2).fill(256);
    if(step===4)for(const strip of spans){
      const f=beachContour(strip);
      for(let i=0;i<pos.count;i++){
        const u=(across?pos.getX(i):pos.getZ(i))-f.start;
        const gap=Math.min(Math.abs(u),Math.abs(u-f.length));
        if(gap>=ends[2*i])continue;
        ends[2*i]=gap;
        ends[2*i+1]=((across?pos.getZ(i):pos.getX(i))-quay)*f.sign-f.depth;
      }
    }
    geo.setAttribute('groyne',new THREE.BufferAttribute(ends,2));
    geo.setAttribute('sandDepth',new THREE.BufferAttribute(sand,1));
    pieces.push(geo);
  }
  let cursor = from;
  for (const beach of spans) {
    const r = beach.rect, end = across ? r.x1 : r.y1;
    const edge = shore === 'n' ? r.y0 : shore === 's' ? r.y1 : shore === 'w' ? r.x0 : r.x1;
    band(cursor, first(beach), quay);
    band(first(beach), end, edge-Math.sign(edge-quay)*5,beach);
    cursor = end;
  }
  band(cursor, to, quay);
  return mergeGeometries(pieces)!;
}
