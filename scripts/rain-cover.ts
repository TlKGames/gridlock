import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RainCover, rainIndex } from '../src/client/render/rainCover';
import { WeatherView } from '../src/client/render/weather';
import { WEATHER_KINDS } from '../src/shared/world/weather';

const scene = new THREE.Scene(), index = rainIndex(scene), cover = new RainCover(index);
const roofs = index.replace('test');
const box = { x0: -2, x1: 2, y0: -1, y1: 1 };
roofs.add(box, 2.6);
// Reversed axes and descending slope, like a named shop on the opposite street front.
roofs.quad([[5, 3, 2], [5, 3, -2], [3, 3.6, -2], [3, 3.6, 2]]);
roofs.quad([[0, 6, 5], [4, 6, 5], [4, 8, 15], [0, 8, 15]]);
roofs.add({ x0: 12, x1: 15, y0: 0, y1: 10 }, .1, 0, .2, .6);
roofs.quad([[1, 0, 0], [1, 0, 3], [1, 9, 3], [1, 9, 0]]); // vertical wall
const sample = (x: number, y: number, height: number) => {
  const { frame, texture } = cover, { width, data } = texture.image;
  const i = Math.floor((x - frame.x) * width / frame.z);
  const j = Math.floor((y - frame.y) * width / frame.z);
  const h = data[j * width + i];
  assert(Math.abs(h - height) <= .001 + .2 * frame.z / width, `(${x}, ${y}) got ${h}, wanted ${height}`);
};
for (const tile of [32, 64, 128, 256]) {
  cover.update(0, 0, tile);
  const version = cover.texture.version;
  for (let i = 0; i < 60; i++) cover.update(i / 30, -i / 60, tile);
  assert.equal(cover.texture.version, version);
  sample(0, 0, 2.6);
  sample(-2.5, 0, 0);
  sample(0, 1.5, 0);
  sample(3.5, 0, 3.45);
  sample(4.5, 0, 3.15);
  sample(2, 10, 7);
  sample(13, 5, 0);
  sample(16, 5, 1.1);
}
const upper = index.replace('upper');
upper.add(box, 9);
cover.update(0, 0, 64);
sample(0, 0, 9);
index.replace('upper').add({ x0: 70, x1: 80, y0: 10, y1: 20 }, 5);
cover.update(0, 0, 64);
sample(0, 0, 2.6);
cover.update(75, 15, 64);
sample(75, 15, 5);
index.replace('upper');
cover.update(75, 15, 64);
sample(75, 15, 0);
assert.notEqual(rainIndex(new THREE.Scene()), index);

const w = new WeatherView(scene);
const rain = scene.children.find(o => o instanceof THREE.LineSegments && o.material instanceof THREE.ShaderMaterial) as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
const u = rain.material.uniforms;
const storm = WEATHER_KINDS.indexOf('storm');
w.update(0, box, 2, 0, null);
assert.equal(u.uCover.value.version, 0);
w.set([storm, storm, 1]);
for (const [eye, floor] of [[1.7, 0], [5, 0], [44, 0], [16, 14], [94, 92]]) {
  w.update(.1, box, eye, 0, null, floor);
  assert(rain.visible && u.uFloor.value <= floor && u.uFloor.value + u.uTop.value > floor + 2);
  assert.equal(u.uCover.value.version, 1);
}
for (const floor of [0, .25, .5, .15]) {
  w.update(.1, box, 2, 0, null, floor);
  assert.equal(u.uTop.value, 8);
}
w.freezing = true;
index.replace('test');
w.update(.1, box, 4, 0, null);
assert(!rain.visible);
assert.equal(u.uCover.value.version, 1);
w.freezing = false;
w.update(.1, box, 4, 0, box);
assert.equal(u.uCover.value.version, 2);
assert.deepEqual(u.uRoom.value.toArray(), [-2, -1, 2, 1]);
w.dispose();
console.log('PASS cover heights, edges, slopes, overlaps, source replacement, camera tiers, rooftop, snow and room masks');
