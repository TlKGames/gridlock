// Starting a character over (docs/RESET-CHARACTER.md): their name, look, voice and hardcore rules
// stay; everything they'd earned and bought goes, in every game (the one exception to "bought is
// owned": it's the player's own choice). The browser clears what it keeps (lobby/characterStore.ts
// startOver). The store records when (db/store.ts markStartedOver), and each game clears what the
// character held in it from before then, the next time the game opens or they come into it
// (Room.clearStartedOver): their places go back on the market, unpaid (the same places
// server/reset.ts settles when a world starts over, without the refunds).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { type CharacterSave, RULES } from '../shared/packs';
import { accountOf, answer, guarded, readJson } from './http';
import { inside, lockedBy } from '../shared/hardcore';
import type { Census } from './game/census';
import { removeVehicle } from './game/factory';
import type { FirmBook } from './game/firmBook';
import type { HousingMarket } from './game/housing';
import type { Inventory } from './game/items/inventory';
import type { Placements } from './game/items/placements';
import { trunkVin } from './game/items/trunks';
import type { MovingOut } from './game/movingOut';
import type { OwnedServices } from './game/ownedServices';
import type { Rentals } from './game/rentals';
import type { SellowDeals } from './game/sellowDeals';
import type { Business } from './game/systems/business';
import type { Crews } from './game/systems/crews';
import type { Economy } from './game/systems/economy';
import type { World } from './game/world';
import type { ZooBook } from './game/zoo/zooBook';
import type { SavedProfile } from './persist';
import type { Store } from './db/store';
import { whileHeld } from './lobbyJoin';

/** Starts a character of `universe` over, from now; or why not: One Life has ended them, or they're
 *  serving time (Jail Time). Their rules stay as they are. Recorded in the store before the browser's
 *  told (and clears its copy). */
export async function startOver(store: Store, id: string, universe: string, now = Date.now(), fresh?: CharacterSave): Promise<string | null> {
  const fate = await store.fate(id, universe);
  if (lockedBy(fate) === 'dead') return 'They\'re dead, and One Life is for good.';
  if (lockedBy(fate) === 'gone') return 'They checked out. They\'re done for good.';
  if (inside(fate, now)) return 'They\'re serving time. They can start over once they\'re out.';
  if (fresh) await store.resetCharacter(id, fresh, now);
  else await store.markStartedOver(id, universe, now);
  return null;
}

/** What a game holds for its players (the room's books). */
export interface Holdings {
  world: World; census?: Census; profiles: Record<string, SavedProfile>;
  econ: Economy; business: Business; housing?: HousingMarket; rentals?: Rentals; firms: FirmBook; zoos: ZooBook;
  owned: OwnedServices; deals: SellowDeals; crews: Crews; placements: Placements; items: Inventory; movingOut: MovingOut;
}

/** Everything `key` held in this game goes: places back on the market (a lease of theirs ended,
 *  others' offers on their listings handed back), their crew, cars, stashes, safe deposit box and
 *  the things they'd set down (anyone else's on top of those going to that player's box), what the
 *  townsfolk felt about them; their profile here starts again, marked as cleared up to `at`. */
export function clearHoldings(r: Holdings, key: string, at: number): void {
  const w = r.world;
  // Their places, each the way its own sale leaves it (what's kept there is cleared below).
  r.rentals?.release(key);
  r.housing?.release(key);
  for (const [id, owner] of [...r.econ.owners]) if (owner === key) { r.econ.owners.delete(id); r.business.safes.delete(id); }
  r.firms.release(key);
  r.zoos.release(key);
  r.owned.release(key);
  r.deals.release(key);
  r.crews.release(key);
  for (const lot of r.placements.lotsOf(key)) r.movingOut.vacate(key, `${key}|-`, lot, '');
  // Their cars, and what's in the trunks.
  const vins = new Set<string>();
  for (const car of [...(w.registry.owned('player:' + key) ?? [])]) {
    vins.add(car.vin);
    const v = w.registry.liveVehicle(car.vin);
    if (v) removeVehicle(w, v);
    if (!v || car.hangar) w.registry.forget(car);
  }
  r.items.stashes.prune((k) => !k.startsWith(key + '|') && !vins.has(trunkVin(k) ?? ''));
  for (const res of r.census?.residents ?? []) { delete res.feelings?.[key]; delete res.spent?.[key]; }
  const name = r.profiles[key]?.name;
  r.profiles[key] = { ...(name ? { name } : {}), cash: RULES.startCash, garage: [], owned: [], felonies: {}, deaths: 0, reset: at };
}

/** POST /api/start-over `{ id, universe }` (the Characters screen): 200 `{ ok }`, or `{ error }`
 *  saying why not (in a game right now: the game would save the old progress back over it). */
export function startOverRoute(req: IncomingMessage, res: ServerResponse, url: URL, store: Store, playing: (id: string) => boolean, universes: ReadonlySet<string>): boolean {
  if (url.pathname !== '/api/start-over') return false;
  if (req.method !== 'POST') { answer(res, 405, { error: 'POST only.' }); return true; }
  guarded(res, 'starting over', async () => {
    // Only the account that owns the character (http.ts accountOf: the browser's key).
    const account = await accountOf(req, res, store);
    if (!account) return;
    const m = (await readJson(req, 1024)) as { id?: unknown; universe?: unknown } | null;
    const id = String(m?.id ?? '').replace(/[^\w-]/g, '').slice(0, 40), universe = String(m?.universe ?? '');
    const c = id && universes.has(universe) ? await store.ownedCharacter(account.id, id) : null;
    if (!c || c.universe !== universe) { answer(res, 404, { error: 'No such character.' }); return; }
    // In a game on this server, or on another (a deploy's overlap): its save would undo this.
    const held = await whileHeld(store, id, playing, async () => {
      const current = await store.ownedCharacter(account.id, id);
      if (!current) return 'No such character.';
      return startOver(store, id, universe, Date.now(), startedOver(current));
    });
    if ('busy' in held) { answer(res, 409, { error: 'They\'re in a game right now. Leave it first.' }); return; }
    if (held.done) { answer(res, 409, { error: held.done }); return; }
    answer(res, 200, { ok: true, character: await store.ownedCharacter(account.id, id) });
  });
  return true;
}

/** The character as starting over leaves them: who they are stays, what they'd earned goes. */
export function startedOver(c: CharacterSave): CharacterSave {
  const { id, universe, name, originalName, look, voice, created, lastPlayed, played, days, lastDay, rules, fate, identity } = c;
  return { id, universe, name, originalName, look, voice, created, lastPlayed, played, days, lastDay, rules, fate,
    ...(identity ? { identity: { changes: identity.changes, namesAt: {} } } : {}),
    cash: RULES.startCash, bank: 0, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {} };
}
