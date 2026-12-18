import { cutValley } from './valleyMask';
// The ground out along the view at eye level (ground.ts): coarse chunks out to the fog, a pixel a
// meter, all drawn as ONE mesh (one scene object, one draw call) from a texture array, a layer a chunk.
// A far chunk goes once it's been out of the view a while, when there are too many (twice what the
// view wants), and when the full chunk is built in its place.
// The mesh is one set of buffers with room to spare: a chunk that comes in is written on the end, one
// that goes is folded away where it lies (its triangles collapsed to a point), each sending only its
// own part to the GPU. Only once half of it is folded away, or it's full, is it all laid out afresh.
import * as THREE from 'three';
import { UNIVERSE } from '../../shared/packs';
import type { CityMap } from '../../shared/world/city';
import { CHUNK, paintChunk } from './groundPaint';
import { SEASON_GLSL, seasonUniforms } from './seasonLook';
import { terrainGeo } from './terrainMesh';

/** Pixels per meter of a far chunk, and its texture's side. */
const FAR_PX = 1;
const SIDE = CHUNK * FAR_PX;
/** Layers in the texture array: the most far chunks ever kept (64 KB each with mipmaps). */
const LAYERS = 128;
/** Frames out of the view before a far chunk's dropped. */
const UNUSED = 300;
/** Over the cap, only chunks out of the view this many frames go (one wanted every other frame, at
 *  the edge of the view, stays), and enough of them that it's this many under. */
const RECENT = 30, SLACK = 8;
/** Room laid out past what's needed (x), and the least folded away (vertices) worth laying it all
 *  out afresh for. */
const SPARE = 1.5, WASTE = 20000;

/** `geo`: its bent surface out in the hills (terrainMesh.ts), else the shared flat square; `at`/`n`:
 *  its vertices in the mesh's buffers, `iAt`/`ni` its indices (-1: not in them yet). */
interface Far { layer: number; used: number; geo: THREE.BufferGeometry | null; x: number; z: number; at: number; n: number; iAt: number; ni: number }

export class FarGround {
  private chunks = new Map<number, Far>();
  private free: number[] = [];
  private tex: THREE.DataArrayTexture;
  private mesh: THREE.Mesh;
  readonly material: THREE.MeshLambertMaterial;
  private worker?: Worker;
  private canUseWorker = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
  private painting?: { k: number; i: number; j: number; hills: THREE.BufferGeometry | null; used: number; cancelled: boolean };
  private canvas = document.createElement('canvas');
  private flat = new THREE.PlaneGeometry(CHUNK, CHUNK).rotateX(-Math.PI / 2);
  /** Built and waiting to go into the mesh (at the next update). */
  private pending: Far[] = [];
  /** Vertices and indices in use in the buffers (live or folded away), and vertices folded away. */
  private vUsed = 0;
  private iUsed = 0;
  private waste = 0;

