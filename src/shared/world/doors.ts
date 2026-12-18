// Doors: a hinged leaf in every doorway of every walk-in room and upper floor (the gaps between wall
// pieces in line with each other, found the way render/wallDetails.ts finds the doorways it frames),
// and one on each roof's stair housing (world/roofDoors.ts). Worked out from the city alone, so the
// server, every client's prediction and the drawing agree on where each is and which are locked.
// Whether each stands open is world/doorState.ts.
import type { Rect } from '../math';
import { INTERIOR_PLANS } from '../packs';
import type { City } from './cityTypes';
import type { Box, Interior } from './interiors';
import { FLOOR_H } from './levels';
import { roofDoors } from './roofDoors';
import { stairwellOn } from './stairs';

export interface Door {
  id: number;
  /** The interior (index) it's in, and its floor (0 the street's; upper floors' are on their strip). */
  k: number; f: number;
  /** The doorway's middle (on its floor's strip), the unit along the wall (u; across it n = (-uy, ux)). */
  x: number; y: number; ux: number; uy: number;
  /** Half the opening, the wall's thickness, the leaves' height and how high they stand from. */
  half: number; thick: number; h: number; z: number;
  /** One leaf, or a pair meeting in the middle (a wide doorway). */
  leaves: 1 | 2;
  /** The building's street door. */
  street: boolean;
  sliding?: boolean;
  rear?: boolean;
  /** Staff only: shut to anyone without a key (players); it rattles. */
  locked: boolean;
  /** A roof housing's door: not in a wall gap (you're taken through it, world/roofDoors.ts). */
  roof?: boolean;
}

/** Door-wide gaps (as render/wallDetails.ts), the street door's and other doors' heads. */
const MIN_GAP = 0.6, MAX_GAP = 2.7, PAIR = 1.3, STREET_TOP = 2.4, INNER_TOP = 2.15;
/** Layouts whose back rooms stay open whoever you are (a hospital's wards: you wake up in one). */
const OPEN_PLAN = new Set<Interior['layout']>(['hospital', 'showroom']);

const hit = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

export interface Gap { ax: 'x' | 'y'; c0: number; c1: number; s0: number; s1: number }

/** The gaps in a room's runs of wall a person walks through (render/wallDetails.ts doorways). */
export function gaps(walls: Box[], vault?: Rect, barn = false): Gap[] {
  const runs = new Map<string, { ax: 'x' | 'y'; c0: number; c1: number; s: [number, number][] }>();
  for (const { rect: r } of walls) {
    const alongX = r.x1 - r.x0 >= r.y1 - r.y0, ax = alongX ? 'y' : 'x';
    const c0 = alongX ? r.y0 : r.x0, c1 = alongX ? r.y1 : r.x1, key = `${ax}:${c0.toFixed(2)}:${c1.toFixed(2)}`;
    let run = runs.get(key);
    if (!run) runs.set(key, run = { ax, c0, c1, s: [] });
    run.s.push(alongX ? [r.x0, r.x1] : [r.y0, r.y1]);
  }
  const out: Gap[] = [];
  for (const run of runs.values()) {
    if (run.s.length < 2 || run.c1 - run.c0 >= 0.45) continue;
    run.s.sort((a, b) => a[0] - b[0]);
    let end = run.s[0][1];
    for (let j = 1; j < run.s.length; j++) {
      const [s0, s1] = run.s[j];
      const w = s0 - end;
      if (w > MIN_GAP && w < (barn && run.c1-run.c0 > .25 ? 3.61 : MAX_GAP)) {
        const g: Gap = { ax: run.ax, c0: run.c0, c1: run.c1, s0: end, s1: s0 };
        const r = g.ax === 'y' ? { x0: end + 0.05, x1: s0 - 0.05, y0: g.c0 + 0.02, y1: g.c1 - 0.02 } : { x0: g.c0 + 0.02, x1: g.c1 - 0.02, y0: end + 0.05, y1: s0 - 0.05 };
        if (!walls.some((x) => hit(x.rect, r)) && !(vault && hit(vault, r))) out.push(g);
      }
      end = Math.max(end, s1);
    }
  }
  return out;
}

/** Whether a back-room door is staff only: a business that isn't yours to own, its counter on the
 *  street door's side of it (so the door leads away from where customers do business). */
