// Fire escapes: many a building with a roof door (world/roofDoors.ts) has an iron ladder bolted up one of
// its outside walls, from the ground to the roof the door is on: round the back or the side, away from
// the front door. Walk into it from the foot and you climb to the roof; walk off the roof's edge at
// its top and you climb down (server/game/systems/lifts.ts). The back way into a building: over the
// roof and in through its door, past whoever's watching the lobby. Shared so the server's ladder is
// where the client draws it (render/fireEscapes.ts). Worked out from the city alone.
import type { Rect } from '../math';
import type { City } from './cityTypes';
import { massesFor } from './massing';
import { neighbours, roofDoors, topAt, walled } from './roofDoors';

export interface FireEscape {
  /** The interior (index) and building it's on. */
  k: number; bi: number;
  /** Where it meets the wall, and the way out from the wall (a unit vector along an axis). */
  at: { x: number; y: number }; out: { x: number; y: number };
  /** Where you stand to climb it, on the ground; where you come out on the roof, and its height. */
  foot: { x: number; y: number }; top: { x: number; y: number }; h: number;
}

/** How far out from the wall its foot is, and in from the edge you step onto the roof (m); the least
 *  room round either; how far along the wall (fractions) it can go; how near the front door's wall
 *  (m) is too near. */
const FOOT = 0.7, TOP = 0.9, CLEAR = 0.5, ALONG = [0.2, 0.8, 0.35, 0.65, 0.5], FRONT = 2.5;
/** Of the buildings that could have one, how many in a hundred do; of those facing a back alley
 *  (world/alleys.ts), whose ladder comes down into the alley beside the back door, how many. */
const SHARE = 35, ALLEY_SHARE = 70;
/** How far along the wall from the door a ladder down into an alley keeps (m). */
const BY_DOOR = 3;

const inside = (r: Rect, x: number, y: number, m = 0) => x >= r.x0 + m && x <= r.x1 - m && y >= r.y0 + m && y <= r.y1 - m;

const cache = new WeakMap<City, FireEscape[]>();

/** Every fire escape in the city (one at most a building), worked out once a city. */
export function fireEscapes(city: City): FireEscape[] {
  let out = cache.get(city);
  if (!out) { out = layOut(city); cache.set(city, out); }
  return out;
}

function layOut(city: City): FireEscape[] {
  const out: FireEscape[] = [];
  for (const d of roofDoors(city)) {
    // Not every building has one (a fixed pick by the building, the same everywhere).
    const b = city.buildings[d.bi], i = city.interiors[d.k], alley = !!city.lots[b.lot]?.alley;
    if ((Math.imul(d.bi + 1, 0x9e3779b1) >>> 0) % 100 >= (alley ? ALLEY_SHARE : SHARE)) continue;
    const ms = massesFor(b, city.seed, d.bi), roof = topAt(ms, d.step.x, d.step.y);
    if (!roof || roof.h !== d.h || roof.base > 0) continue;
    const all = [...ms, ...neighbours(city, d.bi, b.rect)], r = roof.r;
    // The roof's four walls, furthest from the front door first (the back), the front's own left out;
    // facing a back alley, the door's own wall first (the ladder down into the alley), clear of it.
    const sides = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }].map((o) => {
      const plane = o.x > 0 ? r.x1 : o.x < 0 ? r.x0 : o.y > 0 ? r.y1 : r.y0;
      const off = o.x ? (i.place.x - plane) * o.x : (i.place.y - plane) * o.y;
      return { o, plane, off, front: Math.abs(off) <= FRONT };
    }).filter((s) => alley || !s.front).sort((a, c) => Number(c.front) - Number(a.front) || a.off - c.off);
    found: for (const { o, plane, front } of sides) {
      for (const t of ALONG) {
        const at = o.x ? { x: plane, y: r.y0 + (r.y1 - r.y0) * t } : { x: r.x0 + (r.x1 - r.x0) * t, y: plane };
        if (front && Math.hypot(at.x - i.place.x, at.y - i.place.y) < BY_DOOR) continue;
        const foot = { x: at.x + o.x * FOOT, y: at.y + o.y * FOOT }, top = { x: at.x - o.x * TOP, y: at.y - o.y * TOP };
        // Open ground at its foot (no block of this building or the next in the way), and room on the
        // roof at its top.
        if (all.some((s) => inside(s.r, foot.x, foot.y, -CLEAR))) continue;
        if (topAt(ms, top.x, top.y, CLEAR) !== roof || walled(all, roof, top.x, top.y)) continue;
        // Leave the climber outside the solid stair housing, clear of its overhang.
        if (inside(d.house, top.x, top.y, -CLEAR)) continue;
        if (Math.hypot(top.x - d.step.x, top.y - d.step.y) < 1.5) continue; // not on top of the door
        out.push({ k: d.k, bi: d.bi, at, out: o, foot, top, h: roof.h });
        break found;
      }
    }
  }
  return out;
}
