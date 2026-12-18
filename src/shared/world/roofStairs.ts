// The stairs up in every building two stories or more: a stairwell in a back corner of the ground
// floor (away from the door, and off the bar side of a bar), up through every floor the building
// has (world/storeys.ts) and out at a door on the roof (world/roofDoors.ts); a house's stop at its
// top floor. A tall one has an elevator in front of its stairs. Standing in the part of the ground
// floor every floor above shares (a tower's shaft, the taller half of a block), so it climbs
// straight up through them all. Towers and apartment blocks keep their own core in the middle
// (world/interiors.ts). Whatever stood where the stairs go is cleared; partitions through it are cut
// back to it.
import type { Rect } from '../math';
import type { Building } from './cityTypes';
import type { Interior, PropKind, Spot } from './interiors';
import { FLOOR_H } from './levels';
import type { Plate } from './plates';
import { type StairPlan, stairwell } from './stairs';

const T = 0.3, SW = 2.4, SD = 4.4, WALL_H = 2.8;
/** Room to stand at the stairwell's door (m, out from it and along it), and in front of it. */
const CLEAR = 1.6, CLEAR_D = 1.8, APPROACH = 0.9;
/** The shell's walls come first in an interior's list: the front (two, either side of the door),
 *  the sides and the back. */
const SHELL = 5;
/** Fixtures in runs, cut back where the stairwell takes their end. */
const RUNS = new Set<PropKind>(['shelf', 'fridge', 'rack', 'stove', 'prep', 'counter']);
/** What a room's there for: the stairs go elsewhere rather than through these. */
const KEEP = new Set<PropKind>(['bar', 'bars', 'stage', 'pole', 'dj', 'pool', 'dartboard', 'shuffleboard', 'jukebox', 'keno', 'piano', 'slots', 'lift']);

/** A building's local frame (world/interiors.ts frame). */
export interface Frame {
  W: number; D: number; inward: number;
  rect: (a0: number, a1: number, d0: number, d1: number) => Rect;
  point: (a: number, d: number) => { x: number; y: number };
}

const overlaps = (r: Rect, q: Rect) => r.x0 < q.x1 && r.x1 > q.x0 && r.y0 < q.y1 && r.y1 > q.y0;

/** What's left of a wall with `q` cut out of it along its length. */
function cut(r: Rect, q: Rect): Rect[] {
  if (!overlaps(r, q)) return [r];
  const along = r.x1 - r.x0 >= r.y1 - r.y0;
  const parts = along
    ? [{ ...r, x1: Math.min(r.x1, q.x0) }, { ...r, x0: Math.max(r.x0, q.x1) }]
    : [{ ...r, y1: Math.min(r.y1, q.y0) }, { ...r, y0: Math.max(r.y0, q.y1) }];
  return parts.filter((p) => p.x1 - p.x0 > 0.05 && p.y1 - p.y0 > 0.05);
}

/** Whether a building gets stairs to its roof (in a back corner: a bar's, the corner off the bar side). */
export const hasRoofStair = (b: Building): boolean => b.kind !== 'house' && !b.obb && b.h >= 2 * FLOOR_H;
/** How much of the corner they take, with the room to stand at their door. */
export const ROOF_STAIR = { w: SW + T + CLEAR, d: SD + T };
/** The back corner they go in first (a layout keeps out of it): the left (low `a`) one for a bar
 *  or when the door's right of the middle, else the right one. */
export const roofStairLeft = (layout: Interior['layout'], doorA: number, ia0: number, ia1: number): boolean =>
  layout === 'club' || layout === 'saloon' || layout === 'barroom' || doorA > (ia0 + ia1) / 2;

/** The core going up: `n` floors above (0: stairs to the roof alone), inside `core` (the plate every
 *  floor shares, world/plates.ts; the whole room when absent), an elevator in front of the stairs
 *  when `lift`, and no roof door over a house (`cap`). */
export interface CoreWish { n: number; core?: Plate | null; lift?: boolean; cap?: boolean }
/** The elevator's car (m, across and deep) and room to wait in front of it. */
export const LIFT_W = 2.0, LIFT_D = 1.5, LIFT_WAIT = 1.8;

/** Gives interior i (on building b, door `doorA` across its frontage) stairs to the roof, or a core
 *  up through its floors: the stairwell's plan, or null when there's no room for one. */
