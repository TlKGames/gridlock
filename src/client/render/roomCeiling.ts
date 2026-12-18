import { FLOOR_H, UPPER_WALL_H, groundOf } from '../../shared/world/levels';
// A walk-in room's ceiling, seen only from your own eyes (first person, or sat down: render/
// seatView.ts brings the view down; top-down play has the roof off, so render/interiors.ts shows
// this only then): the ceiling in the venue's finish and the fittings that light the room. Shops,
// offices and the hospital get recessed fluorescent panels; warehouses beams and hanging tube
// lights; bars, diners, casinos and homes small downlights, with pendants hung low over the tables,
// the bar and the counter, and a long billiard lamp over every pool table. An older era hangs oil
// lamps from timber beams. Drawn unlit (the fittings glow, the ceiling holds the room's light), as
// one mesh per room.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rect } from '../../shared/math';
import type { Interior, Prop, PropKind } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { fixtureGrid, lightOf } from './interiorKit';
import { ceilingHole } from './stairFlights';

/** What lights the room from the ceiling grid: panels, tubes, downlights, lamps (pendants on the
 *  grid too), or a club's few dim pin-spots. */
type Fit = 'panel' | 'tube' | 'down' | 'lamp' | 'pin';
interface Style {
  /** The ceiling's color as it reads, lit by the room. */
  ceil: string; fit: Fit;
  /** Pendants hung over these pieces, in this shade's color. */
  over?: PropKind[]; shade?: string;
  /** Beams across the room's short way, this color. */
  beams?: string;
}

const TILE = '#b9b7af';
const STYLE: Record<Interior['layout'], Style> = {
  shop: { ceil: TILE, fit: 'panel' }, kiosk: { ceil: TILE, fit: 'panel' }, office: { ceil: '#cfcfca', fit: 'panel' },
  showroom: { ceil: '#e2e5e7', fit: 'panel' }, bank: { ceil: '#ddd7c8', fit: 'panel' }, precinct: { ceil: '#cbcece', fit: 'panel' },
  hospital: { ceil: '#dde3e1', fit: 'panel' },
  // Public counters and offices. Keep fixtures flush above queues and security arches.
  courthouse: { ceil: '#ded5bf', fit: 'down' }, city_hall: { ceil: '#e1daca', fit: 'panel' },
  post_office: { ceil: '#d2d4ce', fit: 'panel' }, newsroom: { ceil: '#c7c9c5', fit: 'panel' },
  bail_bonds: { ceil: '#bfb8a6', fit: 'panel' }, law_office: { ceil: '#d8d0bd', fit: 'panel' },
  race_office: { ceil: '#c4cbd0', fit: 'panel' }, vet: { ceil: '#dbe4e1', fit: 'panel' },
  jail: { ceil: '#a3a59f', fit: 'panel' }, prison: { ceil: '#929993', fit: 'panel' },
  seafood: { ceil: '#a2b2b4', fit: 'tube' },
  // Leave the stages as the main light source. No pendants over the performers.
  stripclub_dive: { ceil: '#181115', fit: 'pin' }, stripclub: { ceil: '#15101d', fit: 'pin' },
  stripclub_vip: { ceil: '#20121d', fit: 'pin' },
  // An airport terminal: a high white ceiling of panels, the bar's tables under pendants.
  terminal: { ceil: '#e4e6e6', fit: 'panel', over: ['bar'], shade: '#2f3b4c' },
  warehouse: { ceil: '#46484b', fit: 'tube', beams: '#2c2e31' }, workshop: { ceil: '#46484b', fit: 'tube', beams: '#2c2e31' },
  // (A barn's ceiling is its model's loft floor; only its lights are used.)
  barn: { ceil: '#6a4a30', fit: 'lamp', beams: '#3a2818' }, stalls: { ceil: '#6a4a30', fit: 'lamp', beams: '#3a2818' },
  cells: { ceil: '#8f8a80', fit: 'tube', beams: '#5d6a62' }, mess: { ceil: '#d6d4cc', fit: 'panel' }, plant: { ceil: '#c9cccc', fit: 'tube', beams: '#7a8084' },
  sale: { ceil: '#6a5a44', fit: 'lamp', beams: '#3a2e22' }, orphanage: { ceil: '#ddd3bd', fit: 'panel' },
  diner: { ceil: '#ddd1bb', fit: 'down', over: ['table', 'counter'], shade: '#b4b9bf' },
  barroom: { ceil: '#2a1d15', fit: 'down', over: ['table', 'bar'], shade: '#1f4d2e', beams: '#1a110b' },
  saloon: { ceil: '#3a2818', fit: 'lamp', over: ['table', 'bar'], shade: '#7a5a2a', beams: '#22160c' },
  casino: { ceil: '#2c1517', fit: 'down', over: ['table'], shade: '#6a1a22' },
  club: { ceil: '#121016', fit: 'pin' },
  // An arcade: dark, a few pin spots, the cabinets' screens the real light.
  arcade: { ceil: '#0d0b14', fit: 'pin' },
  tower: { ceil: '#d8dbdd', fit: 'down' }, apartments: { ceil: '#d8d1c4', fit: 'down' },
  home: { ceil: '#ded7ca', fit: 'down', over: ['table'], shade: '#d9d2c4' }, flats: { ceil: '#dbd6cb', fit: 'down', over: ['table'], shade: '#d9d2c4' },
};
/** An older era: boarded ceilings on timber beams, oil lamps hung everywhere. */
const OLD: Style = { ceil: '#4a3826', fit: 'lamp', over: ['table', 'bar', 'counter'], shade: '#7a5a2a', beams: '#2a1c10' };
const POOL_LAMP = '#1f4d2e', BRASS = '#9a7a3a', CORD = '#1a1a1a', FRAME = '#b9b9b3';

