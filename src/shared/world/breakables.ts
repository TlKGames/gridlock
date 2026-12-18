import { stopDistance } from './roadSurface';
import {reliefOf} from './districtRelief';
// Street furniture vehicles can knock over (packs/streetProps.ts): where the city puts it, a grid to
// find it near a point, and what a vehicle does when it meets one. Worked out from the city alone, so
// the server, the client's prediction and the drawing agree. Fast enough, a vehicle knocks it flat
// and loses a little speed; slower, it's in the way like a wall. Shared physics: pure.
import { STREET_PROPS, ZONES } from '../packs';
import { CityMap } from './city';
import { CurbFurniture } from './curbFurniture';
import { WORLD } from './worldSpec';
import { hasStopSign } from './traffic';
import { Rng } from '../rng';
import type { Body } from '../sim/physics';
import { type City, type Dir, LANE_W, PARK_W, type RoadNode } from './cityTypes';
import { alleySides } from './alleys';
import { alleyProps } from './alleyProps';
import { obbVsCircle } from './collision';

/** One piece of street furniture: its kind (STREET_PROPS index), spot, and the way over the road
 *  (a lamp's arm reaches out that way). A traffic light also has its arm's `reach` (m) and
 *  `signal`: its index in Breakables.signals (the live lights drawn over its head). */
export interface StreetProp { kind: number; x: number; y: number; ox: number; oy: number; reach?: number; signal?: number }

/** Every traffic light at a lit junction: one per approach, in a fixed order. `lanes`: how far out
 *  along the arm each approaching lane's middle is (m), the renderer hanging a head over each;
 *  `head` is the one furthest out. */
function initialSignals(city: City): { x: number; y: number; rx: number; ry: number; reach: number; lanes: number[]; head: { x: number; y: number }; node: RoadNode; axis: 'h' | 'v' }[] {
  const out: ReturnType<typeof initialSignals> = [];
  for (const n of city.nodes) {
    if (!n.lights) continue;
    for (const si of n.segs) {
      const s = city.segs[si];
      // Traffic on this segment approaching the node travels toward it.
      const toward = s.a === n.id ? -1 : 1;
      const hx = s.axis === 'h' ? toward : 0, hy = s.axis === 'v' ? toward : 0;
      const rx = -hy, ry = hx;
      // Across the junction, on the right: the post stands at the far corner and the head hangs over
      // the approaching lanes, ahead of the driver as they come up to it (as American signals do),
      // not behind their stop line. One post to a corner still.
      const across = (s.axis === 'h' ? n.wv : n.wh) / 2 + 0.8;
      const x = n.x + hx * across + rx * (s.width / 2 + 0.5), y = n.y + hy * across + ry * (s.width / 2 + 0.5);
      // The lanes hug the road's middle (a median between them on an arterial), a parking lane
      // between them and the curb: the arm reaches just past the innermost lane's head.
      const mid = Math.max(0, s.width / 2 - s.lanes * LANE_W - (s.parking ? PARK_W : 0));
      const lanes = Array.from({ length: s.lanes }, (_, j) => s.width / 2 + 0.5 - mid - (j + 0.5) * LANE_W);
      const far = lanes[0] ?? 0, reach = far + 0.45;
      out.push({ x, y, rx, ry, reach, lanes, head: { x: x - rx * far, y: y - ry * far }, node: n, axis: s.axis });
    }
  }
  return out;
}

const CELL = 16;

// Wall-mounted lights have no post at street level. Other parts use
// the same base heights as the fallback meshes in StreetPropsView.
const propTops = STREET_PROPS.map(s=>Math.max(0,...s.parts.map(p=>(p.y??0)+p.h)));

export class Breakables {
  readonly list: StreetProp[] = [];
  private cells = new Map<number, number[]>();

  /** One layout for collision, live heads, street names and holiday decorations. */
  readonly signals: ReturnType<typeof initialSignals>;
  readonly towSigns: ReturnType<CurbFurniture['towSigns']>;

