import { reliefOf } from '../../../shared/world/districtRelief';
// The country's buildings, and the town's few others like them, generated (the user, 2026-12-06:
// buildings are made like the city's, from the ground they stand on, looking like Artist 3's models).
// Every city building with a generator (`gen`) is laid out from its footprint by the generators in
// this folder, seeded by its lot, so no two farmyards match: the farms' (world/farms.ts), a walled
// site's halls (world/walledSite.ts), the kept plots' sites (world/reserveSite.ts) and a place's own
// (ServiceSpec.gen: the children's home). Pieces that aren't buildings you go into are drawn the same
// way over what collides there: the prison's gate booth and towers, the salvage yard's shack. One mesh
// per look per lot, except a building you can walk into: it has its own, hidden while you're inside
// (the walk-in cutaway, hideable.ts). Lettering goes on as sign boards (signs.ts); December's pieces
// are shown in December only (holidayView.ts). The Blender models (render/farmView.ts,
// walledView.ts) are kept behind the dev flag `?ruralModels`.
import type * as THREE from 'three';
import type { Rect } from '../../../shared/math';
import { Rng } from '../../../shared/rng';
import { type Building, type City, Dir } from '../../../shared/world/cityTypes';
import type { FarmBuilding } from '../../../shared/world/farms';
import { ANGLE } from '../../../shared/world/walledSite';
import { farmView } from '../farmView';
import { decemberOnly } from '../holidayView';
import { boilerHouse, coldStore, plantHall, saleBarn } from './auction';
import { barn } from './barn';
import { farmhouse } from './farmhouse';
import { grainBin, machineShed, silo } from './farmYard';
import { childrensHome, shack } from './home';
import { booth, cellblock, messHall, tower } from './prison';
import { type Shapes, ShapeBatch, shapeMaterials } from './shapes';
import { placeSigns, type Sign } from './signs';

/** The dev flag that draws the Blender models instead. */
export const ruralModels = (): boolean => typeof location !== 'undefined' && new URLSearchParams(location.search).has('ruralModels');

/** What a generator makes: the building's faces, and its lettering and December pieces if any. */
type Made = Shapes | { s: Shapes; signs?: Sign[]; december?: Shapes };
/** Room around a building on its lot: behind it (m), and its lot's half width along the front. */
interface Room { back: number; half: number }

/** The generators, by a building's `gen`: L along the front, D deep (the whole footprint), h tall,
 *  `porch` m of D in front of the walls. */
const MAKERS: Record<string, (L: number, D: number, h: number, porch: number, rng: Rng, room: Room) => Made> = {
  farmhouse: (L, D, _h, porch, rng) => farmhouse(L, D, porch, rng),
  barn: (L, D, _h, _p, rng) => barn(L, D, rng),
  silo: (L, D, h, _p, rng) => silo(L, D, h, rng),
  bin: (L, D, h, _p, rng) => grainBin(L, D, h, rng),
  shed: (L, D, h, _p, rng) => machineShed(L, D, h, rng),
  cellblock: (L, D, h, _p, rng) => cellblock(L, D, h, rng),
  mess: (L, D, h, _p, rng) => messHall(L, D, h, rng),
  booth: (L, D, h, _p, rng) => booth(L, D, h, rng),
  tower: (L, D, h, _p, rng) => tower(L, D, h, rng),
  sale_barn: (L, D, h, _p, rng) => saleBarn(L, D, h, rng),
  plant: (L, D, h, _p, rng) => plantHall(L, D, h, rng),
  cold_store: (L, D, h, _p, rng) => coldStore(L, D, h, rng),
  boiler: (L, D, h, _p, rng) => boilerHouse(L, D, h, rng),
  shack: (L, D, h, _p, rng) => shack(L, D, h, rng),
  childrens_home: (L, D, h, _p, rng, room) => childrensHome(L, D, h, rng, room),
};

/** A footprint's size along the front and deep, for a building facing `angle`. */
function size(r: Rect, angle: number): [number, number] {
  const across = Math.abs(Math.cos(angle)) > Math.abs(Math.sin(angle));
  return across ? [r.y1 - r.y0, r.x1 - r.x0] : [r.x1 - r.x0, r.y1 - r.y0];
}

/** Draws every generated building and piece (or, with `?ruralModels`, the farms' and the walled
 *  sites' models instead of theirs). `open`: the buildings with a walk-in ground floor (by index).
 *  Returns the footprints of the pieces drawn over obstacles, whose boxes aren't drawn. */
