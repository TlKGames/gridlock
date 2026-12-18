import { gaps, type Gap as Doorway } from '../../shared/world/doors';
// The small fixed things a real room's walls carry, seen at eye level only (render/wallDecor.ts adds
// them to its group): every doorway framed in a casing with the wall closed over its head (the street
// door as tall as its painted twin outside, render/buildingStreetFloor.ts), a light switch beside it,
// an exit sign and an extinguisher by a public room's street door, a hospital's hand-gel by every door;
// sockets low along the walls, return-air grilles up high, a cornice where the room's smart, conduit
// and a red sprinkler main where it's a working space, a thermostat where people live or work.
import type { Rect } from '../../shared/math';
import type { Rng } from '../../shared/rng';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { shaded } from './furniture';
import type { Face, WallBuilder } from './wallKit';

/** Whether a stretch of face has wall behind it and room in front, clear of what stands taller than
 *  `y0` out to `out`; `free`: don't mind the wall pieces already hung there. */
export type Fits = (f: Face, s0: number, s1: number, y0: number, out?: number, free?: boolean) => boolean;
/** Closes the wall over a doorway: the rect, from `y` up `h` (render/interiors.ts, in the walls' surface). */
export type Head = (r: Rect, y: number, h: number) => void;
type Layout = Interior['layout'];

const HOMES = new Set<Layout>(['home', 'flats']);
const BARNS = new Set<Layout>(['barn', 'stalls']);
const TRIM: Partial<Record<Layout, string>> = {
  barroom: '#24160e', saloon: '#2a1a0e', casino: '#3a1a14', bank: '#8a7a5a', tower: '#8f887a', home: '#f3efe6', flats: '#f0ebe0',
  apartments: '#f0ebe0', hospital: '#9aa3a8', warehouse: '#5d6468', workshop: '#5d6468', precinct: '#5d6468', club: '#0c0b0e', diner: '#c8ccd2',
};
const CORNICE = new Set<Layout>(['bank', 'casino', 'tower', 'home', 'flats', 'apartments', 'saloon', 'barroom']);
const VENTS = new Set<Layout>(['office', 'hospital', 'shop', 'kiosk', 'showroom', 'precinct', 'bank', 'tower', 'apartments', 'diner']);
const PIPES = new Set<Layout>(['warehouse', 'workshop', 'club']);
const THERMO = new Set<Layout>(['home', 'flats', 'office', 'precinct']);

const spanRect = (d: Doorway, s0: number, s1: number, c0: number, c1: number): Rect =>
  d.ax === 'y' ? { x0: s0, x1: s1, y0: c0, y1: c1 } : { x0: c0, x1: c1, y0: s0, y1: s1 };

