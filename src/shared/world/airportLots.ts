// An airport's block (ZoneSpec.layout 'airport'; where it goes: airportSite.ts). Across the runway,
// from the sea wall inland: grass, the runway, the parallel taxiway, the apron with its stands, a row
// of buildings (cargo sheds, the terminal, the control tower, the hangars) and the landside: the
// terminal's forecourt and parking lot, and staff parking lots. The runway's sea end is at the water. A
// fence keeps the landside off the airside; in front of the terminal, the terminal is the wall.
import type { Rect } from '../math';
import type { AirportSpec, ZoneSpec } from '../packs/types';
import { type AirportSea, SEA_END, SEA_GAP } from './airportSite';
import { type Block, type Building, Dir, type Lot, type Obstacle } from './cityTypes';
import type { LotHost } from './harbourLots';

/** Where an airliner parks: its nose's spot and the way it faces (at the terminal). */
export interface Stand { n: number; x: number; y: number; angle: number }
export interface Airport {
  name: string; zone: number; block: number;
  site: Rect;
  axis: 'ns' | 'ew';
  runway: Rect;
  /** The runway's ends: its threshold's middle, the number painted there, and the way an aircraft
   *  landing over it is going (unit vector). */
  ends: { x: number; y: number; num: string; fx: number; fy: number }[];
  /** The parallel taxiway first, then the links between it and the runway. */
  taxiways: Rect[];
  apron: Rect;
  stands: Stand[];
  /** The fuel farm's bowser bays, facing out to the apron (none without AirportSpec.fuel). */
  fuel: Stand[];
  /** Lot ids: the terminal and the tower. */
  terminal: number; tower: number;
}

/** A runway end's number: the way you land over it, to the nearest ten degrees (north is 36). */
function runwayNumber(fx: number, fy: number): string {
  const bearing = ((Math.atan2(fx, -fy) * 180) / Math.PI + 360) % 360;
  return String(Math.round(bearing / 10) || 36).padStart(2, '0');
}

/** The airport's own frame: `u` m in from the sea across the runway, `t` m along it from its sea end. */
function frame(area: Rect, axis: 'ns' | 'ew', sea: AirportSea) {
  const ns = axis === 'ns';
  const u0 = ns ? (sea.west ? area.x0 : area.x1) : (sea.north ? area.y0 : area.y1), du = (ns ? sea.west : sea.north) ? 1 : -1;
  const t0 = ns ? (sea.north ? area.y0 : area.y1) : (sea.west ? area.x0 : area.x1), dt = (ns ? sea.north : sea.west) ? 1 : -1;
  const pt = (u: number, t: number) => (ns ? { x: u0 + du * u, y: t0 + dt * t } : { x: t0 + dt * t, y: u0 + du * u });
  const box = (ua: number, ub: number, ta: number, tb: number): Rect => {
    const a = pt(ua, ta), b = pt(ub, tb);
    return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
  };
  // The side of a lot facing inland across the runway (the landside's street), and its way as a vector.
  const inland: Dir = ns ? (sea.west ? Dir.E : Dir.W) : (sea.north ? Dir.S : Dir.N);
  const across = ns ? { x: du, y: 0 } : { x: 0, y: du }, along = ns ? { x: 0, y: dt } : { x: dt, y: 0 };
  return { pt, box, inland, across, along, depth: ns ? area.x1 - area.x0 : area.y1 - area.y0, length: ns ? area.y1 - area.y0 : area.x1 - area.x0 };
}