const tmp = new THREE.Color();
const hex = (r: number, g: number, b: number) => '#' + tmp.setRGB(r, g, b, THREE.SRGBColorSpace).getHexString();

/** The ceiling and its fittings for a ground-floor room, as one mesh. */
export function roomCeiling(i: Interior): THREE.Mesh | null {
  const st = WORLD.modern ? STYLE[i.layout] ?? STYLE.office : OLD;
  const parts: THREE.BufferGeometry[] = [];
  const box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string) => {
    if (x1 - x0 < 0.001 || z1 - z0 < 0.001 || y1 - y0 < 0.001) return;
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    paint(g, color);
    parts.push(g);
  };
  const disc = (x: number, z: number, r0: number, r1: number, y0: number, y1: number, color: string) => {
    const g = new THREE.CylinderGeometry(r0, r1, y1 - y0, 12).translate(x, (y0 + y1) / 2, z);
    paint(g, color);
    parts.push(g);
  };
  const r = i.room, H = i.wallH, [lr, lg, lb] = lightOf(i.layout);
  const glow = hex(Math.min(1, 0.55 + lr * 0.45), Math.min(1, 0.55 + lg * 0.45), Math.min(1, 0.55 + lb * 0.45));
  // The ceiling itself, a hair under the wall tops: open over a stairwell's flights (render/stairFlights.ts).
  const well = ceilingHole(i);
  for (const c of well ? [{ ...r, y1: well.y0 }, { ...r, y0: well.y1 }, { x0: r.x0, x1: well.x0, y0: well.y0, y1: well.y1 }, { x0: well.x1, x1: r.x1, y0: well.y0, y1: well.y1 }] : [r]) box(c.x0, c.y0, c.x1, c.y1, H - 0.03, H - 0.01, st.ceil);
  const wide = r.x1 - r.x0 >= r.y1 - r.y0;
  const { pts, step } = fixtureGrid(r);
  // Set shallow cross beams between rows of lights in large public halls.
  const civic = ['courthouse','city_hall','bail_bonds','tower','showroom','apartments','terminal'].includes(i.layout);
  if (WORLD.modern && civic && H >= 2.7) {
    const length = wide ? r.x1-r.x0 : r.y1-r.y0;
    const bays = Math.round(length / step);
    const trim = i.layout === 'courthouse' || i.layout === 'city_hall' ? '#ac9471' : '#98a3aa';
    for (let j = 1; j < bays; j++) {
      const b = (wide ? r.x0 : r.y0) + length * j / bays;
      if (well && (wide ? b > well.x0-.2 && b < well.x1+.2 : b > well.y0-.2 && b < well.y1+.2)) continue;
      if (wide) box(b-.12,r.y0,b+.12,r.y1,H-.16,H-.03,trim);
      else box(r.x0,b-.12,r.x1,b+.12,H-.16,H-.03,trim);
    }
  }
  if (st.beams) for (const b of across(r, !wide, 3.0)) {
    if (well && (wide ? b > well.x0-.08 && b < well.x1+.08 : b > well.y0-.08 && b < well.y1+.08)) continue;
    if (wide) box(b - 0.08, r.y0, b + 0.08, r.y1, H - 0.25, H - 0.03, st.beams);
    else box(r.x0, b - 0.08, r.x1, b + 0.08, H - 0.25, H - 0.03, st.beams);
  }
  for (const p of pts) {
    if (well && p.x > well.x0 - 0.7 && p.x < well.x1 + 0.7 && p.y > well.y0 - 0.7 && p.y < well.y1 + 0.7) continue;
    if (st.fit === 'panel') {
      // A recessed troffer, its long side along the room: the frame, then the diffuser.
      const [hx, hz] = wide ? [0.62, 0.32] : [0.32, 0.62];
      box(p.x - hx, p.y - hz, p.x + hx, p.y + hz, H - 0.04, H - 0.03, FRAME);
      box(p.x - hx + 0.04, p.y - hz + 0.04, p.x + hx - 0.04, p.y + hz - 0.04, H - 0.045, H - 0.04, glow);
    } else if (st.fit === 'tube') {
      // A twin-tube batten on chains, 2.4 m long, over an aisle: moved off the racks, or turned to
      // run down the aisle, wherever it's clear.
      const y = H - 0.5, spot = clearOf(i, p.x, p.y, wide, y);
      if (!spot) continue;
      const [hx, hz] = spot.onX ? [1.2, 0.09] : [0.09, 1.2], { x, z } = spot;
      box(x - hx, z - hz, x + hx, z + hz, y + 0.03, y + 0.1, '#5a5d61');
      box(x - (spot.onX ? hx - 0.03 : hx * 0.6), z - (spot.onX ? hz * 0.6 : hz - 0.03), x + (spot.onX ? hx - 0.03 : hx * 0.6), z + (spot.onX ? hz * 0.6 : hz - 0.03), y, y + 0.03, glow);
      for (const s of [-0.8, 0.8]) {
        const cx = spot.onX ? x + hx * s : x, cz = spot.onX ? z : z + hz * s;
        box(cx - 0.008, cz - 0.008, cx + 0.008, cz + 0.008, y + 0.1, H - 0.03, CORD);
      }
    } else if (st.fit === 'down') {
      // Four recessed downlights round each grid point, so they fall about half a grid apart.
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const x = p.x + (dx * step) / 4, z = p.y + (dz * step) / 4;
        if (x < r.x0 + 0.3 || x > r.x1 - 0.3 || z < r.y0 + 0.3 || z > r.y1 - 0.3) continue;
        disc(x, z, 0.1, 0.1, H - 0.04, H - 0.03, FRAME);
        disc(x, z, 0.07, 0.07, H - 0.045, H - 0.04, glow);
      }
    } else if (st.fit === 'lamp') {
      if (tallUnder(i, p.x - 0.2, p.y - 0.2, p.x + 0.2, p.y + 0.2, 2.0)) continue;
      pendant(disc, box, p.x, p.y, H, st.shade ?? BRASS, glow);
    } else {
      disc(p.x, p.y, 0.05, 0.05, H - 0.05, H - 0.03, '#2a2830');
      disc(p.x, p.y, 0.035, 0.035, H - 0.055, H - 0.05, '#6a5a8a');
    }
  }
  // Pendants over the tables, along the bar and the counter; billiard lamps over the pool tables.
  for (const p of i.props) {
    if (p.kind === 'pool') { poolLamp(box, p.rect, H, glow); continue; }
    if (!st.over?.includes(p.kind)) continue;
    for (const c of along(p)) pendant(disc, box, c.x, c.y, H, st.shade ?? BRASS, glow);
  }
  if (!parts.length) return null;
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ vertexColors: true }));
  for (const g of parts) g.dispose();
  return mesh;
}

