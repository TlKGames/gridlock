import {reliefOf} from '../../shared/world/districtRelief';
// Where December's decorations go (render/holidayView.ts draws them), the same on every client: a
// seeded share of the buildings put up lights, most homes in the suburbs and many along the shopping
// streets, fewer in the industrial and the poor parts of town. A house's strings run along its eaves,
// mostly up its gable ends too, and often over the porch; a block's along its front roofline and, over
// a shopfront, swagged under the first floor; a tower's over its shopfronts and often along its
// roofline. Along a shopping street strings swag across the street from the shopfronts. Many homes put
// a lit tree in the front yard, most a wreath on the door; the parks get lit trees, and each town
// square the big tree in place of its monument, lit trees at its corners. A world before electric
// light (WorldSpec.modern false) gets the wreaths only.
import { ZONES } from '../../shared/packs';
import type { ZoneSpec } from '../../shared/packs/types';
import { Rng } from '../../shared/rng';
import { storyDecorations } from '../../shared/story/streetRow';
import { type Building, type City, DIR_VEC, type Lot } from '../../shared/world/cityTypes';
import { type Mass, massesFor } from '../../shared/world/massing';
import { groundAt } from '../../shared/world/terrain';
import { parkClear } from '../../shared/world/parkLayout';
import { WORLD } from '../../shared/world/worldSpec';
import type { Eave } from './houseModels';
import type { Rect } from '../../shared/math';
import type { Laser, Patch } from './holidayLaser';

/** A bulb: ground point (x, y), `z` up (m), its color, and its set: 0 steady, 1 and 2 twinkling turn
 *  about. `owner`: the building it hangs on (hidden with it by the walk-in cutaway), -1 none. */
export interface Bulb { x: number; y: number; z: number; color: number; set: number; owner: number; other?: number }
/** A model put up (art/holiday.py, art/snowmen.py): at ground point (x, y), `z` up, its front (+X)
 *  turned `angle` (rad); `owner` as a bulb's. */
export interface Put { id: string; x: number; y: number; z: number; angle: number; owner: number }
/** December's lights and models; the houses' laser projectors (render/holidayLaser.ts); and the yard
 *  and park snowmen, standing while snow lies. */
export interface Decorations { bulbs: Bulb[]; wire: Bulb[]; puts: Put[]; lasers: Laser[]; snowmen: Put[] }

const SNOWMEN = ['snowman', 'snowman_small', 'snowman_lopsided', 'snowman_big'];
/** Of the front yards with room for a lit tree, the share that build a snowman instead. */
const SNOWMAN_SHARE = 0.8;

/** The strings' colors, most often multicolor (saturated, to read at night): the full set (red,
 *  green, blue, amber, purple, pink), the old four, red and green, then warm white, and icy white
 *  and blue. */
const SCHEMES: { p: number; colors: number[] }[] = [
  { p: 0.4, colors: [0xff2a1f, 0x1fe05a, 0x2f6bff, 0xffb31a, 0xa64dff, 0xff4fb4] },
  { p: 0.18, colors: [0xff3326, 0x29d15a, 0x3d74ff, 0xffbf26] },
  { p: 0.1, colors: [0xff2a1f, 0x1fe05a] },
  { p: 0.22, colors: [0xffc979] },
  { p: 0.1, colors: [0xd6ebff, 0x5b8dff] },
];
/** Bulbs this far apart along a string (m); a shopfront's string swags this far between hooks, and dips this much (m). */
const SPACING = 0.45, SWAG = 2.2, DIP = 0.22;
/** A house's gable (render/buildingDetail.ts house): its overhang all around and its height (m). */
const OVER = 0.5, GABLE = 2.4;
/** The first floor's height (m): a shopfront's string hangs just under it. */
const SHOP_Z = 3.0;

/** The share of buildings in a zone that put lights up. */
function share(z: ZoneSpec | undefined): number {
  if (!z) return 0;
  if (z.layout === 'houses') return 0.85;
  if (z.warehouses || z.layout === 'docks' || z.layout === 'compound' || z.layout === 'airport') return 0.08;
  if ((z.homePrice ?? 300) < 250) return 0.15;
  return z.busy ? 0.36 : 0.3;
}

