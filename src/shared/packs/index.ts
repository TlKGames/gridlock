// Pack registry: everything the engine reads about the installed universe, plus id -> index
// lookups. Index order is the wire format. One universe per process (a server room worker, a
// browser page, a script): installUniverse fills these exports in place, before any game module
// that reads them at load time is imported. Node scripts get Bayhaven by default.
import { DEFAULT_UNIVERSE } from '../../universes';
import { installCalls } from './calls';
import { installChatter } from './chatter';
import { installLooks } from './characters';
import { installWorld } from '../world/worldSpec';
import { DEFAULT_RESPECT, DEFAULT_RULES, type Respect, type Rules } from './defaults';
import type { BareRides, HorseGoodSpec, TackSpec } from './tackTypes';
import type { CarPart, GarageHeading } from './garageTypes';
import type {
  AmbienceSpec, Behaviour, ChoirSpec, CrimeKind, CrimeSpec, DistrictSpec, FactionSpec, FixtureSpec, FriendSpec, GameMode, InteriorLayout, InteriorPlan, MissionSpec, PedArchetype, TableSpec, VenueSpec,
  FirmSpec, ItemSpec, ProfessionSpec, PropertySpec, RadioStation, ReserveSpec, RinkSpec, RoleCrew, WeightedId, ServiceCall, ServiceSpec, SkySpec, SquareSpec, CampSpec, HedgeSpec, StreetNamePool, StreetPropSpec, StudioSpec, Universe, VehicleSpec, WantedLevel, WeaponPart, WeaponSpec, ZoneSpec,
} from './types';

export { CALLERS, CALLS, type Caller, type CallSituation, cleanVoice, MENTOR_CALLER, MENTOR_REMINDER_DISMISSED, namedClip, PEOPLE_CONTACTS, DEFAULT_VOICE, GANG_CALLERS, genderOf, PLAYER_LINES, PLAYER_SAYS, PLAYER_VOICES, type PlayerSituation, type Turn, type Voice, VOICE_SAMPLE, WELCOME_CALLER, YOU, youLineId } from './calls';
export { CHARACTER_LOOKS, type CharacterLast, type CharacterProgress, type CharacterSave, type CharLook, cleanLook, cleanName, COLOUR_KEYS, DEFAULT_LOOK, LOOK_KEYS, type LookKey, type LookPart, MAX_CHARACTERS, NAME_PARTS, type PlayedGame, type SavedGear, type SavedPlaced, type SavedThing } from './characters';
export type { Respect, Rules } from './defaults';
export type * from './types';
export type * from './garageTypes';
export { PART_SLOTS } from './partTypes';
export { CHATTER, type Chatter, type Mood } from './chatter';

/** The installed universe's id, name and blurb (saves and characters are tagged with the id), the
 *  ambience that follows what's around you (client audio/ambience.ts), its night sky (render/starMap.ts)
 *  and its carolers (server kids/choir.ts). */
const DEFAULT_SKY: SkySpec = { latitude: 40, stars: 4.5 };
export const UNIVERSE: { id: string; name: string; blurb: string; contentDir: string; ambience?: AmbienceSpec; sky: SkySpec; choir?: ChoirSpec; grow?: Universe['grow']; salvageStory?: Universe['salvageStory'] } = { id: '', name: '', blurb: '', contentDir: '', sky: DEFAULT_SKY };

