// Check the actual wire flags as seen by a following player, then exercise the
// same combinations on every model without requiring a browser or GPU.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { hasRearLights, putCarLights } from '../src/client/render/carLights';
import { markLens, rearLenses } from '../src/client/render/rearLenses';
import type { ParticleLayer } from '../src/client/render/particles';
import { hitchOffset } from '../src/shared/sim/trailer';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { VF } from '../src/shared/protocol';
import { Room } from '../src/server/room';
import { seatPed, spawnVehicle } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';

const room = new Room('LAMP', 1337, 'free');
room.stop();
const join = (name: string) => {
  const p = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof p === 'string') throw Error(p);
  return p;
};
const driver = join('Driver'), observer = join('Observer'), w = room.world;
const at = w.peds.get(observer.pid)!.body;
const compact = vehicleIndex('compact');
const car = spawnVehicle(w, compact, at.x + 8, at.y, 0);
seatPed(w, w.peds.get(driver.pid)!, car, 0);
w.rebuildHashes();

function effects(type: number, flags: number, night: number, dents = [0, 0, 0, 0]) {
  const beams: number[][] = [], glow: number[][] = [];
  const layer = (rows: number[][]) => ({ put: (...v: number[]) => rows.push(v) }) as unknown as ParticleLayer;
  putCarLights(layer(beams), layer(glow), VEHICLES[type], type, 0, 0, 0, 0, 0, 0, flags, night, dents);
  return { beams, front: glow.filter(p => p[0] > 0), rear: glow.filter(p => p[0] <= 0) };
}

const { brake, reverse, lights, wreck, siren } = VF;
const states = [0, brake, reverse, brake | reverse, brake | siren, reverse | siren, brake | reverse | wreck];
const times = [720, 1019, 1020, 419, 420, 1320];
const tagged = VEHICLES.filter(spec => (spec.trailer ?? spec).model.some(p => p.tag === 'taillight'));
const roadRigs = ['semi', 'horse_rig', 'goose_rig'];
const sleighs = ['cutter_sleigh', 'bob_sleigh'];
assert.deepEqual(VEHICLES.filter(v => v.trailer).map(v => v.id).sort(), [...roadRigs, ...sleighs].sort(),
  'Review rear lighting whenever a trailer is added or removed');
for (const time of times) {
  w.gameMinutes = time;
  const running = time >= 1020 || time < 420 ? lights : 0;
  for (const state of states.slice(0, 4)) {
    car.ctl.throttle = state & brake ? -1 : 0;
    car.body.vx = state & reverse ? -2 : 0;
    observer.snapCount = 0;
    const snapshot = buildSnapshot(w, observer);
    assert.ok(snapshot.t === 's');
    const row = snapshot.e.find(e => e[0] === car.id)!;
    assert.equal(row[7] & (brake | reverse | lights), running | state);
  }

  let responsive = 0;
  for (const [type, spec] of VEHICLES.entries()) {
    const night = time === 1320 ? 1 : time === 419 ? 0.5 : 0;
    const [idle, stop, back, both, emergency, backingEmergency, destroyed] =
      states.map(state => effects(type, running | state, night));
    assert.deepEqual(destroyed, { beams: [], front: [], rear: [] });
    assert.deepEqual(stop, emergency);
    assert.deepEqual(back, backingEmergency);
    for (const signal of [stop, back, both]) {
      assert.deepEqual(signal.beams, idle.beams);
      assert.deepEqual(signal.front, idle.front);
    }
    if (!running) assert.deepEqual(idle, destroyed);
    assert.equal(hasRearLights(type), (spec.trailer ?? spec).model.some(p => p.tag === 'taillight'));
    if (!hasRearLights(type)) {
      assert.deepEqual(stop.rear, idle.rear);
      assert.deepEqual(back.rear, idle.rear);
      continue;
    }
    responsive++;
    const label = spec.id + ' at minute ' + time;
    assert.notDeepEqual(stop.rear, idle.rear, label);
    assert.notDeepEqual(back.rear, idle.rear, label);
    assert.ok(stop.rear.some(p => p[7] < 0.2 && p[9] > 0.5), label);
    assert.ok(back.rear.some(p => p[7] === 1 && p[8] > 0.9), label);
    assert.ok(both.rear.some(p => p[7] === 1) && both.rear.some(p => p[7] < 0.2), label);
  }
  assert.equal(responsive, tagged.length);
}
assert.equal(effects(compact, brake | reverse, 0, [0, 3, 0, 0]).rear.length, 0);
assert.equal(effects(compact, brake, 0, [0, 2, 2, 0]).rear.filter(p => p[3] === 1.5).length, 1);
assert.deepEqual(effects(compact, brake, 0, [3, 0, 0, 0]), effects(compact, brake, 0));

