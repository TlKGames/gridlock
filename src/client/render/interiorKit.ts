// What a walk-in room is made of (render/interiors.ts): its floor as a material (tiles and grout,
// a diner's checks, planks, sealed concrete, carpet, terrazzo), a dark cap along the top of each
// cut wall so the plan reads from above, and the pools of light its ceiling fixtures throw.
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import type { ParticleLayer } from './particles';
import { UNIT } from './instancing';

export type Pattern = 'tile' | 'check' | 'plank' | 'concrete' | 'carpet' | 'terrazzo' | 'lino';

const PATTERN: Record<Interior['layout'], Pattern> = {
  shop: 'tile', kiosk: 'tile', showroom: 'terrazzo', diner: 'check', club: 'concrete', saloon: 'plank', warehouse: 'concrete',
  bank: 'terrazzo', precinct: 'lino', tower: 'terrazzo', apartments: 'plank', casino: 'carpet', barroom: 'plank', arcade: 'carpet',
  home: 'plank', flats: 'plank', office: 'carpet', workshop: 'concrete', hospital: 'lino', terminal: 'terrazzo', barn: 'plank', stalls: 'plank',
  cells: 'concrete', mess: 'lino', sale: 'concrete', plant: 'concrete', orphanage: 'plank',
};
/** How many meters one repeat of each pattern covers. */
const PERIOD: Record<Pattern, number> = { tile: 1.2, check: 1, plank: 2.4, concrete: 4, carpet: 2, terrazzo: 1.6, lino: 1.2 };
const PX = 128;

/** Each pattern in light grays: the room's floor color tints it (the material's color). */
const painters: Record<Pattern, (c: CanvasRenderingContext2D, rng: Rng) => void> = {
  tile: (c) => grid(c, 2, '#c4c4c4'),
  lino: (c) => { c.fillStyle = '#ececec'; c.fillRect(0, 0, PX / 2, PX / 2); c.fillRect(PX / 2, PX / 2, PX / 2, PX / 2); grid(c, 2, '#d0d0d0'); },
  check: (c) => { c.fillStyle = '#7a7a7a'; c.fillRect(0, 0, PX / 2, PX / 2); c.fillRect(PX / 2, PX / 2, PX / 2, PX / 2); },
  plank: (c, rng) => {
    const rows = 12, h = PX / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rng.range(0, PX / 2);
      while (x < PX) {
        const w = rng.range(PX / 3, PX * 0.8), v = 225 + rng.range(-22, 22);
        c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x, r * h, w, h);
        c.fillStyle = '#9a9a9a'; c.fillRect(x, r * h, 1, h);
        x += w;
      }
      c.fillStyle = '#a8a8a8'; c.fillRect(0, r * h, PX, 1);
    }
  },
  concrete: (c, rng) => { speckle(c, rng, 1400, 2, 'rgba(0,0,0,0.05)'); c.fillStyle = '#b8b8b8'; c.fillRect(0, 0, PX, 1); c.fillRect(0, 0, 1, PX); },
  carpet: (c, rng) => { speckle(c, rng, 3000, 1, 'rgba(0,0,0,0.1)'); speckle(c, rng, 1200, 1, 'rgba(255,255,255,0.12)'); },
  terrazzo: (c, rng) => { speckle(c, rng, 260, 3, 'rgba(0,0,0,0.16)'); speckle(c, rng, 200, 3, 'rgba(255,255,255,0.5)'); grid(c, 1, '#cfcfcf'); },
};

function grid(c: CanvasRenderingContext2D, n: number, line: string): void {
  c.fillStyle = line;
  for (let k = 0; k < n; k++) { c.fillRect((k * PX) / n, 0, 2, PX); c.fillRect(0, (k * PX) / n, PX, 2); }
}
function speckle(c: CanvasRenderingContext2D, rng: Rng, n: number, r: number, color: string): void {
  c.fillStyle = color;
  for (let k = 0; k < n; k++) c.fillRect(rng.next() * PX, rng.next() * PX, r * rng.range(0.6, 1.4), r * rng.range(0.6, 1.4));
}

