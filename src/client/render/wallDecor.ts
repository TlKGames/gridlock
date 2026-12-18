import { stairDivider } from '../../shared/world/stairs';
// What hangs on a walk-in room's walls, seen at eye level only (render/interiors.ts shows it with the
// ceiling; from above it would be lines along the walls): first a venue's own pieces where they belong
// (a diner's lit menu board over the counter, a bar's mirror over the bottles, aisle signs hung over
// a shop's shelf runs), then its mix spaced along every clear stretch of wall: a diner's photos and
// posters, a bar's neon and TVs, a hospital's notices and direction signs, a warehouse's safety signs,
// a home's pictures. Nothing goes where furniture or the room's dressing stands taller than it hangs,
// over a doorway, or twice in one spot.
import type * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import type { Interior } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { goodsOf } from './fixtureStock';
import { terminalBoards } from './terminalDecor';
import { ITEMS, type ItemKind } from './wallItems';
import { type Face, facesOf, footOf, pointOf, WallBuilder } from './wallKit';
import { type Fits, type Head, wallDetails } from './wallDetails';
import { type PieceKind, PIECES } from './wallPieces';

type Kind = ItemKind | PieceKind;
const ALL: Record<Kind, (typeof ITEMS)[ItemKind]> = { ...ITEMS, ...PIECES };
/** A venue's mix: how often each piece comes up, and about how far apart they hang (m). */
interface Mix { items: Partial<Record<Kind, number>>; every: number }
const HOME: Mix = { items: { print: 3, painting: 1, clock: 1, mirror: 1, shelf: 2, coathooks: 1, sconce: 1 }, every: 2.6 };
const MIX: Partial<Record<Interior['layout'], Mix>> = {
  diner: { items: { photo: 3, poster: 2, clock: 1, neon: 1, mirror: 1 }, every: 2.4 },
  barroom: { items: { neon: 3, tv: 2, print: 2, poster: 1, mirror: 1, sconce: 2, chalkboard: 1 }, every: 2.4 },
  saloon: { items: { painting: 1, print: 1, mirror: 1, sconce: 2, chalkboard: 1 }, every: 2.6 },
  arcade: { items: { neon: 4, poster: 2 }, every: 2.2 },
  shop: { items: { poster: 3, clock: 1, calendar: 1, certificate: 1 }, every: 4.5 },
  kiosk: { items: { poster: 3, clock: 1, calendar: 1 }, every: 3.5 },
  showroom: { items: { poster: 3, clock: 1, certificate: 1 }, every: 4 },
  hospital: { items: { notice: 2, poster: 2, wayfind: 2, clock: 1, certificate: 1 }, every: 3.2 },
  office: { items: { print: 3, notice: 1, clock: 1, whiteboard: 2, certificate: 1, calendar: 1, shelf: 1 }, every: 3 },
  precinct: { items: { notice: 3, clock: 1, print: 1, citymap: 1, whiteboard: 1, certificate: 1 }, every: 3 },
  bank: { items: { painting: 2, poster: 1, clock: 1, sconce: 2, certificate: 1 }, every: 3.5 },
  tower: { items: { painting: 2, clock: 1, sconce: 1 }, every: 4 },
  apartments: { items: { print: 2, notice: 1, mirror: 1, sconce: 1 }, every: 3.5 },
  casino: { items: { painting: 2, neon: 2, sconce: 3, mirror: 1 }, every: 3.2 },
  club: { items: { neon: 2, poster: 1, mirror: 1 }, every: 3.5 },
  warehouse: { items: { safety: 4, notice: 1, clock: 1, calendar: 1 }, every: 4.5 },
  terminal: { items: { wayfind: 3, poster: 3, clock: 1, tv: 1 }, every: 6 },
  workshop: { items: { safety: 2, pegboard: 3, notice: 1, clock: 1, calendar: 1 }, every: 3 },
  courthouse: { items: { painting: 2, citymap: 1, notice: 2, clock: 1, sconce: 2 }, every: 3.5 },
  city_hall: { items: { citymap: 3, notice: 2, clock: 1, photo: 1 }, every: 3.5 },
  post_office: { items: { poster: 2, citymap: 1, clock: 1 }, every: 3 },
  bail_bonds: { items: { notice: 2, citymap: 1, certificate: 2, clock: 1 }, every: 3.5 },
  law_office: { items: { painting: 2, certificate: 2, clock: 1 }, every: 3 },
  race_office: { items: { photo: 3, poster: 2, clock: 1 }, every: 3 },
  newsroom: { items: { whiteboard: 2, citymap: 1, clock: 1, tv: 1 }, every: 3 },
  vet: { items: { notice: 2, certificate: 1, poster: 1, clock: 1 }, every: 3 },
  plant: { items: { safety: 3, notice: 1, clock: 1 }, every: 5 },
  sale: { items: { chalkboard: 2, poster: 2, clock: 1 }, every: 4 },
  mess: { items: { chalkboard: 1, notice: 1, clock: 1 }, every: 5 },
  jail: { items: { notice: 2, clock: 1 }, every: 5 },
  prison: { items: { notice: 2, clock: 1 }, every: 5 },
  orphanage: HOME, home: HOME, flats: HOME,
};
/** An older era: paintings, prints, a mirror, oil-lamp sconces, a clock, a trophy head. */
const OLD: Mix = { items: { painting: 2, print: 1, clock: 1, mirror: 1, sconce: 2, antlers: 1, shelf: 1 }, every: 3 };

