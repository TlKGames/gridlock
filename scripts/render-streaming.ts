import {streetGrades} from "../src/shared/world/streetGrades";
// Exercise the production far-terrain cache and mirror scheduler with the browser boundaries stubbed.
import { leaf } from '../src/client/render/doorStyle';
import { presets, cameraReport, adapterProblem, type CameraSession } from './camera-report';
import { summarizeCamera } from './camera-metrics';
import { DrivingFrames } from '../src/client/hud/drivingFrames';
import assert from 'node:assert/strict';
import './actor-visibility';
import * as THREE from 'three';
import { signalPosts } from '../src/shared/world/breakables';
import { CityMap, generateCity } from '../src/shared/world/city';
import { GroundAtlas } from '../src/client/render/groundAtlas';
import { loadStart, loadToward } from '../src/client/front/loadBar';
import { TitleOpening } from '../src/client/front/titleOpening';
import { menuFrameDue } from '../src/client/render/menuFrames';
import { cabinDepth } from '../src/client/render/cabinDepth';
import { FrameQueue } from '../src/client/render/frameQueue';
import { Stage } from '../src/client/render/scene';
import { withShrubBlooms, withShrubFoliage } from '../src/client/render/shrubLook';
import { warmShaders } from '../src/client/render/shaderWarm';
import { SnowTracks } from '../src/client/render/snowTracks';
import { Ground } from '../src/client/render/ground';
import { streetLift } from '../src/shared/world/pavement';
import { FarGround } from '../src/client/render/farGround';
import { mirrors, type MirrorKind } from '../src/client/render/mirrorView';

class TileWorker {
  static last: TileWorker;
  request?: { seed: number; suburbanLayout?:1|2; universe: string; i: number; j: number };
  onmessage?: (event: { data: Uint8ClampedArray | null }) => void;
  terminated = false;
  constructor() { TileWorker.last = this; }
  postMessage(request: typeof this.request) { this.request = request; }
  terminate() { this.terminated = true; }
}
Object.assign(globalThis, { Worker: TileWorker, OffscreenCanvas: class {},
  document: { createElement: () => ({ getContext: () => { throw Error('far tile read on main thread'); } }) } });
const scene = new THREE.Scene();
const ground = new FarGround(scene, new CityMap(generateCity(1337)),
  { capabilities: { getMaxAnisotropy: () => 1 } } as THREE.WebGLRenderer);
const finish = (steps: Generator<void>) => { for (const _ of steps) { /* consume the build */ } };
finish(ground.build(4, 2, 1, 10));
const worker = TileWorker.last;
assert.deepEqual(worker.request, { seed: 1337, suburbanLayout:2, landscape:{elevation:65,coast:100,river:100}, universe: 'bayhaven', i: 2, j: 1 });
assert.equal(ground.full, true);
const pixels = new Uint8ClampedArray(64 * 64 * 4).fill(255);
worker.onmessage!({ data: pixels });
ground.update(11, 1);
assert.ok(ground.has(4));
assert.equal(ground.full, false);
finish(ground.build(5, 3, 1, 12));
ground.drop(5); // A near tile finished before the worker replied.
worker.onmessage!({ data: pixels });
assert.equal(ground.has(5), false);
assert.equal(ground.size, 1);
ground.update(330, 0);
assert.equal(ground.size, 0);
finish(ground.build(6, 4, 1, 331));
worker.onmessage!({ data: null });
assert.equal(worker.terminated, true);
assert.equal(ground.full, false);

// A far tile at sidewalk height used to hide even a crosswalk a block ahead. In a flat city
// the painted surface must already cover any street (and stop at the quay) before update runs.
{
  const map = new CityMap(generateCity(1337)), cityScene = new THREE.Scene();
  let crossing = false;
  const ctx = { fillStyle: '', fillRect(_x: number, _y: number, w: number, h: number) {
    if (this.fillStyle === '#d1cfc9' && (Math.abs(w - 2.4) < 1e-5 || Math.abs(h - 2.4) < 1e-5)) crossing = true;
  } };
  const { lo, hiX, hiY } = map.shore;
  const canvas = { width: hiX - lo, height: hiY - lo, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const renderer = { capabilities: { getMaxAnisotropy: () => 1 } } as THREE.WebGLRenderer;
  const streets = new Ground(cityScene, map, renderer, canvas);
  assert.equal(streets.far, undefined);
  assert.ok(crossing, 'crosswalk stripes are included in the filtered citywide image');
  const base = cityScene.children.find(o => (o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>).material?.map?.image === canvas) as THREE.Mesh;
  assert.ok(base, 'resident street artwork before the first update');
  cityScene.updateMatrixWorld(true);
  const probe = new THREE.Raycaster();
  for (const seg of map.city.segs.filter(s => !s.bridge && !s.trail && !s.alley).slice(0, 80)) {
    const x = (seg.x0 + seg.x1) / 2, y = (seg.y0 + seg.y1) / 2;
    probe.set(new THREE.Vector3(x, 10, y), new THREE.Vector3(0, -1, 0));
    const hit = probe.intersectObject(base)[0];
    assert.ok(hit && hit.point.y < streetGrades(map).surface(x,y) + streetLift(map, x, y) + 0.005);
  }
  probe.set(new THREE.Vector3(map.shore.lo - 1, 10, map.shore.lo + 200), new THREE.Vector3(0, -1, 0));
  assert.equal(probe.intersectObject(base).length, 0, 'the artwork ends at the quay');
}

// A detailed tile completely replaces its part of the atlas. Exercise the partial edge cell,
// its neighbor, repeated promotion and eviction. A ray at the quay must never gain a second road.
{
  const atlas = new GroundAtlas(77, 293, 265), base = new THREE.Mesh(atlas);
  base.position.set(185, -0.13, 171);
  base.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const covered = (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, 1, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(base).length > 0;
  };
  assert.ok(!covered(76, 83) && covered(80, 83) && covered(129, 83));
  for (let n = 0; n < 3; n++) {
    atlas.setDetailed(1, 1, true);
    assert.ok(!covered(80, 83) && covered(129, 83) && covered(288, 260));
    atlas.setDetailed(1, 1, false);
    assert.ok(covered(80, 83));
  }
  const atlasUV = atlas.attributes.uv;
  assert.deepEqual([atlasUV.getX(0), atlasUV.getY(0), atlasUV.getX(atlasUV.count - 1), atlasUV.getY(atlasUV.count - 1)], [0, 1, 1, 0]);
}
for (const hz of [60, 120, 144]) {
  let rendered = 0;
  for (let n = 1; n <= hz * 4; n++) if (menuFrameDue(n * 1000 / hz, (n - 1) * 1000 / hz)) rendered++;
  assert.equal(rendered, 4 * 30);
}
console.log('Exclusive street tiles, shoreline UVs and menu render cadence passed.');

const car = new THREE.Group();
const fog = new THREE.Fog(0xffffff, 220, 890);
scene.fog = fog;
const glass = { rear: new THREE.Mesh(), left: new THREE.Mesh(), right: new THREE.Mesh() };
for (const kind of ['rear', 'left', 'right'] as const) {
  glass[kind].geometry = new THREE.BoxGeometry();
  glass[kind].material = mirrors.material(kind);
  car.add(glass[kind]);
}
const { mirrorReflections, setMirrorReflections } = await import('../src/client/game/mirrorSettings');
assert.equal(mirrorReflections(), false, 'reflections are off on a fresh device');
setMirrorReflections(true);
let time = 0;
Object.defineProperty(performance, 'now', { value: () => time });
for (const hz of [30, 60, 144]) for (const high of [false, true]) {
  const targets: THREE.Texture[] = [];
  const original = new THREE.WebGLRenderTarget();
  let target = original;
  const renderer = { shadowMap: { autoUpdate: true }, getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget) => { target = t; },
    render: () => { assert.equal(fog.far, 180); targets.push(target.texture); } } as unknown as THREE.WebGLRenderer;
  mirrors.draw(renderer, scene, high); // Leave the previous car.
  for (let frame = 0; frame < hz * 5; frame++) {
    time += 1000 / hz;
    mirrors.want(car, glass);
    mirrors.draw(renderer, scene, high);
    assert.equal(target, original);
    assert.ok(renderer.shadowMap.autoUpdate);
    assert.equal(fog.near, 220); assert.equal(fog.far, 890);
  }
  assert.ok(targets.length > 0);
  assert.ok(targets.length <= 5 * (high ? 48 : Math.min(20, hz / 2)) + 1);
  const order: MirrorKind[] = high ? ['rear', 'left', 'rear', 'right'] : ['rear'];
  targets.forEach((tex, i) => assert.equal(tex, mirrors.material(order[i % order.length]).map));
}
console.log('Far tile delivery, cancellation, eviction, worker failure and mirror cadence passed.');

