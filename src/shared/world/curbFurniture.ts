// Keep the fixed traffic controls at their approaches and fit movable furniture
// along the same sidewalk. Distances are in world meters.
import { rectContains } from '../math';
import { feederRoute } from './busRoute';
import { gangSpots } from './gangSpots';
import type { CityMap } from './city';
import { SIDEWALK_W } from './cityTypes';
import { streetLift } from './pavement';
import { curbZones, openings, type Apron } from './driveway';

interface Point { x: number; y: number }

/** Test the whole base against the paved trapezoid, including the two flared edges.
 *  Expand each edge along its normal by the footprint radius (conservative at corners). */
export function touchesApron(a: Apron, x: number, y: number, radius: number): boolean {
  const dx = x - a.x, dy = y - a.y;
  const depth = dx * a.fx + dy * a.fy;
  if (depth < -radius || depth > a.span + radius) return false;
  const across = dy * a.fx - dx * a.fy;
  const slope = a.flare / a.span;
  const extra = depth * slope + radius * Math.sqrt(1 + slope * slope);
  return across >= a.left - extra && across <= a.right + extra;
}

export class CurbFurniture {
  private cells = new Map<string, Point[]>();
  private gates;

  constructor(private map: CityMap) {
    this.gates = openings(map);
    for (const booth of gangSpots(map.city).booths) this.reserve(booth.x, booth.y);
    for (const stop of feederRoute(map.city)?.stops ?? []) this.reserve(stop.x + 1, stop.y);
  }

  reserve(x: number, y: number) {
    const key = Math.floor(x / 3) + ',' + Math.floor(y / 3);
    const cell = this.cells.get(key);
    if (cell) cell.push({x,y});
    else this.cells.set(key, [{x,y}]);
  }

  overlapsDrive(x: number, y: number, radius: number): boolean {
    return this.gates.some(g => touchesApron(g, x, y, radius));
  }

  /** Only search the same raised sidewalk. Leave room for trees and other furniture. */
  besideDrive(p: Point, dx: number, dy: number, radius: number, limit: number, both: boolean): number {
    const block = this.map.blockAt(p.x, p.y);
    if (!block) return 0;
    const r = block.rect, signs = both ? [1, -1] : [1];
    // A search perpendicular to this curb could put the post inside the lot.
    const inset = dx ? Math.min(p.y - r.y0, r.y1 - p.y) : Math.min(p.x - r.x0, r.x1 - p.x);
    if (inset < radius || inset + radius > SIDEWALK_W) return 0;
    for (let step = 1; step <= limit * 4; step++) {
      for (const sign of signs) {
        const shift = sign * step / 4, x = p.x + shift * dx, y = p.y + shift * dy;
        if (x - radius < r.x0 || x + radius > r.x1 || y - radius < r.y0 || y + radius > r.y1) continue;
        if (!this.available(x, y)) continue;
        if (streetLift(this.map, x, y) < -0.001) continue;
        if (this.map.city.trees.some(t => Math.hypot(t.x - x, t.y - y) < t.r + radius)) continue;
        this.reserve(x, y);
        return shift;
      }
    }
    return 0;
  }

  available(x: number, y: number) {
    if (this.map.isWater(x,y) || !(this.map.blockAt(x,y) ||
        this.map.shore.walks.some(r => rectContains(r,x,y)))) return false;
    for (const gate of this.gates) {
      const dx = x-gate.x, dy = y-gate.y;
      const depth = dx*gate.fx + dy*gate.fy, across = dy*gate.fx - dx*gate.fy;
      if (depth >= -0.75 && depth <= gate.span+0.75 &&
          across >= gate.left-gate.flare-0.75 && across <= gate.right+gate.flare+0.75) return false;
    }
    const i = Math.floor(x/3), j = Math.floor(y/3);
    for (let a = i-1; a <= i+1; a++) for (let b = j-1; b <= j+1; b++) {
      if (this.cells.get(a+','+b)?.some(p => Math.hypot(x-p.x,y-p.y) < 2)) return false;
    }
    return true;
  }

  towSigns() {
    const signs: {x:number; y:number; angle:number}[] = [];
    for (const [id,zones] of curbZones(this.map)) {
      const road = this.map.city.segs[id], h = road.axis === 'h';
      const a = this.map.city.nodes[road.a], b = this.map.city.nodes[road.b];
      // Keep even an empty corner clear of the crossing and its landing.
      const start = h ? a.x+a.wv/2+3.5 : a.y+a.wh/2+3.5;
      const end = h ? b.x-b.wv/2-3.5 : b.y-b.wh/2-3.5;
      for (const z of zones) {
        const lo = Math.max(start,z.from+0.5), hi = Math.min(end,z.to-0.5);
        const offset = z.side*(road.width/2+0.65);
        const middle = (lo + hi) / 2;
        // Search outward from the middle in half-meter increments.
        for (let step = 0; step <= 2 * (hi - lo); step++) {
          const at = middle + (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 0.5;
          if (at < lo || at > hi) continue;
          const x = h ? at : road.x0+offset, y = h ? road.y0+offset : at;
          if (!this.available(x,y)) continue;
          signs.push({x,y,angle:h ? (z.side > 0 ? Math.PI : 0) : -z.side*Math.PI/2});
          this.reserve(x,y);
          break;
        }
      }
    }
    return signs;
  }
}
