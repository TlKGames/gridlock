// What a room's save holds: property ownership and player profiles, the census, the vehicle registry
// and the rest of the world. A room belongs to one universe (UNIVERSE.id); saves from another, or from
// an older save version, aren't loaded as they are. Where saves are kept is the store's business
// (db/store.ts: Postgres on the live servers, memory in the checks); this file is only their shape.
import { expandResident } from './residentCodec';
import type { Census } from './game/census';
import { savedCalendar } from './savedCalendar';
import { type SavedGear, type SavedPlaced, UNIVERSE } from '../shared/packs';

/** Bumped when the save format changes, or the city is laid out differently so property ids move
 *  (v2: the universe; v3: highway and railway corridors through the blocks; v4: no highways;
 *  v5: the merge with TlKGames' fork: census, vehicle registry, game day, waterfronts;
 *  v6: campus sites, the Swiftbox fulfillment center's run of blocks; v7: the census as families
 *  with ages, professions and means; v10: every lot along a street, world/frontage.ts; v11: the
 *  fishing harbor's district and its premises; v12: back alleys through the deep blocks,
 *  world/alleys.ts; v13: town squares, world/squares.ts; v14: the civic offices facing them, the bank
 *  and a diner there too, world/placegen.ts; v15: homeless camps under the L and their people,
 *  world/camps.ts, game/campCensus.ts; v16: Bayhaven half as wide again, running on east into the
 *  country, world/worldSpec.ts MAP_W; v17: the country laid out there, suburbs to farmland, with
 *  plots kept for places to come, world/farms.ts, reserves.ts; v18: the schools, the children's
 *  home and the public works yard, which took lots and moved the places after them, 2026-12-06;
 *  v19: the speedway on its reserved plot, world/circuit.ts, 2026-12-06; v20: worlds kept in
 *  Postgres with server-held characters, docs/ACCOUNTS-DB.md, 2026-12-08); pre-v20 saves are left
 *  unread (what players bought is settled into their profiles: server/reset.ts). */
// v21 changes only the disk spelling of common resident fields. Upgrade
// v20 in memory before the city-layout checks, without resetting the world.
// v22 adds sparse health records. Both previous layouts retain their city.
export const SAVE_VERSION = 22;

export interface SavedProfile {
  hearing?: import('./game/systems/hearings').CourtCase;
  fines?: import('../shared/fines').FineCase[];
  fleet?: import('./game/systems/commercial').FishingBoat;
  fishingDue?: number;
  fishing?: import('../shared/fishing').FishingBook;
  journal?: import('../shared/conversations').Encounter[];
  name?: string; cash: number; bank?: number; garage: number[]; owned: number[]; felonies?: Record<string, number>; crimes?: Record<string, number>; deaths: number; xp?: number; skills?: Record<string, number>; respect?: Record<string, number>; met?: string[]; gear?: SavedGear; cover?: import('../shared/packs/characters').CarCover;
  /** A horse owner's spare tack and grooming kit (server systems/tackStore.ts). */
  tack?: { id: string; colour: number }[]; groom?: boolean;
  /** What they've done to the sidewalk robots (server systems/roverTrouble.ts). */
  robots?: import('../shared/packs/characters').RobotRecord;
  /** What the tuning garage's done to their cars (server systems/carMods.ts). */
  mods?: import('../shared/packs/garageTypes').CarModsOf[];
  /** Owed from a reset (server/reset.ts): paid into the bank when they next join, with `notes` told them. */
  refund?: number; notes?: string[];
  /** Texts sent while they were away ([from, body]), delivered when they next join (game/movingOut.ts). */
  texts?: [string, string][];
  /** When this game last cleared what they held, their character started over (server/startOver.ts). */
  reset?: number }

