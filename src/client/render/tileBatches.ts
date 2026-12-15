// Street props (breakables.ts, signalHeads.ts): each view draws one InstancedMesh per shape,
// packing nearby tiles that intersect its camera into one draw (streetPropPass.ts).
// The sun and mirrors keep their own selections. A tile's lamp posts, hydrants,
// trash cans, mailboxes, box-built posts and its traffic lights' heads come and go with the tile.
// Not a BatchedMesh per tile: Chrome on Windows (ANGLE over Direct3D 11) draws a multi-draw one
// instance at a time, ~6,000 draws in each pass downtown; instancing is one draw per shape.
// Things ask for a place first (`add`); `build` makes the meshes to fit, then they're placed and
// colored, and `flush` packs them again after a tile or an instance comes or goes.
import * as THREE from 'three';
import { lampHeadMaterial } from './lampLight';
import { withSnow } from './seasonLook';
import { TILE, tileKey } from './instancing';
import { StreetPropPass, type PropRange } from './streetPropPass';

const partSphere = new THREE.Sphere();

/** How a part is drawn: lit, its vertex colors times its own (`solid`); a lamp's lens, glowing at
 *  night like lampLight.ts's (`lamp`); a signal's lit lens, never shaded (`glow`). One material
 *  draws all three, told apart by a value in each vertex. */
export type Look = 'solid' | 'lamp' | 'glow';
const GLOW: Record<Look, number> = { solid: 0, lamp: 1, glow: 2 };

const material = new THREE.MeshLambertMaterial({ vertexColors: true });
material.onBeforeCompile = (shader) => {
  // The lamps' night glow, as the lamp lens material's (lampLight.ts sets it each frame).
  shader.uniforms.lampGlow = { value: lampHeadMaterial.emissive };
  shader.uniforms.lampLevel = { get value() { return lampHeadMaterial.emissiveIntensity; } };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float glow;\nvarying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;\nuniform vec3 lampGlow;\nuniform float lampLevel;')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vGlow > 0.5 && vGlow < 1.5) totalEmissiveRadiance += lampGlow * lampLevel;')
    // A signal's lens: its own color, as it is, unlit and not tone mapped.
    .replace('#include <tonemapping_fragment>', '#include <tonemapping_fragment>\nif (vGlow > 1.5) gl_FragColor.rgb = diffuseColor.rgb;');
};
material.customProgramCacheKey = () => 'tileBatch';
withSnow(material); // snow on the tops of things (seasonLook.ts)

/** A map tile: drawn while near enough (breakables.ts switches `visible`). */
class Tile {
  private on = true;
  constructor(readonly x: number, readonly y: number, readonly index: number, private owner: TileBatches) {}
  get visible(): boolean { return this.on; }
  set visible(v: boolean) { if (v !== this.on) { this.on = v; this.owner.dirty = true; } }
}

/** One shape's instances across the city: each one's matrix and color kept here, copied into the
 *  mesh while its tile is drawn and it isn't hidden. */
class Group {
  /** CPU source of the nearby instances, ordered by tile. Only the pass meshes enter the scene. */
  private source!: THREE.InstancedMesh;
  // The original tile still controls streaming. Each shape packs only occupied
  // ranges, with finer frustum tests for expensive opaque geometry.
  private tiles: Tile[] = [];
  private rangeOf: number[] = [];
  private cells = new Map<number, number>();
  private readonly divisions: number;
  private matrices!: Float32Array;
  private colors!: Float32Array;
  private hidden!: Uint8Array;
  /** Each instance's place in the mesh (-1: not drawn). */
  private packed!: Int32Array;
  /** Instances by occupied range, from start[t] to start[t + 1]. */
  private order!: Int32Array;
  private start!: Int32Array;
  dirty = true;
  private ranges: PropRange[] = [];
  private main!: StreetPropPass;
  private other?: StreetPropPass;
  private sun?: StreetPropPass;

  constructor(readonly geo: THREE.BufferGeometry, readonly mat: THREE.Material, readonly shadow: boolean) {
    const vertices = geo.index?.count ?? geo.getAttribute('position')?.count ?? 0;
    this.divisions = !mat.transparent && vertices >= 96 * 3 ? 5 : 1;
  }

  reserve(tile: Tile, x: number, z: number): number {
    const d = this.divisions;
    const col = Math.min(d - 1, Math.floor((x / TILE - Math.floor(x / TILE)) * d));
    const row = Math.min(d - 1, Math.floor((z / TILE - Math.floor(z / TILE)) * d));
    const key = (tile.index * d + row) * d + col;
    let range = this.cells.get(key);
    if (range === undefined) {
      range = this.tiles.length;
      this.cells.set(key, range);
      this.tiles.push(tile);
    }
    return this.rangeOf.push(range) - 1;
  }

