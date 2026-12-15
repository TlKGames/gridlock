import * as THREE from 'three';
import { BridgeFade } from '../src/client/render/bridgeFade';
import { OverheadFade } from '../src/client/render/overheadFade';
import { watchEyeLevel } from '../src/client/render/eyeLevel';
import { SeatView } from '../src/client/render/seatView';
import { ChaseOrbit } from '../src/client/game/chaseOrbit';
import { vehicleChase } from '../src/client/game/vehicleChase';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { Room } from '../src/server/room';
import { deterministic } from '../src/server/game/determinism';
import { seatPed, spawnVehicle } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';

deterministic();
const room = new Room('BOAT', 1337, 'free');
room.stop();
const w = room.world;
const pl = room.join('Skipper', { send() {}, close() {} });
room.stop();
if (typeof pl === 'string') throw Error(pl);
const ped = w.peds.get(pl.pid)!;
const spans = w.city.bridges;
const boat = spawnVehicle(w, vehicleIndex('speedboat'), 964, 1271, 0);
const car = spawnVehicle(w, vehicleIndex('sedan'), 964, 1271, Math.PI / 2);
// Optional full snapshots for the browser replay, including the road control.
const replay = process.env.BRIDGE_REPLAY;
if (replay) {
  const frames = [];
  for (const [i, b] of spans.entries()) {
    const x = (b.x0 + b.x1) / 2;
    car.body.x = x;
    for (const dir of [1, -1, 0]) {
      Object.assign(boat.body, { x, angle: dir < 0 ? Math.PI : 0, vx: dir * 9 });
      const vehicle = dir ? boat : car;
      seatPed(w, ped, vehicle, 0);
      pl.snapCount = 0;
      const snap = buildSnapshot(w, pl);
      assert.ok(snap.t === 's' && !snap.k.length);
      frames.push({ ...snap, label: i + '_' + dir });
    }
  }
  writeFileSync(replay, JSON.stringify(frames));
}

assert.equal(spans.length, 7);
Object.assign(globalThis, { window: {} });
const camera = new THREE.PerspectiveCamera(50, 16 / 9, 1.5, 900);
const view = new SeatView(camera, new THREE.Scene());
view.k = 1;
watchEyeLevel(camera);
// Read the uniforms bound to a real bridge material, so an eye-level veto
// shared with the railway would fail even if the CPU mask were correct.
function uniforms(fade: OverheadFade) {
  const material = fade.material(new THREE.MeshLambertMaterial());
  const shader = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
  return shader.uniforms;
}
const fade = new BridgeFade(spans);
const bridge = uniforms(fade), ordinary = uniforms(new OverheadFade());
assert.equal(ordinary.uCutawayOn.value, 0);
assert.equal(bridge.uCutawayOn.value, 1);

let frames = 0;
for (const b of spans) for (const dir of [1, -1]) {
  const y = 1271, x = (b.x0 + b.x1) / 2;
  const angle = dir > 0 ? 0 : Math.PI;
  for (const spec of VEHICLES.filter(v => v.movement === 'boat')) {
    const length = spec.length;
    for (const zoom of [0.45, 1, 2.2]) for (const turn of [-Math.PI / 2, 0, Math.PI / 2, Math.PI]) {
      const orbit = new ChaseOrbit();
      // Start outside, cross the full deck and continue until the camera is clear.
      for (let step = -45; step <= 45; step += 0.5) {
        const cx = x + dir * step;
        const spot = vehicleChase(cx, y, 0, angle, boat.id, spec, zoom, undefined, orbit, { fpYaw: 0, fpPitch: 0 }, 9);
        spot.turn = turn;
        view.apply(1 / 30, spot, { x: 0, y: 0 });
        fade.follow(cx, y, length, camera.position);
        const segment = bridge.uCutawaySegment.value;
        assert.equal(segment.x, camera.position.x - cx);
        assert.equal(segment.y, camera.position.z - y);
        // Test the camera-to-hull segment wherever it crosses the deck.
        for (let i = 0; i <= 10; i++) {
          const px = THREE.MathUtils.lerp(cx, camera.position.x, i / 10);
          const py = THREE.MathUtils.lerp(y, camera.position.z, i / 10);
          if (px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1) assert.ok(fade.hidesTraffic(px, py));
        }
        for (const tip of [cx - length / 2, cx + length / 2]) {
          if (tip >= b.x0 && tip <= b.x1) assert.ok(fade.hidesTraffic(tip, y), spec.id + ' bow/stern');
        }
        if (Math.abs(step) === 45) assert.equal(bridge.uCutawayFocus.value.w, 0);
        frames++;
      }
    }
    fade.follow(x, y, length, new THREE.Vector3(x, 1.6, y), angle);
    assert.ok(fade.hidesTraffic(dir > 0 ? b.x1 : b.x0, y), 'far parapet at helm');
    assert.ok(!fade.hidesTraffic(x, y + 18), 'unrelated traffic');
    fade.follow(x, y, length);
    assert.equal(bridge.uCutawaySegment.value.lengthSq(), 0);
    assert.equal(bridge.uCutawayFocus.value.w, 1, 'original overhead stipple');
    assert.ok(!fade.hidesTraffic(x, y));
    fade.follow(x, y, 0, camera.position);
    assert.equal(bridge.uCutawayFocus.value.w, 0, 'road view restored on switch');
  }
}
console.log('PASS', frames, 'chase positions, both directions on seven spans, helm, overhead and road restoration');
