import assert from 'node:assert/strict';
import { World } from '../src/server/game/world';
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { newBody, DT, emptyControls, stepVehicle } from '../src/shared/sim/physics';
import { StaticWorld } from '../src/shared/world/collision';
import { CROWN, dockHeight } from '../src/shared/world/launchSurfaces';
import { DECK, pavementEdges, streetLift } from '../src/shared/world/pavement';
import { circuitLift } from '../src/shared/world/circuit';
import { groundAt, installGroundLift, installTerrain } from '../src/shared/world/terrain';
import { takeoff } from '../src/shared/sim/launch';
import { dockMesh } from '../src/client/render/loadingDock';
import { newRide, rideOver } from '../src/client/render/vehicleRide';

const w = new World(1337), server = w.statics, client = new StaticWorld(w.city);
const r = server.ramp!, d = server.dock!, bridge = w.city.bridges[1];
const bx = (bridge.x0+bridge.x1)/2, by = (bridge.y0+bridge.y1)/2;
installTerrain(w.city.terrain);
installGroundLift((x,y) => streetLift(w.map,x,y) + (server.grades?.surface(x,y)??0) + circuitLift(w.city.circuits!,x,y) + dockHeight(d,x,y));
assert(Math.abs(groundAt(bx,by) - DECK - CROWN) < .001);
assert.equal(groundAt(d.x,d.y), 1.2);
const mesh = dockMesh(d), pos = mesh.geometry.getAttribute('position');
for (let i = 0; i < pos.count; i += 3) {
  const avg = (axis: number) => (pos.getComponent(i,axis)+pos.getComponent(i+1,axis)+pos.getComponent(i+2,axis))/3;
  assert(Math.abs(avg(1)-groundAt(avg(0),avg(2))) < .05);
}
console.log('Swiftbox',d,'bridge',bx,by);

function run(id: string, x: number, y: number, angle: number, speed: number, ticks: number) {
  const spec = VEHICLES[vehicleIndex(id)], ctl = emptyControls(), ride = newRide();
  const a = newBody(x,y,angle);
  a.vx = speed*Math.cos(angle); a.vy = speed*Math.sin(angle);
  const b = { ...a };
  let peak = 0, hits = 0;
  for (let i = 0; i < ticks; i++) {
    stepVehicle(a,spec,ctl,DT,server,true);
    stepVehicle(b,spec,ctl,DT,client,true);
    assert.deepEqual(a,b);
    assert(a.alt >= 0);
    if (a.landing !== undefined) hits++;
    if (a.alt > 0) {
      const body = rideOver(ride,spec,a.x,a.y,a.angle,speed,DT,a.alt);
      assert(Math.abs(body.z - server.flightFloor(a.x,a.y)) < .001);
    }
    peak = Math.max(peak,a.alt);
  }
  assert.equal(a.flight, undefined, id);
  assert.equal(a.alt,0);
  return { peak,hits,x:a.x,y:a.y };
}

const ramp = (id: string) => run(id,r.x-12,r.y,0,23,78);
const dock = (id: string) => run(id,d.x-(d.vertical?0:18),d.y-(d.vertical?18:0),d.vertical?Math.PI/2:0,23,62);
const cross = (id: string) => run(id,bx,by-10,Math.PI/2,23,65);
for (const id of ['streetbike','sedan','boxtruck','monster']) {
  const jumps = [ramp(id),dock(id),cross(id)];
  console.log(id,jumps.map(j => j.peak.toFixed(3)));
  assert(jumps.every(j => j.hits === 1 && j.peak > 0));
  assert(jumps[2].y > bridge.y1);
}
assert(ramp('monster').peak > ramp('streetbike').peak);
assert(ramp('streetbike').peak > ramp('sedan').peak);
assert(ramp('sedan').peak > ramp('boxtruck').peak);
for (const id of ['semi','semi_cab','semi_trailer','towtruck','wrecker','bus']) assert.equal(ramp(id).hits,0,id);
assert.equal(run('sedan',bx,by-12,Math.PI/2,16,95).hits,0);
assert.equal(run('sedan',bx,by+14,-Math.PI/2,30,60).hits,1);
const boat = run('speedboat',bx-16,by,0,18,76);
assert(boat.x > bridge.x1 && boat.hits === 0);
const repeat = ramp('monster');
for (let i = 0; i < 30; i++) assert.deepEqual(ramp('monster'),repeat);

// Cross generated north curbs, lowered driveways and junction-side cuts.
let curbs = 0, cuts = 0, seams = 0;
const sedan = VEHICLES[vehicleIndex('sedan')];
for (const block of w.city.blocks) {
  const e = pavementEdges(w.map,block)[0];
  for (let u = 4; u < e.len-4; u++) {
    const x = e.ox+u, y = e.oy;
    if (streetLift(w.map,x,y-.1) > -.12) continue;
    const test = (vx: number,vy: number) => {
      const b = newBody(x+vx*DT/2,y+vy*DT/2);
      b.vx = vx; b.vy = vy;
      takeoff(server,sedan,b,x-vx*DT/2,y-vy*DT/2);
      return b.flight;
    };
    if (e.drops.some(([a,b])=>u>a && u<b)) { assert.equal(test(22,10),undefined); cuts++; }
    if (test(22,10)) {
      assert.equal(test(0,28),undefined);
      assert.equal(test(11,8),undefined);
      if (!curbs) {
        for (const id of ['streetbike','sedan','boxtruck','monster']) {
          const jump = run(id,x-.35,y-.16,Math.atan2(10,22),Math.hypot(22,10),32);
          console.log('Curb',x,y,id,jump.peak);
          assert.equal(jump.hits,1);
        }
      }
      curbs++;
    }
    // The car moves parallel to the curb on the street, never up the face.
    const b = Object.assign(newBody(x+1,y-.1),{vx:30,vy:0});
    takeoff(server,sedan,b,x,y-.1);
    assert.equal(b.flight,undefined);
    seams++;
  }
}
console.log({curbs,cuts,seams});
assert(curbs > 100 && cuts > 100 && seams > 1000);

// Reuse one body for consecutive passes in alternating directions. Reverse
// the horizontal run-up only. Any residual height or vertical speed survives.
const loop = newBody(r.x-12,r.y), ctl = emptyControls();
for (let pass = 0; pass < 30; pass++) {
  const dir = pass%2 ? -1 : 1;
  loop.x = r.x-dir*12;
  loop.vx = dir*23;
  loop.angle = dir > 0 ? 0 : Math.PI;
  let landings = 0;
  for (let i = 0; i < 72; i++) {
    stepVehicle(loop,sedan,ctl,DT,server,true);
    if (loop.landing !== undefined) landings++;
  }
  assert.equal(landings,1);
  assert.equal(loop.flight,undefined);
  assert.equal(loop.alt,0);
  assert(Math.abs(loop.y-r.y) < 1e-6);
}
