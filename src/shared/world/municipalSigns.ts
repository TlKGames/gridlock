// Deterministic municipal road signs (Batch 1B): street-name blades (mast-arm & corner posts),
// speed limit signs, pedestrian crosswalk signs, and school zone / school speed limit signs with
// live schedule-driven flashing beacons. Pure functions of City (no mutation of city RNG).
import { dateOf } from '../calendar';
import { weekday } from '../gameTime';
import { SERVICES, STREET_NAMES, ZONES } from '../packs';
import type { Breakables } from './breakables';
import { CityMap } from './city';
import { type City, DIR_VEC } from './cityTypes';
import { CurbFurniture } from './curbFurniture';
import { WORLD } from './worldSpec';

/** Green illuminated street-name lightbox hung below a traffic-light mast arm (faces approaching traffic). */
export interface MastBlade { x: number; y: number; angle: number; w: number; name: string; signal: number }
/** Orthogonal dual street-name blades on a corner signpost at an unlit intersection. */
export interface CornerBlade { x: number; y: number; nsName: string; ewName: string }
/** Curbside speed limit sign facing approaching traffic (`angle`: Three.js rotation.y). */
export interface SpeedSign { x: number; y: number; angle: number; mph: 25 | 35 | 45 }
/** Pedestrian crosswalk warning sign + downward arrow plaque facing approaching traffic. */
export interface CrosswalkSign { x: number; y: number; angle: number; leftArrow: boolean }
/** Pentagon SCHOOL crossing sign or SCHOOL SPEED LIMIT 15 + live twin amber beacons. */
export interface SchoolSign { x: number; y: number; angle: number; kind: 'crossing' | 'speed' }

export interface MunicipalSignLayout {
  mastBlades: MastBlade[];
  cornerBlades: CornerBlade[];
  speedSigns: SpeedSign[];
  crosswalkSigns: CrosswalkSign[];
  schoolSigns: SchoolSign[];
}

/** Whether Bayhaven's school-zone amber beacons are flashing right now:
 *  Monday–Friday, non-summer (Sept–May), during drop-off (7:30–8:30 AM) and pick-up (2:30–3:30 PM). */
export function schoolZoneActive(gameDay: number, calendarDay: number, gameMinutes: number): boolean {
  if (weekday(gameDay) >= 5) return false;
  if (dateOf(calendarDay, gameMinutes).season === 'summer') return false;
  const m = ((gameMinutes % 1440) + 1440) % 1440;
  return (m >= 7 * 60 + 30 && m <= 8 * 60 + 30) || (m >= 14 * 60 + 30 && m <= 15 * 60 + 30);
}

/** Deterministic Bayhaven street name for road line `(axis, index)` without disturbing city RNG. */
export function streetNameOf(city: City, axis: 'v' | 'h', index: number): string {
  const lines = axis === 'v' ? city.xs : city.ys;
  const line = lines[index];
  if (!line || line.rail || line.alley) return '';
  const { arterials, avenues, streets } = STREET_NAMES;
  if (!arterials.length && !avenues.length && !streets.length) return '';
  // Count how many real arterial / regular roads precede this one so names never duplicate nearby.
  let artIdx = 0, regIdx = 0;
  if (axis === 'h') {
    for (const l of city.xs) if (!l.rail && !l.alley && l.arterial) artIdx++;
  }
  for (let k = 0; k < index; k++) {
    const l = lines[k];
    if (l.rail || l.alley) continue;
    if (l.arterial) artIdx++; else regIdx++;
  }
  const shift = ((city.seed >>> 0) % 7);
  if (line.arterial && arterials.length) return arterials[(artIdx + shift) % arterials.length];
  const pool = axis === 'v' ? avenues : streets;
  if (!pool.length) return '';
  return pool[(regIdx + shift) % pool.length];
}

/** Angle around Three.js +Y so a sign's local +Z faces world direction `(fx, fy)` toward traffic. */
const faceAngle = (fx: number, fy: number) => Math.atan2(fx, fy);

