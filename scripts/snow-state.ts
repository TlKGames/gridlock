// Branch 19. Exercise real snapshot decoding, material inputs and the streamed bridge approaches.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoadSnow } from '../src/shared/sim/snow';
import { CityMap, generateCity } from '../src/shared/world/city';
import { SIDEWALK_W } from '../src/shared/world/cityTypes';
import { KERB_H, roadZ } from '../src/shared/world/pavement';
import { GroundAtlas } from '../src/client/render/groundAtlas';
import { CHUNK } from '../src/client/render/groundPaint';
import { RoadSnowMap, roadSnow } from '../src/client/render/roadSnowMap';
import { restartSeason, snowCover, updateSeason } from '../src/client/render/seasonLook';

const bay = new CityMap(generateCity(1337)), count = bay.city.segs.length;
assert.equal(count, 1082);
const texture = new RoadSnowMap(bay), sun = new THREE.DirectionalLight();
function thaw(wet: number): number[] {
  const server = new RoadSnow(count), client = new RoadSnow(count);
  const draw = (fall = 0) => updateSeason(1 / 60, 0.2, 0.8, fall, 0, client.receivedGroundIn);
  restartSeason();
  texture.update(client, sun);
  assert.equal(roadSnow.uRsInfo.value.w, 0);
  assert.equal(client.receivedGroundIn, null);
  draw(1);
  assert.ok(snowCover.value > 0, 'local weather before any snapshot');
  restartSeason();
  server.ground = 1;
  client.read(server.wire());
  texture.update(client, sun);
  draw();
  assert.equal(snowCover.value, 1 / 6);
  assert.ok(client.seg.every(v => !v));
  server.ground = 0;
  server.wet = wet;
  client.read(server.wire([]));
  assert.equal(client.live, wet > 0);
  assert.equal(client.receivedGroundIn, 0);
  texture.update(client, sun);
  assert.equal(roadSnow.uRsInfo.value.w, 1, 'keep the road mask while off-road snow fades');
  const curve: number[] = [];
  for (let i = 1; i <= 3600; i++) {
    draw();
    curve.push(snowCover.value);
    if (i === 600 || i === 3600) assert.equal(snowCover.value, 0);
  }
  restartSeason();
  const join = new RoadSnow(count);
  join.read(server.wire());
  updateSeason(1 / 60, 0.2, 0.8, 1, 0, join.receivedGroundIn);
  assert.equal(snowCover.value, 0, 'fresh join with explicit zero during snowfall');
  return curve;
}
assert.deepEqual(thaw(0), thaw(1));
console.log('PASS dry and wet thaw agree for 60 seconds, including fresh joins');

for (const seed of [1337, 42, 99]) {
  const map = seed === 1337 ? bay : new CityMap(generateCity(seed));
  const { lo, hiX, hiY } = map.shore;
  const atlas = new GroundAtlas(lo, hiX, hiY, map), mesh = new THREE.Mesh(atlas);
  mesh.position.set((lo + hiX) / 2, -KERB_H, (lo + hiY) / 2);
  mesh.updateMatrixWorld();
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, -1, 0);
  let checked = 0;
  for (const b of map.city.bridges) for (const side of [-1, 1]) {
    for (const x of [b.x0 + 0.25, (b.x0 + b.x1) / 2, b.x1 - 0.25]) for (const f of [0.02, 0.5, 0.98]) {
      const y = (side < 0 ? b.y0 : b.y1) + side * f * SIDEWALK_W;
      const i = Math.floor(x / CHUNK), j = Math.floor(y / CHUNK);
      assert.ok(atlas.hasRamp(i, j));
      ray.ray.origin.set(x, 2, y);
      const ready = () => assert.ok(Math.abs(ray.intersectObject(mesh)[0].point.y - roadZ(map, x, y)) < 0.0001);
      ready();
      atlas.setDetailed(i, j, true);
      assert.equal(ray.intersectObject(mesh).length, 0, 'the detailed road owns the entire tile');
      atlas.setDetailed(i, j, false);
      ready();
      checked++;
    }
  }
  assert.ok(checked > 0);
  console.log('PASS', seed, checked, 'approach positions before detail, after promotion and after eviction');
}
