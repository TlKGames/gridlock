// Clockwise street loops allow a full-sized bus to serve the curb with right turns.
import { LANE_W, type City, type RoadNode, type Segment } from './cityTypes';
import type { Railway } from './railgen';

type Point = { x: number; y: number };
interface Stop extends Point { road: number; lane: Point; name: string }
export interface BusRoute { roads: number[]; path: Point[]; stops: Stop[]; station: number }
const cached = new WeakMap<City, BusRoute | null>();

export function feederRoute(city: City): BusRoute | null {
  if (cached.has(city)) return cached.get(city)!;
  const rail = city.railway;
  const route = rail?.strip ? findLoop(city, rail, false) ?? findLoop(city, rail, true) : null;
  cached.set(city, route);
  return route;
}

function findLoop(city: City, rail: Railway, flexible: boolean): BusRoute | null {
  let best: BusRoute | null = null, score = Infinity;
  const next = (n: RoadNode, axis: Segment['axis'], forward: boolean) => {
    for (const id of n.segs) {
      const s = city.segs[id];
      // On a diagonal, axis is only the dominant direction. Stop placement,
      // braking and boarding require horizontal curbs. Alleys have none.
      if (s.ux !== undefined || s.alley || s.bridge || s.trail) continue;
      if (s.axis === axis && (forward ? s.a : s.b) === n.id) return s;
    }
  };
  for (const start of city.nodes) {
    let east = start;
    const top: Segment[] = [];
    for (let i = 0; i < 6; i++) {
      const edge = next(east, 'h', true);
      if (!edge) break;
      top.push(edge); east = city.nodes[edge.b];
      if (east.x - start.x < (flexible ? 180 : 370)) continue;
      // Retain the one-block loop when it works. A river or cut through
      // town can leave the only continuous return street several blocks away.
      let south = east;
      const right: Segment[] = [];
      for (let j = 0; j < (flexible ? 4 : 1); j++) {
        const down = next(south, 'v', true);
        if (!down) break;
        right.push(down); south = city.nodes[down.b];
        let west = south;
        const bottom: Segment[] = [];
        while (west.x > start.x) {
          const s = next(west, 'h', false);
          if (!s) break;
          bottom.push(s); west = city.nodes[s.a];
        }
        if (west.x !== start.x) continue;
        const left: Segment[] = [];
        while (west.y > start.y) {
          const s = next(west, 'v', false);
          if (!s) break;
          left.push(s); west = city.nodes[s.a];
        }
        if (west.id !== start.id || (!flexible && left.length !== 1)) continue;
        const roads = [...top, ...right, ...bottom, ...left];
        const stops = roads.flatMap((s, k) => {
          // Space stops along the two long sides of the loop.
          if (s.axis !== 'h' || (k % 2 && s !== top.at(-1) && s !== bottom.at(-1))) return [];
          const x = (s.x0 + s.x1) / 2, side = k < top.length ? 1 : -1;
          return [{ road: s.id, x, y: s.y0 + side * (s.width / 2 + 1.2),
            lane: { x, y: s.y0 + side * (s.lanes - 0.5) * LANE_W }, name: '' }];
        });
        const far = Math.max(...stops.map(p => Math.min(...rail.stations.map(t =>
          Math.hypot(p.x - t.exits[0].x, p.y - t.exits[0].y)))));
        if (!flexible && far < 320) continue;
        for (const [station, st] of rail.stations.entries()) {
          const distances = stops.map(p => Math.min(...st.exits.map(e => Math.hypot(p.x - e.x, p.y - e.y))));
          const near = Math.min(...distances);
          if (!flexible && near > 150) continue;
          let cost = near + Math.abs(far - 530) * 0.12;
          if (flexible) cost += Math.max(0, near - 130) * 2 + (stops.length < 3 ? 100 : 0);
          if (cost >= score) continue;
          const outer = stops[distances.indexOf(Math.max(...distances))];
          if (!city.buildings.some(b => Math.hypot(b.rect.x0 - outer.x, b.rect.y0 - outer.y) < 95)) {
            if (!flexible) continue;
            cost += 50;
          }
          if (cost >= score) continue;
          score = cost;
          const path = roads.map((s, k) => city.nodes[k < top.length + right.length ? s.a : s.b]);
          best = { roads: roads.map(s => s.id), path, station,
            stops: stops.map((p, n) => ({ ...p, name: distances[n] === near ? st.name + ' transfer' : 'Feeder stop ' + (n + 1) })) };
        }
      }
    }
  }
  return best;
}
