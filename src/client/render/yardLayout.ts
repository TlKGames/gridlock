// Where a house's yard puts things (street audit B3), shared by the ground paint (lotPaint.ts), the
// 3D pieces standing on it (buildingDetail.ts: a pool's coping; hedgeView.ts: the hedges) and the curb (world/pavement.ts:
// it drops where a driveway crosses it). Only a modern town's yards (lot use 'yard') have them.
import { ZONES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { Lot } from '../../shared/world/cityTypes';

export type R = { x0: number; y0: number; x1: number; y1: number };

/** The driveway (shared: the raised sidewalk drops where it crosses, world/pavement.ts). */
export { yardDrive } from '../../shared/world/pavement';

/** The strip behind a house (away from the street), inset by `m`. */
export function behind(lot: Lot, b: R, m: number): R {
  const r = lot.rect;
  return lot.front === 0 ? { x0: r.x0 + m, x1: r.x1 - m, y0: b.y1 + m, y1: r.y1 - m }
    : lot.front === 2 ? { x0: r.x0 + m, x1: r.x1 - m, y0: r.y0 + m, y1: b.y0 - m }
    : lot.front === 3 ? { x0: b.x1 + m, x1: r.x1 - m, y0: r.y0 + m, y1: r.y1 - m }
    : { x0: r.x0 + m, x1: b.x0 - m, y0: r.y0 + m, y1: r.y1 - m };
}

/** What's behind the house: a pool (its water), a patio, or neither. Fixed per lot. */
export function yardBack(lot: Lot): { pool?: R; patio?: R } {
  const b = lot.building?.rect;
  if (!b || lot.courtYard) return {};
  const rng = new Rng(lot.id * 131 + 5);
  const back = behind(lot, b, 1);
  const w = back.x1 - back.x0, h = back.y1 - back.y0;
  if (w < 6 || h < 6) return {};
  if (rng.chance(ZONES[lot.zone]?.lot.yard?.pool ?? 0.35)) {
    const pw = Math.min(w - 2, rng.range(5, 8)), ph = Math.min(h - 2, rng.range(3.5, 5));
    const x = back.x0 + (w - pw) / 2, y = back.y0 + (h - ph) / 2;
    return { pool: { x0: x, y0: y, x1: x + pw, y1: y + ph } };
  }
  if (rng.chance(0.5)) return { patio: { x0: back.x0, y0: back.y0, x1: back.x0 + Math.min(w, 5), y1: back.y0 + Math.min(h, 4) } };
  return {};
}

/** The pool's coping: this wide (m) round the water, standing this high. */
export const COPING = 0.8, COPING_H = 0.08;

/** The hedges round a yard (shared: they're in the way, world/hedges.ts). */
export { yardHedges } from '../../shared/world/hedges';
