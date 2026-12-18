// Walk-in ground floors for places whose pack spec names a layout (`interior`). Worked out from the
// city alone, so server physics, client prediction and drawing agree. Each fills its building footprint:
// a shell of walls with a gap at the door (people fit, cars don't), partitions, solid furniture, the counter where you
// do business and the spot where the clerk stands.
import { counterTrade } from '../counterTrade';
import type { Rect } from '../math';
import { INTERIOR_PLANS, type InteriorLayout, PROPERTIES, RULES, SERVICES, ZONES } from '../packs';
import type { PlanJob, PostPose } from '../packs/types';
import { type Building, type City, DIR_VEC, Dir, type Lot, type Place } from './cityTypes';
import { KIOSK_MIN_WIDTH } from './gas';
import { plainLayout } from './buildingUse';
import { furnish, GENERIC, type GenericLayout } from './genericInteriors';
import { CORR, type UpperFloor } from './floors';
import { type Stairwell, stairPlan, stairwell } from './stairs';
import { hasRoofStair, LIFT_D, LIFT_WAIT, ROOF_STAIR, roofStairLeft } from './roofStairs';
import { corePlate } from './plates';
import { addStoreys, buildFloors, liftFor, storeyPlates } from './storeys';
import { arcadeRoom } from './arcadeLayout';
import { barnRoom } from './barnLayout';
import type { Grounds } from './grounds';
import { barRoom } from './barLayout';
import { clubRoom } from './clubLayout';
import { dinerRoom } from './dinerLayout';
import { hospitalRoom } from './hospitalLayout';
import type { LayoutCtx } from './layoutCtx';
import { saloonRoom } from './saloonLayout';
import { TERMINAL_H, terminalRoom, type TerminalSpots } from './terminalLayout';
import { shopRoom } from './shopLayout';
import { warehouseRoom } from './warehouseLayout';
import { WORLD } from './worldSpec';

export type PropKind = 'dockTruck' | 'dockVan' | 'counter' | 'shelf' | 'table' | 'booth' | 'bar' | 'rack' | 'desk' | 'stool' | 'dance' | 'bench' | 'bars'
  | 'lift' | 'stairs' | 'bed' | 'step' | 'stepDown' | 'rail' | 'nosing' | 'nosingDown' | 'piano' | 'slots'
  | 'stage' | 'pole' | 'seat' | 'couch' | 'pool' | 'dartboard' | 'shuffleboard' | 'jukebox' | 'keno'
  /** A drinks fridge; a kitchen's cooking line and steel prep tables; a DJ's booth; a bay curtain; a
   *  workshop's workbench (worked at standing, not sat on). */
  | 'fridge' | 'stove' | 'prep' | 'dj' | 'curtain' | 'workbench'
  /** An arcade's game cabinet, and the high-score board on its wall by the door. */
  | 'cabinet' | 'scoreboard'
  /** An airport terminal's (world/terminalLayout.ts): a departure board on its stand, a bag belt or
   *  an X-ray machine's, a walk-through arch (walked through, not solid), a line of glass or belt
   *  barrier, a carry-on bag on the floor. */
  | 'departures' | 'belt' | 'arch' | 'barrier' | 'luggage'
  /** An upper tier's floor (a cellblock's walkway, a stair's tread), drawn `on` high: not solid. */
  | 'gallery';
/** Not solid: drawn on the floor only. */
export const FLAT_PROPS = new Set<PropKind>(['dance', 'stairs', 'step', 'stepDown', 'nosing', 'nosingDown']);
/** Not solid, but drawn standing up from the floor: walked onto (a stage) or sat on (a seat). */
export const STOOD_ON = new Set<PropKind>(['stage', 'seat']);
/** Whether a prop of this kind stops you walking through it. */
export const solidProp = (kind: PropKind, on = 0): boolean => on < 1.8 && !FLAT_PROPS.has(kind) && !STOOD_ON.has(kind) && kind !== 'arch' && kind !== 'gallery';
/** `glass`: a wall glazed from a sill up (render/interiors.ts), solid all the same. */
export interface Box { rect: Rect; h: number; glass?: boolean }
/** `color`: a plan's own for this piece. */
/** `back`: which way a long seat's back faces (a unit vector), where the room's walls don't say
 *  (a diner's booths face each other across their table). */