function staffOnly(i: Interior, x: number, y: number, nx: number, ny: number): boolean {
  if (i.property || i.generic || INTERIOR_PLANS[i.layout] || OPEN_PLAN.has(i.layout)) return false;
  const side = (p: { x: number; y: number }) => Math.sign((p.x - x) * nx + (p.y - y) * ny);
  const s = i.stairs?.rect;
  if (s && x > s.x0 - 0.8 && x < s.x1 + 0.8 && y > s.y0 - 0.8 && y < s.y1 + 0.8) return false;
  return side(i.counter) === side(i.place) && side(i.place) !== 0;
}

/** Every door in the city, in a fixed order (their ids). */
export function doorsOf(city: City): Door[] {
  const out: Door[] = [];
  const homes = city.garageBlocks?.flatMap(c => c.homes) ?? [];
  const rearByRoom = new Map(homes.map(h => [h.room, h.rear]));
  const rearDoors: Door[] = [];
  const addRoom = (i: Interior, k: number, rear?: { x: number; y: number }) => {
    const rooms: { f: number; walls: Box[] }[] = [{ f: 0, walls: i.walls }, ...i.floors.map((fl) => ({ f: fl.f, walls: fl.walls }))];
    for (const { f, walls } of rooms) {
      const barn = f === 0 && i.layout === 'stalls';
      const found = gaps(walls, f === 0 ? i.vault?.door : undefined, barn);
      // The street door: the ground floor's nearest the place's door, if near enough.
      const mid = (g: Gap) => g.ax === 'y' ? { x: (g.s0 + g.s1) / 2, y: (g.c0 + g.c1) / 2 } : { x: (g.c0 + g.c1) / 2, y: (g.s0 + g.s1) / 2 };
      let street: Gap | undefined, best = 3;
      if (f === 0) for (const g of found) { const m = mid(g), d = Math.hypot(m.x - i.place.x, m.y - i.place.y); if (d < best) { best = d; street = g; } }
      for (const g of found) {
        const m = mid(g), ux = g.ax === 'y' ? 1 : 0, uy = g.ax === 'y' ? 0 : 1, half = (g.s1 - g.s0) / 2;
        const isStreet = g === street || (!!i.terminal && !f &&
          (ux ? m.y < i.room.y0 || m.y > i.room.y1 : m.x < i.room.x0 || m.x > i.room.x1));
        const sliding = barn && isStreet;
        const back = rear && f === 0 && Math.hypot(m.x - rear.x, m.y - rear.y) < .4;
        (back && city.suburbanLayout === 2 ? rearDoors : out).push({
          id: out.length, k, f, x: m.x, y: m.y, ux, uy, half, thick: g.c1 - g.c0,
          ...(sliding ? { sliding: true } : {}),
          h: (sliding ? 3.7 : isStreet ? STREET_TOP : INNER_TOP) - 0.04, z: f * FLOOR_H, leaves: half * 2 > PAIR + 1e-6 ? 2 : 1,
          ...(back ? { rear: true } : {}),
          street: isStreet, locked: f === 0 && !isStreet && staffOnly(i, m.x, m.y, -uy, ux),
        });
      }
    }
  };
  const original = city.garageBlocks?.[0]?.originalRooms ?? city.interiors.length;
  for (let k = 0; k < original; k++) addRoom(city.interiors[k], k, rearByRoom.get(k));
  // Roof housings' doors (on the street map, up at the roof's height): a leaf in the housing's face.
  for (const d of roofDoors(city)) {
    const top = stairwellOn(city.interiors[d.k], city.interiors[d.k].floors.length);
    if (!top) continue;
    out.push({
      id: out.length, k: d.k, f: 0, x: d.door.x, y: d.door.y, ux: -d.out.y, uy: d.out.x, half: 0.45, thick: 0.3,
      h: 2.05, z: d.h, leaves: 1, street: false, locked: false, roof: true,
    });
  }
  // Keep existing rooms and roof doors at their original indexes.
  for (let k = original; k < city.interiors.length; k++) addRoom(city.interiors[k], k, rearByRoom.get(k));
  for (const d of rearDoors) out.push({ ...d, id: out.length });
  for (const home of homes) {
    out.push({ id: out.length, k: home.room, f: 0, ...home.gate, ux: 0, uy: 1, half: .65,
      thick: .16, h: 1.15, z: 0, leaves: 1, street: false, locked: false });
  }
  return out;
}

/** A shut door's solid: the leaves standing in the gap, on the wall's line. */
export function shutRect(d: Door): Rect {
  const t = 0.05, ax = Math.abs(d.ux) * d.half + Math.abs(d.uy) * t, ay = Math.abs(d.uy) * d.half + Math.abs(d.ux) * t;
  return { x0: d.x - ax, y0: d.y - ay, x1: d.x + ax, y1: d.y + ay };
}
