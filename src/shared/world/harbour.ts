import { riverDistance } from './watershed';
// A fishing harbor (PLAN.md section O) off the quay wherever the shore's land is laid out as one
// (ZoneSpec.layout 'harbour'): a timber wharf on piles along the promenade, finger piers out from it
// for the boats to lie alongside, a breakwater round the basin with a light at its end, and at one end
// a concrete hardstand for the boatyard with a slipway running down into the water. All of it fits the
// sea margin past the quay. The decks are dry ground (CityMap.isWater); the breakwater's rock armor
// and the light are solid (City.obstacles). Worked out from the city alone, so the server and every
// client agree.
import type { Rect } from '../math';
import { ZONES } from '../packs';
import { type City, LAND0, LAND_X1, LAND_Y1, MAP_H, MAP_W, type Obstacle, SIDEWALK_W } from './cityTypes';

/** Which shore: the sea lies that way (n: toward y = 0, w: toward x = 0). As world/beaches.ts. */
type Shore = 'n' | 's' | 'w' | 'e';

export interface Harbour {
  shore: Shore;
  /** Its span along the shore (x on a north or south shore, else y), and the quay line it runs out from. */
  a: number; b: number; quay: number;
  wharf: Rect;
  /** The boatyard's concrete apron at one end of the wharf, and the slipway down from it. */
  hard: Rect;
  slip: Rect;
  piers: Rect[];
  /** The breakwater: its root arm out from the quay, then its arm across the harbor mouth. */
  mole: Rect[];
  /** The light at the breakwater's end. */
  light: { x: number; y: number };
}

/** Out from the quay line (m): the wharf's depth, the piers' reach, the breakwater's. */
export const WHARF_D = 10, PIER_L = 26, PIER_W = 3.6, MOLE_OUT = 54, MOLE_W = 7;
/** The hardstand's length along the shore and depth out; the slipway's width and reach past it. */
export const HARD_L = 40, HARD_D = 20, SLIP_W = 7, SLIP_L = 20;
/** Piers stand this far apart (m); the harbor wants this much shore at least (m). */
const PIER_EVERY = 38, MIN_SPAN = 150;
/** How far inland the zone is read (m): past the coast road, on the blocks. */
const INLAND = 40;
/** Clear of a river's mouth and the railway (m). */
const CLEAR = 30;

/** A rect `d0`..`d1` m out to sea from the quay line, `t0`..`t1` along the shore. */
export function harbourRect(shore: Shore, quay: number, t0: number, t1: number, d0: number, d1: number): Rect {
  switch (shore) {
    case 'n': return { x0: t0, x1: t1, y0: quay - d1, y1: quay - d0 };
    case 's': return { x0: t0, x1: t1, y0: quay + d0, y1: quay + d1 };
    case 'w': return { x0: quay - d1, x1: quay - d0, y0: t0, y1: t1 };
    default: return { x0: quay + d0, x1: quay + d1, y0: t0, y1: t1 };
  }
}

export function placeHarbours(city: City, zoneAt: (x: number, y: number) => number): Harbour[] {
  if (city.edge !== 'sea' || city.authored || !ZONES.some((z) => z.layout === 'harbour')) return [];
  const lo = LAND0 - SIDEWALK_W, hiX = LAND_X1 + SIDEWALK_W, hiY = LAND_Y1 + SIDEWALK_W;
  // The sea past the quay must hold the breakwater and a channel round it.
  if (Math.min(lo, MAP_W - hiX, MAP_H - hiY) < MOLE_OUT + 12) return [];
  const river = city.riverRow >= 0 ? { y0: city.ys[city.riverRow].pos, y1: city.ys[city.riverRow + 1].pos } : null;
  const railX = city.xs.filter((l) => l.rail).map((l) => l.pos), railY = city.ys.filter((l) => l.rail).map((l) => l.pos);
  const out: Harbour[] = [];
  for (const shore of ['n', 's', 'w', 'e'] as const) {
    if(city.geography?.edges && city.geography.edges['nesw'.indexOf(shore)]!=='ocean')continue;
    const across = shore === 'n' || shore === 's';
    // The shore's quay, how far the land runs along it, and a point inland of it.
    const hi = shore === 's' ? hiY : hiX, along1 = across ? LAND_X1 : LAND_Y1;
    const inl = shore === 'n' || shore === 'w' ? LAND0 + INLAND : (shore === 's' ? LAND_Y1 : LAND_X1) - INLAND;
    // Runs of harbor land along this shore, sampled every 5 m.
    let start = -1;
    const runs: [number, number][] = [];
    for (let t = LAND0 + 40; t <= along1 - 40; t += 5) {
      const z = across ? zoneAt(t, inl) : zoneAt(inl, t);
      const blocked = riverDistance(city,across?t:inl,across?inl:t)>-60 || (across ? railX : railY).some((p) => Math.abs(p - t) < CLEAR)
        || (!across && !!river && t > river.y0 - CLEAR && t < river.y1 + CLEAR);
      const ok = ZONES[z]?.layout === 'harbour' && !blocked;
      if (ok && start < 0) start = t;
      if (!ok && start >= 0) { runs.push([start, t - 5]); start = -1; }
    }
    if (start >= 0) runs.push([start, along1 - 40]);
    for (const [a, b] of runs) if (b - a >= MIN_SPAN) out.push(layout(shore, shore === 'n' || shore === 'w' ? lo : hi, a, b));
  }
  return out;
}

