// Stairwells in towers and apartment blocks: the same walled room on the lobby and on every floor
// above (world/floors.ts), just left of the elevator at the back, its door onto the corridor. A real
// switchback: from the landing by the door one flight climbs half a story to the back, where a
// half-landing runs across behind the wall between the flights; turn round it and the other flight
// climbs the rest of the way to the next floor's landing. Each floor's strip (world/levels.ts) holds
// the flight up from it and the flight down to the half-landing below; walking round the end of the
// wall on the half-landing carries you onto the next strip at the same spot and the same height
// (crossLanding, in the shared foot step), so the climb never jumps. The lobby's down side is the
// solid space under the stairs; the top floor's flight up comes out at the roof door.
// Worked out from the city alone (no trig), like the rest of the world.
import type { Rect } from '../math';
import type { City } from './cityTypes';
import type { Interior, PropKind, Spot } from './interiors';
import { FLOOR_H, LEVEL_BAND } from './levels';

export const DIVIDER_H = .96;
export function stairDivider(w:{rect:Rect;h:number}){
  const r=w.rect;
  return w.h===DIVIDER_H && Math.abs(Math.min(r.x1-r.x0,r.y1-r.y0)-2*RAIL)<.001;
}

export interface Stairwell {
  f: number;
  /** Inside the stairwell's walls (on its floor's strip, world/levels.ts). */
  rect: Rect;
  /** The half-landing at the top of the flight up (on the top floor: the way out to the roof). */
  up: Rect;
  /** The half-landing at the bottom of the flight down; none in the lobby. */
  down: Rect | null;
  /** The top floor: the flight up comes out on the roof. */
  roof: boolean;
  /** A house's top floor: no flight up, the stair's opening railed off (no roof door). */
  capped?: boolean;
  /** Where you come out arriving from another floor by the lift spot (AI, world/floors.ts). */
  landing: Spot;
  /** Out through the door, onto the corridor (a unit vector). */
  out: { x: number; y: number };
  /** Painted on the landing at the foot of each flight: which way it goes, reading up the flight
   *  (d: the way you walk onto it, a unit vector). */
  signs: StairSign[];
  /** The flights' shape, for heights, the turn and drawing. */
  flight: Flight;
}

/** `foot`: the middle of the line the first risers stand on; `dir`: up the flight up (toward the
 *  back); `across`: from the flight up toward the flight down; `mid`: the end of the wall between
 *  them. `u` / `w`: the flight up's and down's lanes, foot to back wall; `land`: the floor landing.
 *  `run`: foot to half-landing (m); `going` and `rise` each step's; `turn`: the half-landing joins
 *  the flights (no wall all the way to the back). */
export interface Flight {
  foot: { x: number; y: number }; dir: { x: number; y: number }; across: { x: number; y: number }; mid: { x: number; y: number };
  u: Rect; w: Rect; land: Rect; run: number; depth: number; going: number; rise: number; steps: number; turn: boolean;
}

export interface StairSign { x: number; y: number; d: { x: number; y: number }; up: boolean }

/** Where the stairwell sits in the room's local frame (`a` across, `d` in from the front), and which
 *  side its door is on: +1 the a1 side (it stands left of the corridor), -1 the a0 side (right of it). */
export interface StairPlan { a0: number; a1: number; d0: number; d1: number; door: 1 | -1 }

/** Walls, the stairwell's size, its door; the floor landing and the half-landing's depth; the wall
 *  between the flights (half its thickness); risers a flight (half a story: 9 of 178 mm, on 250 mm
 *  goings, about 35 degrees). */
const T = 0.3, WALL_H = 2.8, SW = 2.4, SD = 4.4, DOOR = 1.2, LANDING = 1.5, HALF = 0.9, RAIL = 0.08, STEPS = 9;
const RISE = FLOOR_H / 2;
/** How far in front of the first tread a flight's marking is painted. */
const SIGN = 0.4;

/** The stairwell for a room with inside faces ia0..ia1 across and iD deep, beside the corridor
 *  (c0..c1, the lines the units' corridor walls stand on), at the back. Left of the corridor with
 *  the lobby's front 4.6 m clear when there's room; in a small block, a compact one on whichever side
 *  fits. Null only when the room can't take a stairwell at all. */
