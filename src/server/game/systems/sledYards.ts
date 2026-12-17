// Snowmobiles in winter (vehicles on skis: shared/sim/sled.ts). Out in the country (ZoneSpec.sleds)
// a share of the homes keep one beside the house and a share of the farms one in the farmyard: out
// there while snow lies, put away in the shed the rest of the year (the record kept, `stored`). Each
// is the yard's own (owner `home:<lot>` / `farm:<lot>`), never counted as the household's car. And
// while there's snow on the ground the odd resident goes out riding one in traffic (population.ts),
// a sled that's gone again with the snow.
import { rectCx, rectCy, type Rect } from '../../../shared/math';
import { paletteFor, pedIndex, VEHICLES, vehicleIndex, ZONES } from '../../../shared/packs';
import type { VehicleSpec } from '../../../shared/packs/types';
import { Rng } from '../../../shared/rng';
import { onSkis } from '../../../shared/sim/kinds';
import { parkingFits } from '../ai/parking';
import { setTask } from '../ai/tasks';
import type { Census } from '../census';
import { seatPed, spawnPed, spawnVehicle } from '../factory';
import type { ResidentPool } from '../residentPool';
import type { Registration } from '../vehicleRegistry';
import type { World } from '../world';

/** Snow off the road (half inches) before they come out: 3 inches... */
const OUT = 6;
/** ...and they're put away again once it's down under half an inch. */
const IN = 1;
/** How often the yards are looked at (seconds). */
const EVERY = 5;

/** Whether snowmobiles are out: snow lying deep enough off the road (and not yet melted away). */
export const sledWeather = (w: World): boolean => (state.get(w)?.out ?? false) || w.snow.ground >= OUT;

const state = new WeakMap<World, { seeded: boolean; out: boolean; next: number }>();

export function tickSledYards(w: World, census: Census): void {
  let s = state.get(w);
  if (!s) state.set(w, (s = { seeded: false, out: w.snow.ground >= OUT, next: 0 }));
  if (w.time < s.next) return;
  s.next = w.time + EVERY;
  if (w.snow.ground >= OUT) offerSleighs(w);
  s.out = s.out ? w.snow.ground >= IN : w.snow.ground >= OUT;
  if (!s.seeded) { seed(w, census, s.out); s.seeded = true; }
  for (const r of [...w.registry.registrations()]) {
    if (!r.yard || r.holder || w.registry.liveVehicle(r.vin)) continue;
    if (r.yard === 'ride') { if (!s.out) w.registry.forget(r); continue; }
    // A yard's own, still where it's kept (not stolen off somewhere): out with the snow, away without.
    const home = Math.hypot(r.at.x - r.parked.x, r.at.y - r.parked.y) < 2;
    if (s.out) delete r.stored;
    else if (home && !r.taken) r.stored = true;
  }
}

/** A small hash of a lot's id: whether it keeps a snowmobile. */
const hash = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32; };

/** Every yard that keeps one and has none on record yet gets its own (the first time this world
 *  runs, and again after one's been wrecked). */
function seed(w: World, census: Census, out: boolean): void {
  const have = new Set([...w.registry.registrations()].filter((r) => r.yard === 'yard').map((r) => r.owner));
  const keep = (owner: string, model: string, spots: Pose[]) => {
    if (have.has(owner)) return;
    const spec = VEHICLES[vehicleIndex(model)];
    const at = spots.find((p) => parkingFits(w, spec, p));
    if (!at) return;
    const rng = new Rng(w.seed ^ Math.imul(owner.length + at.x * 7 + at.y * 13, 0x27d4eb2d));
    const r: Registration = { vin: yardVin(owner), model, owner, color: rng.pick(paletteFor(spec.colors)), hp: spec.hp, angle: at.angle,
      at: { x: at.x, y: at.y }, parked: { x: at.x, y: at.y }, taken: false, reported: false, disguised: false, yard: 'yard' };
    if (!out) r.stored = true;
    w.registry.keep(r);
  };
  const city = w.city;
  const homes = new Set(census.households.filter((h) => !h.gone).map((h) => h.lot));
  for (const lot of city.lots) {
    const sleds = ZONES[lot.zone]?.sleds;
    if (!sleds?.homes || !lot.building || !homes.has(lot.id) || hash(lot.id) >= sleds.homes) continue;
    keep('home:' + lot.id, sleds.model, beside(lot.building.rect, lot.rect, VEHICLES[vehicleIndex(sleds.model)]));
  }
  for (const farm of city.farms ?? []) {
    const sleds = ZONES[city.lots[farm.lot].zone]?.sleds;
    if (!sleds?.farms || !farm.yard || hash(farm.lot ^ 0x51ed) >= sleds.farms) continue;
    const spec = VEHICLES[vehicleIndex(sleds.model)];
    keep('farm:' + farm.lot, sleds.model, farm.buildings.slice(1).flatMap((b) => beside(b.rect, farm.yard!, spec)));
  }
}

