import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import type { Vehicle } from '../src/server/game/entities';
import { obbVsObb } from '../src/shared/sim/dynamic';
import { PED_RADIUS } from '../src/shared/sim/physics';
import { obbVsCircle } from '../src/shared/world/shapes';
import { spawnPed, spawnVehicle, seatPed } from '../src/server/game/factory';
import { pedIndex, vehicleIndex } from '../src/shared/packs';
import { newDrive, cruise } from '../src/server/game/ai/driving';
import { forwardSpeed, stepVehicle } from '../src/shared/sim/physics';
import { laneOf } from '../src/server/game/ai/route';
import type { RoadNode } from '../src/shared/world/cityTypes';
import { deterministic } from '../src/server/game/determinism';
import { Rng } from '../src/shared/rng';

// A separate scene keeps ambient spawn order, parked registrations and
// junction reservations out of the controlled replay.
export function fixture(seed: number, seconds: number, side?: 'south' | 'west') {
  function scene() {
    deterministic();
    const rng = new Rng(seed);
    Math.random = () => rng.next();
    const room = new Room('TRAF', seed);
    room.stop();
    return room;
  }
  if (seconds && !process.argv.includes('--fixture-only')) ambient(scene(), seconds, side);
  const w = scene().world;
  w.vehicles.clear();
  w.peds.clear();
  return w;
}

const shape = (v: Vehicle) => ({ ...v.body, hl: v.spec.length / 2, hw: v.spec.width / 2 });
function observers(room: Room) {
  const w = room.world;
  const spots = [[0.5, 0.42], [0.3, 0.42], [0.55, 0.22], [0.74, 0.3]];
  for (const [i, [u, v]] of spots.entries()) {
    const pl = room.join('watch' + i, { send() { }, close() { } });
    if (typeof pl === 'string') throw Error(pl);
    const p = w.peds.get(pl.pid)!;
    const b = w.map.blockAt(u * 2048, v * 2048) ?? w.city.blocks[0];
    p.body.x = b.rect.x0 + 1; p.body.y = b.rect.y0 + 1;
  }
  room.stop();
}

export function checkSpace(w: Room['world'], v: Vehicle) {
  const b = v.body;
  const box = shape(v);
  w.vehiclesNear(b.x, b.y, 20, o => {
    if (o !== v) assert(!obbVsObb(box, shape(o)), 'contact ' + [v.id, o.id, w.time]);
  });
  w.pedsNear(b.x, b.y, 8, p => {
    if (!p.vehicle && !p.dead) assert(!obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle),
      box.hl, box.hw, { x: p.body.x, y: p.body.y, r: PED_RADIUS }), 'pedestrian contact ' + [v.id, p.id, w.time]);
  });
}


type Scene = Room['world'];
export const dt = 1 / 30;
export function arm(w: Scene, n: RoadNode, side: 'east' | 'west' | 'north' | 'south') {
  const axis = side === 'east' || side === 'west' ? 'h' : 'v';
  const dir = side === 'east' || side === 'south' ? -1 : 1;
  const road = n.segs.map(i => w.city.segs[i]).find(s => s.axis === axis && (dir === 1 ? s.b : s.a) === n.id);
  assert(road && road.lanes === 1 && !road.alley);
  return { road, entry: laneOf(w, road, dir, 0), exit: laneOf(w, road, dir === 1 ? -1 : 1, 0) };
}

export function actor(w: Scene, model: string, x: number, y: number, angle: number, speed = 0) {
  const car = spawnVehicle(w, vehicleIndex(model), x, y, angle);
  const ped = spawnPed(w, pedIndex('civilian'), x, y);
  seatPed(w, ped, car, 0);
  car.body.vx = speed * Math.cos(angle);
  car.body.vy = speed * Math.sin(angle);
  assert.equal(car.spec.id, model);
  assert(Math.cos(car.body.angle - angle) > 0.999);
  const d = ped.ai!.drive = newDrive(w, car);
  return { car, ped, d };
}

