import type { City } from './cityTypes';

type Point = { x: number; y: number };
export type Gate = Point & { dx: number; dy: number; half: number };
export interface StreetLoop {
  name: string;
  slots: (Point & { angle: number })[];
  gates: Gate[];
  prize: number;
}

// Bayhaven's four avenues, clockwise. Resolve against the actual graph, including
// intermediate junctions. A missing link disables just this event.
export function streetLoop(city: City, universe: string): StreetLoop | undefined {
  if (universe !== 'bayhaven' || city.authored || !city.nodes?.length || !city.segs?.length) return;
  const corners = [[12, 16], [17, 16], [17, 20], [12, 20]];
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
    let n = a;
    while (n !== b) {
      const link = n.segs.map(id => city.segs[id]).find(s => s && s.axis === (dx ? 'h' : 'v')
        && (dx + dy > 0 ? s.a : s.b) === n.id);
      if (!link || link.bridge || link.alley || link.trail || link.lanes < 2 || link.width < 15) return;
      const next = city.nodes[dx + dy > 0 ? link.b : link.a];
      if (!next || (next.x - n.x) * dx + (next.y - n.y) * dy <= 0 || (next.x - n.x) * dy !== (next.y - n.y) * dx) return;
      if (!k && n === a && next.x - a.x < 65) return;
      n = next;
    }
    const gate = (d: number) => ({ x: a.x + dx * d, y: a.y + dy * d, dx, dy, half: 7.8 });
    if (!k) {
      for (const back of [0, 9]) for (const side of [2, 5.8]) slots.push({ x: a.x + 45 - back, y: a.y + side, angle: 0 });
    }
    // A gate on either side of every turn. Finish back at the grid.
    gates.push(gate(k ? 30 : 60), gate(length - 30));
  }
  gates.push({ ...gates[0], x: slots[0].x });
  return { name: 'Four Avenues', gates, slots, prize: 400 };
}

// Intersect the swept segment with the gate, in its forward direction only.
export function crossed(g: Gate, from: Point, to: Point): boolean {
  const x = from.x - g.x, y = from.y - g.y;
  const before = x * g.dx + y * g.dy, after = (to.x - g.x) * g.dx + (to.y - g.y) * g.dy;
  if (!(before < 0 && after >= 0)) return false;
  const t = -before / (after - before);
  return Math.abs((x + t * (to.x - from.x)) * g.dy - (y + t * (to.y - from.y)) * g.dx) <= g.half;
}
