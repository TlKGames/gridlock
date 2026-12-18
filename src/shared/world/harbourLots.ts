// A harbor's blocks (ZoneSpec.layout 'harbour'): a row of lots along the side facing the water,
// each facing the quay, and a row behind facing the street at the back. The zone's premises (the fish
// market, the harbormaster, a crew bar, net lofts, a cannery...) take the lots in the pack's order,
// the quay row's along the quay and the back row's behind, across the harbor's blocks; lots left
// over are small plain premises. Each building is built to its form: a market hall or a shed fills
// its lot, a shopfront or loft stands at the sidewalk, a shack sits small behind its tables.
import { type Rect, rectH, rectW, rectContains, rectsOverlap } from '../math';
import type { PremisesSpec, ZoneSpec } from '../packs/types';
import type { Rng } from '../rng';
import { PROPERTIES, ZONES } from '../packs';
import { plainLayout } from './buildingUse';
import type { CityMap } from './city';
import { stallObstacles } from './fishMarket';
import { buildInterior } from './interiors';
import { frontPoints, type PlaceBuilder } from './placegen';
import { type City, type Block, type Building, Dir, DIR_VEC, LAND0, LAND_X1, LAND_Y1, type Lot } from './cityTypes';

/** What the lot builder lends the harbor's layout. */
export interface LotHost {
  rng: Rng;
  addLot(block: Block, rect: Rect, use: Lot['use'], front: Dir | -1): Lot;
  addBuilding(lot: Lot, rect: Rect, h: number, z: ZoneSpec, kind: Building['kind']): Building;
}

/** A block this close (m) to the land's edge faces the water on that side. */
const SHORE_NEAR = 40;
/** The quay row's depth (m); the back row wants this much at least, or the block is one row. */
const QUAY_ROW: [number, number] = [30, 38], BACK_MIN = 22;

/** The premises still to lay out, by zone and row: each a ZoneSpec.premises index. */
const queues = new WeakMap<LotHost, Map<ZoneSpec, Record<'quay' | 'back', number[]>>>();
function queueOf(host: LotHost, z: ZoneSpec): Record<'quay' | 'back', number[]> {
  let m = queues.get(host);
  if (!m) queues.set(host, (m = new Map()));
  let q = m.get(z);
  if (!q) {
    q = { quay: [], back: [] };
    (z.premises ?? []).forEach((p, i) => { for (let k = 0; k < p.count; k++) q![p.row].push(i); });
    m.set(z, q);
  }
  return q;
}

/** A rect `d0`..`d1` m in from the block's `front` edge, `t0`..`t1` along it. */
function inFrom(area: Rect, front: Dir, t0: number, t1: number, d0: number, d1: number): Rect {
  switch (front) {
    case Dir.N: return { x0: t0, x1: t1, y0: area.y0 + d0, y1: area.y0 + d1 };
    case Dir.S: return { x0: t0, x1: t1, y0: area.y1 - d1, y1: area.y1 - d0 };
    case Dir.W: return { x0: area.x0 + d0, x1: area.x0 + d1, y0: t0, y1: t1 };
    default: return { x0: area.x1 - d1, x1: area.x1 - d0, y0: t0, y1: t1 };
  }
}
const OPPOSITE = [Dir.S, Dir.W, Dir.N, Dir.E] as const;

export function harbourBlock(host: LotHost, block: Block, area: Rect, z: ZoneSpec, backs: Set<Dir>): void {
  const r = block.rect;
  // The side facing the water, if the block is on the shore.
  const sea: Dir | -1 = LAND_Y1 - r.y1 < SHORE_NEAR ? Dir.S : r.y0 - LAND0 < SHORE_NEAR ? Dir.N
    : LAND_X1 - r.x1 < SHORE_NEAR ? Dir.E : r.x0 - LAND0 < SHORE_NEAR ? Dir.W : -1;
  const wide = rectW(area) >= rectH(area);
  const front: Dir = sea >= 0 ? (sea as Dir) : wide ? (backs.has(Dir.S) ? Dir.N : Dir.S) : (backs.has(Dir.E) ? Dir.W : Dir.E);
  const ns = front === Dir.N || front === Dir.S;
  const depth = ns ? rectH(area) : rectW(area), a0 = ns ? area.x0 : area.y0, a1 = ns ? area.x1 : area.y1;
  const q = queueOf(host, z);
  const qd = Math.min(depth, host.rng.range(QUAY_ROW[0], QUAY_ROW[1]));
  const two = depth - qd >= BACK_MIN;
  const rowQ = sea >= 0 ? q.quay : q.back;
  row(host, block, z, area, front, a0, a1, two ? qd : depth, rowQ, sea >= 0 ? 'quay' : 'back', backs);
  if (two) {
    const back = OPPOSITE[front];
    row(host, block, z, area, back, a0, a1, depth - qd, q.back, 'back', backs);
  }
}

