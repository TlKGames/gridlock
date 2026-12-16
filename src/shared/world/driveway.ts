import type { CityMap } from './city';
import { WORLD } from './worldSpec';
import { impoundAt } from './impound';
import { DRIVE_WIDTH, lotLayout } from './parkingLayout';
import { CURB_BAY_LENGTH } from './cityTypes';
import { fleetAt, fleetLots, VAN_AISLE } from './fleetLot';

export interface Apron {
  x: number; y: number; fx: number; fy: number;
  span: number; left: number; right: number; flare: number;
}
const cached = new WeakMap<CityMap, Map<number, Apron>>();
export function driveways(map: CityMap) {
  let result = cached.get(map);
  if (result) return result;
  result = new Map<number, Apron>();
  cached.set(map, result);
  if (!WORLD.modern) return result;
  for (const lot of map.city.lots) {
    const a = lotLayout(lot);
    if (!a) continue;
    const {seg, d} = map.nearestSegment(a.x, a.y);
    const yard = impoundAt(map.city, lot.id);
    const standby = yard?.standby;
    const span = Math.max(0.05, d - seg.width / 2);
    if (!standby && (span <= 0.05 || span >= 15)) continue;
    const sideOf = (p: {x:number; y:number}) => (p.y-a.y)*a.fx - (p.x-a.x)*a.fy;
    // Both storage rows share the service apron for unloading and departures.
    const offsets = yard ? [0, sideOf(yard.standby), -sideOf(yard.standby)] : [0];
    result.set(lot.id, {...a, span, left: Math.min(...offsets) - DRIVE_WIDTH/2,
      right: Math.max(...offsets) + DRIVE_WIDTH/2, flare: standby ? 3 : 1.5});
  }
  return result;
}
/** A van lot's gates (world/fleetLot.ts): one where each aisle meets the street. Kept apart from
 *  `driveways` (the parking lots' AI goes by those); the curb, its paint and furniture go by both. */
const gatesOf = new WeakMap<CityMap, Apron[]>();
export function fleetGates(map: CityMap): Apron[] {
  let out = gatesOf.get(map);
  if (out) return out;
  out = [];
  gatesOf.set(map, out);
  if (!WORLD.modern) return out;
  for (const f of fleetLots(map.city.lots)) {
    for (const a of f.aisles) {
      const p = fleetAt(f, a.u, 0), { seg, d } = map.nearestSegment(p.x, p.y);
      const span = d - seg.width / 2;
      if (span > 0.05 && span < 15) out.push({ x: p.x, y: p.y, fx: f.fx, fy: f.fy, span, left: -VAN_AISLE / 2, right: VAN_AISLE / 2, flare: 1.5 });
    }
  }
  return out;
}

/** Every opening off a street: the parking lots' driveways and the van lots' gates. */
export const openings = (map: CityMap): Apron[] => [...driveways(map).values(), ...fleetGates(map), ...(map.city.garageBlock ? [map.city.garageBlock.mouth] : [])];

export function insideApron(a: Apron, x: number, y: number) {
  const dx = x-a.x, dy = y-a.y, depth = dx*a.fx + dy*a.fy;
  const side = dy*a.fx - dx*a.fy;
  const flare = a.flare * Math.max(0, Math.min(1, depth / a.span));
  return depth <= a.span + 0.05 && side >= a.left-flare && side <= a.right+flare;
}

// Retain curb slot indices for saved vehicles. Allocation, paint, signs and
// towing use the same intervals, measured along each side of the street.
interface CurbZone { from: number; to: number; side: number }
function drivewayMouths(map: CityMap) {
  return openings(map).map(g => {
    const {seg} = map.nearestSegment(g.x, g.y);
    const horizontal = seg.axis === 'h';
    const at = horizontal ? g.x : g.y;
    const along = horizontal ? -g.fy : g.fx;
    const left = along * g.left, right = along * g.right;
    return {road: seg.id, side: horizontal ? -g.fy : -g.fx,
      from: at + Math.min(left, right) - g.flare, to: at + Math.max(left, right) + g.flare};
  });
}

