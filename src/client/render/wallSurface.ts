// What a walk-in room's walls are made of, as a surface you see at eye level: smooth plaster with a
// faint trowel mottle, exposed brick, painted block, a diner's subway tile, striped or damask wallpaper,
// tongue-and-groove boards, raised wood panels, dressed stone. Each is a small pattern in near-white
// grays the wall's own color tints (raw brick carries its own color), laid on in world meters so it
// runs on unbroken from wall to wall and round the corners. render/interiors.ts batches the room's
// walls with one, and its lower finish (wallFinish.ts) with another.
import * as THREE from 'three';
import { Rng } from '../../shared/rng';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';

export type Surface = 'plaster' | 'brick' | 'paintedBrick' | 'block' | 'tile' | 'stripe' | 'damask' | 'boards' | 'panel' | 'stone';

/** The upper wall by venue (a home or flat picks its own, see surfaceOf). */
const UPPER: Partial<Record<Interior['layout'], Surface>> = {
  diner: 'tile', barroom: 'brick', club: 'paintedBrick', saloon: 'boards', casino: 'damask', arcade: 'paintedBrick',
  warehouse: 'block', workshop: 'block', precinct: 'block',
};
/** The lower finish (the dado up to its rail), where the venue has one. */
const LOWER: Partial<Record<Interior['layout'], Surface>> = {
  diner: 'tile', barroom: 'panel', saloon: 'boards', casino: 'panel', bank: 'stone', tower: 'stone',
  precinct: 'block', warehouse: 'block', workshop: 'block',
};
const HOMES: Surface[] = ['plaster', 'stripe', 'damask', 'plaster', 'stripe'];

/** The room's upper wall surface; `k` (the room's index) varies homes room to room. */
export function surfaceOf(i: Interior, k: number): Surface {
  if (!WORLD.modern) return 'stripe';
  if (i.layout === 'home' || i.layout === 'flats') return HOMES[k % HOMES.length];
  return UPPER[i.layout] ?? 'plaster';
}
/** The room's lower finish surface. */
export const lowerOf = (i: Interior): Surface => (WORLD.modern ? LOWER[i.layout] ?? 'plaster' : 'boards');

/** The color to batch a wall in: its own, but raw brick mostly shows the brick's. */
export function tintOf(s: Surface, wall: string): string {
  if (s !== 'brick') return wall;
  return '#' + new THREE.Color('#ffffff').lerp(new THREE.Color(wall), 0.25).getHexString();
}

const PX = 256;
/** How many meters one repeat covers, across and up. */
const PERIOD: Record<Surface, [number, number]> = {
  plaster: [2, 2], brick: [1.2, 1.2], paintedBrick: [1.2, 1.2], block: [1.6, 1.6], tile: [0.6, 0.6],
  stripe: [0.5, 0.5], damask: [0.6, 0.6], boards: [1, 1], panel: [0.6, 1], stone: [1.2, 0.6],
};

