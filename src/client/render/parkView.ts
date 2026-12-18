import { groundAt } from '../../shared/world/terrain';
// Parks, plazas and the zoo's walks furnished (world/parkLayout.ts places everything, so the server
// seats you on the bench drawn here): benches, post-top lamps that light up at night, Option C trash
// & municipal blue recycling twins (flared metal baskets on park trails, square teal-and-wood bins
// in plazas/squares), pet waste stations along park entrances, planters, and fountains.
import * as THREE from 'three';
import { ZONES } from '../../shared/packs';
import type { City, Lot } from '../../shared/world/cityTypes';
import { BENCH_D, BENCH_L, PATH_HALF, parkPieces, parkPlan } from '../../shared/world/parkLayout';
import { Batch, lambert, UNIT } from './instancing';
import { parkModel } from './models';
import { buildParkPlaques, dogStationSignMaterial, petStationSignMaterial, recyclePlaqueMaterial, type PlaqueSpot } from './parkArt';
import { buildParkBenches } from './parkBenches';
import { PropBatches } from './propBatches';

/** A park lamp's lantern (art/park_furniture.py park_lamp): where its glow and light go. */
const LANTERN_Y = 3.62;
const BASIN_R = 4;
const BANDSTAND_R = 4;

const MODEL = { bench: 'bench', lamp: 'park_lamp', bin: 'park_bin', planter: 'planter', memorial: 'square_memorial', statue: 'square_statue',
  bandstand: 'bandstand', clock: 'square_clock' } as const;

function lotAt(city: City, x: number, y: number): Lot | undefined {
  return city.lots.find((l) => x >= l.rect.x0 && x <= l.rect.x1 && y >= l.rect.y0 && y <= l.rect.y1);
}

function isGritty(city: City, x: number, y: number, lot?: Lot): boolean {
  const zi = lot?.zone ?? city.blocks.find((b) => x >= b.rect.x0 && x <= b.rect.x1 && y >= b.rect.y0 && y <= b.rect.y1)?.zone;
  const zone = zi !== undefined ? ZONES[zi] : undefined;
  return !!zone && ((zone.homePrice ?? 300) < 260 || !!zone.warehouses || zone.layout === 'compound');
}

/** Picks Option C bin style (square plaza vs flared trail basket), wear state & whether to pair
 *  a blue municipal recycling twin beside it (plazas, squares & park junctions/trailheads). */
function chooseBin(city: City, x: number, y: number, idx: number): {
  trash: string; rec: string | null; angle: number;
} {
  const lot = lotAt(city, x, y);
  const gritty = isGritty(city, x, y, lot);
  const roll = ((idx * 2654435761) >>> 0) % 100;
  const isPlaza = !!lot && (lot.use === 'plaza' || lot.square !== undefined);
  const cx = lot ? (lot.rect.x0 + lot.rect.x1) / 2 : x;
  const cy = lot ? (lot.rect.y0 + lot.rect.y1) / 2 : y;
  // In parks: face perpendicular toward the adjacent cross-path so side-by-side recycling bins
  // stay parallel along the grass strip instead of stepping onto the walking path.
  const angle = !isPlaza && lot?.use === 'park'
    ? (Math.abs(x - cx) >= Math.abs(y - cy) ? (y > cy ? -Math.PI / 2 : Math.PI / 2) : (x > cx ? Math.PI : 0))
    : Math.atan2(cy - y, cx - x);
  if (isPlaza) {
    const trash = gritty && roll < 60 ? 'park_bin_sq_dirty' : 'park_bin_sq';
    return { trash, rec: 'park_rec_sq', angle };
  }
  const trash = gritty
    ? (roll < 65 ? 'park_bin_dirty' : roll < 90 ? 'park_bin_worn' : 'park_bin')
    : (roll < 30 ? 'park_bin_worn' : 'park_bin');
  // In parks: pair trash + blue recycling at central plaza junctions & outer trailheads.
  let paired = false;
  if (lot && lot.use === 'park') {
    const plan = parkPlan(lot);
    const pr = plan?.plaza?.r ?? 6;
    const dCenter = Math.hypot(x - cx, y - cy);
    const dEdge = Math.min(x - lot.rect.x0, lot.rect.x1 - x, y - lot.rect.y0, lot.rect.y1 - y);
    paired = dCenter <= pr + 10 || dEdge <= 12;
  }
  return { trash, rec: paired ? 'park_rec' : null, angle };
}

const PET_MODELS = ['pet_station', 'pet_station_cyl', 'pet_station_hood'] as const;

/** Deterministic park pet waste stations near cross-path entrances (3 municipal styles by park). */
function addPetStations(
  city: City, props: PropBatches, petPlaques: PlaqueSpot[], dogPlaques: PlaqueSpot[], occupied: { x: number; y: number }[],
): void {
  if (!props.has('pet_station')) return;
  const zoos = (city.grounds ?? []).map((g) => g.rect);
  let parkIdx = 0;
  for (const lot of city.lots) {
    if (lot.use !== 'park' || lot.square !== undefined) continue;
    const r = lot.rect, w = r.x1 - r.x0, h = r.y1 - r.y0;
    if (Math.min(w, h) < 24) continue;
    const style = PET_MODELS[parkIdx++ % PET_MODELS.length];
    const mid = props.has(style) ? style : 'pet_station';
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const off = PATH_HALF + 0.72;
    const candidates: { x: number; y: number; angle: number }[] = [
      { x: cx + off, y: r.y0 + 3.2, angle: Math.PI },
      { x: cx - off, y: r.y1 - 3.2, angle: 0 },
    ];
    if (w >= 46) candidates.push({ x: r.x0 + 3.2, y: cy - off, angle: Math.PI / 2 });
    for (const c of candidates) {
      if (zoos.some((z) => c.x > z.x0 - 2 && c.x < z.x1 + 2 && c.y > z.y0 - 2 && c.y < z.y1 + 2)) continue;
      if (occupied.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 1.8)) continue;
      props.add(mid, c.x, c.y, c.angle, 1, 1, 1, groundAt(c.x,c.y));
      const spot: PlaqueSpot = { x: c.x, y: c.y, angle: c.angle, lx: 0.036, lz: 1.66, w: 0.285, h: 0.355 };
      (mid === 'pet_station' ? petPlaques : dogPlaques).push(spot);
      occupied.push(c);
    }
  }
}

