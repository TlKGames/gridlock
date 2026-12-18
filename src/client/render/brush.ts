import { survey, inside, type Patch } from '../../shared/world/roadSurface';
// Brush in open country: layered organic wild shrubs (coastal bayberry/hedgerow scrub in Bayhaven,
// sage/greasewood in Redrock), non-solid, tinted through all 4 seasons with wind quiver and snow
// caps. Scattered deterministically per ground chunk from the world seed, keeping strictly clear of
// roads, water, boardwalks, cliffs, rocks, farm fields/yards, and reserve/service sites.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rectContains, type Rect } from '../../shared/math';
import { ZONES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { CityMap } from '../../shared/world/city';
import type { City, Rock } from '../../shared/world/cityTypes';
import { relief } from '../../shared/world/relief';
import { groundAt } from '../../shared/world/terrain';
import { Batch } from './instancing';
import { leafSeason, windState, winterFrost, withSnow } from './seasonLook';

/** Scatter cell (m): each draws its own bushes from its own seed. */
const CELL = 8;
/** Rock lookup grid (m). */
const RG = 32;

let geo: THREE.BufferGeometry | null = null;
let mat: THREE.Material | null = null;

/** Sculpted multi-lobe wild shrub cluster (unit footprint, base at y = 0, smooth-shaded with AO). */
function bushGeo(): THREE.BufferGeometry {
  if (geo) return geo;
  const rng = new Rng(4242);
  const lobes: [number, number, number, number, number, number][] = [
    [0.00, 0.36, 0.00, 0.34, 0.34, 0.33],
    [0.24, 0.24, 0.14, 0.25, 0.24, 0.24],
    [-0.25, 0.23, 0.12, 0.26, 0.23, 0.24],
    [0.08, 0.22, -0.25, 0.24, 0.22, 0.25],
    [-0.16, 0.20, -0.20, 0.22, 0.20, 0.22],
  ];
  const parts: THREE.BufferGeometry[] = [];
  const col = new THREE.Color();

  for (const [cx, cy, cz, rx, ry, rz] of lobes) {
    // Merge duplicate vertices so computeVertexNormals() produces silky smooth organic shading!
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 1), 1e-4);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const seen = new Map<string, number>();
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x0 = p.getX(i), y0 = p.getY(i), z0 = p.getZ(i);
      const key = `${x0.toFixed(3)},${y0.toFixed(3)},${z0.toFixed(3)}`;
      let j = seen.get(key);
      if (j === undefined) { j = rng.range(0.84, 1.16); seen.set(key, j); }
      const lx = cx + x0 * rx * j;
      const ly = Math.max(0.0, cy + (y0 < 0 ? y0 * 0.55 : y0) * ry * j);
      const lz = cz + z0 * rz * j;
      p.setXYZ(i, lx, ly, lz);
      // Darker interior/ground AO -> sunlit outer crown
      const hT = THREE.MathUtils.clamp(ly / 0.68, 0, 1);
      const rT = THREE.MathUtils.clamp(Math.hypot(lx, lz) / 0.52, 0, 1);
      const shade = 0.56 + 0.38 * hT + 0.14 * rT;
      col.setRGB(shade * 0.98, shade * 1.02, shade * 0.92);
      colors[i * 3] = col.r; colors[i * 3 + 1] = col.g; colors[i * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    parts.push(g);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeBoundingSphere();
  return (geo = merged);
}

/** 4-season wild brush shader: smooth dapple, breeze quiver, spring shoots, autumn goldenrod/russet,
 *  winter hoarfrost & top-only snow. Vertex-seeded (zero shimmer). */
function brushMaterial(): THREE.Material {
  if (mat) return mat;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  withSnow(m, 0.04, 0.44);
  const prev = m.onBeforeCompile.bind(m), prevKey = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uWinterFrost = winterFrost;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uWind;
        varying vec2 vBushSeeds;
        varying vec3 vBushP;
        varying vec3 vBushN;
        varying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 bp = vec2(0.0);
          #ifdef USE_INSTANCING
            bp = instanceMatrix[3].xz;
          #endif
          vec2 qbp = floor(bp * 2.0 + 0.5);
          float s1 = fract(sin(dot(qbp, vec2(12.9898, 78.233))) * 43758.5453);
          float s2 = fract(sin(dot(qbp + vec2(31.0, 13.0), vec2(41.1, 289.7))) * 31415.9265);
          vBushSeeds = vec2(s1, s2);
          vBushP = position;
          vBushN = normalize(normal);
          vec4 rw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rw = instanceMatrix * rw;
          #endif
          vRestW = (modelMatrix * rw).xyz;
          float tip = max(0.0, position.y - 0.16);
          float phase = uWind.x * (1.7 + uWind.y * 1.3) + dot(qbp, vec2(0.21, 0.31));
          float sway = sin(phase) * (0.015 + uWind.y * 0.055) * tip;
          transformed.xz += uWind.zw * sway;
        }`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uLeafSeason;
        uniform float uWinterFrost;
        varying vec2 vBushSeeds;
        varying vec3 vBushP;
        varying vec3 vBushN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float s1 = vBushSeeds.x, s2 = vBushSeeds.y;
          vec2 lp = vBushP.xz * 4.4 + vec2(0.7, -0.5) * vBushP.y * 4.0 + s1 * 11.0;
          float dapple = snNoise(lp * 1.5) * 0.6 + snNoise(lp * 3.8 + 4.2) * 0.4;
          float sunTop = smoothstep(-0.2, 0.85, vBushN.y);
          vec3 c = diffuseColor.rgb * mix(vec3(0.84, 0.88, 0.85), vec3(1.14, 1.12, 0.88), sunTop * 0.65 + dapple * 0.35);
          c *= 0.88 + 0.24 * dapple;
          // Spring new shoots
          c = mix(c, c * vec3(1.10, 1.24, 0.74), uLeafSeason.z * (0.45 + 0.55 * sunTop));
          // Autumn coastal scrub: goldenrod, sumac russet & amber-olive
          vec3 autumnCol = s2 < 0.45 ? vec3(0.56, 0.36, 0.06) : s2 < 0.78 ? vec3(0.48, 0.16, 0.04) : vec3(0.42, 0.34, 0.08);
          float turn = smoothstep(0.10 + s1 * 0.30, 0.70 + s1 * 0.26, uLeafSeason.y);
          c = mix(c, autumnCol * (0.76 + 0.48 * dapple), turn * 0.72);
          // Winter dormant olive-brown + silvery hoarfrost
          float dorm = (1.0 - uLeafSeason.x) * 0.52;
          c = mix(c, vec3(0.24, 0.21, 0.14) * (0.8 + 0.4 * dapple), dorm);
          float frost = uWinterFrost * smoothstep(0.25, 0.85, sunTop * 0.7 + dapple * 0.3) * 0.38;
          c = mix(c, vec3(0.76, 0.80, 0.85), frost);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <opaque_fragment>', `
        float under = max(0.0, -vBushN.y);
        outgoingLight += diffuseColor.rgb * vec3(0.10, 0.12, 0.11) * under;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `${prevKey()}|brushSeasonV1`;
  return (mat = m);
}