export function holidayDecorations(city: City, eaves: ReadonlyMap<number, Eave[]> = new Map()): Decorations {
  const bulbs: Bulb[] = [], wire: Bulb[] = [], puts: Put[] = [], lasers: Laser[] = [], snowmen: Put[] = [];
  const rng = new Rng(city.seed ^ 0xdec25);
  const modern = WORLD.modern, decorate = storyDecorations(city);
  let owner = -1;

  /** A string from a to b (ground x, y and z up), `dip` the swag between hooks. */
  const field=reliefOf(city);
  const string = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, colors: number[], twinkle: boolean, dip = 0, other?: number) => {
    // Interpolate between the two actual hooks, even over a lower street.
    if(field&&!eaves.has(owner)){
      az+=field.height(ax,ay);
      bz+=field.height(bx,by);
    }
    const len = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(1, Math.round(len / SPACING));
    const hooks = other === undefined ? Math.max(1, Math.round(len / SWAG)) : 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = (t * hooks) % 1;
      const sag = dip * 4 * s * (1 - s);
      bulbs.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t, z: az + (bz - az) * t - sag, color: colors[bulbs.length % colors.length], set: twinkle ? 1 + (i % 2) : 0, owner, other });
      if (other !== undefined && i > 0) wire.push(bulbs[bulbs.length - 2], bulbs[bulbs.length - 1]);
    }
  };

  for (let bi = 0; bi < city.buildings.length; bi++) {
    const b = city.buildings[bi], lot = city.lots[b.lot];
    // One draw each, whatever's skipped, so a building's luck doesn't hang on another's.
    const roll = rng.next(), look = rng.next(), extra = rng.next(), wreath = rng.next();
    if (!lot || b.obb || b.gen || lot.airport || lot.front < 0) continue;
    owner = bi;
    const zone = ZONES[lot.zone];
    const ms = massesFor(b, city.seed, bi), m = ms.find((q) => q.base < 0.5) ?? ms[0];
    const house = b.kind === 'house', modelRoof = eaves.get(bi);
    // A house the story decorates goes all out: lights too.
    const laser = modern && house && !modelRoof && decorate.get(lot.id) === 'laser';
    if (laser) lasers.push(laserOf(m, lot, bi, city.seed));
    const lit = modern && (roll < share(zone) || laser);
    // A wreath on the door: most homes with lights, a few without; some lit shops.
    if (!modelRoof && wreath < (lit ? (house ? 0.7 : 0.3) : house ? 0.12 : 0.03)) puts.push({ ...onDoor(m, lot, 1.75, 0.03), owner: bi });
    if (!lit) continue;
    let k = 0, acc = SCHEMES[0].p;
    while (look * 0.999 > acc && k < SCHEMES.length - 1) acc += SCHEMES[++k].p;
    const colors = SCHEMES[k].colors, twinkle = extra < 0.3;
    if (house) {
      if (modelRoof) {
        for (const { a, b } of modelRoof) string(a.x, a.z, a.y, b.x, b.z, b.y, colors, twinkle);
      } else {
        houseLights(m, string, colors, twinkle, extra > 0.2);
        if (extra > 0.3) porchLights(m, lot, string, colors, twinkle);
      }
      // A lit tree or snowman in a front yard with room for one.
      const t = extra > 0.35 ? yardTree(m, lot) : null, f = (extra - 0.35) / 0.65 / SNOWMAN_SHARE;
      if (t && f < 1) snowmen.push({ ...t, id: SNOWMEN[Math.floor(f * SNOWMEN.length)], owner: bi });
      else if (t) puts.push(t);
    } else {
      const frontage = frontOf({ r: b.rect }, lot);
      const faces = ms.filter(q => {
        const f = frontOf(q, lot);
        return Math.abs(f.ox ? f.ax - frontage.ax : f.ay - frontage.ay) < 0.01;
      });
      for (const face of faces) frontLights(b, face, lot, zone, string, colors, twinkle, extra > 0.5);
      if (zone?.busy && extra < 0.45 && faces.length) acrossStreet(city, faces[0], lot, bi, string, colors);
    }
  }
  if (modern) {
    owner = -1;
    for (const lot of city.lots) {
      const r = lot.rect, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      if (lot.square !== undefined) {
        // Open toward the south walk, the way the monument faces; lit trees at the square's corners.
        puts.push({ id: 'xmas_tree', x: cx, y: cy, z: 0, angle: Math.PI / 2, owner: -1 });
        for (const [sx, sy] of CORNERS) {
          const x = cx + sx * ((r.x1 - r.x0) / 2 - 3), y = cy + sy * ((r.y1 - r.y0) / 2 - 3);
          if (parkClear(lot, x, y)) puts.push({ id: 'yard_tree', x, y, z: 0, angle: 0, owner: -1 });
        }
      } else if (lot.use === 'park') {
        // A separate stream keeps the park decorations independent of the house and light rolls.
        const local = new Rng(city.seed ^ Math.imul(lot.id + 1, 3571));
        const start = local.int(0, 3);
        for (let i = 0, placed = 0; i < 4 && placed < 2; i++) {
          const [sx, sy] = CORNERS[(start + i) % 4];
          // Stay in different quadrants, well inside the corner trees. Face the nearest walk.
          for (let attempt = 0; attempt < 6; attempt++) {
            const dx = local.range(6, Math.min(20, cx - r.x0 - 7));
            const dy = local.range(6, Math.min(20, cy - r.y0 - 7));
            if (dx < 6 || dy < 6) continue;
            const x = cx + sx * dx, y = cy + sy * dy;
            if (!parkClear(lot, x, y) || city.trees.some(t => Math.hypot(t.x - x, t.y - y) < t.r + 1.2)) continue;
            if (city.grounds?.some(({ rect: g }) => x > g.x0 - 2 && x < g.x1 + 2 && y > g.y0 - 2 && y < g.y1 + 2)) continue;
            const angle = Math.atan2(dy < dx ? -sy : 0, dx <= dy ? -sx : 0) + local.range(-0.35, 0.35);
            snowmen.push({ id: local.pick(SNOWMEN), x, y, z: groundAt(x, y), angle, owner: -1 });
            placed++;
            break;
          }
        }
        // A park's lit trees, in from its corners where there's room.
        for (const [sx, sy] of CORNERS) {
          const x = cx + sx * Math.max(0, (r.x1 - r.x0) / 2 - 4), y = cy + sy * Math.max(0, (r.y1 - r.y0) / 2 - 4);
          if (rng.next() < 0.75 && parkClear(lot, x, y)) puts.push({ id: 'yard_tree', x, y, z: 0, angle: 0, owner: -1 });
        }
      }
    }
  }
  // Wires reuse bulbs. Model eaves and park snowmen already have world heights.
  if(field){
    for(const item of puts)item.z+=field.height(item.x,item.y);
    for(const item of snowmen)if(item.owner>=0)item.z+=field.height(item.x,item.y);
    for(const laser of lasers){
      laser.z=field.height(laser.x,laser.y);
      for(const patch of laser.patches)patch.o[2]+=field.height(patch.o[0],patch.o[1]);
    }
  }
  return { bulbs, wire, puts, lasers, snowmen };
}

