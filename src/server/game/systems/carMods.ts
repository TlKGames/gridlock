// The tuning garage at the body shop (shared/garage.ts says what fits what): a part fitted to the car
// you drove in, paid for unless the car has it already. A player's own car keeps what's done to it,
// paint included: it's saved with the character, one entry a car, and put back on that car in any
// room they join (applyMods, from carDelivery.ts ensureOwned).
import { rating } from '../../../shared/race';
import { VERBS } from '../../../shared/verbs';
import { inPitBox, PIT_STOP_SPEED } from '../../../shared/world/circuit';
import { tunable } from '../../../shared/sim/kinds';
import { SERVICES } from '../../../shared/packs';
import { fitted, has, partById, plain, takes, withPart } from '../../../shared/garage';
import type { CarMods, CarModsOf, CarPart } from '../../../shared/packs/garageTypes';
import { newVin, type Registration } from '../vehicleRegistry';
import type { Place } from '../../../shared/world/cityTypes';
import type { Ped, Player, Vehicle } from '../entities';
import type { World } from '../world';

/** Fits part `id` to the car `p` is driving in the shop or pit boxes at `place`. Null: done (or already on). */
export function fitPart(w: World, pl: Player, p: Ped, place: Place, id: string, pay: (price: number) => boolean): string | null {
  const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
  const service = VERBS[SERVICES[place.spec].verb].tunes;
  if (!service || !v || p.seat !== 0) return 'Drive in first.';
  if (v.raceLoaner) return 'Speedway loaners cannot be modified.';
  if (service === 'pit') {
    const site = w.city.circuits?.find((c) => c.lot === place.lot && c.service === place.spec);
    const { x, y, vx, vy } = v.body;
    if (!site || !inPitBox(site, x, y) || Math.hypot(vx, vy) > PIT_STOP_SPEED) return 'Stop in a marked pit box.';
    if (!tunable(v.spec)) return 'This vehicle cannot use the pits.';
  }
  const part = partById(id);
  if (!part || !takes(v.spec, part)) return 'That does not fit this vehicle.';
  if (service === 'pit' && part.slot === 'finish') return 'Paint is available at a body shop.';
  if (fitted(v.spec, v.mods, part.slot) === part) return part.nitro ? refill(w, pl, v, part.nitro, pay) : null;
  const next = withPart(v.mods, part);
  if (v.raceLimit !== undefined && rating(v.spec, next) > v.raceLimit) return 'This part exceeds the race rating limit.';
  const free = has(v.mods, part);
  if (!free && !pay(part.price)) return 'Not enough money.';
  v.mods = next;
  keepMods(w, pl, v);
  w.notify('money', free ? `${part.name} fitted` : `${part.name} fitted · -$${part.price.toLocaleString('en-US')}`, pl);
  return null;
}

/** The nitrous kit's already on: its bottle filled up, if it isn't full. */
function refill(w: World, pl: Player, v: Vehicle, nitro: NonNullable<CarPart['nitro']>, pay: (price: number) => boolean): string | null {
  if ((v.mods?.nitro ?? 0) >= nitro.seconds - 0.01) return 'The bottle\'s full.';
  if (!pay(nitro.refill)) return 'Not enough money.';
  v.mods = { fit: {}, own: [], ...v.mods, nitro: nitro.seconds };
  keepMods(w, pl, v);
  w.notify('money', `Nitrous refilled · -$${nitro.refill.toLocaleString('en-US')}`, pl);
  return null;
}

/** A new coat of paint: a player's own car keeps it. */
export function keepPaint(w: World, pl: Player, v: Vehicle): void {
  if (!mine(w, pl, v)) return;
  v.mods = { fit: {}, own: [], ...v.mods, color: v.color };
  keepMods(w, pl, v);
}

/** Whether `v` is one of the player's own cars. */
const mine = (w: World, pl: Player, v: Vehicle): boolean => w.registry.get(v)?.owner === 'player:' + pl.ownerKey;

/** The car's mods onto the character (its own entry, by which car it is) and its registration: no
 *  other car, not even one of the same model, gets them. */
function keepMods(w: World, pl: Player, v: Vehicle): void {
  const r = w.registry.get(v);
  if (!r || r.owner !== 'player:' + pl.ownerKey) return;
  const mods = plain(v.mods) ? undefined : v.mods;
  const list = pl.mods ??= [];
  const id = r.car ??= newVin();
  const i = list.findIndex((e) => e.id === id);
  if (mods) {
    if (i >= 0) list[i].mods = mods; else list.push({ model: r.model, id, mods });
    r.mods = mods;
    if (mods.color !== undefined) r.color = mods.color;
  } else {
    if (i >= 0) list.splice(i, 1);
    delete r.mods;
  }
}

/** The character's mods onto their cars in this room (on joining): each entry onto the car it was
 *  on here before (its registration's `car`), the same every rejoin, restart and new city. One this
 *  room hasn't seen on (a car from another room, a wreck's replacement) goes on one of theirs of
 *  that model this room doesn't know yet, else on one of theirs with nothing on it, and is that
 *  car's from then on. Every car of theirs here is known after. Registrations and any out in the street. */
export function applyMods(w: World, pl: Player): void {
  const list = pl.mods ?? [];
  for (const e of list) e.id ??= newVin();
  // A wreck still lying in the street isn't theirs any more (its replacement takes what it had).
  const cars = [...w.registry.owned('player:' + pl.ownerKey) ?? []].filter((r) => !r.hangar && !w.registry.liveVehicle(r.vin)?.wrecked);
  const on = new Map<Registration, CarModsOf>(), taken = new Set<CarModsOf>();
  const put = (r: Registration, e: CarModsOf) => { on.set(r, e); taken.add(e); r.car = e.id; };
  for (const r of cars) {
    const e = r.car ? list.find((x) => x.id === r.car && x.model === r.model) : undefined;
    if (e && !taken.has(e)) put(r, e);
  }
  for (const unknown of [true, false]) for (const r of cars) {
    if (on.has(r) || !r.car !== unknown) continue;
    const e = list.find((x) => !taken.has(x) && x.model === r.model);
    if (e) put(r, e);
  }
  for (const r of cars) {
    r.car ??= newVin();
    const mods: CarMods | undefined = on.get(r)?.mods;
    const live = w.registry.liveVehicle(r.vin);
    if (mods) r.mods = mods; else delete r.mods;
    if (live) live.mods = mods;
    if (mods?.color !== undefined) { r.color = mods.color; if (live) live.color = mods.color; }
  }
}