/** The harbor along `a`..`b`: the breakwater from the end at `a`, the hardstand at `b`. */
function layout(shore: Shore, quay: number, a: number, b: number): Harbour {
  const R = (t0: number, t1: number, d0: number, d1: number) => harbourRect(shore, quay, t0, t1, d0, d1);
  // The breakwater's arm across the mouth reaches three-fifths of the way along, at most 150 m.
  const arm = Math.min(150, (b - a) * 0.6);
  const mole = [R(a, a + MOLE_W, 0, MOLE_OUT), R(a + MOLE_W, a + arm, MOLE_OUT - MOLE_W, MOLE_OUT)];
  const lt = a + arm - 3.5, ld = MOLE_OUT - MOLE_W / 2;
  const light = shore === 'n' ? { x: lt, y: quay - ld } : shore === 's' ? { x: lt, y: quay + ld }
    : shore === 'w' ? { x: quay - ld, y: lt } : { x: quay + ld, y: lt };
  const hard = R(b - HARD_L, b, 0, HARD_D);
  const sm = b - HARD_L / 2;
  const slip = R(sm - SLIP_W / 2, sm + SLIP_W / 2, HARD_D, HARD_D + SLIP_L);
  const wharf = R(a + MOLE_W, b - HARD_L, 0, WHARF_D);
  // Finger piers along the wharf, clear of the breakwater's root and the hardstand.
  const piers: Rect[] = [];
  const p0 = a + MOLE_W + 18, p1 = b - HARD_L - 14;
  const n = Math.max(1, Math.floor((p1 - p0) / PIER_EVERY) + 1), step = n > 1 ? (p1 - p0) / (n - 1) : 0;
  for (let k = 0; k < n; k++) {
    const t = n > 1 ? p0 + k * step : (p0 + p1) / 2;
    piers.push(R(t - PIER_W / 2, t + PIER_W / 2, WHARF_D, WHARF_D + PIER_L));
  }
  return { shore, a, b, quay, wharf, hard, slip, piers, mole, light };
}

/** The map point `t` along a harbor's shore and `d` out to sea from its quay line. */
export function harbourPoint(h: Harbour, t: number, d: number): [number, number] {
  const sea = h.shore === 'n' || h.shore === 'w' ? -1 : 1;
  return h.shore === 'n' || h.shore === 's' ? [t, h.quay + sea * d] : [h.quay + sea * d, t];
}

/** The boatyard: boats hauled out on the hardstand (`t` along, `d` out to their middle, lying bow to
 *  sea), either side of the slipway, and the winch at the slipway's head that hauls them up it. */
export function boatyard(h: Harbour): { hulls: { t: number; d: number }[]; winch: { t: number; d: number } } {
  return { hulls: [{ t: h.b - 33, d: 9.5 }, { t: h.b - 8, d: 9.5 }], winch: { t: h.b - HARD_L / 2, d: 2.2 } };
}
/** A hauled-out boat's footprint (m): its length, its beam with the props either side. */
const HULL_L = 11, HULL_B = 4;

/** What's stacked on a harbor's wharf, every few meters along it (`t`) a little back from its face
 *  (`d`): fish boxes on pallets, or lobster pots (`pots`), turned a touch off square (`turn`, rad);
 *  clear of the piers' roots, where the crews come and go, and of the bollards along the face. */
