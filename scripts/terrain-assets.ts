import assert from 'node:assert/strict';
import * as T from 'three';
import { modelContainers } from '../src/client/render/containerModels';
import { trailerRide } from '../src/client/render/trailerRide';
import { hubbed } from '../src/client/render/wheelSpin';
import { VEHICLES } from '../src/shared/packs';
import { hitchOffset } from '../src/shared/sim/trailer';
import { installGroundLift } from '../src/shared/world/terrain';

const close = (x: number, expected: number) => assert(Math.abs(x - expected) < 0.001, x + ' vs ' + expected);
const scene = new T.Scene();
installGroundLift(() => 12);
const geometry = new T.BoxGeometry(6.06, 2.59, 2.44).translate(0, 2.59 / 2, 0);
assert(modelContainers(scene, [{
  kind: 'container', color: '#123456', h: 5.2, rect: {x0: 100, x1: 106, y0: 10, y1: 12.5},
}], {anim: [], parts: [{geometry, role: 'paint', material: 'paint', color: new T.Color()}]}));
scene.updateMatrixWorld(true);
const lod = scene.children[0] as T.LOD;
close(lod.position.y, 14.6);
for (const mesh of [lod.children[0].children[0], lod.children[1]]) {
  assert(mesh instanceof T.InstancedMesh && mesh.count === 2 && mesh.castShadow);
  for (let i = 0; i < mesh.count; i++) {
    const m = new T.Matrix4();
    mesh.getMatrixAt(i, m);
    m.premultiply(mesh.matrixWorld);
    const bounds = new T.Box3().setFromBufferAttribute(mesh.geometry.attributes.position).applyMatrix4(m);
    close(bounds.min.y, 12 + i * 2.6);
    close(bounds.max.y, 12 + (i + 1) * 2.6);
  }
}

// The outer tread crosses the midpoint of a tandem pair. Seams can
// duplicate vertices in the flattened model or share an index.
for (const indexed of [true, false]) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([0,.5,0, .51,.5,0, .46,.4,0, .49,.6,0],3));
  g.setIndex([0,1,2,1,2,3]);
  const attr = hubbed(indexed ? g : g.toNonIndexed(), [0,.5,0, 1,.5,0]).attributes.hub;
  for (let i = 0; i < attr.count; i++) close(attr.getX(i), 0);
}

const cab = new T.Group(), pivot = new T.Group();
const semi = VEHICLES.find(v => v.id === 'semi')!;
pivot.position.x = -hitchOffset(semi);
cab.add(pivot);
for (const grade of [-0.12, 0, 0.12]) {
  const floor = (x: number, y: number) => 10 + grade * x + 0.04 * y;
  installGroundLift(floor);
  for (const a of [0, 1.3, 3, 4.5]) for (const turn of [-0.6, 0, 0.6]) {
    cab.rotation.set(.025, -a, -.04, 'YXZ');
    cab.position.set(2, floor(2,4), 4);
    trailerRide(cab, pivot, semi, a + turn);
    cab.updateMatrixWorld();
    for (const side of [-1.105,1.105]) {
      const p = new T.Vector3(-semi.trailer!.length / 2 - 4.62, 0, side).applyMatrix4(pivot.matrixWorld);
      close(p.y, floor(p.x, p.z));
    }
  }
}
installGroundLift(null);
console.log('Raised stack tiers, tandem hub assignment and articulated trailer contact passed.');
