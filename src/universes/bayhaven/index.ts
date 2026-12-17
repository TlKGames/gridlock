import {withModel} from '../../shared/itemModels';
// Bayhaven: the original GRIDLOCK city. A ~2 km island of districts, three crews, the law up to
// the army. Its content (calls, voices, radio) still lives at the project's top-level content/,
// its models in src/client/models and voices in src/client/voice (see ./client.ts).
import { NAME_POOL } from './names';
import { HAIRSTYLES } from '../../shared/packs/hairstyles';
import type { CharacterFile, PlayerFile, Universe } from '../../shared/packs/types';
import danny from '../../../content/characters/danny_keogh/danny_keogh.json';
import dancer from '../../../content/characters/dancer/dancer.json';
import declan from '../../../content/characters/declan_rourke/declan_rourke.json';
import eleni from '../../../content/characters/eleni_kouris/eleni_kouris.json';
import price from '../../../content/characters/harlan_price/harlan_price.json';
import andreou from '../../../content/characters/kostas_andreou/kostas_andreou.json';
import lupe from '../../../content/characters/lupe_reyes/lupe_reyes.json';
import nico from '../../../content/characters/nico_reyes/nico_reyes.json';
import kowalski from '../../../content/characters/ray_kowalski/ray_kowalski.json';
import player from '../../../content/player/player.json';
import { INTERIOR_PLANS } from './interiorPlans';
import { MARK_NAMES, MISSIONS, MODES } from './missions';
import { STORY } from './story';
import { BRIGHT, CIVIL, DULL, PAINT_SHOP, PALETTE, PALETTE_NAMES } from './palette';
import { FACTIONS, HAIR, PEDS, SHOES, SKIN } from './peds';
import { KIDS_PLACES, PROPERTIES, SERVICES } from './places';
import { RANCHES } from './ranches';
import { GLUE_WORKS } from './glueWorks';
import { BARE_RIDES, HORSE_GOODS, SADDLERY, TACK } from './tack';
import { GARAGE } from './garage';
import { CARS_BY_MEANS, PROFESSIONS } from './professions';
import { FIRMS } from './firms';
import { HARBOUR_FIRMS, HARBOUR_PEDS, HARBOUR_PROFESSIONS } from './harbourWork';
import { FISH, FISHING_STOCK } from '../../shared/fishSpecies';
import { GROW, GROW_ITEMS } from './grow';
import { OPTICS } from './optics';
import { ITEMS } from './items';
import { RADIO, RADIO_MONTHS, STUDIOS } from './radio';
import { CHOIR } from './choir';
import { SQUARES } from './squares';
import { CAMPS } from './camps';
import { CHEATS } from './cheats';
import { CHATTER } from './chatter';
import { STREET_NAMES } from './streetNames';
import { STREET_PROPS } from './streetProps';
import { HEDGE } from './hedge';
import { RINK } from './rink';
import { CRIMES, RESPECT, ROLE_CREWS, RULES, SERVICE_CALLS, WANTED } from './rules';
import { VEHICLES } from './vehicles';
import { FRIENDS, TABLES, VENUES } from './tables';
import { ARMOR_MODEL } from './weaponModels';
import { WEAPONS } from './weapons';
import { DISTRICTS, ZONES } from './zones';
import { AMBIENCE } from './ambience';
import { SALVAGE, SALVAGE_CAST } from './salvage';
import { COUNTY_OFFICE, JUNKYARDS, RESERVES } from './country';
import { PRISONS } from './prison';
import { SPEEDWAYS } from './speedway';

// (No welcome caller or mentor: the story brings newcomers in. The old Benny Lutz, fence and
// mentor, was retired for the story's Benny: git tag `old-benny` has him.)
const cast = ([
  ['nico_reyes', nico], ['lupe_reyes', lupe], ['declan_rourke', declan], ['danny_keogh', danny],
  ['eleni_kouris', eleni], ['kostas_andreou', andreou], ['ray_kowalski', kowalski], ['harlan_price', price],
  ['dancer', dancer],
] as [string, unknown][]).map(([folder, json]): [string, CharacterFile] => [folder, json as CharacterFile]);

