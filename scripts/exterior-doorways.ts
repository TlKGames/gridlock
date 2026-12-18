// Exchange Row, seed 1337. Two room connections receive the same swings.
// Exercise the real leaf animation against the tower's instanced facade.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DoorLeaves } from '../src/client/render/doorLeaves';
import { watchEyeLevel } from '../src/client/render/eyeLevel';
import { ownInstance, setHidden, streetOpening, streetRoom } from '../src/client/render/hideable';
import { DoorWorld } from '../src/shared/world/doorState';
import { massesFor } from '../src/shared/world/massing';

process.env.GRIDLOCK_DATA = 'data-smoke/exterior-doorways';
const { Room } = await import('../src/server/room');
const room = new Room('DOOR', 1337, 'free'), w = room.world, city = w.city;
const list = w.statics.doors.list, d = list[1626], neighbor = list[16828];
assert.equal(city.interiors[d.k].place.name, 'Office Tower, Exchange Row');
const clients = ['Walker', 'Observer'].map(name => {
  const doors = new DoorWorld(list);
  const p = room.join(name, { send(s: string) {
    const m = JSON.parse(s);
    if (m.t === 'doors') doors.mirror(m.open);
  }, close() {} });
  room.stop();
  if (typeof p === 'string') throw Error(p);
  return { ped: w.peds.get(p.pid)!, doors };
});
const [walker, observer] = clients;
Object.assign(observer.ped.body, { x: d.x, y: d.y + 10 });
const owner = city.interiors[d.k].building;
const geo = new THREE.BoxGeometry();
const split = list[368]; // Courthouse doors straddle a seam between two masses.
const masses = [d, neighbor, split].flatMap(q => {
  const bi = city.interiors[q.k].building, b = city.buildings[bi];
  return massesFor(b, city.seed, bi).map(m => ({ m, bi, front: city.lots[b.lot].front }));
});
const entries = new THREE.InstancedBufferAttribute(new Float32Array(masses.length * 4), 4);
const wins = entries.clone();
geo.setAttribute('aDoor', entries);
geo.setAttribute('aWin', wins);
const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial(), masses.length);
masses.forEach(({ m, bi, front }, i) => {
  const r = m.r;
  wins.setW(i, front);
  const matrix = new THREE.Matrix4().makeScale(r.x1 - r.x0, m.h - m.base, r.y1 - r.y0)
    .setPosition((r.x1 + r.x0) / 2, m.base, (r.y1 + r.y0) / 2);
  ownInstance(bi, mesh, i, matrix);
});
const heights = new THREE.InstancedBufferAttribute(new Float32Array(masses.length), 1);
geo.setAttribute('aRoomH', heights);
const courtRoom = city.interiors[split.k];
for (const height of [courtRoom.wallH, 0]) {
  streetRoom(courtRoom.building, height);
  masses.forEach(({ bi }, j) => assert.equal(heights.getX(j), bi === courtRoom.building ? Math.fround(height) : 0));
}
const preview = new Set<number>();
const leaves = new DoorLeaves(new THREE.Scene(), city, observer.doors, { play() {} }, {
  preview(k, on) { if (on) preview.add(k); else preview.delete(k); },
});
const camera = new THREE.PerspectiveCamera();
watchEyeLevel(camera);
const draw = (frames = 50, y = observer.ped.body.y) => {
  for (let j = 0; j < frames; j++) leaves.update(1 / 60, d.x, y, w.time);
};
function check(open: boolean) {
  assert.equal(preview.has(d.k), open);
  assert.equal(preview.size, Number(open));
  for (let i = 0; i < masses.length; i++) {
    const expected = i === 0 && open;
    assert(Math.abs(entries.getZ(i) - (expected ? d.half : 0)) < 1e-5);
    if (expected) {
      assert(Math.abs(entries.getY(i) - (d.x - masses[i].m.r.x0)) < 1e-5);
      assert(Math.abs(entries.getW(i) - d.h) < 1e-5);
    }
  }
}
function move(offset: number, use: boolean, open: boolean) {
  const b = walker.ped.body;
  Object.assign(b, { x: d.x, y: d.y + offset, angle: offset > 0 ? -Math.PI / 2 : Math.PI / 2 });
  w.rebuildHashes();
  if (use) assert(w.useDoor(walker.ped));
  for (let t = 0; t < 30; t++) {
    w.time += 1 / 30;
    for (const c of clients) c.doors.clock = w.time;
    w.statics.doors.ahead(b, 0.35, false);
    room.doorways.update();
  }
  for (const c of clients) assert.equal(!!c.doors.swing[d.id], open);
  draw(1);
  if (!open && use) check(true); // still swinging shut
  draw();
  check(open);
}
move(1.2, false, false);
move(1.2, true, true);
move(0.01, false, true);
move(0.01, true, true); // occupied threshold
move(1.2, true, false);
move(1.2, true, true);
move(-1.5, false, true);
setHidden(owner, true);
draw(1, d.y + 60);
check(false);
setHidden(owner, false);
draw();
check(true);
camera.rotation.x = -Math.PI / 2;
watchEyeLevel(camera);
draw();
check(false);
camera.rotation.x = 0;
watchEyeLevel(camera);
draw();
check(true);
move(-1.2, true, false);
move(-1.2, true, true);
move(0.05, false, true);
move(1.2, true, false);
for (const control of [list.find(q => q.locked)!, list.find(q => q.k === d.k && q.f > 0)!, list.find(q => q.roof)!])
  assert(!streetOpening(owner, control, true));