export const VEHICLES: VehicleSpec[] = [];
export const WEAPONS: WeaponSpec[] = [];
export const PEDS: PedArchetype[] = [];
export const FACTIONS: FactionSpec[] = [];
export const ZONES: ZoneSpec[] = [];
export const DISTRICTS: DistrictSpec[] = [];
export const SERVICES: ServiceSpec[] = [];
export const PROPERTIES: PropertySpec[] = [];
export const INTERIOR_PLANS: Partial<Record<InteriorLayout, InteriorPlan>> = {};
export const MISSIONS: MissionSpec[] = [];
/** The story's missions (shared/story/types.ts). */
export const STORY: import('../story/types').StoryMission[] = [];
export const MODES: GameMode[] = [];
export const MARK_NAMES: string[] = [];
export const WANTED: WantedLevel[] = [];
export const CRIMES = {} as Record<CrimeKind, CrimeSpec>;
/** Felonies in record order (the order of CRIMES), with their labels. */
export const FELONIES: { kind: CrimeKind; label: string }[] = [];
export const SERVICE_CALLS = {} as { medic: ServiceCall; fire: ServiceCall };
export const ROLE_CREWS: Record<string, RoleCrew> = {};
export const RULES: Rules = { ...DEFAULT_RULES };
export const RESPECT: Respect = { ...DEFAULT_RESPECT };
export const RADIO: RadioStation[] = [];
/** Song folders kept for some months → those months (Universe.radioMonths; shared/radioSeason.ts). */
export const RADIO_MONTHS: Record<string, number[]> = {};
/** The buildings the stations broadcast from (StudioSpec). */
export const STUDIOS: StudioSpec[] = [];
/** The town squares (SquareSpec; world/squares.ts). */
export const SQUARES: SquareSpec[] = [];
/** Plots of land kept for places still to come (ReserveSpec; world/roadgen.ts). */
export const RESERVES: ReserveSpec[] = [];
/** The kinds of homeless camp (CampSpec; world/camps.ts). */
export const CAMPS: CampSpec[] = [];
/** Phone numbers that work cheats (dialed on the keypad; digits only) → the command they run (server systems/cheats.ts). */
export const CHEATS: Record<string, string> = {};
export const PALETTE: string[] = [];
export const PALETTE_NAMES: string[] = [];
/** The palette indices the paint shop offers. */
export const PAINT_SHOP: number[] = [];
const PAINT_GROUPS = { civil: [] as number[], bright: [] as number[], dull: [] as number[] };
export const HAIR: string[] = [];
export const SHOES: string[] = [];
export const ARMOR_MODEL: WeaponPart[] = [];
/** Street furniture vehicles can knock over (world/breakables.ts places it). */
export const STREET_PROPS: StreetPropSpec[] = [];
/** Municipal street-name pools for intersection & mast-arm blades (world/municipalSigns.ts). */
export const STREET_NAMES: StreetNamePool = { arterials: [], avenues: [], streets: [] };
/** Its yards' hedges (world/hedges.ts): `on` false, and they're only drawn. */
/** The parks' skating rinks (RinkSpec; world/rinks.ts): `on` false, none. */
export const RINK = { on: false } as RinkSpec & { on: boolean };
export const HEDGE: HedgeSpec & { on: boolean } ={ on: false, footPace: 1, drag: 0, dragSpeed: 1, breakSpeed: 0, keep: 1, refMass: 1, light: 1, heavy: 1, wearPerMeter: 0, carDamage: 0, regrowDays: 1 };
/** Built and growing things the world places (world/fixtures.ts). */
export const FIXTURES: FixtureSpec[] = [];
/** Card and casino games (shared/games, world/tables.ts). */
export const TABLES: TableSpec[] = [];
export const VENUES: VenueSpec[] = [];
export const FRIENDS: FriendSpec[] = [];
/** What residents do for a living, and what a household drives by its means (server census.ts). */
export const PROFESSIONS: ProfessionSpec[] = [];
export const CARS_BY_MEANS: WeightedId[][] = [];
export const FIRMS: FirmSpec[] = [];
/** Things you can carry (server game/items); index order is the wire format of pickups. */
export const ITEMS: ItemSpec[] = [];
/** Horse tack and a feed & tack store's other goods (packs/tackTypes.ts); TACK's order is the wire
 *  format of a horse's fitted tack (shared/tack.ts). */
export const TACK: TackSpec[] = [];
export const HORSE_GOODS: HorseGoodSpec[] = [];
/** How a horse rides with no saddle, or nothing on its head (none in the universe: no different). */
const AS_IS: BareRides = { bareback: { speed: 1, wind: 1, buck: 1 }, mane: { speed: 1, wind: 1, buck: 1, rein: 'gallop' } };
export const BARE_RIDES: BareRides = { ...AS_IS };
/** The tuning garage's parts (packs/garageTypes.ts; shared/garage.ts fits them) and its menu. Part
 *  order within a slot is the wire format of a car's look (shared/garage.ts lookCode). */
export const CAR_PARTS: CarPart[] = [];
export const GARAGE_MENU: GarageHeading[] = [];
/** Factions with respect, phones and missions. */
export const GANGS: string[] = [];
/** Archetype used for player avatars (the one whose behaviour is 'player'). */
export let PLAYER_ARCHETYPE = -1;
/** Weapon a ped always has (melee, no ammo, price 0). */
export let UNARMED = -1;

const INDEX = {
  weapon: new Map<string, number>(), vehicle: new Map<string, number>(), ped: new Map<string, number>(), zone: new Map<string, number>(),
  faction: new Map<string, number>(), service: new Map<string, number>(), property: new Map<string, number>(),
  item: new Map<string, number>(),
};
const LAWFUL_FACTIONS = new Set<string>();
const WITNESS_FACTIONS = new Set<string>();

