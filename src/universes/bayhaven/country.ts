// Bayhaven's country, east of the city: the suburbs thin out into the countryside (houses well
// back on big plots, the odd trailer park), then farmland out to the coast, cut into farms along
// paved country roads (WildSpec.plots, farms), with the ranches, the glue works and a junkyard out
// on its plots. Plots kept for places still to come (ReserveSpec): the state prison, the livestock
// auction, the packing plant and the speedway.
import type { ReserveSiteSpec, ReserveSpec, ServiceSpec, ZoneSpec } from '../../shared/packs/types';
import { AMB } from './ambience';

const noLot = { min: 999, max: 999, setback: [0, 0] as [number, number], height: [0, 0] as [number, number], coverage: 0 };

const ruralTraffic = [
  { id: 'pickup', weight: 8 }, { id: 'suv', weight: 4 }, { id: 'sedan', weight: 3 }, { id: 'wagon', weight: 2 },
  { id: 'minivan', weight: 1.5 }, { id: 'hatchback', weight: 1.5 }, { id: 'dually', weight: 2 }, { id: 'van', weight: 1 },
  { id: 'dirtbike', weight: 0.6 }, { id: 'boxtruck', weight: 0.8 }, { id: 'farm_tractor', weight: 2.5 },
  { id: 'swiftbox_van', weight: 1.8 }, { id: 'swiftbox_truck', weight: 1.2 },
  // Out riding only while there's snow on the ground (server systems/sledYards.ts).
  { id: 'snowmobile', weight: 1.5 },
];
const ruralParked = [
  { id: 'pickup', weight: 8 }, { id: 'suv', weight: 3 }, { id: 'sedan', weight: 3 }, { id: 'wagon', weight: 2 },
  { id: 'hatchback', weight: 1.5 }, { id: 'dually', weight: 2 }, { id: 'dirtbike', weight: 0.8 }, { id: 'muscle', weight: 0.6 },
];

// Placed on the village street after the seeded city has been built.
export const COUNTY_OFFICE: ServiceSpec = {
  id: 'county_office', name: 'Sheriff’s Office', verb: 'police', zones: ['farmland'], count: 0, late: true,
  sign: '#765331', signText: 'SHERIFF', interior: 'precinct',
  icon: { label: 'Sheriff’s Office', color: '#e6b650', glyph: '★', group: 'services' },
  ruralPatrol: { vehicle: 'county_suv', crew: ['deputy', 'deputy'] },
};

