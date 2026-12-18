// What a room's fixtures hold, drawn on them (render/interiors.ts): stocked shelving and fridges
// (render/shelving.ts), bottles on the back-bar, books at home, pallets of boxes in a warehouse's
// racking, parts in a workshop's; the tops of counters, bars, desks, tables and beds come from
// render/fixtureTops.ts. Looks only: nothing here is solid. Per fixture from its own seed, so a room
// looks the same every time and to everyone.
import type { Rect } from '../../shared/math';
import { PROPERTIES, SERVICES } from '../../shared/packs';
import type { ShelfGoods } from '../../shared/packs/types';
import { Rng } from '../../shared/rng';
import type { Interior, Prop } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { type Add, frameOf, type Frame, sideToward } from './fixtureFrame';
import { dressTop } from './fixtureTops';
import { fridges, gunCase, gunRack, shelf, stepped } from './shelving';

/** What a generated layout's shelves hold (a shelf behind a bar holds bottles wherever it is). */
const SHELF: Partial<Record<Interior['layout'], ShelfGoods>> = {
  shop: 'groceries', kiosk: 'snacks', home: 'books', office: 'books', workshop: 'parts', precinct: 'books', terminal: 'bottles',
};
const WOOD_PALLET = '#a8865a', CARD = ['#b88a56', '#c49a64', '#a87a48', '#d4b07a'], WRAP = ['#e8ecee', '#d8dde0'];
const UPRIGHT = '#e06a1a', BEAM = '#2a5fa0', BINS = ['#c0392b', '#2d5f8a', '#e0a020', '#3a3a3e', '#8f969c', '#2a7a4a'];

const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, y0: r.y0 - m, x1: r.x1 + m, y1: r.y1 + m });
const seed = (r: Rect) => Math.floor(r.x0 * 73.1 + r.y0 * 31.7 + r.x1 * 7.3 + r.y1 * 3.1) & 0x7fffffff;

/** What a room's shelves hold: its place's pack says (`shelves`), else its layout's. */
export function goodsOf(layout: Interior['layout'], i?: Interior): ShelfGoods | undefined {
  const spec = i && !i.generic ? (i.property ? PROPERTIES[i.place.spec] : SERVICES[i.place.spec]) : undefined;
  return spec?.shelves ?? (WORLD.modern ? SHELF[layout] : undefined);
}

/** Everything on `props` in a room of `layout` (`room` is the floor they stand on). Returns the
 *  pieces drawn whole here, which the plain furniture leaves out. */
