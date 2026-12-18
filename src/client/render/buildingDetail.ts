import { ZONES } from '../../shared/packs';
import { type FireEscape } from '../../shared/world/fireEscapes';
// Visual detail for buildings: massing (podiums, setbacks, split heights), parapets, rooftop
// equipment, pitched house roofs, storefront awnings. Footprints never exceed the collision box.
import { type Roofs } from './rainCover';
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import { type Building, DIR_VEC, type Lot } from '../../shared/world/cityTypes';
import type { Batch } from './instancing';
import type { BuildingTrim } from './buildingTrim';
import { awnings, porch } from './canopies';
import { shopSign } from './shopAwnings';
import { doorHousing, doorMass, rooftops } from './rooftops';
import type { RoofDoor } from '../../shared/world/roofDoors';
import { COPING, COPING_H, yardBack } from './yardLayout';

// Massing lives in shared/world/massing.ts (the server needs the same roofs).
import type { Mass } from '../../shared/world/massing';
import { WORLD } from '../../shared/world/worldSpec';
export { KIND, type Mass, massesFor } from '../../shared/world/massing';

export interface DetailBatches {
  box: Batch;
  cyl: Batch;
  gable: Batch;
  glass: Batch;
  /** Small flat pieces (coping, pavers, patches, fan blades): they cast no shadow. */
  flat: Batch;
}

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${((ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
};

const W = (r: Rect) => r.x1 - r.x0;
const D = (r: Rect) => r.y1 - r.y0;

const cx = (r: Rect) => (r.x0 + r.x1) / 2;
const cy = (r: Rect) => (r.y0 + r.y1) / 2;

/** A rooftop box with walls (stair or elevator housing): a graffiti spot too. */
export interface Housing { r: Rect; y: number; h: number }

/** What decoration added that changes where graffiti can go. */
export interface Decorated { housings: Housing[]; awning: number }

/** Adds the building's detail; returns its rooftop housings and the awning's side (Dir, or -1). */
export function decorate(b: Building, lot: Lot | undefined, masses: Mass[], rng: Rng, out: DetailBatches, exit: RoofDoor | undefined, trim: BuildingTrim, owner: number, roofs?: Roofs, ladder?:FireEscape): Decorated {
  const housings: Housing[] = [];
  if (b.kind === 'house') {
    if (lot && ZONES[lot.zone]?.lot.models) {
      // Shallow metal roof and skirting, sized to the room below.
      const r = b.rect, h = masses[0].h, along = W(r) > D(r);
      out.gable.add(cx(r),h,cy(r),Math.max(W(r),D(r))+.56,.58,Math.min(W(r),D(r))+.46,b.roof,along?0:Math.PI/2);
      out.box.add(cx(r),h-.13,cy(r),W(r)+.16,.14,D(r)+.16,'#e0dacf');
      // Skirting wraps the perimeter. A solid plinth would bury the
      // floor and the bottoms of the furniture when seen from outside.
      const front = b.front ?? lot.front;
      for (const [side,[nx,ny]] of DIR_VEC.entries()) {
        const length = nx ? D(r) : W(r);
        const edgeX = cx(r)+nx*(W(r)/2+.035), edgeZ = cy(r)+ny*(D(r)/2+.035);
        const skirt = (offset:number, span:number) =>
          out.box.add(edgeX+ny*offset,-.09,edgeZ+nx*offset,
            nx?.07:span,.34,ny?.07:span,'#747a77');
        if (side === front) {
          const run = length/2-.59;
          skirt(-.59-run/2,run);
          skirt(.59+run/2,run);
          out.flat.add(edgeX,.012,edgeZ,nx?.56:1.18,.045,ny?.56:1.18,'#928e84');
        } else skirt(0,length);
      }
      for (const sx of [-1,1]) for (const sz of [-1,1])
        out.box.add(cx(r)+sx*W(r)/2,.01,cy(r)+sz*D(r)/2,.15,h-.14,.15,'#e0dacf');
      out.box.add(cx(r),h+.48,cy(r),1.1,.36,.84,'#a0a4a2');
      const [dx,dy] = DIR_VEC[b.front ?? lot.front];
      const x = cx(r)+dx*W(r)/2, y = cy(r)+dy*D(r)/2;
      out.box.add(x+dx*.52,2.6,y+dy*.52,dx?1.1:2.12,.1,dy?1.1:2.12,b.roof);
      for (const sign of [-1,1]) {
        out.box.add(x+.06*dx+sign*.65*dy,.01,y+.06*dy+sign*.65*dx,.12,2.59,.12,'#e8e6d9');
      }
    } else house(b, masses[0], rng, out);
    if (lot?.use === 'yard' && WORLD.modern) yard(lot, out);
    return { housings, awning: -1 };
  }
  // An older era's street front: a false front over the street and a porch on posts below it (and
  // the roof door's housing, where the stairs come up: world/roofDoors.ts).
  if (!WORLD.modern) {
    const on = exit ? doorMass(exit, masses) : undefined;
    if (exit && on) doorHousing(exit, on, out, housings);
    return frontier(b, lot, masses, rng, out, housings);
  }
  // Parapets and everything on the roofs (render/rooftops.ts), the roof door's housing among them.
  const levels = trim.forBuilding(b.rect, out, owner, b.lot);
  rooftops(b, masses, rng, levels, housings, exit,ladder);
  downpipes(b, masses, out);
  if (lot && lot.front >= 0 && !b.sign && b.kind === 'block' && b.h < 26 && rng.chance(0.5) && !shopSign(lot)) {
    awnings(b.rect, lot.front, rng, levels, roofs);
    return { housings, awning: lot.front };
  }
  return { housings, awning: lot && lot.front >= 0 && shopSign(lot) ? lot.front : -1 }; // a named shop's own (shopAwnings.ts)
}

function house(b: Building, m: Mass, rng: Rng, out: DetailBatches): void {
  const r = m.r, along = W(r) >= D(r);
  const over = 0.5;
  out.gable.add(cx(r), m.h, cy(r), (along ? W(r) : D(r)) + over * 2, 2.4, (along ? D(r) : W(r)) + over * 2, b.roof, along ? 0 : Math.PI / 2);
  if (rng.chance(0.6)) {
    const t = rng.range(0.2, 0.8);
    const x = along ? r.x0 + W(r) * t : cx(r) + D(r) * 0.0 + rng.range(-1, 1);
    const z = along ? cy(r) + rng.range(-1, 1) : r.y0 + D(r) * t;
    out.box.add(x, m.h, z, 0.9, 3.3, 0.9, '#7a4a3a');
  }
}

/** Rainwater downpipes: a pair on the walls near opposite corners of each low and mid-rise mass that
 *  stands on the ground, from a hopper head under the parapet's coping down to a shoe at the curb.
 *  Towers drain inside. Their own seed, so the rest of the decoration isn't reshuffled. */
function downpipes(b: Building, masses: Mass[], out: DetailBatches): void {
  const rng = new Rng(Math.round(b.rect.x0 * 31 + b.rect.y0 * 17) + 7);
  const pipe = shade(b.wall, 0.45);
  for (const m of masses) {
    if (m.base > 0 || m.o || m.h > 40 || W(m.r) < 6 || D(m.r) < 6) continue;
    const r = m.r, top = m.h + (m.kind === 1 ? 0.3 : 0.75), off = 0.07, inn = rng.range(0.35, 0.8);
    const flip = rng.chance(0.5);
    // Opposite corners: on the x-facing walls or the z-facing ones.
    const spots: [number, number][] = flip
      ? [[r.x0 - off, r.y0 + inn], [r.x1 + off, r.y1 - inn]]
      : [[r.x0 + inn, r.y0 - off], [r.x1 - inn, r.y1 + off]];
    for (const [x, z] of spots) {
      out.cyl.add(x, 0.1, z, 0.11, top - 0.1, 0.11, pipe);
      out.box.add(x, top - 0.3, z, 0.26, 0.3, 0.26, pipe);
      out.box.add(x, 0, z, 0.16, 0.12, 0.16, pipe);
    }
  }
}

/** A house's yard (yardLayout.ts): a pool's coping standing proud of the lawn. (Its hedges are
 *  drawn a length at a time, to be flattened: render/hedgeView.ts.) */
function yard(lot: Lot, out: DetailBatches): void {
  const { pool } = yardBack(lot);
  if (!pool) return;
  const c = COPING, stone = '#d9d4c6';
  out.flat.add(cx(pool), 0, pool.y0 - c / 2, W(pool) + 2 * c, COPING_H, c, stone);
  out.flat.add(cx(pool), 0, pool.y1 + c / 2, W(pool) + 2 * c, COPING_H, c, stone);
  out.flat.add(pool.x0 - c / 2, 0, cy(pool), c, COPING_H, D(pool), stone);
  out.flat.add(pool.x1 + c / 2, 0, cy(pool), c, COPING_H, D(pool), stone);
}

/** A frontier street building: a false front, a squared facade standing up past the roof along the
 *  street side (often stepped), low side walls, and a porch roof on posts over the boardwalk. */
function frontier(b: Building, lot: Lot | undefined, masses: Mass[], rng: Rng, out: DetailBatches, housings: Housing[]): Decorated {
  const top = masses.reduce((a, c) => (c.h > a.h ? c : a));
  const front = lot && lot.front >= 0 ? lot.front : -1;
  const wall = shade(top.wall, 0.95), trim = shade(top.wall, 0.7);
  for (const m of masses) {
    const r = m.r, t = 0.3;
    // Low side and back walls round the roof.
    out.box.add(cx(r), m.h, r.y0 + t / 2, W(r), 0.4, t, wall);
    out.box.add(cx(r), m.h, r.y1 - t / 2, W(r), 0.4, t, wall);
    out.box.add(r.x0 + t / 2, m.h, cy(r), t, 0.4, D(r) - 2 * t, wall);
    out.box.add(r.x1 - t / 2, m.h, cy(r), t, 0.4, D(r) - 2 * t, wall);
  }
  if (front < 0) return { housings, awning: -1 };
  const r = b.rect, [dx, dz] = DIR_VEC[front as 0 | 1 | 2 | 3];
  const along = dx === 0; // the street runs along x when the front faces north or south
  const span = along ? W(r) : D(r);
  // The false front: up 1.8-3.4 m over the roof, with a cornice; stepped in the middle sometimes.
  const rise = rng.range(1.8, 3.4), y = top.h, th = 0.35;
  const fx = dx > 0 ? r.x1 - th / 2 : dx < 0 ? r.x0 + th / 2 : cx(r);
  const fz = dz > 0 ? r.y1 - th / 2 : dz < 0 ? r.y0 + th / 2 : cy(r);
  const face = (w: number, h: number, c: string, lift = 0) =>
    out.box.add(fx, y + lift, fz, along ? w : th + 0.04, h, along ? th + 0.04 : w, c);
  face(span, rise, wall);
  face(span + 0.3, 0.25, trim, rise);
  if (rng.chance(0.5)) { face(span * 0.4, 0.9, wall, rise); face(span * 0.44, 0.2, trim, rise + 0.9); }
  // The porch: a roof of boards out over the walk, on posts (render/canopies.ts).
  porch(r, front, rng, out);
  return { housings, awning: front };
}
