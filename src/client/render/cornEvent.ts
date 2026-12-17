import * as THREE from 'three';
import type { FieldPose } from '../../shared/seasonalFields';
import { groundAt } from '../../shared/world/terrain';
import { coloredModel } from './modelGeometry';
import { ruralModel } from './models';

export class CornView {
  private mesh?: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  constructor(private scene: THREE.Scene) {}

  sync(pose?: FieldPose) {
    if (!pose) {
      if (this.mesh) this.mesh.visible = false;
      return;
    }
    if (!this.mesh) {
      const art = ruralModel('scarecrow');
      const geometry = art && coloredModel(art);
      if (!geometry) return;
      this.mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }));
      this.mesh.receiveShadow = true;
      this.scene.add(this.mesh);
    }
    // Deliberately snap to the room pose. Interpolation could reveal a step after a turn.
    const [x, y, angle] = pose;
    this.mesh.position.set(x, groundAt(x, y), y);
    this.mesh.rotation.y = -angle;
    this.mesh.visible = true;
  }

  dispose() {
    this.mesh?.removeFromParent();
    this.mesh?.geometry.dispose();
    this.mesh?.material.dispose();
    this.mesh = undefined;
  }
}
