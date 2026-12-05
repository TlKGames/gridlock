// Verify that a signal or fallen prop keeps its own transform and color as tiles enter and leave.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { addStreetBatch, updateStreetBatches } from '../src/client/render/nearbyStreetProps';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
const source = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial(), 3);
const positions = [0, 1600, 4]; // Nonconsecutive source slots share the first tile.
const matrix = new THREE.Matrix4(), color = new THREE.Color();
for (const [i, x] of positions.entries()) {
  source.setMatrixAt(i, matrix.makeTranslation(x, 3, 0));
  source.setColorAt(i, color.setRGB(i / 2, 0, 1));
}
addStreetBatch(scene, source);
const shown = scene.children[0] as THREE.InstancedMesh;
function lookAt(x: number, height = 2): void {
  camera.position.set(x, height, 0);
  updateStreetBatches(scene, camera);
}
function checkSlot(slot: number, x: number, red: number): void {
  shown.getMatrixAt(slot, matrix);
  shown.getColorAt(slot, color);
  assert.equal(matrix.elements[12], x);
  assert.equal(color.r, red);
}

lookAt(0);
assert.equal(shown.count, 2);
checkSlot(0, 0, 0);
checkSlot(1, 4, 1);
const version = shown.instanceMatrix.version;
lookAt(1);
assert.equal(shown.instanceMatrix.version, version);

source.setMatrixAt(1, matrix.makeTranslation(1601, 0, 0));
source.setColorAt(1, color.setRGB(0.25, 1, 0));
source.instanceMatrix.needsUpdate = true;
source.instanceColor!.needsUpdate = true;
lookAt(1600);
assert.equal(shown.count, 1);
checkSlot(0, 1601, 0.25);
source.setMatrixAt(1, matrix.makeScale(0, 0, 0));
source.instanceMatrix.needsUpdate = true;
lookAt(1600);
shown.getMatrixAt(0, matrix);
assert.equal(matrix.elements[0], 0);

lookAt(-3000);
assert.equal(shown.count, 0);
lookAt(0);
assert.equal(shown.count, 2);
checkSlot(1, 4, 1);
lookAt(800, 600);
assert.equal(shown.count, 3);
console.log('Street instances retain slot identity, live updates, and distant changes across camera moves.');
