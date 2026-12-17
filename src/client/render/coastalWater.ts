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
  let sandDepth=0;
  function band(a:number,b:number,inner:number){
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
    geo.setAttribute('sandDepth',new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(sandDepth),1));
    pieces.push(geo);
  }
  let cursor = from;
  for (const beach of spans) {
    const r = beach.rect, end = across ? r.x1 : r.y1;
    const edge = shore === 'n' ? r.y0 : shore === 's' ? r.y1 : shore === 'w' ? r.x0 : r.x1;
    band(cursor, first(beach), quay);
    band(first(beach), end, edge-Math.sign(edge-quay)*5);
    cursor = end;
  }
  band(cursor, to, quay);
  return mergeGeometries(pieces)!;
}
