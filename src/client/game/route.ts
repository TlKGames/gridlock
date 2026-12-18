import {closedRoad} from '../../shared/world/flood';
import {reliefOf} from '../../shared/world/districtRelief';
import { Heap } from '../../shared/heap';
// Waypoint routing: A* over the city's road graph. You join the network at the nearest point on
// a road and leave it at the road nearest the waypoint, so the line follows streets end to end.
import type { City, Segment } from '../../shared/world/cityTypes';

export interface Pt { x: number; y: number }

export class Router {
  private adj: { to: number; cost: number; seg: number }[][];

  constructor(private city: City) {
    this.adj = city.nodes.map(() => []);
    for (const s of city.segs) {
      const a = city.nodes[s.a], b = city.nodes[s.b];
      const cost = Math.hypot(a.x - b.x, a.y - b.y);
      this.adj[s.a].push({ to: s.b, cost, seg: s.id });
      this.adj[s.b].push({ to: s.a, cost, seg: s.id });
    }
  }

  /** Nearest point on any street's center line (you join and leave the route on the street). */
  private snap(x: number, y: number): { seg: Segment; p: Pt } {
    const plan=reliefOf(this.city)?.transform(x,y,true);
    if(plan)({x,y}=plan);
    let best = this.city.segs[0], bp: Pt = { x, y }, bd = Infinity;
    for (const s of this.city.segs) {
      const t=s.ux===undefined?0:Math.max(0,Math.min(Math.hypot(s.x1-s.x0,s.y1-s.y0),(x-s.x0)*s.ux+(y-s.y0)*s.uy!));
      const px = s.ux!==undefined?s.x0+s.ux*t:Math.max(Math.min(s.x0, s.x1), Math.min(Math.max(s.x0, s.x1), x));
      const py = s.uy!==undefined?s.y0+s.uy*t:Math.max(Math.min(s.y0, s.y1), Math.min(Math.max(s.y0, s.y1), y));
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < bd || (d === bd && closedRoad(this.city,best) && !closedRoad(this.city,s))) { bd = d; best = s; bp = { x: px, y: py }; }
    }
    return { seg: best, p: bp };
  }

  /** Road route from → to as a polyline (empty if no route). */
  route(from: Pt, to: Pt): Pt[] {
    const nodes = this.city.nodes;
    const s = this.snap(from.x, from.y), e = this.snap(to.x, to.y);
    if (closedRoad(this.city,s.seg) || closedRoad(this.city,e.seg))return [];
    if (s.seg.id === e.seg.id) return this.trace(from,[s.p,e.p],to);
    const goal = new Map<number, number>([[e.seg.a, dist(nodes[e.seg.a], e.p)], [e.seg.b, dist(nodes[e.seg.b], e.p)]]);
    const g = new Map<number, number>();
    const prev = new Map<number, number>();
    const open = new Heap();
    for (const n of [s.seg.a, s.seg.b]) {
      const c = dist(nodes[n], s.p);
      g.set(n, c);
      prev.set(n, -1);
      open.push(n, c + dist(nodes[n], e.p));
    }
    let end = -1, endCost = Infinity;
    while (open.size) {
      const [n, f] = open.pop();
      if (f >= endCost) break;
      const gn = g.get(n)!;
      const tail = goal.get(n);
      if (tail !== undefined && gn + tail < endCost) { endCost = gn + tail; end = n; }
      for (const { to: m, cost, seg } of this.adj[n]) {
        if (closedRoad(this.city,this.city.segs[seg])) continue;
        const c = gn + cost;
        if (c >= (g.get(m) ?? Infinity)) continue;
        g.set(m, c);
        prev.set(m, n);
        open.push(m, c + dist(nodes[m], e.p));
      }
    }
    if (end < 0) return [];
    const path: Pt[] = [];
    for (let n = end; n >= 0; n = prev.get(n)!) path.push({ x: nodes[n].x, y: nodes[n].y });
    return this.trace(from,[s.p,...path.reverse(),e.p],to);
  }

  private trace(from:Pt,path:Pt[],to:Pt){
    const field=reliefOf(this.city);
    if(!field?.bends.size)return [from,...path,to];
    const result=[from];
    for(let i=0;i<path.length;i++){
      const a=path[i],b=path[i+1];
      result.push(field.transform(a.x,a.y)??a);
      if(!b)break;
      const steps=Math.ceil(dist(a,b)/3);
      for(let j=1;j<steps;j++){
        const p=field.transform(a.x+(b.x-a.x)*j/steps,a.y+(b.y-a.y)*j/steps);
        if(p)result.push(p);
      }
    }
    return [...result,to];
  }
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