/** Puts the room's fixed wall details into `b`. */
export function wallDetails(i: Interior, wall: string, faces: Face[], b: WallBuilder, fits: Fits, take: (f: Face, s0: number, s1: number) => void, rng: Rng, close: Head): void {
  const L = i.layout, H = i.wallH, r = i.room, modern = WORLD.modern;
  const trim = modern ? TRIM[L] ?? shaded(wall, 0.8) : shaded(wall, 0.45);
  const cornice = !modern || CORNICE.has(L), pipes = modern && PIPES.has(L);
  /** What runs the length of a wall near the ceiling (a cornice, conduit and the sprinkler main). */
  const run = (f: Face, s0: number, s1: number) => {
    if (cornice) { b.slab(f, s0, s1, H - 0.09, H, 0, 0.05, trim); b.slab(f, s0, s1, H - 0.14, H - 0.09, 0, 0.025, trim); }
    if (pipes) {
      b.slab(f, s0, s1, H - 0.42, H - 0.37, 0.03, 0.08, '#6d7176');
      if (L !== 'club') b.slab(f, s0, s1, H - 0.2, H - 0.14, 0.12, 0.18, '#a8322e');
    }
  };
  for (const f of faces) {
    run(f, f.lo, f.hi);
    if (pipes) for (let s = f.lo + 0.6; s < f.hi - 0.3; s += 1.2) b.slab(f, s - 0.015, s + 0.015, H - 0.44, H - 0.35, 0, 0.09, '#4a4e54');
    if (pipes && f.hi - f.lo > 4) { const s = (f.lo + f.hi) / 2; b.slab(f, s - 0.07, s + 0.07, H - 0.47, H - 0.33, 0.02, 0.1, '#8d949b'); }
    // Sockets low along the wall; a return-air grille up high on a long one.
    if (modern) for (let s = f.lo + rng.range(0.8, 1.6); s < f.hi - 0.5; s += rng.range(2.8, 3.6)) {
      if (!fits(f, s - 0.05, s + 0.05, 0.25, 0.25, true)) continue;
      b.slab(f, s - 0.04, s + 0.04, 0.28, 0.4, 0, 0.008, '#efece4');
      for (const y of [0.31, 0.36]) b.slab(f, s - 0.012, s + 0.012, y, y + 0.012, 0.008, 0.01, '#3a3a3a');
    }
    if (modern && VENTS.has(L) && f.hi - f.lo >= 4) {
      const s = (f.lo + f.hi) / 2 + rng.range(-1, 1);
      if (fits(f, s - 0.3, s + 0.3, H - 0.5, 0.3)) {
        b.slab(f, s - 0.3, s + 0.3, H - 0.45, H - 0.2, 0, 0.015, '#d8dadc');
        for (let k = 0; k < 5; k++) b.slab(f, s - 0.27, s + 0.27, H - 0.42 + k * 0.045, H - 0.405 + k * 0.045, 0.015, 0.02, '#9aa0a6');
        take(f, s - 0.3, s + 0.3);
      }
    }
  }

  const doors = gaps(i.walls,i.vault?.door,L==='stalls');
  const front = doors.reduce<Doorway | undefined>((best, d) => {
    const dist = (x: Doorway) => Math.hypot((x.ax === 'y' ? (x.s0 + x.s1) / 2 : (x.c0 + x.c1) / 2) - i.place.x, (x.ax === 'y' ? (x.c0 + x.c1) / 2 : (x.s0 + x.s1) / 2) - i.place.y);
    return dist(d) < 3 && (!best || dist(d) < dist(best)) ? d : best;
  }, undefined);
  const within = (ax: 'x' | 'y', c: number) => (ax === 'x' ? c > r.x0 - 0.01 && c < r.x1 + 0.01 : c > r.y0 - 0.01 && c < r.y1 + 0.01);
  let thermo = !(modern && THERMO.has(L));
  for (const d of doors) {
    const street = d === front || (!!i.terminal && !within(d.ax, (d.c0+d.c1)/2));
    const top = street && L === 'stalls' ? 3.7 : street ? 2.4 : 2.15;
    // The wall closed over the doorway's head (clipped to the footprint where the walls are).
    close(spanRect(d, d.s0, d.s1, d.c0, d.c1), top, H - top);
    let first = true;
    for (const [c, n] of [[d.c0, -1], [d.c1, 1]] as const) {
      if (!within(d.ax, c) || !within(d.ax, c + n * 0.3)) continue;
      const f: Face = { ax: d.ax, c, lo: d.s0 - 3, hi: d.s1 + 3, n };
      // The casing: two jambs and a head, a hair proud of the wall.
      b.slab(f, d.s0 - 0.08, d.s0, 0, top + 0.08, 0, 0.022, trim);
      b.slab(f, d.s1, d.s1 + 0.08, 0, top + 0.08, 0, 0.022, trim);
      b.slab(f, d.s0 - 0.08, d.s1 + 0.08, top, top + 0.08, 0, 0.022, trim);
      run(f, d.s0, d.s1);
      // A light switch on the wall beside it (on one side), and a thermostat over it in a home or office.
      if (first && modern) {
        const s = [d.s1 + 0.2, d.s0 - 0.2].find((x) => fits(f, x - 0.05, x + 0.05, 1.0, 0.3, true));
        if (s !== undefined) {
          b.slab(f, s - 0.04, s + 0.04, 1.15, 1.27, 0, 0.008, '#efece4');
          b.slab(f, s - 0.01, s + 0.01, 1.2, 1.23, 0.008, 0.02, '#d8d4cc');
          if (!thermo && fits(f, s - 0.06, s + 0.06, 1.35, 0.3, true)) {
            b.slab(f, s - 0.06, s + 0.06, 1.45, 1.57, 0, 0.025, '#e8e4da');
            b.slab(f, s - 0.035, s + 0.035, 1.5, 1.54, 0.025, 0.027, '#5ab870', true);
            thermo = true;
          }
        }
        // Hand gel by every door of a hospital, on the other side.
        const g = s !== undefined && s > d.s1 ? d.s0 - 0.25 : d.s1 + 0.25;
        if (L === 'hospital' && fits(f, g - 0.07, g + 0.07, 1.0, 0.3, true)) {
          b.slab(f, g - 0.06, g + 0.06, 1.1, 1.36, 0, 0.1, '#f4f4f2');
          b.slab(f, g - 0.02, g + 0.02, 1.08, 1.12, 0.03, 0.08, '#6f8f8a');
        }
      }
      // A public room's street door: an exit sign over it, an extinguisher beside it.
      if (street && modern && !HOMES.has(L) && !BARNS.has(L)) {
        const m = (d.s0 + d.s1) / 2;
        b.slab(f, m - 0.2, m + 0.2, top + 0.12, top + 0.34, 0.02, 0.1, '#1c1c1c');
        b.slab(f, m - 0.18, m + 0.18, top + 0.14, top + 0.32, 0.1, 0.104, '#c62828', true);
        for (let k = 0; k < 4; k++) b.slab(f, m - 0.13 + k * 0.07, m - 0.09 + k * 0.07, top + 0.18, top + 0.28, 0.104, 0.106, '#fff4f0', true);
        if (first) {
          const e = d.s0 - 0.55;
          if (fits(f, e - 0.12, e + 0.12, 0.85, 0.4)) {
            b.slab(f, e - 0.1, e + 0.1, 0.92, 0.96, 0, 0.05, '#2a2a2a');
            b.slab(f, e - 0.08, e + 0.08, 0.95, 1.45, 0.04, 0.2, '#c0392b');
            b.slab(f, e - 0.04, e + 0.04, 1.45, 1.55, 0.09, 0.15, '#2a2a2a');
            b.slab(f, e + 0.08, e + 0.1, 1.0, 1.5, 0.1, 0.13, '#1c1c1c');
            take(f, e - 0.12, e + 0.12);
          }
        }
      }
      first = false;
    }
  }
}