export function approach(w: Scene, model: string, from: ReturnType<typeof arm>, to: ReturnType<typeof arm>, back: number, speed = 0) {
  const l = from.entry;
  const a = actor(w, model, l.ex - back * l.hx, l.ey - back * l.hy, Math.atan2(l.hy, l.hx), speed);
  assert.equal(a.d.pts[0].stop, l.to.id);
  assert.equal(a.d.seg, from.road.id);
  a.d.serviceRoads = [from.road.id, to.road.id];
  return a;
}

export function advance(w: Scene, actors: ReturnType<typeof actor>[]) {
  w.time += dt;
  w.rebuildHashes();
  for (const { car, ped } of actors) {
    assert(w.vehicles.get(car.id) === car && car.seats[0] === ped.id && !car.towedBy);
    cruise(w, car, ped, dt);
  }
  for (const { car } of actors) stepVehicle(car.body, car.spec, car.ctl, dt, w.statics, true);
  w.rebuildHashes();
  for (const { car } of actors) checkSpace(w, car);
}

export function trace(w: Scene, v: Vehicle, other: Vehicle) {
  const b = v.body, d = w.peds.get(v.seats[0])?.ai?.drive;
  const gap = Math.hypot(b.x - other.body.x, b.y - other.body.y);
  const clearance = gap - (Math.hypot(v.spec.length, v.spec.width) + Math.hypot(other.spec.length, other.spec.width)) / 2;
  console.log(w.time.toFixed(2), v.spec.id, b.x.toFixed(2), b.y.toFixed(2), d?.why,
    'speed', forwardSpeed(b).toFixed(2), 'gap', gap.toFixed(2), 'clearance bound', clearance.toFixed(2),
    'steer', v.ctl.steer.toFixed(2), 'next', JSON.stringify(v.parkingTarget ?? d?.pts[0]));
}

// Replay the original populated city independently of the staged maneuvers.
// Follow every qualifying approach even if it later leaves the search box.
function ambient(room: Room, seconds: number, side?: 'south' | 'west') {
  observers(room);
  const w = room.world, south = side === 'south';
  const node = w.map.nearestNode(south ? 690 : 688, south ? 867 : 892);
  const waiting = new Set<Vehicle>(), passed = new Set<Vehicle>();
  let checks = 0, moving = 0;
  w.traceStep = (subject, phase) => {
    if (subject !== 'room' || phase !== 'Entity collisions') return;
    checks++;
    if (checks % 30 === 0) {
      for (const { body, seats } of w.vehicles.values()) {
        assert(Number.isFinite(body.x + body.y + body.angle));
        if (seats[0] && Math.hypot(body.vx, body.vy) > 1) moving++;
      }
    }
    if (!side || w.time < (south ? 16 : 20)) return;
    if (w.time < (south ? 150 : 85)) for (const v of w.vehicles.values()) {
      const b = v.body, x = b.x - node.x, y = b.y - node.y;
      const approaching = south
        ? x > 0 && x < 4 && y > 6 && y < 24 && Math.sin(b.angle) < -0.9
        : x > -32 && x < -6 && y > 0 && y < 4 && Math.cos(b.angle) > 0.9;
      if (approaching && !passed.has(v) && w.peds.get(v.seats[0])?.ai?.drive?.pts[0]?.stop === node.id) waiting.add(v);
    }
    for (const v of waiting) {
      assert(w.vehicles.get(v.id) === v && v.seats[0] && !v.towedBy);
      checkSpace(w, v);
      const x = v.body.x - node.x, y = v.body.y - node.y;
      if (south ? y < -12 || Math.abs(x) > 12 : x > 12 || Math.abs(y) > 12) {
        passed.add(v);
        waiting.delete(v);
      }
    }
  };
  for (let i = 0; i < seconds * 30; i++) room.tick();
  w.traceStep = undefined;
  console.log('Ambient traffic', { seconds, checks, moving, crossings: passed.size });
  assert.equal(checks, seconds * 30);
  if (south && side) assert(checks - 16 * 30 > 4800);
  assert(moving > 0);
  if (side) assert(passed.size > 0, 'no ambient crossings observed');
  assert.equal(waiting.size, 0);
}
