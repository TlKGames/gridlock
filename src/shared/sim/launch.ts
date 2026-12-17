import type { VehicleSpec } from '../packs';
import type { StaticWorld } from '../world/collision';
import { alongShare, pavementEdges, roadAt } from '../world/pavement';
import { DECK, RISE, RUN } from '../world/practiceRamp';
import { HALF } from '../world/launchSurfaces';
import type { Body } from './physics';

const car = { threshold: 14, lift: 1 }, bike = { threshold: 12, lift: 1.14 };
const truck = { threshold: 16, lift: .84 }, monster = { threshold: 10, lift: 1.52 };
export function launchProfile(s: VehicleSpec) {
  if (s.movement === 'bike') return bike;
  if (s.movement !== 'wheels' || s.trailer || s.hitchAs || s.fifthWheel || s.gaits ||
      s.length > 8 || s.id === 'wrecker' || !s.seats) return;
  return s.crushes ? monster : s.mass >= 2000 ? truck : car;
}

// Return the fraction of the step spent airborne. Never infer a launch from
// arbitrary terrain samples, pavement mesh seams or the edge of a curb cut.
export function takeoff(w: StaticWorld, s: VehicleSpec, b: Body, x: number, y: number): number {
  const map = w.launchMap;
  if (!map || (Math.abs(b.vx) < 7 && Math.abs(b.vy) < 7)) return 0;
  const p = launchProfile(s);
  if (!p) return 0;
  const ax = Math.abs(b.vx), ay = Math.abs(b.vy);
  const r = w.ramp;
  if (r && ax >= p.threshold && (x-r.x)*(b.x-r.x) <= 0 && x !== r.x) {
    const t = (r.x-x)/(b.x-x);
    if (Math.abs(y+(b.y-y)*t-r.y) <= DECK-s.width/2) {
      b.flight = ax * RISE / RUN * p.lift;
      return 1-t;
    }
  }
  const d = w.dock;
  if (d) {
    const speed = d.vertical ? b.vy : b.vx;
    const a = d.vertical ? y-d.y : x-d.x, z = d.vertical ? b.y-d.y : b.x-d.x;
    if (speed >= p.threshold && a < 0 && z >= 0) {
      const t = -a/(z-a);
      const offset = d.vertical ? x+(b.x-x)*t-d.x : y+(b.y-y)*t-d.y;
      if (Math.abs(offset) <= HALF-s.width/2) {
        b.flight = speed * .09 * p.lift;
        return 1-t;
      }
    }
  }
  if (map.river && ay >= p.threshold + 5) {
    const mid = (map.river.y0 + map.river.y1)/2;
    if ((y-mid)*(b.y-mid) <= 0 && y !== mid) {
      const t = (mid-y)/(b.y-y), at = x+(b.x-x)*t;
      const px=w.grades?.district?.transform(at,mid,true)?.x??at;
      if (map.city.bridges.some(q => px > q.x0+s.width/2 && px < q.x1-s.width/2)) {
        b.flight = ay * .105 * p.lift;
        return 1-t;
      }
    }
  }
  // A fast oblique strike on a full curb. Require meaningful motion both
  // into and along the face, away from the corner and driveway transitions.
  if (Math.min(ax,ay) < 7 || ax*ax + ay*ay < (p.threshold+6)**2) return 0;
  const block = map.blockAt(b.x,b.y);
  if (!block || map.blockAt(x,y) || !roadAt(map,x,y)) return 0;
  for (const e of pavementEdges(map,block)) {
    const normal = b.vx*e.nx+b.vy*e.ny;
    if (normal < 7 || normal > Math.abs(b.vx*e.ux+b.vy*e.uy)*1.5) continue;
    const a = (x-e.ox)*e.nx+(y-e.oy)*e.ny;
    const z = (b.x-e.ox)*e.nx+(b.y-e.oy)*e.ny;
    if (a >= 0 || z < 0) continue;
    const t = -a/(z-a);
    const u = (x+(b.x-x)*t-e.ox)*e.ux+(y+(b.y-y)*t-e.oy)*e.uy;
    if (u < 3 || u > e.len-3 || !e.runs.some(([lo,hi],i) => u >= lo && u <= hi && alongShare(e,i,u) === 1)) continue;
    b.flight = Math.min(3,normal*.18)*p.lift;
    return 1-t;
  }
  return 0;
}