export function airportBlock(host: LotHost, block: Block, area: Rect, z: ZoneSpec, sea: AirportSea, obstacles: Obstacle[]): Airport | null {
  const a = z.airport;
  if (!a) return null;
  const f = frame(area, a.axis, sea), rng = host.rng;
  // Across: the runway, the taxiway, the apron, the row of buildings, the landside.
  const uR0 = SEA_GAP, uR1 = uR0 + a.runway.width, uc = (uR0 + uR1) / 2;
  const ut0 = uc + a.taxiway.offset - a.taxiway.width / 2, ut1 = ut0 + a.taxiway.width;
  const ub0 = ut1 + a.apron.depth, ub1 = ub0 + a.terminal.depth;
  // Along: the runway from its sea end; the row of buildings round the middle of it.
  const tR0 = SEA_END, tR1 = tR0 + a.runway.length;
  const row = rowPlan(a, (tR0 + tR1) / 2);
  const airfield = (r: Rect) => { const l = host.addLot(block, r, 'airfield', -1); l.airport = 'airfield'; return l; };
  airfield(f.box(0, ub0, 0, f.length));
  // The row: each building on its lot, the gaps between them airside grass.
  let t = 0, terminal: Lot | null = null, tower: Lot | null = null, term: [number, number] = [0, 0];
  for (const slot of row) {
    if (slot.t0 > t) airfield(f.box(ub0, ub1, t, slot.t0));
    t = slot.t1;
    const lot = host.addLot(block, f.box(ub0, ub1, slot.t0, slot.t1), 'building', slot.kind === 'terminal' ? f.inland : -1);
    lot.airport = slot.kind;
    const build = (u0: number, u1: number, s0: number, s1: number, h: number, kind: Building['kind']) =>
      host.addBuilding(lot, f.box(u0, u1, s0, s1), h, z, kind);
    if (slot.kind === 'terminal') {
      terminal = lot; term = [slot.t0, slot.t1]; lot.name = a.name; lot.gates = a.apron.stands;
      const b = build(ub0 + 2, ub1, slot.t0, slot.t1, rng.range(a.terminal.h[0], a.terminal.h[1]), 'block');
      b.singleSpan = true;
      b.wall = rng.pick(a.terminal.wall); b.roof = rng.pick(a.terminal.roof); b.windows = 0.9;
    } else if (slot.kind === 'tower') {
      tower = lot;
      const m = (ub0 + ub1) / 2, s = a.tower.size / 2;
      build(m - s, m + s, slot.t0 + 2, slot.t1 - 2, a.tower.h, 'tower');
    } else {
      const s = slot.kind === 'hangar' ? a.hangars : a.cargo;
      build(ub0 + 3, Math.min(ub1 - 1, ub0 + 3 + s.d), slot.t0 + 1, slot.t1 - 1, s.h, slot.kind === 'hangar' ? 'hangar' : 'warehouse');
    }
  }
  if (t < f.length) airfield(f.box(ub0, ub1, t, f.length));
  if (!terminal || !tower) return null;
  landside(host, block, a, f, ub1, term);
  // The fence along the back of the row, open where the terminal stands and at two vehicle gates,
  // and across the airside's inland end.
  const fence = (r: Rect) => obstacles.push({ rect: r, h: a.fence.h, color: a.fence.color, kind: 'fence' });
  // (The gates are in the gaps after the first cargo shed and before the last hangar.)
  const gates = [row[0].t1 + 1, row[row.length - 1].t0 - 13].map((g) => [g, g + 12] as [number, number]);
  const cuts = [term, ...gates].sort((p, q) => p[0] - q[0]);
  let c0 = 0;
  for (const [g0, g1] of cuts) { if (g0 > c0) fence(f.box(ub1 - 0.3, ub1, c0, g0)); c0 = Math.max(c0, g1); }
  fence(f.box(ub1 - 0.3, ub1, c0, f.length));
  fence(f.box(0, ub1, f.length - 0.3, f.length));
  // The stands along the terminal's apron face: an airliner's nose 8 m off the glass, facing it.
  const n = a.apron.stands, w = (term[1] - term[0]) / n, angle = Math.atan2(f.across.y, f.across.x);
  const stands: Stand[] = Array.from({ length: n }, (_, k) => ({ n: k + 1, ...f.pt(ub0 - 6, term[0] + (k + 0.5) * w), angle }));
  const fuel = a.fuel ? fuelFarm(a.fuel, f, ub0, ub1, row[row.length - 1].t1, obstacles) : [];
  const inward = f.along, out = { x: -inward.x, y: -inward.y };
  const exits = [0.35, 0.65].map((p) => tR0 + (tR1 - tR0) * p);
  return {
    name: a.name, zone: block.zone, block: block.id, site: area, axis: a.axis,
    runway: f.box(uR0, uR1, tR0, tR1),
    ends: [
      { ...f.pt(uc, tR0), num: runwayNumber(inward.x, inward.y), fx: inward.x, fy: inward.y },
      { ...f.pt(uc, tR1), num: runwayNumber(out.x, out.y), fx: out.x, fy: out.y },
    ],
    taxiways: [
      f.box(ut0, ut1, tR0 + 10, tR1 - 10),
      ...[tR0 + 10, ...exits, tR1 - 10 - a.taxiway.width].map((s) => f.box(uR1, ut0, s, s + a.taxiway.width)),
    ],
    apron: f.box(ut1, ub0, row[0].t0 - 10, row[row.length - 1].t1 + 10),
    stands, fuel, terminal: terminal.id, tower: tower.id,
  };
}