export const COUNTRY_ZONES: ZoneSpec[] = [
  {
    // Houses well back on big plots, a pickup in the drive, trees between them.
    id: 'countryside', rural: true, name: 'Countryside', mapColor: '#5f7a45', ground: '#76924f', sidewalk: '#a9a79a',
    lot: { min: 32, max: 54, setback: [8, 16], height: [4.5, 7], coverage: 0.3, width: [10, 15], yard: { hedges: false, pool: 0.12 } }, layout: 'houses',
    wall: ['#e8e2d0', '#d8ccb0', '#c8a888', '#b8c4c8', '#e0d4b8', '#a8b898', '#c86a4a'], roof: ['#5a3a30', '#3f4a55', '#4a4a4a', '#6b4a3a', '#7a7f85'],
    trees: 1.6, parkingChance: 0, plazaChance: 0, pedDensity: 0.6,
    peds: [{ id: 'civilian', weight: 6 }, { id: 'elder', weight: 3 }, { id: 'ranch_hand', weight: 1 }, { id: 'worker', weight: 1 }],
    trafficDensity: 0.3, traffic: ruralTraffic, parked: ruralParked, parkedDensity: 0.4, roadDrop: 0.3, windows: 0.3, homePrice: 260,
    sleds: { model: 'snowmobile', homes: 0.3 },
    ambience: AMB.country, stars: 4.4,
  },
  {
    // A trailer park: single- and double-wides, end on to the lane, close together.
    id: 'trailers', rural: true, name: 'Trailer park', mapColor: '#7a7a62', ground: '#7f8a5a', sidewalk: '#a39f90',
    lot: { min: 11, max: 14, setback: [2, 4], height: [3.6, 4.2], coverage: 0.5, width: [6.2, 8.6], depth: [15, 19], yard: { hedges: false, pool: 0 },
      // Artist 3's trailer homes (art/trailers.py, rural.glb): single-wides, and double-wides on the wider plots.
      models: ['trailer_single', 'trailer_single_deck', 'trailer_single_blocks', 'trailer_double', 'trailer_double_deck'] }, layout: 'houses',
    wall: ['#ecebe4', '#e2dcc8', '#c9d6d8', '#d8cfa8', '#b8c8b0', '#e0d0c8', '#d6d6d0'], roof: ['#a9adb0', '#8f9497', '#b8b8b0', '#9a9a92'],
    trees: 0.8, parkingChance: 0, plazaChance: 0, pedDensity: 1.8,
    peds: [{ id: 'civilian', weight: 6 }, { id: 'elder', weight: 2 }, { id: 'worker', weight: 2 }, { id: 'dealer', weight: 0.4 }, { id: 'kid', weight: 0.6 }],
    drifters: [{ id: 'bum', count: 1 }],
    trafficDensity: 0.3, traffic: ruralTraffic, parked: [...ruralParked, { id: 'compact', weight: 2 }, { id: 'lowrider', weight: 0.5 }],
    parkedDensity: 0.8, roadDrop: 0.1, windows: 0.2, homePrice: 120, ambience: AMB.country, stars: 4.3,
    sleds: { model: 'snowmobile', homes: 0.12 },
  },
  {
    // Farmland: open fields in strips, a farmyard by the road, paved country roads between.
    id: 'farmland', rural: true, name: 'Farmland', mapColor: '#8a8a4a', ground: '#7d9050', sidewalk: '#7d9050', lot: noLot, layout: 'wild',
    wild: { rocks: 0, rockSize: [4, 8], rockHeight: [1, 2], rockColor: ['#8a8578'], ponds: 0.04, pondSize: [12, 30],
      ground: ['#7d9050', '#86975a', '#748a4a', '#8f9a5e'], trail: '#8a7356', roads: 'paved', plots: [100, 170],
      brush: { density: 0.72, colors: ['#486938', '#567640', '#3f5d33', '#667a44'], size: [0.95, 1.85] },
      village: { name: 'Clover Bend', station: 'county_office', shops: ['corner_store', 'diner'] },
      farms: {
        crops: ['#c9b062', '#6f9a3e', '#5f8a3a', '#7a5c3e', '#86a548', '#a89a5a', '#b8a050'],
        bare: 4,
        buildings: [
          { id: 'farmhouse_country', size: [12, 10], h: 7.8, color: '#e8e2d0', gen: 'farmhouse', use: 'home', kind: 'house', porch: 2.4 },
          { id: 'barn_country', size: [20, 14], h: 10, color: '#8a2f25', gen: 'barn', use: 'stalls', kind: 'warehouse' },
          { id: 'silo', size: [6, 6], h: 16, color: '#b8bcbc', gen: 'silo', use: 'none', kind: 'warehouse' },
          { id: 'grain_bin', size: [5, 5], h: 8, color: '#c0c4c4', gen: 'bin', use: 'none', kind: 'warehouse' },
          { id: 'machine_shed', size: [18, 10], h: 6, color: '#7a7f85', gen: 'shed', use: 'workshop', kind: 'warehouse' },
        ],
      } },
    wall: ['#888'], roof: ['#666'], trees: 0.15, parkingChance: 0, plazaChance: 0, pedDensity: 0.12,
    peds: [{ id: 'ranch_hand', weight: 3 }, { id: 'civilian', weight: 2 }, { id: 'elder', weight: 1 }],
    trafficDensity: 0.22, traffic: [...ruralTraffic, { id: 'horse_rig', weight: 1 }, { id: 'semi', weight: 0.5 }],
    parked: ruralParked, parkedDensity: 0.2, roadDrop: 0, windows: 0, ambience: AMB.country, stars: 4.6,
    // A snowmobile by the machine shed or the barn at most farms, for the winter.
    sleds: { model: 'snowmobile', farms: 0.6 },
  },
];

