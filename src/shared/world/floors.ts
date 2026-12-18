// Upper floors (world/levels.ts puts floor f at x + f * LEVEL_BAND). Every floor of a building is
// laid out round the same core: the stairwell (world/stairs.ts), an elevator in front of it in a
// tall building, and a corridor alongside them from the front wall to the back. Rooms open off the
// corridor on both sides, each with a doorway onto it: offices, apartments, a business's stores, wards
// or a house's bedrooms (world/storeyRooms.ts furnishes them by use). Each floor fills its own plate
// (world/plates.ts), so a tower's floors step in where its shaft does. Built in the room's local
// frame (`a` across, `d` in from the front) and handed back as rects through `rect`, lifted onto the
// floor.
import type { Rect } from '../math';
import type { Box, Prop, PropKind, Spot } from './interiors';
import { LEVEL_BAND, onFloor, UPPER_WALL_H as WALL_H } from './levels';
import type { Plate } from './plates';
import { LIFT_D, LIFT_W, LIFT_WAIT } from './roofStairs';
import { type StairPlan, type Stairwell, stairwell } from './stairs';
import { furnishUnit, type StoreyUse, unitLength } from './storeyRooms';

export type { StoreyUse } from './storeyRooms';

/** `lift`: where you come out by the elevator, or (no elevator) the stairwell's landing. `doors`: in
 *  the corridor in front of each room's doorway, facing it (a delivery's drop). `use`: what its
 *  rooms are. */
export interface UpperFloor { f: number; use: StoreyUse; rect: Rect; walls: Box[]; props: Prop[]; lift: Spot; doors: Spot[]; stairs?: Stairwell }

const T = 0.3, DOOR = 1.0;
/** The corridor's width. */
export const CORR = 2.2;
/** Narrower than this, the strip beside the corridor stays open floor. */
const MIN_ROOM = 2.2;

/** What a building's floors are: its plates (index f - 1), each floor's use, its stairwell's plan,
 *  whether it has an elevator, and whether its top floor is a house's (no stairs on up). */
export interface FloorsPlan { spacious?: boolean; plates: Plate[]; uses: StoreyUse[]; stairs: StairPlan; lift: boolean; cap: boolean }

/** The corridor beside a stairwell, on its door's side (across, from c0 to c1). */
export function corridorOf(s: StairPlan): [number, number] {
  return s.door > 0 ? [s.a1 + T, s.a1 + T + CORR] : [s.a0 - T - CORR, s.a0 - T];
}