const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
/** A string over a shopping street: this high (m), dipping this much in the middle. */
const OVER_Z = 6.2, OVER_DIP = 0.9;

/** Along the front wall at the porch's head, the length of the house's front less its corners. */
function porchLights(m: Mass, lot: Lot, string: Str, colors: number[], twinkle: boolean): void {
  const f = frontOf(m, lot), o = 0.04, z = 2.5, inset = 0.25;
  const dx = f.bx - f.ax, dy = f.by - f.ay;
  string(f.ax + dx * inset + f.ox * o, f.ay + dy * inset + f.oy * o, z, f.bx - dx * inset + f.ox * o, f.by - dy * inset + f.oy * o, z, colors, twinkle, DIP);
}

/** Hang a span between two walls at hook height. Either building can hide it during a cutaway.
 * Only north- and west-facing fronts start a span, so a street is decorated once. */
function acrossStreet(city: City, m: Mass, lot: Lot, source: number, string: Str, colors: number[]): void {
  const f = frontOf(m, lot);
  if (f.ox > 0 || f.oy > 0 || m.h < OVER_Z + 0.1) return;
  const x = (f.ax + f.bx) / 2, y = (f.ay + f.by) / 2;
  const sideways = f.ox !== 0, at = sideways ? y : x, start = sideways ? x : y;
  let middle = Infinity, curb = 0;
  for (const s of city.segs) {
    if (sideways ? s.axis !== 'v' || s.x0 !== s.x1 : s.axis !== 'h' || s.y0 !== s.y1) continue;
    const a = sideways ? s.y0 : s.x0, b = sideways ? s.y1 : s.x1;
    if (at < Math.min(a, b) || at > Math.max(a, b)) continue;
    const d = start - (sideways ? s.x0 : s.y0);
    if (d > 0 && d < middle) { middle = d; curb = s.width / 2; }
  }
  if (!(middle > 4 && middle < 16)) return;
  // The first building under the span blocks any farther one. Its street-facing wall may be set
  // back from the lot boundary, split in height, or absent at the anchor elevation.
  const range = (r: Rect) => sideways ? start - r.x1 : start - r.y1;
  const crosses = (r: Rect) => sideways ? at >= r.y0 && at <= r.y1 : at >= r.x0 && at <= r.x1;
  let gap = middle + curb + 16, receiver = -1;
  city.buildings.forEach((b, i) => {
    const d = range(b.rect);
    if (i === source || !crosses(b.rect) || d <= 0 || d >= gap) return;
    if (b.obb || b.gen || b.kind === 'house') { gap = d; receiver = -1; return; }
    for (const mass of massesFor(b, city.seed, i)) {
      const edge = range(mass.r);
      if (!crosses(mass.r) || edge >= gap) continue;
      gap = edge;
      receiver = edge >= middle + curb && mass.base <= OVER_Z && mass.h >= OVER_Z + 0.1 ? i : -1;
    }
  });
  if (receiver >= 0) string(x, y, OVER_Z, x + f.ox * gap, y + f.oy * gap, OVER_Z, colors, false, OVER_DIP, receiver);
}

