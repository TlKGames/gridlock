// A racing circuit's built pieces (the layout: shared/world/circuit.ts; the paving under them:
// speedwayPaint.ts): the oval's banked turns, built up from the flat as the track rises to the wall
// (its yellow line along the inside, white along the outside), the catch fence along the top of the
// outer wall, the canopies over the grandstands' seats and the scoring pylon with its board. The
// walls, tiers, tire barriers and the pylon's base are obstacles (drawn as boxes with the rest).
import { practiceRamp } from './practiceRamp';
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { type CircuitSite, circuitSpec, toWorld } from '../../shared/world/circuit';
import { ovalPlace } from '../../shared/world/circuitTrack';
import { groundAt } from '../../shared/world/terrain';

export function speedwayView(scene: THREE.Scene, city: City): void {
  for (const site of city.circuits ?? []) {
    if (site.ramp) scene.add(practiceRamp(site.ramp));
    banking(scene, site);
    catchFence(scene, site);
    canopies(scene, site);
    pylon(scene, site);
  }
}

/** The banked turns as a ribbon over the paving: bands across the track (the yellow line, the
 *  asphalt, the white line, the asphalt out to the wall), each at the bank's height. */
function banking(scene: THREE.Scene, site: CircuitSite): void {
  const spec = circuitSpec(site), o = spec.oval, c = spec.colors, pts = site.courses[0].pts, n = pts.length;
  const W = o.width / 2, bands: [number, number, string][] = [[-W, -W + 0.5, '#e2b93b'], [-W + 0.5, W - 0.8, c.asphalt], [W - 0.8, W - 0.45, c.lines], [W - 0.45, W + spec.wall.gap, c.asphalt]];
  const pos: number[] = [], col: number[] = [], tint = new THREE.Color();
  const at = (i: number, off: number): [number, number, number] => {
    const p = pts[i % n], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], du = b[0] - a[0], dw = b[1] - a[1], l = Math.hypot(du, dw) || 1;
    const u = p[0] + (dw / l) * off, w = p[1] - (du / l) * off, [x, y] = toWorld(site, u, w);
    return [x, groundAt(x, y) + 0.04, y];
  };
  for (let i = 0; i < n; i++) {
    if (!ovalPlace(o, pts[i][0], pts[i][1]).bank && !ovalPlace(o, pts[(i + 1) % n][0], pts[(i + 1) % n][1]).bank) continue;
    for (const [o0, o1, color] of bands) {
      tint.set(color);
      const q = [at(i, o0), at(i, o1), at(i + 1, o1), at(i + 1, o0)];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); col.push(tint.r, tint.g, tint.b); }
    }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

/** Chain-link along the top of the outer wall (where there's wall), on posts every 8 m. */
function catchFence(scene: THREE.Scene, site: CircuitSite): void {
  const spec = circuitSpec(site), o = spec.oval, pts = site.courses[0].pts, n = pts.length, len = site.courses[0].length;
  const r = o.width / 2 + spec.wall.gap, slope = o.bank, top = spec.wall.fence;
  const pos: number[] = [], posts: [number, number, number][] = [];
  const wallAt = (i: number): [number, number, number] => {
    const p = pts[i % n], q = pts[(i + 1) % n], du = q[0] - p[0], dw = q[1] - p[1], l = Math.hypot(du, dw) || 1;
    const u = p[0] + (dw / l) * r, w = p[1] - (du / l) * r, [x, y] = toWorld(site, u, w);
    return [x, y, spec.wall.h + o.width * slope * ovalPlace(o, u, w).bank];
  };
  for (let i = 0; i < n; i += 2) {
    const s = ((i + 1) * len) / n;
    if (spec.gaps.some(([a, z]) => s >= a && s <= z)) continue;
    const a = wallAt(i), b = wallAt(i + 2);
    pos.push(a[0], a[2], a[1], b[0], b[2], b[1], b[0], b[2] + top, b[1], a[0], a[2], a[1], b[0], b[2] + top, b[1], a[0], a[2] + top, a[1]);
    if (i % 4 === 0) posts.push(a);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#9aa3a8', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })));
  const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, top, 0.12), new THREE.MeshLambertMaterial({ color: '#6f777c' }), posts.length);
  const m = new THREE.Matrix4();
  posts.forEach(([x, y, h], k) => post.setMatrixAt(k, m.makeTranslation(x, h + top / 2, y)));
  scene.add(post);
}