// A right-angle articulation makes a cab-relative placement unambiguous.
for (const [type, spec] of VEHICLES.entries()) {
  if (!spec.trailer) continue;
  const powered = roadRigs.includes(spec.id);
  const tails = spec.trailer.model.filter(p => p.tag === 'taillight');
  assert.equal(tails.length, powered ? 2 : 0, spec.id);
  if (powered) {
    const pivot = new THREE.Group(), rows: number[][] = [];
    pivot.position.set(-hitchOffset(spec), 12, 0);
    pivot.rotation.z = 0.12;
    const layer = { put: (...v: number[]) => rows.push(v) } as unknown as ParticleLayer;
    putCarLights(layer, layer, spec, type, 0, 0, 0, 12, 0, 0, brake, 0, [0,0,0,0], undefined, pivot);
    for (const [i, part] of tails.entries()) {
      const x = ((part.x[0] + part.x[1]) / 2 - 0.5) * spec.trailer.length;
      const z = part.z[1] * spec.trailer.height;
      assert(Math.abs(rows[i][2] - (12 + x * Math.sin(.12) + z * Math.cos(.12) + .05)) < 1e-5);
    }
  }
  for (const flags of [brake, reverse, brake | reverse]) {
    const glow: number[][] = [];
    const layer = { put: (...v: number[]) => glow.push(v) } as unknown as ParticleLayer;
    putCarLights(layer, layer, spec, type, 0, 0, 0, 0, 0, Math.PI / 2, flags, 0, [0, 0, 0, 0]);
    const label = spec.id + ' flags ' + flags;
    // Each live signal has a lamp on either side of the hitch and one ground glow.
    for (const [signal, green] of [[brake, 0.08], [reverse, 1]]) {
      const lamps = glow.filter(p => p[7] === green && p[3] < 2);
      const active = powered && !!(flags & signal);
      assert.deepEqual(lamps.map(p => Math.sign(p[0] + hitchOffset(spec))).sort(), active ? [-1, 1] : [], label);
    }
    assert.equal(glow.length, powered ? (flags === (brake | reverse) ? 6 : 3) : 0, label);
    for (const [x, y] of glow) {
      assert.ok(Math.abs(x + hitchOffset(spec)) <= spec.trailer.width / 2, label);
      assert.ok(y < -spec.trailer.length + 0.5, label);
    }
  }
}

const ends = markLens(new THREE.BoxGeometry(), 'ends');
const pos = ends.getAttribute('position'), band = ends.getAttribute('rearBand');
for (let i = 0; i < pos.count; i++) assert.equal(band.getX(i) > 0, pos.getX(i) < 0);
const front = markLens(new THREE.BoxGeometry(), 'head');
const rear = markLens(new THREE.BoxGeometry().translate(-2, 0, 0.6), 'tail');
assert.ok(front.getAttribute('rearBand').array.every(v => v === 0));
assert.deepEqual(new Set(rear.getAttribute('rearBand').array), new Set([1, 2]));
for (const base of [new THREE.MeshStandardMaterial(), new THREE.MeshBasicMaterial()]) {
  const idle = rearLenses(base, 0, 0);
  for (const state of states.slice(0, 4)) {
    const lamp = rearLenses(base, state, 0);
    assert.equal(lamp, rearLenses(base, state | siren, 0));
    assert.equal(lamp.customProgramCacheKey(), idle.customProgramCacheKey());
    const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    lamp.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    assert.deepEqual(shader.uniforms.uRearSignal.value.toArray(), [+!!(state & brake), +!!(state & reverse), 0]);
  }
  let disposed = 0;
  for (const side of [-1, 0, 1]) {
    const m = rearLenses(base, brake, side);
    m.addEventListener('dispose', () => disposed++);
  }
  base.dispose();
  assert.equal(disposed, 3);
}
console.log(`PASS observer flags, ${VEHICLES.length} definitions × ${states.length} states × ${times.length} times, ${tagged.length} rear responses, articulated rigs, sleighs, damage and shared lens programs`);
