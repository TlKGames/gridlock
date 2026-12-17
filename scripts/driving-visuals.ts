import {sandHeight,tideAt} from '../src/shared/world/coastHeight';
// Geometry regressions for street-level views. No browser or GPU required.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { coastalWater } from '../src/client/render/coastalWater';
import { PANE, tintPanes } from '../src/client/render/glassTint';
import type { Shore } from '../src/shared/world/beaches';
import { RoadSnowMap, roadSnow } from '../src/client/render/roadSnowMap';
import { buildRoadMarkings } from '../src/client/render/roadMarkings';
import { CityMap, generateCity } from '../src/shared/world/city';
import { hasStopSign } from '../src/shared/world/traffic';

// The two triangles of tilted glass have different normals at each corner. Tinting a
// windshield splits both triangles but must neither lay a second surface on top nor
// flatten the lighting along the diagonal.
const glass = new THREE.PlaneGeometry(2, 1).rotateY(Math.PI / 2).translate(2, 1, 0);
const input = glass.getAttribute('normal'), pos = glass.getAttribute('position');
for (let i = 0; i < pos.count; i++) {
  const n = new THREE.Vector3(1, (pos.getY(i) - 1) / 2, pos.getZ(i) / 3).normalize();
  input.setXYZ(i, n.x, n.y, n.z);
}
const pane = tintPanes(glass, 0, false);
const positions = pane.getAttribute('position'), normals = pane.getAttribute('normal'), colors = pane.getAttribute('color');
const v = (i: number) => new THREE.Vector3().fromBufferAttribute(positions, i);
const area = new Map<number, number>();
for (let i = 0; i < positions.count; i += 3) {
  const tint = Math.round(colors.getW(i) * 100);
  area.set(tint, (area.get(tint) ?? 0) + new THREE.Triangle(v(i), v(i + 1), v(i + 2)).getArea());
}
assert.ok(Math.abs(area.get(PANE.windshield * 100)! - 1.66) < 0.0001);
assert.ok(Math.abs(area.get(PANE.strip * 100)! - 0.34) < 0.0001);
for (let i = 0; i < positions.count; i++) {
  const expected = new THREE.Vector3(1, (v(i).y - 1) / 2, v(i).z / 3).normalize();
  assert.ok(expected.dot(new THREE.Vector3().fromBufferAttribute(normals, i)) > 0.99999);
}

const ray = new THREE.Raycaster();
ray.ray.direction.set(0, -1, 0);
for (const shore of ['n', 'e', 's', 'w'] as Shore[]) {
  const horizontal = shore === 'n' || shore === 's', sign = shore === 'n' || shore === 'w' ? -1 : 1;
  const a = Math.min(0, 30 * sign), b = Math.max(0, 30 * sign);
  const rect = horizontal ? { x0: 10, x1: 60, y0: a, y1: b } : { x0: a, x1: b, y0: 10, y1: 60 };
  const surface = new THREE.Mesh(coastalWater(shore, -100, 200, 0, 6000 * sign, [{ shore, rect }]));
  function wet(along: number, off: number) {
    ray.ray.origin.set(horizontal ? along : off * sign, 2, horizontal ? off * sign : along);
    return ray.intersectObject(surface).length > 0;
  }
  for (const t of [10.1, 39, 59.9]) {
    // The ocean extends under the intertidal sand. Compare top surfaces.
    const exposed=(off:number,minute:number)=>{
      wet(t,off);
      const hit=ray.intersectObject(surface)[0];
      assert.ok(hit,shore+' has continuous water under the tidal strip');
      return sandHeight(off,30,t-10,50)>hit.point.y+tideAt(minute);
    };
    assert.ok(!wet(t,24)&&exposed(26,0),shore+' high tide leaves the upper beach dry');
    assert.ok(!exposed(28,0)&&exposed(28,360),shore+' high tide covers the lower beach');
    assert.ok(exposed(32,360)&&!exposed(34,360)&&wet(t,80),shore+' low tide exposes the shelf');
    wet(t,150);
    const far=ray.intersectObject(surface)[0];
    assert.equal(surface.geometry.getAttribute('sandDepth').getX(far.face!.a),30,'no second surf line offshore');
  }
  assert.ok(wet(9.9, 0.1) && wet(60.1, 0.1), shore + ' sea reaches the quay alongside the beach');
}