  build(scene: THREE.Scene): void {
    this.cells.clear();
    const n = this.rangeOf.length, tileCount = this.tiles.length;
    this.matrices = new Float32Array(n * 16);
    for (let i = 0; i < n; i++) this.matrices[i * 16] = this.matrices[i * 16 + 5] = this.matrices[i * 16 + 10] = this.matrices[i * 16 + 15] = 1;
    this.colors = new Float32Array(n * 3).fill(1);
    this.hidden = new Uint8Array(n);
    this.packed = new Int32Array(n).fill(-1);
    this.start = new Int32Array(tileCount + 1);
    for (const range of this.rangeOf) this.start[range + 1]++;
    for (let t = 0; t < tileCount; t++) this.start[t + 1] += this.start[t];
    const next = this.start.slice(0, tileCount);
    this.order = new Int32Array(n);
    this.rangeOf.forEach((range, i) => { this.order[next[range]++] = i; });
    const mesh = (this.source = new THREE.InstancedMesh(this.geo, this.mat, n));
    mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    mesh.count = 0;
    this.ranges = Array.from({ length: tileCount }, () => ({ first: 0, count: 0, revision: 0, bounds: new THREE.Sphere() }));
    this.main = new StreetPropPass(mesh, tileCount, false);
    scene.add(this.main.mesh);
    if (!this.geo.boundingSphere) this.geo.computeBoundingSphere();
  }

  prepare(scene: THREE.Scene, primary: boolean, view: THREE.Frustum, light: THREE.Frustum | null): void {
    const source = this.source;
    if (source.count && !source.boundingSphere) source.computeBoundingSphere();
    if (!primary && !this.other) {
      this.other = new StreetPropPass(source, this.ranges.length, false);
      scene.add(this.other.mesh);
    }
    if (primary && this.other) this.other.mesh.visible = false;
    if (!primary) this.main.mesh.visible = false;
    (primary ? this.main : this.other!).update(source, this.ranges, view);
    if (light && this.shadow) {
      if (!this.sun) {
        this.sun = new StreetPropPass(source, this.ranges.length, true);
        scene.add(this.sun.mesh);
      }
      this.sun.update(source, this.ranges, light);
    } else if (this.sun) this.sun.mesh.visible = false;
  }

  setMatrix(i: number, m: THREE.Matrix4): void {
    const r = this.ranges[this.rangeOf[i]];
    r.bounds.union(partSphere.copy(this.geo.boundingSphere!).applyMatrix4(m));
    r.revision++;
    m.toArray(this.matrices, i * 16);
    const p = this.packed[i];
    if (p >= 0) m.toArray(this.source.instanceMatrix.array, p * 16);
  }

  setColor(i: number, c: THREE.Color): void {
    this.ranges[this.rangeOf[i]].revision++;
    c.toArray(this.colors, i * 3);
    const p = this.packed[i];
    if (p >= 0) c.toArray(this.source.instanceColor!.array, p * 3);
  }

  flush(all: boolean): void {
    if (all || this.dirty) this.pack();
  }

  setHidden(i: number, hide: boolean): void {
    if (!!this.hidden[i] === hide) return;
    this.hidden[i] = hide ? 1 : 0;
    this.ranges[this.rangeOf[i]].revision++;
    this.dirty = true;
  }

  /** Copies the drawn instances to the front of the mesh. */
  private pack(): void {
    const tiles = this.tiles;
    this.dirty = false;
    this.packed.fill(-1);
    const am = this.source.instanceMatrix, ac = this.source.instanceColor!;
    const ma = am.array as Float32Array, ca = ac.array as Float32Array;
    let c = 0;
    for (let t = 0; t < tiles.length; t++) {
      const range = this.ranges[t];
      range.first = c;
      range.count = 0;
      if (!tiles[t].visible) continue;
      for (let k = this.start[t]; k < this.start[t + 1]; k++) {
        const i = this.order[k];
        if (this.hidden[i]) continue;
        ma.set(this.matrices.subarray(i * 16, i * 16 + 16), c * 16);
        ca.set(this.colors.subarray(i * 3, i * 3 + 3), c * 3);
        this.packed[i] = c++;
      }
      range.count = c - range.first;
    }
    this.source.count = c;
  }
}

/** One instance's place: its shape's group and its number there; its tile. */
export class BatchSlot {
  constructor(private group: Group, readonly id: number, private tile: Tile) {}
  setMatrix(m: THREE.Matrix4): void { this.group.setMatrix(this.id, m); }
  setColor(c: THREE.Color): void { this.group.setColor(this.id, c); }
  private visible = true;
  private selected = true;
  setVisible(v: boolean): void { this.visible = v; this.group.setHidden(this.id, !v || !this.selected); }
  select(v: boolean): void { this.selected = v; this.group.setHidden(this.id, !v || !this.visible); }
  /** Its tile is near enough to draw. */
  get drawn(): boolean { return this.tile.visible; }
}

export class TileBatches {
  private tileOf = new Map<number, Tile>();
  private tiles: Tile[] = [];
  private groups = new Map<THREE.BufferGeometry, Map<THREE.Material, Group>>();
  private view = new THREE.Frustum();
  private projectionView = new THREE.Matrix4();
  private ready: (() => void)[] = [];
  /** A tile came or went since the last `flush`. */
  dirty = true;