type Str = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, colors: number[], twinkle: boolean, dip?: number, other?: number) => void;

/** Along both eaves, just under the gable's edge, and (`rakes`) up its two ends to the ridge. */
function houseLights(m: Mass, string: Str, colors: number[], twinkle: boolean, rakes: boolean): void {
  const r = m.r, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const along = r.x1 - r.x0 >= r.y1 - r.y0;
  // Half the length along the ridge and half the depth across it, out to the gable's edges.
  const hl = (along ? r.x1 - r.x0 : r.y1 - r.y0) / 2 + OVER, hd = (along ? r.y1 - r.y0 : r.x1 - r.x0) / 2 + OVER + 0.04;
  const P = (l: number, d: number): [number, number] => (along ? [cx + l, cy + d] : [cx + d, cy + l]);
  const e = m.h - 0.05;
  for (const s of [-1, 1]) {
    const [ax, ay] = P(-hl, s * hd), [bx, by] = P(hl, s * hd);
    string(ax, ay, e, bx, by, e, colors, twinkle);
  }
  if (!rakes) return;
  for (const s of [-1, 1]) {
    const [tx, ty] = P(s * (hl + 0.04), 0);
    for (const t of [-1, 1]) {
      const [bx, by] = P(s * (hl + 0.04), t * hd);
      string(bx, by, e + 0.05, tx, ty, m.h + GABLE + 0.06, colors, twinkle);
    }
  }
}

/** The front wall of mass `m` on its lot's street side: its two ends and the way out. */
function frontOf(m: Pick<Mass, 'r'>, lot: Lot): { ax: number; ay: number; bx: number; by: number; ox: number; oy: number } {
  const [ox, oy] = DIR_VEC[lot.front as number], r = m.r;
  const x = ox > 0 ? r.x1 : r.x0, y = oy > 0 ? r.y1 : r.y0;
  return ox !== 0 ? { ax: x, ay: r.y0, bx: x, by: r.y1, ox, oy } : { ax: r.x0, ay: y, bx: r.x1, by: y, ox, oy };
}

/** A block's front roofline and its shopfronts; a tower's shopfronts, and (`crown`) its roofline
 *  over the street; a shed's roofline. */
function frontLights(b: Building, m: Mass, lot: Lot, zone: ZoneSpec | undefined, string: Str, colors: number[], twinkle: boolean, crown: boolean): void {
  const f = frontOf(m, lot), o = 0.04;
  const ax = f.ax + f.ox * o, ay = f.ay + f.oy * o, bx = f.bx + f.ox * o, by = f.by + f.oy * o;
  if ((b.kind !== 'tower' && m.h <= 18) || crown) string(ax, ay, m.h - 0.03, bx, by, m.h - 0.03, colors, twinkle);
  const shop = !!b.sign || !!zone?.busy || b.kind === 'tower';
  if (shop && b.kind !== 'warehouse' && b.kind !== 'hangar' && m.h > SHOP_Z + 1) {
    string(ax + (bx - ax) * 0.02, ay + (by - ay) * 0.02, SHOP_Z, bx - (bx - ax) * 0.02, by - (by - ay) * 0.02, SHOP_Z, colors, twinkle, DIP);
  }
}

/** Where the street door is on mass `m`'s front (the lot's own door, else the middle), `out` m off
 *  the wall, `z` up: for a wreath. */
