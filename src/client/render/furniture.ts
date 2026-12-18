// Furniture as it's built, not as solid blocks: a table is a top on a post (so the legs of whoever
// sits at it go under it), a chair a cushion on a base, a stool a seat on a post, a couch or booth
// a seat with a back (and a couch arms), a stage a deck overhanging its base; counters, bars and the
// cooking line stand on a recessed kick plinth, a desk's top sits on end panels, a bed's mattress
// on its base, a steel prep table on legs, a workbench on square legs with a pegboard behind it, a
// curtain hangs from its rail. Each piece is a few
// boxes for the room's batch (render/interiors.ts); `shade` darkens the parts out of the light.
import { Color } from 'three';
import type { Rect } from '../../shared/math';
import { FLAT_PROPS, type Prop } from '../../shared/world/interiors';
import { BACK, backOf, SEAT_H } from '../../shared/world/seats';

export interface Part { r: Rect; y: number; h: number; shade: number }

const tmp = new Color();
/** A color darkened by `s` (1 = as is). */
export const shaded = (c: string, s: number): string => (s === 1 ? c : '#' + tmp.set(c).multiplyScalar(s).getHexString());

/** How thick a table top or a stage's deck is; how far a stage's deck overhangs its base (m). */
const TOP = 0.05, DECK = 0.08, LIP = 0.18;
const DARK = 0.6;

const inset = (r: Rect, m: number): Rect => ({ x0: r.x0 + m, y0: r.y0 + m, x1: r.x1 - m, y1: r.y1 - m });
const centre = (r: Rect, s: number): Rect => { const x = (r.x0 + r.x1) / 2, y = (r.y0 + r.y1) / 2; return { x0: x - s / 2, y0: y - s / 2, x1: x + s / 2, y1: y + s / 2 }; };

/** A long seat: the seat itself, the back along the wall side, and (`arms`) an arm at each end. */
function backed(p: Prop, room: Rect, seatH: number, arms: boolean): Part[] {
  const r = p.rect, b = backOf(p, room), deep = Math.min(BACK, Math.min(r.x1 - r.x0, r.y1 - r.y0) / 3);
  const back: Rect = b.x > 0 ? { ...r, x0: r.x1 - deep } : b.x < 0 ? { ...r, x1: r.x0 + deep } : b.y > 0 ? { ...r, y0: r.y1 - deep } : { ...r, y1: r.y0 + deep };
  const seat: Rect = b.x > 0 ? { ...r, x1: r.x1 - deep } : b.x < 0 ? { ...r, x0: r.x0 + deep } : b.y > 0 ? { ...r, y1: r.y1 - deep } : { ...r, y0: r.y0 + deep };
  const out: Part[] = [{ r: seat, y: 0, h: seatH, shade: 1 }, { r: back, y: 0, h: p.h, shade: 0.85 }];
  if (arms) {
    const A = 0.16, armH = seatH + 0.18;
    if (b.y !== 0) out.push({ r: { ...seat, x1: seat.x0 + A }, y: 0, h: armH, shade: 0.85 }, { r: { ...seat, x0: seat.x1 - A }, y: 0, h: armH, shade: 0.85 });
    else out.push({ r: { ...seat, y1: seat.y0 + A }, y: 0, h: armH, shade: 0.85 }, { r: { ...seat, y0: seat.y1 - A }, y: 0, h: armH, shade: 0.85 });
  }
  return out;
}

/** The boxes a piece of furniture is drawn as (in the room's frame: rect over the floor, from `y` up `h`). */
export function furnitureParts(p: Prop, room: Rect): Part[] {
  const parts = partsOf(p, room);
  // A piece drawn standing up off the floor (an upper tier's bars and bunks: world/siteInteriors.ts).
  return p.on ? parts.map((q) => ({ ...q, y: q.y + p.on! })) : parts;
}