/** `back`: the side a long seat's back (or a machine's back) is on. `on`: what it stands on is this
 *  high (a machine on a bar counter), its drawing lifted that much. */
export interface Prop extends Box { kind: PropKind; color?: string; back?: { x: number; y: number }; on?: number }
/** `h`: on a seat, its cushion's height (m; world/seats.ts), so whoever sits there is drawn on it. */
export interface Spot { x: number; y: number; angle: number; h?: number }

export interface Interior {
  place: Place;
  /** Appended after indexed rooms in existing towns. */
  annex?: boolean;
  property: boolean;
  building: number;     // index into City.buildings
  layout: InteriorLayout;
  room: Rect;           // the walk-in room (inside the shell)
  /** Wall height: the drawn cutaway and the solid walls agree on it. */
  wallH: number;
  walls: Box[];         // shell (with the door gap) and partitions
  props: Prop[];        // solid furniture (the dance floor is a floor patch, not solid)
  counter: Spot;        // where a customer stands to do business
  clerk: Spot;          // where the clerk stands
  /** Who works the counter (ped archetype id); the clerk by default. */
  clerkArch: string;
  /** The counter's job where it isn't a shop's (InteriorPlan.clerkJob). */
  clerkJob?: PlanJob;
  guards: { spot: Spot; arch: string; pose?: PostPose; job?: PlanJob }[];
  /** Where those kept on a stage wait for their turn on it (a club's dancers; InteriorPlan.wings). */
  wings?: Spot[];
  /** A business's desk in its back room: where the owner does the books (safe, pay-off, meetings). */
  desk?: Spot;
  /** A gun shop's workbench: where customers work on their guns (hud/gunsmith.ts). */
  bench?: Spot;
  casinoVault?: { box: Rect; at: Spot };
  /** A strongroom (the bank): its steel door is a gate in the collision world that explosions open. */
  vault?: { door: Rect; room: Rect; cash: { x: number; y: number }[] };
  /** Locked cells (InteriorPlan.cells): where Jail Time sentences are served (server/fate.ts). */
  cells?: Rect[];
  /** Towers and apartment blocks: where the way between floors starts in the lobby (the elevator,
   *  or the stairwell's landing in an apartment block), and the floors above. */
  lift?: Spot;
  floors: UpperFloor[];
  /** The lift has a floor menu (an elevator, or the stairs of a block too small for a stairwell). */
  elevator?: boolean;
  /** The lobby's stairwell (world/stairs.ts); each floor has its own. */
  stairs?: Stairwell;
  /** A plain building's generated ground floor (world/genericInteriors.ts): its place is only a door. */
  generic?: boolean;
  /** Floor areas a layout marks for their use (a kitchen's tiles, a ward's vinyl), drawn over the room's. */
  zones?: FloorZone[];
  /** An airport terminal's airside, bar, gates and the way out of security (world/terminalLayout.ts). */
  terminal?: TerminalSpots;
  /** A building on grounds (world/grounds.ts GroundsRoom; `building` is then -1): the model that
   *  draws it, walls, fittings and all (its roof and loft cut away when you're in). */
  model?: string;
  /** The doorway people go in and out by and the way out of it (unit), where it isn't on its lot's
   *  street front (server ai/doors.ts): a building on grounds. */
  door?: { x: number; y: number; fx: number; fy: number };
  /** What its lift's floor menu calls each floor (a barn's ladder: the ground floor, the loft). */
  floorNames?: string[];
}
export type FloorUse = 'kitchen' | 'clinical' | 'waiting';
export interface FloorZone { rect: Rect; use: FloorUse }