  constructor(city: City) {
    this.signals = STREET_PROPS.some(s => s.along === 'signal') ? initialSignals(city) : [];
    STREET_PROPS.forEach((spec, kind) => {
      if (spec.along === 'road') this.alongRoads(city, kind, spec.every ?? 34);
      if (spec.along === 'signal') {
        this.signals.forEach((s, k) => this.list.push({ kind, x: s.x, y: s.y, ox: -s.rx, oy: -s.ry, reach: s.reach, signal: k }));
      }
    });
    this.onKerbs(city);
    // Append signs so fallen furniture in existing saves keeps its index.
    const kind = STREET_PROPS.findIndex(s => s.along === 'stop');
    if (kind >= 0) for (const node of city.nodes) for (const id of node.segs) {
      const road = city.segs[id];
      // A back alley yields at its mouth (world/alleys.ts) with no sign, as alleys do.
      if (road.alley || !hasStopSign(node, road.axis)) continue;
      const dir = road.b === node.id ? 1 : -1;
      const hx = dir*(road.ux??(road.axis==='h'?1:0)), hy = dir*(road.uy??(road.axis==='v'?1:0));
      const back = (stopDistance(city,road,node)??((hx ? node.wv : node.wh) / 2 + .5)) + 1, right = road.width / 2 + 0.65;
      this.list.push({kind, x: node.x - hx * back - hy * right, y: node.y - hy * back + hx * right, ox: -hx, oy: -hy});
    }
    // Trash cans, dumpsters and the bulb over the door, down the back alleys.
    this.list.push(...alleyProps(city));
    this.towSigns = [];
    if (WORLD.modern) {
      const curb = new CurbFurniture(new CityMap(city));
      for (const p of this.list) {
        const along = STREET_PROPS[p.kind].along;
        if (along === 'signal' || along === 'stop' || along === 'alley') curb.reserve(p.x,p.y);
      }
      for (const p of this.list) {
        const along = STREET_PROPS[p.kind].along;
        if (along !== 'road' && along !== 'kerb') continue;
        // Preserve prop indices for saved knockdowns. Slide along the curb
        // when the original position conflicts with a pole or driveway.
        for (let step = 0; step <= 32; step++) {
          const shift = (step%2 ? -1 : 1)*Math.ceil(step/2);
          const x = p.x + shift*p.oy, y = p.y - shift*p.ox;
          if (!curb.available(x,y)) continue;
          p.x = x; p.y = y;
          break;
        }
        curb.reserve(p.x,p.y);
      }
      this.towSigns = curb.towSigns();
      // Work after normal allocation so old prop indices and unrelated placements stay put.
      // towSigns() has already reserved its own positions.
      for (const p of this.list) {
        if (p.signal !== undefined) {
          const s = this.signals[p.signal];
          // Concrete footing (signalPole.ts). Move out along the mast axis only, extending
          // the arm by the same amount so every head stays over its original lane.
          if (!curb.overlapsDrive(p.x, p.y, 0.28)) continue;
          const shift = curb.besideDrive(p, s.rx, s.ry, 0.28, 12, false);
          if (!shift) continue;
          s.x += s.rx * shift; s.y += s.ry * shift;
          s.reach += shift;
          s.lanes = s.lanes.map(d => d + shift);
          p.x = s.x; p.y = s.y; p.reach = s.reach;
        } else if (STREET_PROPS[p.kind].id === 'hydrant' && curb.overlapsDrive(p.x, p.y, 0.3)) {
          // Include the nozzle and cap (art/street.py). Wide tow yards can exceed the
          // usual 16 m curb search on one side and have a stop sign on the other.
          const shift = curb.besideDrive(p, p.oy, -p.ox, 0.3, 32, true);
          p.x += shift * p.oy; p.y -= shift * p.ox;
        }
      }
    }
    const field=reliefOf(city);
    this.list.forEach((p, i) => {
      const moved=field?.transform(p.x,p.y);
      if(moved){p.x=moved.x;p.y=moved.y;}
      const k = this.key(Math.floor(p.x / CELL), Math.floor(p.y / CELL));
      const arr = this.cells.get(k);
      if (arr) arr.push(i); else this.cells.set(k, [i]);
    });
  }

  private key(i: number, j: number): number { return j * 4096 + i; }