// Both menus use this preference. Even a request queued before switching off must skip
// the draw. On returning to the seat, cloned glass materials must also lose the old image.
const saved = new Map<string, string>();
Object.assign(globalThis, { localStorage: { setItem: (key: string, value: string) => saved.set(key, value) } });
for (const k of ['rear', 'left', 'right'] as const) glass[k].material = mirrors.material(k).clone();
const unused = { shadowMap: {}, getRenderTarget: () => { throw Error('disabled mirror pass'); } } as unknown as THREE.WebGLRenderer;
mirrors.want(car, glass);
setMirrorReflections(false);
mirrors.draw(unused, scene, true);
for (const high of [false, true]) {
  mirrors.want(car, glass);
  mirrors.draw(unused, scene, high);
  for (const k of ['rear', 'left', 'right'] as const) assert.notEqual((glass[k].material as THREE.MeshBasicMaterial).map, mirrors.material(k).map);
}
assert.equal(saved.get('gridlock.mirrorReflections'), 'off');
setMirrorReflections(true);
assert.equal(mirrorReflections(), true);
mirrors.want(car, glass);
for (const k of ['rear', 'left', 'right'] as const) assert.equal((glass[k].material as THREE.MeshBasicMaterial).map, mirrors.material(k).map);

const { TileBatches } = await import('../src/client/render/tileBatches');
const batches = new TileBatches(), street = new THREE.Scene(), box = new THREE.BoxGeometry();
const east = batches.add(200, 0, 'solid', box), west = batches.add(-200, 0, 'solid', box);
batches.build(street);
const matrix = new THREE.Matrix4();
east.setMatrix(matrix.makeTranslation(200, 0, 0));
west.setMatrix(matrix.makeTranslation(-200, 0, 0));
batches.flush();
const cameraAt = (x: number) => {
  const c = new THREE.PerspectiveCamera(60, 1, 1, 100);
  c.position.set(x, 0, 20); c.lookAt(x, 0, 0); c.updateMatrixWorld();
  return c;
};
const front = cameraAt(200), rear = cameraAt(-200);
// Detail selection changes geometry while preserving culling and the current pose.
{
  const levels = new TileBatches(), view = new THREE.Scene();
  const fine = levels.add(200, 0, 'solid', box);
  const simple = levels.add(200, 0, 'solid', new THREE.BoxGeometry());
  levels.lod(200, 0, [fine], [simple]);
  levels.build(view);
  for (const slot of [fine, simple]) slot.setMatrix(matrix.makeTranslation(200, 0, 0));
  const counts = (x: number) => {
    levels.updateDetail(x, 12);
    levels.flush();
    levels.prepare(view, front, true, null);
    return view.children.map(m => m.visible ? (m as THREE.InstancedMesh).count : 0);
  };
  assert.deepEqual(counts(204), [1, 0]);
  assert.deepEqual(counts(324), [0, 1]);
  assert.deepEqual(counts(304), [0, 1], 'no flicker inside the transition band');
  fine.setVisible(false); simple.setVisible(false);
  assert.deepEqual(counts(204), [0, 0], 'a hidden prop stays hidden across an LOD switch');
  fine.setVisible(true); simple.setVisible(true);
  assert.deepEqual(counts(204), [1, 0]);
}
const shadow = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(rear.projectionMatrix, rear.matrixWorldInverse));
const visibleMeshes = () => street.children.filter(o => o.visible) as THREE.InstancedMesh[];
batches.prepare(street, front, true, shadow);
const head = visibleMeshes().find(o => !o.castShadow)!;
const caster = visibleMeshes().find(o => o.castShadow)!;
const drawGroup = new THREE.Group();
assert.equal(head.count, 1);
head.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 200);
assert.equal(caster.count, 0);
caster.onBeforeShadow(unused, street, front, rear, box, caster.material as THREE.Material, drawGroup);
assert.equal(caster.count, 1);
caster.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], -200);
caster.onAfterShadow(unused, street, front, rear, box, caster.material as THREE.Material, drawGroup);
assert.equal(caster.count, 0);
const version = head.instanceMatrix.version;
batches.prepare(street, rear, false, null);
assert.equal(head.visible, false);
assert.equal(caster.visible, false);
visibleMeshes()[0].getMatrixAt(0, matrix); assert.equal(matrix.elements[12], -200);
batches.prepare(street, front, true, null);
assert.equal(head.instanceMatrix.version, version, 'returning from a mirror reuses the main view');
east.setColor(new THREE.Color(0x123456));
east.setMatrix(matrix.makeTranslation(202, 1, 0));
batches.flush(); batches.prepare(street, front, true, null);
const actual = new THREE.Color();
head.getColorAt(0, actual); assert.equal(actual.getHex(), 0x123456);
head.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 202);
east.setVisible(false); batches.flush(); batches.prepare(street, front, true, null);
assert.equal(visibleMeshes().length, 0);
east.setVisible(true); batches.flush(); batches.prepare(street, front, true, null);
assert.equal(head.count, 1);
console.log('Mirror toggle, per-camera prop packing, offscreen shadows and live prop edits passed.');