const refill = <T>(dst: T[], src: T[]) => { dst.length = 0; dst.push(...src); };
const refillObj = (dst: object, src: object) => { for (const k of Object.keys(dst)) delete (dst as Record<string, unknown>)[k]; Object.assign(dst, src); };

function reindex<T extends { id: string }>(map: Map<string, number>, list: T[], kind: string): void {
  map.clear();
  list.forEach((e, i) => {
    if (map.has(e.id)) throw new Error(`duplicate ${kind} id ${e.id}`);
    map.set(e.id, i);
  });
}

const lookup = (map: Map<string, number>, kind: string) => (id: string): number => {
  const i = map.get(id);
  if (i === undefined) throw new Error(`unknown ${kind} id "${id}" (universe ${UNIVERSE.id})`);
  return i;
};

/** Makes `u` the universe this process runs. Call it before importing game code (anything that
 *  reads packs at load time); a process never switches universes after that. */
export function installUniverse(u: Universe): void {
  Object.assign(UNIVERSE, { id: u.id, name: u.name, blurb: u.blurb, contentDir: u.contentDir, ambience: u.ambience, sky: u.sky ?? DEFAULT_SKY, choir: u.choir, grow: u.grow, salvageStory: u.salvageStory });
  refill(VEHICLES, u.vehicles); refill(WEAPONS, u.weapons); refill(PEDS, u.peds); refill(FACTIONS, u.factions);
  refill(ZONES, u.zones); refill(DISTRICTS, u.districts); refill(SERVICES, u.services); refill(PROPERTIES, u.properties);
  refillObj(INTERIOR_PLANS, u.interiorPlans);
  refill(MISSIONS, u.missions); refill(MODES, u.modes); refill(MARK_NAMES, u.markNames); refill(WANTED, u.wanted);
  refillObj(CRIMES, u.crimes);
  refill(FELONIES, (Object.entries(u.crimes) as [CrimeKind, CrimeSpec][]).filter(([, c]) => c.felony).map(([kind, c]) => ({ kind, label: c.felony! })));
  refillObj(SERVICE_CALLS, u.serviceCalls);
  refillObj(ROLE_CREWS, u.roleCrews);
  refillObj(RULES, { ...DEFAULT_RULES, ...u.rules });
  refillObj(RESPECT, { ...DEFAULT_RESPECT, ...u.respect });
  refill(RADIO, u.radio); refillObj(RADIO_MONTHS, u.radioMonths ?? {}); refill(STUDIOS, u.studios ?? []); refill(SQUARES, u.squares ?? []); refill(RESERVES, u.reserves ?? []); refill(CAMPS, u.camps ?? []);
  refillObj(CHEATS, Object.fromEntries(Object.entries(u.cheats ?? {}).map(([n, c]) => [n.replace(/\D/g, ''), c])));
  refill(PALETTE, u.palette.colors); refill(PALETTE_NAMES, u.palette.names);
  refill(PAINT_SHOP, u.palette.shop ?? u.palette.colors.map((_, i) => i));
  PAINT_GROUPS.civil = u.palette.civil; PAINT_GROUPS.bright = u.palette.bright; PAINT_GROUPS.dull = u.palette.dull;
  refill(HAIR, u.pedColors.hair); refill(SHOES, u.pedColors.shoes);
  refill(ARMOR_MODEL, u.armorModel);
  refill(STREET_PROPS, u.streetProps);
  refill(STREET_NAMES.arterials, u.streetNames?.arterials ?? []);
  refill(STREET_NAMES.avenues, u.streetNames?.avenues ?? []);
  refill(STREET_NAMES.streets, u.streetNames?.streets ?? []);
  if (u.hedge) Object.assign(HEDGE, u.hedge, { on: true }); else HEDGE.on = false;
  refillObj(RINK, u.rink ? { ...u.rink, on: true } : { on: false });
  refill(FIXTURES, u.fixtures ?? []);
  refill(TABLES, u.tables ?? []); refill(VENUES, u.venues ?? []); refill(FRIENDS, u.friends ?? []);
  refill(PROFESSIONS, u.professions ?? []); refill(CARS_BY_MEANS, u.carsByMeans ?? []); refill(FIRMS, u.firms ?? []);
  refill(ITEMS, u.items ?? []);
  refill(TACK, u.tack ?? []); refill(HORSE_GOODS, u.horseGoods ?? []); refillObj(BARE_RIDES, u.bareRides ?? AS_IS);
  refill(CAR_PARTS, u.garage?.parts ?? []); refill(GARAGE_MENU, u.garage?.menu ?? []);
  refill(STORY, u.story ?? []);
  reindex(INDEX.item, ITEMS, 'item');
  reindex(INDEX.weapon, WEAPONS, 'weapon'); reindex(INDEX.vehicle, VEHICLES, 'vehicle'); reindex(INDEX.ped, PEDS, 'ped');
  reindex(INDEX.zone, ZONES, 'zone'); reindex(INDEX.faction, FACTIONS, 'faction'); reindex(INDEX.service, SERVICES, 'service');
  reindex(INDEX.property, PROPERTIES, 'property');
  for (const p of PROFESSIONS) {
    for (const a of [p.arch, p.archFemale ?? p.arch]) if (!INDEX.ped.has(a)) throw new Error(`universe ${u.id}: profession ${p.id} wears unknown ped ${a}`);
    for (const c of p.cars ?? []) if (!INDEX.vehicle.has(c.id)) throw new Error(`universe ${u.id}: profession ${p.id} drives unknown vehicle ${c.id}`);
  }
  for (const c of CARS_BY_MEANS.flat()) if (!INDEX.vehicle.has(c.id)) throw new Error(`universe ${u.id}: carsByMeans names unknown vehicle ${c.id}`);
  refill(GANGS, FACTIONS.filter((f) => f.gang && !f.noContracts).map((f) => f.id));
  PLAYER_ARCHETYPE = PEDS.findIndex((p) => p.behaviour === 'player');
  UNARMED = WEAPONS.findIndex((w) => w.kind === 'melee' && w.price === 0);
  LAWFUL_FACTIONS.clear(); for (const f of FACTIONS) if (f.lawful) LAWFUL_FACTIONS.add(f.id);
  WITNESS_FACTIONS.clear(); for (const f of FACTIONS) if (f.witness) WITNESS_FACTIONS.add(f.id);
  installCalls(u);
  installChatter(u.chatter);
  installLooks(u);
  installWorld(u.world);
  if (PLAYER_ARCHETYPE < 0) throw new Error(`universe ${u.id}: no ped archetype with behaviour 'player'`);
  if (UNARMED < 0) throw new Error(`universe ${u.id}: no unarmed weapon (melee, price 0)`);
}

