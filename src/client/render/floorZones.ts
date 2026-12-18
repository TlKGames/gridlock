// Rooms inside a walk-in room (render/interiors.ts): the walls already split a plan into rooms, so
// find them (a flood over the floor, doorways closed) and floor each one for what it's used for: a
// stock room in bare concrete, an office in carpet, a kitchen in lino, a bedroom carpeted, cells
// and the vault in concrete. Then what lies on the floors: a rubber mat on the staff side of the
// counter, a mat inside the door, rugs under a home's tables and beds, a runner to the bank's
// counter. Looks only.
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import { FLAT_PROPS, type FloorUse, type Interior, type Prop, type PropKind } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import type { Add } from './fixtureFrame';
import type { Pattern } from './interiorKit';

export interface Zone { rect: Rect; pattern: Pattern; color: string }
interface Region { cells: number; rect: Rect; props: Prop[] }

/** Grid step (m); doorways up to twice CLOSE wide count as closed while finding rooms. */
const S = 0.25, CLOSE = 0.85;
const HOME = new Set<Interior['layout']>(['home', 'flats']);
/** A room with any of these in it is part of the venue, floored like the main room. */
const VENUE = new Set<PropKind>(['couch', 'booth', 'seat', 'stage', 'pole', 'pool', 'dartboard', 'shuffleboard', 'slots', 'dance', 'piano']);
/** How a layout's marked floors are laid (world/interiors.ts FloorZone). */
const USE: Record<FloorUse, { pattern: Pattern; color: string }> = {
  kitchen: { pattern: 'tile', color: '#9a5a44' }, clinical: { pattern: 'lino', color: '#bcd3cc' }, waiting: { pattern: 'lino', color: '#a9b8c6' },
};
const RUGS = ['#7a2a2a', '#2f3e52', '#5a6a4a', '#8a6a4a', '#4a3a5a', '#a8846a'];
const inR = (r: Rect, x: number, y: number) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });
const clip = (r: Rect, b: Rect): Rect => ({ x0: Math.max(r.x0, b.x0), y0: Math.max(r.y0, b.y0), x1: Math.min(r.x1, b.x1), y1: Math.min(r.y1, b.y1) });
const mid = (r: Rect) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 });
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** The rooms of `i` (the one you come in by first), each with its bounds and what stands in it. */
function regions(i: Interior): Region[] {
  const r = i.room, nx = Math.ceil((r.x1 - r.x0) / S), ny = Math.ceil((r.y1 - r.y0) / S), n = nx * ny;
  const wall = new Uint8Array(n), label = new Int32Array(n).fill(-1);
  const near = i.walls.map((w) => grow(w.rect, CLOSE));
  for (let c = 0; c < n; c++) {
    const x = r.x0 + ((c % nx) + 0.5) * S, y = r.y0 + (Math.floor(c / nx) + 0.5) * S;
    if (i.walls.some((w) => inR(w.rect, x, y))) wall[c] = 2;
    else if (near.some((w) => inR(w, x, y))) wall[c] = 1;
  }
  // Seed from the door first, so room 0 is the one you walk into.
  const dx = Math.max(0, Math.min(nx - 1, Math.floor((Math.max(r.x0, Math.min(r.x1, i.place.x)) - r.x0) / S)));
  const dy = Math.max(0, Math.min(ny - 1, Math.floor((Math.max(r.y0, Math.min(r.y1, i.place.y)) - r.y0) / S)));
  // The door cell itself sits in the closed band by the front wall: start from the nearest open cell.
  let door = -1, bd = Infinity;
  for (let k = 0; k < n; k++) if (!wall[k]) { const d = Math.abs((k % nx) - dx) + Math.abs(Math.floor(k / nx) - dy); if (d < bd) { bd = d; door = k; } }
  const order = door >= 0 ? [door] : [];
  for (let c = 0; c < n; c++) order.push(c);
  const queue: number[] = [];
  const spread = (from: number[], open: (c: number) => boolean) => {
    // (A loop, not push(...from): a terminal's floor has more cells than a call takes arguments.)
    queue.length = 0;
    for (const c of from) queue.push(c);
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q], cx = c % nx;
      for (const m of [cx > 0 ? c - 1 : -1, cx < nx - 1 ? c + 1 : -1, c - nx, c + nx]) {
        if (m < 0 || m >= n || label[m] >= 0 || !open(m)) continue;
        label[m] = label[c]; queue.push(m);
      }
    }
  };
  let count = 0;
  for (const c of order) {
    if (wall[c] || label[c] >= 0) continue;
    label[c] = count++;
    spread([c], (m) => !wall[m]);
  }
  // The cells by the walls go to the room beside them.
  const seeds: number[] = [];
  for (let c = 0; c < n; c++) if (label[c] >= 0) seeds.push(c);
  spread(seeds, (m) => wall[m] !== 2);
  const out: Region[] = Array.from({ length: count }, () => ({ cells: 0, rect: { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }, props: [] }));
  for (let c = 0; c < n; c++) {
    const g = out[label[c]];
    if (!g) continue;
    const x = r.x0 + (c % nx) * S, y = r.y0 + Math.floor(c / nx) * S;
    g.cells++;
    g.rect = { x0: Math.min(g.rect.x0, x), y0: Math.min(g.rect.y0, y), x1: Math.max(g.rect.x1, x + S), y1: Math.max(g.rect.y1, y + S) };
  }
  for (const p of i.props) {
    const m = mid(p.rect), cx = Math.floor((m.x - r.x0) / S), cy = Math.floor((m.y - r.y0) / S);
    const g = cx >= 0 && cx < nx && cy >= 0 && cy < ny ? out[label[cy * nx + cx]] : undefined;
    g?.props.push(p);
  }
  return out.map((g) => ({ ...g, rect: clip(g.rect, r) }));
}

