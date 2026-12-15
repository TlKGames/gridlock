import * as THREE from 'three';

// Before the sky (-10) and streets, let the occupant's opaque dash, hood
// and pillars fill depth. Keep glass, decals and special passes in order.
const SEAT_ORDER = -11;

export function cabinDepth(root: THREE.Group, inside: boolean): void {
  for (const part of root.children) {
    if (!(part instanceof THREE.Mesh)) continue;
    if (part.renderOrder === SEAT_ORDER) part.renderOrder = 0;
    if (!inside || part.renderOrder !== 0) continue;
    const mat = part.material;
    if (!Array.isArray(mat) && !mat.transparent && mat.depthWrite && mat.depthTest &&
        mat.colorWrite && !mat.stencilWrite && !mat.polygonOffset && mat.blending === THREE.NormalBlending) {
      part.renderOrder = SEAT_ORDER;
    }
  }
}