function onDoor(m: Mass, lot: Lot, z: number, out: number): Omit<Put, 'owner'> {
  const f = frontOf(m, lot), side = f.ox !== 0;
  const lo = side ? f.ay : f.ax, hi = side ? f.by : f.bx;
  let at = lot.door ? (side ? lot.door.y : lot.door.x) : (lo + hi) / 2;
  if (!(at > lo + 0.6 && at < hi - 0.6)) at = (lo + hi) / 2;
  const x = side ? f.ax + f.ox * out : at, y = side ? at : f.ay + f.oy * out;
  return { id: 'wreath', x, y, z, angle: Math.atan2(f.oy, f.ox) };
}

/** A lit tree out in the front yard by the house's far corner from the driveway (which runs from its
 *  near corner, world/pavement.ts yardDrive), if the yard's deep enough and the house wide enough. */
function yardTree(m: Mass, lot: Lot): Put | null {
  const f = frontOf(m, lot), side = f.ox !== 0, r = lot.rect;
  const yard = f.ox > 0 ? r.x1 - f.ax : f.ox < 0 ? f.ax - r.x0 : f.oy > 0 ? r.y1 - f.ay : f.ay - r.y0;
  const lo = side ? f.ay : f.ax, hi = side ? f.by : f.bx;
  if (yard < 3.2 || hi - lo < 8) return null;
  const at = hi - 1.4, out = Math.min(1.7, yard / 2);
  // Out in the yard, facing the street: it stays when the cutaway takes the house away.
  const angle = Math.atan2(f.oy, f.ox);
  return side ? { id: 'yard_tree', x: f.ax + f.ox * out, y: at, z: 0, angle, owner: -1 } : { id: 'yard_tree', x: at, y: f.ay + f.oy * out, z: 0, angle, owner: -1 };
}

/** Laser dots to the square meter, and how fast they drift (a share of their surface a second). */
const LASER_DENSITY = 1.6, LASER_DRIFT = 0.025;

/** A laser projector out in front of house mass `m`, its dots over the front wall, both slopes of the
 *  roof and the front lawn. */
function laserOf(m: Mass, lot: Lot, owner: number, seed: number): Laser {
  const f = frontOf(m, lot), r = m.r, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2, lr = lot.rect;
  const along = r.x1 - r.x0 >= r.y1 - r.y0;
  const hl = (along ? r.x1 - r.x0 : r.y1 - r.y0) / 2 + OVER, hd = (along ? r.y1 - r.y0 : r.x1 - r.x0) / 2 + OVER;
  const P = (l: number, d: number, z: number): [number, number, number] => (along ? [cx + l, cy + d, z] : [cx + d, cy + l, z]);
  const sub = (p: number[], q: number[]): [number, number, number] => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const patches: Patch[] = [];
  for (const s of [-1, 1]) {
    const o = P(-hl, s * hd, m.h + 0.06);
    patches.push({ o, a: sub(P(hl, s * hd, m.h + 0.06), o), b: sub(P(-hl, 0, m.h + GABLE + 0.08), o) });
  }
  const wx = f.bx - f.ax, wy = f.by - f.ay, o = 0.08;
  patches.push({ o: [f.ax + f.ox * o, f.ay + f.oy * o, 0.3], a: [wx, wy, 0], b: [0, 0, m.h - 0.4] });
  const yard = f.ox > 0 ? lr.x1 - f.ax : f.ox < 0 ? f.ax - lr.x0 : f.oy > 0 ? lr.y1 - f.ay : f.ay - lr.y0;
  if (yard > 1.5) patches.push({ o: [f.ax + f.ox * 0.3, f.ay + f.oy * 0.3, 0.05], a: [wx, wy, 0], b: [f.ox * (yard - 0.8), f.oy * (yard - 0.8), 0] });
  const rng = new Rng(seed ^ (lot.id * 7919) ^ 0x1a5e4);
  const dots: Laser['dots'] = [];
  patches.forEach((p, k) => {
    const n = Math.round(Math.hypot(...p.a) * Math.hypot(...p.b) * LASER_DENSITY);
    for (let i = 0; i < n; i++) {
      const red = rng.next() < 0.5;
      dots.push({ k, u: rng.next(), v: rng.next(), s: (red ? 1 : -1) * LASER_DRIFT * (0.7 + 0.6 * rng.next()), color: red ? 0xff2418 : 0x22ff3a });
    }
  });
  // On its stake out by the curb, aimed back at the house.
  const out = Math.max(0.6, yard - 0.9), mid = 0.3;
  return { x: f.ax + wx * mid + f.ox * out, y: f.ay + wy * mid + f.oy * out, angle: Math.atan2(-f.oy, -f.ox), owner, patches, dots };
}
