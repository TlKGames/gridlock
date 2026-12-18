import assert from 'node:assert/strict';
import * as THREE from 'three';
import { drawValley } from '../src/client/render/valley';
import { BridgeFade } from '../src/client/render/bridgeFade';
import { World } from '../src/server/game/world';
import { spawnVehicle, spawnPed, seatPed } from '../src/server/game/factory';
import { updateVehicles } from '../src/server/game/systems/movement';
import { generationFor } from '../src/shared/landscape';
import { vehicleIndex, pedIndex } from '../src/shared/packs';
import { generateCity, CityMap } from '../src/shared/world/city';
import { setTide } from '../src/shared/world/coastHeight';
import { railRange } from '../src/shared/world/watershed';
import { StaticWorld } from '../src/shared/world/collision';

for (const [seed, region, elevation, coast, river] of [
  [0, 'atlantic', 0, 0, 0], [3673975838, 'plains', 0, 100, 100], [1451009860, 'plains', 20, 100, 0],
  [1047041494, 'plains', 95, 95, 55], // A side street joins over the bank.
] as const) {
  const generation = generationFor(seed, {}, region)!;
  const landscape = { elevation, coast, river, generation };
  const current = generateCity(seed, { landscape }), map = new CityMap(current);
  const w = new World(seed, 2, {...landscape, generation: {...generation, version: 7}});
  const deck = w.city.northDeck!;
  assert(deck && !current.northDeck);
  const x = (deck.x0 + deck.x1) / 2, y = deck.y0;
  assert(map.isWater(x, y) && !map.onRoad(x, y), 'new cities leave the mouth clear');
  assert(!current.segs.some(s => s.y0 === y && s.y1 === y && s.x0 <= x && x <= s.x1));
  if (seed === 0) assert.equal(w.map.nearestSegment(1219, 89.5).seg.id, 8);
  const physics = new StaticWorld(w.city);
  const scene = new THREE.Scene();
  drawValley(scene, w.map, new BridgeFade([]));
  scene.updateMatrixWorld(true);
  const rail = railRange(w.city, deck, 1);
  for (const n of w.city.nodes) {
    if (n.y !== y || n.segs.length < 3) continue;
    const d = n.x - deck.x0;
    assert(d + 11 < rail.start || d - 11 > rail.end, 'guardrail obstructs a turn');
  }
  for (const offset of [-5.4, -1.8, 1.8, 5.4]) {
    assert(physics.boatWater(x, y + offset));
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, y + offset), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects(scene.children)[0];
    assert(hit && hit.point.y > 0 && Math.abs(hit.point.y - physics.flightFloor(x, y + offset)) < .04);
    for (const minutes of [0, 360]) {
      setTide(w.city, minutes);
      for (let i = -54; i <= 54; i++) {
        assert(w.map.onRoad(x + i, y + offset) && !w.map.isWater(x + i, y + offset));
      }
    }
  }
  // Reproduce the original eastbound drowning, then drive back in the opposite lane.
  for (const dir of [1, -1]) {
    setTide(w.city, dir === 1 ? 0 : 360);
    const start = seed === 0 && dir === 1 ? 1219 : x - dir * 46;
    const lane = y + dir * 1.5;
    const p = spawnPed(w, pedIndex('civilian'), start, lane);
    const v = spawnVehicle(w, vehicleIndex('sedan'), start, lane, dir === 1 ? 0 : Math.PI);
    seatPed(w, p, v, 0);
    v.body.vx = dir * 14;
    v.ctl.throttle = 1;
    const across = () => dir * (v.body.x - x) >= 54;
    for (let i = 0; i < 300 && !across(); i++) updateVehicles(w, 1 / 30);
    assert(!p.dead && w.vehicles.has(v.id) && across(), 'failed crossing ' + seed);
  }
}
console.log('Four northern mouths clear, legacy decks drivable at both tides with navigable water below');