export function stockRoom(layout: Interior['layout'], room: Rect, props: Prop[], add: Add, i?: Interior): Set<Prop> {
  const whole = new Set<Prop>();
  const bars = props.filter((p) => p.kind === 'bar');
  const own = goodsOf(layout, i);
  // A bar with nothing behind it gets its back-bar on the wall there: bottles to the ceiling.
  for (const b of bars) {
    if (props.some((p) => p.kind === 'shelf' && overlaps(grow(b.rect, 2.4), p.rect))) continue;
    const back = backBar(b, room, i);
    if (back) shelf(back, frameOf(back, room), 'bottles', new Rng(seed(back.rect)), add);
  }
  for (const p of props) {
    const rng = new Rng(seed(p.rect)), f = () => frameOf(p, room);
    if (p.kind === 'shelf') {
      const behindBar = bars.some((b) => overlaps(grow(b.rect, 2.4), p.rect));
      const goods = behindBar ? 'bottles' : own;
      if ((layout === 'flats' || layout === 'home') && p.h >= 1.8 && !i && f().L >= .4) {
        // Wardrobes on upper floors sit against either side of a partition.
        // Finish both long faces, with small brass pulls.
        const { L, D, at } = f();
        add(p.rect, 0, p.h, '#604533');
        for (const v of [0, D-.025]) for (const u of [0, L/2]) {
          add(at(u+.022,u+L/2-.022,v-.008,v+.033), .12, p.h-.18, '#986c4e');
          const edge = u ? u+.05 : L/2-.08;
          add(at(edge,edge+.03,v-.022,v+.047), .9, .23, '#d6bc87');
        }
        whole.add(p);
      } else if (goods === 'guns') { const fr = f(); if (fr.walled) gunRack(p, fr, rng, add); else gunCase(fr, p.h, rng, add); }
      else if (goods) { const fr = f(); shelf(p, fr, goods, rng, add); if (stepped(p, fr, goods)) whole.add(p); }
      else if (p.h <= 1.1 && (layout === 'home' || layout === 'flats')) tvStand(p, f(), add);
    } else if (p.kind === 'fridge' && layout === 'home') {
      const { L, at } = f();
      add(p.rect,0,p.h,'#717678');
      for (const [bottom,top] of [[.06,p.h*.68],[p.h*.68+.016,p.h-.02]]) {
        add(at(.01,L-.01,-.03,.01),bottom,top-bottom,'#d2d5d4');
        add(at(.06,.095,-.07,-.03),bottom+.08,Math.min(.36,top-bottom-.16),'#52575c');
      }
      whole.add(p);
    } else if (p.kind === 'fridge') { fridges(p, f(), add); whole.add(p); }
    else if (p.kind === 'rack' && layout !== 'bank') {
      const frame = f();
      if (frame.D >= .45 && frame.L >= .85 && p.h >= .8) {
        rack(p, frame, layout === 'workshop' ? 'parts' : 'pallets', rng, add);
        whole.add(p);
      }
    }
    else {
      const lift = p.on ?? 0;
      dressTop(layout, room, p, props, rng, lift ? (r,y,h,c) => add(r,y+lift,h,c) : add, i, own);
    }
  }
  return whole;
}

/** The back-bar a bar's staff turn to: against the wall on the far side from its customers, when
 *  that wall is a step or two behind it. */
function backBar(b: Prop, room: Rect, i?: Interior): Prop | undefined {
  const r = b.rect, cx = i ? i.counter.x : (room.x0 + room.x1) / 2, cy = i ? i.counter.y : (room.y0 + room.y1) / 2;
  const s = sideToward(b, cx, cy), D = 0.5;
  const rect: Rect | undefined = s.x < 0 ? (room.x1 - r.x1 > 0.8 && room.x1 - r.x1 <= 2.6 ? { x0: room.x1 - D, x1: room.x1, y0: r.y0, y1: r.y1 } : undefined)
    : s.x > 0 ? (r.x0 - room.x0 > 0.8 && r.x0 - room.x0 <= 2.6 ? { x0: room.x0, x1: room.x0 + D, y0: r.y0, y1: r.y1 } : undefined)
    : s.y < 0 ? (room.y1 - r.y1 > 0.8 && room.y1 - r.y1 <= 2.6 ? { x0: r.x0, x1: r.x1, y0: room.y1 - D, y1: room.y1 } : undefined)
    : r.y0 - room.y0 > 0.8 && r.y0 - room.y0 <= 2.6 ? { x0: r.x0, x1: r.x1, y0: room.y0, y1: room.y0 + D } : undefined;
  return rect && { kind: 'shelf', rect, h: 1.9 };
}

/** Pallet racking: orange uprights at every bay, blue beams down both faces, a pallet or two in most
 *  bays (boxes in brown card, some shrink-wrapped, a few drums); a workshop's racks hold parts bins. */
