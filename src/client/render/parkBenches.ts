import { groundAt } from '../../shared/world/terrain';
import * as THREE from 'three';
import type { ParkPiece } from '../../shared/world/parkLayout';
import { byTile } from './instancing';
import { instancedLevels } from './instancedLevels';
import { coloredModel } from './modelGeometry';
import type { Model } from './models';
import { withSnow } from './seasonLook';

const material = withSnow(new THREE.MeshLambertMaterial({ vertexColors: true }));

/** Both models use the same seat placements. Return false if the park kit lacks either level
 * so the caller can draw its usual single model or box stand-in. */
export function buildParkBenches(scene: THREE.Scene, pieces: ParkPiece[], lookup: (id: string) => Model | undefined): boolean {
  const benches = pieces.filter(p => p.kind === 'bench');
  if (!benches.length) return true;
  const model = lookup('bench'), distant = lookup('bench_far');
  if (!model || !distant) return false;
  const near = coloredModel(model), far = coloredModel(distant);
  if (!near || !far) return false;
  const outline = lookup('bench_silhouette');
  const silhouette = outline && coloredModel(outline);
  const matrix = new THREE.Matrix4();
  for (const group of byTile(benches, p => [p.x, p.y]).values()) {
    const mesh = new THREE.InstancedMesh(near, material, group.length);
    group.forEach((p, i) => mesh.setMatrixAt(i, matrix.makeRotationY(-p.angle).setPosition(p.x, groundAt(p.x,p.y), p.y)));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    const lod = instancedLevels(mesh, far, silhouette ?? undefined);
    lod.name = 'Park benches';
    // Keep the low-poly silhouette until the park leaves the camera frustum.
    scene.add(lod);
  }
  return true;
}