function partsOf(p: Prop, room: Rect): Part[] {
  const r = p.rect, w = Math.min(r.x1 - r.x0, r.y1 - r.y0);
  switch (p.kind) {
    case 'table': return [{ r, y: p.h - TOP, h: TOP, shade: 1 }, { r: centre(r, Math.max(0.1, w * 0.18)), y: 0, h: p.h - TOP, shade: DARK }];
    case 'seat': return [{ r, y: SEAT_H - 0.14, h: 0.14, shade: 1 }, { r: inset(r, 0.07), y: 0, h: SEAT_H - 0.14, shade: DARK }];
    case 'stool': return [{ r, y: p.h - 0.06, h: 0.06, shade: 1 }, { r: centre(r, 0.08), y: 0, h: p.h - 0.06, shade: DARK }];
    case 'couch': return backed(p, room, SEAT_H - 0.03, true);
    case 'booth': return backed(p, room, SEAT_H, false);
    case 'bench': return p.h > 0.6 ? backed(p, room, SEAT_H, true) : [{ r, y: p.h - 0.08, h: 0.08, shade: 1 }, { r: inset(r, 0.06), y: 0, h: p.h - 0.08, shade: DARK }];
    case 'stage': return [{ r, y: p.h - DECK, h: DECK, shade: 1 }, { r: inset(r, Math.min(LIP, w / 4)), y: 0, h: p.h - DECK, shade: DARK }];
    // Cabinets on a recessed kick plinth; a bar's top overhangs its front.
    case 'counter': case 'stove': case 'dj': return kicked(r, p.h, 0);
    case 'bar': return kicked(r, p.h, 0.05);
    case 'desk': return desk(p, room);
    case 'bed': return [{ r: inset(r, 0.06), y: 0.1, h: p.h - 0.28, shade: 0.55 }, { r, y: p.h - 0.18, h: 0.18, shade: 1 }];
    case 'prep': return table4(r, p.h);
    case 'workbench': return workbench(p, room);
    // A curtain hangs from its rail with a gap under it.
    case 'curtain': return [{ r, y: 0.3, h: p.h - 0.35, shade: 1 }, { r, y: p.h - 0.04, h: 0.04, shade: 0.5 }];
    case 'gallery': {
      const parts = [{ r, y: 0, h: p.h, shade: 1 }];
      // Reinforce the narrow cellblock treads, leaving the full gallery slab alone.
      if (p.h > .1 || !p.on) return parts;
      const alongX = r.x1-r.x0 > r.y1-r.y0;
      for (const side of [0,1]) {
        const x = side ? r.x1-.1 : r.x0+.04, y = side ? r.y1-.1 : r.y0+.04;
        const foot = alongX ? { ...r, x0:x, x1:x+.06 } : { ...r, y0:y, y1:y+.06 };
        const h = Math.min(.24, p.on);
        parts.push({ r: foot, y: -h, h, shade: .56 });
      }
      return parts;
    }
    case 'bars': return bars(r, p.h);
    case 'departures': case 'arch': case 'belt': case 'barrier': case 'luggage': return terminalParts(p.kind, r, p.h);
    default: return [{ r, y: FLAT_PROPS.has(p.kind) ? 0.06 : 0, h: p.h, shade: 1 }];
  }
}

/** An airport terminal's pieces (world/terminalLayout.ts): a departure board's screens on a post, a
 *  walk-through arch's two sides and head, a belt (the security ones with the X-ray tunnel over the
 *  middle), a barrier's posts and its band, a carry-on with its handle up. */
function terminalParts(kind: Prop['kind'], r: Rect, h: number): Part[] {
  const along = r.x1 - r.x0 >= r.y1 - r.y0, len = along ? r.x1 - r.x0 : r.y1 - r.y0, s0 = along ? r.x0 : r.y0;
  const cut = (a: number, b: number): Rect => (along ? { ...r, x0: s0 + a, x1: s0 + b } : { ...r, y0: s0 + a, y1: s0 + b });
  switch (kind) {
    case 'departures': return [{ r: centre(r, 0.12), y: 0, h: h - 0.9, shade: 0.7 }, { r, y: h - 0.9, h: 0.9, shade: 1 }];
    case 'arch': return [{ r: cut(0, 0.12), y: 0, h, shade: 1 }, { r: cut(len - 0.12, len), y: 0, h, shade: 1 }, { r, y: h - 0.16, h: 0.16, shade: 0.85 }];
    case 'belt': {
      const out: Part[] = [{ r: inset(r, 0.04), y: 0, h: h - 0.06, shade: 0.8 }, { r, y: h - 0.06, h: 0.06, shade: 0.45 }];
      if (h > 0.6 && len > 5) out.push({ r: inset(cut(len / 2 - 0.9, len / 2 + 0.9), -0.1), y: 0, h: 1.55, shade: 1 });
      return out;
    }
    case 'barrier': {
      const n = Math.max(1, Math.round(len / 1.2)), out: Part[] = [{ r, y: h - 0.14, h: 0.1, shade: 1 }];
      for (let k = 0; k <= n; k++) { const s = Math.min(len - 0.05, (len * k) / n); out.push({ r: cut(Math.max(0, s - 0.025), s + 0.025), y: 0, h, shade: 0.6 }); }
      return out;
    }
    default: return [{ r: inset(r, 0.02), y: 0.04, h: h - 0.12, shade: 1 }, { r: centre(r, 0.06), y: h - 0.08, h: 0.08, shade: 0.5 }];
  }
}

/** A run of cell bars: a rail along the floor, one along the top and one across the middle, and
 *  upright bars every 12 cm between them (seen through: whoever's behind shows between the bars). */