/** Draws them; `lamps` are the park lamps' heads, for the night glow (render/lampLight.ts). The
 *  squares' monuments go into `monuments` on their own, so December's tree can stand in their place
 *  (render/holidayView.ts). */
export function buildParks(scene: THREE.Scene, city: City, monuments: THREE.Object3D = scene): { x: number; y: number; h: number }[] {
  const props = new PropBatches(parkModel), heart = new PropBatches(parkModel);
  const boxes = new Batch(UNIT.box(), lambert());
  const basins = new Batch(UNIT.cyl(32), lambert());
  const lamps: { x: number; y: number; h: number }[] = [];
  const recPlaques: PlaqueSpot[] = [], petPlaques: PlaqueSpot[] = [], dogPlaques: PlaqueSpot[] = [];
  const pieces = parkPieces(city);
  const occupied = pieces.map((p) => ({ x: p.x, y: p.y }));
  const benches = buildParkBenches(scene, pieces, parkModel);
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (benches && p.kind === 'bench') continue;
    const z=groundAt(p.x,p.y);
    if (p.kind === 'fountain') {
      const r = p.r ?? BASIN_R, s = r / BASIN_R;
      if (!props.add('fountain_basin', p.x, p.y, 0, s, 1, s, z)) {
        basins.add(p.x,z,p.y,2*r,.4,2*r,'#aaa69a');
      }
      const t = Math.min(1.25, Math.max(0.45, r / BASIN_R));
      props.add('fountain_tier', p.x, p.y, 0, t, t, t, z);
      continue;
    }
    const scale = p.kind === 'planter' ? (p.r ?? 1.1) / 1.1 : p.kind === 'bandstand' ? (p.r ?? BANDSTAND_R) / BANDSTAND_R : 1;
    if (p.kind === 'memorial' || p.kind === 'statue') { heart.add(MODEL[p.kind], p.x, p.y, p.angle, 1, 1, 1, z); continue; }
    if (p.kind === 'bin') {
      const { trash, rec, angle } = chooseBin(city, p.x, p.y, i);
      const placed = props.add(trash, p.x, p.y, angle, 1, 1, 1, z) || props.add('park_bin', p.x, p.y, angle, 1, 1, 1, z);
      if (placed && rec && props.has(rec)) {
        // Place the blue recycling twin 0.74 m cleanly to the side away from nearby benches/props.
        const tx = -Math.sin(angle), ty = Math.cos(angle);
        const clear = (rx: number, ry: number) =>
          occupied.every((o) => (Math.abs(o.x - p.x) < 0.01 && Math.abs(o.y - p.y) < 0.01) || Math.hypot(o.x - rx, o.y - ry) >= 1.35);
        for (const side of [1, -1]) {
          const rx = p.x + tx * 0.74 * side, ry = p.y + ty * 0.74 * side;
          if (!clear(rx, ry)) continue;
          props.add(rec, rx, ry, angle, 1, 1, 1, groundAt(rx,ry));
          const sq = rec === 'park_rec_sq';
          recPlaques.push({ x: rx, y: ry, angle, lx: sq ? 0.268 : 0.288, lz: sq ? 0.57 : 0.55, w: sq ? 0.24 : 0.21, h: sq ? 0.24 : 0.21 });
          occupied.push({ x: rx, y: ry });
          break;
        }
      }
      continue;
    }
    if (props.add(MODEL[p.kind], p.x, p.y, p.angle, scale, 1, scale, z)) {
      if (p.kind === 'lamp') lamps.push({ x: p.x, y: p.y, h: z+LANTERN_Y });
      continue;
    }
    // Stand-in: a seat at the right height with a back.
    if (p.kind === 'bench') {
      const bx = -Math.cos(p.angle) * (BENCH_D / 2 - 0.05), by = -Math.sin(p.angle) * (BENCH_D / 2 - 0.05);
      boxes.add(p.x, z, p.y, .45, .45, BENCH_L, '#6b4a30', -p.angle);
      boxes.add(p.x + bx, z+.45, p.y + by, .06, .42, BENCH_L, '#6b4a30', -p.angle);
    }
  }
  addPetStations(city, props, petPlaques, dogPlaques, occupied);
  props.build(scene);
  heart.build(monuments);
  boxes.build(scene);
  basins.build(scene);
  buildParkPlaques(scene, recPlaques, recyclePlaqueMaterial(), 'Park recycling plaques');
  buildParkPlaques(scene, petPlaques, petStationSignMaterial(), 'Park pet station signs');
  buildParkPlaques(scene, dogPlaques, dogStationSignMaterial(), 'Park dog station signs');
  return lamps;
}
