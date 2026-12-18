import { GRAVITY } from '../src/shared/world/practiceRamp';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Room } from '../src/server/room';
import { spawnVehicle, seatPed } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { processPlayers } from '../src/server/game/systems/players';
import { updateVehicles } from '../src/server/game/systems/movement';
import { DT, emptyControls, newBody, stepVehicle } from '../src/shared/sim/physics';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { circuitLift } from '../src/shared/world/circuit';
import { groundAt, installGroundLift, installTerrain } from '../src/shared/world/terrain';
import { StaticWorld } from '../src/shared/world/collision';
import { Predictor } from '../src/client/game/predict';
import { EntityStore } from '../src/client/net/entities';
import { JumpShadow, practiceRamp } from '../src/client/render/practiceRamp';
import { newRide, rideOver } from '../src/client/render/vehicleRide';
import { register } from 'node:module';
import { SeatView } from '../src/client/render/seatView';
import type { Input } from '../src/client/game/input';
import type { InputMsg } from '../src/shared/protocol';

register('./tests/asset-url.mjs', import.meta.url);
const { viewSpot } = await import('../src/client/game/viewMode');

const room = new Room('JUMP', 1337);
room.stop();
const w = room.world, r = w.statics.ramp!, type = vehicleIndex('sedan'), spec = VEHICLES[type];
installTerrain(w.city.terrain);
installGroundLift((x, y) => circuitLift(w.city.circuits!, x, y));
const deck = practiceRamp(r);
assert(deck.receiveShadow);
assert.equal(groundAt(r.x, r.y), w.statics.groundAt(r.x, r.y));
for (const course of w.city.circuits![0].courses) for (const [u, v] of course.pts)
  assert(Math.hypot(u, v + 44) > course.width / 2 + 15);

function run(speed: number, offset = 0, model = spec) {
  const b = newBody(r.x - Math.sign(speed)*12, r.y + offset, speed < 0 ? Math.PI : 0);
  b.vx = speed;
  const ctl = emptyControls();
  let peak = 0, hits = 0, impact = 0;
  for (let n = 0; n < 90; n++) {
    const before = { ...b };
    if (b.flight !== undefined) { ctl.handbrake = true; ctl.steer = 1; ctl.throttle = -1; }
    stepVehicle(b, model, ctl, DT, w.statics, true);
    if (before.flight !== undefined) {
      assert.equal(b.vx, before.vx);
      assert.equal(b.vy, before.vy);
      assert.equal(b.av, before.av);
      assert.equal(b.angle, before.angle + before.av * DT);
      if (b.flight !== undefined) assert(Math.abs(b.flight - before.flight + GRAVITY * DT) < 1e-8);
    } else if (b.flight !== undefined) b.av = .6;
    peak = Math.max(peak, b.alt);
    if (b.landing !== undefined) { impact = b.landing; hits++; }
  }
  assert.equal(b.alt, 0);
  assert.equal(b.flight, undefined);
  return { peak, hits, impact };
}
assert.equal(run(32, 16).peak, 0);
assert.equal(run(10).peak, 0);
assert(run(30, 0, VEHICLES[vehicleIndex('bus')]).peak > 0);
assert.equal(run(-28).hits, 1);
const hard = run(33), soft = run(17);
assert(hard.peak > 3 && hard.impact > 8 && soft.impact < 8 && hard.hits === 1 && soft.hits === 1);
console.log({ hard, soft });