/** A yard's sled's VIN, from the yard: the same every time, and it draws none from the VIN
 *  sequence (determinism.ts uuid), so every other vehicle's VIN is as it was. */
function yardVin(owner: string): string {
  let h = 0x811c9dc5;
  for (const ch of owner) h = Math.imul(h ^ ch.charCodeAt(0), 0x1000193);
  const x = (h >>> 0).toString(16).padStart(8, '0');
  return `${x}-5eed-4000-8000-${x}0000`;
}

type Pose = { x: number; y: number; angle: number };
/** Spots alongside a building's walls, inside `within`: tucked in by the house or the shed. */
function beside(b: Rect, within: Rect, spec: VehicleSpec): Pose[] {
  const gap = spec.width / 2 + 1.2, mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, m = spec.length / 2 + 0.5;
  return [
    { x: b.x1 + gap, y: my, angle: Math.PI / 2 }, { x: b.x0 - gap, y: my, angle: -Math.PI / 2 },
    { x: mx, y: b.y1 + gap, angle: 0 }, { x: mx, y: b.y0 - gap, angle: Math.PI },
  ].filter((p) => p.x - m > within.x0 && p.x + m < within.x1 && p.y - m > within.y0 && p.y + m < within.y1);
}

/** A resident out riding snowmobile `type` from lane spot `s` (traffic: population.ts), while
 *  there's snow for it; `driver` the archetype for one with none of their own. Their own sled, for
 *  the winter. */
export function sledRider(w: World, residents: ResidentPool | undefined, type: number, s: Pose, driver: number): void {
  if (!residents || !sledWeather(w) || !onSkis(VEHICLES[type])) return;
  const resident = residents.nearby(s.x, s.y, (r) => !w.registry.owned('ride:' + r.household)?.size);
  if (!resident) return;
  const v = spawnVehicle(w, type, s.x, s.y, s.angle, -1, { owner: 'ride:' + resident.household });
  const r = w.registry.get(v);
  if (r) r.yard = 'ride';
  v.body.vx = Math.cos(s.angle) * 8; v.body.vy = Math.sin(s.angle) * 8;
  const d = spawnPed(w, resident.archetype ? pedIndex(resident.archetype) : driver, s.x, s.y, s.angle);
  residents.bind(resident, d);
  v.authorizedDriver = d.id;
  seatPed(w, d, v, 0);
  setTask(d, 'drive');
}

// One of each rig per ranch per room. Keep the same team through thaws,
// split hitches and reconnects. A blocked yard can retry on the next pass.
const offered = new WeakMap<World, Set<string>>();
function offerSleighs(w: World): void {
  let out = offered.get(w);
  if (!out) offered.set(w, out = new Set());
  for (const g of w.city.grounds ?? []) {
    if (g.kind !== 'ranch' || !g.yard) continue;
    const yard = g.yard;
    const angle = Math.atan2(g.gate.y - rectCy(yard), g.gate.x - rectCx(yard));
    for (const id of ['bob_sleigh', 'cutter_sleigh']) {
      const key = g.place + ':' + id;
      if (out.has(key)) continue;
      const type = vehicleIndex(id), spec = VEHICLES[type];
      for (let i = 0; i < 24; i++) {
        const x = rectCx(yard) + (i % 6 - 2.5) * 4, y = rectCy(yard) + (Math.floor(i / 6) - 1.5) * 5;
        if (w.map.isWater(x, y) || !parkingFits(w, spec, { x, y, angle })) continue;
        spawnVehicle(w, type, x, y, angle).persistent = true;
        out.add(key);
        break;
      }
    }
  }
}