let rockIndex: { city: unknown; cells: Map<number, Rock[]> } | null = null;
function rocksNear(map: CityMap, x: number, y: number): Rock[] {
  if (rockIndex?.city !== map.city) {
    const cells = new Map<number, Rock[]>();
    for (const r of map.city.rocks) {
      for (let j = Math.floor((r.y - r.r) / RG); j <= Math.floor((r.y + r.r) / RG); j++) {
        for (let i = Math.floor((r.x - r.r) / RG); i <= Math.floor((r.x + r.r) / RG); i++) {
          const k = j * 4096 + i;
          let a = cells.get(k);
          if (!a) cells.set(k, (a = []));
          a.push(r);
        }
      }
    }
    rockIndex = { city: map.city, cells };
  }
  return rockIndex.cells.get(Math.floor(y / RG) * 4096 + Math.floor(x / RG)) ?? [];
}

let clearedCache: { city: City; rects: Rect[] } | null = null;
/** Areas inside wild zones that should stay free of wild brush: plowed crop strips, farmyards,
 *  farm buildings/drives, reserve sites, service lots, and grounds (ranches/zoos/depots). */
function clearedRects(city: City): Rect[] {
  if (clearedCache && clearedCache.city === city) return clearedCache.rects;
  const rects: Rect[] = [];
  for (const f of city.farms ?? []) {
    for (const fd of f.fields) rects.push(fd.rect);
    for (const b of f.buildings) rects.push(b.rect);
    if (f.yard) rects.push(f.yard);
    if (f.lawn) rects.push(f.lawn);
    if (f.drive) rects.push(f.drive);
    if (f.village) rects.push(f.village);
    if (f.tracks) rects.push(...f.tracks);
  }
  for (const b of city.buildings) rects.push(b.rect);
  for (const s of city.segs) if (s.ux === undefined) {
    const d = s.width / 2 + (s.sidewalk ?? 2.5);
    rects.push({ x0: Math.min(s.x0,s.x1)-d, y0: Math.min(s.y0,s.y1)-d,
      x1: Math.max(s.x0,s.x1)+d, y1: Math.max(s.y0,s.y1)+d });
  }
  for (const l of city.lots) {
    if (l.building || l.use === 'reserve' || l.use === 'airfield' || l.use === 'pad' || l.use === 'parking' || l.service !== undefined) {
      rects.push(l.rect);
    }
  }
  for (const g of city.grounds ?? []) rects.push(g.rect);
  clearedCache = { city, rects };
  return rects;
}