  constructor(scene: THREE.Scene, private map: CityMap, renderer: THREE.WebGLRenderer) {
    for (let l = LAYERS - 1; l >= 0; l--) this.free.push(l);
    const tex = new THREE.DataArrayTexture(new Uint8Array(SIDE * SIDE * 4 * LAYERS), SIDE, SIDE, LAYERS);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    this.tex = tex;
    // Lambert (lit and fogged like the near ground), its color from the chunk's layer. alphaTest: a
    // trench's cut-out (groundPaint.ts) shows through.
    // The time of year on its lawns and the snow lying, as on the near ground (seasonLook.ts).
    const mat = new THREE.MeshLambertMaterial({ alphaTest: 0.5 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.farMap = { value: tex };
      seasonUniforms(s);
      s.vertexShader = `attribute float farLayer;\nvarying vec3 vFar;\nvarying vec3 vFarW;\n${s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvFar = vec3(uv, farLayer);\n\tvFarW = vec3(position.xz, normal.y);')}`;
      s.fragmentShader = `uniform highp sampler2DArray farMap;\nvarying vec3 vFar;\nvarying vec3 vFarW;\n${s.fragmentShader
        .replace('#include <common>', `#include <common>\n${SEASON_GLSL}`)
        .replace('#include <map_fragment>', `diffuseColor *= texture(farMap, vFar);
          diffuseColor.rgb = seasonBed(diffuseColor.rgb, diffuseColor.a);
          float farGrass = smoothstep(0.02, 0.08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
          diffuseColor.rgb = mix(diffuseColor.rgb, seasonGrass(diffuseColor.rgb), farGrass);
          diffuseColor.rgb = mix(diffuseColor.rgb, snowGround(diffuseColor.rgb, vFarW.xy, farGrass), smoothstep(0.55, 0.8, vFarW.z));`)}`;
    };
    mat.customProgramCacheKey = () => 'farGround|season';
    cutValley(mat,map.city);
    this.material = mat;
    this.mesh = new THREE.Mesh(this.buffers(0, 0), mat);
    this.mesh.frustumCulled = false; // (it's round the camera: always partly in view)
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  has(k: number): boolean { return this.chunks.has(k); }
  /** Reserve at most one worker job, and only if the result can fit in the texture. */
  get full(): boolean { return !this.free.length || !!this.painting; }
  /** Wanted this frame (out along the view, or under the full chunk still being built). */
  touch(k: number, frame: number): void {
    const c = this.chunks.get(k);
    if (c) c.used = frame;
    if (this.painting?.k === k) this.painting.used = frame;
  }

  /** A far chunk built over frames (a job, ground.ts): its land's shape, then its paint. */
  *build(k: number, i: number, j: number, frame: number): Generator<void> {
    if (this.full) return;
    const hills = yield* terrainGeo(i * CHUNK, j * CHUNK, CHUNK);
    if (this.canUseWorker) {
      try {
        if (!this.worker) {
          this.worker = new Worker(new URL('./farGroundWorker.ts', import.meta.url), { type: 'module' });
          this.worker.onmessage = ({ data }: MessageEvent<Uint8ClampedArray | null>) => {
            const tile = this.painting;
            if (!tile) return;
            if (!data) { this.stopWorker(); return; }
            this.painting = undefined;
            if (!tile.cancelled) this.store(tile.k, tile.i, tile.j, tile.used, tile.hills, data);
          };
          this.worker.onerror = () => this.stopWorker();
        }
        this.worker.postMessage({ seed: this.map.city.seed, suburbanLayout: this.map.city.suburbanLayout, landscape: this.map.city.landscape, universe: UNIVERSE.id, i, j });
        this.painting = { k, i, j, hills, used: frame, cancelled: false };
        return;
      } catch { this.stopWorker(); }
    }
    yield* paintChunk(this.map, i, j, this.canvas, FAR_PX);
    const px = this.canvas.getContext('2d')!.getImageData(0, 0, SIDE, SIDE).data;
    this.store(k, i, j, frame, hills, px);
  }

  /** Release the worker when leaving this city, or fall back to the local painter on error. */
  stopWorker(): void {
    this.worker?.terminate();
    this.worker = undefined;
    this.canUseWorker = false;
    this.painting?.hills?.dispose();
    this.painting = undefined;
  }

  private store(k: number, i: number, j: number, frame: number, hills: THREE.BufferGeometry | null, px: Uint8ClampedArray): void {
    const layer = this.free.pop();
    if (layer === undefined) { hills?.dispose(); return; }
    // Into its layer, bottom row first (a canvas texture's flipped; layers can't be).
    const data = this.tex.image.data as Uint8Array, row = SIDE * 4, base = layer * SIDE * row;
    for (let r = 0; r < SIDE; r++) data.set(px.subarray((SIDE - 1 - r) * row, (SIDE - r) * row), base + r * row);
    this.tex.addLayerUpdate(layer);
    this.tex.needsUpdate = true;
    const c: Far = { layer, used: frame, geo: hills, x: (i + 0.5) * CHUNK, z: (j + 0.5) * CHUNK, at: -1, n: 0, iAt: -1, ni: 0 };
    this.chunks.set(k, c);
    this.pending.push(c);
  }

  /** The full chunk's built here (or the far one isn't wanted): it goes, folded away at once (so it
   *  never shows through the full chunk built in its place). */
  drop(k: number): void {
    if (this.painting?.k === k) {
      this.painting.hills?.dispose();
      this.painting.hills = null;
      this.painting.cancelled = true;
    }
    const c = this.chunks.get(k);
    if (!c) return;
    if (c.iAt >= 0) {
      const idx = this.mesh.geometry.index!;
      (idx.array as Uint32Array).fill(c.at, c.iAt, c.iAt + c.ni);
      idx.addUpdateRange(c.iAt, c.ni);
      idx.needsUpdate = true;
      this.waste += c.n;
    } else this.pending = this.pending.filter((p) => p !== c);
    c.geo?.dispose();
    this.free.push(c.layer);
    this.chunks.delete(k);
  }

  /** Once a frame, after the builds: drop what's not wanted (out of the view UNUSED frames, or, over
   *  twice what the view wants, the longest out of it), then put the new ones in the mesh. */
  update(frame: number, inView: number): void {
    for (const [k, c] of this.chunks) if (frame - c.used > UNUSED) this.drop(k);
    const cap = Math.min(LAYERS - 1, Math.max(24, inView * 2));
    if (this.chunks.size > cap) {
      const old = [...this.chunks.entries()].filter(([, c]) => frame - c.used >= RECENT).sort((a, b) => a[1].used - b[1].used);
      for (const [k] of old.slice(0, this.chunks.size - (cap - SLACK))) this.drop(k);
    }
    if (this.waste > Math.max(WASTE, this.vUsed / 2)) this.layOut();
    while (this.pending.length && this.place(this.pending[0])) this.pending.shift();
    if (this.pending.length) this.layOut();
    this.mesh.visible = this.chunks.size > 0;
  }

  /** Empty buffers with room for `nv` vertices and `ni` indices, drawn up to what's used. */
  private buffers(nv: number, ni: number): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    geo.setAttribute('farLayer', new THREE.BufferAttribute(new Float32Array(nv), 1));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(ni), 1));
    geo.setDrawRange(0, 0);
    return geo;
  }

  /** `c` written on the end of the buffers (only its part sent to the GPU); false if there's no room. */
  private place(c: Far): boolean {
    const geo = this.mesh.geometry, g = c.geo ?? this.flat, cnt = g.attributes.position.count, ix = g.index!.array;
    const P = geo.attributes.position as THREE.BufferAttribute, N = geo.attributes.normal as THREE.BufferAttribute;
    const U = geo.attributes.uv as THREE.BufferAttribute, L = geo.attributes.farLayer as THREE.BufferAttribute, I = geo.index!;
    if (this.vUsed + cnt > L.count || this.iUsed + ix.length > I.count) return false;
    const v = this.vUsed, n = this.iUsed, pos = P.array as Float32Array, p = g.attributes.position.array, idx = I.array as Uint32Array;
    for (let q = 0; q < cnt; q++) {
      pos[(v + q) * 3] = p[q * 3] + c.x;
      pos[(v + q) * 3 + 1] = p[q * 3 + 1];
      pos[(v + q) * 3 + 2] = p[q * 3 + 2] + c.z;
    }
    (N.array as Float32Array).set(g.attributes.normal.array, v * 3);
    (U.array as Float32Array).set(g.attributes.uv.array, v * 2);
    (L.array as Float32Array).fill(c.layer, v, v + cnt);
    for (let q = 0; q < ix.length; q++) idx[n + q] = ix[q] + v;
    for (const [a, size] of [[P, 3], [N, 3], [U, 2], [L, 1]] as const) { a.addUpdateRange(v * size, cnt * size); a.needsUpdate = true; }
    I.addUpdateRange(n, ix.length);
    I.needsUpdate = true;
    c.at = v; c.n = cnt; c.iAt = n; c.ni = ix.length;
    this.vUsed += cnt;
    this.iUsed += ix.length;
    geo.setDrawRange(0, this.iUsed);
    return true;
  }

  /** Every far chunk laid out afresh in new buffers, with room to spare (what's folded away gone). */
  private layOut(): void {
    let nv = 0, ni = 0;
    for (const c of this.chunks.values()) { const g = c.geo ?? this.flat; nv += g.attributes.position.count; ni += g.index!.count; }
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.buffers(Math.ceil(nv * SPARE) + 4, Math.ceil(ni * SPARE) + 6);
    this.vUsed = this.iUsed = this.waste = 0;
    this.pending = [];
    for (const c of this.chunks.values()) this.place(c);
  }

  /** How many far chunks are kept (the perf checks read it). */
  get size(): number { return this.chunks.size; }
}
