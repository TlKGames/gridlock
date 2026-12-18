// An airport terminal's one big floor (layout 'terminal', world/interiors.ts), from the landside doors
// to the glass onto the apron. The check-in hall: desks in islands either side of the doors, the bag
// belt behind the agents, waiting lines in front, departure boards facing whoever comes in, benches
// along the front wall. The security line across the hall, open only through its screening lanes (an
// X-ray belt and a walk-through arch in each, glass barriers between). Airside, the departures lounge:
// duty-free shelves past the lanes, a gate at each stand (a door in the glass, the gate desk, rows of
// seats facing the apron with carry-ons at people's feet), and between the middle gates the bar
// against the glass: the bar down its partition, stools along it and along a ledge at the window,
// cafe tables, a departure board, bags by the stools.
import type { Rect } from '../math';
import { BAR_STOOL_H, STOOL_GAP, STOOL_OUT } from './barLayout';
import type { Spot } from './interiors';
import { faces, type LayoutCtx, type LayoutSpots } from './layoutCtx';

/** The floor's ceiling height inside (m); the shell's walls stand to the roof. */
export const TERMINAL_H = 5.5;
const SHELL_H = TERMINAL_H + .5;
/** The security line (m in from the front wall), its lanes' width, and how many. */
const SEC = 14, LANE = 4, LANES = 4;
/** A pair of glass doors at the front (a double door), how far the side doors are from the middle
 *  one; a gate's door in the glass. */
const DOOR = 2.4, SIDE_DOORS = 40, GATE = 2.0;
/** A check-in island: its length and how far either side of the doors the two pairs stand. */
const ISLAND = 16, ISLANDS = [22, 56];
/** Gate seating: a backed row's depth and height. */
const ROW = 0.6, ROW_H = 0.85, SEATS = '#2f3b4c';
/** Carry-ons come in a few colors. */
const BAGS = ['#2a3240', '#7a1f2a', '#1f4d6b', '#3a3a3e', '#6b5a2a', '#4a2a4a'];
const bag = (k: number) => ({ color: BAGS[k % BAGS.length] });
/** The bar's depth back from the glass, and its counter's length. */
const BAR_D = 14, BAR_LEN = 12;

export interface TerminalSpots {
  /** The airside floor and the bar's corner of it (world rects). */
  airside: Rect; bar: Rect;
  /** Each gate's door in the glass (just inside it, facing out to the apron), along the frontage. */
  gates: Spot[];
  /** Clear floor beside the arches and behind the gate desks. */
  screeners: Spot[];
  agents: Spot[];
  /** Where you come out of security, airside. */
  entry: Spot;
  /** Just outside each of the front doors, facing out: where arriving passengers come out. */
  arrivals: Spot[];
}

