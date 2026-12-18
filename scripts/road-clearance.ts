import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { localEnv } from '../src/server/db/roomStorage';
import { spawnVehicle, seatPed } from '../src/server/game/factory';
import { World } from '../src/server/game/world';
import { laneOf } from '../src/server/game/ai/route';
import { resumeSpot } from '../src/server/resume';
import { BTN, Mode } from '../src/shared/protocol';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { generationFor } from '../src/shared/landscape';
import { bearing, center, point, limit } from '../src/shared/world/frontier';
import { emptyControls, newBody, stepVehicle } from '../src/shared/sim/physics';

const sedan = vehicleIndex('sedan');
for (const [seed, region, river] of [
  [171115215, 'greatLakes', 0], [53223601, 'mountains', 0],
  [1996034532, 'gulf', 50], [4096452395, 'atlantic', 100],
] as const) {
  const w = new World(seed, 2, {elevation: 0, coast: 0, river, generation: generationFor(seed, {rail:'On'}, region)});
  const line = w.city.railway;
  assert(line && line.stations.length >= 2, 'missing railway ' + seed);
  for (const stop of line.stations) {
    assert.equal(stop.towers.length, 2);
    for (const p of stop.exits) {
      assert(!w.map.onRoad(p.x, p.y) && !w.map.isWater(p.x, p.y), stop.name);
      assert(!w.statics.resolveCircle({...p}, .4), stop.name);
    }
    for (const r of stop.towers) for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) {
      assert(!w.map.onRoad(r.x0 + i * (r.x1-r.x0)/10, r.y0 + j * (r.y1-r.y0)/10), stop.name);
    }
  }
  // Older towns retain their rail service status and station indices.
  if (seed === 4096452395 || seed === 171115215) {
    const generation = {...generationFor(seed, {rail:'On'}, region)!, version:8 as const};
    const old = new World(seed, 2, {elevation:0, coast:0, river, generation});
    if (seed === 4096452395) assert.equal(old.city.railway, undefined);
    else {
      const stop = old.city.railway!.stations.find(s => s.name === 'Maple Park Station')!;
      assert.deepEqual(stop.towers, line.stations.find(s => s.name === stop.name)!.towers);
    }
  }
  if (seed !== 171115215) continue;
  assert(line.stations.some(s => s.name === 'Maple Park Station'));
  const seg = w.city.segs[753];
  assert.equal(seg.name, 'Crosstown');
  for (const dir of [1, -1] as const) {
    const {sx,sy,hx,hy,ex,ey} = laneOf(w, seg, dir, 0);
    const b = newBody(sx,sy,Math.atan2(hy,hx));
    b.vx = hx * 8;
    b.vy = hy * 8;
    const distance = () => (b.x-sx)*hx + (b.y-sy)*hy;
    const length = Math.hypot(ex-sx,ey-sy);
    for (let i = 0; i < 90 && distance() < length; i++) {
      assert(!stepVehicle(b, VEHICLES[sedan], {...emptyControls(), throttle:1}, 1/30, w.statics, true));
    }
    assert(distance() >= length && length > 23);
  }
}

const seed = 638334;
const landscape = {elevation:100, coast:100, river:100, generation:generationFor(seed, {}, 'mountains')};
const room = new Room('ROAD', seed, undefined, undefined, undefined, false, {...localEnv('ROAD'), landscape});
const w = room.world, pl = room.join('Visitor', {send(){}, close(){}});
room.stop();
assert(typeof pl !== 'string');
const ped = w.peds.get(pl.pid)!;
let seq = 0;
for (const e of w.city.exits!) {
  assert.notEqual(e.kind, 'ocean');
  const {x,y} = point(e.side,center(e,175)+4,175);
  const v = spawnVehicle(w,sedan,x,y,bearing(e.side));
  seatPed(w,ped,v,0);
  pl.mode = Mode.Driver;
  for (const btn of [BTN.enter,0,0]) {
    pl.queue.push([++seq,0,0,0,0,0,btn,-1]);
    room.tick();
    assert(!ped.vehicle && Math.hypot(ped.body.x-x,ped.body.y-y)<3, e.side);
  }
  pl.queue.push([++seq,0,0,0,0,0,BTN.enter,-1]);
  room.tick();
  assert.equal(ped.vehicle, v.id);
  pl.queue.push([++seq,0,0,0,0,0,0,-1]);
  room.tick();
  const last = {x,y,room:'ROAD',angle:0};
  assert(resumeSpot(w,last,'ROAD'));
  assert(!resumeSpot(w,last,'ELSE'));
  assert(!resumeSpot(w,{...last,...point(e.side,e.at,limit+1)},'ROAD'));
  assert(!resumeSpot(w,{...last,...point(e.side,e.at+20,175)},'ROAD'));
}
console.log('Railway clearance, two-way driving, four interstate exits, re-entry and resume bounds passed');
