// Campuses: a service that fills a run of whole city blocks (ServiceSpec.campus), the streets between
// them closed off: a fulfillment center's long shed with its truck yard and staff parking lot. The road
// layout claims the blocks (pickCampuses) and the lot builder lays the site out (layoutCampus).
// Both run on server and clients, so arithmetic only, no randomness of their own.
import { type Rect, rectH, rectW } from '../math';
import { SERVICES, zoneIndex } from '../packs';
import { Dir, type RoadLine } from './cityTypes';

export interface Run { i0: number; j0: number; i1: number; j1: number }

/** Finds each campus service its run of blocks: `blocks` in a row (or one fewer if none fits) in
 *  one of its zones, along an arterial where it can (the trucks' way in). `free(i, j, z)`: the cell
 *  is unclaimed and in zone z; `claim` takes the run for the service. */
export function pickCampuses(xs: RoadLine[], ys: RoadLine[], cellZone: Int16Array, riverRow: number,
  free: (i: number, j: number, z: number) => boolean, claim: (run: Run, service: number) => void, omit:ReadonlySet<string>=new Set(), generated=false): void {
  const nx = xs.length - 1, ny = ys.length - 1;
  // A street between two of the blocks can close; an arterial, a railway or the river banks can't.
  const cuts = (l: RoadLine | undefined) => !!l && !l.arterial && !l.rail;
  SERVICES.forEach((spec, si) => {
    if (!spec.campus || omit.has(spec.id)) return;
    const zones = new Set(spec.zones.map(zoneIndex));
    // In a fragmented industrial district a single large superblock
    // may be the only uninterrupted parcel left between arterials.
    for (let n = spec.campus.blocks; n >= (generated ? 1 : 2); n--) {
      let best: Run | null = null, bestScore = -1;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const z = cellZone[j * nx + i];
        if (!zones.has(z)) continue;
        for (const across of [true, false]) {
          const run: Run = across ? { i0: i, j0: j, i1: i + n - 1, j1: j } : { i0: i, j0: j, i1: i, j1: j + n - 1 };
          let ok = run.i1 < nx && run.j1 < ny;
          for (let jj = run.j0; ok && jj <= run.j1; jj++) for (let ii = run.i0; ok && ii <= run.i1; ii++) {
            ok = free(ii, jj, z) && (across ? ii === run.i0 || cuts(xs[ii]) : jj === run.j0 || (cuts(ys[jj]) && jj !== riverRow + 1));
          }
          if (!ok) continue;
          // Along an arterial (a long side on one) first; then the most even pair of long sides.
          const sides = across ? [ys[run.j0], ys[run.j1 + 1]] : [xs[run.i0], xs[run.i1 + 1]];
          const score = n===1 ? (xs[i+1].pos-xs[i].pos)*(ys[j+1].pos-ys[j].pos) : (sides.some((l) => l.arterial) ? 2 : 0) + (sides.some((l) => l.rail) ? 0 : 1);
          if (score > bestScore) { best = run; bestScore = score; }
        }
      }
      if (best) { claim(best, si); return; }
    }
  });
}

/** The site inside a campus block's sidewalks: the shed, the yard in front of it (where its pad
 *  is carved), a staff parking lot across one end and (`fleet` m wide) a van lot between them.
 *  `front`: the long side the yard opens onto. */
export function layoutCampus(area: Rect, front: Dir, fleet = 0): { shed: Rect; shedLot: Rect; parking: Rect; vans: Rect | null } {
  const along = front === Dir.N || front === Dir.S;
  const length = along ? rectW(area) : rectH(area);
  const depth = along ? rectH(area) : rectW(area);
  // The parking lot takes the far end; the yard is deep enough for an articulated truck to turn in.
  const park = Math.min(40, length * 0.18), vans = Math.min(fleet, length * 0.25);
  const yard = Math.min(30, depth * 0.35), back = 5, ends = 6;
  const cut = (lo: number, hi: number): Rect => (along ? { ...area, x0: lo, x1: hi } : { ...area, y0: lo, y1: hi });
  const end = along ? area.x1 : area.y1, start = along ? area.x0 : area.y0;
  const shedLot = cut(start, end - park - vans), parking = cut(end - park, end);
  const s = { ...shedLot };
  if (along) { s.x0 += ends; s.x1 -= ends; } else { s.y0 += ends; s.y1 -= ends; }
  switch (front) {
    case Dir.N: s.y0 += yard; s.y1 -= back; break;
    case Dir.S: s.y1 -= yard; s.y0 += back; break;
    case Dir.W: s.x0 += yard; s.x1 -= back; break;
    default: s.x1 -= yard; s.x0 += back;
  }
  return { shed: s, shedLot, parking, vans: vans > 0 ? cut(end - park - vans, end - park) : null };
}