  /** The map tiles with something in them (anything with a `visible` switch), and a point in each. */
  get built(): readonly { x: number; y: number; tile: { visible: boolean } }[] { return this.tiles.map((t) => ({ x: t.x, y: t.y, tile: t })); }

  /** A place for one `geo` drawn as `look` in the tile holding (`x`, `y`); placed once built. With
   *  its own `mat` (a picture: a stop sign's face), `look` is only whether it casts a shadow. */
  add(x: number, y: number, look: Look, geo: THREE.BufferGeometry, mat?: THREE.Material): BatchSlot {
    const k = tileKey(x, y);
    let t = this.tileOf.get(k);
    if (!t) { t = new Tile(x, y, this.tiles.length, this); this.tileOf.set(k, t); this.tiles.push(t); }
    const shape = mat ? geo : prepared(geo, look), m = mat ?? material;
    let byMat = this.groups.get(shape);
    if (!byMat) this.groups.set(shape, (byMat = new Map()));
    let g = byMat.get(m);
    // A signal's lens and cap are in its housing's shadow.
    if (!g) byMat.set(m, (g = new Group(shape, m, look !== 'glow')));
    return new BatchSlot(g, g.reserve(t, x, y), t);
  }

  // Cluster detail switches so driving through town does not walk every prop or
  // repack unchanged groups. Distance culling and damage remain independent.
  private levels = new Map<string, { x: number; z: number; near: BatchSlot[]; far: BatchSlot[]; detailed: boolean }>();

  lod(x: number, z: number, near: BatchSlot[], far: BatchSlot[]): void {
    const i = Math.floor(x / 24), j = Math.floor(z / 24), key = i + ',' + j;
    let cell = this.levels.get(key);
    if (!cell) this.levels.set(key, cell = { x: i * 24 + 12, z: j * 24 + 12, near: [], far: [], detailed: true });
    cell.near.push(...near);
    cell.far.push(...far);
  }

  updateDetail(x: number, z: number): void {
    for (const cell of this.levels.values()) {
      const dx = cell.x - x, dz = cell.z - z;
      const radius = cell.detailed ? 112 : 96;
      const detailed = dx * dx + dz * dz < radius * radius;
      if (cell.detailed === detailed) continue;
      cell.detailed = detailed;
      for (const slot of cell.near) slot.select(detailed);
      for (const slot of cell.far) slot.select(!detailed);
    }
  }

  /** Runs `fn` once the meshes are built (to place and color what it asked for). */
  afterBuild(fn: () => void): void { this.ready.push(fn); }

  build(scene: THREE.Scene): void {
    for (const byMat of this.groups.values()) for (const g of byMat.values()) g.build(scene);
    for (const cell of this.levels.values()) for (const slot of cell.far) slot.select(false);
    for (const fn of this.ready) fn();
    this.ready = [];
    this.flush();
  }

  /** Called after camera matrices are current, for the main view, a mirror or a listing photo. */
  prepare(scene: THREE.Scene, camera: THREE.Camera, primary: boolean, shadow: THREE.Frustum | null): void {
    this.view.setFromProjectionMatrix(this.projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const byMat of this.groups.values()) for (const g of byMat.values()) g.prepare(scene, primary, this.view, shadow);
  }

  /** Rebuild the nearby ranges after distance or individual visibility changes. */
  flush(): void {
    const all = this.dirty;
    this.dirty = false;
    for (const byMat of this.groups.values()) for (const g of byMat.values()) g.flush(all);
  }
}

const cache = new Map<Look, WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>>();

/** A shape as the shared material draws it: its position, normal and index, a color (white where it
 *  has none, so its instance's color shows) and its look. */
function prepared(geo: THREE.BufferGeometry, look: Look): THREE.BufferGeometry {
  let byGeo = cache.get(look);
  if (!byGeo) cache.set(look, (byGeo = new WeakMap()));
  let out = byGeo.get(geo);
  if (out) return out;
  const n = geo.getAttribute('position').count;
  out = new THREE.BufferGeometry();
  out.setAttribute('position', geo.getAttribute('position'));
  out.setAttribute('normal', geo.getAttribute('normal'));
  if (geo.index) out.setIndex(geo.index);
  const color = geo.getAttribute('color');
  out.setAttribute('color', color?.itemSize === 3 ? color : new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  out.setAttribute('glow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(GLOW[look]), 1));
  byGeo.set(geo, out);
  return out;
}

/** `geo` seen from both sides (its faces doubled, turned round), for a shape drawn front side only. */
export function bothSides(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = geo.index ? geo.toNonIndexed() : geo;
  const p = src.getAttribute('position'), nr = src.getAttribute('normal'), n = p.count;
  const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6);
  pos.set(p.array as Float32Array); nor.set(nr.array as Float32Array);
  // Each triangle again with two corners swapped, its normals flipped.
  for (let t = 0; t < n; t += 3) {
    for (const [to, from] of [[0, 0], [1, 2], [2, 1]]) {
      const i = (n + t + to) * 3, j = (t + from) * 3;
      for (let c = 0; c < 3; c++) { pos[i + c] = p.array[j + c]; nor[i + c] = -nr.array[j + c]; }
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
