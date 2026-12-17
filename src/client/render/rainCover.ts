import * as THREE from 'three';
import type { Rect } from '../../shared/math';

// Static roofs are registered by their builders, independent of camera cutaways and LOD.
const CELL = 64, SIZE = 512;
const scenes = new WeakMap<THREE.Scene, RainIndex>();
export function rainIndex(scene: THREE.Scene) {
  let index = scenes.get(scene);
  if (!index) scenes.set(scene, index = new RainIndex());
  return index;
}

type Surface = Rect & { h: number; dx: number; dy: number; shear: number };
const key = (x: number, y: number) => x * 65536 + y;
type Layer = Map<number, Surface[]>;

export class RainIndex {
  readonly layers = new Map<string, Layer>();
  revision = 0;

  /** Rebuilding or removing a source drops its previous footprints, including moved edges. */
  replace(name: string) {
    const layer: Layer = new Map();
    this.layers.set(name, layer);
    this.revision++;
    return new Roofs(layer, this);
  }
}

export class Roofs {
  constructor(private layer: Layer, private index: RainIndex) {}

  /** Plane height at the low x/y corner, gradients in metres per metre. A bridge
   *  segment can also shift sideways along its length. */
  add(r: Rect, h: number, dx = 0, dy = 0, shear = 0) {
    if (r.x1 <= r.x0 || r.y1 <= r.y0) return;
    const roof = { ...r, h, dx, dy, shear };
    const shift = shear * (r.y1 - r.y0);
    const left = Math.floor((r.x0 + Math.min(0, shift)) / CELL);
    const right = Math.floor((r.x1 + Math.max(0, shift)) / CELL);
    for (let y = Math.floor(r.y0 / CELL); y <= Math.floor(r.y1 / CELL); y++) {
      for (let x = left; x <= right; x++) {
        const k = key(x, y);
        const bin = this.layer.get(k);
        if (bin) bin.push(roof); else this.layer.set(k, [roof]);
      }
    }
    this.index.revision++;
  }

  /** Rectangular deck or canopy, in Three's (x, height, z) coordinates. */
  quad([a, b, , d]: readonly (readonly number[])[]) {
    const u = a[0] === b[0] ? d : b, v = u === b ? d : b;
    if (u[0] === a[0] || v[2] === a[2]) return;
    const x0 = Math.min(a[0], u[0]), y0 = Math.min(a[2], v[2]);
    const dx = (u[1] - a[1]) / (u[0] - a[0]), dy = (v[1] - a[1]) / (v[2] - a[2]);
    this.add({ x0, y0, x1: Math.max(a[0], u[0]), y1: Math.max(a[2], v[2]) },
      a[1] + dx * (x0 - a[0]) + dy * (y0 - a[2]), dx, dy);
  }
}

/** Local, north-aligned highest surface. Only rebuilt on a cell crossing, zoom tier
 *  change or geometry edit. One nearest sample clips even a slanted streak at an edge. */
export class RainCover {
  readonly frame = new THREE.Vector3();
  private heights = new Float32Array(SIZE * SIZE);
  readonly texture = new THREE.DataTexture(this.heights, SIZE, SIZE, THREE.RedFormat, THREE.FloatType);
  private revision = -1;
  private seen = new Set<Surface>();

  constructor(private index: RainIndex) {}

  update(x: number, y: number, tile: number) {
    // Leave a border for wind drift, the tail of a streak and camera motion.
    const step = tile / 4, span = tile + step + 40;
    const x0 = Math.round(x / step) * step - span / 2, y0 = Math.round(y / step) * step - span / 2;
    if (this.revision === this.index.revision && this.frame.x === x0 && this.frame.y === y0 && this.frame.z === span) return;
    this.revision = this.index.revision;
    this.frame.set(x0, y0, span);
    this.heights.fill(0);
    this.seen.clear();
    for (const layer of this.index.layers.values()) {
      for (let j = Math.floor(y0 / CELL); j <= Math.floor((y0 + span) / CELL); j++) {
        for (let i = Math.floor(x0 / CELL); i <= Math.floor((x0 + span) / CELL); i++) {
          const bin = layer.get(key(i, j));
          if (!bin) continue;
          for (const r of bin) {
            if (this.seen.has(r)) continue;
            this.seen.add(r);
            this.paint(r, x0, y0, span / SIZE);
          }
        }
      }
    }
    this.texture.needsUpdate = true;
  }

  private paint(r: Surface, x: number, y: number, cell: number) {
    const first = Math.max(0, Math.ceil((r.y0 - y) / cell - .5));
    const end = Math.min(SIZE, Math.ceil((r.y1 - y) / cell - .5));
    for (let j = first; j < end; j++) {
      const along = y + (j + .5) * cell - r.y0;
      const left = r.x0 + r.shear * along - x;
      const begin = Math.max(0, Math.ceil(left / cell - .5));
      const last = Math.min(SIZE, Math.ceil((left + r.x1 - r.x0) / cell - .5));
      let h = r.h + r.dy * along + r.dx * ((begin + .5) * cell - left);
      for (let i = begin; i < last; i++, h += r.dx * cell) {
        const at = j * SIZE + i;
        if (h > this.heights[at]) this.heights[at] = h;
      }
    }
  }
}
