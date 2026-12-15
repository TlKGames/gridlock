// Run with node --import tsx scripts/camera-switch.ts. Measure the camera, independent of GPU speed.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLES } from '../src/shared/packs';
import { ChaseCamera } from '../src/client/render/camera';
import { setFov, fovZoom, resetFov } from '../src/client/game/viewSettings';
import { SeatView } from '../src/client/render/seatView';

Object.assign(globalThis, { window: {} });
const compact = VEHICLES.find(v => v.id === 'compact')!;
const look = { x: 0, y: 0 };
const point = new THREE.Vector3();
function run(angle: number, speed: number, hz: number, aspect = 16/9, foot = false, zoom = 1) {
  const cam = new THREE.PerspectiveCamera(50, aspect, 1.5, 900);
  const top = new ChaseCamera(cam), view = new SeatView(cam, new THREE.Scene());
  const dt = 1/hz, c = Math.cos(angle), s = Math.sin(angle);
  let x = 0, y = 0, losses = 0;
  function frame(chasing: boolean, sign = 1) {
    const vx = sign * speed * c, vy = sign * speed * s;
    x += vx * dt; y += vy * dt;
    top.update(dt, x, y, vx, vy, 0, x, y, !foot);
    if (!chasing) view.follow(x, y, 0, angle);
    view.apply(dt, chasing ? { x, y, floor: 0, angle, eye: foot ? 1.75 : 1.6,
      pitch: foot ? 0 : 0.24, back: (foot ? 3.2 : 7) * zoom, smooth: !foot } : null, look);
    cam.updateMatrixWorld();
  }
  function lost() {
    let outside = 63;
    const l = foot ? 0.25 : compact.length/2, w = foot ? 0.25 : compact.width/2;
    for (const a of [-l,l]) for (const b of [-w,w]) for (const h of [0,foot ? 1.8 : compact.height]) {
      point.set(x + a*c - b*s, h, y + a*s + b*c).project(cam);
      assert.ok(Number.isFinite(point.x + point.y + point.z));
      outside &= (point.x < -1 ? 1 : point.x > 1 ? 2 : 0) |
        (point.y < -1 ? 4 : point.y > 1 ? 8 : 0) | (point.z < -1 ? 16 : point.z > 1 ? 32 : 0);
    }
    return outside !== 0;
  }
  for (let i = 0; i < 4*hz; i++) frame(true);
  for (let i = 0; i < hz; i++) { frame(false); if (lost()) losses++; }
  assert.equal(view.k, 0);
  assert.equal(cam.near, 1.5);
  assert.equal(cam.zoom, 1);
  assert.ok(cam.position.distanceTo(point.set(top.x, top.height, top.y)) < 1e-8);
  // Reverse travel and reverse the switch before reaching either endpoint.
  for (const [chasing, duration, sign] of [[true, 0.5, -1], [false, 0.2, 1], [true, 1, -1]] as const) {
    for (let i = 0; i < duration*hz; i++) {
      frame(chasing, sign);
      if (lost()) losses++;
    }
  }
  assert.equal(view.k, 1);
  assert.ok(Math.abs(cam.near - 0.05) < 1e-8);
  assert.ok(Math.abs(cam.position.distanceTo(point.set(x, foot ? 1.75 : 1.6, y)) - (foot ? 3.2 : 7)*zoom) < 1e-7);
  return losses;
}
let failures = 0;
for (let i = 0; i < 8; i++) for (const speed of [0,15,30]) for (const hz of [30,60,120]) {
  const n = run(i*Math.PI/4,speed,hz);
  if (n) failures++;
  if (i === 4 && speed === 15) console.log('west',hz,n);
}
console.log('Switches with full loss',failures,'of 72');
assert.equal(failures,0);

for (const aspect of [4/3, 16/10, 16/9, 21/9]) {
  for (const zoom of [0.45, 1, 2.2]) for (const foot of [true,false]) {
    for (let i = 0; i < 8; i++) assert.equal(run(i*Math.PI/4, foot ? 6 : 30, 60, aspect, foot, zoom), 0);
  }
  for (const fov of [60, 79, 110]) {
    setFov(fov);
    const cam = new THREE.PerspectiveCamera(50, aspect, 1.5, 900);
    const view = new SeatView(cam, new THREE.Scene());
    const angle = 2.4, pitch = -0.42;
    for (let i = 0; i < 60; i++) {
      cam.position.set(0,44,0); cam.up.set(0,0,-1); cam.lookAt(0,0,0);
      view.apply(1/60, { x: 0, y: 0, floor: 0, angle, pitch, eye: 1.65 }, look);
    }
    cam.updateMatrixWorld();
    point.set(Math.cos(angle)*Math.cos(pitch), -Math.sin(pitch), Math.sin(angle)*Math.cos(pitch));
    point.multiplyScalar(20).add(cam.position).project(cam);
    assert.ok(Math.hypot(point.x,point.y) < 1e-8);
    assert.ok(Math.abs(cam.zoom - fovZoom()) < 1e-8);
  }
}
resetFov();

// Turning through south crosses the shortest-arc boundary. The camera must keep
// turning through that boundary instead of jumping to the opposite side.
{
  const cam = new THREE.PerspectiveCamera(50, 16/9, 1.5, 900);
  const view = new SeatView(cam, new THREE.Scene());
  const top = new ChaseCamera(cam);
  const previous = new THREE.Quaternion();
  for (let i = -60; i <= 60; i++) {
    top.update(1/60, 0, 0, 0, 0, 0, 0, 0, true);
    const angle = Math.PI/2 + (Math.max(i,0) - 15) / 100;
    if (i >= 0) view.follow(0, 0, 0, angle);
    view.apply(1/60, i < 0 ? { x: 0, y: 0, floor: 0, angle, eye: 1.6, pitch: 0.24, back: 7, smooth: true } : null, look);
    if (i >= 0) assert.ok(cam.quaternion.angleTo(previous) < 0.16, 'heading jumped while turning south');
    previous.copy(cam.quaternion);
  }
}
console.log('PASS chase, overhead, reversals, foot, compact, zoom and first-person alignment');
