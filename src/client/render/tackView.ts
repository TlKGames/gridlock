// A horse's tack as it's sent (the vehicle row's tack code, shared/tack.ts): each worn piece's
// part shown, its leather or cloth in its color; the rest hidden. Only redone when the code changes.
import * as THREE from 'three';
import { tackShown } from '../../shared/tack';
import type { VehicleView } from './vehicleMesh';

export function showTack(v: VehicleView, code: number | undefined): void {
  if (!v.tackParts) return;
  const c = code ?? 0;
  if (v.tackCode === c) return;
  v.tackCode = c;
  v.stirrup = undefined;
  for (const m of v.tackParts.values()) m.visible = false;
  for (const t of tackShown(c)) {
    if (!t.spec.part) continue;
    const tinted = v.tackParts.get('tack_' + t.spec.part), fixed = v.tackParts.get('tack_' + t.spec.part + '_fix');
    if (tinted) { (tinted.material as THREE.MeshLambertMaterial).color.set(t.hex); tinted.visible = true; }
    if (fixed) fixed.visible = true;
    if (fixed && t.spec.slot === 'saddle') v.stirrup = stirrupTop(fixed);
  }
}

/** Its tinted pieces' own materials, let go with the vehicle. */
export function dropTack(v: VehicleView): void {
  for (const [tag, m] of v.tackParts ?? []) if (!tag.endsWith('_fix')) (m.material as THREE.Material).dispose();
}

// In both tack generators the outermost face of the fixed saddle hardware is
// the rectangular tread. Read it when tack changes, including the model offset.
export function stirrupTop(mesh: THREE.Mesh): THREE.Vector3 | undefined {
  const g = mesh.geometry, p = g.attributes.position;
  if (!g.boundingBox) g.computeBoundingBox();
  const z = g.boundingBox!.max.z;
  let x0 = Infinity, x1 = -Infinity, y = -Infinity;
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) < z - 0.0005) continue;
    x0 = Math.min(x0, p.getX(i)); x1 = Math.max(x1, p.getX(i));
    y = Math.max(y, p.getY(i));
  }
  // Western treads are 11 x 10 cm, English and racing irons 8 x 8 cm.
  const width = x1 - x0;
  const inset = Math.abs(width - .11) < .001 ? .05 : Math.abs(width - .08) < .001 ? .04 : 0;
  if (!inset) return undefined;
  return new THREE.Vector3((x0 + x1) / 2, y, z - inset).add(mesh.position);
}
