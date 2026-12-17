// Collects many copies of one geometry (position, scale, yaw, color) into InstancedMeshes,
// split into map tiles so the renderer (and the shadow pass) can frustum-cull each tile.
import * as THREE from 'three';
import { markBuilding } from './buildingPicking';
import { isSmall, smallDetail } from './detailReach';
import { ownInstance } from './hideable';

interface Inst { x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number; rise?: number; skew?:number; color: string; owner: number; lot?: number }

export const TILE = 160;

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const p = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const c = new THREE.Color();

export const tileKey = (x: number, z: number, size = TILE): number => Math.floor(z / size) * 1000 + Math.floor(x / size);

/** Groups items by map tile. */
export function byTile<T>(items: T[], pos: (t: T) => [number, number], size = TILE): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const it of items) {
    const [x, z] = pos(it);
    const k = tileKey(x, z, size);
    let arr = out.get(k);
    if (!arr) { arr = []; out.set(k, arr); }
    arr.push(it);
  }
  return out;
}

export class Batch {
  private items: Inst[] = [];
  /** Instances added from now on belong to this owner (a building that can be hidden; -1 none). */
  owner = -1;
  lot?: number;
  elevation=0;

  constructor(private geo: THREE.BufferGeometry, private mat: THREE.Material, private shadows: { cast: boolean; receive: boolean } = { cast: true, receive: true }) {}

  /** (x, z) is the ground position in world meters, y the base height. */
  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, rot = 0, rise?: number, skew?:number): void {
    this.items.push({ x, y:y+this.elevation, z, sx, sy, sz, rot, rise, skew, color, owner: this.owner, lot: this.lot });
  }

  get size(): number {
    return this.items.length;
  }

  build(scene: THREE.Object3D): THREE.InstancedMesh[] {
    const meshes: THREE.InstancedMesh[] = [];
    this.geo.boundingBox ?? this.geo.computeBoundingBox();
    const ext = this.geo.boundingBox!.getSize(new THREE.Vector3());
    // A tile's small pieces apart from its big ones: they stop drawing far off (detailReach.ts).
    const small = (it: Inst) => isSmall(ext.x * it.sx, ext.y * it.sy, ext.z * it.sz);
    // Use larger cells for static batches only. LOD groups retain their own tile boundaries.
    const groups = [...byTile(this.items, (it) => [it.x, it.z], TILE * 1.5).values()].flatMap((g) => {
      const few = g.filter(small);
      return few.length === g.length || !few.length ? [g] : [few, g.filter((it) => !small(it))];
    });
    for (const group of groups) {
      const mesh = this.emit(scene, group);
      if (small(group[0]) && scene instanceof THREE.Scene) smallDetail(mesh);
      meshes.push(mesh);
    }
    this.items = [];
    return meshes;
  }

  /** A level of detail already groups its parts spatially and controls their visibility. */
  buildTile(parent: THREE.Group): void {
    if (this.items.length) this.emit(parent, this.items);
    this.items = [];
  }

  emptyCopy(): Batch { return new Batch(this.geo, this.mat, this.shadows); }

  private emit(scene: THREE.Object3D, group: Inst[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, group.length);
    group.forEach((it, i) => {
      q.setFromAxisAngle(up, it.rot);
      m.compose(p.set(it.x, it.y, it.z), q, s.set(it.sx, it.sy, it.sz));
      // Rise from one end of local Z to the other, keeping both ends vertical.
      if (it.rise) m.elements[9] = it.rise;
      if (it.skew) m.elements[8] = it.skew;
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(it.color));
      if (it.owner >= 0) ownInstance(it.owner, mesh, i, m);
    });
    if (group.some(it => it.lot !== undefined)) markBuilding(mesh, group.map(it => it.lot));
    mesh.castShadow = this.shadows.cast;
    mesh.receiveShadow = this.shadows.receive;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
    return mesh;
  }
}

/** Unit geometries with their base at y = 0. */
export const UNIT = {
  box: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  cyl: (seg = 8) => new THREE.CylinderGeometry(0.5, 0.5, 1, seg).translate(0, 0.5, 0),
  /** Triangular prism with the ridge along x. */
  gable: () => {
    const shape = new THREE.Shape([new THREE.Vector2(-0.5, 0), new THREE.Vector2(0.5, 0), new THREE.Vector2(0, 1)]);
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false });
    g.translate(0, 0, -0.5);
    g.rotateY(Math.PI / 2);
    g.computeVertexNormals();
    return g;
  },
};

export const lambert = () => new THREE.MeshLambertMaterial();
