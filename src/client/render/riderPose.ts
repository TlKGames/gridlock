import * as THREE from 'three';
import { reach } from './armIk';
import { KNEE } from './pedDress';
import type { PedView } from './pedMesh';

// Local y of the trouser hem below the knee in pedDress.
export const CALF = 0.78 - KNEE;
export interface RidingBoots {
  left: THREE.Mesh; right: THREE.Mesh;
  combined: THREE.BufferGeometry; calf: THREE.BufferGeometry;
  sole: THREE.Vector3;
}

export function joinBoots(v: PedView): void {
  const boots = v.boots;
  if (!boots?.left.visible) return;
  boots.left.visible = boots.right.visible = false;
  v.shinL.geometry = v.shinR.geometry = boots.combined;
}

const offset = new THREE.Vector3(), pole = new THREE.Vector3(), target = new THREE.Vector3(), inverse = new THREE.Quaternion();
function fit(v: PedView, leg: THREE.Mesh, shin: THREE.Mesh, boot: THREE.Mesh, sole: THREE.Vector3,
  tread: THREE.Vector3, side: number): void {
  // The two irons mirror each other. Convert the tread from horse space to the
  // rider's body, then aim the knee forward and out around the barrel.
  target.set(tread.x, tread.y, tread.z * side).sub(v.root.position).divide(v.root.scale)
    .applyQuaternion(inverse).divide(v.body.scale).sub(offset.copy(sole).applyQuaternion(inverse));
  reach(leg, shin, leg.position, target, pole.set(1, 0, side * 1.1), -shin.position.y, -boot.position.y);
  // Keep the shoe level about the ankle even when the iron is hitched high.
  boot.quaternion.copy(leg.quaternion).multiply(shin.quaternion).invert().multiply(inverse);
}

export function fitStirrups(v: PedView, tread: THREE.Vector3): void {
  const boots = v.boots ??= v.splitBoots();
  boots.left.visible = boots.right.visible = true;
  v.shinL.geometry = v.shinR.geometry = boots.calf;
  inverse.copy(v.body.quaternion).invert();
  fit(v, v.legL, v.shinL, boots.left, boots.sole, tread, -1);
  fit(v, v.legR, v.shinR, boots.right, boots.sole, tread, 1);
}
