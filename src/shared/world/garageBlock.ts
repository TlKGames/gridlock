// Retrofit only after original property, room and parking indexes are final.
import { UNIVERSE, ZONES } from '../packs';
import type { Rect } from '../math';
import type { CityMap } from './city';
import type { Block, City, Lot } from './cityTypes';
import type { Apron } from './driveway';
import { buildInterior } from './interiors';

export const GARAGE_CLEARANCE = 2.65;
export interface GarageHome {
  lot: number;
  room: number;
  bay: number;
  shell: Rect;
  drive: Rect;
  gate: { x: number; y: number };
  rear: { x: number; y: number };
}
export interface GarageBlock {
  block: number;
  originalRooms: number;
  // The main graph only contains through streets. Local ends have no onward graph edge.
  mouth: Apron & { kind: 'through'; segment: number };
  bulb: { kind: 'local'; x: number; y: number; radius: number };
  homes: GarageHome[];
}

export function inCourt(c: GarageBlock, x: number, y: number): boolean {
  const dx = x - c.bulb.x, dy = y - c.bulb.y;
  return (Math.abs(dx) <= c.mouth.right && y >= c.mouth.y && dy <= 0) ||
    dx * dx + dy * dy <= c.bulb.radius ** 2;
}

// A destination on a driveway belongs to the local branch. A house's front step
// still belongs to its original street, even when the lane is closer by distance.
export function courtAt(map: CityMap, x: number, y: number): GarageBlock | undefined {
  const c = map.blockAt(x, y)?.court;
  if (!c) return;
  if (inCourt(c, x, y)) return c;
  for (const { drive: r, shell: s } of c.homes) {
    if (y >= r.y0 && y <= r.y1 && x >= Math.min(s.x0, r.x0) && x <= Math.max(s.x1, r.x1)) return c;
  }
}

