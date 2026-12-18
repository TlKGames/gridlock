// What sits on top of a room's working surfaces (render/fixtureStock.ts calls in): a counter's worktop
// with the till at the clerk's end (impulse candy in a shop, sauces and a pie case in a diner, a
// sink and stovetop at home, glass screens at a bank), a bar's brass rail and beer taps, a desk's screen,
// keyboard and papers with a chair pulled up, plates on a dining table, a magazine on a coffee table,
// a duvet and pillows on a bed. Looks only.
import type { Rect } from '../../shared/math';
import type { ShelfGoods } from '../../shared/packs/types';
import type { Rng } from '../../shared/rng';
import type { Interior, Prop } from '../../shared/world/interiors';
import { WORLD } from '../../shared/world/worldSpec';
import { deskSeatH, deskSide } from '../../shared/world/deskChair';
import { type Add, frameOf, type Frame, sideToward, uNearest } from './fixtureFrame';
import { wardBed } from './clinicTops';
import { prepTop, stoveTop } from './kitchenTops';
import { gunCase } from './shelving';
import { workbenchTop } from './workshopTops';

const SWEETS = ['#e8352b', '#f7c62f', '#1d5fc4', '#3cae4a', '#e2496f', '#f07c1f'];
const DUVET = ['#3a5a7a', '#7a3a3a', '#4a6a4a', '#c9b58a', '#5a4a6a', '#d0d4d8', '#8a6a4a', '#2f3e52'];
const SCREEN = '#16181b', STEEL = '#b8bdc2', PAPER = '#f4f3ee';
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const KITCHEN = new Set<Interior['layout']>(['home', 'flats']);
const OFFICE = new Set<Interior['layout']>(['office', 'tower', 'precinct', 'showroom', 'hospital','vet','post_office','courthouse','city_hall','bail_bonds','newsroom','law_office','race_office']);

export function dressTop(layout: Interior['layout'], room: Rect, p: Prop, props: Prop[], rng: Rng, add: Add, i?: Interior, goods?: ShelfGoods): void {
  if (goods === 'guns' && p.kind === 'counter' && i) return gunCounter(room, p, rng, add, i);
  if (!WORLD.modern) return;
  switch (p.kind) {
    case 'counter': return counter(layout, room, p, rng, add, i);
    case 'bar': return bar(room, p, i?.props ?? props, rng, add, i);
    case 'desk': return desk(room, p, props, rng, add, i);
    case 'table': return table(layout, room, p, rng, add);
    case 'bed': return layout === 'hospital' ? wardBed(room, p, add) : bed(room, p, rng, add);
    case 'stove': return stoveTop(frameOf(p, room), p.h, rng, add);
    case 'prep': return prepTop(frameOf(p, room), p.h, rng, add);
    case 'workbench': return workbenchTop(frameOf(p, room), p.h, rng, add);
  }
}

/** The till: a dark base, its screen toward the staff, the card reader toward the customer. */
function till(f: Frame, u: number, top: number, add: Add): void {
  add(f.at(u - 0.2, u + 0.2, f.D * 0.3, f.D * 0.3 + 0.34), top, 0.1, '#2b2d30');
  add(f.at(u - 0.16, u + 0.16, f.D * 0.3 + 0.3, f.D * 0.3 + 0.36), top + 0.1, 0.22, SCREEN);
  add(f.at(u + 0.26, u + 0.36, 0.06, 0.2), top, 0.05, '#3a3c40');
}

/** A gun shop's counter is its long display case: handguns under the glass, the till at the clerk's end. */
function gunCounter(room: Rect, p: Prop, rng: Rng, add: Add, i: Interior): void {
  const f = frameOf(p, room, sideToward(p, i.counter.x, i.counter.y));
  const tu = clamp(uNearest(p, i.clerk.x, i.clerk.y), 0.5, f.L - 0.5);
  if (tu - 0.45 > 0.3) gunCase(f, p.h, rng, add, 0, tu - 0.45);
  if (f.L - tu - 0.45 > 0.3) gunCase(f, p.h, rng, add, tu + 0.45, f.L);
  add(f.at(tu - 0.45, tu + 0.45, 0, f.D), p.h, 0.03, '#3a3c40');
  if (WORLD.modern) till(f, tu, p.h + 0.03, add);
}