  /** Lamp-post style: down every road (not bridges), alternating sides, arms out over the road. */
  private alongRoads(city: City, kind: number, every: number): void {
    for (const s of city.segs) {
      // Nothing down a trail through open country, on a bridge, or down a back alley (its own lights:
      // world/alleys.ts).
      if (s.ux!==undefined || s.bridge || s.trail || s.alley) continue;
      const len = s.axis === 'h' ? s.x1 - s.x0 : s.y1 - s.y0;
      const side = s.width / 2 + 0.6;
      for (let p = 16; p < len - 10; p += every) {
        const flip = Math.floor(p / every) % 2 ? 1 : -1;
        const x = s.axis === 'h' ? s.x0 + p : s.x0 + side * flip;
        const y = s.axis === 'h' ? s.y0 + side * flip : s.y0 + p;
        this.list.push({ kind, x, y, ox: s.axis === 'v' ? -flip : 0, oy: s.axis === 'h' ? -flip : 0 });
      }
    }
  }

  /** Hydrants, trash cans and boxes on the curbs of each block (not parks or compounds). */
  private onKerbs(city: City): void {
    const rng = new Rng(city.seed ^ 0xb11d);
    const kerb = STREET_PROPS.map((s, kind) => ({ s, kind })).filter(({ s }) => s.along === 'kerb');
    for (const b of city.blocks) {
      const z = ZONES[b.zone];
      if (z.layout === 'park' || z.layout === 'compound' || z.layout === 'wild') continue;
      const r = b.rect, alleys = alleySides(city, b);
      for (const { s, kind } of kerb) {
        if (s.busyOnly && !z.busy) continue;
        const [lo, hi] = s.perBlock ?? [0, 1];
        for (let n = rng.int(lo, hi); n > 0; n--) {
          const side = Math.floor(rng.next() * 4), t = rng.range(0.15, 0.85), inset = s.radius + 0.4;
          // On the sidewalk: not along a back alley, which has none.
          if (alleys.has(side as Dir)) continue;
          const x = side === 1 ? r.x1 - inset : side === 3 ? r.x0 + inset : r.x0 + (r.x1 - r.x0) * t;
          const y = side === 0 ? r.y0 + inset : side === 2 ? r.y1 - inset : r.y0 + (r.y1 - r.y0) * t;
          this.list.push({ kind, x, y, ox: side === 1 ? 1 : side === 3 ? -1 : 0, oy: side === 0 ? -1 : side === 2 ? 1 : 0 });
        }
      }
    }
  }

  /** Calls `fn` with the index of every prop within `r` of (x, y). */
  near(x: number, y: number, r: number, fn: (i: number) => void): void {
    const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL), j0 = Math.floor((y - r) / CELL), j1 = Math.floor((y + r) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (const k of this.cells.get(this.key(i, j)) ?? []) fn(k);
  }

  /** A vehicle (half length and width) meets the standing props it's touching: fast enough, each is
   *  knocked flat (`knock` is told, with the way it was hit) and the vehicle keeps `slow` of its
   *  speed; slower, the prop stops it like a wall. */
  /** `block`: a slow vehicle is stopped by a prop (players' cars); without it (traffic cutting a
   *  corner), it only knocks things over when it's fast enough, and is never held up by one. */
  /** `blocked`: told when a prop stops the vehicle, with the speed it went into it (m/s). */
  meet(b: Body, hl: number, hw: number, standing: (i: number) => boolean, knock: (i: number, angle: number) => void, block = true,
    blocked?: (i: number, into: number) => void): void {
    // A vehicle standing still is left where it is (parked against a hydrant, say).
    if (Math.abs(b.vx) + Math.abs(b.vy) < 0.3) return;
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    this.near(b.x, b.y, hl + 1, (i) => {
      if (!standing(i)) return;
      const p = this.list[i], spec = STREET_PROPS[p.kind];
      if (spec.onWall || b.alt>=propTops[p.kind]) return;
      const h = obbVsCircle(b.x, b.y, c, s, hl, hw, { x: p.x, y: p.y, r: spec.radius });
      if (!h) return;
      const speed = Math.hypot(b.vx, b.vy);
      if (speed >= spec.knockSpeed) {
        knock(i, Math.atan2(b.vy, b.vx));
        b.vx *= spec.slow; b.vy *= spec.slow;
        return;
      }
      // Too slow to knock it down: it's in the way.
      if (!block) return;
      b.x += h.nx * h.depth; b.y += h.ny * h.depth;
      const vn = b.vx * h.nx + b.vy * h.ny;
      if (vn < 0) { b.vx -= vn * h.nx; b.vy -= vn * h.ny; blocked?.(i, -vn); }
    });
  }
}

/** Standalone lookup. Renderers with a furniture layout share its resolved signals. */
export function signalPosts(city: City) { return new Breakables(city).signals; }