/** The fuel farm on the grass past the hangars, inside the fence: its tanks in a row toward the
 *  back, a low bund wall round them, and a bowser bay in front of each facing the apron. */
function fuelFarm(s: NonNullable<AirportSpec['fuel']>, f: ReturnType<typeof frame>, ub0: number, ub1: number, after: number, obstacles: Obstacle[]): Stand[] {
  const t0 = after + 8, t1 = f.length - 6, pitch = s.d + 4;
  const n = Math.min(s.tanks, Math.floor((t1 - t0 + 4) / pitch));
  if (n < 1) return [];
  const mid = (t0 + t1) / 2, um = ub1 - 5 - s.d / 2;
  const bund = (ua: number, ub: number, ta: number, tb: number) => obstacles.push({ rect: f.box(ua, ub, ta, tb), h: 1, color: '#9c9a92', kind: 'wall' });
  const b0 = mid - (n * pitch) / 2, b1 = mid + (n * pitch) / 2, u0 = um - s.d / 2 - 2, u1 = um + s.d / 2 + 2;
  bund(u0, u0 + 0.4, b0, b1); bund(u1 - 0.4, u1, b0, b1); bund(u0, u1, b0, b0 + 0.4); bund(u0, u1, b1 - 0.4, b1);
  const face = Math.atan2(-f.across.y, -f.across.x);
  return Array.from({ length: n }, (_, k) => {
    const tc = b0 + (k + 0.5) * pitch;
    obstacles.push({ rect: f.box(um - s.d / 2, um + s.d / 2, tc - s.d / 2, tc + s.d / 2), h: s.h, color: s.color, kind: 'tank' });
    return { n: k + 1, ...f.pt(Math.max(ub0 + 6, u0 - 6), tc), angle: face };
  });
}

/** The row of buildings along the apron, from the sea end: cargo sheds, the terminal (a stand's
 *  width for each stand), the tower, the hangars; centered on `mid`. */
function rowPlan(a: AirportSpec, mid: number): { kind: 'cargo' | 'terminal' | 'tower' | 'hangar'; t0: number; t1: number }[] {
  const GAP = 14;
  const parts: { kind: 'cargo' | 'terminal' | 'tower' | 'hangar'; w: number }[] = [
    ...Array.from({ length: a.cargo.count }, () => ({ kind: 'cargo' as const, w: a.cargo.w })),
    { kind: 'terminal', w: a.apron.stands * a.apron.stand },
    { kind: 'tower', w: a.tower.size + 4 },
    ...Array.from({ length: a.hangars.count }, () => ({ kind: 'hangar' as const, w: a.hangars.w })),
  ];
  const total = parts.reduce((s, p) => s + p.w, 0) + GAP * (parts.length - 1);
  let t = mid - total / 2;
  return parts.map((p) => { const s = { kind: p.kind, t0: t, t1: t + p.w }; t += p.w + GAP; return s; });
}

/** The landside, from the back of the row to the street: the terminal's forecourt and its parking lot in
 *  front of it, the cargo sheds' truck yard toward the sea end and the staff parking lot the other side.
 *  (A block keeps two parking lots at most: world/city.ts.) */
function landside(host: LotHost, block: Block, a: AirportSpec, f: ReturnType<typeof frame>, ub1: number, term: [number, number]): void {
  const lot = (r: Rect, use: Lot['use']) => { host.addLot(block, r, use, f.inland).airport = 'landside'; };
  const fc = ub1 + a.landside.forecourt;
  lot(f.box(ub1, fc, term[0], term[1]), 'plaza');
  lot(f.box(fc, f.depth, term[0], term[1]), 'parking');
  lot(f.box(ub1, f.depth, 0, term[0]), 'pad');
  lot(f.box(ub1, f.depth, term[1], f.length), 'parking');
}
