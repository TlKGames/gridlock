import type { Obstacle } from './cityTypes';
import type { Box2 } from './shapes';

/** Identity comes from the generating lot, side and section, independent of the
 *  obstacle array. Only explicitly tagged, axis-aligned scenery is eligible. */
export interface FenceRun extends Box2 {
  id: string;
  alongX: boolean;
  down: number; // signed fall direction along the normal, 0 standing
}

export function fenceRuns(o: Obstacle): FenceRun[] {
  if (!o.fenceKey || o.kind !== 'fence' || o.obb) return [];
  const { x0, y0, x1, y1 } = o.rect;
  const alongX = x1 - x0 >= y1 - y0;
  const length = alongX ? x1 - x0 : y1 - y0;
  const count = Math.max(1, Math.round(length / 6));
  return Array.from({ length: count }, (_, i) => {
    const a = length * i / count, b = length * (i + 1) / count;
    return { id: o.fenceKey + '/' + i, alongX, h: o.h, down: 0,
      x0: alongX ? x0 + a : x0, x1: alongX ? x0 + b : x1,
      y0: alongX ? y0 : y0 + a, y1: alongX ? y1 : y0 + b };
  });
}

/** Only live vehicle steps receive this scratch buffer. Routing, AI steering
 *  probes and spawn checks always see the actual current wall. */
export class FenceStrike {
  readonly runs: FenceRun[] = [];
  vx = 0;
  vy = 0;

  touch(run: FenceRun): boolean {
    const normal = run.alongX ? this.vy : this.vx;
    if (Math.abs(normal) < 9) return false;
    if (!this.runs.includes(run)) this.runs.push(run);
    return true;
  }

  direction(run: FenceRun): number { return Math.sign(run.alongX ? this.vy : this.vx); }
}
