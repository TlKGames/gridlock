// The city is fixed in world coordinates. Three still visits every child of a
// node with matrixWorldAutoUpdate=false, so stop that walk at one identity root.
import * as THREE from 'three';
import { freeze } from './freeze';

class FixedRoot extends THREE.Object3D {
  override updateMatrixWorld(): void {}
}

interface Cell { root: THREE.Object3D; bounds: THREE.Sphere }

/** Broad phase for prebounded static instances. The ordinary mesh tests still
 *  run inside accepted cells. Live batches without stable bounds stay separate. */
export class FrozenCity {
  private cells: Cell[] = [];
  private view = new THREE.Frustum();
  private projectionView = new THREE.Matrix4();

  constructor(scene: THREE.Scene, objects: THREE.Object3D[]) {
    freeze(objects);
    const fixed = new FixedRoot(), byCell = new Map<string, Cell>();
    const sphere = new THREE.Sphere();
    for (const o of objects) {
      if (!(o instanceof THREE.InstancedMesh) || !o.frustumCulled || o.children.length ||
          !o.boundingSphere || o.boundingSphere.isEmpty() || o.userData.tileBatch) {
        fixed.add(o);
        continue;
      }
      sphere.copy(o.boundingSphere).applyMatrix4(o.matrixWorld);
      const key = Math.floor(sphere.center.x / 160) + ',' + Math.floor(sphere.center.z / 160);
      let cell = byCell.get(key);
      if (!cell) {
        cell = { root: new THREE.Object3D(), bounds: new THREE.Sphere() };
        byCell.set(key, cell);
        fixed.add(cell.root);
        this.cells.push(cell);
      }
      cell.root.add(o);
      cell.bounds.union(sphere);
    }
    scene.add(fixed);
  }

  prepare(camera: THREE.Camera, sun: THREE.Frustum | null): void {
    this.view.setFromProjectionMatrix(this.projectionView.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const {root, bounds} of this.cells) {
      root.visible = this.view.intersectsSphere(bounds) || !!sun?.intersectsSphere(bounds);
    }
  }

  // Do not leak a mirror or photo camera's visibility into picking or traversal.
  restore(): void {
    for (const cell of this.cells) cell.root.visible = true;
  }
}