export function addRoofStair(i: Interior, b: Building, F: Frame, doorA: number, wish: CoreWish = { n: 0 }): StairPlan | null {
  if (i.stairs || i.floors.length || (!wish.n && !hasRoofStair(b))) return null;
  const c = wish.core;
  const ia0 = Math.max(T, c?.a0 ?? T), ia1 = Math.min(F.W - T, c?.a1 ?? F.W - T), iD = Math.min(F.D - T, c?.d1 ?? F.D - T), d0 = iD - (b.spacious && iD-(c?.d0??0)>11 ? 5.5 : SD);
  const width = b.spacious && ia1-ia0>=10 ? 3.2 : SW;
  const front = wish.lift ? LIFT_D + LIFT_WAIT : 0;
  if (ia1 - ia0 < width + CLEAR + 1 || d0 - T - front < CLEAR_D + 0.6 || d0 - T - front < (c?.d0 ?? 0)) return null;
  const bar = i.layout === 'club' || i.layout === 'saloon' || i.layout === 'barroom';
  const first = roofStairLeft(i.layout, doorA, ia0, ia1);
  // The corner away from the door (a bar's: off the bar side); else the other one, if that's clear.
  const fit = (left: boolean) => {
    const plan: StairPlan = left ? { a0: ia0, a1: ia0 + width, d0, d1: iD, door: 1 } : { a0: ia1 - width, a1: ia1, d0, d1: iD, door: -1 };
    // With a strip kept clear in front of it, so no partition or doorway's left hard against it.
    const box = F.rect(plan.a0 - T, plan.a1 + T, d0 - T - front - APPROACH, iD + (iD < F.D - T - 0.01 ? T : 0));
    const e0 = d0 - T - front - APPROACH;
    const landing = left ? F.rect(plan.a1 + T, plan.a1 + T + CLEAR, e0, d0 + CLEAR_D) : F.rect(plan.a0 - T - CLEAR, plan.a0 - T, e0, d0 + CLEAR_D);
    // Kept clear of where people do business, and of the room round it (an office's doorway), and of
    // the street door (a turned frame's corner can be against the front wall: world/storeys.ts).
    const M = 1.5;
    const at = (s?: Pick<Spot, 'x' | 'y'>) => !!s && [box, landing].some((q) => s.x >= q.x0 - M && s.x <= q.x1 + M && s.y >= q.y0 - M && s.y <= q.y1 + M);
    // Never through what the room is for: a vault, the cells, a bar, a stage, a game.
    const keeps = (r: Rect) => overlaps(r, box) || overlaps(r, landing);
    if (i.vault && (keeps(i.vault.room) || keeps(i.vault.door))) return null;
    if (i.props.some((p) => KEEP.has(p.kind) && keeps(p.rect))) return null;
    return at(i.place) || at(i.counter) || at(i.clerk) || at(i.desk) || i.guards.some((g) => at(g.spot)) || (i.wings ?? []).some(at) ? null : { plan, box, landing };
  };
  const got = fit(first) ?? (bar ? null : fit(!first));
  if (!got) return null;
  const { plan, box, landing } = got;
  // Long counters, shelves and racks stop short of the stairwell; anything else in the way goes.
  i.props = i.props.flatMap((p) => {
    if (!overlaps(p.rect, box) && !overlaps(p.rect, landing)) return [p];
    if (!RUNS.has(p.kind)) return [];
    const long = (r: Rect) => Math.max(r.x1 - r.x0, r.y1 - r.y0);
    return cut(p.rect, box).flatMap((r) => cut(r, landing)).filter((r) => long(r) >= 1.0).map((rect) => ({ ...p, rect }));
  });
  // A gun shop's workbench it took goes, and the spot at it (world/shopLayout.ts keeps it to the other wall).
  if (i.bench && !i.props.some((p) => p.kind === 'workbench')) delete i.bench;
  i.walls = i.walls.flatMap((w, k) => k < SHELL ? [w] : cut(w.rect, box).flatMap((r) => cut(r, landing)).map((rect) => ({ ...w, rect })));
  const wall = (a0: number, a1: number, e0: number, e1: number, h: number) => { if (a1 - a0 > 0.05 && e1 - e0 > 0.05) i.walls.push({ rect: F.rect(a0, a1, e0, e1), h }); };
  const prop = (kind: PropKind, a0: number, a1: number, e0: number, e1: number, h: number) => { i.props.push({ kind, rect: F.rect(a0, a1, e0, e1), h }); };
  // Standing inside a deeper ground floor (a tower's podium), the stairwell has a back wall of its own.
  if (iD < F.D - T - 0.01) wall(plan.a0 - T, plan.a1 + T, iD, iD + T, WALL_H);
  i.stairs = stairwell(plan, 0, wish.n, F.rect, F.point, F.inward, wall, prop, wish.cap);
  if (wish.n) {
    const am = (plan.a0 + plan.a1) / 2, e1 = d0 - T;
    if (wish.lift) prop('lift', am - LIFT_W / 2, am + LIFT_W / 2, e1 - LIFT_D, e1, WALL_H);
    i.lift = wish.lift ? { ...F.point(am, e1 - LIFT_D - 0.9), angle: F.inward } : i.stairs.landing;
    if (wish.lift) i.elevator = true;
  }
  return plan;
}