/** The open room's own light, from its ceiling, seen at eye level: with the roof off for top-down play
 *  the sun lights the room, and a wall or a face turned from it goes black. One light, made once
 *  (a light added later would recompile every material), off until it's wanted. */
export class RoomFill {
  private light = new THREE.PointLight('#ffffff', 0, 1, 0);
  constructor(scene: THREE.Scene) { scene.add(this.light); }

  /** `i` the open room (or none), `on` whether the view's at your eyes, `night` 0..1. */
  set(i: Interior | undefined, on: boolean, night: number, base = 0, f = 0): void {
    if (!i || !on) { this.light.intensity = 0; return; }
    const upper = i.floors[f - 1], r = upper?.rect ?? i.room;
    const [lr, lg, lb] = lightOf(i.layout);
    const center = groundOf((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
    const ceiling = upper ? f * FLOOR_H + UPPER_WALL_H : i.wallH;
    this.light.position.set(center.x, base + ceiling - .3, center.y);
    this.light.distance = Math.hypot(r.x1 - r.x0, r.y1 - r.y0) * 0.6 + 2;
    this.light.color.setRGB(lr, lg, lb, THREE.SRGBColorSpace);
    this.light.intensity = (i.layout === 'club' ? 0.35 : 1.1) + 0.5 * night;
  }
}

/** Whether anything standing in the rect reaches up past `y` (a rack, a shelf, a wall). */
function tallUnder(i: Interior, x0: number, z0: number, x1: number, z1: number, y: number): boolean {
  const hit = (r: Rect) => r.x0 < x1 && r.x1 > x0 && r.y0 < z1 && r.y1 > z0;
  return i.props.some((p) => p.h > y && hit(p.rect)) || i.walls.some((w) => hit(w.rect));
}

/** Where a 2.4 m batten hung at `y` fits near a grid point: as it is, nudged off the racks, or turned. */
function clearOf(i: Interior, x: number, z: number, onX: boolean, y: number): { x: number; z: number; onX: boolean } | null {
  const r = i.room;
  for (const along of [onX, !onX]) for (const off of [0, 0.85, -0.85, 1.7, -1.7, 2.55, -2.55]) {
    const cx = along ? x : x + off, cz = along ? z + off : z, [hx, hz] = along ? [1.25, 0.12] : [0.12, 1.25];
    if (cx - hx < r.x0 || cx + hx > r.x1 || cz - hz < r.y0 || cz + hz > r.y1) continue;
    if (!tallUnder(i, cx - hx, cz - hz, cx + hx, cz + hz, y - 0.1)) return { x: cx, z: cz, onX: along };
  }
  return null;
}

/** Positions about every `step` m along a room's y (`onY`) or x, clear of its walls. */
function across(r: Rect, onY: boolean, step: number): number[] {
  const lo = onY ? r.y0 : r.x0, hi = onY ? r.y1 : r.x1, n = Math.max(1, Math.round((hi - lo) / step));
  return Array.from({ length: n - 1 }, (_, k) => lo + ((k + 1) * (hi - lo)) / n);
}

/** Where pendants hang over a piece: one over its middle, or every 1.6 m along a long bar or counter. */
function along(p: Prop): { x: number; y: number }[] {
  const r = p.rect, w = r.x1 - r.x0, d = r.y1 - r.y0, len = Math.max(w, d);
  const n = len > 2.4 ? Math.max(2, Math.round(len / 1.6)) : 1;
  return Array.from({ length: n }, (_, k) => {
    const t = (k + 0.5) / n;
    return w >= d ? { x: r.x0 + t * w, y: (r.y0 + r.y1) / 2 } : { x: (r.x0 + r.x1) / 2, y: r.y0 + t * d };
  });
}

type Disc = (x: number, z: number, r0: number, r1: number, y0: number, y1: number, color: string) => void;
type Box = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, color: string) => void;

/** A cone shade on a cord, hung so its rim's just over head height, the bulb glowing under it. */
function pendant(disc: Disc, box: Box, x: number, z: number, H: number, shade: string, glow: string): void {
  const y = Math.min(H - 0.5, 2.05);
  disc(x, z, 0.06, 0.2, y, y + 0.2, shade);
  disc(x, z, 0.15, 0.15, y - 0.005, y, glow);
  box(x - 0.006, z - 0.006, x + 0.006, z + 0.006, y + 0.2, H - 0.03, CORD);
}

/** A long green billiard lamp over a pool table: the hood along the table, brass ends, two chains. */
function poolLamp(box: Box, t: Rect, H: number, glow: string): void {
  const cx = (t.x0 + t.x1) / 2, cz = (t.y0 + t.y1) / 2, onX = t.x1 - t.x0 >= t.y1 - t.y0;
  const [hx, hz] = onX ? [0.75, 0.16] : [0.16, 0.75];
  const y = Math.min(H - 0.6, 1.9);
  box(cx - hx, cz - hz, cx + hx, cz + hz, y, y + 0.16, POOL_LAMP);
  box(cx - hx * 0.95, cz - hz * 0.8, cx + hx * 0.95, cz + hz * 0.8, y - 0.005, y, glow);
  for (const s of [-1, 1]) {
    const ex = onX ? cx + s * hx : cx, ez = onX ? cz : cz + s * hz;
    box(ex - (onX ? 0.02 : 0.17), ez - (onX ? 0.17 : 0.02), ex + (onX ? 0.02 : 0.17), ez + (onX ? 0.17 : 0.02), y, y + 0.17, BRASS);
    const kx = onX ? cx + s * hx * 0.6 : cx, kz = onX ? cz : cz + s * hz * 0.6;
    box(kx - 0.006, kz - 0.006, kx + 0.006, kz + 0.006, y + 0.16, H - 0.03, CORD);
  }
}

/** Colors a geometry's every vertex (the mesh draws vertex colors, unlit). */
function paint(g: THREE.BufferGeometry, color: string): void {
  const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) { a[k * 3] = c.r; a[k * 3 + 1] = c.g; a[k * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}