// The signal lies in the driving camera's frustum but outside the overhead streaming rectangle.
const { SignalHeads } = await import('../src/client/render/signalHeads');
const { watchEyeLevel } = await import('../src/client/render/eyeLevel');
const signalCity = generateCity(1337), junction = signalCity.nodes.find(n => n.lights)!;
{
  const { addAtms } = await import('../src/client/render/atms');
  const { addPhoneKiosks } = await import('../src/client/render/booths');
  const { gangSpots } = await import('../src/shared/world/gangSpots');
  const booth = gangSpots(signalCity).booths[0];
  const levels = new TileBatches(), view = new THREE.Scene();
  addAtms(levels, [199, 201].map(wx => ({ id: wx, x: wx, y: 0, wx, wy: 0, dir: 0 })));
  if (booth) addPhoneKiosks(levels, [{ ...booth, x: 200, y: 0 }]);
  levels.build(view);
  const geometryCost = (eye: number) => {
    levels.updateDetail(eye, 0);
    levels.flush();
    levels.prepare(view, front, true, null);
    let draws = 0, triangles = 0;
    for (const mesh of view.children as THREE.InstancedMesh[]) {
      if (!mesh.visible || !mesh.count) continue;
      draws++;
      triangles += mesh.count * (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
    }
    return { draws, triangles };
  };
  const high = geometryCost(200), low = geometryCost(400);
  assert.ok(low.triangles > 0 && low.triangles < high.triangles / 3 && low.draws < high.draws);
  assert.deepEqual(geometryCost(200), high);
  console.log('Kiosk detail and return', { high, low });
}
const trafficScene = new THREE.Scene(), signalBatches = new TileBatches();
const signals = new SignalHeads(trafficScene, signalPosts(signalCity).filter(s => s.node === junction), signalBatches);
signalBatches.build(trafficScene);
const away = { x0: 0, x1: 1, y0: 0, y1: 1 }, signal = signals.signals[0], lens = signal.heads[0];
const approach = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
approach.position.set(lens.x + lens.fx * 550, 2, lens.y + lens.fy * 550);
approach.lookAt(lens.x, lens.z, lens.y); watchEyeLevel(approach);
const halos = trafficScene.children.find(o => (o as THREE.Mesh).material instanceof THREE.ShaderMaterial) as THREE.InstancedMesh;
// Retire the pole tiles entirely. The emissive points must survive independently.
for (const batch of signalBatches.built) batch.tile.visible = false;
const haloMaterial = halos.material as THREE.ShaderMaterial;
const readSignal = (time: number) => {
  signals.update(time, away, 1, 1); signalBatches.flush(); signalBatches.prepare(trafficScene, approach, true, null);
  for (let i = 0; i < halos.count; i++) {
    halos.getMatrixAt(i, matrix);
    if (Math.hypot(matrix.elements[12] - lens.x, matrix.elements[14] - lens.y) > 0.5) continue;
    const phase = halos.geometry.getAttribute('phase').getX(i);
    return haloMaterial.uniforms.colors.value[phase]?.getHex();
  }
};
const { lightState } = await import('../src/shared/world/traffic');
const colors = [0xff2d1c, 0xffa412, 0x1cffa6], phases = new Set<number>();
for (let t = 0; t < 22; t++) {
  const phase = lightState(junction, signal.axis, t); phases.add(phase);
  assert.equal(readSignal(t), colors[phase]);
}
assert.equal(phases.size, 3);
assert.ok(halos.visible && haloMaterial.uniforms.night.value === 1);
signals.update(0, away, 0.7, 0);
assert.equal(haloMaterial.uniforms.night.value, 0, 'daytime storms do not extend glow range');
signals.setDown(0, true); assert.equal(readSignal(0), undefined);
signals.setDown(0, false); assert.equal(readSignal(0), colors[lightState(junction, signal.axis, 0)]);
for (const batch of signalBatches.built) batch.tile.visible = true;
signalBatches.flush();
approach.position.set(lens.x, 50, lens.y); approach.lookAt(lens.x, 0, lens.y); watchEyeLevel(approach);
assert.ok(signals.update(0, { x0: lens.x - 1, x1: lens.x + 1, y0: lens.y - 1, y1: lens.y + 1 }, 1, 1).length > 0);
assert.equal(halos.visible, false);
console.log('Distant traffic signals follow all three phases, go dark when knocked down and retain overhead glows.');


const { modelContainers } = await import('../src/client/render/containerModels');
const yard = new THREE.Scene();
const stack = { kind: 'container' as const, rect: { x0: 10, x1: 14, y0: 18, y1: 26 }, h: 5.2, color: '#a8432f' };
const turned = { ...stack, h: 2.6, rect: { x0: 197, x1: 203, y0: 17, y1: 23 },
  obb: { cx: 200, cy: 20, ux: Math.SQRT1_2, uy: Math.SQRT1_2, hl: 3, hw: 1.2 } };
const paint = { role: 'paint', material: 'walls', geometry: box, color: new THREE.Color('white') };
const steel = { ...paint, role: 'fixed', material: 'bar', color: new THREE.Color('gray') };
assert.equal(modelContainers(yard, [stack], undefined), false, 'missing assets use the city fallback');
assert.equal(modelContainers(yard, [stack, turned], { parts: [paint, steel], anim: [] }), true);
yard.updateMatrixWorld(true);
assert.equal(yard.children.length, 2, 'two areas of the yard can change detail independently');
for (const [area, item] of [stack, turned].entries()) {
  const lod = yard.children[area] as THREE.LOD;
  const near = lod.levels[0].object, far = lod.levels[1].object as THREE.InstancedMesh;
  const detailed = near.children[0] as THREE.InstancedMesh;
  assert.equal(far.count, area === 0 ? 2 : 1);
  assert.equal(far.geometry.index!.count / 3, 12, 'one box per distant tier');
  assert.equal(detailed.instanceMatrix, far.instanceMatrix);
  assert.equal(detailed.instanceColor, far.instanceColor);
  assert.equal((near.children[1] as THREE.InstancedMesh).instanceColor, null, 'hardware keeps its own material color');
  assert.ok([far, ...near.children].every(o => o.castShadow && o.receiveShadow));
  for (let i = 0; i < far.count; i++) {
    far.getMatrixAt(i, matrix);
    matrix.premultiply(far.matrixWorld);
    const center = new THREE.Vector3().setFromMatrixPosition(matrix);
    assert.ok(center.distanceTo(new THREE.Vector3((item.rect.x0 + item.rect.x1) / 2,
      i * item.h / far.count, (item.rect.y0 + item.rect.y1) / 2)) < 0.00001);
    const axis = new THREE.Vector3(1, 0, 0).transformDirection(matrix);
    const expected = area === 0 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(Math.SQRT1_2, 0, Math.SQRT1_2);
    assert.ok(Math.abs(axis.dot(expected)) > .99999, 'the long axis follows the obstacle, including turned stacks');
  }
  const distance = lod.levels[1].distance;
  for (const [range, level] of [[0, 0], [distance + 1, 1], [distance - 2, 1], [0, 0]]) {
    front.position.copy(lod.position); front.position.x += range; front.updateMatrixWorld();
    lod.update(front);
    assert.equal(lod.getCurrentLevel(), level);
    assert.equal(near.visible, level === 0);
    assert.equal(far.visible, level === 1);
  }
}
console.log('Container detail, rotated stacks, tier colors, shadows and distance transitions passed.');

const { StorefrontBatch } = await import('../src/client/render/storefrontBatch');
const { buildingAt } = await import('../src/client/render/buildingPicking');
const shops = new THREE.Scene(), signs = new StorefrontBatch(box, new THREE.MeshLambertMaterial());
signs.add(101, '#ffffff', 4, 1, 10, 1, 2, 1, 0, 7);
signs.add(102, '#bb4411', 8, 1, 10, 1, 2, 1);
signs.add(103, '#ffffff', 12, 1, 10, 1, 2, 1, Math.PI / 2, 9);
signs.add(104, '#ffffff', 500, 1, 10, 1, 2, 1, 0, 11);
const [block, distantBlock] = signs.build(shops);
shops.updateMatrixWorld(true);
assert.equal(shops.children.length, 2);
const pickShop = (x: number) => buildingAt(new THREE.Raycaster(new THREE.Vector3(x, 1, 15), new THREE.Vector3(0, 0, -1)), shops);
assert.equal(pickShop(4), 101);
const distantVersion = distantBlock.instanceMatrix.version;
const shopOwners = new Map([[7, 'Buyer']]);
signs.setOwners(shopOwners);
assert.equal(block.count, 2); assert.equal(pickShop(4), undefined);
assert.equal(pickShop(8), 102); assert.equal(pickShop(12), 103);
block.getColorAt(0, actual); assert.equal(actual.getHex(), 0xbb4411);
assert.equal(distantBlock.instanceMatrix.version, distantVersion);
const shopVersion = block.instanceMatrix.version;
signs.setOwners(shopOwners);
assert.equal(block.instanceMatrix.version, shopVersion, 'repeated ownership snapshots leave buffers alone');
shopOwners.set(11, 'Buyer');
signs.setOwners(shopOwners);
assert.equal(distantBlock.count, 0); assert.equal(pickShop(500), undefined);
signs.setOwners(new Map());
assert.equal(block.count, 3); assert.equal(pickShop(4), 101); assert.equal(pickShop(500), 104);
block.visible = false; assert.equal(pickShop(4), undefined);
console.log('Storefront batches preserve lot picking, colors and sale-board removal and restoration.');

const { BuildingTrim } = await import('../src/client/render/buildingTrim');
const { Batch, UNIT } = await import('../src/client/render/instancing');
const { setHidden } = await import('../src/client/render/hideable');
const trim = new BuildingTrim(), trimScene = new THREE.Scene();
const unit = new Batch(UNIT.box(), new THREE.MeshLambertMaterial());
const layers = { box: unit, flat: unit, cyl: unit, glass: unit, gable: unit };
for (const [x, owner] of [[0, 701], [10, 702]]) {
  const { near, far } = trim.forBuilding({ x0: x, x1: x + 8, y0: 0, y1: 12 }, layers, owner, owner);
  near.box.add(x, 0, 8, 2, 2, 2, '#ff0000');
  near.flat.add(x, 2, 8, 2, 0.2, 2, '#eeeeee');
  far.box.add(x, 0, 8, 2, 2.1, 2, '#ff0000');
}
trim.build(trimScene);
trimScene.updateMatrixWorld(true);
const [fineTrim, coarseTrim] = trimScene.children, driver = new THREE.PerspectiveCamera();
const trimAt = (x: number) => buildingAt(new THREE.Raycaster(new THREE.Vector3(x, 1, 20), new THREE.Vector3(0, 0, -1)), trimScene);
const checkTrim = (x: number, height: number, fine: boolean, overhead = false) => {
  driver.position.set(x, height, 8); driver.rotation.x = overhead ? -Math.PI / 2 : 0;
  trim.update(driver);
  assert.equal(fineTrim.visible, fine); assert.equal(coarseTrim.visible, !fine);
};
checkTrim(0, 1, true); assert.equal(trimAt(0), 701);
checkTrim(150, 1, false); assert.equal(trimAt(10), 702);
setHidden(701, true); assert.equal(trimAt(0), undefined);
checkTrim(0, 1, true); assert.equal(trimAt(0), undefined); assert.equal(trimAt(10), 702);
setHidden(701, false); assert.equal(trimAt(0), 701);
checkTrim(150, 1, false);
driver.zoom = 2; checkTrim(150, 1, true);
driver.zoom = 1; checkTrim(150, 1, false);
checkTrim(150, 35, true);
checkTrim(800, 40, true, true);
checkTrim(800, 1, false); assert.equal(trimAt(0), 701);
// Two roofs either side of the old 160 m edge share both levels. The next
// facade tile remains independent, including cutaways at the far edge.
{
  const tiles = new BuildingTrim(), town = new THREE.Scene();
  for (const x of [150, 225, 245]) {
    const levels = tiles.forBuilding({ x0: x, x1: x+6, y0: 0, y1: 12 }, layers, x, x);
    for (const level of [levels.near, levels.far]) level.box.add(x, 0, 8, 2, 2, 2, '#ffffff');
  }
  tiles.build(town);
  town.updateMatrixWorld(true);
  assert.deepEqual(town.children.map(g => (g.children[0] as THREE.InstancedMesh).count), [2, 2, 1, 1]);
  const pick = (x: number) => buildingAt(new THREE.Raycaster(new THREE.Vector3(x, 1, 20), new THREE.Vector3(0, 0, -1)), town);
  driver.position.set(300, 1, 8);
  tiles.update(driver);
  assert.equal(town.children[0].visible, true, 'eastern footprint still in detail range');
  assert.equal(pick(225), 225);
  setHidden(225, true);
  assert.equal(pick(225), undefined);
  assert.equal(pick(150), 150);
  assert.equal(pick(245), 245);
  setHidden(225, false);
  assert.equal(pick(225), 225);
}
console.log('Roof and canopy levels preserve nearby detail, aerial views, lot picking and walk-in cutaways.');

const { instancedLevels } = await import('../src/client/render/instancedLevels');
const { ownInstance } = await import('../src/client/render/hideable');
const snowNear = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial(), 2);
for (const [i, x] of [300, 380].entries()) {
  matrix.makeTranslation(x, 2, 50);
  snowNear.setMatrixAt(i, matrix);
  ownInstance(810 + i, snowNear, i, matrix);
}
snowNear.castShadow = snowNear.receiveShadow = true;
snowNear.computeBoundingSphere();
const snowLod = instancedLevels(snowNear, new THREE.IcosahedronGeometry(0.5));
snowLod.updateMatrixWorld(true);
const snowFar = snowLod.levels[1].object as THREE.InstancedMesh;
assert.ok(snowFar.castShadow && snowFar.receiveShadow);
assert.equal(snowFar.count, 2);
assert.equal(snowFar.instanceMatrix, snowNear.instanceMatrix);
const switchAt = snowLod.levels[1].distance;
for (const [distance, fine] of [[0, true], [switchAt + 1, false], [switchAt - 2, false], [switchAt - 10, true]] as const) {
  driver.position.copy(snowLod.position);
  driver.position.z += distance;
  driver.updateMatrixWorld();
  snowLod.update(driver);
  assert.equal(snowNear.visible, fine);
  assert.equal(snowFar.visible, !fine);
}
setHidden(811, true);
snowFar.getMatrixAt(1, matrix);
assert.equal(matrix.determinant(), 0);
setHidden(811, false);
for (const mesh of [snowNear, snowFar]) {
  mesh.getMatrixAt(1, matrix);
  assert.deepEqual(matrix.premultiply(mesh.matrixWorld).elements, new THREE.Matrix4().makeTranslation(380, 2, 50).elements);
}
console.log('Snowman batches share placement, cutaways and shadows and switch detail with hysteresis.');