export function stairPlan(ia0: number, ia1: number, iD: number, c0: number, c1: number, spacious=false): StairPlan | null {
  // Two wider runs and a deeper turn when the lobby can spare the space.
  const width = spacious && ia1-ia0>=10 ? 3.2 : SW;
  const depth = spacious && iD>=10.8 ? 5.5 : SD;
  const d1 = iD, d0 = iD - depth;
  const left = { a0: c0 - T - width, a1: c0 - T, d0, d1, door: 1 as const };
  if (left.a0 - T >= ia0 + 0.6 && d0 - T >= 4.8) return left;
  // Compact: just room in front of it for the door and the landing.
  if (d0 - T < 1.4) return null;
  if (left.a0 - T >= ia0 + 0.2) return left;
  const right = { a0: c1 + T, a1: c1 + T + width, d0, d1, door: -1 as const };
  if (right.a1 + T <= ia1 - 0.2) return right;
  // A narrow block: against its side wall, the door onto the middle of the floor.
  const side = { a0: ia0, a1: ia0 + width, d0, d1, door: 1 as const };
  if (side.a1 + T + 1.0 <= ia1) return side;
  return null;
}

type Local = (a0: number, a1: number, d0: number, d1: number) => Rect;
type At = (a: number, d: number) => { x: number; y: number };
const unit = (a: { x: number; y: number }, b: { x: number; y: number }) => { const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: (b.x - a.x) / l, y: (b.y - a.y) / l }; };

/** Builds floor f's stairwell (n = the floors above the lobby): its walls and fittings through
 *  `wall` / `prop` (local frame), and the stairwell itself through `rect` / `point` (already on
 *  that floor's strip). The treads are drawn from `flight` (render/stairFlights.ts). `cap`: the
 *  top floor has no way on up (a house), its stair opening railed off. */
export function stairwell(
  s: StairPlan, f: number, n: number, rect: Local, point: At, face: number,
  wall: (a0: number, a1: number, d0: number, d1: number, h: number) => void,
  prop: (kind: PropKind, a0: number, a1: number, d0: number, d1: number, h: number) => void,
  cap = false,
): Stairwell {
  const { a0, a1, d0, d1 } = s, am = (a0 + a1) / 2, wide = d1-d0 > SD+.1,
    f0 = d0 + (wide ? 1.8 : LANDING), dm = d1 - (wide ? 1.32 : HALF);
  // Stairs to the roof from a ground floor alone have no turn: the flight up ends at the roof door.
  const turn = !(f === 0 && f === n);
  // Walls: the front, the far side, and the corridor side with the door onto the landing. The back
  // is the building's back wall.
  wall(a0 - T, a1 + T, d0 - T, d0, WALL_H);
  const [blind0, blind1, door0, door1] = s.door > 0 ? [a0 - T, a0, a1, a1 + T] : [a1, a1 + T, a0 - T, a0];
  wall(blind0, blind1, d0, d1, WALL_H);
  wall(door0, door1, d0, d0 + 0.25, WALL_H);
  wall(door0, door1, d0 + 0.25 + (wide ? 1.48 : DOOR), d1, WALL_H);
  // Collision spine under the open rail. The handrails and pickets follow
  // the rising treads, leaving the turn unobstructed.
  wall(am - RAIL, am + RAIL, f0, turn ? dm : d1, DIVIDER_H);
  // The flight up is on the side away from the door on every floor (stacked, as real stairs are);
  // the flight down beside it.
  const [u0, u1]: [number, number] = s.door > 0 ? [a0, am - RAIL] : [am + RAIL, a1];
  const [w0, w1]: [number, number] = s.door > 0 ? [am + RAIL, a1] : [a0, am - RAIL];
  // The lobby has nothing below: the space under the flight to the first floor is closed off.
  if (f === 0) prop('rail', w0, w1, f0, turn ? dm : d1, 1.2);
  // A house's top floor: a balustrade along the opening where a flight up would be (the half-landing
  // behind it is where the flight down turns, so it's left open).
  const capped = cap && f === n && f > 0;
  if (capped) prop('rail', u0, u1, f0, dm, 1.0);
  const land = point(am, d0 + 0.8), toward = point(am + s.door, d0 + 0.8);
  const back = point(am, d1), foot = point(am, f0);
  const d = unit(land, back);
  const sign = (a: [number, number], up: boolean): StairSign => ({ ...point((a[0] + a[1]) / 2, f0 - SIGN), d, up });
  return {
    signs: capped ? [sign([w0,w1],false)] : f > 0 ? [sign([u0, u1], true), sign([w0, w1], false)] : [sign([u0, u1], true)],
    out: unit(land, toward),
    f, rect: rect(a0, a1, d0, d1),
    up: rect(u0, u1, dm, d1),
    down: f > 0 ? rect(w0, w1, dm, d1) : null,
    roof: f === n,
    ...(capped ? { capped } : {}),
    landing: { x: land.x, y: land.y, angle: face },
    flight: {
      foot, dir: unit(foot, back), across: unit(point((u0 + u1) / 2, f0), point((w0 + w1) / 2, f0)), mid: point(am, dm),
      u: rect(u0, u1, f0, d1), w: rect(w0, w1, f0, d1), land: rect(a0, a1, d0, f0),
      run: dm - f0, depth: d1 - f0, going: (dm - f0) / (STEPS - 1), rise: RISE / STEPS, steps: STEPS, turn,
    },
  };
}

