import { type FireEscape } from '../../shared/world/fireEscapes';
// Flat roofs in a modern town, as the overhead camera sees them most: parapets with a coping cap,
// stair housings (overhanging slab, a door, a lamp, a vent), AC units with fans and ducts back to the
// housing, paver walkways from the door to the plant, water tanks with hoops and a lid, skylights,
// hatches, drains, vents, dishes, membrane patches, now and then a terrace; industrial roofs get
// framed skylight strips and turbine vents. Flat, small pieces go in the `flat` batch (no shadows).
import type { Rect } from '../../shared/math';
import type { Rng } from '../../shared/rng';
import type { Building } from '../../shared/world/cityTypes';
import { KIND, type Mass } from '../../shared/world/massing';
import type { RoofDoor } from '../../shared/world/roofDoors';
import type { TrimLevels } from './buildingTrim';
import type { DetailBatches, Housing } from './buildingDetail';

const W = (r: Rect) => r.x1 - r.x0;
const D = (r: Rect) => r.y1 - r.y0;
const cx = (r: Rect) => (r.x0 + r.x1) / 2;
const cy = (r: Rect) => (r.y0 + r.y1) / 2;
const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });
export const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${((ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
};

const STEEL = '#5d6268', DARK = '#2b2e31', PAVER = '#b7b3a9', TANK = '#7a5a3f';

/** Places non-overlapping rooftop items on a roof rectangle. */
class RoofPlanner {
  private used: Rect[] = [];
  constructor(private roof: Rect, private rng: Rng) {}
  /** Keeps a spot clear of anything placed after. */
  reserve(r: Rect): void { this.used.push(r); }
  place(w: number, d: number, edge = 1.2): Rect | null {
    const r = inset(this.roof, edge);
    if (W(r) < w || D(r) < d) return null;
    for (let k = 0; k < 10; k++) {
      const x = this.rng.range(r.x0, r.x1 - w), y = this.rng.range(r.y0, r.y1 - d);
      const c = { x0: x, y0: y, x1: x + w, y1: y + d };
      if (this.used.some((u) => c.x0 < u.x1 + 0.6 && c.x1 > u.x0 - 0.6 && c.y0 < u.y1 + 0.6 && c.y1 > u.y0 - 0.6)) continue;
      this.used.push(c);
      return c;
    }
    return null;
  }
}

/** The mass a roof door's housing stands on, of a building's. */
export const doorMass = (d: RoofDoor, masses: Mass[]): Mass | undefined =>
  masses.find((m) => m.h === d.h && d.house.x0 >= m.r.x0 && d.house.x1 <= m.r.x1 && d.house.y0 >= m.r.y0 && d.house.y1 <= m.r.y1);

/** A real roof door's stair housing (world/roofDoors.ts: the server's walls and doorway), on mass m.
 *  Returns the spot just outside its door. */
export function doorHousing(d: RoofDoor, m: Mass, out: DetailBatches, housings: Housing[], far?: DetailBatches): { x: number; z: number } {
  housings.push({ r: d.house, y: d.h, h: d.tall });
  return housing(d.house, d.h, d.tall, m, out, far, d);
}

/** Every mass's roof: returns the stair and elevator housings (graffiti spots). `exit`: the building's
 *  roof door, whose housing stands where its stairs come up instead of a made-up one. */
export function rooftops(b: Building, masses: Mass[], rng: Rng, { near: out, far }: TrimLevels, housings: Housing[], exit?: RoofDoor, ladder?:FireEscape): void {
  for (const m of masses) parapet(m, out, far,ladder);
  const top = masses.reduce((a, c) => (c.h > a.h ? c : a));
  const exitOn = exit ? doorMass(exit, masses) : undefined;
  for (const m of masses) {
    const plan = new RoofPlanner(m.r, rng);
    const real = m === exitOn ? exit : undefined;
    if(real&&ladder){
      const {x,y}=ladder.top;
      plan.reserve({x0:x-.8,x1:x+.8,y0:y-.8,y1:y+.8});
    }
    // Nothing on the roof in the housing's way or in front of its door.
    if (real) plan.reserve({ x0: Math.min(real.house.x0, real.step.x - 0.8), y0: Math.min(real.house.y0, real.step.y - 0.8), x1: Math.max(real.house.x1, real.step.x + 0.8), y1: Math.max(real.house.y1, real.step.y + 0.8) });
    if (m.kind === KIND.metal) {
      if (real) doorHousing(real, m, out, housings, far);
      industrial(m, plan, rng, out, far);
      continue;
    }
    const y = m.h, area = W(m.r) * D(m.r);
    patches(m, rng, out);
    // The stair (a tower: the elevator's motor room too), its door looking into the roof.
    let door: { x: number; z: number } | null = null;
    const tower = m === top && b.kind === 'tower';
    if (real) door = doorHousing(real, m, out, housings, far);
    else if (tower) {
      const [hw, hd, hh] = [5, 6, 3.5];
      const sw = plan.place(hw, hd);
      if (sw) { door = housing(sw, y, hh, m, out, far); housings.push({ r: sw, y, h: hh }); }
    }
    if (tower) {
      if (rng.chance(0.3) && W(m.r) > 22 && D(m.r) > 22) { helipad(m, out); helipad(m, far); }
      else if (rng.chance(0.5)) mast(cx(m.r) + rng.range(-3, 3), y, cy(m.r) + rng.range(-3, 3), rng, out, far);
    }
    const plant: { x: number; z: number }[] = [];
    if (y >= 12 && area >= 180 && b.windows < 0.9 && rng.chance(0.35)) {
      const t = plan.place(3.4, 3.4);
      if (t) { waterTank(cx(t), y, cy(t), out, far); plant.push({ x: cx(t), z: cy(t) }); }
    }
    const acs = Math.max(1, Math.min(7, Math.floor(area / 220)));
    for (let k = 0; k < acs; k++) {
      const p = plan.place(1.8, 2.6);
      if (!p) break;
      acUnit(p, y, rng, out, far);
      plant.push({ x: cx(p), z: cy(p) });
      if (door && k < 3) duct(p, y, door, out);
    }
    // Paver walkways from the door to the plant, the way roofers lay them.
    if (door) for (const to of plant) walkway(door, to, y, out);
    for (let k = 0; k < Math.min(6, Math.floor(area / 160)); k++) {
      const p = plan.place(0.6, 0.6);
      if (p) ventPipe(cx(p), y, cy(p), rng, out);
    }
    for (let k = 0; k < (area > 250 ? rng.int(0, 2) : 0); k++) {
      const p = plan.place(1.6, 1.6);
      if (p) skylight(p, y, out);
    }
    if (rng.chance(0.5)) { const p = plan.place(1, 1); if (p) hatch(p, y, out); }
    if (rng.chance(0.3)) { const p = plan.place(1.2, 1.2); if (p) dish(cx(p), y, cy(p), rng, out); }
    if (rng.chance(0.18) && area > 300) { const p = plan.place(Math.min(10, W(m.r) * 0.4), Math.min(6, D(m.r) * 0.4)); if (p) solar(p, y, out); }
    if (!tower && b.h < 20 && area > 160 && rng.chance(0.15)) { const p = plan.place(6, 4.5); if (p) terrace(p, y, rng, out); }
    drains(m, out);
  }
}

function parapet(m: Mass, out: DetailBatches, far: DetailBatches,ladder?:FireEscape): void {
  const r = m.r, t = 0.35, h = m.kind === KIND.metal ? 0.5 : 1.0;
  const c = shade(m.wall, 0.92), cap = shade(m.wall, 1.18);
  for (const [x, z, w, d] of [[cx(r), r.y0 + t / 2, W(r), t], [cx(r), r.y1 - t / 2, W(r), t], [r.x0 + t / 2, cy(r), t, D(r) - 2 * t], [r.x1 - t / 2, cy(r), t, D(r) - 2 * t]]) {
    const run=(x:number,z:number,w:number,d:number)=>{
      out.box.add(x, m.h, z, w, h, d, c);
      far.box.add(x, m.h, z, w, h + 0.07, d, c);
      // Coping: a lighter cap a touch wider than the wall.
      out.flat.add(x, m.h + h, z, w + (w > d ? 0.08 : 0.12), 0.07, d + (d > w ? 0.08 : 0.12), cap);
    };
    // A break in both levels of detail at the actual dismount.
    const alongX=w>d;
    if(ladder&&m.h===ladder.h&&Math.abs(alongX?ladder.at.y-z:ladder.at.x-x)<t){
      const center=alongX?x:z,half=(alongX?w:d)/2,at=alongX?ladder.at.x:ladder.at.y;
      for(const [a,b] of [[center-half,Math.min(center+half,at-.55)],[Math.max(center-half,at+.55),center+half]]){
        if(b-a>.01)run(alongX?(a+b)/2:x,alongX?z:(a+b)/2,alongX?b-a:w,alongX?d:b-a);
      }
    }else run(x,z,w,d);
  }
}

/** Darker patches where the membrane's been repaired. */
function patches(m: Mass, rng: Rng, out: DetailBatches): void {
  const r = inset(m.r, 1.5);
  if (W(r) < 4 || D(r) < 4) return;
  for (let k = rng.int(0, 3); k > 0; k--) {
    const w = rng.range(1.5, 4), d = rng.range(1.2, 3);
    out.flat.add(rng.range(r.x0 + w / 2, r.x1 - w / 2), m.h + 0.015, rng.range(r.y0 + d / 2, r.y1 - d / 2), w, 0.01, d, shade(m.roof, rng.range(0.7, 0.85)));
  }
}

/** A stair housing: walls, an overhanging roof slab, a door on the side facing the roof's middle,
 *  a lamp over it, a vent on top. Returns the spot just outside the door. */
function housing(sw: Rect, y: number, h: number, m: Mass, out: DetailBatches, far?: DetailBatches, at?: RoofDoor): { x: number; z: number } {
  const wall = shade(m.wall, 0.9);
  out.box.add(cx(sw), y, cy(sw), W(sw), h, D(sw), wall);
  far?.box.add(cx(sw), y, cy(sw), W(sw), h + 0.15, D(sw), wall);
  out.box.add(cx(sw), y + h, cy(sw), W(sw) + 0.4, 0.15, D(sw) + 0.4, shade(m.roof, 0.8));
  out.cyl.add(cx(sw) + W(sw) * 0.25, y + h + 0.15, cy(sw) - D(sw) * 0.2, 0.3, 0.6, 0.3, STEEL);
  // Which side looks into the roof: toward its middle (a real roof door: where its stairs come up).
  const dx = cx(m.r) - cx(sw), dz = cy(m.r) - cy(sw);
  const sideX = at ? Math.abs(at.out.x) > 0.5 : Math.abs(dx) * D(m.r) > Math.abs(dz) * W(m.r);
  const sx = at ? Math.round(at.out.x) : sideX ? Math.sign(dx) || 1 : 0, sz = at ? Math.round(at.out.y) : sideX ? 0 : Math.sign(dz) || 1;
  const fx = at ? at.door.x : cx(sw) + sx * (W(sw) / 2), fz = at ? at.door.y : cy(sw) + sz * (D(sw) / 2);
  out.box.add(fx + sx * 0.03, y, fz + sz * 0.03, sideX ? 0.08 : 1.0, 2.1, sideX ? 1.0 : 0.08, '#3c4148');
  out.flat.add(fx + sx * 0.12, y + 2.3, fz + sz * 0.12, sideX ? 0.16 : 0.3, 0.12, sideX ? 0.3 : 0.16, '#ffd98a');
  return { x: fx + sx * 0.8, z: fz + sz * 0.8 };
}

/** An AC unit: casing, a fan behind a grille in the top with its blades, louvres along one side. */
function acUnit(p: Rect, y: number, rng: Rng, out: DetailBatches, far: DetailBatches): void {
  const body = rng.pick(['#a7abaf', '#bfc2c4', '#8f9498']);
  out.box.add(cx(p), y, cy(p), W(p), 1.1, D(p), body);
  far.box.add(cx(p), y, cy(p), W(p), 1.1, D(p), body);
  out.cyl.add(cx(p), y + 1.1, cy(p) - 0.5, 1.1, 0.04, 1.1, DARK);
  for (const a of [Math.PI / 4, -Math.PI / 4]) out.flat.add(cx(p), y + 1.14, cy(p) - 0.5, 0.95, 0.02, 0.12, '#6a6e72', a);
  out.flat.add(cx(p), y + 1.15, cy(p) - 0.5, 0.18, 0.03, 0.18, '#9a9ea2');
  for (const o of [0.45, 0.75, 1.05]) out.flat.add(cx(p), y + 1.1, cy(p) + o, W(p) - 0.3, 0.02, 0.08, shade(body, 0.7));
}

/** A duct from an AC unit to the stair housing, along the roof (out along x, then z). */
function duct(p: Rect, y: number, door: { x: number; z: number }, out: DetailBatches): void {
  const sx = cx(p), sz = cy(p) + D(p) / 2, c = '#9aa0a5';
  const ex = door.x, ez = door.z;
  if (Math.abs(ex - sx) > 0.5) out.box.add((sx + ex) / 2, y + 0.15, sz + 0.4, Math.abs(ex - sx), 0.38, 0.45, c);
  if (Math.abs(ez - sz) > 0.8) out.box.add(ex + 0.6, y + 0.15, (sz + ez) / 2, 0.45, 0.38, Math.abs(ez - sz), c);
}

/** A walkway of pavers from `a` to `b`: along x, then along z. */
function walkway(a: { x: number; z: number }, b: { x: number; z: number }, y: number, out: DetailBatches): void {
  const w = 0.6;
  if (Math.abs(b.x - a.x) > 0.3) out.flat.add((a.x + b.x) / 2, y + 0.02, a.z, Math.abs(b.x - a.x) + w, 0.04, w, PAVER);
  if (Math.abs(b.z - a.z) > 0.3) out.flat.add(b.x, y + 0.02, (a.z + b.z) / 2, w, 0.04, Math.abs(b.z - a.z) + w, PAVER);
}

function ventPipe(x: number, y: number, z: number, rng: Rng, out: DetailBatches): void {
  const h = rng.range(0.5, 1.2);
  out.cyl.add(x, y, z, 0.3, h, 0.3, '#6f7478');
  out.flat.add(x, y + h, z, 0.5, 0.06, 0.5, '#585c60'); // a cap against the rain
}

function skylight(p: Rect, y: number, out: DetailBatches): void {
  out.box.add(cx(p), y, cy(p), W(p), 0.35, D(p), STEEL);
  out.glass.add(cx(p), y + 0.35, cy(p), W(p) - 0.2, 0.06, D(p) - 0.2, '#9fc2d6');
}

function hatch(p: Rect, y: number, out: DetailBatches): void {
  out.box.add(cx(p), y, cy(p), W(p), 0.35, D(p), '#7e8389');
  out.flat.add(cx(p), y + 0.35, cy(p), W(p) - 0.1, 0.03, D(p) - 0.1, '#6a6f75');
}

function dish(x: number, y: number, z: number, rng: Rng, out: DetailBatches): void {
  out.box.add(x, y, z, 0.12, 0.7, 0.12, STEEL);
  out.cyl.add(x, y + 0.7, z, 1.0, 0.08, 1.0, '#d4d6d8');
  out.flat.add(x + 0.25, y + 0.8, z, 0.5, 0.04, 0.05, DARK, rng.range(0, Math.PI * 2));
}

/** A water tank on legs: hoops round the staves, a conical lid, a ladder up the side. */
function waterTank(x: number, y: number, z: number, out: DetailBatches, far: DetailBatches): void {
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) out.box.add(x + dx * 1.1, y, z + dz * 1.1, 0.18, 2, 0.18, '#3a3330');
  out.cyl.add(x, y + 2, z, 3.2, 2.8, 3.2, TANK);
  far.cyl.add(x, y + 2, z, 3.2, 3.2, 3.2, TANK);
  far.box.add(x, y, z, 1.9, 2, 1.9, STEEL);
  for (const h of [2.5, 3.4, 4.3]) out.cyl.add(x, y + h, z, 3.28, 0.08, 3.28, '#3a2e26');
  out.cyl.add(x, y + 4.8, z, 3.3, 0.15, 3.3, '#5a4030');
  out.cyl.add(x, y + 4.95, z, 2.4, 0.25, 2.4, '#5a4030');
  out.cyl.add(x, y + 5.2, z, 1.3, 0.25, 1.3, '#4e3828');
  out.box.add(x + 1.65, y, z, 0.06, 5.0, 0.45, '#3a3330');
}

function solar(p: Rect, y: number, out: DetailBatches): void {
  out.flat.add(cx(p), y + 0.02, cy(p), W(p), 0.04, D(p), '#8e9298'); // the rack's footprint
  for (let x = p.x0 + 0.9; x < p.x1 - 0.5; x += 1.9) out.glass.add(x, y + 0.3, cy(p), 1.6, 0.12, D(p) - 0.2, '#1d2b4a');
}

/** A roof terrace: a deck of boards, planters along two sides, a table under an umbrella. */
function terrace(p: Rect, y: number, rng: Rng, out: DetailBatches): void {
  const boards = Math.round(W(p) / 0.3), bw = W(p) / boards, wood = rng.pick(['#8a6a4a', '#7a5c40', '#9a7a58']);
  for (let k = 0; k < boards; k++) out.flat.add(p.x0 + bw * (k + 0.5), y + 0.02, cy(p), bw - 0.03, 0.08, D(p), shade(wood, 0.9 + rng.next() * 0.2));
  for (let k = 0; k < 4; k++) {
    out.box.add(p.x0 + 0.6 + k * (W(p) - 1.2) / 3, y, p.y0 + 0.3, 0.8, 0.5, 0.5, '#6e6258');
    out.flat.add(p.x0 + 0.6 + k * (W(p) - 1.2) / 3, y + 0.5, p.y0 + 0.3, 0.7, 0.12, 0.4, rng.pick(['#3f6e3a', '#4f7d3f', '#5a7a34']));
  }
  out.cyl.add(cx(p), y, cy(p) + 0.5, 0.9, 0.75, 0.9, '#e8e4da');
  out.cyl.add(cx(p), y, cy(p) + 0.5, 0.06, 2.2, 0.06, STEEL);
  out.cyl.add(cx(p), y + 2.2, cy(p) + 0.5, 2.4, 0.12, 2.4, rng.pick(['#c23b2e', '#2f6a8a', '#e0b040', '#3a7a4a']));
}

/** Roof drains near the corners. */
function drains(m: Mass, out: DetailBatches): void {
  const r = inset(m.r, 0.8);
  if (W(r) < 3 || D(r) < 3) return;
  for (const [x, z] of [[r.x0, r.y0], [r.x1, r.y1]]) out.flat.add(x, m.h + 0.02, z, 0.35, 0.03, 0.35, DARK);
}

/** Industrial roofs: framed skylight strips along the long side, turbine vents between. */
function industrial(m: Mass, plan: RoofPlanner, rng: Rng, out: DetailBatches, far: DetailBatches): void {
  const y = m.h, along = W(m.r) >= D(m.r);
  const len = (along ? W(m.r) : D(m.r)) - 4, across = along ? D(m.r) : W(m.r);
  const strips = Math.floor(across / 7);
  for (let k = 1; k <= strips; k++) {
    const off = (k / (strips + 1) - 0.5) * across;
    const [x, z, w, d] = along ? [cx(m.r), cy(m.r) + off, len, 1.6] : [cx(m.r) + off, cy(m.r), 1.6, len];
    out.box.add(x, y, z, w + 0.2, 0.3, d + 0.2, STEEL);
    out.glass.add(x, y + 0.3, z, w, 0.12, d, '#9fc2d6');
    far.glass.add(x, y + 0.3, z, w, 0.12, d, '#9fc2d6');
  }
  for (let k = 0; k < Math.min(6, (W(m.r) * D(m.r)) / 300); k++) {
    const p = plan.place(1, 1);
    if (!p) continue;
    out.cyl.add(cx(p), y, cy(p), 0.5, 0.6, 0.5, '#7d8186');
    out.cyl.add(cx(p), y + 0.6, cy(p), 0.8, 0.55, 0.8, rng.pick(['#a9adb1', '#9da1a5']));
    out.cyl.add(cx(p), y + 1.15, cy(p), 0.5, 0.12, 0.5, '#8a8e92');
  }
}

function helipad(m: Mass, out: DetailBatches): void {
  const x = cx(m.r), z = cy(m.r), y = m.h;
  out.cyl.add(x, y, z, 15, 0.25, 15, '#3d4046');
  out.cyl.add(x, y + 0.25, z, 13.6, 0.02, 13.6, '#e2b93b');
  out.cyl.add(x, y + 0.26, z, 12.6, 0.02, 12.6, '#3d4046');
  out.box.add(x - 1.8, y + 0.27, z, 0.8, 0.02, 5, '#f2f0ea');
  out.box.add(x + 1.8, y + 0.27, z, 0.8, 0.02, 5, '#f2f0ea');
  out.box.add(x, y + 0.27, z, 3.6, 0.02, 0.8, '#f2f0ea');
}

/** A radio mast: a lattice suggested by a slim pole and cross arms, a red light on top. */
function mast(x: number, y: number, z: number, rng: Rng, out: DetailBatches, far: DetailBatches): void {
  const h = rng.range(4, 7);
  out.box.add(x, y, z, 0.9, 0.3, 0.9, STEEL);
  out.cyl.add(x, y, z, 0.25, h, 0.25, '#b9bcc0');
  far.box.add(x, y, z, 0.25, h, 0.25, '#b9bcc0');
  for (const t of [0.45, 0.75]) out.flat.add(x, y + h * t, z, 1.2, 0.05, 0.05, '#9a9da1', rng.range(0, Math.PI));
  out.flat.add(x, y + h, z, 0.2, 0.2, 0.2, '#e0342a');
}