const { buildParkBenches } = await import('../src/client/render/parkBenches');
const { cullDetail } = await import('../src/client/render/detailReach');
const park = new THREE.Scene();
const placed = [{ kind: 'bench' as const, x: 75, y: 12, angle: Math.PI / 2 }];
const benchModel = { anim: [], parts: [{ geometry: box, role: 'fixed', material: 'wood', color: new THREE.Color(0x996633) }] };
assert.equal(buildParkBenches(park, placed, id => id === 'bench' ? benchModel : undefined), false);
assert.equal(park.children.length, 0);
assert.ok(buildParkBenches(park, placed, () => benchModel));
park.updateMatrixWorld(true);
const benchLod = park.children[0] as THREE.LOD;
const benchEye = new THREE.PerspectiveCamera();
for (const [distance, level] of [[0, 0], [130, 1], [170, 2], [145, 2], [125, 1], [264, 2], [350, 2], [0, 0]] as const) {
  benchEye.position.set(75 + distance, 1, 12);
  benchEye.lookAt(75 + distance, 1, 0);
  benchEye.updateMatrixWorld();
  watchEyeLevel(benchEye);
  cullDetail(benchEye.position);
  benchLod.update(benchEye);
  assert.ok(benchLod.visible, 'the cheap silhouette survives the small-detail cutoff');
  assert.equal(benchLod.getCurrentLevel(), level);
  const chosen = benchLod.levels[level].object as THREE.InstancedMesh;
  chosen.getMatrixAt(0, matrix);
  const expected = new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(75, 0, 12);
  assert.ok(matrix.premultiply(chosen.matrixWorld).elements.every((v, i) => Math.abs(v - expected.elements[i]) < 1e-6));
  assert.ok(chosen.castShadow && chosen.receiveShadow);
}
console.log('Park bench levels retain the seat transform, shadow flags, distant silhouettes and missing-model fallback.');

const { trafficBodies, trafficViews, showTrafficWheels } = await import('../src/client/render/trafficWheels');
const { hubbed } = await import('../src/client/render/wheelSpin');
const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
const { box: dressBox, dressGeometry, dressOf, piecesOf } = await import('../src/client/render/pedDress');
const { PEDS } = await import('../src/shared/packs');
const { repaint } = await import('../src/client/render/vehiclePaint');
for (let arch = 0; arch < PEDS.length; arch++) {
  const parts = piecesOf(dressOf(100 + arch, arch, null));
  for (const slot of [...Object.values(parts), parts.body.concat(parts.head)]) {
    if (!slot.length) continue;
    const reference = mergeGeometries(slot.map(([piece, shade]) => dressBox(piece, 1.55, shade)))!;
    const direct = dressGeometry(slot, 1.55);
    assert.equal(direct.index, null);
    for (const name of Object.keys(reference.attributes))
      assert.deepEqual(direct.attributes[name].array, reference.attributes[name].array, PEDS[arch].id + ' ' + name);
  }
}
const wheelParts = [-0.75, 0.75].map(z => new THREE.CylinderGeometry(0.4, 0.4, 0.2, 32)
  .rotateX(Math.PI / 2).translate(1, 0.4, z));
