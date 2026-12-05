// Knocked posts and changing signals use stable city-wide instance IDs. Keep their source
// matrices/colors in that order and send only nearby tiles to the renderer, in one draw per part.
import * as THREE from 'three';
import { groundAt } from '../../shared/world/terrain';
import { reach } from './detailReach';
import { TILE, tileKey } from './instancing';

interface Tile { x: number; z: number; indices: number[]; visible: boolean }

class StreetBatch {
  readonly mesh: THREE.InstancedMesh;
  private tiles = new Map<number, Tile>();
  private indices: number[] = [];
  private matrixVersion = -1;
  private colorVersion = -1;

  constructor(private source: THREE.InstancedMesh) {
    const mesh = this.mesh = new THREE.InstancedMesh(source.geometry, source.material, source.count);
    mesh.name = 'Nearby street props';
    mesh.castShadow = source.castShadow;
    mesh.receiveShadow = source.receiveShadow;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (source.instanceColor) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(source.count * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    const matrices = source.instanceMatrix.array;
    for (let i = 0; i < source.count; i++) {
      const x = matrices[16 * i + 12], z = matrices[16 * i + 14];
      const key = tileKey(x, z);
      let tile = this.tiles.get(key);
      if (!tile) {
        tile = { x: (Math.floor(x / TILE) + 0.5) * TILE, z: (Math.floor(z / TILE) + 0.5) * TILE, indices: [], visible: false };
        this.tiles.set(key, tile);
      }
      tile.indices.push(i);
    }
    // Preserve frustum culling for sparse batches. Allow a pole to tip about its base.
    source.computeBoundingSphere();
    mesh.boundingSphere = source.boundingSphere!.clone();
    mesh.boundingSphere.radius += 24;
    mesh.count = 0;
  }

  select(x: number, z: number, radius: number): void {
    let changed = false;
    for (const tile of this.tiles.values()) {
      const dx = Math.max(0, Math.abs(x - tile.x) - TILE / 2);
      const dz = Math.max(0, Math.abs(z - tile.z) - TILE / 2);
      const visible = dx * dx + dz * dz <= radius * radius;
      if (visible !== tile.visible) { tile.visible = visible; changed = true; }
    }
    if (!changed) return;
    this.indices.length = 0;
    for (const tile of this.tiles.values()) if (tile.visible) {
      for (const i of tile.indices) this.indices.push(i);
    }
    this.mesh.count = this.indices.length;
    this.matrixVersion = this.colorVersion = -1;
  }

  private copy(from: THREE.InstancedBufferAttribute, to: THREE.InstancedBufferAttribute): void {
    const size = from.itemSize, src = from.array, dst = to.array;
    let next = 0;
    for (const i of this.indices) {
      const start = i * size;
      for (let c = 0; c < size; c++) dst[next++] = src[start + c];
    }
    to.clearUpdateRanges();
    to.addUpdateRange(0, next);
    to.needsUpdate = true;
  }

  sync(): void {
    if (!this.mesh.count) return;
    const { instanceMatrix, instanceColor } = this.source;
    if (instanceMatrix.version !== this.matrixVersion) {
      this.copy(instanceMatrix, this.mesh.instanceMatrix);
      this.matrixVersion = instanceMatrix.version;
    }
    if (instanceColor && instanceColor.version !== this.colorVersion) {
      this.copy(instanceColor, this.mesh.instanceColor!);
      this.colorVersion = instanceColor.version;
    }
  }
}

interface StreetScene { batches: StreetBatch[]; x: number; z: number; radius: number }
const cities = new WeakMap<THREE.Scene, StreetScene>();

export function addStreetBatch(scene: THREE.Scene, source: THREE.InstancedMesh): void {
  if (!source.count) return;
  let city = cities.get(scene);
  if (!city) {
    city = { batches: [], x: Infinity, z: Infinity, radius: 0 };
    cities.set(scene, city);
  }
  const batch = new StreetBatch(source);
  city.batches.push(batch);
  city.x = Infinity;
  scene.add(batch.mesh);
}

/** The mirror sees the same neighborhood. Recheck tile membership on a coarse grid, in time
 *  for either render pass. A high or wide camera gets a larger neighborhood. */
export function updateStreetBatches(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
  const city = cities.get(scene);
  if (!city) return;
  const eye = camera.position, step = 32;
  const x = Math.round(eye.x / step) * step, z = Math.round(eye.z / step) * step;
  const height = Math.max(0, eye.y - groundAt(eye.x, eye.z));
  const radius = step * (1 + Math.ceil((reach.small + height * Math.max(camera.aspect, reach.perHeight)) / step));
  const moved = city.x !== x || city.z !== z || city.radius !== radius;
  for (const batch of city.batches) {
    if (moved) batch.select(x, z, radius);
    batch.sync();
  }
  city.x = x; city.z = z; city.radius = radius;
}
