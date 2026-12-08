// A room reset (persist.ts staleRoom: an older SAVE_VERSION, another city's layout) starts the world
// over, never what players bought: the user's rule is that anything bought is never lost, a restart
// included (One Life's death the one exception). What was theirs in the old world is settled into
// their room profile:
//   - their places (property, homes, a zoo with its animals and stands, firms, a ranch) refunded what they cost, with the
//     cash in a business's safe or a zoo's till, paid into the bank when they next join;
//   - the bought things they kept at those places, in their cars' trunks or set down in their rooms
//     held in a safe deposit box, opened at any bank (items/stashes.ts). Found things go with the
//     world;
//   - their own cars, trucks, trailers and horses, the very ones (VIN, paint, wear, a horse's tack),
//     kept in storage, to be called from the phone's Cars app (systems/carDelivery.ts) or, a horse,
//     whistled for (systems/horseboxes.ts storedHorse), free; no home needed.
// Each is told what happened when they next join (room.ts join, profile `notes`).
import { PROPERTIES, RULES, SERVICES, type SavedPlaced, VEHICLES } from '../shared/packs';
import type { ZooSpec } from '../shared/packs/zooTypes';
import { firmPrice, staffOf } from './game/firms';
import { isBought, isGun, newGrid, placeIn, type Thing } from './game/items/gear';
import { loadGrid, loadThing, saveGrid } from './game/items/gearSave';
import { depositKey, isDepositOf } from './game/items/stashes';
import { trunkVin } from './game/items/trunks';
import type { RoomSave, SavedProfile } from './persist';
import type { Registration } from './game/vehicleRegistry';
import { loadRefunds } from './game/systems/bail';

const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const ZOOS = SERVICES.flatMap((s) => (s.zoo ? [s.zoo] : [])) as ZooSpec[];
/** What a place cost when an old save didn't say (before 2026-12-04): the dearest of its kind, so
 *  nobody gets back less than they paid. */
const DEAREST_PROPERTY = Math.max(0, ...PROPERTIES.map((p) => p.price ?? 0));
const DEAREST_ZOO = Math.max(0, ...ZOOS.map((z) => z.price));
const DEAREST_OWNED = Math.max(0, ...SERVICES.map((s) => s.owned?.price ?? 0));
const animalPrice = (animal: string) => Math.max(0, ...ZOOS.flatMap((z) => z.species.filter((s) => s.animal === animal).map((s) => s.price)));
const standPrice = (id: string | null) => Math.max(0, ...ZOOS.flatMap((z) => z.stands.filter((s) => s.id === id).map((s) => s.price)));

export interface Settled { profiles: Record<string, SavedProfile>; stashes: [string, SavedPlaced[]][]; vehicles: Registration[] }

/** Players' own vehicles out of the old world, each the same one (its VIN, paint, wear and tack)
 *  put away in storage, nowhere in the new city till it's called for. A wreck stays with the old
 *  world (its insurance pays out: systems/insurance.ts); households' cars go with their census. */
function storedCars(old: Partial<RoomSave>): Registration[] {
  const mine = (old.vehicles ?? []).filter((r) => r?.owner?.startsWith('player:') && r.hp > 0 && VEHICLES.some((v) => v.id === r.model));
  const kept = new Set(mine.flatMap((r) => [r.vin, ...(r.freight ? [r.freight.vin] : [])]));
  return mine.map((r): Registration => ({
    vin: r.vin, model: r.model, color: r.color, hp: r.hp, angle: 0, at: { x: 1, y: 1 }, parked: { x: 1, y: 1 },
    owner: r.owner, taken: false, reported: false, disguised: false, stored: true,
    ...(r.freight ? { freight: { ...r.freight, owner: r.owner, taken: false, reported: false, disguised: false } } : {}),
    ...(r.trailerAngle !== undefined ? { trailerAngle: r.trailerAngle } : {}),
    ...(r.parts ? { parts: [...r.parts] } : {}), ...(r.dents ? { dents: [...r.dents] } : {}),
    ...(r.tack ? { tack: structuredClone(r.tack) } : {}),
    ...(r.car ? { car: r.car } : {}), // which of the player's cars (its saved parts: systems/carMods.ts)
    ...(r.boxedIn && kept.has(r.boxedIn) ? { boxedIn: r.boxedIn } : {}),
  }));
}

