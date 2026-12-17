import assert from 'node:assert/strict';
import * as THREE from 'three';
import { calendarDayOf, calendarFor, setDaysPerMonth } from '../src/shared/calendar';
import { Fireworks, showStart } from '../src/client/render/fireworks';
import { setDamageFlashes, setSoftLightning } from '../src/client/game/accessSettings';

for (const days of [0, 1, 2, 3, 4, 7, 31]) {
  const spec = calendarFor(days);
  for (const year of [2027, 2028]) {
    const jan = calendarDayOf(year, 1, 1, spec), july = calendarDayOf(year, 7, 4, spec);
    assert.equal(showStart(jan - 1, spec), -1);
    assert.equal(showStart(jan, spec), 0);
    assert.equal(showStart(jan + 1, spec), -1);
    assert.equal(showStart(july - 1, spec), -1);
    assert.equal(showStart(july, spec), 1320);
    assert.equal(showStart(july + 1, spec), -1);
  }
}
setDaysPerMonth(0);
const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
  getItem: (k: string) => memory.get(k), setItem: (k: string, v: string) => memory.set(k, v),
} });
const pier = { x: 110, y: 80 };
function client(room: string) {
  const scene = new THREE.Scene(), fx = new Fireworks(scene, pier, room);
  const voices: string[] = [];
  const sound = { play: (v: string) => { voices.push(v); } };
  const points = () => scene.children[0] as THREE.Points | undefined;
  function frame(day: number, minute: number, low = true, x = pier.x, outside = true, eyes = true) {
    fx.sync(day, minute, 100);
    fx.update(100, x, pier.y, low, eyes, outside, sound);
    const p = points();
    return p?.visible ? p.geometry.drawRange.count : 0;
  }
  return { scene, fx, frame, voices, points };
}

const jan = calendarDayOf(2028, 1, 1, calendarFor(0));
const july = calendarDayOf(2028, 7, 4, calendarFor(0));
for (const day of [jan, july]) {
  const start = showStart(day), c = client('room');
  assert.equal(c.frame(day - 1, 1439.9), 0);
  if (start) assert.equal(c.frame(day, start - .1), 0);
  assert.equal(c.scene.children.length, 0);
  let peak = 0, finales = 0, fan = false;
  const began = performance.now();
  for (let i = 0; i <= 3000; i++) {
    const count = c.frame(day, start + i / 60);
    // At most two ordinary shells (108 each) and a 14-point rocket overlap.
    if (!fan && count > 230) finales++;
    fan = count > 230;
    peak = Math.max(peak, count);
  }
  console.log('Low', peak, 'points, 3001 updates in', (performance.now() - began).toFixed(1), 'ms');
  assert.equal(peak, 540);
  assert.equal(finales, 1);
  assert.equal(c.scene.children.length, 1);
  assert.equal(c.points()?.visible, false);
  assert.equal(c.voices.filter(v => v === 'fireworkFinale').length, 1);
  assert.equal(c.voices.filter(v => v === 'fireworkCrackle').length, 15);
  assert.equal(c.voices.length, 30);
  const back = client('room');
  back.frame(day, start + 47);
  assert.equal(back.frame(day, start + 47.3), 0);
  back.frame(day, start + 47.8);
  assert.deepEqual(back.voices, []);
  c.fx.dispose();
  assert.equal(c.scene.children.length, 0);
}

// Rejoin with a slightly older snapshot while the finale is still in flight.
const first = client('live');
first.frame(jan, 46.9);
first.frame(jan, 47.3);
assert.deepEqual(first.voices, ['fireworkFinale']);
first.fx.dispose();
const resumed = client('live');
resumed.frame(jan, 47.1);
assert.equal(resumed.frame(jan, 47.3), 540);
assert.deepEqual(resumed.voices, []);
resumed.frame(jan, 47.8);
resumed.frame(jan, 47.8);
assert.deepEqual(resumed.voices, ['fireworkCrackle']);
const skipped = client('seek');
skipped.frame(jan - 1, 1439.9);
skipped.frame(jan, 1);
skipped.frame(jan, 51);
assert.deepEqual(skipped.voices, []);

const a = client('A'), b = client('B');
a.frame(jan - 1, 1439);
a.frame(jan, 46);
assert.equal(a.frame(jan, 48, false), 2000);
assert.equal(b.frame(jan, 48, false), 2000);
assert.deepEqual(a.points()!.geometry.attributes.position.array, b.points()!.geometry.attributes.position.array);
assert.deepEqual(b.voices, []);
assert.equal(a.frame(jan, 51), 0);
assert.equal(a.voices.length, 1); // only the current crackle after skipping ahead
const c = client('C');
assert.equal(c.frame(july, 1323, true, 999), 0);
assert.equal(c.frame(july, 1323, true, pier.x, false), 0);
assert.equal(c.frame(july, 1323, true, pier.x, true, false), 0);
assert.equal(c.scene.children.length, 0);
const alpha = () => c.points()!.geometry.attributes.tint.getW(0);
c.frame(july, 1323);
const full = alpha();
setSoftLightning(true);
c.frame(july, 1323);
assert.ok(alpha() > 0 && alpha() < full / 3);
setSoftLightning(false);
setDamageFlashes('reduced');
c.frame(july, 1323);
assert.ok(alpha() > 0 && alpha() < full / 3);
setDamageFlashes('off');
assert.equal(c.frame(july, 1323), 0);
assert.equal(c.frame(july, 1367.3, true, pier.x, false), 0);
c.frame(july, 1367.3);
assert.deepEqual(c.voices, []);
console.log('PASS holiday clocks, late join, reconnect, skipped time, local effects and flash controls');
