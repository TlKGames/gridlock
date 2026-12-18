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
const scene=new THREE.Scene();
const leaves = new DoorLeaves(scene, city, observer.doors, { play() {} }, {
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
function checkDirection(direction:number) {
  const root=scene.children.find(o=>o.position.x===d.x && o.position.z===d.y);
  assert(root && root.children.length===d.leaves);
  for(const pivot of root.children){
    const tip=new THREE.Vector3(1,0,0).applyQuaternion(pivot.quaternion);
    assert(tip.z*direction>.95,'both hinged leaves should move away from the walker');
  }
}
move(1.2, false, false);
move(1.2, true, true);
checkDirection(-1);
move(0.01, false, true);
move(0.01, true, true); // occupied threshold
move(1.2, true, false);
move(1.2, true, true);
move(-1.5, false, true);
camera.position.set(d.x,2,d.y+30);
draw(1,d.y+42);
check(true); // Lens can see the entrance even with the player out of range.
camera.position.z=d.y+60;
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
checkDirection(1);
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
import { facadePlan } from '../src/client/render/facadePlan';
import { upperPlan } from '../src/client/render/floorShell';
import { FLOOR_H, LEVEL_BAND } from '../src/shared/world/levels';
import { touchesWalk } from '../src/client/render/brush';
import { survey } from '../src/shared/world/roadSurface';
for (const version of [5, 6, 7] as const) {
  const generation = { ...generationFor(0, {}, 'southwest')!, version };
  const town = generateCity(0, { landscape: { ...defaultLandscape(), generation } });
  const builder=facadePlan(town);
  let step=builder.next();
  while(!step.done)step=builder.next();
  const {texture,starts}=step.value, data=texture.image.data;
  let upstairs=0;
  for(const p of survey(town).walks.slice(0,100)){
    const a=p.points[0],b=p.points[1];
    assert(touchesWalk(p,(a.x+b.x)/2,(a.y+b.y)/2,.75));
    assert(!touchesWalk(p,p.x1+2,p.y1+2,.75));
  }
  let windows = 0;
  for (const i of town.interiors) {
    if (!hasStreetShell(town, i)) continue;
    const b = town.buildings[i.building];
    assert(massesFor(b, town.seed, i.building).every(m => m.h >= i.wallH), i.layout);
    const start=starts.get(i.building);
    assert(start && data[4*start]===i.floors.length);
    const masses=massesFor(b,town.seed,i.building);
    for(const fl of i.floors){
      const dx=fl.f*LEVEL_BAND;
      for(const [wall,openings] of upperPlan(fl)){
        const q=wall.rect,h=q.x1-q.x0>q.y1-q.y0;
        const face=h?(q.y0<fl.rect.y0?0:2):(q.x0<fl.rect.x0?3:1);
        const index:number=4*(start+1+fl.f*4+face);
        assert.equal(data[index+1],openings.length);
        openings.forEach(({rect:r,sill,head},j)=>{
          const at=4*(data[index]+j);
          assert.deepEqual(Array.from(data.slice(at,at+4)),[h?r.x0-dx:r.y0,h?r.x1-dx:r.y1,sill,head].map(Math.fround));
          const edge=[r.y0,r.x1-dx,r.y1,r.x0-dx][face];
          assert.equal(data[index+2],Math.fround(edge),"setback window on wrong wall plane");
          assert(masses.some(m=>m.h>=fl.f*FLOOR_H+head && Math.abs(edge-[m.r.y0,m.r.x1,m.r.y1,m.r.x0][face])<.01));
          upstairs++;
        });
      }
    }
    const group = new THREE.Group();
    const boxes: { r: Rect; y: number; h: number }[] = [];
    const add = (r: Rect, y: number, h: number) => boxes.push({ r, y, h });
    const trimColors = new Set<string>();
    const frame = (r: Rect, y: number, h: number, color: string) => {
      trimColors.add(color);
      add(r,y,h);
    };
    const { holes } = streetWindows(town, i, group, add, frame, '#ffffff');
    for (const trim of trimColors)
      assert.equal(data[4*start+3], new THREE.Color(trim).getHex(THREE.LinearSRGBColorSpace), 'distant window trim');
    const panes = group.children[0];
    assert(panes instanceof THREE.InstancedMesh && panes.count === holes.length, i.layout);
    assert(panes.material.transparent && !panes.material.depthWrite);
    holes.forEach((p, index) => {
      const matrix = new THREE.Matrix4();
      panes.getMatrixAt(index, matrix);
      const e = matrix.elements;
      assert((e[12]-(i.room.x0+i.room.x1)/2)*e[8]+(e[14]-(i.room.y0+i.room.y1)/2)*e[10]>0,"pane must face outside");
      const x = e[12] - .23 * e[0], z = e[14] - .23 * e[2], y = e[13] + .5 * e[5];
      assert(x > p.x0 && x < p.x1 && z > p.y0 && z < p.y1);
      assert(!boxes.some(o => o.r.x0 < x && x < o.r.x1 && o.r.y0 < z && z < o.r.y1 &&
        o.y < y && y < o.y + o.h), i.layout);
    });
    windows += holes.length;
    panes.dispose();
  }
  assert(windows > 10000);
  assert(upstairs>10000);
  texture.dispose();
  console.log('Window geometry', version, windows, upstairs);
}

// Inventory the actual city, including the buildings that used to bypass
// facadePlan entirely. A room-only loop cannot detect a missing interior.
import { ZONES } from '../src/shared/packs';
import { decorate } from '../src/client/render/buildingDetail';
import { BuildingTrim } from '../src/client/render/buildingTrim';
import { Batch, UNIT } from '../src/client/render/instancing';
import { Rng } from '../src/shared/rng';
import { streetPlan } from '../src/client/render/streetWindows';
const byBuilding = new Map(city.interiors.map((i,k)=>[i.building,k]));
const streetEntries = new Set(list.filter(d=>d.street).map(d=>d.k));
const trimBox = new Batch(UNIT.box(),new THREE.MeshLambertMaterial());
const details = {box:trimBox, flat:trimBox, gable:trimBox, cyl:trimBox, glass:trimBox};
let trailers=0, houses=0, barns=0;
for (const [bi,b] of city.buildings.entries()) {
  if (b.gen==='silo' || b.gen==='bin') continue;
  const k=byBuilding.get(bi);
  assert(k!==undefined && streetEntries.has(k), 'missing entrance on building '+bi);
  const i=city.interiors[k], lot=city.lots[b.lot];
  assert(hasStreetShell(city,i) && [...streetPlan(city,i).values()].some(p=>p.length), 'no glazing on '+bi);
  if (b.kind==='house' && ZONES[lot.zone].lot.models) {
    trailers++;
    decorate(b,lot,massesFor(b,city.seed,bi),new Rng(bi),details,undefined,new BuildingTrim(),bi);
    const trim = new THREE.Group();
    trimBox.buildTile(trim);
    const parts = trim.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    for (let n=0;n<parts.count;n++) {
      parts.getMatrixAt(n,matrix);
      const piece = new THREE.Box3().setFromBufferAttribute(parts.geometry.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(matrix);
      if (piece.min.y>2.5 || piece.max.y<.06) continue;
      assert(piece.max.x<=i.room.x0 || piece.min.x>=i.room.x1 ||
        piece.max.z<=i.room.y0 || piece.min.z>=i.room.y1,'exterior trim buried trailer floor '+bi);
    }
    parts.dispose();
    assert.equal(i.props.filter(p=>p.kind==='table').length,2,'missing trailer table '+bi);
    const galley=i.props.find(p=>p.kind==='counter')!.rect;
    assert(Math.max(galley.x1-galley.x0,galley.y1-galley.y0)<3.5);
    for (const kind of ['fridge','counter','couch','bed']) assert(i.props.some(p=>p.kind===kind),kind+' missing from '+bi);
    assert.equal(i.floors.length,0);
  }
  if (b.gen==='farmhouse') {
    houses++;
    assert(i.stairs && i.floors.length===1 && upperPlan(i.floors[0]).size);
  }
  if (b.gen==='barn') {
    barns++;
    assert.deepEqual(list.filter(d=>d.k===k).map(d=>d.sliding),[true]);
  }
  if (i.terminal) {
    assert.equal(massesFor(b,city.seed,bi).length,1);
    assert(b.h>=i.wallH && b.h<i.wallH+1);
    assert.equal(list.filter(d=>d.k===k && d.street).length,i.terminal.gates.length+i.terminal.arrivals.length);
  }
}
assert(trailers && houses && barns);
const gate=list.find(d=>d.sliding)!;
const updateGate=()=>leaves.update(1/60,gate.x,gate.y,w.time);
updateGate();
const pair=scene.children.find(o=>Math.hypot(o.position.x-gate.x,o.position.z-gate.y)<.3)!;
assert(pair && pair.children.length===2);
const shut=pair.children.map(p=>p.position.clone());
observer.doors.open(gate.id,1);
for(let frame=0;frame<70;frame++) updateGate();
pair.children.forEach((p,j)=>{
  const shift=p.position.clone().sub(shut[j]);
  assert(shift.dot(new THREE.Vector3(gate.ux,0,gate.uy))*(j?1:-1)>gate.half);
  assert(Math.abs(shift.x*gate.uy-shift.z*gate.ux)<1e-6);
});
console.log('Verified sliding pair and building inventory', {trailers,houses,barns});