/** One row of lots `depth` m deep along the block's `front` edge, from `a0` to `a1`. */
function row(host: LotHost, block: Block, z: ZoneSpec, area: Rect, front: Dir, a0: number, a1: number, depth: number,
  queue: number[], kind: 'quay' | 'back', backs: Set<Dir>): void {
  const L = a1 - a0, rng = host.rng, P = z.premises ?? [];
  let t = 0;
  while (L - t >= z.lot.min) {
    let w = 0, prem: number | undefined;
    const head = queue[0];
    if (head !== undefined && L - t >= P[head].frontage[0]) {
      w = Math.min(rng.range(P[head].frontage[0], P[head].frontage[1]), L - t);
      prem = queue.shift();
    } else w = rng.range(z.lot.min, z.lot.max);
    if (L - t - w < z.lot.min) w = L - t;
    const rect = inFrom(area, front, a0 + t, a0 + t + w, 0, depth);
    t += w;
    // Behind the quay, now and then a lot is the vans' and the trucks' yard.
    if (prem === undefined && kind === 'back' && !backs.has(front) && rng.chance(0.3)) {
      host.addLot(block, rect, 'parking', front).harbour = kind;
      continue;
    }
    const lot = host.addLot(block, rect, 'building', backs.has(front) ? -1 : front);
    lot.harbour = kind;
    if (prem !== undefined) { lot.premises = prem; lot.name = P[prem].name; }
    build(host, lot, z, prem === undefined ? undefined : P[prem], area, front, a0 + t - w, a0 + t, depth);
  }
}

/** Its building, to its form, in from the lot's front. */
function build(host: LotHost, lot: Lot, z: ZoneSpec, p: PremisesSpec | undefined, area: Rect, front: Dir,
  t0: number, t1: number, depth: number): void {
  const rng = host.rng, form = p?.form;
  // [setback from the front, depth, gap each side]
  const [set0, deep, side] = form === 'hall' ? [2, depth - 4, 1.5] : form === 'shed' ? [4, depth - 3, 2]
    : form === 'office' ? [1.5, 11, 0.5] : form === 'loft' ? [0.5, 9, 0.5] : form === 'shack' ? [3.5, 6.5, 0]
    : [0.5, rng.range(14, 24), 0.4];
  // Tables or nets out front (PremisesSpec.dress): the building stands back to make room for them.
  const set = form !== 'shack' && p?.dress?.some((d) => d === 'tables' || d === 'nets') ? set0 + 3 : set0;
  let u0 = t0 + side, u1 = t1 - side;
  // A shack is narrower than its plot: tables beside it as well as out front.
  if (form === 'shack' && u1 - u0 > 9) { const m = (u0 + u1) / 2 + rng.range(-1, 1); u0 = m - 4.5; u1 = m + 4.5; }
  const d1 = Math.min(set + deep, depth - 1);
  const rect = inFrom(area, front, u0, u1, set, d1);
  if (rectW(rect) < 6 || rectH(rect) < 6) { lot.use = 'plaza'; return; }
  const h = p ? rng.range(p.h[0], p.h[1]) : rng.range(z.lot.height[0], z.lot.height[1]);
  const b = host.addBuilding(lot, rect, h, z, form === 'hall' || form === 'shed' ? 'warehouse' : 'block');
  if (p?.wall?.length) b.wall = rng.pick(p.wall);
  if (p?.roof?.length) b.roof = rng.pick(p.roof);
}

/** Finish short rows after the original generation stream. Existing homes, saved lot numbers,
 *  property IDs and walk-in indexes stay in place. Only unused offices can change trade. */