/** Ownership belongs to each item, not just its container. Keep a purchased container intact
 *  once; otherwise recover purchased descendants from the found container that is going away. */
function boughtWithin(t: Thing): Thing[] {
  if (isBought(t)) return [t];
  return isGun(t) ? [] : (t.grids ?? []).flatMap((g) => g.at.flatMap((p) => boughtWithin(p.t)));
}

/** `why` opens each note: the city changed, or the game was deleted (server/deleteGame.ts). */
export function settle(old: Partial<RoomSave>, why = 'The city changed'): Settled {
  const profiles: Record<string, SavedProfile> = {};
  for (const [key, p] of Object.entries(old.profiles ?? {})) if (p && typeof p === 'object') profiles[key] = { ...p, owned: [] };
  const profile = (key: string) => (profiles[key] ??= { cash: RULES.startCash, garage: [], owned: [], felonies: {}, deaths: 0 });
  const refund = (key: string, sum: number, note: string) => {
    const p = profile(key);
    p.refund = (p.refund ?? 0) + Math.max(0, Math.round(sum));
    (p.notes ??= []).push(note);
  };

  // The new city has no old listings. Return outstanding bids and unpaid proceeds, including rent.
  for (const offer of old.deals?.offers ?? []) {
    refund(offer.from, offer.amount, `${why}: your outstanding offer of ${$(offer.amount)} was returned to your bank.`);
  }
  for (const [key, amount] of old.deals?.due ?? []) {
    refund(key, amount, `${why}: the ${$(amount)} owed to you through ${RULES.listings.name} was paid into your bank.`);
  }

  // The old world's refund clock is going away. Settle every still-outstanding full bail now;
  // bondsman fees are not in this ledger, and refunds already returned have been removed from it.
  for (const [key, amount, , name] of loadRefunds(old.bails)) {
    refund(key, amount, `${why}: your full bail for ${name}, ${$(amount)}, was returned to your bank.`);
  }

  // Property, and the cash in its safe.
  const safes = new Map(old.safes ?? []);
  for (const [id, key, price, name] of old.owners ?? []) {
    const paid = price ?? DEAREST_PROPERTY, safe = safes.get(id) ?? 0;
    refund(key, paid + safe, `${why}: ${name ?? 'your property'} was refunded ${$(paid)}${safe ? `, and its safe's ${$(safe)}` : ''}, into your bank.`);
  }
  // Homes off the housing market: what was paid (the dearest listed then, if the save didn't keep it).
  const census = old.census;
  const listed = Math.max(0, ...(census?.households ?? []).map((h) => h.sale?.price ?? 0)) || DEAREST_PROPERTY;
  for (const h of census?.households ?? []) {
    if (!h.owner || h.gone) continue;
    refund(h.owner, h.paid ?? listed, `${why}: your home (unit ${h.unit}) was refunded ${$(h.paid ?? listed)} into your bank.`);
  }
  // Firms bought from their owners: what they'd fetch at the old payroll.
  if (census?.firms) {
    const staff = staffOf(census);
    for (const f of census.firms) {
      if (!f.player) continue;
      const paid = firmPrice(f, staff.get(f.id) ?? []);
      refund(f.player, paid, `${why}: ${f.name} was refunded ${$(paid)} into your bank.`);
    }
  }
  // A zoo, the animals bought into it, the stands put up and its till.
  for (const z of old.zoos ?? []) {
    if (!z.owner) continue;
    const animals = (z.pens ?? []).reduce((s, [animal, count]) => s + animalPrice(animal) * count, 0);
    const stands = (z.stands ?? []).reduce((s, id) => s + standPrice(id), 0);
    refund(z.owner, DEAREST_ZOO + animals + stands + z.till, `${why}: your zoo was refunded ${$(DEAREST_ZOO)}${animals ? `, its animals ${$(animals)}` : ''}${stands ? `, its stands ${$(stands)}` : ''}${z.till ? `, its till ${$(z.till)}` : ''}, into your bank.`);
  }

  // Other services bought at their counters (a ranch: game/ownedServices.ts), and their tills. The
  // save keeps no price: the dearest of them.
  for (const o of old.owned ?? []) {
    if (!o?.owner) continue;
    const till = Math.max(0, o.till ?? 0);
    refund(o.owner, DEAREST_OWNED + till, `${why}: your business was refunded ${$(DEAREST_OWNED)}${till ? `, its till ${$(till)}` : ''}, into your bank.`);
  }

  // Bought things kept at their places, in their cars' trunks, set down in their rooms; and what was
  // already in a deposit box.
  const held = new Map<string, Thing[]>();
  const hold = (owner: string, t: Thing | null) => { if (t) (held.get(owner) ?? held.set(owner, []).get(owner)!).push(t); };
  const carOwner = new Map((old.vehicles ?? []).filter((r) => r.owner.startsWith('player:')).map((r) => [r.vin, r.owner.slice('player:'.length)]));
  for (const [key, rows] of old.stashes ?? []) {
    const vin = trunkVin(key), owner = vin ? carOwner.get(vin) : key.split('|')[0];
    if (!owner) continue;
    const m = /\|(\d+)x(\d+)$/.exec(key), deposit = isDepositOf(key, owner);
    for (const p of loadGrid(rows, m ? [Number(m[1]), Number(m[2])] : RULES.stashGrid).at) {
      for (const t of deposit ? [p.t] : boughtWithin(p.t)) hold(owner, t);
    }
  }
  for (const [id, , , , , owner, bought] of old.placed ?? []) if (bought) hold(owner, loadThing({ i: id, b: 1 }, { left: 1e6 }));

  const stashes: [string, SavedPlaced[]][] = [];
  for (const [owner, things] of held) {
    const g = newGrid(RULES.stashGrid);
    for (const t of things) {
      // The box is as big as it needs to be: another stash's height at a time.
      for (let grow = 0; !placeIn([g], t) && grow < 64; grow++) g.h += RULES.stashGrid[1];
    }
    if (!g.at.length) continue;
    stashes.push([depositKey(owner, g), saveGrid(g)]);
    profile(owner);
    (profiles[owner].notes ??= []).push(`${why}: ${g.at.length} thing${g.at.length === 1 ? '' : 's'} you'd bought ${g.at.length === 1 ? 'is' : 'are'} in a safe deposit box at any bank.`);
  }
  const vehicles = storedCars(old);
  // Told by kind: what's driven or towed is brought when called for, a trailer too
  // (systems/carDelivery.ts); a horse comes to the whistle (systems/horseboxes.ts storedHorse).
  const names = new Map<string, [string[], string[]]>();
  for (const r of vehicles) {
    const key = r.owner.slice('player:'.length), spec = VEHICLES.find((v) => v.id === r.model)!;
    const lists = names.get(key) ?? names.set(key, [[], []]).get(key)!;
    lists[spec.comesWhenCalled ? 1 : 0].push(spec.name);
  }
  const yours = (list: string[]) => list.length === 1 ? `your ${list[0]} is` : `your ${list.slice(0, -1).join(', ')} and ${list.at(-1)} are`;
  for (const [key, [called, horses]] of names) {
    profile(key);
    const one = (list: string[], a: string, many: string) => list.length === 1 ? a : many;
    if (called.length) (profiles[key].notes ??= []).push(`${why}: ${yours(called)} in storage, just as you left ${one(called, 'it', 'them')}. Call for ${one(called, 'it', 'them')} from the Cars app on your phone, free.`);
    if (horses.length) (profiles[key].notes ??= []).push(`${why}: ${yours(horses)} in the stables, just as you left ${one(horses, 'it', 'them')}. Whistle and ${one(horses, 'it comes', 'they come, one at a time,')} to you, or call for ${one(horses, 'it', 'each')} from the Cars app on your phone, free.`);
  }
  return { profiles, stashes, vehicles };
}