type Used = { f: Face; s0: number; s1: number }[];
const hit = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inside = (r: Rect, x: number, y: number) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;

/** The room's wall pieces as one group (lit and glowing meshes), or null with none. `stood`: what the
 *  room's dressing stood against its walls (render/interiorDressing.ts). */
export function wallDecor(i: Interior, k: number, stood: { r: Rect; h: number }[], wall: string, head: Head): THREE.Group | null {
  // (Nothing hangs on glass.)
  const b = new WallBuilder(), used: Used = [], faces = facesOf(i.room, i.walls.filter((w) => !w.glass && !stairDivider(w) && (i.layout !== 'stalls' || w.h >= i.wallH))), rng = new Rng(k * 2654435761 + 17);
  const tall = [...i.props.map((p) => ({ r: p.rect, h: p.h })), ...stood, ...i.walls.map((w) => ({ r: w.rect, h: 9 }))];
  const fits: Fits = (f, s0, s1, y0, out = 0.6, free = false) => {
    if (s0 < f.lo + 0.15 || s1 > f.hi - 0.15) return false;
    for (const s of [s0, (s0 + s1) / 2, s1]) { const p = pointOf(f, s, -0.1); if (!i.walls.some((w) => inside(w.rect, p.x, p.y))) return false; }
    // A wall-mounted piece starts in the wall, behind the old forward-only clearance test.
    const back = footOf(f, s0 - .07, s1 + .07, -.14, .04);
    if (stood.some(t => t.h > y0 - .05 && hit(t.r, back))) return false;
    const foot = footOf(f, s0 - 0.05, s1 + 0.05, 0.02, out);
    if (tall.some((t) => t.h > y0 - 0.05 && hit(t.r, foot))) return false;
    return free || !used.some((u) => u.f === f && u.s0 < s1 && u.s1 > s0);
  };
  const take = (f: Face, s0: number, s1: number) => used.push({ f, s0: s0 - 0.3, s1: s1 + 0.3 });

  if (WORLD.modern) anchors(i, faces, b, fits, take, rng);
  if (i.terminal) terminalBoards(i, faces, b, fits, take, rng);
  wallDetails(i, wall, faces, b, fits, take, rng, head);
  const mix = WORLD.modern ? MIX[i.layout] : OLD;
  if (mix) {
    const kinds = Object.entries(mix.items).map(([kind, weight]) => ({ kind: kind as Kind, weight }));
    let clock = false;
    for (const f of faces) {
      for (let s = f.lo + rng.range(0.8, mix.every); s < f.hi - 0.5; s += mix.every * rng.range(0.8, 1.25)) {
        const kind = rng.weighted(kinds).kind, it = ALL[kind];
        if ((kind === 'clock' && clock) || !fits(f, s - it.w / 2, s + it.w / 2, it.y0)) continue;
        clock ||= kind === 'clock';
        it.draw(b, f, s, rng);
        take(f, s - it.w / 2, s + it.w / 2);
      }
    }
  }
  return b.build();
}

