// Each shape is instanced once per view. Its visible tiles occupy consecutive ranges in a
// small GPU buffer. Turning the camera usually keeps most ranges in the same place.
import * as THREE from 'three';

export interface PropRange {
  bounds: THREE.Sphere;
  first: number;
  count: number;
  revision: number;
}

export class StreetPropPass {
  readonly mesh: THREE.InstancedMesh;
  private offsets: Int32Array;
  private revisions: Float64Array;
  private count = 0;
  /** Stable tile order for this shape, including tiles whose instances are currently hidden. */
  private populated: readonly number[];

  constructor(source: THREE.InstancedMesh, tiles: number, private shadow: boolean, populated?: readonly number[]) {
    // TileBatches packs occupied ranges contiguously. Sparse callers can supply explicit indices.
    this.populated = populated ?? Array.from({ length: tiles }, (_, i) => i);
    const mesh = this.mesh = new THREE.InstancedMesh(source.geometry, source.material, 0);
    this.offsets = new Int32Array(tiles).fill(-1);
    this.revisions = new Float64Array(tiles);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.castShadow = shadow;
    mesh.receiveShadow = !shadow;
    mesh.userData.tileBatch = true;
    if (shadow) {
      // The sun has its own list, including casters behind the player. Its mesh has zero
      // instances in color passes (no GPU draw), and exposes its count only for the shadow draw.
      mesh.onBeforeShadow = () => { mesh.count = this.count; };
      mesh.onAfterShadow = () => { mesh.count = 0; };
    }
  }

  update(source: THREE.InstancedMesh, ranges: PropRange[], frustum: THREE.Frustum): void {
    const mesh = this.mesh;
    let count = 0, first = Infinity, end = 0;
    for (const i of this.populated) {
      const r = ranges[i];
      const offset = r.count && (r.bounds.isEmpty() || frustum.intersectsSphere(r.bounds)) ? count : -1;
      if (offset >= 0) {
        count += r.count;
        if (offset !== this.offsets[i] || r.revision !== this.revisions[i]) {
          first = Math.min(first, offset);
          end = count;
        }
      }
      this.offsets[i] = offset;
      this.revisions[i] = r.revision;
    }
    this.count = count;
    mesh.visible = count > 0;
    mesh.count = this.shadow ? 0 : count;
    if (!count) return;
    // Keep the original shape's depth-sort position when its visible subset changes.
    mesh.boundingSphere = source.boundingSphere;
    if (count > mesh.instanceMatrix.count) {
      mesh.dispose(); // release the old instance attributes before replacing them
      const capacity = THREE.MathUtils.ceilPowerOfTwo(count);
      mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(THREE.DynamicDrawUsage);
      if (!this.shadow) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
      first = 0; end = count;
    }
    if (first >= end) return;
    for (const i of this.populated) {
      const at = this.offsets[i], r = ranges[i];
      if (at < first || at >= end) continue;
      const from = r.first, to = from + r.count;
      mesh.instanceMatrix.array.set(source.instanceMatrix.array.subarray(from * 16, to * 16), at * 16);
      mesh.instanceColor?.array.set(source.instanceColor!.array.subarray(from * 3, to * 3), at * 3);
    }
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!attr) continue;
      attr.addUpdateRange(first * attr.itemSize, (end - first) * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
