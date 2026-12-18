// The container yards' boxes drawn as shipping containers (art/docks.py; street audit T2): corrugated
// walls, doors with their locking bars, corner castings. A stack is one obstacle (2.6 m a box): each
// box in it gets its own container, the upper ones a color of their own, all a little weathered and
// turned door-end either way. cityMeshes.ts draws plain boxes when the model isn't there.
import * as THREE from 'three';
import type { Obstacle } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { byTile, lambert } from './instancing';
import type { Model } from './models';

/** The model's size (docks.py): length along x, width, height. */
const L = 6.06, W = 2.44, H = 2.59;
/** The yards' box height per container (world/lotgen.ts). */
const TIER = 2.6;
const COLORS = ['#a8432f', '#2f6a8a', '#8a7a2f', '#3f7a4a', '#7a3f6a', '#c06a2a', '#5a6a7a', '#c9c4b8', '#2a3f5f'];

const hash = (a: number, b: number) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${((ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
};

/** The paint, corrugated by shading: the normal tilts along each trapezoidal rib's flanks. Long walls
 *  ribbed every 280 mm along the length, ends and doors every 300 mm across, the roof's shallow ribs
 *  every 430 mm; not on the rails, posts or castings. Fades out where a rib is under two pixels. */
function corrugated(): THREE.MeshLambertMaterial {
  const mat = lambert() as THREE.MeshLambertMaterial;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; varying vec3 vLN; varying vec3 vTX; varying vec3 vTZ;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLocal = position; vLN = normal;
        vTX = normalize((modelViewMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
        vTZ = normalize((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vLocal; varying vec3 vLN; varying vec3 vTX; varying vec3 vTZ;
        float ribSlope(float u, float pitch) {
          float f = fract(u / pitch);
          return step(f, 0.18) - step(0.5, f) * step(f, 0.68);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec3 p = vLocal, n = vLN;
          bool body = abs(p.x) < ${(L / 2 - 0.16).toFixed(3)} && p.y > 0.17 && p.y < ${(H - 0.13).toFixed(3)};
          bool ends = abs(p.z) < ${(W / 2 - 0.16).toFixed(3)} && p.y > 0.19 && p.y < ${(H - 0.21).toFixed(3)};
          float u = 0.0, pitch = 1.0, amp = 0.0; vec3 t = vTX;
          if (abs(n.z) > 0.5 && body) { u = p.x; pitch = 0.28; amp = 0.9; }
          else if (n.y > 0.5 && p.y > ${(H - 0.1).toFixed(3)} && abs(p.x) < ${(L / 2 - 0.12).toFixed(3)}) { u = p.x; pitch = 0.43; amp = 0.45; }
          else if (abs(n.x) > 0.5 && ends) { u = p.z; pitch = 0.3; amp = 0.8; t = vTZ; }
          float aa = 1.0 - smoothstep(0.04, 0.12, fwidth(u));
          normal = normalize(normal + t * ribSlope(u, pitch) * amp * aa);
        }`);
  };
  mat.customProgramCacheKey = () => 'container-corrugated';
  return mat;
}

// A yard can span several blocks. Let the nearest cells keep their hardware as you drive past.
const CELL = 128, DETAIL_REACH = 75, SWITCH_BAND = 10;
const tiersOf = (o: Obstacle): number => Math.max(1, Math.round(o.h / TIER));

/** Draws the loaded model up close and a painted box per tier farther away. */
export function modelContainers(scene: THREE.Scene, containers: Obstacle[], model: Model | undefined): boolean {
  if (!model || !containers.length) return !!model;
  const paint = corrugated();
  const box = new THREE.BoxGeometry(L, H, W).translate(0, H / 2, 0);
  const parts = model.parts.map(p => ({
    geometry: p.geometry, painted: p.role === 'paint',
    material: p.role === 'paint' ? paint : new THREE.MeshLambertMaterial({ color: p.color.getHex(THREE.SRGBColorSpace) }),
  }));
  const cells = byTile(containers, ({ rect: r }) => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2], CELL);
  const pose = new THREE.Object3D(), point = new THREE.Vector3(), tint = new THREE.Color();
  for (const stacks of cells.values()) {
    const bounds = new THREE.Box3();
    let count = 0;
    for (const o of stacks) {
      const r = o.rect;
      const z = groundAt((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
      bounds.expandByPoint(point.set(r.x0, z, r.y0));
      bounds.expandByPoint(point.set(r.x1, z + o.h, r.y1));
      count += tiersOf(o);
    }
    const lod = new THREE.LOD();
    bounds.getCenter(lod.position);
    const far = new THREE.InstancedMesh(box, paint, count);
    let index = 0;
    for (const o of stacks) {
      const r = o.rect, cx = o.obb ? o.obb.cx : (r.x0 + r.x1) / 2, cz = o.obb ? o.obb.cy : (r.y0 + r.y1) / 2;
      const len = o.obb ? o.obb.hl * 2 : Math.max(r.x1 - r.x0, r.y1 - r.y0);
      const wid = o.obb ? o.obb.hw * 2 : Math.min(r.x1 - r.x0, r.y1 - r.y0);
      const base = o.obb ? Math.atan2(-o.obb.uy, o.obb.ux) : r.x1 - r.x0 >= r.y1 - r.y0 ? 0 : Math.PI / 2;
      const tiers = tiersOf(o), height = o.h / tiers, floor = groundAt(cx, cz);
      pose.scale.set(len / L, height / H, wid / W);
      for (let t = 0; t < tiers; t++) {
        const h = hash(cx + t * 3.1, cz);
        const color = shade(t === 0 ? o.color : COLORS[Math.floor(h * COLORS.length)], 0.86 + 0.2 * hash(cz, cx + t));
        pose.position.set(cx - lod.position.x, floor + t * height - lod.position.y, cz - lod.position.z);
        pose.rotation.y = base + (hash(cx, cz + t * 7.7) < 0.5 ? 0 : Math.PI);
        pose.updateMatrix();
        far.setMatrixAt(index, pose.matrix);
        far.setColorAt(index++, tint.set(color));
      }
    }
    far.castShadow = far.receiveShadow = true;
    far.computeBoundingSphere();
    const near = new THREE.Group();
    for (const p of parts) {
      const mesh = new THREE.InstancedMesh(p.geometry, p.material, 0);
      mesh.count = count;
      mesh.instanceMatrix = far.instanceMatrix;
      if (p.painted) mesh.instanceColor = far.instanceColor;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      near.add(mesh);
    }
    // Distance to the cell's edge keeps the closest stack detailed. The band prevents
    // repeated switches when a stationary camera moves slightly at the boundary.
    const distance = DETAIL_REACH + bounds.getSize(point).length() / 2;
    lod.addLevel(near);
    lod.addLevel(far, distance, SWITCH_BAND / distance);
    far.visible = false;
    scene.add(lod);
  }
  return true;
}
