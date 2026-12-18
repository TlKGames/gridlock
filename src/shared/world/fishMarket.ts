// A harbor market's early trade (PremisesSpec.market): its stalls out front under the canopy, spread
// along the frontage clear of the door; where each stall's keeper stands behind it and its buyers in
// front; and the buyers' vans, drawn up on the wharf across the road. Worked out from the city alone:
// the client draws the stalls (render/harbourPremises.ts), the traders and buyers are residents at
// their posts (world/harbourCrew.ts), the server keeps the vans at their hours (systems/fishMarket.ts),
// and the stalls are solid (City.obstacles).
import type { MarketSpec } from '../packs/types';
import type { City, Obstacle } from './cityTypes';
import { HARD_L, harbourPoint, MOLE_W } from './harbour';
import { type Front, premisesFronts } from './premisesFront';

export interface Spot { x: number; y: number; angle: number }
/** A stall's length along the frontage, its depth, its height and how far out its middle stands (m). */
export const STALL = { l: 2.5, w: 1.05, h: 1.0, o: 1.5 };
/** Where the keeper stands out from the wall, and the buyers (m); the vans out on the wharf, apart. */
const KEEPER_O = 0.5, BUYER_O = 2.6, VAN_D = 2.8, VAN_EVERY = 8.5;

export interface Market { front: Front; spec: MarketSpec; stalls: Spot[]; keepers: Spot[]; buyers: Spot[]; vans: Spot[] }

export function markets(city: City): Market[] {
  const out: Market[] = [];
  for (const f of premisesFronts(city)) {
    const market = f.spec.market;
    if (!market) continue;
    // Smaller inland fronts get paired stalls on either side of the door.
    // No delivery vans should be dispatched to a distant, unrelated quay.
    const span = f.hi - f.lo, back = f.out + Math.PI;
    const spec = !f.lot.marketInfill ? market : {...market,
      stalls: Math.min(market.stalls, Math.max(2, 2 * Math.floor((span - 3) / 6))), vanCount: 0};
    const m: Market = { front: f, spec, stalls: [], keepers: [], buyers: [], vans: [] };
    for (let k = 0; k < spec.stalls; k++) {
      const a = f.lo + span * (k + 0.5) / spec.stalls;
      m.stalls.push(at(f, a, STALL.o, f.out));
      m.keepers.push(at(f, a + ((k * 5) % 3 - 1) * 0.4, KEEPER_O, f.out));
      for (let j = 0; j < spec.buyersPerStall; j++) {
        const s = j - (spec.buyersPerStall - 1) / 2;
        m.buyers.push(at(f, a + s * 1.1, BUYER_O + ((j + k) % 2) * 0.35, back + s * 0.25));
      }
    }
    // The vans along the wharf opposite, if a harbor's quay lies across the road from it.
    const mid = (f.lo + f.hi) / 2;
    const h = (city.harbours ?? []).find((q) => {
      const across = q.shore === 'n' || q.shore === 's';
      return across === (f.dy !== 0) && mid > q.a + MOLE_W && mid < q.b - HARD_L;
    });
    // Slide the whole line clear of the mole and boatyard instead of dropping end vans.
    const half = (spec.vanCount - 1) * VAN_EVERY / 2;
    if (spec.vanCount && h && h.b - HARD_L - h.a - MOLE_W >= 2 * half + 8) {
      const centre = Math.max(h.a + MOLE_W + 4 + half, Math.min(mid, h.b - HARD_L - 4 - half));
      const along = h.shore === 'n' || h.shore === 's' ? 0 : Math.PI / 2;
      for (let k = 0; k < spec.vanCount; k++) {
        const t = centre - half + k * VAN_EVERY;
        const [x, y] = harbourPoint(h, t, VAN_D);
        m.vans.push({ x, y, angle: along });
      }
    }
    out.push(m);
  }
  return out;
}

function at(f: Front, a: number, o: number, angle: number): Spot {
  const [x, y] = f.P(a, o);
  return { x, y, angle };
}

/** Every market's stalls, solid. */
export function stallObstacles(city: City): Obstacle[] {
  const out: Obstacle[] = [];
  for (const m of markets(city)) {
    const f = m.front;
    for (const s of m.stalls) {
      const a = f.dy !== 0 ? s.x : s.y;
      const [ax, ay] = f.P(a - STALL.l / 2, STALL.o - STALL.w / 2), [bx, by] = f.P(a + STALL.l / 2, STALL.o + STALL.w / 2);
      out.push({ rect: { x0: Math.min(ax, bx), y0: Math.min(ay, by), x1: Math.max(ax, bx), y1: Math.max(ay, by) }, h: STALL.h, color: '#9aa4a8', kind: 'harbour' });
    }
  }
  return out;
}