type Ctx = CanvasRenderingContext2D;
/** A rect, wrapped round the tile's edges so the pattern repeats seamlessly. */
function rect(c: Ctx, x: number, y: number, w: number, h: number): void {
  for (const dx of [-PX, 0, PX]) for (const dy of [-PX, 0, PX]) c.fillRect(x + dx, y + dy, w, h);
}
const grey = (v: number, a = 1) => `rgba(${v | 0},${v | 0},${v | 0},${a})`;
function speckle(c: Ctx, rng: Rng, n: number, size: number, color: string): void {
  c.fillStyle = color;
  for (let k = 0; k < n; k++) c.fillRect(rng.next() * PX, rng.next() * PX, size * rng.range(0.6, 1.4), size * rng.range(0.6, 1.4));
}
/** Soft blotches: a trowelled or weathered look. */
function mottle(c: Ctx, rng: Rng, n: number, dark: number, light: number): void {
  for (let k = 0; k < n; k++) {
    const x = rng.next() * PX, y = rng.next() * PX, r = rng.range(14, 48), d = rng.chance(0.5);
    for (const dx of [-PX, 0, PX]) for (const dy of [-PX, 0, PX]) {
      const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, d ? `rgba(0,0,0,${dark})` : `rgba(255,255,255,${light})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
}
/** Courses of units `w` by `h` px, every other course offset half a unit, `gap` px of joint. */
function bond(c: Ctx, rng: Rng, w: number, h: number, gap: number, joint: string, unit: (rng: Rng) => string): void {
  c.fillStyle = joint;
  c.fillRect(0, 0, PX, PX);
  for (let row = 0; row < PX / h; row++) {
    for (let x = row % 2 ? -w / 2 : 0; x < PX; x += w) {
      c.fillStyle = unit(rng);
      rect(c, x + gap / 2, row * h + gap / 2, w - gap, h - gap);
    }
  }
}

const painters: Record<Surface, (c: Ctx, rng: Rng) => void> = {
  plaster: (c, rng) => { mottle(c, rng, 24, 0.012, 0.025); speckle(c, rng, 1600, 1, 'rgba(0,0,0,0.02)'); },
  brick: (c, rng) => {
    bond(c, rng, 64, 16, 3, '#c4beb4', (r) => `rgb(${r.range(140, 185) | 0},${r.range(62, 92) | 0},${r.range(48, 70) | 0})`);
    speckle(c, rng, 2200, 1.5, 'rgba(0,0,0,0.12)');
    speckle(c, rng, 700, 1.5, 'rgba(255,230,200,0.12)');
    mottle(c, rng, 12, 0.08, 0.05);
  },
  paintedBrick: (c, rng) => { bond(c, rng, 64, 16, 3, grey(205), (r) => grey(r.range(236, 250))); speckle(c, rng, 1500, 1.2, 'rgba(0,0,0,0.05)'); },
  block: (c, rng) => { bond(c, rng, 64, 32, 3, grey(200), (r) => grey(r.range(232, 244))); speckle(c, rng, 3500, 1.2, 'rgba(0,0,0,0.06)'); },
  tile: (c, rng) => {
    bond(c, rng, 64, 32, 3, grey(196), (r) => grey(r.range(242, 252)));
    // A glaze highlight along each tile's top edge.
    c.fillStyle = 'rgba(255,255,255,0.6)';
    for (let row = 0; row < PX / 32; row++) for (let x = row % 2 ? -32 : 0; x < PX; x += 64) rect(c, x + 4, row * 32 + 3, 56, 3);
  },
  stripe: (c, rng) => {
    c.fillStyle = grey(236);
    for (let x = 0; x < PX; x += 64) { c.fillRect(x, 0, 28, PX); }
    c.fillStyle = grey(210);
    for (let x = 0; x < PX; x += 64) { c.fillRect(x + 36, 0, 2, PX); c.fillRect(x + 42, 0, 2, PX); }
    speckle(c, rng, 800, 1, 'rgba(0,0,0,0.02)');
  },
  damask: (c, rng) => {
    // A fine diamond trellis with a small four-petal flower where its lines cross, faintly darker
    // than the ground.
    c.strokeStyle = 'rgba(0,0,0,0.06)';
    c.lineWidth = 2;
    for (let k = -2; k <= 2; k++) {
      c.beginPath(); c.moveTo(k * 128, 0); c.lineTo(k * 128 + PX, PX); c.stroke();
      c.beginPath(); c.moveTo(k * 128 + PX, 0); c.lineTo(k * 128, PX); c.stroke();
    }
    c.fillStyle = 'rgba(0,0,0,0.07)';
    for (const [x0, y0] of [[0, 0], [128, 128], [0, 128], [128, 0], [64, 64], [192, 192], [64, 192], [192, 64]]) {
      const cross = (x0 + y0) % 128 === 0;
      for (const dx of [-PX, 0, PX]) for (const dy of [-PX, 0, PX]) {
        const x = x0 + dx, y = y0 + dy;
        if (cross) for (let p = 0; p < 4; p++) { c.beginPath(); c.ellipse(x + Math.cos(p * Math.PI / 2) * 7, y + Math.sin(p * Math.PI / 2) * 7, 6, 3.5, p * Math.PI / 2, 0, Math.PI * 2); c.fill(); }
        else { c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill(); }
      }
    }
    speckle(c, rng, 600, 1, 'rgba(0,0,0,0.02)');
  },
  boards: (c, rng) => {
    for (let x = 0; x < PX; x += 32) {
      c.fillStyle = grey(rng.range(212, 244)); c.fillRect(x, 0, 32, PX);
      c.fillStyle = 'rgba(0,0,0,0.05)';
      for (let k = 0; k < 4; k++) c.fillRect(x + rng.range(3, 28), 0, 1, PX);
      c.fillStyle = grey(150); c.fillRect(x, 0, 2, PX);
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x + 2, 0, 1, PX);
    }
  },
  panel: (c) => {
    // One raised panel per repeat: the frame (stiles and rails), a bevel lit from above, the field.
    const m = 28, b = 10;
    c.fillStyle = grey(230); c.fillRect(m, m, PX - 2 * m, PX - 2 * m);
    c.fillStyle = grey(255); c.fillRect(m, m, PX - 2 * m, b); c.fillRect(m, m, b, PX - 2 * m);
    c.fillStyle = grey(196); c.fillRect(m, PX - m - b, PX - 2 * m, b); c.fillRect(PX - m - b, m, b, PX - 2 * m);
    c.fillStyle = grey(170); c.fillRect(m - 2, m - 2, PX - 2 * m + 4, 2); c.fillRect(m - 2, m - 2, 2, PX - 2 * m + 4);
  },
  stone: (c, rng) => {
    bond(c, rng, 128, 128, 3, grey(222), (r) => grey(r.range(228, 248)));
    speckle(c, rng, 2600, 1.4, 'rgba(0,0,0,0.05)');
    speckle(c, rng, 900, 1.4, 'rgba(255,255,255,0.3)');
  },
};

const materials = new Map<Surface, THREE.MeshLambertMaterial>();

/** The batched walls' material for a surface (shared by every room that uses it). */
export function wallMaterial(s: Surface): THREE.MeshLambertMaterial {
  let m = materials.get(s);
  if (m) return m;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = grey(246);
  c.fillRect(0, 0, PX, PX);
  painters[s](c, new Rng(7919 + s.length * 131 + s.charCodeAt(0)));
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  m = new THREE.MeshLambertMaterial({ map });
  const period = { value: new THREE.Vector2(...PERIOD[s]) };
  // World-space UVs: along the wall (x or z by which way the face looks) and up it.
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWallPeriod = period;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uWallPeriod;\nvarying vec2 vWallUv;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wallP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wallP = instanceMatrix * wallP;
        #endif
        wallP = modelMatrix * wallP;
        vec3 wallN = abs(objectNormal);
        vWallUv = (wallN.x > 0.5 ? wallP.zy : wallN.z > 0.5 ? wallP.xy : wallP.xz) / uWallPeriod;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWallUv;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vWallUv);');
  };
  m.customProgramCacheKey = () => 'wall-surface';
  materials.set(s, m);
  return m;
}