export function wharfStacks(h: Harbour): { t: number; d: number; pots: boolean; turn: number }[] {
  const across = h.shore === 'n' || h.shore === 's';
  const piers = h.piers.map((p) => across ? (p.x0 + p.x1) / 2 : (p.y0 + p.y1) / 2);
  const out: { t: number; d: number; pots: boolean; turn: number }[] = [];
  let k = 0;
  for (let t = h.a + MOLE_W + 6; t < h.b - HARD_L - 4; t += 7, k++) {
    if (k % 3 === 2 || piers.some((p) => Math.abs(p - t) < 5)) continue;
    out.push({ t, d: 6.2 + (k % 2) * 1.1, pots: k % 4 < 2, turn: ((k * 7) % 5 - 2) * 0.06 });
  }
  return out;
}
/** A stack's footprint (m), along the wharf and across it, and its height. */
export const STACK = { l: 2.6, w: 1.1, h: 1.4 };

/** Every deck a harbor lays over the water: dry ground to walk and drive on. */
export function harbourDecks(city: City): Rect[] {
  return (city.harbours ?? []).flatMap((h) => [h.wharf, h.hard, h.slip, ...h.piers, ...h.mole]);
}

/** Where a harbor's quay meets the promenade: the waterfront rail opens there (world/waterfront.ts). */
export function harbourFronts(city: City): Rect[] {
  return (city.harbours ?? []).flatMap((h) => [h.wharf, h.hard, h.mole[0]]);
}

/** Whether the shore at `t` along `shore` is a harbor's (its own moorings take the place of the coast's). */
export function inHarbour(city: City, shore: Shore, t: number, pad = 0): boolean {
  return (city.harbours ?? []).some((h) => h.shore === shore && t > h.a - pad && t < h.b + pad);
}

const ROCK = ['#7d7b76', '#8c8982', '#6e6c68', '#97938a', '#85827b'];

/** The breakwater's rock armor along its seaward faces (turned boxes), the light at its end, the
 *  boatyard's hauled-out boats and winch, the stacks on the wharf (plain boxes): solid, kind 'harbour' (drawn by
 *  render/harbourView.ts and render/harbourPremises.ts). */
export function harbourObstacles(city: City, seed: number): Obstacle[] {
  const out: Obstacle[] = [];
  let s = seed ^ 0x4a4b;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const range = (a: number, b: number) => a + (b - a) * rnd();
  for (const h of city.harbours ?? []) {
    const sea = h.shore === 'n' || h.shore === 'w' ? -1 : 1, across = h.shore === 'n' || h.shore === 's';
    const put = (t: number, d: number) => {
      const hl = range(0.9, 1.5), hw = range(0.8, 1.2), a = range(0, Math.PI), ux = Math.cos(a), uy = Math.sin(a);
      const cx = across ? t : h.quay + sea * d, cy = across ? h.quay + sea * d : t;
      const ex = Math.abs(ux) * hl + Math.abs(uy) * hw, ey = Math.abs(uy) * hl + Math.abs(ux) * hw;
      out.push({ rect: { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey }, h: range(1.1, 1.8), color: ROCK[Math.floor(rnd() * ROCK.length)], kind: 'harbour', obb: { cx, cy, ux, uy, hl, hw } });
    };
    // The root arm's outer face (away from the basin), then the mouth arm's seaward face.
    const arm = Math.min(150, (h.b - h.a) * 0.6);
    for (let d = 4; d < MOLE_OUT; d += range(1.7, 2.3)) put(h.a + range(0.9, 1.6), d);
    for (let t = h.a + 1.5; t < h.a + arm - 1; t += range(1.7, 2.3)) put(t, MOLE_OUT - range(0.9, 1.6));
    const l = h.light;
    out.push({ rect: { x0: l.x - 1.6, y0: l.y - 1.6, x1: l.x + 1.6, y1: l.y + 1.6 }, h: 9, color: '#e8e4dc', kind: 'harbour' });
    // The boatyard's hauled-out boats and its winch.
    const box = (t: number, d: number, ht: number, hd: number, height: number) => {
      const [ax, ay] = harbourPoint(h, t - ht, d - hd), [bx, by] = harbourPoint(h, t + ht, d + hd);
      out.push({ rect: { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) }, h: height, color: '#2c4c70', kind: 'harbour' });
    };
    const y = boatyard(h);
    for (const b of y.hulls) box(b.t, b.d, HULL_B / 2, HULL_L / 2, 5);
    box(y.winch.t, y.winch.d, 0.9, 0.7, 1.4);
    for (const s of wharfStacks(h)) box(s.t, s.d, STACK.l / 2, STACK.w / 2, STACK.h);
  }
  return out;
}