const T = 0.3, GAP = 1.6, WALL_H = 2.8;
/** The local frame: `a` across the frontage, `d` in from the front wall. */
function frame(lot: Lot) {
  const b = lot.building!.rect, f = lot.front;
  const along = f === Dir.N || f === Dir.S;
  const W = along ? b.x1 - b.x0 : b.y1 - b.y0, D = along ? b.y1 - b.y0 : b.x1 - b.x0;
  const rect = (a0: number, a1: number, d0: number, d1: number): Rect => {
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1), n0 = Math.min(d0, d1), n1 = Math.max(d0, d1);
    switch (f) {
      case Dir.N: return { x0: b.x0 + lo, x1: b.x0 + hi, y0: b.y0 + n0, y1: b.y0 + n1 };
      case Dir.S: return { x0: b.x0 + lo, x1: b.x0 + hi, y0: b.y1 - n1, y1: b.y1 - n0 };
      case Dir.W: return { x0: b.x0 + n0, x1: b.x0 + n1, y0: b.y0 + lo, y1: b.y0 + hi };
      default: return { x0: b.x1 - n1, x1: b.x1 - n0, y0: b.y0 + lo, y1: b.y0 + hi };
    }
  };
  const point = (a: number, d: number): { x: number; y: number } => {
    const r = rect(a, a, d, d);
    return { x: r.x0, y: r.y0 };
  };
  // Facing into the building (from the front wall toward the back), as a world angle.
  const [dx, dy] = DIR_VEC[f];
  const inward = Math.atan2(-dy, -dx);
  return { along, W, D, rect, point, inward, b };
}

/** A walk-in ground floor, with its stories above it when the building has them, or stairs to the
 *  roof (world/storeys.ts). */
export function buildInterior(place: Place, property: boolean, building: number, lot: Lot, layout: InteriorLayout, seed: number, rearA?: number): Interior | null {
  const i = buildRoom(place, property, building, lot, layout, seed, rearA);
  // (Not over locked cells: a stairwell up would open one. Only the farmhouse has upper rooms among
  // the generated rural shells.)
  if (i && !i.stairs && !i.floors.length && !i.cells && !i.terminal && (!lot.building!.gen || lot.building!.gen === 'farmhouse') && !['cargo','hangar'].includes(lot.airport ?? '')) {
    const F = frame(lot);
    addStoreys(i, lot.building!, building, seed, F, F.along ? place.x - F.b.x0 : place.y - F.b.y0);
  }
  return i;
}

