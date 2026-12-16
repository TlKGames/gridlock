// Work in actor space. The root already follows the floor, step or ice under the actor.
// Read only the vertical row of the transform, without updating the world or the skeleton.
import * as THREE from 'three';
import type { PedView } from './pedMesh';

const transform = new THREE.Matrix4(), local = new THREE.Matrix4();
export function lowestPoint(body: THREE.Group, leg: THREE.Mesh, shin: THREE.Mesh): number {
  const p = shin.geometry.attributes.position;
  if (!p) return 0;
  transform.compose(body.position, body.quaternion, body.scale)
    .multiply(local.compose(leg.position, leg.quaternion, leg.scale))
    .multiply(local.compose(shin.position, shin.quaternion, shin.scale));
  const e = transform.elements;
  let y = Infinity;
  for (let i = 0; i < p.count; i++) y = Math.min(y, e[1] * p.getX(i) + e[5] * p.getY(i) + e[9] * p.getZ(i));
  return y + e[13];
}

/** Resolve the supporting foot after both legs and the final body lean have been blended.
 *  Leave a lifted foot alone, including when both feet clear the floor. */
export function clearFloor(v: PedView): void {
  v.body.position.y -= Math.min(0, lowestPoint(v.body, v.legL, v.shinL), lowestPoint(v.body, v.legR, v.shinR));
}