const axle = hubbed(mergeGeometries(wheelParts)!, [1, 0.4, 0]);
const shell = new THREE.BoxGeometry(3, 1, 1.5);
shell.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(shell.attributes.position.count * 3).fill(1), 3));
for (const original of [shell, shell.toNonIndexed()]) {
  const bodies = trafficBodies(original, axle);
  const ranges = [{ start: 1, count: 3 }, { start: 8, count: 2 }];
  const shade = new THREE.Color('#2468ac');
  const colored = repaint(original, ranges, shade);
  const views = trafficViews(colored, repaint(bodies.far, ranges, shade));
  const rebuilt = trafficBodies(colored, axle);
  for (const key of ['near', 'far'] as const) {
    assert.equal(views[key].attributes.position, bodies[key].attributes.position);
    assert.equal(views[key].index, bodies[key].index);
    assert.deepEqual(views[key].drawRange, rebuilt[key].drawRange);
    assert.deepEqual(views[key].attributes.color.array, rebuilt[key].attributes.color.array);
  }
  assert.equal(views.near.attributes.color, views.far.attributes.color);
  assert.equal(colored.attributes.color.getX(8), Math.fround(shade.r));
  assert.equal(colored.attributes.color.getX(4), 1);
  assert.equal(original.attributes.color.getX(8), 1);
  const detailedCount = original.index?.count ?? original.attributes.position.count;
  assert.equal(bodies.near.drawRange.count, detailedCount);
  assert.equal(bodies.near.attributes.position, bodies.far.attributes.position);
  assert.equal(bodies.near.index, bodies.far.index);
  const farCount = bodies.far.index?.count ?? bodies.far.attributes.position.count;
  assert.ok(farCount > detailedCount && farCount < detailedCount + axle.index!.count);
  const body = new THREE.Mesh(original), wheels = new THREE.Mesh(axle), detail = { bodies, wheels };
  const here = new THREE.Vector3(160, 0, 200);
  const atDistance = (d: number, fine: boolean, keep = false) => {
    driver.position.copy(here); driver.position.z += d;
    showTrafficWheels(body, detail, here, driver, keep);
    assert.equal(wheels.visible, fine); assert.equal(body.geometry, fine ? bodies.near : bodies.far);
  };
  driver.zoom = 1; atDistance(105, true); atDistance(115, false); atDistance(100, false);
  atDistance(90, true); atDistance(240, true, true); atDistance(240, false);
  driver.zoom = 3; atDistance(240, true);
  showTrafficWheels(body, detail, here, null, false);
  assert.ok(wheels.visible);
}
console.log('Distant traffic shares body buffers, reduces wheel triangles and keeps detail through zooms and boundary crossings.');

// One rigid bone per limb must put every vertex where the original joint would draw it, even
// under a moved, non-uniformly scaled body. The held prop keeps following the hand in either view.
{
  const { standingBody, showPedestrianBody } = await import('../src/client/render/pedestrianBody');
  const body = new THREE.Group(), mat = new THREE.MeshLambertMaterial();
  body.position.set(700, 1, 250); body.scale.set(1.2, 1.5, 1.2); body.rotation.y = -0.8;
  const upper = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.3, 0.2), mat);
  const lower = new THREE.Mesh(upper.geometry, mat), held = new THREE.Object3D();
  body.add(upper); upper.position.set(0, 1, 0.4); upper.add(lower); lower.position.y = -0.3; lower.add(held);
  const parts = [upper, lower];
  const proxy = new THREE.Mesh(standingBody(body, parts), mat); body.add(proxy);
  const detail: import('../src/client/render/pedestrianBody').PedestrianBody = { proxy, parts, far: true };
  const camera = new THREE.PerspectiveCamera();
  const at = (d: number) => { camera.position.copy(body.position); camera.position.z += d; showPedestrianBody(detail, body.position, camera); };
  at(50); assert.equal(detail.skin, undefined);
  at(125); const skin = detail.skin as THREE.SkinnedMesh | undefined; assert.ok(skin?.visible);
  assert.equal(skin.geometry, proxy.geometry);
  for (const step of [-0.6, 0.3, 1.1]) {
    body.rotation.y += 0.2; upper.rotation.z = step; lower.rotation.x = step * 0.7;
    body.updateMatrixWorld(true);
    let i = 0;
    for (const part of parts) {
      assert.equal(part.layers.isEnabled(0), false);
      for (let j = 0; j < part.geometry.attributes.position.count; j++, i++) {
        const old = part.getVertexPosition(j, new THREE.Vector3()).applyMatrix4(part.matrixWorld);
        const actual = skin.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skin.matrixWorld);
        assert.ok(actual.distanceTo(old) < 1e-5, 'distant animated vertex moved off the original limb');
      }
    }
    assert.ok(held.layers.isEnabled(0) && skin.visible);
  }
  at(102); assert.ok(skin.visible);
  at(90); assert.equal(skin.visible, false); assert.ok(parts.every(p => p.layers.isEnabled(0)));
  at(105); assert.equal(skin.visible, false);
  camera.zoom = 3; at(220); assert.equal(skin.visible, false);
  camera.zoom = 1; at(220); assert.ok(skin.visible);
  showPedestrianBody(detail, body.position, null); assert.equal(skin.visible, false);
  detail.far = false; at(220); assert.equal(skin.visible, false);
}
console.log('Distant pedestrians preserve articulated poses, held props and detail through zooms and camera changes.');

{
  const { holidayDecorations } = await import('../src/client/render/holidayLights');
  const { HolidayLightGeometry } = await import('../src/client/render/holidayLightGeometry');
  const { massesFor } = await import('../src/shared/world/massing');
  const city = generateCity(1337), { wire } = holidayDecorations(city, new Map());
  assert.ok(wire.length > 0 && wire.length % 2 === 0);
  const {reliefOf}=await import('../src/shared/world/districtRelief');
  const field=reliefOf(city)!;
  const attached = (bulb: typeof wire[number], bi: number) => massesFor(city.buildings[bi], city.seed, bi).some(({ r, base, h }) =>
    bulb.z >= base+field.height(bulb.x,bulb.y) && bulb.z <= h+field.height(bulb.x,bulb.y) && (
      (bulb.y >= r.y0 && bulb.y <= r.y1 && Math.min(Math.abs(bulb.x - r.x0), Math.abs(bulb.x - r.x1)) < 0.001)
      || (bulb.x >= r.x0 && bulb.x <= r.x1 && Math.min(Math.abs(bulb.y - r.y0), Math.abs(bulb.y - r.y1)) < 0.001)));
  for (let i = 0; i < wire.length;) {
    const start = wire[i];
    assert.ok(attached(start, start.owner));
    const first = i;
    do { i += 2; } while (i < wire.length && wire[i - 1] === wire[i]);
    const end = wire[i - 1];
    assert.ok(end.other !== undefined && end.other !== start.owner && attached(end, end.other));
    for(const b of wire.slice(first+1,i-1)){
      const t=Math.hypot(b.x-start.x,b.y-start.y)/Math.hypot(end.x-start.x,end.y-start.y);
      assert.ok(b.z<start.z+t*(end.z-start.z),'wire sags below the chord between its hooks');
    }
  }

  const bulb = { ...wire[0], x: 0, y: -12, z: 0, owner: 5, other: 8 };
  const points = new HolidayLightGeometry([bulb, { ...bulb, x: 1000, owner: -1, other: undefined }]);
  const cable = new HolidayLightGeometry([bulb, { ...bulb, x: 3 }], 2);
  const eye = new THREE.PerspectiveCamera(55, 1, 0.1, 100), world = new THREE.Matrix4();
  function check(x: number, hidden: number[], bulbs: number, ends: number): void {
    eye.position.x = x;
    eye.updateMatrixWorld();
    points.select(eye, world, new Set(hidden));
    cable.select(eye, world, new Set(hidden));
    assert.equal(points.drawRange.count, bulbs);
    assert.equal(cable.drawRange.count, ends);
    if (bulbs) assert.equal(points.getAttribute('position').getX(points.index!.getX(0)), x);
  }
  check(0, [], 1, 2);
  const version = points.index!.version;
  check(0, [], 1, 2); assert.equal(points.index!.version, version);
  check(0, [5, 8], 0, 0); check(0, [8], 0, 0); check(0, [5], 0, 0);
  check(1000, [], 1, 0); check(0, [], 1, 2);
  console.log('Holiday wires attach to two real walls; either cutaway hides the span and each camera selects its visible light tiles.');
}

