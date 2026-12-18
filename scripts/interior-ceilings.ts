import {footMove} from '../src/server/game/systems/parkour';
import {MOVE,movePoint} from '../src/shared/sim/parkour';
// Bayhaven ceiling inventory and the two fire escapes from the Phase 5 camera audit.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { RoomFill, roomCeiling } from '../src/client/render/roomCeiling';
import { ceilingHole } from '../src/client/render/stairFlights';
import { SeatView } from '../src/client/render/seatView';
import { onRoomFloor, headroom } from '../src/client/game/headroom';
import { climbStairs, ladders } from '../src/server/game/systems/lifts';
import { roofDoors } from '../src/shared/world/roofDoors';
import { FLOOR_H, LEVEL_BAND, UPPER_WALL_H, groundOf } from '../src/shared/world/levels';

process.env.GRIDLOCK_DATA = 'data-smoke/interior-ceilings';
const { Room } = await import('../src/server/room');
const room = new Room('CEIL', 1337, 'free');
const player = room.join('Walker', { send() {}, close() {} });
room.stop();
if (typeof player === 'string') throw new Error(player);
const w = room.world, city = w.city, ped = w.peds.get(player.pid)!;
const missing = new Set(['courthouse', 'city_hall', 'jail', 'prison', 'bail_bonds', 'law_office',
  'newsroom', 'post_office', 'race_office', 'vet', 'seafood', 'stripclub_dive', 'stripclub', 'stripclub_vip']);
const sampled = new Set<string>();
let repaired = 0, holes = 0;
const ray = new THREE.Raycaster();
const above = new THREE.Vector3(0, 1, 0);
for (const i of city.interiors) {
  if (sampled.has(i.layout) && !missing.has(i.layout)) continue;
  sampled.add(i.layout);
  const mesh = roomCeiling(i);
  assert(mesh, i.layout);
  const g = mesh.geometry, colors = g.getAttribute('color');
  g.computeBoundingBox();
  assert(Math.abs(g.boundingBox!.max.y - (i.wallH - 0.01)) < 0.001, i.layout);
  assert(colors.count === g.getAttribute('position').count && colors.count > 24, i.layout);
  if (missing.has(i.layout)) {
    repaired++;
    const finish = new THREE.Color().fromBufferAttribute(colors, 0);
    assert.notEqual(finish.getHexString(), 'cfcfca', i.layout + ' used the generic office finish');
    const dim = i.layout.startsWith('stripclub');
    assert.equal(Math.max(finish.r, finish.g, finish.b) < 0.05, dim, i.layout);
    const hole = ceilingHole(i);
    if (hole) {
      holes++;
      ray.set(new THREE.Vector3((hole.x0 + hole.x1) / 2, 1, (hole.y0 + hole.y1) / 2), above);
      assert.equal(ray.intersectObject(mesh).length, 0, i.layout + ' stairwell blocked');
    }
  }
  g.dispose();
  (mesh.material as THREE.Material).dispose();
}
assert.equal(sampled.size, 40);
assert.equal(repaired, 25);
console.log('Ceilings sampled', sampled.size, 'layouts,', repaired, 'repaired rooms,', holes, 'stair openings');