export function terminalRoom(c: LayoutCtx, gates: number): LayoutSpots & { terminal: TerminalSpots } {
  const { ia0, ia1, iD, T, Dr, doorA, prop } = c, f = faces(c), W = ia1 + T;
  const n = Math.max(1, gates), pitch = W / n, gateA = Array.from({ length: n }, (_, k) => (k + 0.5) * pitch);
  // The shell: three pairs of doors at the front, the sides, the glass at the back with the gates.
  let a = 0;
  const doors: number[] = [];
  for (const d of [doorA - SIDE_DOORS, doorA, doorA + SIDE_DOORS]) {
    if (d - DOOR / 2 < T + 1 || d + DOOR / 2 > W - T - 1) continue;
    c.wall(a, d - DOOR / 2, 0, T, SHELL_H);
    a = d + DOOR / 2;
    doors.push(d);
  }
  c.wall(a, W, 0, T, SHELL_H);
  c.wall(0, T, 0, Dr, SHELL_H);
  c.wall(W - T, W, 0, Dr, SHELL_H);
  // Return the end walls around the corners. Glass starts inside each
  // post, so the side cladding cannot show through a cut in the front.
  const post = T + .18;
  c.wall(0, post, iD, Dr, SHELL_H);
  c.wall(W-post, W, iD, Dr, SHELL_H);
  a = post;
  for (const g of gateA) { c.wall(a, g - GATE / 2, iD, Dr, SHELL_H, true); a = g + GATE / 2; }
  c.wall(a, W-post, iD, Dr, SHELL_H, true);
  checkIn(c);
  const screeners = security(c);
  // Duty-free either side of the walk on from the lanes.
  for (const s of [-1, 1]) {
    const a0 = doorA + s * 5, a1 = doorA + s * 15;
    for (const d of [SEC + 6, SEC + 9]) prop('shelf', Math.min(a0, a1), Math.max(a0, a1), d, d + 0.6, 1.6);
  }
  // The gates, and the bar between the middle two.
  const half = Math.min(12, pitch / 2 - 1.5);
  const mid = n >= 2 ? Math.floor((n - 1) / 2) : -1;
  gateA.forEach((g, k) => gate(c, g, half, k));
  const B1 = mid >= 0 ? gateA[mid + 1] - half - 1.5 : ia1, B0 = mid >= 0 ? gateA[mid] + half + 1.5 : ia1 - 19;
  const spots = bar(c, B0, B1);
  const corner = (a0: number, d0: number, a1: number, d1: number): Rect => {
    const p = c.at(a0, d0, 0), q = c.at(a1, d1, 0);
    return { x0: Math.min(p.x, q.x), y0: Math.min(p.y, q.y), x1: Math.max(p.x, q.x), y1: Math.max(p.y, q.y) };
  };
  return {
    ...spots,
    terminal: {
      airside: corner(ia0, SEC + T, ia1, iD), bar: corner(B0, iD - BAR_D, B1, iD),
      screeners, agents: gateA.map(g => c.at(g + 2.9, iD - 2.5, f.out)),
      gates: gateA.map((g) => c.at(g, iD - 0.6, f.in)),
      entry: c.at(doorA, SEC + 4.5, f.in),
      arrivals: doors.map((d) => c.at(d, -2.5, f.out)),
    },
  };
}

/** The check-in islands, the boards facing the doors and the benches along the front wall. */
function checkIn(c: LayoutCtx): void {
  const { ia0, ia1, doorA, prop } = c;
  for (const o of ISLANDS) for (const s of [-1, 1]) {
    const m = doorA + s * o, a0 = Math.max(ia0 + 3, m - ISLAND / 2), a1 = Math.min(ia1 - 3, m + ISLAND / 2);
    if (a1 - a0 < 6) continue;
    // The desks, the agents' aisle, the belt taking the bags off through the wall behind.
    prop('counter', a0, a1, 8, 8.8, 1.05);
    prop('belt', a0, a1, 9.8, 10.5, 0.45);
    c.wall(a0, a1, 10.5, 10.8, 3.2);
    // The waiting line: two rows of belt barrier, open at alternate ends.
    prop('barrier', a0 + 1, a1, 5.8, 5.86, 0.95);
    prop('barrier', a0, a1 - 1, 4.2, 4.26, 0.95);
  }
  for (const s of [-1, 1]) {
    prop('departures', doorA + s * 8 - 1.2, doorA + s * 8 + 1.2, 3.8, 4.1, 2.9);
    const a0 = doorA + s * 12, a1 = doorA + s * 20;
    prop('bench', Math.min(a0, a1), Math.max(a0, a1), c.T + 0.1, c.T + 0.1 + ROW, ROW_H, { back: 'd0', color: SEATS });
  }
}

/** The security line: a wall across the hall but for the lanes, each an X-ray belt and an arch with
 *  glass barriers closing the rest, so the way through is the arch. */
function security(c: LayoutCtx): Spot[] {
  const screeners: Spot[] = [];
  const { ia0, ia1, T, doorA, prop } = c;
  const L0 = doorA - (LANES * LANE) / 2, L1 = doorA + (LANES * LANE) / 2;
  c.wall(ia0, L0, SEC, SEC + T, 5);
  c.wall(L1, ia1, SEC, SEC + T, 5);
  for (let k = 0; k < LANES; k++) {
    const s = L0 + k * LANE;
    screeners.push(c.at(s + 3.35, SEC + 1.4, faces(c).out));
    prop('belt', s + 0.4, s + 1.3, SEC - 4.5, SEC + 3.5, 0.85);
    prop('arch', s + 1.75, s + 2.85, SEC - 0.2, SEC + 0.4, 2.2);
    prop('barrier', s + 1.3, s + 1.75, SEC + 0.1, SEC + 0.16, 1.0);
    prop('barrier', s + 2.85, s + LANE, SEC + 0.1, SEC + 0.16, 1.0);
    if (k > 0) prop('barrier', s - 0.03, s + 0.03, SEC - 4.5, SEC + 3.5, 1.0);
  }
  return screeners;
}