const map = new CityMap(generateCity(1337));
const paint = new THREE.Scene();
buildRoadMarkings(paint, map);
const stripe = new THREE.Color('#e2b93b');
const atYellow = (x: number, y: number) => {
  ray.ray.origin.set(x, 40, y);
  return ray.intersectObjects(paint.children).some(hit => {
    const geo = (hit.object as THREE.Mesh).geometry, i = hit.face!.a;
    const color = geo.getAttribute('color');
    return Math.abs(color.getX(i) - stripe.r) + Math.abs(color.getY(i) - stripe.g) < 0.001;
  });
};
let joins = 0;
for (const node of map.city.nodes) {
  if (node.segs.length !== 2 || node.lights) continue;
  const [a, b] = node.segs.map(id => map.city.segs[id]);
  if (a.axis !== b.axis || a.lanes !== b.lanes || a.alley || b.alley || a.trail || b.trail || a.bridge || b.bridge || hasStopSign(node, a.axis)) continue;
  for (const offset of [-0.24, 0.24]) {
    const along = (a.axis === 'h' ? node.x : node.y) + offset;
    if (a.lanes === 1 && ((along % 7) + 7) % 7 >= 3) continue; // The gap between dashes.
    const off = a.lanes === 1 ? 0 : 0.2;
    assert.ok(atYellow(node.x + (a.axis === 'h' ? offset : off), node.y + (a.axis === 'v' ? offset : off)), 'paint continues across the join');
    joins++;
  }
}
assert.ok(joins > 0, 'fixture includes straight painted joins');

// The raised bridge deck must sample its own street's plow cuts and snow depth.
new RoadSnowMap(map);
// Under the L, two street segments meet mid-cell. Neither end facing the
// rail corridor is a junction, but the intersections on either side are.
const geo = roadSnow.uRsSegs.value!.image as { data: Float32Array };
const railJoin = map.city.nodes.find(n => Math.hypot(n.x - 638.861, n.y - 784.233) < 0.01);
assert.ok(railJoin && railJoin.segs.length === 2, 'Bayhaven rail corridor join');
for (const id of railJoin.segs) {
  assert.equal(geo.data[id * 8 + 7], map.city.segs[id].a === railJoin.id ? 1 : 2, 'straight snow join only at the rail corridor');
}
const index = roadSnow.uRsIndex.value!.image as { data: Uint8Array; width: number };
const cell = roadSnow.uRsInfo.value.x;
const crossings = map.city.segs.filter(s => s.bridge);
assert.ok(crossings.length > 0);
for (const s of crossings) {
  const x = Math.floor((s.x0 + s.x1) / (2 * cell)), y = Math.floor((s.y0 + s.y1) / (2 * cell));
  const offset = (y * index.width + x) * 2;
  assert.equal(index.data[offset] + 256 * index.data[offset + 1], s.id + 1, 'bridge snow index');
}

// Check the actual exported asset as well as the renderer’s instance/LOD tests.
const park = readFileSync(new URL('../src/client/models/park.glb', import.meta.url));
const kit = JSON.parse(park.toString('utf8', 20, 20 + park.readUInt32LE(12))) as {
  meshes: { name: string; primitives: { indices: number }[] }[];
  accessors: { count: number }[];
};
const triangles = (name: string) => kit.meshes.find(m => m.name === name)!.primitives
  .reduce((sum, p) => sum + kit.accessors[p.indices].count / 3, 0);
assert.ok(triangles('bench_silhouette.body') > 0 && triangles('bench_silhouette.body') <= triangles('bench_far.body') / 2,
  'distant bench keeps the outline at less than half the slatted model’s cost');
console.log('Windshield shading, sun strips, four shore orientations, distant benches and', joins, 'road paint probes passed.');
