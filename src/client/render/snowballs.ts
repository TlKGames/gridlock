import * as THREE from 'three';
import { MAX_SNOWBALLS } from '../../shared/protocol';

/** Each nearby snapshot replaces the previous set, including an empty one on thaw.
 *  Only extrapolate between snapshots, never keep flying through a lost connection. */
export class SnowballView {
  private mesh?: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private pose = new THREE.Matrix4();
  private stamp = 0;
  private rows?: number[];

  constructor(private scene: THREE.Scene) {}

  sync(rows: number[] | undefined, stamp: number) {
    this.rows = rows;
    this.stamp = stamp;
  }

  update(now: number) {
    const rows = this.rows, age = Math.max(0, (now - this.stamp) / 1000);
    if (!rows?.length || age > .3) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh) {
      this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(.105, 10, 7),
        new THREE.MeshBasicMaterial({ color: 0xf4fbff }), MAX_SNOWBALLS);
      this.mesh.frustumCulled = false;
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(this.mesh);
    }
    const m = this.mesh, t = Math.min(.08, age);
    m.count = 0;
    m.visible = true;
    for (let i = 0; i + 5 < rows.length && m.count < MAX_SNOWBALLS; i += 6) {
      m.setMatrixAt(m.count++, this.pose.makeTranslation(rows[i] + t * rows[i+3],
        rows[i+2] + t * rows[i+5], rows[i+1] + t * rows[i+4]));
    }
    m.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    const m = this.mesh;
    if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); m.dispose(); }
  }
}