function buildRoom(place: Place, property: boolean, building: number, lot: Lot, layout: InteriorLayout, seed: number, rearA?: number): Interior | null {
  const F = frame(lot);
  const plan = INTERIOR_PLANS[layout], generic = GENERIC.has(layout);
  const minWidth = layout === 'kiosk' ? KIOSK_MIN_WIDTH - 1e-6 : generic ? 6 : 7;
  if (F.W < minWidth || F.D < (generic ? 5 : 6) || (plan && (F.W < plan.w || F.D < plan.d))) return null;
  const doorA = F.along ? place.x - F.b.x0 : place.y - F.b.y0;
  const a0 = 0, a1 = F.W, Dr = F.D;
  const trailer = !!ZONES[lot.zone]?.lot.models && lot.building!.kind === 'house';
  const gap = layout === 'stalls' ? 3.6 : trailer ? 1.14 : GAP;
  if (doorA - gap / 2 < a0 + T || doorA + gap / 2 > a1 - T) return null;
  const walls: Box[] = [], props: Prop[] = [];
  const h = lot.building!.h;
  const wall = (aa0: number, aa1: number, d0: number, d1: number, wh = h, glass = false) => { if (aa1 - aa0 > 0.05 && d1 - d0 > 0.05) walls.push({ rect: F.rect(aa0, aa1, d0, d1), h: wh, ...(glass ? { glass } : {}) }); };
  const prop = (kind: PropKind, aa0: number, aa1: number, d0: number, d1: number, ph: number, more?: { on?: number; color?: string }) => props.push({ kind, rect: F.rect(aa0, aa1, d0, d1), h: ph, ...(more?.on ? { on: more.on } : {}), ...(more?.color ? { color: more.color } : {}) });
  // Shell: the front wall with the door gap, the sides, the back. (A terminal builds its own.)
  const terminal = layout === 'terminal';
  if (!terminal) {
    wall(a0, doorA - gap / 2, 0, T);
    wall(doorA + gap / 2, a1, 0, T);
    wall(a0, a0 + T, 0, Dr);
    wall(a1 - T, a1, 0, Dr);
    if (rearA === undefined) wall(a0, a1, Dr - T, Dr);
    else {
      wall(a0, rearA - GAP / 2, Dr - T, Dr);
      wall(rearA + GAP / 2, a1, Dr - T, Dr);
    }
  }
  const ia0 = a0 + T, ia1 = a1 - T, iD = Dr - T; // inside faces
  const front = F.inward + Math.PI; // facing the street
  if (generic) {
    const spots = furnish(layout as GenericLayout, {
      trailer,
      clearBay: lot.airport === 'hangar' || lot.building!.kind === 'hangar' || lot.service !== undefined && layout === 'workshop',
      planned:lot.building!.planned, spacious:lot.building!.spacious, W: F.W, doorA, rearA, ia0, ia1, iD, inward: F.inward, front,
      wall: (s0, s1, e0, e1, wh) => wall(s0, s1, e0, e1, wh ?? WALL_H), prop,
      at: (a, d, face) => ({ ...F.point(a, d), angle: face }),
    });
    const { wallH, ...at } = spots;
    const highBay = lot.airport === 'hangar' || lot.airport === 'cargo';
    const ceiling = layout === 'stalls' ? 4.6 : highBay ? h - .45 : wallH ?? WALL_H;
    return { place, property, building, layout, room: F.rect(ia0, ia1, T, iD), wallH: ceiling, walls, props, ...at, clerkArch: '', guards: [], floors: [], generic: true };
  }
  if (plan) {
    // Keep the casino aisles aligned with the entrance. Other plans anchor their
    // secure rooms at the back. Fixtures and door gaps keep their designed sizes.
    const left = Math.max(0, Math.min(F.W - plan.w, doorA - plan.w / 2));
    const backOffset = layout === 'casino' ? 0 : F.D - plan.d;
    const R = (r: [number, number, number, number]) => F.rect(left + r[0], left + r[1], backOffset + r[2], backOffset + r[3]);
    const P = (p: [number, number], face: number): Spot => ({ ...F.point(left + p[0], backOffset + p[1]), angle: face });
    for (const { r, h } of plan.walls) {
      const lo = r[0] <= T ? ia0 : left + r[0];
      const hi = r[1] >= plan.w - T ? ia1 : left + r[1];
      const end = r[3] >= plan.d - T ? iD : backOffset + r[3];
      wall(lo, hi, backOffset + r[2], end, h ?? WALL_H);
    }
    for (const p of plan.props) props.push({ kind: p.kind, rect: R(p.r), h: p.h, ...(p.color ? { color: p.color } : {}) });
    // The casino fixture is solid furniture. It never participates in public bank gate or loot state.
    const casinoVault = plan.casinoVault && { box: R(plan.casinoVault.box), at: P(plan.casinoVault.at, F.inward) };
    if (casinoVault) props.push({ kind: 'shelf', rect: casinoVault.box, h: 2, color: '#53606a' });
    /** Facing from one plan point toward another, as a world angle. */
    const facing = (from: [number, number], to: [number, number]) => {
      const a = F.point(left + from[0], backOffset + from[1]), b = F.point(left + to[0], backOffset + to[1]);
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    return {
      place, property, building, layout, room: F.rect(ia0, ia1, T, iD), wallH: WALL_H, walls, props,
      ...(casinoVault ? { casinoVault } : {}),
      counter: P(plan.counter, F.inward), clerk: P(plan.clerk, front), clerkArch: plan.clerkArch ?? RULES.clerk,
      ...(plan.clerkJob ? { clerkJob: plan.clerkJob } : {}),
      guards: (plan.guards ?? []).map((g) => ({ spot: P(g.at, g.look ? facing(g.at, g.look) : front), arch: g.arch, ...(g.pose ? { pose: g.pose } : {}), ...(g.job ? { job: g.job } : {}) })),
      ...(plan.wings ? { wings: plan.wings.map((g) => P(g.at, facing(g.at, g.look))) } : {}),
      ...(plan.vault ? { vault: { door: R(plan.vault.door), room: F.rect(left + plan.vault.room[0], plan.vault.room[1] >= plan.w - T ? ia1 : left + plan.vault.room[1], backOffset + plan.vault.room[2], backOffset + plan.vault.room[3]), cash: plan.vault.cash.map((c) => F.point(left + c[0], backOffset + c[1])) } } : {}),
      ...(plan.cells ? { cells: plan.cells.map(R) } : {}),
      floors: [],
    };
  }
  const at = (a: number, d: number, face: number): Spot => ({ ...F.point(a, d), angle: face });
  if (layout === 'tower' || layout === 'apartments') {
    // A lobby: the reception desk (towers) or mailboxes (apartments), the stairwell at the back of the
    // part every floor shares (world/plates.ts), left of the corridor up the middle, the elevator
    // in front of it (towers, and any block of five stories or more), and the floors above
    // (world/floors.ts). A block too small for a stairwell keeps its stairs as a floor menu.
    const am = (ia0 + ia1) / 2;
    const tower = layout === 'tower';
    const plates = storeyPlates(lot.building!, building, seed, F.point), core = corePlate(plates);
    const cm = core ? (core.a0 + core.a1) / 2 : am;
    const plan = stairPlan(core?.a0 ?? ia0, core?.a1 ?? ia1, core?.d1 ?? iD, cm - CORR / 2, cm + CORR / 2, lot.building!.spacious);
    const n = plan ? plates.length : 0;
    const stairs = plan ? stairwell(plan, 0, n, F.rect, F.point, F.inward, (s0, s1, e0, e1, wh) => wall(s0, s1, e0, e1, wh), prop) : undefined;
    if (plan && plan.d1 < iD - 0.01) wall(plan.a0 - T, plan.a1 + T, plan.d1, plan.d1 + T, WALL_H);
    const sm = plan ? (plan.a0 + plan.a1) / 2 : am, liftE = plan ? plan.d0 - T : iD;
    const lift = !!plan && n > 0 && (tower || liftFor(lot.building!, plates)) && liftE - LIFT_D - LIFT_WAIT >= 4.8;
    if (lift) prop('lift', sm - 1.0, sm + 1.0, liftE - LIFT_D, liftE, WALL_H);
    if (!stairs) prop(tower ? 'lift' : 'stairs', am - 1.0, am + 1.0, iD - 1.0, iD, tower ? WALL_H : 0.05);
    // The mailboxes go on the wall the stairwell isn't against.
    const boxesRight = !!plan && plan.door > 0 && plan.d0 - T < 4.4;
    let counter: Spot, clerk: Spot;
    if (tower) {
      prop('counter', ia1 - 4.6, ia1 - 0.6, 3, 3.8, 1.1);
      prop('bench', ia0 + 0.5, ia0 + 1.0, 2, 4.6, 0.5);
      counter = at(ia1 - 2.6, 2.1, F.inward);
      clerk = at(ia1 - 2.6, 4.6, front);
    } else {
      if (boxesRight) { prop('shelf', ia1 - 0.4, ia1, 2, 4, 1.6); counter = at(ia1 - 1.2, 3, F.inward + Math.PI / 2); } // mailboxes
      else { prop('shelf', ia0, ia0 + 0.4, 2, 4, 1.6); counter = at(ia0 + 1.2, 3, F.inward - Math.PI / 2); }
      clerk = counter;
    }
    const i: Interior = {
      place, property, building, layout, room: F.rect(ia0, ia1, T, iD), wallH: WALL_H, walls, props, counter, clerk,
      clerkArch: tower ? RULES.clerk : '', guards: [],
      lift: lift ? at(sm, liftE - LIFT_D - 0.9, front) : stairs ? stairs.landing : at(am, iD - 1.8, front),
      floors: [],
      ...(lift || !stairs ? { elevator: true } : {}),
      ...(stairs ? { stairs } : {}),
    };
    if (plan && n) buildFloors(i, lot.building!, plates, plan, lift, F);
    return i;
  }
  if (layout === 'showroom') {
    // A car dealer's: the sales floor out front, the sales office walled off at the back right (its
    // doorway on the floor side) with the sales desk and the salesman behind it; a waiting bench.
    const o0 = Math.max(ia0 + 2.6, ia1 - 5.2), od = iD - 4.4;
    if (od >= T + 3.2) {
      wall(o0 - T / 2, o0 + T / 2, od, iD, WALL_H);
      wall(o0, o0 + 0.5, od - T / 2, od + T / 2, WALL_H);
      wall(o0 + 1.7, ia1, od - T / 2, od + T / 2, WALL_H);
    }
    const dm = (o0 + ia1) / 2 + 0.3, dd = Math.max(iD - 2.1, T + 1.6);
    prop('desk', dm - 1.0, dm + 1.0, dd, dd + 0.8, 0.78);
    // Two chairs for customers, pulled up to the desk's front.
    for (const s of [-0.95, 0.95]) prop('seat', dm + s - 0.225, dm + s + 0.225, dd - 0.45, dd, 0.45);
    if (doorA - GAP / 2 > ia0 + 1.4) prop('bench', ia0 + 0.15, ia0 + 0.65, 1.6, 3.6, 0.45);
    return {
      place, property, building, layout, room: F.rect(ia0, ia1, T, iD), wallH: WALL_H, walls, props,
      counter: at(dm, dd - 0.8, F.inward), clerk: at(dm, (dd + 0.8 + iD) / 2, front),
      clerkArch: (!property && SERVICES[place.spec]?.clerk) || RULES.clerk, guards: [], floors: [],
    };
  }
  // A back room behind a partition when the room is deep enough (door gap on the far side from the
  // counter). A bar plans its own, behind the bar.
  const back = layout !== 'kiosk' && layout !== 'hospital' && layout !== 'barroom' && !terminal && Dr >= 11 ? iD - 3.6 : iD;
  const backDoor = ia0 + 1.2;
  let desk: Spot | undefined;
  if (back < iD) {
    wall(ia0, backDoor, back - T / 2, back + T / 2, WALL_H);
    wall(backDoor + 1.2, ia1, back - T / 2, back + T / 2, WALL_H);
    // A business's desk against the back wall, on the far side from the back room's door.
    if (property) {
      prop('desk', ia1 - 2.4, ia1 - 0.6, iD - 0.75, iD - 0.05, 0.78);
      desk = at(ia1 - 1.5, iD - 1.4, F.inward);
    }
  }
  // Generated layouts in their own files (world/shopLayout.ts...), in the room's local frame.
  const unitOf = (da: number, dd: number) => { const p = F.point(0, 0), q = F.point(da, dd); return { x: Math.sign(q.x - p.x), y: Math.sign(q.y - p.y) }; };
  const SIDE = { a0: unitOf(-1, 0), a1: unitOf(1, 0), d0: unitOf(0, -1), d1: unitOf(0, 1) };
  const zones: FloorZone[] = [];
  const ctx: LayoutCtx = {
    ia0, ia1, iD, T, Dr, back, property, inward: F.inward, doorA, gap: GAP, at,
    zone: (use, s0, s1, e0, e1) => zones.push({ use, rect: F.rect(s0, s1, e0, e1) }),
    ...(hasRoofStair(lot.building!) ? { roofStair: { side: roofStairLeft(layout, doorA, ia0, ia1) ? 'a0' as const : 'a1' as const, ...ROOF_STAIR } } : {}),
    toward: (da, dd) => { const u = unitOf(da, dd); return Math.atan2(u.y, u.x); },
    wall: (s0, s1, e0, e1, wh = WALL_H, glass) => wall(s0, s1, e0, e1, wh, glass),
    prop: (kind, s0, s1, e0, e1, ph, more) => { if (s1 - s0 > 0.05 && e1 - e0 > 0.05) props.push({ kind, rect: F.rect(s0, s1, e0, e1), h: ph, ...(more?.color ? { color: more.color } : {}), ...(more?.back ? { back: SIDE[more.back] } : {}), ...(more?.on ? { on: more.on } : {}) }); },
  };
  let counter: Spot, clerk: Spot, bench: Spot | undefined, airport: TerminalSpots | undefined;
  if (terminal) {
    ({ counter, clerk, terminal: airport } = terminalRoom(ctx, lot.gates ?? 1));
  } else if (layout === 'shop' || layout === 'kiosk') {
    const goods = (property ? PROPERTIES : SERVICES)[place.spec]?.shelves;
    ({ counter, clerk, bench } = shopRoom(ctx, goods === 'guns' ? 'guns' : !goods || goods === 'groceries' || goods === 'snacks' ? 'food' : 'goods', WORLD.modern));
  } else if (layout === 'diner') {
    ({ counter, clerk } = dinerRoom(ctx));
  } else if (layout === 'club') {
    ({ counter, clerk } = clubRoom(ctx));
  } else if (layout === 'hospital') {
    ({ counter, clerk } = hospitalRoom(ctx));
  } else if (layout === 'barroom') {
    const s = barRoom(ctx);
    ({ counter, clerk } = s);
    if (s.desk) desk = s.desk;
  } else if (layout === 'saloon') {
    ({ counter, clerk } = saloonRoom(ctx));
  } else if (layout === 'arcade') {
    ({ counter, clerk } = arcadeRoom(ctx));
  } else {
    ({ counter, clerk } = warehouseRoom(ctx, !property && SERVICES[place.spec]?.id === 'swiftbox'));
  }
  return { place, property, building, layout, room: F.rect(ia0, ia1, T, iD), wallH: airport ? TERMINAL_H : WALL_H, walls, props, counter, clerk,
    clerkArch: counterTrade(!!property, place.spec)?.arch ?? ((!property && SERVICES[place.spec]?.clerk) || RULES.clerk), guards: [], floors: [], ...(desk ? { desk } : {}), ...(bench ? { bench } : {}), ...(zones.length ? { zones } : {}), ...(airport ? { terminal: airport } : {}) };
}

/** Every walk-in place in the city, the buildings on grounds you walk into (a ranch's barn), then
 *  every plain building on a street (generated, after them so the places keep their indexes). */
export function interiorsOf(city: { seed: number; lots: Lot[]; buildings: Building[]; services: Place[]; properties: Place[]; grounds?: Grounds[] }, compactKiosks?: Interior[]): Interior[] {
  const out: Interior[] = [];
  // Each lot's own building (not another on it: a farm's, a walled site's hall).
  const bIndex = new Map(city.buildings.flatMap((b, i) => (city.lots[b.lot]?.building === b ? [[b.lot, i] as const] : [])));
  const add = (place: Place, property: boolean, layout: InteriorLayout | undefined, to = out) => {
    const lot = city.lots[place.lot];
    if (!layout || !lot?.building || lot.front < 0) return;
    const i = buildInterior(place, property, bIndex.get(lot.id) ?? -1, lot, layout, city.seed);
    // Kiosks below the original 7 m cutoff must follow all previously indexed rooms.
    if (compactKiosks && layout === 'kiosk' && frame(lot).W < 7) to = compactKiosks;
    if (i && i.building >= 0) to.push(i);
  };
  // A walled site's (a state prison: world/walledSite.ts) or a circuit's race office (world/
  // circuit.ts) goes last, so adding one moved no other's index (saves and sentences keep them).
  const late: Interior[] = [];
  for (const s of city.services) add(s, false, SERVICES[s.spec].interior, SERVICES[s.spec].walled || SERVICES[s.spec].circuit ? late : out);
  for (const p of city.properties) add(p, true, PROPERTIES[p.spec].interior);
  for (const g of city.grounds ?? []) for (const r of g.rooms ?? []) if (r.layout === 'barn') out.push(barnRoom(city.services[g.place], r));
  // A generated building with its own front (a farm's, a site's: added after every other building)
  // has its walk-in after every other walk-in too, so none of theirs moved.
  const tail: Interior[] = [];
  const taken = new Set([...out, ...late, ...(compactKiosks ?? [])].map((i) => i.building));
  city.buildings.forEach((b, bi) => {
    const own = city.lots[b.lot];
    // A building with its own front (a farm's: several to a lot) is framed as if it were its lot's.
    const lot = own && b.front !== undefined ? { ...own, building: b, front: b.front } : own;
    if (taken.has(bi) || !lot || lot.front < 0 || b.obb || lot.building !== b) return;
    const layout = plainLayout(city.seed, lot, b);
    if (!layout) return;
    const [dx, dy] = DIR_VEC[lot.front], r = b.rect;
    const x = dx > 0 ? r.x1 : dx < 0 ? r.x0 : (r.x0 + r.x1) / 2, y = dy > 0 ? r.y1 : dy < 0 ? r.y0 : (r.y0 + r.y1) / 2;
    const door: Place = { id: -1, lot: lot.id, verb: 'building', spec: -1, x: x + dx * 0.9, y: y + dy * 0.9, name: '' };
    const i = buildInterior(door, false, bi, lot, layout, city.seed);
    if (i) (b.front !== undefined ? tail : out).push(i);
  });
  // (The generated ones before the walled site's: its halls come after every other building.)
  out.push(...tail, ...late);
  return out;
}

/** Supply rooms for lots without a public counter. Append after the depot so
 *  saved room numbers and business interactions stay where they were. */
export function completeInteriors(city: Pick<City,'buildings'|'lots'|'interiors'|'seed'>): void {
  const occupied = new Set(city.interiors.map(i => i.building));
  const inland = city.lots.find(l => l.airport === 'terminal')?.front;
  city.buildings.forEach((b, bi) => {
    const lot = city.lots[b.lot];
    if (occupied.has(bi) || !lot || b.obb || b.gen === 'silo' || b.gen === 'bin') return;
    const r = b.rect;
    const stand = lot.campus !== undefined && SERVICES[lot.campus]?.id === 'speedway' && b.h > 10;
    // Avoid the grandstand seating. Airside buildings face the apron.
    const front = (lot.airport && inland !== undefined && inland >= 0 ? (inland+2)%4 :
      stand ? (lot.front+2)%4 : b.front ?? (lot.front >= 0 ? lot.front : Dir.S)) as Dir;
    const [dx,dy] = DIR_VEC[front];
    const x = (r.x0+r.x1)/2 + dx*((r.x1-r.x0)/2+.9);
    const y = (r.y0+r.y1)/2 + dy*((r.y1-r.y0)/2+.9);
    const place: Place = { id:-1, lot:b.lot, verb:'building', spec:-1, x, y, name:'' };
    const home = b.kind === 'house' || (lot.property !== undefined && PROPERTIES[lot.property]?.kind === 'home');
    const layout = home ? 'home' : b.kind === 'tower' || stand || (lot.service !== undefined &&
      SERVICES[lot.service]?.id === 'precinct') ? 'office' : 'workshop';
    const room = buildInterior(place,false,bi,{...lot,building:b,front},layout,city.seed);
    if (!room) return;
    b.front = front;
    place.counter = { x:room.counter.x, y:room.counter.y };
    room.annex = true;
    city.interiors.push(room);
  });
}