// Feed the opening completed frames on a synthetic clock so a busy CI renderer can't mask a
// regression by taking the timeout path on every run.
{
  const progress: string[] = [];
  const bar = { style: { setProperty: (_key: string, value: string) => progress.push(value) } };
  const page = Object.assign(new EventTarget(), { hidden: false, getElementById: () => bar });
  Object.assign(globalThis, { document: page, window: { setTimeout } });
  const classes = new Set<string>();
  const front = { inert: true, classList: { add: (s: string) => classes.add(s), remove: (s: string) => classes.delete(s) } };
  const menu = { paused: false };
  const opening = new TitleOpening(front as unknown as HTMLElement, menu);
  assert.ok(menu.paused && classes.has('fr-warming'));
  for (let t = 0; t <= 280; t += 40) opening.presented(t);
  assert.ok(front.inert && !classes.has('fr-warming'));
  for (let t = 550; t <= 830; t += 40) opening.presented(t);
  assert.ok(front.inert, 'a single hitch restarts the quiet interval');
  page.hidden = true;
  page.dispatchEvent(new Event('visibilitychange'));
  opening.presented(1200);
  page.hidden = false;
  page.dispatchEvent(new Event('visibilitychange'));
  for (let t = 1500; t <= 1780; t += 40) opening.presented(t);
  assert.ok(front.inert, 'time spent in another tab does not count');
  opening.presented(1800);
  assert.ok(opening.finished && !menu.paused);
  opening.reveal('timeout');
  assert.deepEqual(performance.getEntriesByName('front:reveal').map(mark => (mark as PerformanceMark).detail), ['steady']);
  assert.ok(!opening.needsPresentation && !classes.has('fr-fallback'));

  // Keep controls available on a slow device, even before the first city frame.
  const restart = () => {
    front.inert = true;
    classes.clear();
    return new TitleOpening(front as unknown as HTMLElement, menu);
  };
  const late = restart();
  let warmups = 0;
  late.onReveal = () => warmups++;
  late.reveal('timeout');
  assert.equal(warmups, 0);
  late.cityDrawn();
  assert.equal(warmups, 1);
  assert.ok(late.finished && !menu.paused && classes.has('fr-fallback') && !classes.has('fr-warming'));
  assert.ok(late.needsPresentation);
  progress.length = 0;
  const join = loadStart(0.08);
  loadToward(0.99);
  late.presented(12500, false);
  join(0.35);
  join(0.85);
  const retry = loadStart(0.08);
  join(1);
  retry(0.35);
  assert.deepEqual(progress, ['0.080', '0.350', '0.850', '0.080', '0.350']);
  assert.ok(classes.has('fr-fallback'), 'a completed frame during the black dip is still covered');
  page.hidden = true;
  late.presented(13000, true);
  assert.ok(classes.has('fr-fallback'));
  page.hidden = false;
  late.presented(13500, true);
  assert.ok(!classes.has('fr-fallback') && !late.needsPresentation && !menu.paused);
  late.reveal('error');
  assert.equal(warmups, 1);
  assert.ok(classes.has('fr-fallback') && !late.needsPresentation, 'loss after reveal restores the artwork');
  assert.deepEqual(performance.getEntriesByName('front:reveal').map(mark => (mark as PerformanceMark).detail), ['steady', 'timeout']);

  const slow = restart();
  slow.presented(10000, true);
  slow.reveal('timeout');
  assert.ok(!slow.needsPresentation && !classes.has('fr-fallback'), 'keep an already visible city');
  const failed = restart();
  failed.reveal('error');
  assert.ok(failed.finished && !menu.paused && classes.has('fr-fallback') && !failed.needsPresentation);
  const joined = restart();
  joined.reveal('join');
  assert.ok(joined.finished && !classes.has('fr-fallback') && !joined.needsPresentation);
  console.log('The title waits for steady foreground frames and enables navigation exactly once.');
}

// Guard the actual Sellow photo capture, retry and tile-pinning paths.
await import('./sellow-photo-lots');

{
  const sample = { ms: 5, interval: 10, gpu: null, streaming: false, shaders: 0, groundMs: 1, shaderMs: 0, calls: 1, tris: 3 };
  const frames = [...Array.from({ length: 118 }, () => sample), { ...sample, interval: 40, streaming: true },
    { ...sample, interval: 80, streaming: true, shaders: 1, gpu: 30 }];
  const report = summarizeCamera({ switched: { ...sample, interval: 500 }, frames });
  assert.equal(report.moving.intervalMs?.slowest1Mean, 60);
  assert.equal(report.steady.intervalMs?.n, 118);
  assert.equal(report.streaming.intervalMs?.n, 2);
  assert.equal(report.shader.gpuMs?.n, 1);
  assert.equal(report.both, 1);
  assert.equal(report.steady.gpuMs, null);
  assert.equal(report.streaming.intervalMs?.slowest1Mean, null);
}

{
  const drive = new DrivingFrames();
  drive.frame(0, 'top');
  drive.frame(16, 'first');
  drive.frame(80, 'chase');
  drive.frame(120, 'chase');
  drive.frame(140, 'chase');
  drive.frame(150);
  drive.frame(5000, 'first');
  for (let i = 1; i <= 260; i++) drive.frame(5000 + i * 10, 'first');
  assert.deepEqual(drive.lines(), [
    'Driving p95  top 16.0 ms (1) · first 10.0 ms (256) · chase 20.0 ms (1)',
    'Slowest 1% mean  first 10.0 ms',
    'Last switch  first → chase 40.0 ms · worst 64.0 ms in 2',
  ]);
}

{
  const drive = new DrivingFrames();
  drive.frame(0, 'top', false);
  drive.frame(500, 'top');
  for (let i = 1; i <= 100; i++) drive.frame(500 + i * 10, 'top');
  drive.frame(1580, 'top');
  assert.deepEqual(drive.lines(), ['Driving p95  top 10.0 ms (101)', 'Slowest 1% mean  top 45.0 ms']);
}

// Repeated parts of a swinging door share a draw, without losing faces or casting glass shadows.
for (const [look, pieces, draws] of [
  ['glass', 7, 3], ['timber', 7, 3], ['panel', 7, 3], ['steel', 3, 3], ['batwing', 13, 2],
] as const) {
  const door = leaf(look, 1, 2.4, '#857465');
  const meshes = door.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
  assert.equal(meshes.length, draws, look);
  assert.equal(meshes.reduce((n, m) => n + m.geometry.index!.count, 0), pieces * 36, look);
  assert.equal(meshes.filter(m => m.material.transparent).length, look === 'glass' ? 1 : 0);
  for (const m of meshes) assert.equal(m.castShadow, !m.material.transparent);
  const bounds = new THREE.Box3().setFromObject(door);
  assert.ok(Math.abs(bounds.min.x) < 1e-6 && Math.abs(bounds.max.x - 0.988) < 1e-6, look);
}

{
  // Synthetic timings verify reporting only. No renderer is required.
  const frame = { ms: 3, interval: 12, gpu: 6, streaming: false, shaders: 0, groundMs: 1, shaderMs: 0, calls: 12, tris: 60 };
  const sessions: CameraSession[] = presets.map(quality => {
    const passes: CameraSession['passes'] = {};
    for (const hour of [12,22]) for (const view of ['top','chase','first']) for (const run of [1,2,3]) {
      const frames = Array.from({ length: 120 }, (_, i) => ({ ...frame, streaming: i < 5, shaders: i === 4 ? 1 : 0,
        interval: i === 0 && run === 1 ? 120 : 12 }));
      passes[[quality,run,hour,view].join('-')] = { switched: { ...frame, interval: 400 }, frames };
    }
    return { renderer: 'ANGLE (NVIDIA GeForce)', software: false, timer: true, unmasked: true, width: 1024, height: 768,
      browser: 'fixture', passes };
  });
  const report = cameraReport(sessions, 120);
  assert.deepEqual(report.issues, []);
  assert.equal(report.switches, 54);
  assert.equal(report.timedSwitches, 54);
  assert.equal(report.moving, 6480);
  assert.equal(report.timed, 6480);
  assert.equal(report.pooled.length, 18);
  const row = report.pooled[0];
  assert.equal(row.first.intervalMs!.slowest1Mean, 66);
  assert.equal(row.repeats.moving.intervalMs!.n, 240);
  assert.equal(row.repeats.moving.intervalMs!.max, 12);
  assert.equal(row.repeats.steady.intervalMs!.n, 230);
  assert.equal(row.repeats.both, 2);
  assert.equal(row.repeats.shader.intervalMs!.slowest1Mean, null);
  const pass = sessions[0].passes['low-1-12-top'];
  pass.switched.gpu = null;
  for (const [i, value] of [NaN, -1, 0, null].entries()) pass.frames[i].gpu = value;
  const partial = cameraReport(sessions, 120);
  assert.equal(partial.timed, 6476);
  assert.equal(partial.timedSwitches, 53);
  assert.equal(partial.groups['low-1-12-top'].moving.gpuMs!.n, 116);
  assert(partial.issues.length);
  assert(adapterProblem('ANGLE (SwiftShader Device)', true, true));
  assert(adapterProblem('WebKit WebGL', true, true));
  assert(adapterProblem('NVIDIA GeForce', false, true));
  assert(adapterProblem('NVIDIA GeForce', true, false));
  sessions[2].renderer = 'Intel UHD Graphics';
  assert(cameraReport(sessions, 120).issues.includes('Adapter changed between presets'));
  sessions[0].passes['unexpected'] = pass;
  delete sessions[0].passes['low-1-12-top'];
  assert.throws(() => cameraReport(sessions, 120), /Invalid pass/);
  console.log('Camera matrix validates complete passes, repeat tails, adapters and GPU query coverage.');
}