Object.assign(globalThis, { window: {} });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 16 / 9, 1, 900);
const view = new SeatView(camera, scene), plane = scene.children[0];
const look = { x: 0, y: 0 };
// The collision strip, ceiling and room light must follow the same storey.
{
  const i = city.interiors.find(q => !q.model && q.floors[0]?.doors.length)!;
  const door = i.floors[0].doors[0], at = groundOf(door.x, door.y);
  const ceiling = headroom(city, at, FLOOR_H + 5);
  assert.equal(ceiling, UPPER_WALL_H);
  const spot = { ...at, angle: 0, storey: at.f, floor: FLOOR_H + 5, pitch: 1, eye: 1.7, back: 3.2, ceiling };
  let probes = 0;
  view.blocker = (x, _y, tx) => {
    assert.equal(x, door.x);
    assert(tx >= LEVEL_BAND && tx < x);
    return ++probes === 1 ? .05 : null;
  };
  view.apply(1, spot, look);
  assert(view.closeFoot);
  view.apply(1, spot, look);
  assert(!view.closeFoot && camera.position.y < spot.floor + UPPER_WALL_H);
  assert.equal(probes, 2);
  view.blocker = null;
  view.pushOut = () => assert.fail('street obstacle displaced upstairs camera');
  view.apply(1, { ...spot, back: 0, clear: true }, look);
  view.pushOut = null;
  view.apply(1, null, look);
  const lights = new THREE.Scene();
  new RoomFill(lights).set(i, true, 1, 5, 1);
  assert(Math.abs(lights.children[0].position.y - (spot.floor + UPPER_WALL_H - .3)) < 1e-6);
}
const escapes = ladders(w), doors = new Map(roofDoors(city).map(d => [d.k, d]));
assert.equal(escapes.filter(l => !city.interiors[l.k].annex).length, 770);
assert(escapes.some(l => city.interiors[l.k].annex));
for (const l of escapes) {
  const r = doors.get(l.k)!.house, { x, y } = l.top;
  assert(x < r.x0 - 0.5 || x > r.x1 + 0.5 || y < r.y0 - 0.5 || y > r.y1 + 0.5, 'landing blocked at ' + l.bi);
}
const firstTwo = escapes.slice(0, 2);
assert.deepEqual(firstTwo.map(l => l.bi), [677, 2068]);
for (const l of firstTwo) {
  const i = city.interiors[l.k], { x, y } = l.top;
  assert(x > i.room.x0 && x < i.room.x1 && y > i.room.y0 && y < i.room.y1);
  const ascendOrDescend=()=>{
    climbStairs(w, player, ped);
    assert(ped.move && ped.move.k===MOVE.ladder);
    const m=ped.move;
    assert.equal(ped.body.alt,m.z0);
    for(let tick=0;tick<=Math.ceil(m.dur*30)&&ped.move;tick++){
      footMove(w,ped,false,0,0,0,1/30);
      if(ped.move){
        const pt=movePoint(m,m.t);
        assert(Math.abs(ped.body.x-pt.x)<.001&&Math.abs(ped.body.y-pt.y)<.001);
        if(Math.abs(m.t-m.dur/2)<.03)assert(pt.z>0&&pt.z<l.h);
      }
    }
    assert(!ped.move);
  };
  Object.assign(ped.body, l.foot, { alt: 0 });
  Object.assign(ped.ctl, { mx: -l.out.x, my: -l.out.y });
  ascendOrDescend();
  assert.equal(ped.body.alt, l.h);
  assert.equal(ped.body.x, x);
  assert.equal(ped.body.y, y);
  assert(!onRoomFloor({ vid: 0, alt: ped.body.alt }));
  assert.equal(headroom(city, groundOf(x, y), 0), undefined);
  for (const back of [undefined, 3.2]) {
    const spot = { x, y, angle: -Math.PI / 2, pitch: -0.65, eye: 1.65, back, room: { room: i.room, wallH: i.wallH } };
    view.apply(1, { ...spot, floor: 0, room: i }, look);
    assert(i.stairs && !plane.visible, 'backing plane covered the stair opening');
    view.apply(1, { ...spot, floor: 0 }, look);
    assert(plane.visible && plane.position.y === i.wallH);
    // Even a stale room reference cannot raise the ceiling onto the roof.
    view.apply(1, { ...spot, floor: l.h }, look);
    assert(!plane.visible);
    view.apply(1, { ...spot, floor: 0, ceiling: i.wallH }, look);
    view.follow(x, y, l.h, spot.angle);
    view.apply(1 / 60, null, look);
    assert(!plane.visible, 'pullback carried the indoor ceiling outdoors');
    view.apply(1, null, look);
    assert(!plane.visible);
  }
  Object.assign(ped.ctl, { mx: l.out.x, my: l.out.y });
  ascendOrDescend();
  assert.equal(ped.body.alt, 0);
  assert.equal(ped.body.x, l.foot.x);
  assert(onRoomFloor({ vid: 0, alt: ped.body.alt }));
  assert.equal(headroom(city, groundOf(x, y), 0, i), i.wallH);
}
console.log('Both ladder round trips, first person, chase and overhead pullbacks passed');
