// Run with node --import tsx scripts/vehicle-chase.ts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLES, type VehicleSpec } from '../src/shared/packs';
import { hitchOffset } from '../src/shared/sim/trailer';
import { ChaseOrbit } from '../src/client/game/chaseOrbit';
import { vehicleChase } from '../src/client/game/vehicleChase';
import { SeatView } from '../src/client/render/seatView';

Object.assign(globalThis, { window: {} });
const cam = new THREE.PerspectiveCamera(50, 16/9, 1.5, 900);
const view = new SeatView(cam, new THREE.Scene());
const orbit = new ChaseOrbit();
const input = { fpYaw: 0, fpPitch: 0 };
const look = { x: 0, y: 0 };
const vehicle = (id: string) => VEHICLES.find(v => v.id === id)!;
function walk(dt: number) {
  view.apply(dt, { x: 0, y: 0, floor: 0, angle: Math.PI, eye: 1.75, pitch: 0, back: 3.2 }, look);
}
function drive(spec: VehicleSpec, zoom = 1, dt = 1/60, ceiling?: number, x = 0) {
  const spot = vehicleChase(x, 0, 0, 0, 1, spec, zoom, ceiling, orbit, input, 15);
  view.apply(dt, spot, look);
  cam.updateMatrixWorld();
  return spot;
}
for (let n = 0; n < 60; n++) walk(1/60);
const roadChecks = new Set(['bus', 'garbage', 'boxtruck', 'firetruck', 'semi', 'horse_rig', 'goose_rig']);
const lane = new THREE.Vector3();
for (const spec of VEHICLES) {
  const rear = spec.trailer ? hitchOffset(spec) + spec.trailer.length : spec.length / 2;
  for (const hz of [30, 60, 120]) {
    let previous = 0;
    for (const zoom of [0.45, 0.6, 1, 1.5, 2.2]) {
      walk(1/hz);
      const spot = drive(spec, zoom, 1/hz);
      const reach = -cam.position.x;
      assert.ok(reach > rear && reach > previous, spec.id + ' entry or zoom');
      previous = reach;
      assert.ok(Math.abs(reach - spot.back! * Math.cos(spec.movement === 'rail' ? 0.62 : 0.24)) < 1e-6, spec.id + ' inherited reach');
      if (spec.id === 'compact') {
        assert.equal(spot.back, 7 * zoom);
        assert.equal(spot.eye, 1.6);
      }
      if (zoom === 1 && roadChecks.has(spec.id)) {
        // A point can project inside the viewport and still be hidden by the
        // truck. Check the line to the road against the top of the cab and box.
        const road = spec.length/2 + 30;
        const heightAt = (x: number) => cam.position.y * (road - x) / (road + reach);
        assert.ok(heightAt(spec.length/2) > spec.height, spec.id + ' cab hides road');
        if (spec.trailer) assert.ok(heightAt(-hitchOffset(spec)) > spec.trailer.height, spec.id + ' trailer hides road');
        lane.set(-rear, 0, spec.width/2).project(cam);
        assert.ok(Math.abs(lane.x) < 1 && Math.abs(lane.y) < 1, spec.id + ' rear cropped');
      }
      for (let i = 1; i <= hz; i++) drive(spec, zoom, 1/hz, undefined, 15 * i/hz);
      assert.ok(Math.abs(cam.position.x + reach - 15) < 1e-6, spec.id + ' moving');
      lane.set(15 + spec.length/2 + 20, 0, 0).project(cam);
      assert.ok(Math.abs(lane.y) < 1 && Math.abs(lane.x) < 1 && lane.z < 1, spec.id + ' road projection');
    }
  }
}

// Same ID throughout. The vehicle type changes as the trailer comes and goes.
for (const id of ['semi', 'horse_rig', 'goose_rig']) {
  const rig = vehicle(id), cab = vehicle(rig.hitch!.team);
  drive(cab);
  const alone = cam.position.x;
  drive(rig);
  assert.ok(-cam.position.x > hitchOffset(rig) + rig.trailer!.length);
  drive(cab);
  assert.equal(cam.position.x, alone);
}
for (const id of ['bus', 'garbage', 'semi', 'boxtruck', 'firetruck']) {
  const spec = vehicle(id);
  walk(1/60);
  view.blocker = (x, _y, tx, _ty, z) => {
    assert.ok(Math.abs(z - 1.2) < 1e-6, 'wall probe rose above street height');
    return 2 / (x - tx);
  };
  drive(spec);
  assert.ok(cam.position.x >= -1.651 && cam.position.y > spec.height, id + ' wall');
  input.fpPitch = -0.36;
  drive(spec);
  assert.ok(cam.position.y > Math.max(spec.height, spec.trailer?.height ?? 0), id + ' low orbit by wall');
  input.fpPitch = 0;
  view.blocker = null;
  drive(spec);
  assert.ok(cam.position.x < -1.65 && cam.position.x > -4, id + ' wall release');
  walk(1/60);
  for (let i = 0; i < 60; i++) {
    drive(spec, 2.2, 1/60, 4);
    assert.ok(cam.position.y <= 3.701 && cam.position.y > spec.height, id + ' ceiling');
  }
  // Look over the roof, then orbit all the way around at the closest zoom.
  orbit.off();
  drive(spec, 0.45);
  input.fpPitch = 0.85;
  for (let i = 0; i <= 24; i++) {
    input.fpYaw = Math.PI * i / 12;
    drive(spec, 0.45);
    assert.ok(cam.position.y > Math.max(spec.height, spec.trailer?.height ?? 0), id + ' orbit');
  }
  input.fpYaw = input.fpPitch = 0;
  orbit.off();
}
console.log('PASS', VEHICLES.length, 'definitions, 5 zooms, 3 rates, moving chase, hitch changes, walls and low roofs');