function counter(layout: Interior['layout'], room: Rect, p: Prop, rng: Rng, add: Add, i?: Interior): void {
  const kitchen = KITCHEN.has(layout);
  const f = i && !i.generic && !kitchen ? frameOf(p, room, sideToward(p, i.counter.x, i.counter.y)) : frameOf(p, room);
  const top = p.h;
  add(f.at(-0.03, f.L + 0.03, -0.04, f.D + 0.01), top, 0.03, kitchen ? '#cfc8bb' : layout === 'bank' ? '#e9e2d2' : '#d8d2c4');
  const y = top + 0.03;
  if (kitchen) {
    // The sink a third along, the stovetop two thirds along, a kettle and a board between.
    const s = f.L * 0.3, h = f.L * 0.7, d0 = 0.08, d1 = Math.min(f.D - 0.06, 0.56);
    add(f.at(s - 0.32, s + 0.32, d0, d1), y, 0.005, STEEL);
    add(f.at(s - 0.26, s + 0.26, d0 + 0.05, d1 - 0.05), y, 0.008, '#6f757b');
    add(f.at(h - 0.3, h + 0.3, d0, d1), y, 0.008, '#1c1c1e');
    for (const [a, b] of [[-0.15, 0.15], [0.15, 0.15], [-0.15, 0.36], [0.15, 0.36]]) add(f.at(h + a - 0.08, h + a + 0.08, d0 + b - 0.08, d0 + b + 0.08), y + 0.008, 0.006, '#3d3d40');
    if (f.L > 2) add(f.at((s + h) / 2 - 0.2, (s + h) / 2 + 0.15, 0.1, 0.34), y, 0.02, '#b08a5a');
    return;
  }
  if (!i) return;
  // Panel joints and a continuous reveal break up long service desks.
  if (f.L >= 1.6 && top > .5) {
    const trim = layout === 'bank' || layout === 'courthouse' ? '#bc9653'
      : layout === 'hospital' || layout === 'vet' ? '#59978f' : '#87745e';
    add(f.at(.02, f.L - .02, -.021, .005), top - .13, .055, trim);
    const count = Math.ceil(f.L / 1.3);
    for (let j = 1; j < count; j++) {
      const u = f.L * j / count;
      add(f.at(u - .012, u + .012, -.012, .002), .15, top - .29, '#392f2a');
    }
  }
  if (layout === 'bank') {
    // Security glass down the counter, a pen on a chain at each window.
    const v = f.D / 2, spans = Math.max(1, Math.round((f.L - .2) / 2.4));
    for (let j = 0; j <= spans; j++) {
      const u = .1 + j * (f.L - .2) / spans;
      add(f.at(u - .025, u + .025, v - .03, v + .03), y, .75, '#544e45');
    }
    add(f.at(.075, f.L - .075, v - .035, v + .035), y + .75, .04, '#544e45');
    for (let u = 1.2; u < f.L - 0.6; u += 2.4) add(f.at(u, u + 0.12, 0.08, 0.14), y, 0.02, '#2a2a2a');
    return;
  }
  if (OFFICE.has(layout)) return deskTop(f, top, rng, add);
  const tu = clamp(uNearest(p, i.clerk.x, i.clerk.y), 0.5, f.L - 0.5);
  till(f, tu, y, add);
  if (layout === 'diner') {
    for (let u = 0.6; u < f.L - 0.4; u += 1.6) {
      if (Math.abs(u - tu) < 0.7) continue;
      add(f.at(u, u + 0.1, 0.1, 0.2), y, 0.15, STEEL);
      add(f.at(u + 0.14, u + 0.2, 0.1, 0.16), y, 0.18, '#c0281e');
      add(f.at(u + 0.14, u + 0.2, 0.18, 0.24), y, 0.18, '#e8b820');
    }
    const end = tu < f.L / 2 ? f.L - 0.8 : 0.1;
    add(f.at(end, end + 0.7, 0.05, f.D - 0.1), y, 0.32, '#cfe3e8'); // the pie case
    add(f.at(end + 0.08, end + 0.62, 0.12, f.D - 0.18), y, 0.06, '#d9a050');
    return;
  }
  // A shop: candy and gum in a little rack beside the till, a stack of papers at the other end.
  const side = tu < f.L / 2 ? 1 : -1, s0 = tu + side * 0.55;
  for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) {
    const u = s0 + side * a * 0.12;
    add(f.at(Math.min(u, u + side * 0.1), Math.max(u, u + side * 0.1), 0.05 + b * 0.12, 0.15 + b * 0.12), y, 0.07, rng.pick(SWEETS));
  }
  const pu = tu < f.L / 2 ? f.L - 0.5 : 0.1;
  add(f.at(pu, pu + 0.4, 0.08, 0.36), y, 0.06, PAPER);
}