export const BAYHAVEN: Universe = {
  id: 'bayhaven',
  name: 'Bayhaven',
  blurb: 'A harbor city run by three crews. Cars, cops, payphones and property.',
  contentDir: 'content',
  vehicles: VEHICLES,
  weapons: WEAPONS,
  // Herring Quay's working people, their trades and their firms (harbourWork.ts).
  peds: [...PEDS, ...HARBOUR_PEDS, {
    ...PEDS.find(p => p.id === 'cop')!, id: 'deputy', name: 'Sheriff’s deputy',
    look: { skin: SKIN, top: ['#c9ac77'], bottom: ['#4d3a27'], hat: ['#67482d'], hatChance: 1 },
  }, ...SALVAGE_CAST],
  factions: FACTIONS,
  zones: ZONES,
  districts: DISTRICTS,
  // The ranches, the glue works, the feed & tack store and the junkyard last (ranches.ts,
  // glueWorks.ts, tack.ts, country.ts): placed late, after everything else in town.
  // (The prison next: a late service, so adding it moved nothing else.) The schools and the
  // children's home after all of them (places.ts KIDS_PLACES), so nothing before them moves.
  // New services go on the end: a place's index is its id, and saves hold ids.
  services: [...SERVICES, ...RANCHES, ...GLUE_WORKS, ...SADDLERY, ...JUNKYARDS, ...PRISONS, ...KIDS_PLACES, ...SPEEDWAYS, COUNTY_OFFICE],
  properties: PROPERTIES,
  professions: [...PROFESSIONS, ...HARBOUR_PROFESSIONS],
  carsByMeans: CARS_BY_MEANS,
  firms: [...FIRMS, ...HARBOUR_FIRMS],
  items: [...ITEMS, ...GROW_ITEMS, // Preserve numeric item indices from 712.
    ...FISH.slice(0,23).map(f=>({id:'catch_'+f.id,name:f.name,weight:1})),
    ...FISHING_STOCK.filter(i=>i.id!=='line_game'),
    ...FISH.slice(23).map(f=>({id:'catch_'+f.id,name:f.name,weight:1})),
    ...FISHING_STOCK.filter(i=>i.id==='line_game'), ...OPTICS].map(withModel), grow: GROW,
  tack: TACK,
  horseGoods: HORSE_GOODS,
  bareRides: BARE_RIDES,
  garage: GARAGE,
  interiorPlans: INTERIOR_PLANS,
  missions: MISSIONS,
  story: STORY,
  modes: MODES,
  markNames: MARK_NAMES,
  wanted: WANTED,
  crimes: CRIMES,
  serviceCalls: SERVICE_CALLS,
  roleCrews: ROLE_CREWS,
  rules: RULES,
  respect: RESPECT,
  radio: RADIO,
  radioMonths: RADIO_MONTHS,
  salvageStory: SALVAGE,
  choir: CHOIR,
  ambience: AMBIENCE,
  // A Northeast harbor city's latitude; its suburbs, the darkest edge of town, see the whole catalog.
  sky: { latitude: 40.5, stars: 4.5 },
  studios: STUDIOS,
  squares: SQUARES,
  // Out in the country: the prison's, the livestock auction's, the packing plant's and the
  // speedway's plots, kept for them (country.ts).
  reserves: RESERVES,
  camps: CAMPS,
  cheats: CHEATS,
  palette: { colors: PALETTE, names: PALETTE_NAMES, civil: CIVIL, bright: BRIGHT, dull: DULL, shop: PAINT_SHOP },
  pedColors: { hair: HAIR, shoes: SHOES },
  looks: {
    skin: SKIN,
    hair: HAIR,
    hairStyle: HAIRSTYLES.map(style => style.name),
    top: ['#f2f2ee', '#16171a', '#c62a22', '#1f5bff', '#2bb34a', '#e3b30c', '#8a6db0', '#e04e8c', '#d9661b', '#5c7fa3', '#6b5a45', '#9aa5ad'],
    // (The last, orange, for the county jail's uniform: places.ts `jail`.)
    bottom: ['#2c3e57', '#16171a', '#3a3a3a', '#6b5a45', '#e8e2d0', '#25324a', '#7a7466', '#5a1e14', '#d9661b'],
    hat: ['', '#16171a', '#c62a22', '#1f5bff', '#e8e2d0', '#e3b30c', '#3c3f2e'],
  },
  defaultLook: { skin: 0, hair: 1, hairStyle: 0, top: 0, bottom: 0, hat: 0 },
  nameParts: NAME_POOL,
  armorModel: ARMOR_MODEL,
  streetProps: STREET_PROPS,
  streetNames: STREET_NAMES,
  hedge: HEDGE,
  rink: RINK,
  tables: TABLES,
  venues: VENUES,
  friends: FRIENDS,
  chatter: CHATTER,
  // The island's map is the default (worldSpec.ts), plus the L: an elevated railway north-south
  // through town, two trains of three cars.
  world: {
    // The island runs on east of the city, half as far again, into the country (zones.ts DISTRICTS:
    // seeds past x = 1).
    width: 3072,
    // People drawn life size, true to the cars, doors and furniture round them.
    pedScale: 1,
    householdParking: true,
    beaches: { count: 3, sand: '#dcc9a0', wet: '#a8916a' },
    railway: { style: 'elevated', axis: 'v', at: 0.3, stationEvery: 3, trains: 2, cars: 3, car: 'metro', speed: 16, dwell: 9, stationName: 'Station', line: 'L' },
    // A harbor city's weather: mostly fair, often gray, rain off the sea now and then, the odd
    // storm, and sea fog rolling in on the early mornings. Through the year: the first snow mixed
    // with the rain in November, more snow than rain in December, nothing but snow in January and
    // February (blizzards likeliest then), snow and rain in March, April's showers; then gray, wet
    // springs, summer thunderstorms and foggy falls (by season).
    climate: { snowHoldCold: 0.84, odds: { clear: 5, cloudy: 3, rain: 2, storm: 0.8, fog: 1.5 }, months: {
      11: { clear: 5, cloudy: 3.5, fog: 2, rain: 1.6, storm: 0.3, snow: 0.7 },
      12: { clear: 4, cloudy: 4, fog: 1, rain: 0.8, snow: 2.4, blizzard: 0.3 },
      1: { clear: 4, cloudy: 4, fog: 1, snow: 3, blizzard: 0.6 },
      2: { clear: 4, cloudy: 4, fog: 1, snow: 3, blizzard: 0.5 },
      3: { clear: 5, cloudy: 3, fog: 1.5, rain: 1.4, snow: 1.2 },
      4: { clear: 5, cloudy: 3, fog: 1.5, rain: 2.5, storm: 0.4 },
    }, seasons: {
      spring: { clear: 5, cloudy: 3, rain: 2.5, storm: 0.6, fog: 1.5 },
      summer: { clear: 7, cloudy: 2, rain: 1.2, storm: 1.4, fog: 0.8 },
      autumn: { clear: 5, cloudy: 3.5, rain: 2, storm: 0.6, fog: 2 },
    },
    // A blizzard blows long enough to bury the roads, then eases off through snow and cloud.
    spells: { blizzard: [6, 12], snow: [3, 8] }, tapers: { blizzard: 'snow', snow: 'cloudy' } },
    // New rooms use actual calendar months unless the host chooses a fixed length.
    calendar: {
      daysPerMonth: 0,
      months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
      seasons: { winter: [12, 1, 2], spring: [3, 4, 5], summer: [6, 7, 8], autumn: [9, 10, 11] },
      start: { month: 10, year: 2026 },
    },
  },
  cast,
  player: player as unknown as PlayerFile,
};