function bars(r: Rect, h: number): Part[] {
  const along = r.x1 - r.x0 >= r.y1 - r.y0, len = along ? r.x1 - r.x0 : r.y1 - r.y0;
  const mid = along ? (r.y0 + r.y1) / 2 : (r.x0 + r.x1) / 2, R = 0.018, RAIL = 0.05;
  const rail = (y: number, rh: number): Part => ({ r: along ? { ...r, y0: mid - 0.03, y1: mid + 0.03 } : { ...r, x0: mid - 0.03, x1: mid + 0.03 }, y, h: rh, shade: 0.8 });
  const out: Part[] = [rail(0, RAIL), rail(h - RAIL, RAIL), rail(1.05, 0.04)];
  const n = Math.max(1, Math.round(len / 0.12));
  for (let k = 0; k <= n; k++) {
    const t = (along ? r.x0 : r.y0) + Math.min(len - R, Math.max(R, (k / n) * len));
    out.push({ r: along ? { x0: t - R, x1: t + R, y0: mid - R, y1: mid + R } : { x0: mid - R, x1: mid + R, y0: t - R, y1: t + R }, y: RAIL, h: h - 2 * RAIL, shade: 1 });
  }
  return out;
}

/** A cabinet run: a dark kick plinth set back under it, the body, and (`lip` > 0) a top overhanging all round. */
function kicked(r: Rect, h: number, lip: number): Part[] {
  const K = 0.1, out: Part[] = [{ r: inset(r, 0.07), y: 0, h: K, shade: 0.35 }];
  if (lip > 0) out.push({ r, y: K, h: h - K - 0.05, shade: 1 }, { r: inset(r, -lip), y: h - 0.05, h: 0.05, shade: 0.75 });
  else out.push({ r, y: K, h: h - K, shade: 1 });
  return out;
}

/** A steel table: the top, a shelf low down, a leg at each corner. */
function table4(r: Rect, h: number): Part[] {
  const L = 0.05, legs = [[r.x0, r.y0], [r.x1 - L, r.y0], [r.x0, r.y1 - L], [r.x1 - L, r.y1 - L]];
  return [
    { r, y: h - 0.04, h: 0.04, shade: 1 }, { r: inset(r, 0.03), y: 0.16, h: 0.03, shade: 0.8 },
    ...legs.map(([x, y]) => ({ r: { x0: x, y0: y, x1: x + L, y1: y + L }, y: 0, h: h - 0.04, shade: 0.7 })),
  ];
}

/** A workbench: a thick wooden top on square legs, a shelf low down, a pegboard up the wall behind it. */
function workbench(p: Prop, room: Rect): Part[] {
  const r = p.rect, h = p.h, b = backOf(p, room), L = 0.07, T = 0.06;
  const legs = [[r.x0 + 0.03, r.y0 + 0.03], [r.x1 - 0.03 - L, r.y0 + 0.03], [r.x0 + 0.03, r.y1 - 0.03 - L], [r.x1 - 0.03 - L, r.y1 - 0.03 - L]];
  const peg: Rect = b.x > 0 ? { ...r, x0: r.x1 - 0.02 } : b.x < 0 ? { ...r, x1: r.x0 + 0.02 } : b.y > 0 ? { ...r, y0: r.y1 - 0.02 } : { ...r, y1: r.y0 + 0.02 };
  return [
    { r, y: h - T, h: T, shade: 1 }, { r: inset(r, 0.05), y: 0.15, h: 0.03, shade: 0.7 },
    ...legs.map(([x, y]) => ({ r: { x0: x, y0: y, x1: x + L, y1: y + L }, y: 0, h: h - T, shade: 0.6 })),
    { r: peg, y: h + 0.05, h: 0.85, shade: 0.8 },
  ];
}

/** A desk: the top on a panel at each end, a modesty panel along the back (the wall side). */
function desk(p: Prop, room: Rect): Part[] {
  const r = p.rect, h = p.h, horiz = r.x1 - r.x0 >= r.y1 - r.y0, b = backOf(p, room), P = 0.04;
  const ends: Rect[] = horiz ? [{ ...r, x0: r.x0 + 0.02, x1: r.x0 + 0.02 + P }, { ...r, x0: r.x1 - 0.02 - P, x1: r.x1 - 0.02 }]
    : [{ ...r, y0: r.y0 + 0.02, y1: r.y0 + 0.02 + P }, { ...r, y0: r.y1 - 0.02 - P, y1: r.y1 - 0.02 }];
  const back: Rect = b.x > 0 ? { ...r, x0: r.x1 - 0.06, x1: r.x1 - 0.03 } : b.x < 0 ? { ...r, x0: r.x0 + 0.03, x1: r.x0 + 0.06 }
    : b.y > 0 ? { ...r, y0: r.y1 - 0.06, y1: r.y1 - 0.03 } : { ...r, y0: r.y0 + 0.03, y1: r.y0 + 0.06 };
  return [{ r, y: h - 0.04, h: 0.04, shade: 1 }, ...ends.map((e) => ({ r: e, y: 0, h: h - 0.04, shade: 0.7 })), { r: back, y: 0.3, h: h - 0.34, shade: 0.7 }];
}