// Never block on the GPU. Leave a second frame in flight, and release all fences on exit.
{
  let status = 1, issued = 0, flushes = 0;
  const deleted: number[] = [];
  const gl = {
    TIMEOUT_EXPIRED: 1, WAIT_FAILED: 2, isContextLost: () => false,
    flush() { flushes++; }, fenceSync: () => ++issued,
    clientWaitSync(_sync: number, flags: number, timeout: number) {
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return status;
    },
    deleteSync(sync: number) { deleted.push(sync); },
  };
  const queue = new FrameQueue(gl as unknown as WebGL2RenderingContext);
  queue.submitted();
  assert.ok(queue.available());
  queue.submitted();
  assert.equal(queue.available(), false);
  assert.equal(queue.available(), false);
  assert.equal(flushes, 1, 'do not flush on every retry');
  status = 3;
  assert.ok(queue.available());
  assert.deepEqual(deleted, [1, 2]);
  queue.submitted();
  queue.submitted();
  status = gl.WAIT_FAILED;
  assert.ok(queue.available());
  queue.submitted();
  queue.dispose();
  assert.deepEqual(deleted, [1, 2, 3, 4]);
  assert.equal(issued, 4, 'stop inserting fences on drivers that cannot poll them');
  const active = new FrameQueue(gl as unknown as WebGL2RenderingContext);
  active.submitted();
  active.dispose();
  active.dispose();
  assert.deepEqual(deleted, [1, 2, 3, 4, 5]);
  const fallback = new FrameQueue({} as WebGLRenderingContext);
  fallback.submitted();
  assert.ok(fallback.available());
  console.log('PASS bounded graphics queue, nonblocking polls and failure cleanup');
}

// A steady renderer stops submitting fences. A long frame must rearm the guard.
{
  let count = 0, freed = 0, delayed = false;
  const queue = new FrameQueue({
    TIMEOUT_EXPIRED: 1, WAIT_FAILED: 2, isContextLost: () => false,
    fenceSync: () => ++count, clientWaitSync: () => delayed ? 1 : 3,
    deleteSync: () => freed++, flush() {},
  } as unknown as WebGL2RenderingContext);
  for (let i = 0; i < 120; i++) {
    assert.ok(queue.available(0.016));
    queue.submitted();
  }
  assert.equal(count, 8);
  assert.equal(freed, count);
  delayed = true;
  assert.ok(queue.available(0.06));
  queue.submitted();
  assert.ok(queue.available(0.016));
  queue.submitted();
  assert.equal(queue.available(0.016), false);
  // Simulate a stalled driver without sleeping through the recovery timeout.
  Object.assign(queue, { blockedSince: performance.now() - 5100 });
  assert.ok(queue.available(0.016));
  queue.submitted();
  assert.equal(count, 11);
  assert.equal(queue.available(0.016), false);
  delayed = false;
  assert.ok(queue.available(0.016));
  queue.dispose();
  assert.equal(freed, count);
  console.log('PASS steady frames retire fences and long frames restore backpressure');
}

// Low chase step 73 used to request separate leaf and blossom programs.
// A shared program key is only safe when both shader sources match.
{
  function sample(material: THREE.Material) {
    const shader = { ...THREE.ShaderLib.lambert, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    return { key: material.customProgramCacheKey(), shader };
  }
  const lambert = () => new THREE.MeshLambertMaterial();
  const leaves = sample(withShrubFoliage(lambert(), 'evergreen'));
  const blooms = sample(withShrubBlooms(lambert(), 'hydrangea'));
  assert.notEqual(leaves.key, blooms.key);
  for (const [a, b, flag] of [
    [leaves, sample(withShrubFoliage(lambert(), 'deciduous')), 'uDeciduous'],
    [blooms, sample(withShrubBlooms(lambert(), 'azalea')), 'uAzalea'],
  ] as const) {
    assert.equal(a.key, b.key);
    assert.equal(a.shader.vertexShader, b.shader.vertexShader);
    assert.equal(a.shader.fragmentShader, b.shader.fragmentShader);
    assert.equal(a.shader.uniforms[flag].value, false);
    assert.equal(b.shader.uniforms[flag].value, true);
  }
  console.log('PASS distinct shrub seasons share identical leaf and bloom program sources');
}

// Exercise the real preset switch, including offscreen objects and shadow type
// changes on the return from Medium to High.
{
  const city = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const fog = city.fog = new THREE.Fog(0, 1, 100);
  const sun = new THREE.DirectionalLight(), tracks = new SnowTracks();
  const material = new THREE.MeshLambertMaterial(), geo = new THREE.BufferGeometry();
  const a = new THREE.Mesh(geo, material), b = new THREE.Mesh(geo, material);
  a.visible = b.visible = false;
  city.add(a, b);
  let target: THREE.WebGLRenderTarget | null = null;
  const shared = {}, passes: number[] = [];
  const programs = new Map([['one', shared]]);
  const renderer = {
    shadowMap: { enabled: true, type: THREE.PCFSoftShadowMap },
    getContext: () => ({ getExtension: () => null }), info: { programs: [] },
    getRenderTarget: () => target, setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    properties: { get: () => ({ currentProgram: shared, programs }) },
    compile(root: THREE.Object3D) {
      passes.push(root.children.length);
      const meshes = root.children.filter((o): o is THREE.Mesh<THREE.BufferGeometry, THREE.Material> =>
        o instanceof THREE.Mesh && !Array.isArray(o.material));
      if (root.children.length === 10) {
        const wheel = meshes.find(m => m.material.customProgramCacheKey().endsWith('|wheel-turn'));
        assert(wheel?.material instanceof THREE.MeshDepthMaterial);
        assert.equal(wheel.material.side, THREE.BackSide);
        assert(target && !city.fog);
      }
      if (!meshes.some(m => m.material.customProgramCacheKey().includes('wheel-spin-overhead-cutaway'))) return;
      const pane = meshes.find(m => m.material instanceof THREE.MeshStandardMaterial &&
        m.material.transparent && m.material.side === THREE.DoubleSide);
      assert.equal(pane?.geometry.attributes.color.itemSize, 4, 'window program must include vertex alpha');
      assert.equal(meshes.filter(m => m.material.customProgramCacheKey().endsWith('-overhead-cutaway')).length, 4);
      assert(meshes.some(m => m instanceof THREE.InstancedMesh && m.instanceColor &&
        m.material.customProgramCacheKey().includes('hedgeSeason')));
    },
  } as unknown as THREE.WebGLRenderer;
  const stage = Object.assign(Object.create(Stage.prototype), {
    quality: 'high', sun, renderer, scene: city, camera, resize() {},
  }) as Stage;
  const raf = globalThis.requestAnimationFrame;
  try {
    globalThis.requestAnimationFrame = cb => { cb(0); return 1; };
    const warm = await warmShaders(renderer, city, camera, tracks);
    stage.preparePreset = warm.preparePreset;
    assert.deepEqual(passes, [2, 2, 2, 3, 10]);
    warm.prepareDriver();
  } finally { globalThis.requestAnimationFrame = raf; }
  assert.deepEqual(passes.splice(0), [2, 2, 2, 3, 10, 9]);
  stage.setQuality('low');
  assert.deepEqual(passes.splice(0), [12, 2, 3]);
  assert.equal(renderer.shadowMap.enabled, false);
  stage.setQuality('low');
  assert.equal(passes.length, 0);
  stage.setQuality('medium');
  assert.equal(renderer.shadowMap.type, THREE.PCFShadowMap);
  assert.deepEqual(passes.splice(0), [12, 2, 3, 10]);
  stage.setQuality('high');
  assert.equal(renderer.shadowMap.type, THREE.PCFSoftShadowMap);
  assert.equal(material.version, 3);
  assert.deepEqual(passes.splice(0), [12, 2, 3, 10]);
  programs.set('two', {});
  const tinted = new THREE.InstancedMesh(geo, material, 1);
  tinted.setColorAt(0, new THREE.Color());
  city.add(new THREE.InstancedMesh(geo, material, 1), tinted);
  const alpha = new THREE.BufferGeometry();
  alpha.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1], 4));
  city.add(new THREE.Mesh(alpha, material));
  let walks = 0;
  const traverse = city.traverse.bind(city);
  city.traverse = visit => { walks++; traverse(visit); };
  stage.setQuality('low');
  assert.equal(walks, 1);
  // One ordinary mesh, both instance layouts, RGBA, two moving and nine driver samples.
  assert.deepEqual(passes.splice(0), [15, 2, 3]);
  assert.equal(material.version, 4);
  assert.equal(tinted.parent, city);
  assert.equal(city.fog, fog);
  assert.equal(target, null);
  assert.equal(a.parent, city);
  assert.equal(b.parent, city);
  tracks.dispose();
  console.log('PASS warm hidden preset variants, wheels and tracks without reparenting or repeated uploads');
}