/** A venue's own pieces, before the mix: they get first pick of the wall. */
function anchors(i: Interior, faces: Face[], b: WallBuilder, fits: Fits, take: (f: Face, s0: number, s1: number) => void, rng: Rng): void {
  // The diner's menu board on the wall behind whoever's at the till, lit from inside.
  const f = i.layout === 'diner' ? nearest(faces, i.clerk.x, i.clerk.y) : undefined;
  if (f) {
    const at = f.ax === 'x' ? i.clerk.y : i.clerk.x;
    // Over the till if the wall's whole there, else slid along it clear of the hatch.
    const tries = [3.0, 2.4, 1.8].flatMap((w) => [0, 1.2, -1.2, 2.4, -2.4].map((o) => ({ w, s: at + o })));
    for (const { w, s } of tries) {
      if (!fits(f, s - w / 2, s + w / 2, 1.85, 0.3)) continue;
      b.slab(f, s - w / 2, s + w / 2, 1.85, 2.6, 0, 0.05, '#1c1a18');
      b.slab(f, s - w / 2 + 0.05, s + w / 2 - 0.05, 2.44, 2.56, 0.05, 0.054, '#c0392b', true);
      const cols = Math.round(w / 0.9);
      for (let c = 0; c < cols; c++) {
        const c0 = s - w / 2 + 0.1 + (c * (w - 0.2)) / cols, c1 = c0 + (w - 0.2) / cols - 0.12;
        for (let r = 0; r < 6; r++) {
          const y = 2.36 - r * 0.075;
          b.slab(f, c0, c0 + (c1 - c0) * rng.range(0.5, 0.8), y - 0.025, y, 0.05, 0.054, '#f2ead8', true);
          b.slab(f, c1 - 0.08, c1, y - 0.025, y, 0.05, 0.054, '#f7c62f', true);
        }
      }
      take(f, s - w / 2, s + w / 2);
      break;
    }
  }
  // A bar's mirror over the bottles on the back-bar, in a dark wood frame.
  if (i.layout === 'barroom' || i.layout === 'saloon') {
    for (const p of i.props) {
      if (p.kind !== 'shelf') continue;
      const f = faces.find((q) => Math.abs(q.c - (q.ax === 'x' ? (q.n > 0 ? p.rect.x0 : p.rect.x1) : q.n > 0 ? p.rect.y0 : p.rect.y1)) < 0.2);
      if (!f) continue;
      const s0 = f.ax === 'x' ? p.rect.y0 : p.rect.x0, s1 = f.ax === 'x' ? p.rect.y1 : p.rect.x1, y0 = p.h + 0.08, y1 = Math.min(i.wallH - 0.2, p.h + 0.62);
      b.slab(f, s0, s1, y0, y1, 0, 0.03, '#2a1a10');
      b.slab(f, s0 + 0.06, s1 - 0.06, y0 + 0.06, y1 - 0.06, 0.03, 0.034, '#7d8f96');
      b.slab(f, s0 + 0.06, s1 - 0.06, y0 + 0.06, y0 + 0.1, 0.034, 0.036, '#b9c9cf');
      take(f, s0, s1);
    }
  }
  // Aisle signs hung over a shop's shelf runs (not the wall shelving), blue with white lettering.
  const goods = goodsOf(i.layout, i);
  if ((i.layout === 'shop' || i.layout === 'kiosk') && goods !== 'guns') {
    const r = i.room;
    for (const p of i.props) {
      const q = p.rect, long = Math.max(q.x1 - q.x0, q.y1 - q.y0);
      if (p.kind !== 'shelf' || long < 2 || q.x0 - r.x0 < 0.5 || r.x1 - q.x1 < 0.5 || q.y0 - r.y0 < 0.5 || r.y1 - q.y1 < 0.5) continue;
      const cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2, onX = q.x1 - q.x0 >= q.y1 - q.y0;
      const sign: Rect = onX ? { x0: cx - 0.6, x1: cx + 0.6, y0: cy - 0.02, y1: cy + 0.02 } : { x0: cx - 0.02, x1: cx + 0.02, y0: cy - 0.6, y1: cy + 0.6 };
      b.box(sign, 2.18, 2.48, '#2a5fa8');
      for (const side of [-1, 1]) {
        const o = 0.021 * side;
        b.box(onX ? { x0: cx - 0.45, x1: cx + 0.3, y0: cy + o - 0.002, y1: cy + o + 0.002 } : { x0: cx + o - 0.002, x1: cx + o + 0.002, y0: cy - 0.45, y1: cy + 0.3 }, 2.34, 2.4, '#f4f1ea');
        b.box(onX ? { x0: cx - 0.45, x1: cx + 0.1, y0: cy + o - 0.002, y1: cy + o + 0.002 } : { x0: cx + o - 0.002, x1: cx + o + 0.002, y0: cy - 0.45, y1: cy + 0.1 }, 2.25, 2.3, '#f4f1ea');
      }
      for (const e of [-0.5, 0.5]) {
        const x = onX ? cx + e : cx, y = onX ? cy : cy + e;
        b.box({ x0: x - 0.006, x1: x + 0.006, y0: y - 0.006, y1: y + 0.006 }, 2.48, i.wallH - 0.03, '#2a2a2a');
      }
    }
  }
}

/** The face nearest a point that's in front of it. */
function nearest(faces: Face[], x: number, y: number): Face | undefined {
  let best: Face | undefined, d = Infinity;
  for (const f of faces) {
    const e = ((f.ax === 'x' ? x : y) - f.c) * f.n, s = f.ax === 'x' ? y : x;
    if (e > 0 && e < d && s > f.lo && s < f.hi) { d = e; best = f; }
  }
  return best;
}
