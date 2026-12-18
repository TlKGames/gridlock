import { GRID } from '../../shared/world/mountainGrades';
import {streetGrades} from '../../shared/world/streetGrades';
// The continuous street painting, clipped at the quay and split on exactly the local terrain grid.
// A loaded tile takes over its two triangles. Both textures still blend on that tile's one surface.
import * as THREE from 'three';
import type { CityMap } from '../../shared/world/city';
import { SIDEWALK_W } from '../../shared/world/cityTypes';
import { KERB_H, roadZ } from '../../shared/world/pavement';
import { CHUNK } from './groundPaint';

export class GroundAtlas extends THREE.PlaneGeometry {
  private i0: number;
  private j0: number;
  private columns: number;
  private rows: number;

  // The flat atlas would expose the end of the deck until the detailed approach loads.
  // Each ramp piece belongs to the same tile as its replacement, including on eviction.
  private graded = new Set<number>();
  private original?: Uint16Array | Uint32Array;
  private ramps = new Map<number, number[]>();

  constructor(lo: number, hiX: number, hiY: number, map?: CityMap) {
    const i0 = Math.floor(lo / CHUNK), j0 = Math.floor(lo / CHUNK);
    const columns = Math.ceil(hiX / CHUNK) - i0, rows = Math.ceil(hiY / CHUNK) - j0;
    super(1, 1, columns, rows);
    this.i0 = i0; this.j0 = j0; this.columns = columns; this.rows = rows;
    const { position, normal, uv } = this.attributes;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
      const x = THREE.MathUtils.clamp((i + i0) * CHUNK, lo, hiX);
      const z = THREE.MathUtils.clamp((j + j0) * CHUNK, lo, hiY);
      const v = j * (columns + 1) + i;
      position.setXYZ(v, x - (lo + hiX) / 2, 0, z - (lo + hiY) / 2);
      normal.setXYZ(v, 0, 1, 0);
      uv.setXY(v, (x - lo) / (hiX - lo), (hiY - z) / (hiY - lo));
    }
    if (map && (map.river || streetGrades(map).sites.length || streetGrades(map).district?.mountains)) this.addRamps(map, lo, hiX, hiY);
    this.index!.setUsage(THREE.DynamicDrawUsage);
  }

  private addRamps(map: CityMap, lo: number, hiX: number, hiY: number): void {
    const pos = Array.from(this.attributes.position.array), uv = Array.from(this.attributes.uv.array);
    const indices = Array.from(this.index!.array);
    for (const b of map.city.bridges) for (const [start, end] of [[b.y0 - SIDEWALK_W, b.y0], [b.y1, b.y1 + SIDEWALK_W]]) {
      for (let i = Math.floor(b.x0 / CHUNK); i * CHUNK < b.x1; i++) {
        for (let j = Math.floor(start / CHUNK); j * CHUNK < end; j++) {
          const key = (j - this.j0) * this.columns + i - this.i0;
          const pieces = this.ramps.get(key) ?? [];
          pieces.push(indices.length);
          this.ramps.set(key, pieces);
          const a = pos.length / 3;
          for (const y of [Math.max(start, j * CHUNK), Math.min(end, (j + 1) * CHUNK)]) {
            for (const x of [Math.max(b.x0, i * CHUNK), Math.min(b.x1, (i + 1) * CHUNK)]) {
              pos.push(x - (lo + hiX) / 2, roadZ(map, x, y) + KERB_H, y - (lo + hiY) / 2);
              uv.push((x - lo) / (hiX - lo), (hiY - y) / (hiY - lo));
            }
          }
          indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
        }
      }
    }
    // Replace the flat pair of triangles, including in depressions. Retain
    // the original six index slots so tile streaming can switch both ways.
    const grades=streetGrades(map);
    const mountain=grades.district?.mountains;
    // Share vertices across the whole lattice, including tile boundaries.
    // Only indices are switched off when a detailed tile streams in.
    const vertices=mountain?new Int32Array(mountain.z.length):undefined;
    if(grades.sites.length||grades.district)for(let j=0;j<this.rows;j++)for(let i=0;i<this.columns;i++){
      const x=(i+this.i0)*CHUNK,y=(j+this.j0)*CHUNK;
      const {xs,ys}=grades.cuts(x,y,CHUNK);
      if(!xs.length&&!ys.length&&!grades.survey(x+CHUNK/2,y+CHUNK/2))continue;
      const key=j*this.columns+i, pieces=this.ramps.get(key)??[];
      this.graded.add(key);this.ramps.set(key,pieces);
      indices.fill(0,key*6,key*6+6);
      if(mountain && vertices){
        const first=(y/GRID)*mountain.cols+x/GRID;
        for(let v=0;v<=CHUNK/GRID;v++)for(let u=0;u<=CHUNK/GRID;u++){
          const k=first+v*mountain.cols+u;
          if(!vertices[k]){
            const px=Math.max(lo,Math.min(hiX,x+u*GRID)),py=Math.max(lo,Math.min(hiY,y+v*GRID));
            vertices[k]=pos.length/3;
            const q=grades.district?.transform(px,py);
            pos.push((q?.x??px)-(lo+hiX)/2,mountain.z[k],(q?.y??py)-(lo+hiY)/2);
            uv.push((px-lo)/(hiX-lo),(hiY-py)/(hiY-lo));
          }
          if(!v||!u)continue;
          const a=vertices[k-mountain.cols-1],b=vertices[k-mountain.cols],d=vertices[k-1];
          pieces.push(indices.length);
          indices.push(a,d,b,d,vertices[k],b);
        }
        continue;
      }
      xs.unshift(Math.max(lo,x));xs.push(Math.min(hiX,x+CHUNK));
      ys.unshift(Math.max(lo,y));ys.push(Math.min(hiY,y+CHUNK));
      for(let v=1;v<ys.length;v++)for(let u=1;u<xs.length;u++){
        const a=pos.length/3;
        for(const py of [ys[v-1],ys[v]])for(const px of [xs[u-1],xs[u]]){
          const q=grades.district?.transform(px,py);
          pos.push((q?.x??px)-(lo+hiX)/2,grades.survey(px,py),(q?.y??py)-(lo+hiY)/2);
          uv.push((px-lo)/(hiX-lo),(hiY-py)/(hiY-lo));
        }
        pieces.push(indices.length);
        const mid=grades.survey((xs[u]+xs[u-1])/2,(ys[v]+ys[v-1])/2);
        const gap=(j:number,k:number)=>Math.abs(mid-(pos[3*(a+j)+1]+pos[3*(a+k)+1])/2);
        if(gap(0,3)<gap(1,2)) indices.push(a,a+2,a+3,a,a+3,a+1);
        else indices.push(a,a+2,a+1,a+2,a+3,a+1);
      }
    }
    this.setIndex(indices);
    this.original=this.index!.array.slice() as Uint16Array | Uint32Array;
    this.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.deleteAttribute('normal');
    this.computeVertexNormals();
  }

  hasRamp(i: number, j: number): boolean {
    return this.ramps.has((j - this.j0) * this.columns + i - this.i0);
  }

  setDetailed(i: number, j: number, detailed: boolean): void {
    i -= this.i0; j -= this.j0;
    if (i < 0 || j < 0 || i >= this.columns || j >= this.rows) return;
    const a = j * (this.columns + 1) + i, b = a + this.columns + 1;
    const index = this.index!, offset = (j * this.columns + i) * 6;
    if (detailed || this.graded.has(offset/6)) index.array.fill(a, offset, offset + 6);
    else index.array.set([a, b, a + 1, b, b + 1, a + 1], offset);
    index.addUpdateRange(offset, 6);
    const pieces = this.ramps.get(offset / 6);
    if (pieces && this.original) {
      // Several bridge spans may share a tile without being contiguous.
      for (const o of pieces) {
        if (detailed) index.array.fill(a, o, o + 6);
        else for (let k=0;k<6;k++) index.array[o+k]=this.original[o+k];
      }
      index.addUpdateRange(pieces[0],pieces[pieces.length-1]+6-pieces[0]);
    }
    index.needsUpdate = true;
  }
}