export function ruralView(scene: THREE.Scene, city: City, open: ReadonlySet<number>): Set<Rect> {
  const covered = new Set<Rect>(), models = ruralModels();
  if (models) farmView(scene, city.farms ?? []);
  const index = new Map(city.buildings.map((b, i) => [b, i]));
  const mats = shapeMaterials(), yards = new Map<number, ShapeBatch>(), december = new ShapeBatch();
  const yardOf = (lot: number) => { let y = yards.get(lot); if (!y) yards.set(lot, (y = new ShapeBatch())); return y; };
  /** One building or piece: made, placed, its own meshes if it's a walk-in. */
  const draw = (gen: string, rect: Rect, h: number, angle: number, porch: number, lot: number, seed: number, b?: Building, room: Room = { back: 0, half: 0 }) => {
    const make = MAKERS[gen];
    if (!make) return false;
    const rng = new Rng(seed), [L, D] = size(rect, angle), bi = b ? index.get(b) ?? -1 : -1;
    // Walk-ins use the same exterior and openings as their room. Only
    // independent roof/porch assemblies belong in the rural batch.
    const trimOnly = bi >= 0 && open.has(bi) && gen !== 'farmhouse' && gen !== 'barn';
    if (trimOnly && !['plant','sale_barn','childrens_home'].includes(gen)) return true;
    const made = make(L, D, h, porch, rng, room), s = 'b' in made ? made : made.s;
    const x = (rect.x0 + rect.x1) / 2, y = (rect.y0 + rect.y1) / 2;
    const own = bi >= 0 && open.has(bi) ? new ShapeBatch() : yardOf(lot);
    const r = b?.rect ?? rect;
    const base = reliefOf(city)?.height((r.x0+r.x1)/2,(r.y0+r.y1)/2) ?? 0;
    if (!trimOnly) s.place(own.b, x, y, base, angle);
    if (!trimOnly && own !== yardOf(lot)) own.build(scene, mats, bi, lot);
    if (!('b' in made)) {
      if (made.signs?.length) placeSigns(scene, made.signs, x, y, base, angle);
      made.december?.place(december.b, x, y, base, angle);
    }
    return true;
  };
  // The farms: each building from its farm's seed, its footprint with the porch.
  const farmed = new Set<Building>();
  for (const f of city.farms ?? []) f.buildings.forEach((fb: FarmBuilding, i) => {
    farmed.add(fb.building);
    if (models || !fb.building.gen) return;
    const [, Db] = size(fb.building.rect, fb.angle), [, D] = size(fb.rect, fb.angle);
    draw(fb.building.gen, fb.rect, fb.h, fb.angle, D - Db, f.lot, Math.imul(f.lot + 1, 0x9e3779b1) ^ (i * 0x85ebca6b), fb.building);
  });
  // Every other generated building: its own front, or its lot's.
  city.buildings.forEach((b, bi) => {
    if (!b.gen || farmed.has(b)) return;
    const lot = city.lots[b.lot], front = (b.front ?? lot?.front ?? Dir.E) as Dir, r = b.rect;
    // Its lot's room behind it and either side (the children's home's yard).
    const L = lot?.rect, back = !L ? 0 : front === Dir.N ? L.y1 - r.y1 : front === Dir.S ? r.y0 - L.y0 : front === Dir.E ? r.x0 - L.x0 : L.x1 - r.x1;
    const half = !L ? 0 : (front === Dir.N || front === Dir.S ? L.x1 - L.x0 : L.y1 - L.y0) / 2;
    draw(b.gen, r, b.h, ANGLE[front], 0, b.lot, Math.imul(bi + 1, 0x9e3779b1), b, { back, half });
  });
  // Pieces over obstacles: the walled sites' booth and towers, the salvage yards' shacks.
  if (!models) {
    for (const s of city.walled ?? []) s.buildings.forEach((p, k) => {
      if (p.gen && !p.building && draw(p.gen, p.rect, p.h, p.angle, 0, s.lot, Math.imul(s.lot + 7, 0x9e3779b1) ^ k)) covered.add(p.rect);
    });
    for (const g of city.grounds ?? []) (g.junk ?? []).forEach((p, k) => {
      if (p.gen && draw(p.gen, p.rect, p.h, p.angle, 0, g.lot, Math.imul(g.lot + 3, 0x9e3779b1) ^ k)) covered.add(p.rect);
    });
  }
  for (const [lot, y] of yards) y.build(scene, mats, -1, lot);
  for (const m of december.build(scene, mats)) { m.visible = false; decemberOnly.push(m); }
  return covered;
}