check(false);
const court = city.interiors[split.k].building;
assert(streetOpening(court, split, true));
assert.equal(masses.filter((_, i) => entries.getZ(i) > 0).length, 2);
assert(streetOpening(court, split, false));
check(false);
console.log('PASS paired door states, threshold, retreat, re-entry, interior exit, cutaway, range and adjacent shells');

// The rural blue boxes in the first avenue towns had no height. Test both
// saved and newly planned streets and look through every ground-floor pane.
import { generateCity } from '../src/shared/world/city';
import { defaultLandscape, generationFor } from '../src/shared/landscape';
import { hasStreetShell, streetWindows } from '../src/client/render/streetWindows';
import type { Rect } from '../src/shared/math';
for (const version of [5, 6] as const) {
  const generation = { ...generationFor(0, {}, 'southwest')!, version };
  const town = generateCity(0, { landscape: { ...defaultLandscape(), generation } });
  let windows = 0;
  for (const i of town.interiors) {
    if (!hasStreetShell(town, i)) continue;
    const b = town.buildings[i.building];
    assert(massesFor(b, town.seed, i.building).every(m => m.h >= i.wallH), i.layout);
    const group = new THREE.Group();
    const boxes: { r: Rect; y: number; h: number }[] = [];
    const add = (r: Rect, y: number, h: number) => boxes.push({ r, y, h });
    const { holes } = streetWindows(town, i, group, add, add, '#ffffff');
    const panes = group.children[0];
    assert(panes instanceof THREE.InstancedMesh && panes.count === holes.length, i.layout);
    assert(panes.material.transparent && !panes.material.depthWrite);
    holes.forEach((p, index) => {
      const matrix = new THREE.Matrix4();
      panes.getMatrixAt(index, matrix);
      const e = matrix.elements;
      const x = e[12] - .23 * e[0], z = e[14] - .23 * e[10], y = e[13] + .5 * e[5];
      assert(x > p.x0 && x < p.x1 && z > p.y0 && z < p.y1);
      assert(!boxes.some(o => o.r.x0 < x && x < o.r.x1 && o.r.y0 < z && z < o.r.y1 &&
        o.y < y && y < o.y + o.h), i.layout);
    });
    windows += holes.length;
    panes.dispose();
  }
  assert(windows > 10000);
  console.log('Street windows', version, windows);
}
