// What each door (world/doors.ts) looks like: a glazed shopfront door in an aluminum frame with a
// push bar, a paneled door painted or in timber for rooms and homes, a steel door to the stairs and
// out onto a roof, and a saloon's batwing doors swinging at chest height. Each leaf is built hinged
// at its local origin, running along +x, its faces toward ±z.
import { facadeGlass } from './facadeGlass';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Door } from '../../shared/world/doors';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';

export type DoorLook = 'glass' | 'panel' | 'timber' | 'steel' | 'batwing' | 'barn';

const box = new THREE.BoxGeometry(1, 1, 1).translate(0.5, 0.5, 0);
const mats = new Map<string, THREE.Material>();
const mat = (color: string, glass = false): THREE.Material => {
  const key = color + (glass ? 'g' : '');
  let m = mats.get(key);
  if (!m) {
    m = glass
      ? new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.32, roughness: 0.08, metalness: 0.1, depthWrite: false })
      : new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: color === STEEL || color === ALU ? 0.55 : 0.05 });
    if (glass) facadeGlass(m, false, true);
    mats.set(key, m);
  }
  return m;
};
const ALU = '#9aa0a6', STEEL = '#6f767d', BAR = '#c9ccd0', BRASS = '#b0904a';
const HOMES = new Set<Interior['layout']>(['home', 'flats', 'apartments']);
const PUBLIC = new Set<Interior['layout']>(['shop', 'kiosk', 'showroom', 'diner', 'bank', 'tower', 'hospital', 'precinct', 'office', 'casino','newsroom','vet','post_office','city_hall','law_office','bail_bonds','terminal','seafood']);

/** The look of a door in room `i`. */
export function lookOf(d: Door, i: Interior): DoorLook {
  if (d.sliding) return 'barn';
  if (d.roof) return 'steel';
  if (!WORLD.modern) return d.street && i.layout === 'saloon' ? 'batwing' : 'timber';
  if (i.stairs && d.x > i.stairs.rect.x0 - 1 && d.x < i.stairs.rect.x1 + 1 && d.y > i.stairs.rect.y0 - 1 && d.y < i.stairs.rect.y1 + 1 && d.f === i.stairs.f) return 'steel';
  if (d.street && (i.layout==='workshop' || i.layout==='warehouse' || i.layout==='plant')) return 'steel';
  if (d.f > 0) return HOMES.has(i.layout) ? 'timber' : 'panel';
  if (d.street) return HOMES.has(i.layout) || i.generic && !PUBLIC.has(i.layout) ? 'timber' : PUBLIC.has(i.layout) ? 'glass' : 'panel';
  return HOMES.has(i.layout) ? 'timber' : 'panel';
}

/** One leaf, `w` wide and `h` tall, hinged at the origin. `paint`: a panel door's color. */
export function leaf(look: DoorLook, w: number, h: number, paint: string): THREE.Group {
  // Only parts of one rigid leaf share a draw. Keep panes separate for blending.
  const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const finish = () => {
    const g = new THREE.Group();
    for (const [material, pieces] of parts) {
      const mesh = new THREE.Mesh(pieces.length === 1 ? pieces[0] : mergeGeometries(pieces)!, material);
      mesh.castShadow = !material.transparent;
      g.add(mesh);
    }
    return g;
  };
  const part = (x0: number, x1: number, y0: number, y1: number, t: number, m: THREE.Material, z = 0) => {
    let pieces = parts.get(m);
    if (!pieces) parts.set(m, pieces = []);
    pieces.push(box.clone().scale(x1 - x0, y1 - y0, t).translate(x0, y0, z));
  };
  const handle = (x: number, y: number, color: string) => { for (const s of [-1, 1]) part(x - 0.06, x + 0.06, y - 0.015, y + 0.015, 0.03, mat(color), s * 0.04); };
  const T = 0.045, gap = 0.012;
  w -= gap;
  if (look === 'barn') {
    const trim = mat('#f6ebd3');
    for (let j=0; j<9; j++) part(j*w/9, (j+1)*w/9, 0, h, .085, mat(j%2?'#983731':'#a33e32'));
    for (const x of [0,w-.09]) part(x,x+.09,0,h,.13,trim);
    for (const y of [0,h/2-.045,h-.09]) part(0,w,y,y+.09,.135,trim);
    const a = w-.16, b = h/2-.13;
    for (const y of [h/4,3*h/4]) for (const sign of [-1,1]) {
      const length = Math.hypot(a,b);
      parts.get(trim)!.push(box.clone().translate(-.5,-.5,0).scale(length,.075,.11)
        .rotateZ(sign*Math.atan2(b,a)).translate(w/2,y,0));
    }
    for(const s of [-1,1]) part(w-.22,w-.17,1,1.4,.05,mat(STEEL),s*.08);
    return finish();
  }
  if (look === 'glass') {
    // Aluminum stiles and rails round a single pane, a push bar across it.
    const f = mat(ALU), st = 0.07;
    part(0, st, 0, h, T, f); part(w - st, w, 0, h, T, f);
    part(st, w - st, 0, 0.22, T, f); part(st, w - st, h - st, h, T, f);
    part(st, w - st, 0.22, h - st, 0.012, mat('#b8d4dc', true));
    for (const s of [-1, 1]) part(0.12, w - 0.12, 1.0, 1.04, 0.035, mat(BAR), s * 0.045);
    return finish();
  }
  if (look === 'batwing') {
    // Louvred half-doors at chest height, slats lit by the gaps between them.
    const wood = mat('#7a5232'), dark = mat('#3e2a18');
    part(0, 0.06, 0.55, 1.65, 0.04, wood); part(w - 0.06, w, 0.55, 1.65, 0.04, wood);
    part(0.06, w - 0.06, 0.55, 0.65, 0.04, wood); part(0.06, w - 0.06, 1.5, 1.65, 0.04, wood);
    for (let y = 0.7; y < 1.45; y += 0.09) part(0.06, w - 0.06, y, y + 0.05, 0.025, dark);
    return finish();
  }
  if (look === 'steel') {
    part(0, w, 0, h, T, mat(STEEL));
    part(w - 0.16, w - 0.1, 0.95, 1.08, 0.08, mat(BAR));
    part(0.08, w - 0.08, 1.55, 1.95, 0.05, mat('#2d3135'));
    return finish();
  }
  // Panelled: the slab, then raised panels a hair proud on each face, the handle on the far edge.
  const c = look === 'timber' ? '#6b4a2e' : paint;
  part(0, w, 0, h, T, mat(c));
  const raised = mat(look === 'timber' ? '#5d3f26' : shade(paint, 0.93));
  for (const s of [-1, 1]) {
    part(0.12, w - 0.12, 0.18, h * 0.42, 0.006, raised, s * (T / 2 + 0.002));
    part(0.12, w - 0.12, h * 0.5, h - 0.16, 0.006, raised, s * (T / 2 + 0.002));
  }
  handle(w - 0.12, 1.02, look === 'timber' ? BRASS : BAR);
  return finish();
}

const tmp = new THREE.Color();
const shade = (c: string, k: number) => '#' + tmp.set(c).multiplyScalar(k).getHexString();

/** A panel door's paint, by the room's walls: a shade off them, the way a decorator picks it. */
export const paintOf = (wall: string): string => shade(wall, 0.9);