function bar(room: Rect, p: Prop, props: Prop[], rng: Rng, add: Add, i?: Interior): void {
  const cx = i ? i.counter.x : (room.x0 + room.x1) / 2, cy = i ? i.counter.y : (room.y0 + room.y1) / 2;
  const f = frameOf(p, room, sideToward(p, cx, cy)), top = p.h;
  add(f.at(0, f.L, -0.06, 0.02), top - 0.12, 0.05, '#b08d3a'); // the brass foot rail's lip
  add(f.at(0, f.L, 0, 0.06), top, 0.012, '#8a6a2a');
  // What stands on the bar (a keno machine) keeps its stretch clear of glasses and the till.
  const held = props.filter((q) => q.on && overlaps(q.rect, p.rect)).map((q) => uNearest(p, (q.rect.x0 + q.rect.x1) / 2, (q.rect.y0 + q.rect.y1) / 2));
  const clear = (u: number, w: number) => !held.some((h) => Math.abs(h - u) < w + 0.32);
  // The taps mid-bar, a drip mat each side, glasses along the front, the till at one end.
  const m = i ? clamp(uNearest(p, i.counter.x, i.counter.y), 0.8, f.L - 0.8) : f.L / 2;
  add(f.at(m - 0.3, m + 0.3, f.D * 0.5, f.D * 0.5 + 0.08), top, 0.34, '#c9ccd0');
  ['#c0392b', '#f2c14e', '#2d6fb5', '#3f9a4a'].forEach((c, k) => add(f.at(m - 0.27 + k * 0.15, m - 0.21 + k * 0.15, f.D * 0.5 - 0.02, f.D * 0.5 + 0.04), top + 0.34, 0.1, c));
  add(f.at(m - 0.6, m + 0.6, f.D * 0.3, f.D * 0.3 + 0.16), top, 0.01, '#151515');
  for (let u = 0.3; u < f.L - 0.3; u += rng.range(0.6, 1.6)) {
    if (Math.abs(u - m) < 0.8 || !clear(u + 0.04, 0.04)) continue;
    add(f.at(u, u + 0.08, 0.1, 0.18), top, rng.range(0.1, 0.16), '#dfe8ea');
  }
  const ends = m < f.L / 2 ? [f.L - 0.4, 0.4] : [0.4, f.L - 0.4];
  till(f, [...ends, f.L - 1.2, 1.2].find((u) => clear(u, 0.25) && Math.abs(u - m) > 0.7) ?? ends[0], top, add);
}

/** A desk's things: the screen at the back, keyboard and mouse at the front, papers, a mug. */
function deskTop(f: Frame, top: number, rng: Rng, add: Add): void {
  const m = f.L / 2 + rng.range(-0.15, 0.15);
  add(f.at(m - 0.08, m + 0.08, f.D - 0.24, f.D - 0.12), top, 0.1, '#2a2b2e');
  add(f.at(m - 0.3, m + 0.3, f.D - 0.2, f.D - 0.15), top + 0.1, 0.32, SCREEN);
  add(f.at(m - 0.22, m + 0.22, 0.1, 0.25), top, 0.02, '#d5d7d9');
  add(f.at(m + 0.3, m + 0.37, 0.12, 0.22), top, 0.02, '#3a3c40');
  const pu = rng.chance(0.5) ? 0.12 : f.L - 0.4;
  if (f.L > 1.3) add(f.at(pu, pu + 0.24, 0.1, 0.42), top, rng.range(0.01, 0.06), PAPER);
  if (rng.chance(0.6)) { const u = rng.chance(0.5) ? m - 0.5 : m + 0.45; add(f.at(u, u + 0.08, 0.3, 0.38), top, 0.1, rng.pick(['#f4f3ee', '#c0392b', '#2d5f8a'])); }
}