/** A gate: the desk beside its door, rows of seats either side facing the apron (the back row
 *  back to back with one facing the concourse), and a few carry-ons at people's feet. */
function gate(c: LayoutCtx, g: number, half: number, k: number): void {
  const { iD, prop } = c;
  prop('counter', g + 1.6, g + 4.2, iD - 4.2, iD - 3.4, 1.05);
  for (const [r0, r1] of [[g - half, g - 2], [g + 5.5, g + half]]) {
    if (r1 - r0 < 2) continue;
    prop('bench', r0, r1, iD - 6.6, iD - 6.6 + ROW, ROW_H, { back: 'd0', color: SEATS });
    prop('bench', r0, r1, iD - 9.4, iD - 9.4 + ROW, ROW_H, { back: 'd0', color: SEATS });
    prop('bench', r0, r1, iD - 10.0, iD - 9.4, ROW_H, { back: 'd1', color: SEATS });
    // Bags in front of some of the seats (a 0.65 m place each).
    const seats = Math.floor((r1 - r0) / 0.65);
    for (let s = 0; s < seats; s++) {
      if ((s * 7 + k * 3 + Math.round(r0)) % 5 !== 0) continue;
      const m = r0 + (s + 0.5) * ((r1 - r0) / seats), d = s % 2 ? iD - 5.75 : iD - 8.55;
      prop('luggage', m - 0.18, m + 0.18, d, d + 0.24, 0.55, bag(s + k));
    }
  }
}

/** The bar against the glass between two gates, its partition at the `B1` end. */
function bar(c: LayoutCtx, B0: number, B1: number): LayoutSpots {
  const { iD, T, prop } = c, f = faces(c);
  c.wall(B1, B1 + T, iD - BAR_D, iD, TERMINAL_H);
  // The bar runs from the glass toward the concourse, its staff aisle open at the concourse end.
  const b0 = iD - BAR_LEN, cd = (b0 + iD) / 2 - 1.5;
  prop('bar', B1 - 2.6, B1 - 1.8, b0, iD, 1.1);
  prop('shelf', B1 - 0.55, B1 - 0.1, b0, iD, 1.9);
  const sa = B1 - 2.65 - STOOL_OUT;
  let n = 0;
  for (let d = b0 + 0.45; d + 0.2 <= iD - 0.3; d += STOOL_GAP) {
    if (Math.abs(d - cd) < 0.7) continue; // where you order
    prop('stool', sa - 0.2, sa + 0.2, d - 0.2, d + 0.2, BAR_STOOL_H);
    // A carry-on by every third stool, on the floor beside it.
    if (n++ % 3 === 1) prop('luggage', sa - 0.85, sa - 0.45, d - 0.18, d + 0.18, 0.55, bag(n));
  }
  // A ledge along the glass with stools at it: the window onto the apron.
  const l1 = B1 - 4.2;
  prop('bar', B0 + 0.4, l1, iD - 0.45, iD, 1.05);
  n = 0;
  for (let a = B0 + 0.85; a + 0.2 <= l1; a += STOOL_GAP) {
    const d = iD - 0.5 - STOOL_OUT;
    prop('stool', a - 0.2, a + 0.2, d - 0.2, d + 0.2, BAR_STOOL_H);
    if (n++ % 4 === 2) prop('luggage', a - 0.2, a + 0.2, d - 0.85, d - 0.5, 0.55, bag(n + 2));
  }
  // Cafe tables in the middle, two chairs at each.
  for (let a = B0 + 2; a + 1.5 <= l1 - 1; a += 3.6) {
    for (const d of [iD - 4.6, iD - 8.4]) {
      prop('table', a - 0.4, a + 0.4, d - 0.4, d + 0.4, 0.75);
      for (const s of [-1, 1]) prop('seat', a + s * 0.85 - 0.225, a + s * 0.85 + 0.225, d - 0.225, d + 0.225, 0.45);
    }
  }
  prop('departures', B0 + 0.5, B0 + 2.9, iD - BAR_D + 0.3, iD - BAR_D + 0.6, 2.9);
  return { counter: c.at(B1 - 3.5, cd, f.a1), clerk: c.at(B1 - 1.2, cd, f.a0) };
}
