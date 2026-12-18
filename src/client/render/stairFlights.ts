// The stairs of a stairwell (world/stairs.ts) as built: every floor's two flights, each tread a
// solid step with a pale nosing, the half-landings between them, a handrail up each side, and the
// shaft's walls above and below your floor, so looking up or down the well in first person you see
// the flights carry on rather than the sky or the street under the building. From above only what's
// at or below your floor's ceiling is drawn (the rest would hide your floor from the camera).
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import type { Interior } from '../../shared/world/interiors';
import { FLOOR_H, groundOf } from '../../shared/world/levels';
import { type Stairwell, stairwellOn } from '../../shared/world/stairs';
import { WORLD } from '../../shared/world/worldSpec';
import { onEyeLevel } from './eyeLevel';
import { Batch, lambert, UNIT } from './instancing';

const WALL_H = 2.8, T = 0.3, RAIL = 0.08, SOFFIT = 0.2, RAIL_H = 0.9;
const LOOK = WORLD.modern
  ? { tread: '#a39d92', nose: '#efebe2', land: '#9c968b', rail: '#4f5357' }
  : { tread: '#8e6e4c', nose: '#c9a77c', land: '#7e6244', rail: '#4a3624' };

/** A rect in a flight's frame: `a0..a1` up it from the foot line, `c0..c1` across from the wall
 *  between the flights (toward the flight down); on the map. */