export function upperFloors(
  plan: FloorsPlan,
  rect: (a0: number, a1: number, d0: number, d1: number) => Rect,
  point: (a: number, d: number) => { x: number; y: number }, face: number, inward: number,
): UpperFloor[] {
  const out: UpperFloor[] = [], n = plan.plates.length, s = plan.stairs;
  const am = (s.a0 + s.a1) / 2, liftE = s.d0 - T, waitD = liftE - LIFT_D - 0.9;
  plan.plates.forEach((P, idx) => {
    const f = idx + 1, use = plan.uses[idx];
    const offset = f * LEVEL_BAND;
    const lift = (r: Rect): Rect => ({ x0: r.x0 + offset, y0: r.y0, x1: r.x1 + offset, y1: r.y1 });
    const walls: Box[] = [], props: Prop[] = [], doors: Spot[] = [];
    const wall = (a0: number, a1: number, e0: number, e1: number, h = WALL_H) => { if (a1 - a0 > 0.05 && e1 - e0 > 0.05) walls.push({ rect: lift(rect(Math.min(a0, a1), Math.max(a0, a1), Math.min(e0, e1), Math.max(e0, e1))), h }); };
    const prop = (kind: PropKind, a0: number, a1: number, e0: number, e1: number, h: number) => props.push({ kind, rect: lift(rect(Math.min(a0, a1), Math.max(a0, a1), Math.min(e0, e1), Math.max(e0, e1))), h });
    const on = (a: number, d: number) => { const p = point(a, d); return onFloor(p.x, p.y, f); };
    // The shell round the plate.
    wall(P.a0 - T, P.a1 + T, P.d0 - T, P.d0);
    wall(P.a0 - T, P.a1 + T, P.d1, P.d1 + T);
    wall(P.a0 - T, P.a0, P.d0, P.d1);
    wall(P.a1, P.a1 + T, P.d0, P.d1);
    // The core: the stairwell (its own back wall where the plate runs on behind it), the elevator.
    if (s.d1 < P.d1 - 0.01) wall(s.a0 - T, s.a1 + T, s.d1, s.d1 + T);
    const well = stairwell(s, f, n, (a0, a1, e0, e1) => lift(rect(a0, a1, e0, e1)), on, inward, wall, prop, plan.cap);
    if (plan.lift) prop('lift', am - LIFT_W / 2, am + LIFT_W / 2, liftE - LIFT_D, liftE, WALL_H);
    // The corridor beside the core, front to back; the rooms either side of it.
    const corridor = corridorOf(s);
    if(plan.spacious && P.a1-P.a0>=12) corridor[s.door>0?1:0]+=s.door*.6;
    const [c0, c1] = corridor.map((c) => Math.max(P.a0, Math.min(P.a1, c))) as [number, number];
    const left = s.door > 0;
    const coreFront = plan.lift ? liftE - LIFT_D - LIFT_WAIT : s.d0 - T;
    // Stairwell side: in front of the core, and behind it where the plate's deeper.
    const sideA: [number, number] = left ? [P.a0, c0 - T] : [c1 + T, P.a1];
    const sideB: [number, number] = left ? [c1 + T, P.a1] : [P.a0, c0 - T];
    const zones: { s: [number, number]; e: [number, number] }[] = [
      { s: sideA, e: [P.d0, coreFront] },
      { s: sideA, e: [s.d1 + T, P.d1] },
      { s: sideB, e: [P.d0, P.d1] },
    ];
    // The strip between the stairwell and the outer wall (when there is one) is closed off.
    const outerA = left ? P.a0 : P.a1, wellOuter = left ? s.a0 - T : s.a1 + T;
    if (Math.abs(wellOuter - outerA) > 0.05) wall(outerA, wellOuter, s.d0 - T, s.d0);
    let k = 0;
    for (const z of zones) {
      const [s0, s1] = z.s, [e0, e1] = z.e;
      if (s1 - s0 < (plan.spacious?2.85:MIN_ROOM) || e1 - e0 < (plan.spacious?3.15:2.4)) continue;
      // Which side the corridor's on, and the wall along it.
      const corr = (left ? z.s === sideB : z.s === sideA) ? s0 : s1, outer = corr === s0 ? s1 : s0;
      const ws: [number, number] = corr === s0 ? [s0 - T, s0] : [s1, s1 + T];
      // Closing the zone off at its ends where they're not the shell.
      if (e0 > P.d0 + 0.01) wall(s0, s1, e0 - T, e0);
      if (e1 < P.d1 - 0.01) wall(s0, s1, e1, e1 + T);
      const len = unitLength(use, Math.abs(outer - corr)) * (plan.spacious ? 1.22 : 1);
      const gap = plan.spacious ? (use==='offices'||use==='wards'?1.68:1.22) : DOOR;
      const count = Math.max(1, Math.round((e1 - e0) / len)), step = (e1 - e0) / count;
      for (let u = 0; u < count; u++) {
        const u0 = e0 + u * step, u1 = u0 + step, dm = (u0 + u1) / 2;
        wall(ws[0], ws[1], u0, dm - gap / 2);
        wall(ws[0], ws[1], dm + gap / 2, u1);
        if (u > 0) wall(s0, s1, u0 - T / 2, u0 + T / 2);
        const dir = Math.sign(outer - corr);
        const outside = on(corr - dir * 0.6, dm), inside = on(corr + dir * 0.6, dm);
        doors.push({ x: outside.x, y: outside.y, angle: Math.atan2(inside.y - outside.y, inside.x - outside.x) });
        furnishUnit(use, { spacious:plan.spacious, corr, outer, u0, u1, door: dm, k: k++, f, n, wall, prop });
      }
    }
    const at = on(am, waitD);
    const stop = plan.lift ? { x: at.x, y: at.y, angle: face } : well.landing;
    out.push({ f, use, rect: lift(rect(P.a0, P.a1, P.d0, P.d1)), walls, props, lift: stop, doors, stairs: well });
  });
  return out;
}