// Distant static cells must not disappear when a different camera or the sun
// can see them. Compare the exact per-mesh sphere tests with and without cells.
{
  const { FrozenCity } = await import('../src/client/render/frozenCity');
  const town = new THREE.Scene(), material = new THREE.MeshBasicMaterial();
  const roots: THREE.InstancedMesh[] = [];
  for (let row = -8; row <= 8; row++) for (let col = -8; col <= 8; col++) {
    const m = new THREE.InstancedMesh(box, material, 1);
    m.position.set(col * 90, row % 7, row * 80);
    m.setMatrixAt(0, new THREE.Matrix4().makeScale(10, 30, 20));
    m.computeBoundingSphere();
    town.add(m);
    roots.push(m);
  }
  const dynamic = new THREE.Object3D();
  town.add(dynamic);
  const fixed = new FrozenCity(town, roots);
  const center = roots[144];
  let visits = 0;
  center.updateMatrixWorld = () => { visits++; };
  dynamic.position.x = 13;
  town.updateMatrixWorld(true);
  assert.equal(visits, 0);
  assert.equal(dynamic.matrixWorld.elements[12], 13);
  const view = new THREE.Frustum();
  for (const x of [-500, 0, 370]) {
    const camera = cameraAt(x);
    view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const sun of [null, shadow]) {
      fixed.prepare(camera, sun);
      const visible = new Set<THREE.Object3D>();
      town.traverseVisible(o => visible.add(o));
      assert.ok(visible.size < roots.length);
      for (const m of roots) {
        if (view.intersectsObject(m) || sun?.intersectsObject(m)) assert.ok(visible.has(m));
      }
      fixed.restore();
      for (const m of roots) assert.ok(m.parent!.visible);
    }
  }
}

// Two expensive objects in the same streaming tile, at opposite ends.
// The mirror and the shadow must get the correct independent packed ranges.
{
  const group = new TileBatches(), town = new THREE.Scene(), geo = new THREE.SphereGeometry(1, 12, 8);
  const a = group.add(16, 0, 'solid', geo), b = group.add(144, 0, 'solid', geo);
  group.build(town);
  assert.equal(group.built.length, 1);
  a.setMatrix(matrix.makeTranslation(16, 0, 0));
  b.setMatrix(matrix.makeTranslation(144, 0, 0));
  group.flush();
  const one = cameraAt(16), two = cameraAt(144);
  const light = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(two.projectionMatrix, two.matrixWorldInverse));
  group.prepare(town, one, true, light);
  const [main, sun] = town.children as THREE.InstancedMesh[];
  assert.equal(main.count, 1);
  main.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 16);
  sun.onBeforeShadow(unused, town, one, two, geo, sun.material as THREE.Material, drawGroup);
  assert.equal(sun.count, 1);
  sun.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 144);
  sun.onAfterShadow(unused, town, one, two, geo, sun.material as THREE.Material, drawGroup);
  group.prepare(town, two, false, null);
  const mirror = town.children[2] as THREE.InstancedMesh;
  assert.equal(mirror.count, 1);
  mirror.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 144);
  a.setVisible(false); b.setMatrix(matrix.makeTranslation(14, 0, 0));
  b.setColor(new THREE.Color(0x123456));
  group.flush(); group.prepare(town, one, true, null);
  assert.equal(main.count, 1);
  main.getMatrixAt(0, matrix); assert.equal(matrix.elements[12], 14);
  main.getColorAt(0, actual); assert.equal(actual.getHex(), 0x123456);
  group.built[0].tile.visible = false;
  group.flush(); group.prepare(town, one, true, light);
  assert.ok(town.children.every(m => !m.visible));
  console.log('PASS fixed city visibility, dense prop ranges, shadows, mirror and live edits');
}

// A driver that completes the oldest frame before the next submission but
// keeps the newest one in flight should not pay for a fence forever.
{
  let count = 0;
  const live = new Set<number>();
  const queue = new FrameQueue({
    TIMEOUT_EXPIRED: 1, WAIT_FAILED: 2, isContextLost: () => false,
    fenceSync: () => { live.add(++count); return count; },
    clientWaitSync: (id: number) => id === count ? 1 : 3,
    deleteSync: (id: number) => assert.ok(live.delete(id)),
  } as unknown as WebGL2RenderingContext);
  for (let i = 0; i < 160; i++) {
    assert.ok(queue.available(0.020));
    assert.ok(queue.available()); // the replay can poll twice before submitting
    queue.submitted();
    assert.ok(live.size <= 2);
  }
  assert.equal(count, 9);
  assert.equal(live.size, 0);
  assert.ok(queue.available(0.055));
  queue.submitted();
  assert.equal(live.size, 1);
  queue.dispose();
  assert.equal(live.size, 0);
  console.log('PASS steady one-frame GPU backlog retires fences and long frames resume them');
}

// A fast spell ends on a long interval or a full queue. Untimed preflight
// polls cannot shorten the observation window on slower machines.
for (const seconds of [0, 0.033]) {
  let issued = 0, deleted = 0;
  const queue = new FrameQueue({
    TIMEOUT_EXPIRED: 1, WAIT_FAILED: 2, isContextLost: () => false,
    fenceSync: () => ++issued, clientWaitSync: () => 3, deleteSync: () => deleted++,
  } as unknown as WebGL2RenderingContext);
  for (let i = 0; i < 45; i++) {
    assert.ok(queue.available());
    assert.ok(queue.available(seconds));
    queue.submitted();
  }
  assert.equal(issued, 32);
  assert.equal(deleted, issued);
  assert.ok(queue.available(0.05));
  queue.submitted();
  for (let i = 0; i < 12; i++) {
    assert.ok(queue.available());
    assert.ok(queue.available(i === 5 ? 0.03 : 0.016));
    queue.submitted();
  }
  assert.equal(issued, 45);
  queue.dispose();
  assert.equal(deleted, issued);
}
{
  const root = new THREE.Group();
  const body = new THREE.Mesh(box, new THREE.MeshStandardMaterial());
  const glass = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ transparent: true }));
  const decal = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ polygonOffset: true }));
  const special = new THREE.Mesh(box, new THREE.MeshBasicMaterial());
  special.renderOrder = -2;
  const overlay = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ depthWrite: false }));
  root.add(body, glass, decal, special, overlay);
  cabinDepth(root, true);
  assert.deepEqual(root.children.map(p => p.renderOrder), [-11, 0, 0, -2, 0]);
  cabinDepth(root, false);
  assert.deepEqual(root.children.map(p => p.renderOrder), [0, 0, 0, -2, 0]);
  console.log('PASS early opaque cabin depth preserves glass, decals and special passes and resets on exit');
}
