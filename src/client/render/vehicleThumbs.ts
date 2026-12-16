// Three-quarter pictures of vehicles for shop cards (the dealership), made once with an offscreen
// renderer and kept. The vehicle meshes are the game's own (vehicleMesh.ts).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeVehicle } from './vehicleMesh';

const thumbs = new Map<string, string>();

/** `key` -> image URL for each vehicle type in its showroom color (palette index). */
export function vehicleThumbs(items: { key: string; type: number; color: number }[]): Map<string, string> {
  const todo = items.filter((i) => !thumbs.has(i.key));
  if (!todo.length) return thumbs;
  const canvas = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(240, 120, false);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const key = new THREE.DirectionalLight('#ffffff', 2.2);
  key.position.set(3, 6, 4);
  scene.add(key, new THREE.HemisphereLight('#e6ecf2', '#2a2622', 1.1));
  const cam = new THREE.PerspectiveCamera(24, 2, 0.1, 200);
  for (const it of todo) {
    const v = makeVehicle(it.type, it.color, false);
    scene.add(v.root);
    frameVehicleCard(cam, v.root, !!v.trailer);
    r.render(scene, cam);
    thumbs.set(it.key, canvas.toDataURL('image/png'));
    scene.remove(v.root);
  }
  scene.environment?.dispose();
  r.dispose();
  r.forceContextLoss();
  return thumbs;
}

/** Fit the visible parts in perspective. A more side-on view keeps a rig's
 *  hitch and trailer profile readable at the dealer's 240 × 120 resolution. */
export function frameVehicleCard(cam: THREE.PerspectiveCamera, root: THREE.Object3D, rig: boolean): void {
  root.updateMatrixWorld(true);
  const bounds = new THREE.Box3(), part = new THREE.Box3();
  root.traverseVisible(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    bounds.union(part.copy(g.boundingBox!).applyMatrix4(o.matrixWorld));
  });
  const center = bounds.getCenter(new THREE.Vector3());
  const direction = (rig ? new THREE.Vector3(0.4, 0.32, 1) : new THREE.Vector3(0.78, 0.42, 0.62)).normalize();
  cam.position.copy(center).add(direction);
  cam.lookAt(center);
  const inverse = cam.quaternion.clone().invert(), corner = new THREE.Vector3();
  const slope = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.93;
  let distance = cam.near;
  // Each corner needs its own clearance because the nose is closer than the tail.
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y,
      i & 4 ? bounds.max.z : bounds.min.z).sub(center).applyQuaternion(inverse);
    distance = Math.max(distance, corner.z + Math.max(Math.abs(corner.x) / cam.aspect, Math.abs(corner.y)) / slope);
  }
  cam.position.copy(center).addScaledVector(direction, distance);
}
