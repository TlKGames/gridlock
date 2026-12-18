import { survey,station } from '../../../shared/world/roadSurface';
// Finding spawn spots: sidewalks for peds, lanes for traffic, roads for responders.
import { alleySides } from '../../../shared/world/alleys';
import { LANE_W, type Block, type Dir } from '../../../shared/world/cityTypes';
import type { World } from '../world';
import { inSight } from './sightLines';

export interface Spot { x: number; y: number; angle: number }

/** Out past `min` from every player, and for anything made a way off (not a horse whistled up
 *  beside you), where none of them can see it from the street (systems/sightLines.ts): nobody
 *  watches someone appear. */
function farFromPlayers(w: World, x: number, y: number, min: number): boolean {
  return w.nearestPlayerDist2(x, y) >= min * min && (min < HIDE_PAST || !inSight(w, x, y));
}

/** Spawns from this far out (m) are made out of sight. */
const HIDE_PAST = 30;

/** A point on the sidewalk ring of a block, plus the outward-facing angle at that point (never along
 *  a back alley, which has no sidewalk: world/alleys.ts). */
export function sidewalkPoint(w: World, b: Block, rng = w.rng): Spot {
  // Out on the street side of anything solid (a yard's hedge along the lot line can run outside
  // the ring), if a few tries find it.
  const walledOff = (s: Spot) => {
    const { seg, t } = w.map.nearestSegment(s.x, s.y);
    const rx=seg.x0+t*(seg.ux??(seg.axis==='h'?1:0)),ry=seg.y0+t*(seg.uy??(seg.axis==='v'?1:0));
    return w.statics.resolveCircle({ x: s.x, y: s.y }, 0.4) || !!w.statics.raycast(s.x, s.y, rx, ry, 1);
  };
  let spot = ringPoint(w, b, rng);
  for (let k = 0; k < 3 && walledOff(spot); k++) spot = ringPoint(w, b, rng);
  return spot;
}

function ringPoint(w: World, b: Block, rng: World['rng']): Spot {
  const r = b.rect, i = 1.5;
  const alleys = alleySides(w.city, b);
  let side = Math.floor(rng.next() * 4);
  for (let k = 0; k < 4 && alleys.has(side as Dir); k++) side = (side + 1) % 4;
  const t = rng.next();
  switch (side) {
    case 0: return { x: r.x0 + i + (r.x1 - r.x0 - 2 * i) * t, y: r.y0 + i, angle: -Math.PI / 2 };
    case 1: return { x: r.x1 - i, y: r.y0 + i + (r.y1 - r.y0 - 2 * i) * t, angle: 0 };
    case 2: return { x: r.x0 + i + (r.x1 - r.x0 - 2 * i) * t, y: r.y1 - i, angle: Math.PI / 2 };
    default: return { x: r.x0 + i, y: r.y0 + i + (r.y1 - r.y0 - 2 * i) * t, angle: Math.PI };
  }
}

export function pedSpawn(w: World, cx: number, cy: number, minD: number, maxD: number): { spot: Spot; block: Block } | null {
  for (let k = 0; k < 8; k++) {
    const a = w.rng.next() * Math.PI * 2, d = w.rng.range(minD, maxD);
    const b = w.map.blockAt(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
    if (!b) continue;
    const spot = sidewalkPoint(w, b);
    if (!farFromPlayers(w, spot.x, spot.y, minD * 0.85) || w.map.isWater(spot.x, spot.y)) continue;
    return { spot, block: b };
  }
  return null;
}

/** A lane position on a road segment, heading toward (towardX, towardY) when given; at least `away`
 *  (m) from every player (out of their sight too, past 30 m). */
export function laneSpawn(w: World, cx: number, cy: number, minD: number, maxD: number, toward?: { x: number; y: number },
  away = minD * 0.85): Spot | null {
  for (let k = 0; k < 10; k++) {
    const a = w.rng.next() * Math.PI * 2, d = w.rng.range(minD, maxD);
    const px = cx + Math.cos(a) * d, py = cy + Math.sin(a) * d;
    const { seg, t, d: off } = w.map.nearestSegment(px, py);
    // Traffic seldom comes out of a back alley (world/alleys.ts).
    if (off > 60 || (seg.alley && w.rng.chance(0.85))) continue;
    const len=Math.hypot(seg.x1-seg.x0,seg.y1-seg.y0);
    const road=seg.ux!==undefined&&w.city.geography?.valley?survey(w.city).roads.get(seg.id):undefined;
    const lo=Math.max(14,(road?.start.trim??0)+7),hi=len-Math.max(14,(road?.end.trim??0)+7);
    if(road&&hi<lo)continue;
    const tt=Math.max(lo,Math.min(hi,t)),row=road?station(road,tt):undefined;
    const ux=row?row.ny:seg.ux??(seg.axis==='h'?1:0),uy=row?-row.nx:seg.uy??(seg.axis==='v'?1:0);
    let dir: 1 | -1 = w.rng.chance(0.5) ? 1 : -1;
    const bx=row?.x??seg.x0+ux*tt,by=row?.y??seg.y0+uy*tt;
    if (toward) dir = ((toward.x-bx)*ux+(toward.y-by)*uy) >= 0 ? 1 : -1;
    const lane = seg.lanes > 1 && w.rng.chance(0.5) ? 1 : 0;
    const hx=dir*ux,hy=dir*uy;
    const x = bx - hy * (lane + 0.5) * LANE_W, y = by + hx * (lane + 0.5) * LANE_W;
    if (!farFromPlayers(w, x, y, away) || w.map.isWater(x, y)) continue;
    let blocked = false;
    w.vehiclesNear(x, y, 11, () => { blocked = true; });
    if (blocked) continue;
    return { x, y, angle: Math.atan2(hy, hx) };
  }
  return null;
}
