import type { City } from './cityTypes';

type Point = { x: number; y: number };
export type Gate = Point & { dx: number; dy: number; half: number };
export interface StreetLoop {
  id: string;
  length: number;
  name: string;
  slots: (Point & { angle: number })[];
  gates: Gate[];
  prize: number;
}

// Stable keys survive filtering. A legacy request always means Four Avenues.
const routes = [
  { id: 'four', name: 'Four Avenues', bounds: [12, 16, 17, 20] },
  { id: 'west', name: 'West End', bounds: [0, 0, 6, 8] },
  { id: 'north', name: 'North Loop', bounds: [12, 0, 17, 8] },
  { id: 'east', name: 'East Crossing', bounds: [25, 8, 30, 16] },
  { id: 'south', name: 'South Circuit', bounds: [17, 27, 25, 33] },
];

export function streetLoops(city: City, universe: string): StreetLoop[] {
  if (universe !== 'bayhaven' || city.authored || !city.nodes?.length || !city.segs?.length) return [];
  return routes.flatMap(route => resolve(city, route) ?? []);
}

export function streetLoop(city: City, universe: string): StreetLoop | undefined {
  return streetLoops(city, universe).find(loop => loop.id === 'four');
}

function resolve(city: City, { id, name, bounds: [west, north, east, south] }: typeof routes[number]): StreetLoop | undefined {
  const corners = [[west, north], [east, north], [east, south], [west, south]];
  let meters = 0;
  const gates: Gate[] = [];
  const slots: StreetLoop['slots'] = [];
  for (let k = 0; k < corners.length; k++) {
    const [i, j] = corners[k], [u, v] = corners[(k + 1) % corners.length];
    const a = city.nodes.find(n => n.i === i && n.j === j);
    const b = city.nodes.find(n => n.i === u && n.j === v);
    if (!a || !b) return;
    const dx = Math.sign(u - i), dy = Math.sign(v - j);
    const length = (b.x - a.x) * dx + (b.y - a.y) * dy;
    if (length < 130) return;
    meters += length;
    let n = a;
    while (n !== b) {
      const link = n.segs.map(id => city.segs[id]).find(s => s && s.axis === (dx ? 'h' : 'v')
        && (dx + dy > 0 ? s.a : s.b) === n.id);
      if (!link || city.segs[link.id] !== link || link.parking || link.bridge || link.alley || link.trail || link.lanes < 2 || link.width < 15) return;
      const next = city.nodes[dx + dy > 0 ? link.b : link.a];
      if (!next || !next.segs.includes(link.id) || (next.x - n.x) * dx + (next.y - n.y) * dy <= 0 || (next.x - n.x) * dy !== (next.y - n.y) * dx) return;
      // Keep both rows and gate one clear of the next intersection, including its width.
      if (!k && !slots.length && next.x - n.x >= 65 + next.wv / 2 && n.wv / 2 <= 28 && b.x - n.x >= 130) {
        for (const back of [0, 9]) for (const side of [2, 5.8]) {
          slots.push({ x: n.x + 45 - back, y: n.y + side, angle: 0 });
        }
      }
      n = next;
    }
    const gate = (d: number) => ({ x: a.x + dx * d, y: a.y + dy * d, dx, dy, half: 7.8 });
    if (!slots.length) return;
    // A gate on either side of every turn. Finish back at the grid.
    gates.push(gate(k ? 30 : slots[0].x - a.x + 15), gate(length - 30));
  }
  gates.push({ ...gates[0], x: slots[0].x });
  return { id, name, length: meters, gates, slots, prize: 400 };
}

// Intersect the swept segment with the gate, in its forward direction only.
export function crossed(g: Gate, from: Point, to: Point): boolean {
  const x = from.x - g.x, y = from.y - g.y;
  const before = x * g.dx + y * g.dy, after = (to.x - g.x) * g.dx + (to.y - g.y) * g.dy;
  if (!(before < 0 && after >= 0)) return false;
  const t = -before / (after - before);
  return Math.abs((x + t * (to.x - from.x)) * g.dy - (y + t * (to.y - from.y)) * g.dx) <= g.half;
}