function join(name: string) {
  const pl = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  return pl;
}
const driver = join('Driver'), observer = join('Observer');
const car = spawnVehicle(w, type, r.x - 30, r.y, 0);
seatPed(w, w.peds.get(driver.pid)!, car, 0);
Object.assign(w.peds.get(observer.pid)!.body, { x:r.x, y:r.y + 16 });
car.body.vx = 31;
w.rebuildHashes();
const snap = (pl: typeof driver) => {
  const s = buildSnapshot(w, pl);
  assert(s.t === 's');
  return s;
};
// Send real snapshots every other tick with three ticks (100 ms) of transit.
// Compare the observer to the same instant in the recorded server history.
const predictor = new Predictor(new StaticWorld(w.city), w.map);
predictor.reconcile(snap(driver).you, 0);
const store = new EntityStore(), shadow = new JumpShadow(), ride = newRide();
const frames = [{ ...car.body }];
const packets: { at: number; mine: ReturnType<typeof snap>; other: ReturnType<typeof snap> }[] = [];
const hp = car.hp;
let touchdown = 0, touchdownError = 0;
let clock = 0, observerError = 0, driverError = 0, landed = 0, seen = 0, changes = 0;
const original = Object.getOwnPropertyDescriptor(performance, 'now');
Object.defineProperty(performance, 'now', { configurable: true, value: () => clock });
Object.assign(globalThis, { window: {} });
const input = { fpYaw: 0, fpPitch: 0 } as Input;
const views = (['first','chase'] as const).map(mode => {
  const cam = new THREE.PerspectiveCamera(50, 16/9, 1.5, 900);
  return { mode, cam, view: new SeatView(cam, new THREE.Scene()), heights: [] as number[] };
});
try {
  for (let n = 1; n <= 107; n++) {
    clock = n * DT * 1000;
    w.time = n * DT;
    const inp: InputMsg = [n, 0, 0, n < 34 ? 1 : 0, 0, 0, 0, -1];
    driver.queue.push(inp);
    const last = car.hp;
    processPlayers(w, DT);
    updateVehicles(w, DT);
    w.rebuildHashes();
    if (last !== car.hp) { changes++; landed = n; }
    const b = car.body;
    frames.push({ ...b });
    predictor.apply(inp);
    if (n % 2 === 0) packets.push({ at: n + 3, mine: snap(driver), other: snap(observer) });
    if (packets[0]?.at === n) {
      const { mine, other } = packets.shift()!;
      predictor.reconcile(mine.you, mine.ack);
      store.ingest(other.st, other.e, other.k);
    }
    const p = predictor.body;
    driverError = Math.max(driverError, Math.hypot(p.x-b.x,p.y-b.y,p.alt-b.alt));
    store.update(clock);
    const remote = store.all.get(car.id);
    if (remote && store.renderTime > 500) {
      const tick = store.renderTime / (DT * 1000), i = Math.floor(tick);
      const a = frames[i], next = frames[i+1], t = tick-i;
      const delta = (x: number, y: number, actual: number) => x + (y-x)*t - actual;
      observerError = Math.max(observerError, Math.hypot(delta(a.x,next.x,remote.x),delta(a.y,next.y,remote.y),delta(a.alt,next.alt,remote.alt)));
      if (remote.alt > 0) seen++;
      else if (seen && !touchdown) {
        touchdown = tick;
        assert(landed > 0);
        // Compare at the rendered fraction of a tick. At 30 m/s a full tick spans a meter.
        touchdownError = Math.hypot(delta(a.x,next.x,remote.x),delta(a.y,next.y,remote.y));
      }
    }
    rideOver(ride, spec, p.x, p.y, p.angle, Math.hypot(p.vx,p.vy), DT, p.alt);
    if (p.alt > 0) {
      shadow.place(p.x, p.y, p.angle, spec.length, spec.width, p.alt);
      assert(Math.abs(shadow.position.y - w.statics.groundAt(b.x,b.y)) < .01);
      assert.equal(ride.z, groundAt(p.x,p.y));
    }
    for (const { mode, view, cam, heights } of views) {
      const spot = viewSpot(mode, { ...p, pid: driver.pid, vid: car.id, driving: true }, p, ride.z+p.alt, input, undefined, spec)!;
      if (mode === 'first') spot.pitch = (spot.pitch ?? 0) - ride.p;
      // Finish the transition from the overhead camera before measuring travel.
      if (n === 1) for (let i = 0; i < 30; i++) view.apply(DT, spot, { x:0, y:0 });
      view.apply(DT, spot, { x:0, y:0 });
      heights.push(cam.position.y);
    }
  }
} finally {
  if (original) Object.defineProperty(performance, 'now', original); else Reflect.deleteProperty(performance, 'now');
  shadow.release();
}
console.log({ driverError, observerError, touchdown, touchdownError, landed, seen, changes, damage: hp-car.hp });
assert(driverError < .02 && observerError < .25 && seen > 30);
assert(touchdown && Math.abs(touchdown - landed) <= 1 && touchdownError < .5);
assert.equal(changes, 1);
assert(car.hp < hp && frames[landed-1].alt > 0 && frames[landed].alt === 0);
for (const { mode, heights } of views) {
  const gain = Math.max(...heights) - heights[5];
  console.log(mode, gain);
  assert(gain > 2 && Math.abs(heights.at(-1)! - heights[5]) < .45);
}

// On the slower jump the rear overhang clips the downslope before
// the tires touch. A level drive beside the ramp must leave health alone.
for (const [offset, speed] of [[0, 18], [16, 31]]) {
  const health = car.hp, rear=car.dents[1];
  Object.assign(car.body, newBody(r.x - 12, r.y + offset), { vx: speed });
  let flew = false;
  for (let i = 0; i < 70; i++) {
    w.time += DT;
    driver.queue.push([driver.ack + 1, 0, 0, 0, 0, 0, 0, -1]);
    processPlayers(w, DT);
    updateVehicles(w, DT);
    w.rebuildHashes();
    flew ||= car.body.flight !== undefined;
  }
  assert.equal(flew, offset === 0);
  assert.equal(car.body.alt, 0);
  if (offset===0) assert(car.hp<health && car.dents[1]>rear);
  else assert.equal(car.hp,health);
}

// Equal drops onto flat ground. Tires absorb a moderate impact. Body
// contact at either end must apply damage once to the correct panel.
for(const pitch of [0,-.55,.55]) {
  const b=car.body;
  Object.assign(b,newBody(r.x,r.y+16),{vx:0,vy:0,alt:1.5,flight:-3,pitch,pitchRate:0});
  const hp=car.hp, dents=[...car.dents];
  for(let i=0;i<24;i++){
    w.time+=DT;
    driver.queue.push([driver.ack+1,0,0,0,0,0,0,-1]); processPlayers(w,DT);
    updateVehicles(w,DT);
  }
  assert.equal(b.flight,undefined);
  if(!pitch) assert.equal(car.hp,hp);
  else {
    const side=pitch<0 ? 0 : 1;
    assert.ok(car.hp<hp && car.dents[side]>dents[side]);
    assert.equal(car.dents[1-side],dents[1-side]);
  }
  const after=car.hp;
  updateVehicles(w,DT);
  assert.equal(car.hp,after);
}
