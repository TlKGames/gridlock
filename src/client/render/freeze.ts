// Buildings, street furniture, shop signs and gas stations keep their transforms.
// Visibility and individual instance matrices can still change. Three traverses
// frozen children unless a parent like FrozenCity's fixed root stops the walk.
import type * as THREE from 'three';

/** Fixes the matrices of `objs` and everything under them, without recomputing local transforms each frame. */
export function freeze(objs: Iterable<THREE.Object3D>): void {
  for (const o of objs) {
    o.updateMatrixWorld(true);
    o.traverse((c) => { c.matrixAutoUpdate = false; });
    o.matrixWorldAutoUpdate = false;
  }
}

/** Runs `make`, then freezes whatever it added to `scene`. */
export function frozen<T>(scene: THREE.Object3D, make: () => T): T {
  const before = new Set(scene.children);
  const out = make();
  freeze(scene.children.filter((c) => !before.has(c)));
  return out;
}
