// A single opt-in retrofit, after the original property, room and parking indexes are final.
import { UNIVERSE } from '../packs';
import type { Rect } from '../math';
import type { City } from './cityTypes';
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
  mouth: Apron;
  bulb: { x: number; y: number; radius: number };
  homes: GarageHome[];
}

export function inCourt(c: GarageBlock, x: number, y: number): boolean {
  const dx = x - c.bulb.x, dy = y - c.bulb.y;
  return (Math.abs(dx) <= c.mouth.right && y >= c.mouth.y && dy <= 0) ||
    dx * dx + dy * dy <= c.bulb.radius ** 2;
}

export function addGarageBlock(city: City): void {
  if (UNIVERSE.id !== 'bayhaven' || city.seed !== 1337) return;
  const block = city.blocks[21], west = city.lots[112], east = city.lots[117];
  if (!block || west?.propertyId !== 2 || east?.propertyId !== 12 ||
      west.block !== block.id || east.block !== block.id || west.front !== 3 || east.front !== 1 ||
      west.rect.x1 !== east.rect.x0 || !west.building || !east.building) return;
  const x = west.rect.x1, y = block.rect.y0 + 3;
  const bulb = { x, y: west.rect.y1 - 6, radius: 11 };
  const mouth = { x, y, fx: 0, fy: -1, left: -4, right: 4, span: 3, flare: 1.5 };
  const homes: GarageHome[] = [];
  const rect = (a: number, b: number, y0: number, y1: number) => ({ x0: Math.min(a, b), x1: Math.max(a, b), y0, y1 });
  const wall = (r: Rect, h: number, color: string) => city.obstacles.push({ kind: 'wall', rect: r, h, color });
  // Prepare both houses before modifying the city. Keep the original place and pad outside.
  const plans = [west, east].map(lot => {
    const b = lot.building!, bi = city.buildings.indexOf(b), place = city.properties[lot.propertyId!];
    const sign = lot.front === 3 ? 1 : -1, back = sign > 0 ? b.rect.x1 : b.rect.x0;
    if (bi < 0 || place?.lot !== lot.id || city.interiors.some(i => i.building === bi) ||
        Math.abs(x - back) < 26 || b.rect.y1 - b.rect.y0 < 12) return;
    const rear = { x: back, y: place.y + 1.6 };
    const room = buildInterior(place, true, bi, lot, 'home', city.seed, rear.y - b.rect.y0);
    if (room) return { lot, b, place, sign, back, rear, room };
  });
  if (plans.some(p => !p)) return;
  city.garageBlock = { block: block.id, mouth, bulb, homes };
  // Trim only the adjoining yards. No hedges, pools or trees across the service lane.
  for (const id of block.lots) {
    const l = city.lots[id];
    if (l.rect.y0 >= bulb.y + bulb.radius + 1) continue;
    const margin = l.rect.y1 >= bulb.y - bulb.radius ? 12 : 5;
    l.courtYard = l.front === 3 ? { ...l.rect, x1: x - margin } : { ...l.rect, x0: x + margin };
  }
  city.trees = city.trees.filter(t => !((Math.abs(t.x - x) < 13 && t.y > y - 2 && t.y < bulb.y + 13) ||
    plans.some(p => p && (t.x - p.back) * p.sign > -1 && (x - t.x) * p.sign > 0 &&
      t.y >= p.lot.rect.y0 - 1 && t.y <= p.lot.rect.y1 + 1)));
  for (const plan of plans) {
    const { lot, b, place, sign, back, rear, room } = plan!;
    const cy = place.y - 3.1, end = back + sign * 8;
    const shell = rect(back, end, cy - 2.9, cy + 2.9);
    const drive = rect(end, x, cy - 2.9, cy + 2.9);
    const gate = { x: end, y: rear.y + 1 };
    const bay = city.parking.push({ x: back + sign * 4, y: cy, angle: sign > 0 ? Math.PI : 0,
      zone: lot.zone, lot: lot.id, garage: true }) - 1;
    const k = city.interiors.push(room) - 1;
    homes.push({ lot: lot.id, bay, room: k, shell, drive, gate, rear });
    for (const edge of [shell.y0, shell.y1]) wall(rect(back, end, edge - .12, edge + .12), 3, b.wall);
    // Low timber enclosure. A hinged gate shares the regular door simulation.
    const far = b.rect.y1 - .2;
    wall(rect(back, end, far - .08, far + .08), 1.15, '#976a46');
    for (const [a, b] of [[shell.y1, gate.y - .65], [gate.y + .65, far]])
      wall(rect(end - .08, end + .08, a, b), 1.15, '#976a46');
  }
}
