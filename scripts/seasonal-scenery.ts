// Bayhaven's snowmen and corn fields across map seeds, harvest, snow and spring.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RULES } from '../src/shared/packs';
import { generateCity } from '../src/shared/world/city';
import { parkClear } from '../src/shared/world/parkLayout';
import { holidayDecorations } from '../src/client/render/holidayLights';
import { buildFarmCrops } from '../src/client/render/farmCrops';
import { leafSeason, farmCropMats, stubbleHeight, updateSeason } from '../src/client/render/seasonLook';

for (const seed of [RULES.citySeed, 7319, 4269]) {
  const city = generateCity(seed);
  const { snowmen, puts } = holidayDecorations(city);
  assert.deepEqual(holidayDecorations(city).snowmen, snowmen);
  const parks = snowmen.filter(p => p.owner === -1);
  assert.ok(parks.length && parks.length < snowmen.length);
  for (const p of parks) {
    const lot = city.lots.find(({ rect: r, use, square }) => use === 'park' && square === undefined &&
      p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1);
    assert.ok(lot && parkClear(lot, p.x, p.y), 'off the walks, furniture, plaza and rink');
    assert.ok(!city.grounds?.some(({ rect: r }) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1));
    assert.ok(city.trees.every(t => Math.hypot(t.x - p.x, t.y - p.y) >= t.r + 1.2));
    assert.ok(puts.every(t => Math.hypot(t.x - p.x, t.y - p.y) > 2));
  }
  console.log(seed, parks.length, 'park snowmen,', snowmen.length - parks.length, 'yard snowmen');
  if (seed === RULES.citySeed) buildFarmCrops(new THREE.Scene(), city);
}
const corn = farmCropMats.find(m => m.cut)!;
assert.equal(farmCropMats.length, 3);
const season = (year: number, inches = 0) => updateSeason(1, year, 1, 0, 0, inches);
season(0.8);
assert.equal(corn.mat.map, corn.growing);
for (const y of [0.9, 0.99, 0, 0.1]) {
  season(y);
  assert.equal(corn.mat.map, corn.cut);
  assert.ok(corn.mat.visible);
}
assert.ok(farmCropMats.every(m => m === corn || !m.mat.visible));
const height = stubbleHeight.value;
season(0.1, 5);
assert.equal(stubbleHeight.value, height / 2);
season(0.1, 12);
assert.ok(!corn.mat.visible);
season(0.1);
assert.ok(corn.mat.visible && stubbleHeight.value === height);
season(0.28);
assert.ok(farmCropMats.every(m => m.mat.visible && m.mat.map === m.growing));
assert.equal(stubbleHeight.value, 0);
console.log('Corn stubble persists through New Year, recedes under snow and gives way to spring growth.');

for(const climate of [.2,.8,1]){
  let prior=1;
  for(let day=260;day<=365;day++){
    updateSeason(1,day/365,1,1,0,6,0,climate);
    const density=leafSeason.value.x;
    assert(density<=prior&&prior-density<.05,'gradual autumn leaf loss');
    if(day>=336)assert.equal(density,0,'no residual winter crown');
    prior=density;
  }
  for(let day=0;day<=140;day++){
    updateSeason(1,day/365,0,0,0,0,0,climate);
    assert(leafSeason.value.x>=prior&&leafSeason.value.x-prior<.05,'gradual spring growth');
    prior=leafSeason.value.x;
  }
  assert.equal(prior,1);
}