/** Interior i's stairwell on floor f (0 = the lobby), if it has one. */
export const stairwellOn = (i: Interior, f: number): Stairwell | undefined => (f === 0 ? i.stairs : i.floors[f - 1]?.stairs);

const inRect = (r: Rect, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;

/** How far up the flights a point is (from the foot line), and which side of the wall between them
 *  (< 0 the flight up's, > 0 the flight down's). */
function place(fl: Flight, x: number, y: number): { along: number; side: number } {
  return {
    along: (x - fl.foot.x) * fl.dir.x + (y - fl.foot.y) * fl.dir.y,
    side: (x - fl.mid.x) * fl.across.x + (y - fl.mid.y) * fl.across.y,
  };
}

/** Finds the stairwell a point is in (on any floor), by a coarse grid over the world. */
export class StairIndex {
  private cells = new Map<number, { k: number; s: Stairwell }[]>();
  private static readonly CELL = 32;

  constructor(city: City) {
    city.interiors.forEach((i, k) => {
      for (let f = 0; f <= i.floors.length; f++) {
        const s = stairwellOn(i, f);
        if (!s) continue;
        const C = StairIndex.CELL;
        for (let cy = Math.floor(s.rect.y0 / C); cy <= Math.floor(s.rect.y1 / C); cy++) {
          for (let cx = Math.floor(s.rect.x0 / C); cx <= Math.floor(s.rect.x1 / C); cx++) {
            const key = cy * 100000 + cx;
            const list = this.cells.get(key) ?? [];
            list.push({ k, s });
            this.cells.set(key, list);
          }
        }
      }
    });
  }

  /** The stairwell (and its interior's index) a point stands in, or null. */
  at(x: number, y: number): { k: number; s: Stairwell } | null {
    const C = StairIndex.CELL;
    for (const hit of this.cells.get(Math.floor(y / C) * 100000 + Math.floor(x / C)) ?? []) if (inRect(hit.s.rect, x, y)) return hit;
    return null;
  }

  /** Which half-landing a point is on: 1 the one up (on the top floor, the way out to the roof), -1
   *  the one down, 0 neither. */
  static way(s: Stairwell, x: number, y: number): 1 | -1 | 0 {
    if (inRect(s.up, x, y)) return 1;
    if (s.down && inRect(s.down, x, y)) return -1;
    return 0;
  }

  /** How high the tread under a point is over its floor (m): up the flight up, down the flight down. */
  static lift(s: Stairwell, x: number, y: number): number {
    const fl = s.flight, p = place(fl, x, y);
    if (p.along <= 0 || !inRect(s.rect, x, y)) return 0;
    const k = Math.min(fl.steps, Math.floor(p.along / fl.going) + 1);
    if (p.side < 0) return k * fl.rise;
    return s.down ? -k * fl.rise : 0;
  }

  /** The tread height under a point anywhere (0 off the stairs). */
  liftAt(x: number, y: number): number {
    const hit = this.at(x, y);
    return hit ? StairIndex.lift(hit.s, x, y) : 0;
  }
}

/** A walker that went round the end of the wall on a half-landing, from (px, py) to where it is now,
 *  goes onto the strip the flight it turned onto belongs to (same spot, same height). Round to the
 *  roof door's side on the top floor, the turn is the roof door's (server systems/lifts.ts): held. */
export function crossLanding(stairs: StairIndex, b: { x: number; y: number }, px: number, py: number): void {
  if (px === b.x && py === b.y) return;
  const hit = stairs.at(b.x, b.y);
  if (!hit || !hit.s.flight.turn) return;
  const fl = hit.s.flight, now = place(fl, b.x, b.y), was = place(fl, px, py);
  if (now.along < fl.run - 0.05 || (now.side > 0) === (was.side > 0) || !inRect(hit.s.rect, px, py)) return;
  if (now.side > 0) {
    // Onto the flight up to the next floor.
    if (hit.s.roof) { b.x = px; b.y = py; return; }
    b.x += LEVEL_BAND;
  } else if (hit.s.f > 0) b.x -= LEVEL_BAND;
}