export function completeHarbour(host: LotHost, city: City, places: PlaceBuilder): void {
  for (const [z, pending] of queues.get(host) ?? []) {
    if (!pending.quay.length && !pending.back.length) continue;
    const specs = z.premises!;
    const quay = city.lots.filter(l => ZONES[l.zone] === z && l.harbour === 'quay' && l.front >= 0);
    const changed = new Set<Lot>();
    function fit(index: number, base: Lot, face: Dir, a: number, b: number, d: number, old?: Lot) {
      const rect = inFrom(base.rect, face, a, b, 0, d);
      const lot = old ?? host.addLot(city.blocks[base.block], rect, 'building', face);
      const bi = old?.building ? city.buildings.indexOf(old.building) : -1;
      lot.rect = rect;
      lot.harbour = specs[index].row;
      lot.premises = index;
      lot.name = specs[index].name;
      build(host, lot, z, specs[index], rect, face, a, b, d);
      if (bi >= 0) city.buildings[bi] = lot.building!;
      else city.buildings.push(lot.building!);
      changed.add(lot);
    }

    for (const block of new Set(quay.map(l => city.blocks[l.block]))) {
      const row = quay.filter(l => l.block === block.id);
      const front = row[0].front as Dir, ns = front === Dir.N || front === Dir.S;
      const start = (r: Rect) => ns ? r.x0 : r.y0, end = (r: Rect) => ns ? r.x1 : r.y1;
      const depth = ns ? rectH(row[0].rect) : rectW(row[0].rect);
      const area = row[0].rect;
      // On shallow blocks, use the actual clear depth behind the quay buildings.
      if (pending.back.length && !block.lots.some(id => city.lots[id].harbour === 'back')) {
        const back = OPPOSITE[front], d = depth - BACK_MIN;
        const clear = row.every(l => {
          const r = l.building?.rect;
          if (!r) return false;
          const strip = inFrom(area, front, start(l.rect), end(l.rect), 0, d);
          return r.x0 >= strip.x0 && r.y0 >= strip.y0 && r.x1 <= strip.x1 && r.y1 <= strip.y1;
        });
        let a = start(area), b = end(row[row.length - 1].rect);
        if (clear && b - a >= specs[pending.back[0]].frontage[0]) {
          for (const l of row) l.rect = inFrom(area, front, start(l.rect), end(l.rect), 0, d);
          // Reserve each remaining minimum before sharing spare width.
          let min = 0, count = 0;
          for (const i of pending.back) {
            if (min + specs[i].frontage[0] > b - a) break;
            min += specs[i].frontage[0]; count++;
          }
          for (const i of pending.back.splice(0, count)) {
            const [lo, hi] = specs[i].frontage;
            const w = Math.min(hi, lo + (b - a - min) / count--);
            fit(i, { ...row[0], rect: area }, back, a, a + w, BACK_MIN);
            min -= lo; a += w;
          }
        }
      }
    }

    // Use surplus hall frontage first, leaving the hall at least its minimum width.
    for (const l of quay) {
      if (!pending.quay.length) break;
      if (l.premises === undefined || specs[l.premises].form !== 'hall' || !l.building || l.property !== undefined || l.service !== undefined) continue;
      const front = l.front as Dir, ns = front === Dir.N || front === Dir.S;
      const r = l.rect, a = ns ? r.x0 : r.y0, b = ns ? r.x1 : r.y1, d = ns ? rectH(r) : rectW(r);
      const w = specs[pending.quay[0]].frontage[0];
      if (b - a - w < specs[l.premises].frontage[0]) continue;
      fit(pending.quay.shift()!, l, front, a, a + w, d);
      l.rect = inFrom(r, front, a + w, b, 0, d);
      if (ns) l.building.rect.x0 += w; else l.building.rect.y0 += w;
      changed.add(l);
    }

    // Pool adjacent plain office frontages. Reserve both minimums before sharing spare width.
    const free = (l: Lot) => l.premises === undefined && l.studio === undefined && l.service === undefined &&
      l.building && plainLayout(city.seed, l, l.building) === 'office';
    for (const [j, l] of quay.entries()) {
      if (!pending.quay.length) break;
      if (!free(l)) continue;
      const f = l.front as Dir, ns = f === Dir.N || f === Dir.S;
      const r = l.rect, a = ns ? r.x0 : r.y0, b = ns ? r.x1 : r.y1, d = ns ? rectH(r) : rectW(r);
      const next = quay[j + 1];
      if (pending.quay.length >= 2 && next?.block === l.block && free(next)) {
        const c = ns ? next.rect.x1 : next.rect.y1;
        const [x, y] = pending.quay.map(i => specs[i].frontage[0]);
        if (c - a >= x + y) {
          const split = a + x + (c - a - x - y) / 2;
          fit(pending.quay.shift()!, l, f, a, split, d, l);
          fit(pending.quay.shift()!, next, f, split, c, d, next);
          continue;
        }
      }
      const k = pending.quay.findIndex(i => specs[i].frontage[0] <= b - a);
      if (k >= 0) fit(pending.quay.splice(k, 1)[0], l, f, a, b, d, l);
    }
    for (const lot of changed) {
      const pi = PROPERTIES.findIndex(p => p.premises === specs[lot.premises!].id);
      if (pi >= 0) places.addProperty(lot, pi);
      const bi = city.buildings.indexOf(lot.building!), old = city.interiors.findIndex(i => i.building === bi);
      const place = pi >= 0 ? city.properties[lot.propertyId!] : { ...frontPoints(lot).door, id: -1, lot: lot.id, verb: 'building', spec: -1, name: '' };
      const layout = pi >= 0 ? PROPERTIES[pi].interior : plainLayout(city.seed, lot, lot.building!);
      const inside = layout && buildInterior(place, pi >= 0, bi, lot, layout, city.seed);
      if (inside) {
        inside.place.counter = { x: inside.counter.x, y: inside.counter.y };
        if (old >= 0) city.interiors[old] = inside;
        else city.interiors.push(inside);
      }
    }
  }
}