const textures = new Map<Pattern, THREE.CanvasTexture>();
function texture(p: Pattern): THREE.CanvasTexture {
  let t = textures.get(p);
  if (t) return t;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#f4f4f4';
  c.fillRect(0, 0, PX, PX);
  painters[p](c, new Rng(PX + p.length * 97));
  t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  textures.set(p, t);
  return t;
}

const unit = UNIT.box();
/** A room's floor slab over `r`, from `y` up `h`, in its venue's pattern (or `pattern`) tinted `color`. */
export function floorSlab(layout: Interior['layout'], r: Rect, y: number, h: number, color: string, pattern?: Pattern): THREE.Mesh {
  const p: Pattern = pattern ?? (WORLD.modern ? PATTERN[layout] ?? 'tile' : 'plank');
  const map = texture(p).clone();
  const w = r.x1 - r.x0, d = r.y1 - r.y0;
  map.repeat.set(w / PERIOD[p], d / PERIOD[p]);
  map.needsUpdate = true;
  const m = new THREE.Mesh(unit, new THREE.MeshLambertMaterial({ color, map }));
  m.position.set((r.x0 + r.x1) / 2, y, (r.y0 + r.y1) / 2);
  m.scale.set(w, h, d);
  // Indoors: the sun's shadows don't fall on a room's floor.
  m.receiveShadow = false;
  m.matrixAutoUpdate = false;
  m.updateMatrix();
  return m;
}

/** The color of the cap along a cut wall's top: the wall's own, much darker. */
export const CAP_SHADE = 0.42;

/** The fixtures' light by venue: a club's colored wash, cold strip lights where people work. */
const COOL: [number, number, number] = [0.82, 0.9, 1], WARM: [number, number, number] = [1, 0.9, 0.74];
const LIGHT: Partial<Record<Interior['layout'], [number, number, number]>> = {
  warehouse: COOL, workshop: COOL, precinct: COOL, office: COOL, showroom: COOL, shop: [0.92, 0.96, 1], kiosk: [0.92, 0.96, 1],
  club: [0.75, 0.35, 1], casino: [1, 0.78, 0.5],
};

/** Where a room's ceiling fixtures hang: a grid over it, at most about two dozen, spaced out in a
 *  big room (render/roomCeiling.ts hangs them there, the light pools fall under them). */
export function fixtureGrid(r: Rect): { pts: { x: number; y: number }[]; step: number } {
  const w = r.x1 - r.x0, d = r.y1 - r.y0;
  const step = Math.max(4.2, Math.sqrt((w * d) / 24));
  const nx = Math.max(1, Math.round(w / step)), ny = Math.max(1, Math.round(d / step));
  const pts: { x: number; y: number }[] = [];
  for (let a0 = 0; a0 < nx; a0++) for (let b0 = 0; b0 < ny; b0++) pts.push({ x: r.x0 + ((a0 + 0.5) * w) / nx, y: r.y0 + ((b0 + 0.5) * d) / ny });
  return { pts, step };
}

/** The color a venue's fixtures light it (0..1 each). */
export const lightOf = (layout: Interior['layout']): [number, number, number] => (WORLD.modern ? LIGHT[layout] ?? WARM : [1, 0.78, 0.5]);

/** Soft pools on the floor under the ceiling fixtures: faint by day, bright at night. */
export function lightPools(layer: ParticleLayer, i: Interior, night: number, base = 0): void {
  const { pts, step } = fixtureGrid(i.room);
  const [cr, cg, cb] = lightOf(i.layout);
  const a = 0.07 + 0.28 * night, size = step * 1.15;
  for (const p of pts) layer.put(p.x, p.y, base + 0.09, size, 1, 0, cr, cg, cb, a);
}