/** Pipe pens under open sheds, as Artist 3 modeled the auction's yard (art/auction_yard.py). */
const PENS = { model: 'auction_pen', post: 'auction_pen_post', length: 4, h: 1.65, shed: 'auction_shed', bay: 6 };

/** The livestock auction, standing before it has a service (world/reserveSite.ts): the sale barn by
 *  the road, its pens out back under their sheds, the loading chute, troughs and the sign. */
const AUCTION: ReserveSiteSpec = {
  buildings: [{ id: 'auction_barn', gen: 'sale_barn', use: 'sale', kind: 'warehouse', size: [24, 32], h: 8, at: [0, 22], color: '#d6d1bf' }],
  panel: PENS,
  pens: [{ at: [-27, 64], size: [48, 24], pen: 6 }, { at: [27, 64], size: [48, 24], pen: 6 }],
  pieces: [
    { model: 'auction_sign', size: [0.4, 3.2], h: 3, at: [-30, 4] },
    { model: 'loading_chute', size: [5, 1.6], h: 2.2, at: [-27, 93], face: 2 },
    { model: 'loading_chute', size: [5, 1.6], h: 2.2, at: [27, 93], face: 2 },
    { model: 'stock_trough', size: [0.8, 2.4], h: 0.7, at: [0, 70] },
    { model: 'stock_trough', size: [0.8, 2.4], h: 0.7, at: [0, 82] },
  ],
};

/** The packing plant (world/reserveSite.ts), matter-of-fact: the production hall with its office on
 *  the front and docks down one side, the cold store and the boiler house behind, the stock pens. */
const PACKING: ReserveSiteSpec = {
  buildings: [
    { id: 'packing_plant', gen: 'plant', use: 'plant', kind: 'warehouse', size: [60, 36], h: 10, at: [0, 24], color: '#e0e2de' },
    { id: 'packing_cold_store', gen: 'cold_store', use: 'none', kind: 'warehouse', size: [30, 24], h: 12, at: [-15, 70], color: '#e0e2de' },
    { id: 'packing_boiler', gen: 'boiler', use: 'none', kind: 'warehouse', size: [8, 8], h: 7, at: [26, 72], color: '#8f4a38' },
  ],
  panel: PENS,
  pens: [{ at: [0, 108], size: [60, 24], pen: 6 }],
  pieces: [
    { model: 'loading_chute', size: [5, 1.6], h: 2.2, at: [0, 137], face: 2 },
    { model: 'stock_trough', size: [0.8, 2.4], h: 0.7, at: [-12, 120] },
  ],
};

/** Plots kept for places still to come, out in the country (world/reserves.ts). */
export const RESERVES: ReserveSpec[] = [
  { id: 'prison', name: 'State prison site', at: [1.37, 0.12], size: [360, 300] },
  { id: 'livestock_auction', name: 'Livestock auction site', at: [1.24, 0.52], size: [160, 120], site: AUCTION, buyer: 'auction',
    icon: { color: '#c9a05a', glyph: '♉', label: 'Livestock auction', group: 'work' } },
  { id: 'packing_plant', name: 'Packing plant site', at: [1.36, 0.52], size: [220, 150], site: PACKING, buyer: 'plant',
    icon: { color: '#8fcbe0', glyph: '❄', label: 'Packing plant', group: 'work' } },
  { id: 'speedway', name: 'Speedway site', at: [1.245, 0.81], size: [960, 640] },
];

/** The junkyard: rows of wrecks behind a chain fence, out on a farm plot by the countryside. */
export const JUNKYARDS: ServiceSpec[] = [
  { id: 'junkyard', name: 'Dorsey Salvage', verb: 'junkyard', zones: ['farmland'], count: 1, sign: '#a8865a', signText: 'SALVAGE',
    late: true, near: 'countryside' },
];