// When a regional plan has no usable quay, lease ordinary commercial frontage
// beside the water. Run after all saved indices and terrain have been assigned.
// Never replace a home, named business, studio, airport or service, or move a wall.
export function completeFishingServices(map: CityMap, places: PlaceBuilder) {
  const c = map.city;
  const zone = ZONES.findIndex(z => z.id === 'harbour');
  const specs = ZONES[zone]?.premises;
  const pi = PROPERTIES.findIndex(p => p.id === 'bait_tackle');
  if (!specs || pi < 0) return;
  const tackle = specs.findIndex(p => p.id === 'bait_tackle');
  const hall = specs.findIndex(p => p.id === 'fish_market');
  if (tackle < 0 || hall < 0 || !specs[hall].market) return;
  const needShop = !c.properties.some(p => p.spec === pi && p.counter);
  const needHall = !c.lots.some(l => l.zone === zone && l.premises === hall && l.building && l.front >= 0);
  if (!needShop && !needHall) return;

  const rooms = new Map(c.interiors.map((i, n) => [i.building, n]));
  const candidates = c.buildings.flatMap((b, bi) => {
    const lot = c.lots[b.lot], ri = rooms.get(bi);
    if (!lot || lot.building !== b || lot.front < 0 || lot.alley || lot.use !== 'building' ||
        b.obb || b.gen || b.use || lot.name || lot.service !== undefined || lot.property !== undefined ||
        lot.premises !== undefined || lot.studio !== undefined || lot.campus !== undefined ||
        lot.airport !== undefined || lot.reserve !== undefined || ri === undefined) return [];
    const layout = plainLayout(c.seed, lot, b);
    if (layout !== 'office' && layout !== 'workshop') return [];
    const span = lot.front % 2 ? rectH(b.rect) : rectW(b.rect);
    if (span < 9) return [];
    const {door} = frontPoints(lot);
    if (map.isWater(door.x, door.y) || c.obstacles.some(o => rectContains(o.rect, door.x, door.y, .5))) return [];
    let distance = Infinity;
    for (const p of c.geography?.valley?.channel ?? []) {
      distance = Math.min(distance, Math.hypot(p.x - door.x, p.y - door.y) - p.radius);
    }
    for (const p of c.inland ?? []) distance = Math.min(distance, Math.hypot(
      Math.max(0, p.x0 - door.x, door.x - p.x1), Math.max(0, p.y0 - door.y, door.y - p.y1)));
    return [{lot, bi, ri, door, span, distance}];
  });
  candidates.sort((a, b) => a.distance - b.distance || a.bi - b.bi);
  if (needShop) {
    for (const {lot, bi, ri} of candidates) {
      const old = c.interiors[ri];
      const room = buildInterior(old.place, true, bi, lot, 'shop', c.seed);
      if (!room || old.floors.length !== room.floors.length) continue;
      lot.zone = zone;
      lot.premises = tackle;
      places.addProperty(lot, pi);
      const shop = c.properties[lot.propertyId!];
      shop.counter = {x: room.counter.x, y: room.counter.y};
      if (room.desk) shop.desk = {x: room.desk.x, y: room.desk.y};
      room.place = shop;
      c.interiors[ri] = room;
      break;
    }
  }
  if (needHall) {
    for (const {lot, door, span} of candidates) {
      if (lot.property !== undefined) continue;
      const [dx, dy] = DIR_VEC[lot.front];
      const x = door.x + 1.1 * dx, y = door.y + 1.1 * dy;
      const ex = dx ? 2 : span / 2, ey = dy ? 2 : span / 2;
      const apron = {x0:x-ex, x1:x+ex, y0:y-ey, y1:y+ey};
      if (c.obstacles.some(o => rectsOverlap(o.rect, apron)) ||
          c.trees.some(p => rectContains(apron, p.x, p.y, 1)) ||
          c.fixtures.some(p => rectContains(apron, p.x, p.y, 2)) ||
          map.isWater(x, y) || map.onRoad(x, y)) continue;
      lot.zone = zone;
      lot.premises = hall;
      lot.marketInfill = true;
      lot.name = specs[hall].name;
      c.obstacles.push(...stallObstacles(c));
      break;
    }
  }
}
