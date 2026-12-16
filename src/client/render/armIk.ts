// Two-bone arms for the box-built peds (pedMesh.ts): an upper arm hung from the shoulder and a
// forearm (with the hand) hung from the elbow, both hanging along -y at rest. reach() bends one to put
// the hand on a point, the elbow toward a pole, the way a person's arm finds a grip.
import * as THREE from 'three';
import { SHOULDER_R as GUN_SHOULDER } from '../../shared/sim/gunHold';

/** Shoulder to elbow, and elbow to the middle of the hand, life size (meters before the ped scale). */
export const UPPER = 0.33;
export const FORE = 0.33;
/** The shoulders in the body's own space, life size (x forward, y up, z to the right). */
export const SHOULDER_R = new THREE.Vector3(...GUN_SHOULDER);
export const SHOULDER_L = new THREE.Vector3(0, 1.47, -0.34);
/** Where each elbow points when it bends: down, a little back and out to its own side. */
export const POLE_R = new THREE.Vector3(-0.35, -1, 0.55).normalize();
export const POLE_L = new THREE.Vector3(-0.35, -1, -0.55).normalize();

const DOWN = new THREE.Vector3(0, -1, 0);
const dir = new THREE.Vector3(), side = new THREE.Vector3(), elbow = new THREE.Vector3(), fore = new THREE.Vector3();
const q = new THREE.Quaternion();

/** Bends the arm so its hand lands on `target` (body space, life size), or as near as the arm
 *  reaches. `upper` pivots at `shoulder`; `forearm` is its child, pivoting at the elbow. */
export function reach(upper: THREE.Object3D, forearm: THREE.Object3D, shoulder: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3,
  first = UPPER, second = FORE): void {
  dir.subVectors(target, shoulder);
  const d = THREE.MathUtils.clamp(dir.length(), 0.08, first + second - 1e-3);
  dir.normalize();
  // The law of cosines gives the angle at the shoulder; the pole says which way the elbow goes.
  const cosA = (first * first + d * d - second * second) / (2 * first * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  side.copy(pole).addScaledVector(dir, -pole.dot(dir));
  if (side.lengthSq() < 1e-6) side.set(-1, 0, 0).addScaledVector(dir, -dir.x);
  side.normalize();
  elbow.copy(dir).multiplyScalar(first * cosA).addScaledVector(side, first * sinA);
  fore.copy(dir).multiplyScalar(d).sub(elbow).normalize();
  upper.quaternion.setFromUnitVectors(DOWN, elbow.normalize());
  q.setFromUnitVectors(DOWN, fore);
  forearm.quaternion.copy(upper.quaternion).invert().multiply(q);
}

/** Straightens both joints, ready for a pose set by angles (walking, riding, hands up, down). */
export function relax(upper: THREE.Object3D, forearm: THREE.Object3D): void {
  upper.rotation.set(0, 0, 0);
  forearm.rotation.set(0, 0, 0);
}

/** Where the arm's hand is now, in the body's space (scaled, as the meshes are). */
export function handOf(upper: THREE.Object3D, forearm: THREE.Object3D, out: THREE.Vector3, scale: number): THREE.Vector3 {
  out.set(0, -FORE * scale, 0).applyQuaternion(forearm.quaternion).add(forearm.position);
  return out.applyQuaternion(upper.quaternion).add(upper.position);
}