function span(s: Stairwell, a0: number, a1: number, c0: number, c1: number): Rect {
  const { foot, dir, across } = s.flight;
  const xs: number[] = [], ys: number[] = [];
  for (const a of [a0, a1]) for (const c of [c0, c1]) {
    const g = groundOf(foot.x + dir.x * a + across.x * c, foot.y + dir.y * a + across.y * c);
    xs.push(g.x); ys.push(g.y);
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

/** How far across (from the wall between them) each flight's lane runs: [near edge, far edge]. */
function lanes(s: Stairwell): { u: [number, number]; w: [number, number] } {
  const { mid, across } = s.flight;
  const off = (r: Rect) => [r.x0, r.x1].flatMap((x) => [r.y0, r.y1].map((y) => (x - mid.x) * across.x + (y - mid.y) * across.y));
  const u = off(s.flight.u), w = off(s.flight.w);
  return { u: [Math.max(...u), Math.min(...u)], w: [Math.min(...w), Math.max(...w)] };
}

export class StairFlights {
  private group: THREE.Group | null = null;
  private above: THREE.Group | null = null;
  private key = '';
  private eyes = false;
  private railMat = new THREE.MeshLambertMaterial({ color: LOOK.rail });
  private railGeo = new THREE.CylinderGeometry(0.025, 0.025, 1, 6).rotateX(Math.PI / 2);

  constructor(private scene: THREE.Scene) {
    onEyeLevel((on) => { this.eyes = on; if (this.above) this.above.visible = on; });
  }

  /** The stairwell of the building you're in (null: none) seen from floor f. */
  update(i: Interior | null, f: number, wall: string, elevation=0): void {
    const key = i?.stairs ? `${i.building}:${f}` : '';
    if (key === this.key) return;
    this.key = key;
    if (this.group) {
      this.scene.remove(this.group);
      this.group.traverse((o) => { if (o instanceof THREE.InstancedMesh) { o.dispose(); (o.material as THREE.Material).dispose(); } });
      this.group = this.above = null;
    }
    if (i?.stairs) this.build(i, f, wall, elevation);
  }

  private build(i: Interior, f: number, wall: string, elevation:number): void {
    const group = new THREE.Group(), above = new THREE.Group();
    group.position.y=elevation;
    group.add(above);
    above.visible = this.eyes;
    const low = new Batch(UNIT.box(), lambert()), high = new Batch(UNIT.box(), lambert());
    // Below your floor's ceiling, or above it (shown at eye level only).
    const put = (r: Rect, y0: number, y1: number, color: string) => {
      const top = f * FLOOR_H + WALL_H;
      const add = (b: Batch, a: number, z: number) => { if (z - a > 0.004) b.add((r.x0 + r.x1) / 2, a, (r.y0 + r.y1) / 2, r.x1 - r.x0, z - a, r.y1 - r.y0, color); };
      add(low, y0, Math.min(y1, top));
      add(high, Math.max(y0, top), y1);
    };
    const n = i.floors.length;
    for (let g = 0; g <= n; g++) {
      const s = stairwellOn(i, g);
      if (!s) continue;
      const fl = s.flight, B = g * FLOOR_H, L = lanes(s);
      const flight = (lane: [number, number], dirn: 1 | -1) => {
        for (let k = 1; k <= fl.steps; k++) {
          const a0 = (k - 1) * fl.going, a1 = k === fl.steps ? fl.depth : k * fl.going;
          const top = B + dirn * k * fl.rise;
          put(span(s, a0, a1, lane[0], lane[1]), Math.max(dirn > 0 ? B : -Infinity, top - fl.rise - SOFFIT), top, k === fl.steps ? LOOK.land : LOOK.tread);
          if (k < fl.steps) put(span(s, a0, a0 + 0.05, lane[0], lane[1]), top, top + 0.006, LOOK.nose);
        }
        // A handrail up each side, at hand height over the line of the nosings.
        for (const c of [lane[0] + Math.sign(lane[1] - lane[0]) * 0.07, lane[1] - Math.sign(lane[1] - lane[0]) * 0.07]) {
          const y0 = B + dirn * fl.rise * 0.5 + RAIL_H, y1 = B + dirn * (fl.steps - 0.5) * fl.rise + RAIL_H;
          // Pickets on the open side, with the last post before the turn.
          if (Math.abs(c)<.25) for(let j=0;j<fl.steps;j++){
            const a=Math.min(fl.run-.025,j*fl.going+.025);
            const bottom=B+dirn*(j+1)*fl.rise;
            put(span(s,a-.021,a+.021,c-.021,c+.021),bottom-.03,y0+(y1-y0)*a/fl.run,LOOK.rail);
          }
          this.rail(Math.min(y0, y1) > f * FLOOR_H + WALL_H ? above : group, s, c, y0, fl.run, y1);
        }
      };
      if (!s.capped) flight(L.u, 1);
      if (s.down) flight(L.w, -1);
      // Between the halves of the half-landing above, behind the end of the wall between the flights.
      if (fl.turn && g < n) put(span(s, fl.run, fl.depth, -RAIL, RAIL), B + FLOOR_H / 2 - SOFFIT, B + FLOOR_H / 2, LOOK.land);
      // Off your floor: its landing, the wall between the flights and the shaft's walls round it.
      const lo = g === f ? B + WALL_H : B, hi = B + FLOOR_H;
      if (g !== f) put(groundRect(fl.land), B - 0.25, B + 0.02, LOOK.land);
      // A recessed linear fixture above each landing and a contrasting
      // stripe along its edge make the next flight easy to read.
      put(span(s,-.86,-.64,-.57,.57), B+WALL_H-.055,B+WALL_H,'#fff4cf');
      put(span(s,-.105,-.055,L.u[1],L.w[1]),B+.052,B+.059,'#cea564');
      for (const w of ring(groundRect(s.rect))) put(w, lo, hi, wall);
    }
    // A lid over the top of the shaft (the roof's flight carries on up to the roof door).
    const top = stairwellOn(i, n), out = !!top?.roof && !top.capped;
    if (top) put(groundRect(top.rect, T), n * FLOOR_H + FLOOR_H * (out ? 2 : 1), n * FLOOR_H + FLOOR_H * (out ? 2 : 1) + 0.2, wall);
    if (out) for (const w of ring(groundRect(top.rect))) put(w, n * FLOOR_H + FLOOR_H, n * FLOOR_H + 2 * FLOOR_H, wall);
    low.build(group);
    high.build(above);
    this.scene.add(group);
    this.group = group;
    this.above = above;
  }

  /** A sloped handrail `c` across from the wall between the flights, from the foot (height y0) to
   *  `run` up the flight (height y1). */
  private rail(group: THREE.Group, s: Stairwell, c: number, y0: number, run: number, y1: number): void {
    const { foot, dir, across } = s.flight;
    const a = groundOf(foot.x + across.x * c, foot.y + across.y * c), b = groundOf(foot.x + dir.x * run + across.x * c, foot.y + dir.y * run + across.y * c);
    const p0 = new THREE.Vector3(a.x, y0, a.y), p1 = new THREE.Vector3(b.x, y1, b.y);
    const m = new THREE.Mesh(this.railGeo, this.railMat);
    m.position.copy(p0).add(p1).multiplyScalar(0.5);
    m.scale.set(1, 1, p0.distanceTo(p1));
    m.lookAt(p1);
    group.add(m);
  }
}

/** A floor's slab round the well its flight down goes down into (upper floors). */
export function holed(r: Rect, s: Stairwell | undefined): Rect[] {
  if (!s?.down) return [r];
  const h = groundRect(s.flight.w);
  return [
    { ...r, y1: h.y0 }, { ...r, y0: h.y1 },
    { x0: r.x0, x1: h.x0, y0: h.y0, y1: h.y1 }, { x0: h.x1, x1: r.x1, y0: h.y0, y1: h.y1 },
  ].filter((q) => q.x1 - q.x0 > 0.01 && q.y1 - q.y0 > 0.01);
}

/** A ground floor's ceiling round its stairwell's flights (the well goes up through it). */
export function ceilingHole(i: Interior): Rect | null {
  const s = i.stairs;
  return s ? groundRect({ x0: Math.min(s.flight.u.x0, s.flight.w.x0), y0: Math.min(s.flight.u.y0, s.flight.w.y0), x1: Math.max(s.flight.u.x1, s.flight.w.x1), y1: Math.max(s.flight.u.y1, s.flight.w.y1) }) : null;
}

/** A strip rect back over the map, grown by m. */
function groundRect(r: Rect, m = 0): Rect {
  const a = groundOf(r.x0, r.y0), b = groundOf(r.x1, r.y1);
  return { x0: a.x - m, y0: a.y - m, x1: b.x + m, y1: b.y + m };
}

/** The four walls round a rect, T thick. */
function ring(r: Rect): Rect[] {
  return [
    { x0: r.x0 - T, x1: r.x1 + T, y0: r.y0 - T, y1: r.y0 }, { x0: r.x0 - T, x1: r.x1 + T, y0: r.y1, y1: r.y1 + T },
    { x0: r.x0 - T, x1: r.x0, y0: r.y0, y1: r.y1 }, { x0: r.x1, x1: r.x1 + T, y0: r.y0, y1: r.y1 },
  ];
}