/** A canopy over each grandstand's seats, out from the top of its back block. */
function canopies(scene: THREE.Scene, site: CircuitSite): void {
  const spec = circuitSpec(site), mat = new THREE.MeshLambertMaterial({ color: spec.colors.accent });
  for (const s of spec.buildings) {
    if (s.kind !== 'stand') continue;
    // Toward the track (a little less w) from the stand's middle; u runs along x, w along y.
    const [x, y] = toWorld(site, s.at[0], s.at[1] - s.size[1] * 0.075);
    const box = new THREE.Mesh(new THREE.BoxGeometry(s.size[0], 0.4, s.size[1] * 0.85), mat);
    box.position.set(x, s.h + 0.6, y);
    box.castShadow = true;
    scene.add(box);
  }
}

/** Each circuit's pylon board, to redraw with a race's running order. */
const boards = new WeakMap<CircuitSite, { draw: (nums: number[]) => void }>();

/** The running order on a circuit's pylon (the cars' numbers, leader first; none: dark slots). */
export function pylonOrder(site: CircuitSite, nums: number[]): void { boards.get(site)?.draw(nums); }

/** The pylon's face: the name at the top, then a slot a place, each with the number of the car in it. */
function drawBoard(g: CanvasRenderingContext2D, spec: ReturnType<typeof circuitSpec>, nums: number[]): void {
  g.fillStyle = spec.pylon.face; g.fillRect(0, 0, 128, 896);
  g.fillStyle = spec.colors.accent; g.fillRect(0, 0, 128, 70);
  g.fillStyle = '#ffffff'; g.font = 'bold 15px sans-serif'; g.textAlign = 'center'; g.fillText(spec.colors.name, 64, 44);
  for (let k = 0; k < 10; k++) {
    g.fillStyle = '#1c2024'; g.fillRect(10, 90 + k * 80, 108, 66);
    g.textAlign = 'left'; g.font = 'bold 16px monospace'; g.fillStyle = '#7b8288'; g.fillText(String(k + 1), 15, 108 + k * 80);
    if (k >= nums.length) continue;
    g.textAlign = 'center'; g.font = 'bold 44px monospace'; g.fillStyle = k ? '#f2f2ee' : spec.colors.accent;
    g.fillText(String(nums[k]), 70, 140 + k * 80);
  }
}

/** The scoring pylon: a tall board on its base, facing the grandstands, the name at the top and a
 *  column of position slots (lit with the running order in a race: pylonOrder). */
function pylon(scene: THREE.Scene, site: CircuitSite): void {
  const spec = circuitSpec(site), p = spec.pylon, [x, y] = toWorld(site, p.at[0], p.at[1]);
  const W = 4.2, D = 1.4, H = p.h;
  const body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), new THREE.MeshLambertMaterial({ color: p.color }));
  body.position.set(x, 3 + H / 2, y);
  scene.add(body);
  const canvas = document.createElement('canvas');
  canvas.width = 128; canvas.height = 896;
  const g = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = { draw: (nums: number[]) => { drawBoard(g, spec, nums); tex.needsUpdate = true; } };
  boards.set(site, board);
  board.draw([]);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.9, H * 0.96), new THREE.MeshBasicMaterial({ map: tex }));
  // Facing the front stretch (+w): north on the map when the frame isn't turned.
  face.rotation.y = site.flip > 0 ? Math.PI : 0;
  face.position.set(x, 3 + H / 2, y + (site.flip > 0 ? -1 : 1) * (D / 2 + 0.02));
  scene.add(face);
}