// Include the outer lobes, even when the center is on grass beside a curved walk.
export function touchesWalk(p: Patch, x: number, y: number, radius: number) {
  if (!rectContains(p,x,y,radius)) return false;
  if (inside(p,x,y)) return true;
  let a = p.points[p.points.length-1];
  for (const b of p.points) {
    const dx=b.x-a.x, dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy || 1)));
    if ((x-a.x-t*dx)**2+(y-a.y-t*dy)**2 <= radius*radius) return true;
    a=b;
  }
  return false;
}

/** The brush in one ground chunk, added to the scene; returns its meshes (to drop with the chunk). */
export function buildBrush(scene: THREE.Scene, map: CityMap, X0: number, Y0: number, size: number): THREE.InstancedMesh[] {
  const seed = map.city.seed;
  const cleared = clearedRects(map.city).filter(
    (r) => r.x1 >= X0 - 4 && r.x0 <= X0 + size + 4 && r.y1 >= Y0 - 4 && r.y0 <= Y0 + size + 4,
  );
  const walks = map.city.geography?.valley ? survey(map.city).walks.filter(
    r => r.x1 >= X0-5 && r.x0 <= X0+size+5 && r.y1 >= Y0-5 && r.y0 <= Y0+size+5) : [];
  const batch = new Batch(bushGeo(), brushMaterial(), { cast: false, receive: true });
  for (let cy = Y0; cy < Y0 + size; cy += CELL) {
    for (let cx = X0; cx < X0 + size; cx += CELL) {
      const z = map.zoneAt(cx + CELL / 2, cy + CELL / 2);
      const b = z >= 0 ? ZONES[z].wild?.brush : undefined;
      if (!b) continue;
      const rng = new Rng((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ seed) >>> 0);
      // Thick in the washes & field edges, thin on the tops.
      const h = relief(seed, cx + CELL / 2, cy + CELL / 2);
      const want = b.density * (CELL * CELL / 100) * (0.45 + (1 - h) * 1.45);
      const n = Math.floor(want + rng.next());
      for (let k = 0; k < n; k++) {
        const x = cx + rng.next() * CELL, y = cy + rng.next() * CELL;
        const s = rng.range(b.size[0], b.size[1]), color = rng.pick(b.colors), rot = rng.next() * 6.28;
        const radius = s*.78+.1;
        if (map.onRoad(x,y) || map.isWater(x,y) || map.zoneAt(x,y)!==z ||
            walks.some(p => touchesWalk(p,x,y,radius))) continue;
        if ([[radius,0],[-radius,0],[0,radius],[0,-radius]].some(([a,b]) =>
          map.onRoad(x+a,y+b) || map.isWater(x+a,y+b))) continue;
        if (map.shore.walks.some((w) => rectContains(w, x, y, radius))) continue;
        if (cleared.some((r) => rectContains(r, x, y, radius))) continue;
        // Not on a cliff face (world/terrain.ts).
        if (Math.abs(groundAt(x + 0.6, y) - groundAt(x - 0.6, y)) + Math.abs(groundAt(x, y + 0.6) - groundAt(x, y - 0.6)) > 1.2) continue;
        if (rocksNear(map, x, y).some((r) => (r.x - x) ** 2 + (r.y - y) ** 2 < (r.r + s * 0.5) ** 2)) continue;
        batch.add(x, groundAt(x, y) - 0.04, y, s, s * rng.range(0.62, 0.95), s * rng.range(0.84, 1.14), color, rot);
      }
    }
  }
  return batch.build(scene);
}