function rack(p: Prop, f: Frame, what: 'pallets' | 'parts', rng: Rng, add: Add): void {
  const n = Math.max(1, Math.round(f.L / 2.7)), b = f.L / n;
  const levels = Math.max(1, Math.floor(p.h / (what === 'parts' ? .65 : 1.3)));
  const pitch = (p.h - .12) / levels;
  for (let k = 0; k <= n; k++) {
    const u = Math.min(f.L - .08, k * b);
    for (const v of [0, f.D - .08]) add(f.at(u, u + .08, v, v + .08), 0, p.h, UPRIGHT);
  }
  for (let j = 0; j < levels; j++) {
    const top = .13 + pitch * j;
    add(f.at(0, f.L, .04, f.D - .04), top - .05, .05, '#53575a');
    for (const v of [0, f.D - .05]) add(f.at(0, f.L, v, v + .05), top - .08, .08, BEAM);
    // Keep every load between this deck and the next, including short racks.
    const scale = what === 'parts' ? 1 : Math.min(1, (pitch - .1) / 1.24);
    stockDeck(f, what, rng, n, b, top, (r,y,h,c) => add(r, top + (y - top) * scale, h * scale, c));
  }
}

function stockDeck(f: Frame, what: 'pallets' | 'parts', rng: Rng, n: number, b: number, top: number, add: Add): void {
  for (let k = 0; k < n; k++) {
    const u0 = k * b + 0.12, u1 = (k + 1) * b - 0.12, slots = u1 - u0 > 2.2 ? 2 : 1, w = (u1 - u0) / slots;
    for (let s = 0; s < slots; s++) {
      if (rng.chance(what === 'pallets' ? 0.14 : 0.2)) continue;
      const a0 = u0 + s * w + 0.04, a1 = a0 + w - 0.08;
      if (what === 'parts') { bins(f, a0, a1, top, rng, add); continue; }
      add(f.at(a0, a1, 0.08, f.D - 0.08), top, 0.12, WOOD_PALLET);
      const load = rng.next();
      if (load < 0.2) {
        for (const [x0, x1] of [[a0 + 0.05, (a0 + a1) / 2 - 0.02], [(a0 + a1) / 2 + 0.02, a1 - 0.05]]) add(f.at(x0, x1, 0.12, f.D - 0.12), top + 0.12, 0.85, '#2d5f8a');
      } else if (load < 0.45) add(f.at(a0 + 0.04, a1 - 0.04, 0.1, f.D - 0.1), top + 0.12, rng.range(0.7, 1.1), rng.pick(WRAP));
      else boxes(f, a0, a1, top + 0.12, rng, add);
    }
  }
}

/** Cartons stacked on a pallet: a grid of boxes, uneven heights, one color of card per pallet. */
function boxes(f: Frame, a0: number, a1: number, y: number, rng: Rng, add: Add): void {
  const card = rng.pick(CARD), cols = rng.int(2, 3), rows = 2, w = (a1 - a0) / cols, d = (f.D - 0.2) / rows;
  const h = rng.range(0.45, 0.9);
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    if (rng.chance(0.08)) continue;
    add(f.at(a0 + c * w + 0.02, a0 + (c + 1) * w - 0.02, 0.1 + r * d + 0.02, 0.1 + (r + 1) * d - 0.02), y, h * rng.range(0.8, 1), card);
  }
}

/** A workshop's parts bins: a row of colored tubs. */
function bins(f: Frame, a0: number, a1: number, y: number, rng: Rng, add: Add): void {
  const n = Math.max(1, Math.floor((a1 - a0) / 0.42));
  const w = (a1 - a0) / n;
  for (let k = 0; k < n; k++) add(f.at(a0 + k * w + 0.03, a0 + (k + 1) * w - 0.03, 0.08, f.D - 0.08), y, rng.range(0.18, 0.3), rng.pick(BINS));
}

/** A home's low unit: the television on it, its screen toward the room. */
function tvStand(p: Prop, f: Frame, add: Add): void {
  const w = Math.min(1.1, f.L * 0.8), u0 = (f.L - w) / 2;
  add(f.at(u0, u0 + w, f.D - 0.12, f.D - 0.04), p.h, 0.62, '#151517');
  add(f.at(u0 + w / 2 - 0.15, u0 + w / 2 + 0.15, f.D - 0.25, f.D - 0.05), p.h, 0.03, '#2a2a2c');
}