const cache = new WeakMap<Interior, Region[]>();
const regionsOf = (i: Interior) => cache.get(i) ?? (cache.set(i, regions(i)), cache.get(i)!);

/** The floors of the rooms behind the one you come in by, for what each is used for. */
export function roomZones(i: Interior): Zone[] {
  if (!WORLD.modern) return [];
  const rng = new Rng(i.building * 131 + 7), out: Zone[] = [];
  regionsOf(i).forEach((g, k) => {
    const w = g.rect.x1 - g.rect.x0, d = g.rect.y1 - g.rect.y0;
    if (k === 0 || g.cells * S * S < 2.5 || g.cells * S * S < 0.8 * w * d) return;
    const has = (kind: PropKind) => g.props.some((p) => p.kind === kind);
    if (g.props.some((p) => VENUE.has(p.kind) || FLAT_PROPS.has(p.kind)) || (i.stairs && overlaps(i.stairs.rect, g.rect))) return;
    if (i.zones?.some((z) => overlaps(z.rect, g.rect))) return; // floored as the layout says, below
    const zone = (pattern: Pattern, color: string) => out.push({ rect: g.rect, pattern, color });
    if (i.vault && overlaps(i.vault.room, g.rect)) zone('concrete', '#7d8288');
    else if (has('bed')) zone('carpet', rng.pick(['#8c7c6c', '#6c7a8a', '#7a6a7a', '#7a8470']));
    else if (has('counter') && HOME.has(i.layout)) zone('lino', '#d9d5cb');
    else if (has('bars')) zone('concrete', '#a09d95');
    else if (has('desk') || has('table')) zone('carpet', '#5d636b');
    else if (!HOME.has(i.layout)) zone('concrete', '#8f8d86');
  });
  // What the layout marked: a kitchen's quarry tiles, a ward's vinyl, a waiting room's.
  for (const z of i.zones ?? []) out.push({ rect: z.rect, ...USE[z.use] });
  return out;
}

/** What lies on the floors. */
const LOBBY: Partial<Record<Interior['layout'],string>> = {
  courthouse:'#85412e', city_hall:'#3c5768', bail_bonds:'#51403b', tower:'#395359',
  apartments:'#825c46', law_office:'#704640', precinct:'#324868', vet:'#477971',
};
export function floorDecals(i: Interior, add: Add): void {
  if (!WORLD.modern) return;
  const r = i.room, y = 0.064, rng = new Rng(i.building * 977 + 3);
  // Inside the door: a mat, long side along the front wall.
  const dl = i.place.x - r.x0, dr = r.x1 - i.place.x, dt = i.place.y - r.y0, db = r.y1 - i.place.y;
  const side = Math.min(dl, dr, dt, db), across = side === dl || side === dr;
  const px = Math.max(r.x0, Math.min(r.x1, i.place.x)), py = Math.max(r.y0, Math.min(r.y1, i.place.y));
  const into = side === dl || side === dt ? 1 : -1;
  const m0 = across ? px + into * 0.15 : px, m1 = across ? px + into * 1.05 : py + into * 0.15;
  const mat: Rect = across ? { x0: Math.min(m0, m1), x1: Math.max(m0, m1), y0: py - 0.8, y1: py + 0.8 }
    : { x0: px - 0.8, x1: px + 0.8, y0: Math.min(py + into * 0.15, py + into * 1.05), y1: Math.max(py + into * 0.15, py + into * 1.05) };
  add(mat, y, 0.012, '#3b3430');
  add(grow(mat, -0.08), y + 0.012, 0.002, '#4a423c');
  if (!i.generic) staffMat(i, add, y);
  if (HOME.has(i.layout)) rugs(i, add, y, rng);
  // Inlaid borders lead from the entry into large public halls. Stop before
  // any partition, stair or fixture, including in an off-centre lobby.
  const tone = LOBBY[i.layout];
  if (tone && Math.min(r.x1-r.x0, r.y1-r.y0) > 7) {
    const strip = (start: number, end: number, offset: number, w: number): Rect => {
      const a = Math.min(into*start, into*end), b = Math.max(into*start, into*end);
      return across ? {x0:px+a,x1:px+b,y0:py+offset-w,y1:py+offset+w}
        : {x0:px+offset-w,x1:px+offset+w,y0:py+a,y1:py+b};
    };
    const limit = Math.min(20, (across ? r.x1-r.x0 : r.y1-r.y0)*.74);
    let end = 1.15;
    while (end+.5 < limit) {
      const s = strip(end,end+.5,0,1.12);
      if (s.x0<r.x0 || s.x1>r.x1 || s.y0<r.y0 || s.y1>r.y1 || i.walls.some(w=>overlaps(w.rect,s))
        || i.props.some(p=>overlaps(p.rect,s)) || (i.stairs && overlaps(i.stairs.rect,s))) break;
      end += .5;
    }
    if (end > 4) {
      add(strip(1.15,end,0,1.1),y+.001,.005,tone);
      add(strip(1.24,end-.09,0,.99),y+.006,.003,'#d2c7ae');
      for (const side of [-.9,.9]) add(strip(1.24,end-.09,side,.02),y+.009,.002,tone);
    }
  }
  if (i.layout === 'bank') runner(i, add, y, across, into, px, py);
}