function desk(room: Rect, p: Prop, props: Prop[], rng: Rng, add: Add, i?: Interior): void {
  // Whoever works it sits on the side with a stool or chair pulled up, else toward the way in; a
  // swivel chair pulled up to it, where there's floor for one (world/deskChair.ts: people sit on it).
  const { f, chair, u: m } = deskSide(p, room, props, i?.place);
  deskTop(f, p.h, rng, add);
  if (!chair) return;
  const S = deskSeatH(p);
  add(f.at(m - 0.04, m + 0.04, -0.36, -0.28), 0, S - 0.08, '#3a3c40');
  add(f.at(m - 0.26, m + 0.26, -0.52, -0.04), S - 0.08, 0.08, '#2a2c30');
  add(f.at(m - 0.24, m + 0.24, -0.6, -0.52), S - 0.08, 0.45, '#24262a');
}

function table(layout: Interior['layout'], room: Rect, p: Prop, rng: Rng, add: Add): void {
  const f = frameOf(p, room), top = p.h;
  if (top < 0.6) {
    // A coffee table: a magazine, a mug, the remote.
    add(f.at(f.L * 0.2, f.L * 0.2 + 0.24, 0.1, 0.42), top, 0.01, rng.pick(DUVET));
    add(f.at(f.L * 0.65, f.L * 0.65 + 0.08, 0.2, 0.28), top, 0.09, PAPER);
    add(f.at(f.L * 0.45, f.L * 0.45 + 0.16, f.D - 0.2, f.D - 0.15), top, 0.02, '#1c1c1e');
    return;
  }
  if (OFFICE.has(layout)) {
    // A meeting table: a pad and a pen at each place, a phone in the middle.
    for (let u = 0.3; u + 0.25 <= f.L - 0.2; u += 0.7) for (const v of [0.08, f.D - 0.38]) add(f.at(u, u + 0.22, v, v + 0.3), top, 0.01, '#f2e9a0');
    add(f.at(f.L / 2 - 0.12, f.L / 2 + 0.12, f.D / 2 - 0.12, f.D / 2 + 0.12), top, 0.05, '#2a2b2e');
    return;
  }
  // A dining table: a plate at each place, something in the middle.
  for (let u = 0.15; u + 0.26 <= f.L - 0.1; u += 0.65) for (const v of [0.06, f.D - 0.32]) {
    if (f.D < 0.7 && v > 0.1) continue;
    add(f.at(u, u + 0.26, v, v + 0.26), top, 0.015, '#f2f0ea');
  }
  if (rng.chance(0.7)) add(f.at(f.L / 2 - 0.1, f.L / 2 + 0.1, f.D / 2 - 0.1, f.D / 2 + 0.1), top, 0.22, rng.pick(['#3f7a3a', '#c0392b', '#d9b04a']));
}

function bed(room: Rect, p: Prop, rng: Rng, add: Add): void {
  const f = frameOf(p, room), top = p.h;
  // The head is the end against a wall: whichever end of its length is nearer the room's edge.
  const a = f.at(0, 0.01, 0, f.D), b = f.at(f.L - 0.01, f.L, 0, f.D);
  const edge = (r: Rect) => Math.min(r.x0 - room.x0, room.x1 - r.x1, r.y0 - room.y0, room.y1 - r.y1);
  const head0 = edge(a) <= edge(b);
  const span = (u0: number, u1: number) => (head0 ? [u0, u1] : [f.L - u1, f.L - u0]) as [number, number];
  const duvet = rng.pick(DUVET);
  add(f.at(...span(f.L * 0.3, f.L + 0.02), -0.03, f.D + 0.03), top, 0.07, duvet);
  add(f.at(...span(f.L * 0.3, f.L * 0.3 + 0.18), -0.03, f.D + 0.03), top + 0.07, 0.02, '#efece4');
  const n = f.D > 1.2 ? 2 : 1, w = (f.D - 0.2) / n;
  for (let k = 0; k < n; k++) add(f.at(...span(0.08, 0.5), 0.1 + k * w + 0.04, 0.1 + (k + 1) * w - 0.04), top, 0.12, '#f4f2ec');
}
