// Replay identical server strikes against the actual bolt and precipitation materials.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WeatherView } from '../src/client/render/weather';
import { WEATHER_KINDS } from '../src/shared/world/weather';
import { setSoftLightning, setCameraShake, setDamageFlashes, shakeScale, damageFlashScale } from '../src/client/game/accessSettings';

const scene = new THREE.Scene(), weather = new WeatherView(scene);
const bolt = scene.children.find(o => o instanceof THREE.LineSegments && o.material instanceof THREE.LineBasicMaterial) as THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
const rain = scene.children.find(o => o instanceof THREE.LineSegments && o.material instanceof THREE.ShaderMaterial) as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
const snow = scene.children.find(o => o instanceof THREE.Points) as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
const storm = WEATHER_KINDS.indexOf('storm');
const view = { x0: -20, y0: -20, x1: 20, y1: 20 }, room = { x0: -5, y0: -4, x1: 5, y1: 4 };
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
weather.set([storm, storm, 1]);
setCameraShake('reduced');
setDamageFlashes('off');

function replay(soft: boolean, freezing: boolean, hz: number): number[] {
  setSoftLightning(soft);
  weather.freezing = freezing;
  const id = weather.strikes + 1;
  const trace: number[] = [];
  for (let i = 0; i <= hz; i++) {
    const t = i / hz, inside = t >= 0.12 && t < 0.2;
    weather.bolt([id, 3, 4, 0]); // Repeated snapshots of the same strike must not restart it.
    weather.update(i ? 1 / hz : 0, view, 6, 1, inside ? room : null);
    const f = weather.flash;
    trace.push(f);
    assert.equal(weather.strikes, id);
    assert.equal(weather.distance, 5);
    assert.equal(bolt.visible, !inside && f > 0);
    close(bolt.material.opacity, f);
    assert.equal(rain.visible, !freezing);
    assert.equal(snow.visible, freezing);
    const u = (freezing ? snow : rain).material.uniforms;
    close(u.uAlpha.value, freezing ? 0.95 * 0.45 + f * 0.3 : 0.75 * 0.6 + f * 0.4);
    assert.equal(u.uRoom.value.x, inside ? room.x0 : 1e9);
    if (soft) assert.ok(f >= 0 && f <= 0.25);
    if (t >= 0.61) assert.equal(f, 0);
  }
  assert.equal(shakeScale(), 0.4);
  assert.equal(damageFlashScale(), 0);
  return trace;
}

const full = replay(false, false, 1000);
assert.deepEqual([full[40], full[80], full[160]], [1, 0.15, 0.75]);
close(full[410], 0.375);
for (const hz of [15, 30, 60, 120, 144, 1000]) {
  const trace = replay(true, false, hz);
  assert.deepEqual(replay(true, true, hz), trace);
  const peak = trace.indexOf(Math.max(...trace));
  assert.ok(Math.abs(peak / hz - 0.16) <= 1 / hz);
  assert.equal(trace[0], 0);
  for (let i = 1; i <= hz; i++) {
    const delta = trace[i] - trace[i - 1];
    assert.ok(i <= peak ? delta >= 0 : delta <= 0, `second pulse at frame ${i} at ${hz} Hz`);
    assert.ok(Math.abs(delta) <= 2.35 / hz, 'no abrupt steps');
  }
  if (hz === 1000) {
    close(trace[40], 0.0390625);
    close(trace[80], 0.125);
    close(trace[160], 0.25);
    close(trace[600], 0);
  }
}
assert.deepEqual(replay(false, false, 1000), full);
console.log('PASS one softened glow in rain and snow, Full timing, room masks, strike deduplication and independent feedback');