/** Builds every Batch 1B municipal sign placement clear of driveways and existing curb furniture. */
export function municipalSigns(city: City, existing: Breakables): MunicipalSignLayout {
  const out: MunicipalSignLayout = { mastBlades: [], cornerBlades: [], speedSigns: [], crosswalkSigns: [], schoolSigns: [] };
  if (!WORLD.modern || city.authored) return out;
  const map = new CityMap(city);
  const curb = new CurbFurniture(map);
  for (const p of existing.list) curb.reserve(p.x, p.y);
  for (const s of existing.towSigns) curb.reserve(s.x, s.y);

  const placeOnCurb = (x: number, y: number, ax: number, ay: number, maxShift = 6): { x: number; y: number } | null => {
    for (let step = 0; step <= maxShift * 2; step++) {
      const s = (step % 2 ? -1 : 1) * Math.ceil(step / 2) * 0.5;
      const px = x + ax * s, py = y + ay * s;
      if (!curb.available(px, py)) continue;
      curb.reserve(px, py);
      return { x: px, y: py };
    }
    return null;
  };

  // 1. Traffic-light mast-arm street-name lightboxes (hung cleanly below the arm between pole & inner head).
  const posts = existing.signals;
  posts.forEach((s, k) => {
    const crossAxis = s.axis === 'h' ? 'v' : 'h';
    const crossIdx = s.axis === 'h' ? s.node.i : s.node.j;
    const name = streetNameOf(city, crossAxis, crossIdx);
    if (!name) return;
    const ox = -s.rx, oy = -s.ry;
    const fx = -s.ry, fy = s.rx; // facing approaching traffic (same as signalHeads.ts)
    const nearLane = s.lanes[s.lanes.length - 1] ?? 2.2;
    const clearStart = 0.28, clearEnd = Math.max(clearStart + 1.05, nearLane - 0.44);
    const w = Math.max(1.05, Math.min(1.68, clearEnd - clearStart));
    const armDist = Math.min(clearEnd - w / 2, Math.max(clearStart + w / 2, (clearStart + clearEnd) / 2));
    out.mastBlades.push({ x: s.x + ox * armDist, y: s.y + oy * armDist, angle: faceAngle(fx, fy), w, name, signal: k });
  });

  // 2. Corner stacked dual-blade street-name signposts at non-signalized real intersections.
  const cornerSteps: [number, number][] = [[0.85, 0.85], [0.85, 3.0], [3.0, 0.85], [1.4, 1.4], [0.85, 4.4], [4.4, 0.85]];
  for (const n of city.nodes) {
    if (n.lights) continue;
    const nsName = streetNameOf(city, 'v', n.i);
    const ewName = streetNameOf(city, 'h', n.j);
    if (!nsName || !ewName) continue;
    const hasH = n.segs.some((id) => { const g = city.segs[id]; return !g.alley && !g.trail && g.axis === 'h'; });
    const hasV = n.segs.some((id) => { const g = city.segs[id]; return !g.alley && !g.trail && g.axis === 'v'; });
    if (!hasH || !hasV) continue;
    // Try stepped offsets around all 4 corners to sidestep STOP signs, hydrants, and driveways.
    const corners: [number, number][] = [[1, -1], [-1, 1], [1, 1], [-1, -1]];
    let placed = false;
    for (const [ox, oy] of cornerSteps) {
      if (placed) break;
      for (const [sx, sy] of corners) {
        const px = n.x + sx * (n.wv / 2 + ox), py = n.y + sy * (n.wh / 2 + oy);
        if (!curb.available(px, py)) continue;
        curb.reserve(px, py);
        out.cornerBlades.push({ x: px, y: py, nsName, ewName });
        placed = true;
        break;
      }
    }
  }

  // 3. School zone crossing pentagons + 1-block-radius flashing beacons on ALL streets leading to each school.
  const schoolSegs = new Set<number>();
  const schoolApproaches = new Set<string>();
  const addBeaconOnSeg = (seg: City['segs'][number], dir: 1 | -1, atPos: number) => {
    const key = `${seg.id}:${dir}`;
    if (schoolApproaches.has(key)) return;
    const h = seg.axis === 'h', a = city.nodes[seg.a], b = city.nodes[seg.b];
    const lo = (h ? seg.x0 + a.wv / 2 : seg.y0 + a.wh / 2) + 4;
    const hi = (h ? seg.x1 - b.wv / 2 : seg.y1 - b.wh / 2) - 4;
    if (hi < lo) return;
    const hx = h ? dir : 0, hy = h ? 0 : dir;
    const rx = -hy, ry = hx;
    const off = seg.width / 2 + (seg.alley ? 0.55 : 0.72);
    const clamped = Math.max(lo, Math.min(hi, atPos));
    const sx = h ? clamped : seg.x0 + rx * off, sy = h ? seg.y0 + ry * off : clamped;
    const sp = placeOnCurb(sx, sy, -hx, -hy, 14);
    if (!sp) return;
    // Keep nearby school beacons cleanly spaced so signs never double up on tight corners.
    if (out.schoolSigns.some((s) => s.kind === 'speed' && Math.hypot(s.x - sp.x, s.y - sp.y) < 12)) return;
    schoolApproaches.add(key);
    out.schoolSigns.push({ x: sp.x, y: sp.y, angle: faceAngle(-hx, -hy), kind: 'speed' });
  };

  for (const svc of city.services) {
    if (SERVICES[svc.spec]?.verb !== 'school') continue;
    const lot = city.lots[svc.lot];
    const [dx, dy] = lot && lot.front >= 0 ? DIR_VEC[lot.front] : [0, 0];
    let front: City['segs'][number] | undefined = map.nearestSegment(svc.x + dx * 4, svc.y + dy * 4).seg;
    if (!front || front.alley || front.trail || front.bridge) {
      let best = Infinity;
      front = undefined;
      for (const g of city.segs) {
        if (g.alley || g.trail || g.bridge) continue;
        const cx = Math.max(g.x0, Math.min(g.x1, svc.x)), cy = Math.max(g.y0, Math.min(g.y1, svc.y));
        const d = Math.hypot(svc.x - cx, svc.y - cy);
        if (d < best) { best = d; front = g; }
      }
    }
    if (!front) continue;
    schoolSegs.add(front.id);
    const fh = front.axis === 'h', fa = city.nodes[front.a], fb = city.nodes[front.b];
    const flo = (fh ? front.x0 + fa.wv / 2 : front.y0 + fa.wh / 2) + 4;
    const fhi = (fh ? front.x1 - fb.wv / 2 : front.y1 - fb.wh / 2) - 4;
    const mid = Math.max(flo + 4, Math.min(fhi - 4, fh ? svc.x : svc.y));
    const foff = front.width / 2 + 0.72;

    // Pentagon SCHOOL crossing signs right near the school frontage on both travel directions.
    for (const dir of [1, -1] as const) {
      const hx = fh ? dir : 0, hy = fh ? 0 : dir;
      const rx = -hy, ry = hx;
      const xAt = Math.max(flo, Math.min(fhi, mid - dir * 8));
      const cx = fh ? xAt : front.x0 + rx * foff, cy = fh ? front.y0 + ry * foff : xAt;
      const xp = placeOnCurb(cx, cy, hx, hy, 12);
      if (xp) out.schoolSigns.push({ x: xp.x, y: xp.y, angle: faceAngle(-hx, -hy), kind: 'crossing' });
    }

    // Collect every intersection corner of the school's block (all 4 corners + front endpoints).
    const r = map.blockAt(svc.x, svc.y)?.rect ?? lot?.rect;
    const blockNodes = new Set<number>([front.a, front.b]);
    if (r) {
      for (const n of city.nodes) {
        if (n.x >= r.x0 - 22 && n.x <= r.x1 + 22 && n.y >= r.y0 - 22 && n.y <= r.y1 + 22) blockNodes.add(n.id);
      }
    }
    // 1-block school zone perimeter: cover EVERY approach street entering the school block's corners
    // AND every block-border street (including side cut-throughs right beside the school) heading toward S.
    for (const nid of blockNodes) {
      const nd = city.nodes[nid];
      const nearSchool = Math.hypot(nd.x - svc.x, nd.y - svc.y) < 75;
      for (const sid of nd.segs) {
        const seg = city.segs[sid];
        if (!seg || seg.trail || seg.bridge) continue;
        if (seg.alley && !nearSchool) continue;
        const other = seg.a === nid ? seg.b : seg.a;
        const h = seg.axis === 'h';
        if (blockNodes.has(other)) {
          schoolSegs.add(seg.id);
          // On the school block's own edges, place a beacon heading toward the closer corner to the school.
          const on = city.nodes[other];
          const ndCloser = Math.hypot(nd.x - svc.x, nd.y - svc.y) <= Math.hypot(on.x - svc.x, on.y - svc.y);
          if (ndCloser) {
            const dir: 1 | -1 = seg.b === nid ? 1 : -1;
            const target = h ? svc.x : svc.y;
            const segMid = h ? (seg.x0 + seg.x1) / 2 : (seg.y0 + seg.y1) / 2;
            const atPos = Math.abs(target - segMid) < 40 ? target - dir * 24 : segMid;
            addBeaconOnSeg(seg, dir, atPos);
          }
          continue;
        }
        // External approach street entering the school block at `nd`: place ~28 m upstream.
        const dir: 1 | -1 = seg.b === nid ? 1 : -1;
        const endPos = h ? nd.x : nd.y;
        addBeaconOnSeg(seg, dir, endPos - dir * 28);
      }
    }
  }

  // 4. Pedestrian Crosswalk signs at signalized crosswalk approaches (one per lit approach curb).
  for (const s of posts) {
    const seg = city.segs.find((g) => {
      if (g.alley || g.trail || g.bridge || g.axis !== s.axis) return false;
      return (g.a === s.node.id || g.b === s.node.id);
    });
    void seg;
    // Place on the approaching right-hand curb just behind the crosswalk stop bar.
    const fx = -s.ry, fy = s.rx; // points back toward approaching traffic
    const hx = -fx, hy = -fy;    // traffic travel direction toward the intersection
    const across = (s.axis === 'h' ? s.node.wv : s.node.wh) / 2 + 2.8;
    const roadW = s.axis === 'h' ? s.node.wh : s.node.wv;
    const px = s.node.x - hx * across + s.rx * (roadW / 2 + 0.72);
    const py = s.node.y - hy * across + s.ry * (roadW / 2 + 0.72);
    const spot = placeOnCurb(px, py, -hx, -hy, 3);
    if (spot) out.crosswalkSigns.push({ x: spot.x, y: spot.y, angle: faceAngle(fx, fy), leftArrow: true });
  }

  // 5. Speed Limit signs (25 / 35 / 45 MPH) on non-school paved roads, spaced cleanly.
  for (const s of city.segs) {
    if (s.alley || s.trail || s.bridge || schoolSegs.has(s.id)) continue;
    const h = s.axis === 'h';
    const len = h ? s.x1 - s.x0 : s.y1 - s.y0;
    if (len < 68) continue;
    // Place on roughly every other qualifying segment so roads look authentic, never cluttered.
    if ((s.id * 2654435761 >>> 0) % 100 >= 48) continue;
    const a = city.nodes[s.a], b = city.nodes[s.b];
    const lo = (h ? s.x0 + a.wv / 2 : s.y0 + a.wh / 2) + 12;
    const hi = (h ? s.x1 - b.wv / 2 : s.y1 - b.wh / 2) - 12;
    if (hi - lo < 22) continue;
    const mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2;
    const zone = ZONES[map.zoneAt(mx, my)];
    const country = mx > 2050 || zone?.layout === 'wild';
    const mph: 25 | 35 | 45 = country && s.lanes <= 1 && !s.parking ? 45 : s.lanes > 1 ? 35 : 25;
    const off = s.width / 2 + 0.7;
    // Pick one direction per segment (or both on very long arterials > 140 m).
    const dirs: (1 | -1)[] = len > 140 ? [1, -1] : [(s.id % 2 ? 1 : -1)];
    for (const dir of dirs) {
      const hx = h ? dir : 0, hy = h ? 0 : dir;
      const rx = -hy, ry = hx;
      const at = dir > 0 ? lo + Math.min(18, (hi - lo) * 0.25) : hi - Math.min(18, (hi - lo) * 0.25);
      const px = h ? at : s.x0 + rx * off, py = h ? s.y0 + ry * off : at;
      const spot = placeOnCurb(px, py, hx, hy, 5);
      if (spot) out.speedSigns.push({ x: spot.x, y: spot.y, angle: faceAngle(-hx, -hy), mph });
    }
  }
  return out;
}