export interface RoomSave {
  atlas?:import('./crossing').Atlas;
  voyage?: import('./game/systems/voyage').VoyageSave;
  warehouse?: import('./game/systems/warehouse').WarehouseSave;
  cultivation?: import('./game/systems/cultivation').FieldRecord[];
  census?: Census;
  vehicles?: import('./game/vehicleRegistry').Registration[];
  version: typeof SAVE_VERSION;
  universe: string;
  seed: number;
  suburbanLayout?: 1 | 2;
  mode?: string;
  /** The host's server settings (shared/roomSettings.ts). */
  settings?: Partial<import('../shared/roomSettings').RoomSettings>;
  /** A cheat has been used in this game (World.cheated): it stays marked. */
  cheated?: boolean;
  gameDay?: number;
  /** Days the calendar runs ahead of the game day (World.calendarShift: a starting month, the `month` cheat). */
  calendarShift?: number;
  /** Snow off the roads, in half inches. Omitted for bare ground and older saves. */
  salvage?: import('../shared/protocol').SalvageSave;
  storm?: import('./game/systems/stormSurge').StormSave;
  flyover?: import('./game/systems/flyover').FlightSave;
  groundSnow?: number;
  fences?: [string, number, number][];
  /** Older saves kept the month length here. New saves include it in settings. */
  daysPerMonth?: number;
  gameMinutes: number;
  /** Owned property: [property id, owner key, what it cost, its name] (the last two for a reset to
   *  refund it: server/reset.ts; saves before 2026-12-04 have only the first two). */
  owners: [number, string, number?, string?][];
  /** Business safes: [property id, dollars]. */
  safes?: [number, number][];
  /** What players keep at their properties (game/items/stashes.ts): [owner|place, the grid's things]. */
  stashes?: [string, SavedPlaced[]][];
  /** What players have put down in their rooms (game/items/placements.ts). */
  grow?: import('./game/grow').GrowSave;
  optics?: import('./game/items/optics').SavedTripod[];
  placed?: import('./game/items/placements').SavedThing[];
  /** The zoos' books (game/zoo/zooBook.ts). */
  zoos?: import('./game/zoo/zooBook').SavedZoo[];
  /** The districts' property markets and their recent days (game/sellestimate.ts). */
  estimates?: import('./game/sellestimate').SavedEstimates;
  /** Players' own listings, offers and money owed back (game/sellowDeals.ts). */
  deals?: import('./game/sellowDeals').SavedDeals;
  /** Owned services' books (game/ownedServices.ts: a ranch). */
  owned?: import('./game/ownedServices').SavedOwned[];
  /** Players' crews (game/systems/crews.ts): [member's key, crew id, name]. */
  crews?: [string, string, string][];
  /** Bail paid in full, owed back (game/systems/bail.ts): [payer's key, dollars, when, prisoner]. */
  bails?: [string, number, number, string][];
  /** The race offices' best-laps boards (game/systems/races.ts): course key → [name, seconds]. */
  races?: import('../shared/race').BestLaps;
  /** The bars' jukeboxes (game/systems/jukeboxQueue.ts): what's on, what's waiting, what played lately. */
  jukeboxes?: import('./game/systems/jukeboxQueue').SavedBox[];
  /** The arcade cabinets' high-score tables (game/systems/arcade.ts). */
  arcade?: import('./game/systems/arcade').SavedBoard[];
  profiles: Record<string, SavedProfile>;
}

/** A save's text read back: null when it's damaged (cut short, garbled, no header, ownership list or
 *  profiles), never half a world. */
export function parseSave(text: string): Partial<RoomSave> | null {
  try {
    const data = JSON.parse(text);
    if (!data || !Number.isFinite(data.seed) || !Number.isFinite(data.gameMinutes)
        || !Array.isArray(data.owners) || !data.profiles || typeof data.profiles !== 'object'
        || Array.isArray(data.profiles)) return null;
    if (data.version === 20) data.version = SAVE_VERSION;
    else if (data.version === 21 || data.version === SAVE_VERSION) {
      if (data.census?.residents) data.census.residents = data.census.residents.map(expandResident);
      data.version = SAVE_VERSION;
    }
    if (data.version === SAVE_VERSION && Array.isArray(data.vehicles)) {
      for (const r of data.vehicles) {
        r.taken ??= false;
        r.reported ??= false;
        r.disguised ??= false;
      }
    }
    return data;
  } catch { return null; }
}

/** Whether a save is this server's to load as it is: this save version and universe (and city seed,
 *  when given), with a readable calendar. */
export const loadable = (data: Partial<RoomSave>, seed?: number): data is RoomSave =>
  data.version === SAVE_VERSION && data.universe === UNIVERSE.id && (seed === undefined || data.seed === seed) && !!savedCalendar(data);