const zonesByMap = new WeakMap<CityMap, Map<number, CurbZone[]>>();
export function curbZones(map: CityMap) {
  const cached = zonesByMap.get(map);
  if (cached) return cached;
  const zones = new Map<number, CurbZone[]>();
  zonesByMap.set(map, zones);
  if (!WORLD.modern) return zones;
  for (const road of map.city.segs) {
    if (!road.parking || road.bridge || road.trail) continue;
    const h = road.axis === 'h', a = map.city.nodes[road.a], b = map.city.nodes[road.b];
    const from = h ? road.x0 + a.wv/2 : road.y0 + a.wh/2;
    const to = h ? road.x1 - b.wv/2 : road.y1 - b.wh/2;
    const intervals: CurbZone[] = [];
    for (const side of [-1, 1]) {
      intervals.push({from, to: Math.min(to, from + 10), side},
        {from: Math.max(from, to - 10), to, side});
    }
    zones.set(road.id, intervals);
  }
  for (const mouth of drivewayMouths(map)) {
    zones.get(mouth.road)?.push({side: mouth.side, from: mouth.from - 5, to: mouth.to + 5});
  }
  for (const [id, intervals] of zones) {
    intervals.sort((a, b) => a.side - b.side || a.from - b.from);
    const merged: CurbZone[] = [];
    for (const z of intervals) {
      const last = merged[merged.length-1];
      // A stub of curb between two zones too short to park a car in is no-parking too, as a city
      // paints it: one red run, not two with a useless gap.
      if (last && last.side === z.side && z.from - last.to < CURB_BAY_LENGTH) last.to = Math.max(last.to, z.to);
      else merged.push(z);
    }
    zones.set(id, merged);
  }
  return zones;
}

/** Where each driveway meets its street: the stretch of curb its apron (flares and all) opens onto. */
export function mouthsAtKerb(map: CityMap): (CurbZone & { road: number })[] {
  return openings(map).map(g => {
    const {seg} = map.nearestSegment(g.x, g.y);
    const h = seg.axis === 'h';
    const ends = [g.left - g.flare, g.right + g.flare].map(l => h ? g.x + g.span*g.fx - l*g.fy : g.y + g.span*g.fy + l*g.fx);
    return {road: seg.id, side: h ? -g.fy : -g.fx, from: Math.min(...ends), to: Math.max(...ends)};
  });
}

/** The red paint: every no-parking zone, broken where a driveway opens onto it (the curb cut
 *  isn't painted, as in a real city; it's still no parking, curbZones). */
const paintByMap = new WeakMap<CityMap, Map<number, CurbZone[]>>();
export function paintedCurbs(map: CityMap) {
  let paint = paintByMap.get(map);
  if (paint) return paint;
  paint = new Map();
  paintByMap.set(map, paint);
  const mouths = mouthsAtKerb(map);
  for (const [id, zones] of curbZones(map)) {
    let pieces = zones.map(z => ({...z}));
    for (const m of mouths) {
      if (m.road !== id) continue;
      pieces = pieces.flatMap(z => z.side !== m.side || m.to <= z.from || m.from >= z.to ? [z]
        : [{...z, to: m.from}, {...z, from: m.to}].filter(p => p.to - p.from > 0.3));
    }
    paint.set(id, pieces);
  }
  return paint;
}

export function restrictedCurb(map: CityMap, x: number, y: number, length: number) {
  const {seg} = map.nearestSegment(x, y);
  const h = seg.axis === 'h', at = h ? x : y;
  const side = Math.sign(h ? y-seg.y0 : x-seg.x0);
  return curbZones(map).get(seg.id)?.some(z => z.side === side &&
    at + length/2 > z.from && at - length/2 < z.to) ?? false;
}