export function addGarageBlocks(city: City, map: CityMap, version: 1 | 2): void {
  if (UNIVERSE.id !== 'bayhaven') return;
  city.suburbanLayout = version;
  const originalRooms = city.interiors.length;
  const rooms = new Map(city.interiors.map((room, k) => [room.building, k]));
  // Preserve the pilot's two bays at the head of the appended range in both versions.
  if (city.seed === 1337 && city.lots[112]?.propertyId === 2 && city.lots[117]?.propertyId === 12) {
    addCourt(city.blocks[21], [city.lots[112], city.lots[117]], true);
  }
  if (version === 1) return;
  for (const block of city.blocks) {
    if (block.court || ZONES[block.zone]?.id !== 'suburbs' || !block.lots.length) continue;
    const lots = block.lots.map(id => city.lots[id]);
    if (lots.some(l => l.use !== 'yard' || !l.building || l.building.kind !== 'house' ||
        l.alley || l.service !== undefined || (l.front !== 1 && l.front !== 3))) continue;
    // Two opposing rows sharing a back boundary. Short or single-row blocks stay intact.
    if (!lots.some(l => l.front === 1) || !lots.some(l => l.front === 3)) continue;
    addCourt(block, lots, false);
  }

  function addCourt(block: Block, lots: Lot[], pilot: boolean): void {
    const x = lots.find(l => l.front === 3)!.rect.x1, y = block.rect.y0 + 3;
    if (lots.some(l => (l.front === 3 ? l.rect.x1 : l.rect.x0) !== x)) return;
    const { seg, d } = map.nearestSegment(x, y);
    if (seg.axis !== 'h' || seg.bridge || seg.alley || Math.abs(d - seg.width / 2 - 3) > .05 ||
        x < seg.x0 + 18 || x > seg.x1 - 18) return;
    const bulb = { kind: 'local' as const, x, y: pilot ? lots[0].rect.y1 - 6 : Math.min(y + 64, block.rect.y1 - 17), radius: 11 };
    const mouth = { kind: 'through' as const, segment: seg.id, x, y, fx: 0, fy: -1, left: -4, right: 4, span: 3, flare: 1.5 };
    if (!pilot) {
      if (bulb.y - y < 36) return;
      // Reserve a clear envelope for a turning fire engine, driveways and pedestrians.
      const overlaps = (r: Rect) => r.x1 > x - 13 && r.x0 < x + 13 && r.y1 > y - 3 && r.y0 < bulb.y + 13;
      if (lots.some(l => overlaps(l.building!.rect)) || city.obstacles.some(o => overlaps(o.rect)) ||
          city.tables.some(t => t.yard && overlaps(t.rect)) ||
          city.fixtures.some(t => Math.abs(t.x - x) < 14 && t.y >= y - 4 && t.y <= bulb.y + 14) ||
          city.ways.some(w => w.axis === 'v' ? Math.abs(w.pos - x) < 14 : w.pos > y - 6 && w.pos < bulb.y + 14)) return;
      for (let at = y; at <= bulb.y + 11; at += 2) if (map.isWater(x, at)) return;
    }
    const homes: GarageHome[] = [];
    const rect = (a: number, b: number, y0: number, y1: number) => ({ x0: Math.min(a, b), x1: Math.max(a, b), y0, y1 });
    const wall = (r: Rect, h: number, color: string) => city.obstacles.push({ kind: 'wall', rect: r, h, color });
    const plans = lots.flatMap(lot => {
      const b = lot.building!, bi = city.buildings.indexOf(b), existing = rooms.get(bi);
      const place = lot.propertyId === undefined ? city.interiors[existing ?? -1]?.place : city.properties[lot.propertyId];
      const sign = lot.front === 3 ? 1 : -1, back = sign > 0 ? b.rect.x1 : b.rect.x0;
      if (bi < 0 || place?.lot !== lot.id || (existing !== undefined &&
          (pilot || city.interiors[existing].layout !== 'home' || city.interiors[existing].stairs)) ||
          Math.abs(x - back) < 26 || b.rect.y1 - b.rect.y0 < 12) return [];
      const cy = place.y - 3.1;
      if (!pilot && (cy < y + 9 || cy > bulb.y + 3 || cy - 3.1 < lot.rect.y0 + 1 ||
          city.tables.some(t => t.yard && t.rect.y0 < lot.rect.y1 && t.rect.y1 > lot.rect.y0 &&
            t.rect.x0 < lot.rect.x1 && t.rect.x1 > lot.rect.x0))) return [];
      const rear = { x: back, y: place.y + 1.6 };
      const room = buildInterior(place, lot.propertyId !== undefined, bi, lot, 'home', city.seed, rear.y - b.rect.y0);
      return room ? [{ lot, b, place, sign, back, rear, room, existing }] : [];
    });
    if (!plans.some(p => p.sign === 1) || !plans.some(p => p.sign === -1)) return;
    block.court = { block: block.id, mouth, bulb, homes, originalRooms };
    (city.garageBlocks ??= []).push(block.court);
    // Trim only the adjoining yards. No hedges, pools or trees across the service lane.
    for (const id of block.lots) {
      const l = city.lots[id];
      if (l.rect.y0 >= bulb.y + bulb.radius + 1) continue;
      const margin = l.rect.y1 >= bulb.y - bulb.radius ? 12 : 5;
      l.courtYard = l.front === 3 ? { ...l.rect, x1: x - margin } : { ...l.rect, x0: x + margin };
    }
    city.trees = city.trees.filter(t => !((Math.abs(t.x - x) < 13 && t.y > y - 2 && t.y < bulb.y + 13) ||
      plans.some(p => (t.x - p.back) * p.sign > -1 && (x - t.x) * p.sign > 0 &&
        t.y >= p.lot.rect.y0 - 1 && t.y <= p.lot.rect.y1 + 1)));
    for (const plan of plans) {
      const { lot, b, place, sign, back, rear, room, existing } = plan;
      const cy = place.y - 3.1, end = back + sign * 8;
      const shell = rect(back, end, cy - 2.9, cy + 2.9);
      const drive = rect(end, x, cy - 2.9, cy + 2.9);
      const gate = { x: end, y: rear.y + 1 };
      const bay = city.parking.push({ x: back + sign * 4, y: cy, angle: sign > 0 ? Math.PI : 0,
        zone: lot.zone, lot: lot.id, garage: true }) - 1;
      const k = existing ?? city.interiors.length;
      city.interiors[k] = room;
      // An appended room needs a counter without changing the legacy property list.
      if (!place.counter) room.place = { ...place, counter: { x: room.counter.x, y: room.counter.y } };
      homes.push({ lot: lot.id, bay, room: k, shell, drive, gate, rear });
      for (const edge of [shell.y0, shell.y1]) wall(rect(back, end, edge - .12, edge + .12), 3, b.wall);
      // Low timber enclosure. A hinged gate shares the regular door simulation.
      const far = b.rect.y1 - .2;
      let section = 0;
      const fence = (r: Rect) => {
        if (version === 1) wall(r, 1.15, '#976a46');
        else city.obstacles.push({ rect: r, kind: 'fence', fenceKey: `yard/${lot.id}/${section++}`, h: 1.15, color: '#976a46' });
      };
      fence(rect(back, end, far - .08, far + .08));
      for (const [a, b] of [[shell.y1, gate.y - .65], [gate.y + .65, far]])
        fence(rect(end - .08, end + .08, a, b));
    }
  }
}