/** The rubber mat the staff stand on, between the counter (or bar) and the clerk's spot. */
function staffMat(i: Interior, add: Add, y: number): void {
  const c = i.clerk;
  let best: Prop | undefined, bd = Infinity;
  for (const p of i.props) {
    if (p.kind !== 'counter' && p.kind !== 'bar') continue;
    const nx = Math.max(p.rect.x0, Math.min(p.rect.x1, c.x)), ny = Math.max(p.rect.y0, Math.min(p.rect.y1, c.y));
    const d = Math.hypot(nx - c.x, ny - c.y);
    if (d < bd) { bd = d; best = p; }
  }
  if (!best || bd > 2.5) return;
  const p = best.rect, horiz = p.x1 - p.x0 >= p.y1 - p.y0, deep = 0.95;
  const m: Rect = horiz
    ? (c.y > p.y1 ? { x0: p.x0 + 0.1, x1: p.x1 - 0.1, y0: p.y1 + 0.05, y1: p.y1 + deep } : { x0: p.x0 + 0.1, x1: p.x1 - 0.1, y0: p.y0 - deep, y1: p.y0 - 0.05 })
    : (c.x > p.x1 ? { x0: p.x1 + 0.05, x1: p.x1 + deep, y0: p.y0 + 0.1, y1: p.y1 - 0.1 } : { x0: p.x0 - deep, x1: p.x0 - 0.05, y0: p.y0 + 0.1, y1: p.y1 - 0.1 });
  const k = clip(m, i.room);
  if (k.x1 - k.x0 < 0.4 || k.y1 - k.y0 < 0.4 || i.props.some((q) => q !== best && overlaps(q.rect, k) && !FLAT_PROPS.has(q.kind))) return;
  add(k, y, 0.012, '#24262a');
  // Ribs across it, so it reads as rubber matting.
  const long = horiz ? k.x1 - k.x0 : k.y1 - k.y0;
  for (let a = 0.15; a < long - 0.05; a += 0.3) add(horiz ? { ...k, x0: k.x0 + a, x1: k.x0 + a + 0.05 } : { ...k, y0: k.y0 + a, y1: k.y0 + a + 0.05 }, y + 0.012, 0.002, '#34373b');
}

/** A home's rugs: under the coffee table and sofa, the dining table, each bed; kept in their room. */
function rugs(i: Interior, add: Add, y: number, rng: Rng): void {
  for (const g of regionsOf(i)) for (const p of g.props) {
    const m = p.kind === 'bed' ? 0.45 : p.kind === 'table' ? (p.h < 0.6 ? 0.8 : 0.55) : -1;
    if (m < 0) continue;
    const k = clip(grow(p.rect, m), grow(g.rect, -0.15));
    if (k.x1 - k.x0 < 1 || k.y1 - k.y0 < 1) continue;
    add(k, y, 0.012, rng.pick(RUGS));
    add(grow(k, -0.12), y + 0.012, 0.002, rng.pick(['#c9b58a', '#d9d2c4', '#3a2a2a']));
    add(grow(k, -0.2), y + 0.014, 0.002, rng.pick(RUGS));
  }
}

/** The bank's runner from the door to the tellers, if the way's clear. */
function runner(i: Interior, add: Add, y: number, across: boolean, into: number, px: number, py: number): void {
  const c = i.counter, w = 0.8;
  const k: Rect = across
    ? { x0: Math.min(px + into * 1.1, c.x), x1: Math.max(px + into * 1.1, c.x), y0: py - w, y1: py + w }
    : { x0: px - w, x1: px + w, y0: Math.min(py + into * 1.1, c.y), y1: Math.max(py + into * 1.1, c.y) };
  if ((across ? k.x1 - k.x0 : k.y1 - k.y0) < 2 || i.props.some((p) => overlaps(p.rect, k))) return;
  add(k, y, 0.012, '#b08d3a');
  add(grow(k, -0.08), y + 0.012, 0.002, '#6a1f24');
}