export const weaponIndex = lookup(INDEX.weapon, 'weapon');
export const vehicleIndex = lookup(INDEX.vehicle, 'vehicle');
export const pedIndex = lookup(INDEX.ped, 'ped');
export const zoneIndex = lookup(INDEX.zone, 'zone');
export const factionIndex = lookup(INDEX.faction, 'faction');
export const serviceIndex = lookup(INDEX.service, 'service');
export const propertyIndex = lookup(INDEX.property, 'property');
/** An item's index, or -1 for one this universe doesn't have (a saved bag from an older pack). */
export const itemIndex = (id: string): number => INDEX.item.get(id) ?? -1;

export const weapon = (id: string): WeaponSpec => WEAPONS[weaponIndex(id)];
export const vehicle = (id: string): VehicleSpec => VEHICLES[vehicleIndex(id)];
export const ped = (id: string): PedArchetype => PEDS[pedIndex(id)];
export const zone = (id: string): ZoneSpec => ZONES[zoneIndex(id)];
export const faction = (id: string): FactionSpec => FACTIONS[factionIndex(id)];
export const service = (id: string): ServiceSpec => SERVICES[serviceIndex(id)];
export const property = (id: string): PropertySpec => PROPERTIES[propertyIndex(id)];

/** Colors a vehicle may spawn in: its own list, or one of the universe's paint groups. */
export function paletteFor(colors: number[] | 'civil' | 'bright' | 'dull'): number[] {
  return typeof colors === 'string' ? PAINT_GROUPS[colors] : colors;
}

/** The first ped archetype with this behavior (-1 if the pack has none). */
export const pedWith = (b: Behaviour): number => PEDS.findIndex((p) => p.behaviour === b);

/** Factions whose members enforce the law (`lawful`). */
export const lawfulFaction = (id: string): boolean => LAWFUL_FACTIONS.has(id);
export const witnessFaction = (id: string): boolean => WITNESS_FACTIONS.has(id);

export function hostile(a: string, b: string): boolean {
  return faction(a).hostile.includes(b) || faction(b).hostile.includes(a);
}

if (DEFAULT_UNIVERSE) installUniverse(DEFAULT_UNIVERSE);
