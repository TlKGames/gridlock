import type { PropertySpec, ServiceSpec } from '../../shared/packs/types';

const ALL_GUNS = ['knife', 'bat', 'pipe', 'crowbar', 'club', 'machete', 'pistol', 'revolver', 'smg', 'tac_smg', 'shotgun', 'sawnoff', 'auto_shotgun',
  'carbine', 'rifle', 'sniper', 'lmg', 'flamethrower', 'grenade', 'molotov', 'grenade_launcher', 'rpg', 'minigun'];
/** Where the civic offices may go: the middle of town, where the squares are. */
const CIVIC = ['commercial', 'midtown', 'downtown'];

export const SERVICES: ServiceSpec[] = [
  { id: 'ammu', counterHours: 'extended', name: 'Lock & Load Guns', verb: 'gunshop', zones: ['commercial', 'midtown', 'barrio', 'projects'], count: 4, sign: '#c62a22', signText: 'GUNS',
    stock: ALL_GUNS, guards: [{ archetype: 'guard', count: 1 }], interior: 'shop', shelves: 'guns', robbery: { till: 1800, fightBack: 0.6 } },
  { id: 'surplus', counterHours: 'day', name: 'Army Surplus', verb: 'gunshop', zones: ['industrial'], count: 1, sign: '#5d7a3a', signText: 'SURPLUS', stock: ALL_GUNS, interior: 'shop', shelves: 'guns',
    robbery: { till: 1400, fightBack: 0.6 } },
  { id: 'dealer', name: 'Prestige Motors', verb: 'dealer', zones: ['commercial', 'midtown', 'downtown'], count: 2, sign: '#2f6fb3', signText: 'MOTORS', interior: 'showroom', clerk: 'salesman',
    stock: ['compact', 'hatchback', 'sedan', 'wagon', 'coupe', 'muscle', 'lowrider', 'pickup', 'dually', 'horse_rig', 'goose_rig', 'suv', 'van', 'minivan', 'sports', 'supercar', 'limo', 'streetbike', 'dirtbike', 'snowmobile', 'boxtruck', 'semi', 'bus', 'heli_civil'] },
  { id: 'respray', name: 'Quick Coat Paint & Body', verb: 'respray', zones: ['industrial', 'commercial', 'barrio', 'projects'], count: 4, sign: '#e3b30c', signText: 'PAINT & BODY', price: 500 },
  { id: 'chop', name: 'Salvage & Export', verb: 'chopshop', zones: ['docks', 'industrial'], count: 2, sign: '#d9661b', signText: 'SALVAGE' },
  { id: 'hospital', name: 'General Hospital', verb: 'hospital', zones: ['residential', 'midtown', 'downtown', 'suburbs'], count: 3, sign: '#f2f2ee', signText: 'HOSPITAL',
    spawns: [{ vehicle: 'ambulance', count: 1 }], interior: 'hospital', clerk: 'medical' },
  { id: 'precinct', name: 'Police Precinct', verb: 'police', zones: ['midtown', 'residential', 'commercial', 'downtown'], count: 3, sign: '#1d3557', signText: 'POLICE',
    spawns: [{ vehicle: 'police', count: 2 }], interior: 'precinct' },
  { id: 'firehouse', name: 'Fire Station', verb: 'fire', zones: ['residential', 'commercial', 'industrial'], count: 2, sign: '#9e1b32', signText: 'FIRE DEPT',
    spawns: [{ vehicle: 'firetruck', count: 1 }] },
  { id: 'helipad', name: 'Heliport', verb: 'helipad', zones: ['docks', 'downtown', 'industrial'], count: 2, sign: '#f2f2ee', signText: 'HELIPORT',
    spawns: [{ vehicle: 'heli_civil', count: 1 }, { vehicle: 'heli_news', count: 1 }] },
  { id: 'armory', name: 'Fort Calder Motor Pool', verb: 'military', zones: ['base'], count: 1, sign: '#5d7a3a', signText: 'MOTOR POOL',
    spawns: [{ vehicle: 'tank', count: 2 }, { vehicle: 'gunship', count: 1 }, { vehicle: 'army_truck', count: 1 }, { vehicle: 'jeep', count: 1 },
      { vehicle: 'humvee', count: 1 }, { vehicle: 'humvee_gun', count: 1 }, { vehicle: 'mrap', count: 1 }, { vehicle: 'mrap_gun', count: 1 }],
    guards: [{ archetype: 'soldier', count: 6 }] },
  { id: 'bank', outing: 'errand', counterHours: 'day', name: 'Harbor Trust Bank', verb: 'bank', zones: ['downtown', 'midtown', 'commercial'], count: 3, sign: '#1e5a46', signText: 'BANK', atm: true, interior: 'bank',
    onSquare: 'small' },
  { id: 'casino', outing: 'leisure', counterHours: 'continuous', name: 'Golden Anchor Casino', verb: 'casino', zones: ['downtown', 'midtown', 'commercial'], count: 1, sign: '#c9a227', signText: 'CASINO', atm: true, interior: 'casino' },
  // Public works: the city's yard in the industrial district. Its trucks plow the streets once the
  // snow's two inches deep on the main roads (main roads first, never the alleys), and sweep the
  // main roads by day the rest of the year (systems/roadCrew.ts). Tune the fleet here. Placed late,
  // on a whole block of its own (world/worksGrounds.ts). `pace` 9: out of sight, a truck gets through
  // what it would in the game's time, so eight keep up with a steady snow and fall behind in a blizzard.
  { id: 'public_works', name: 'Bayhaven Public Works', verb: 'yard', mapLabel: 'Public works yard', zones: ['industrial'], count: 1, late: true, sign: '#e8731a', signText: 'PUBLIC WORKS',
    jobs: 20, roadCrew: { plow: 'plow', sweeper: 'sweeper', count: 8, crew: ['road_crew'], speed: 8, deploy: 2, worth: 1, sweeps: 6, pace: 9 } },
  // Swiftbox: the city's everything-store. One fulfillment center out by an arterial in the
  // industrial district, two or three blocks long; its vans go round the houses delivering.
  { id: 'swiftbox', counterHours: 'continuous', name: 'Swiftbox Fulfillment', verb: 'depot', mapLabel: 'Fulfillment depot', zones: ['industrial'], count: 1, sign: '#f08a24', signText: 'SWIFTBOX',
    campus: { blocks: 3, fleet: 46 }, jobs: 60,
    rounds: { vehicle: 'swiftbox_van', count: 4, crew: ['courier'], stops: 5, dwell: 18, parked: 10 },
    // Swifties: the little robots rolling the sidewalks with everything else (peds.ts `swifty`).
    // Orders off the van are parcels; from the diners, restaurants, corner shops and gas stations, food.
    rovers: { ped: 'swifty', near: 5, dwell: 8, from: [{ at: 'service:swiftbox', cargo: 'parcel' }, { at: 'property:diner', cargo: 'burger' },
      { at: 'firm:restaurant', cargo: 'burger' }, { at: 'property:corner_store', cargo: 'sandwich' }, { at: 'verb:gas', cargo: 'soda' }],
      // The Swiftbox app on your phone: order and a Swifty brings it to you.
      shop: { app: 'Swiftbox', items: ['burger', 'sandwich', 'coffee', 'soda', 'candy', 'bandages'], fee: 5,
        placed: 'Your {item} is on its way with {robot}. Stay where you are, on foot, and it\'ll find you.',
        lost: 'We\'re sorry, your {item} couldn\'t be delivered. You\'ve been refunded in full.',
        opened: 'Our records show you opened your {item} delivery yourself. Enjoy! No refund is due.',
        stepOut: 'It\'s {robot}, I\'m right here with your order! Step out of the vehicle so I can hand it over.',
        waited: 'We couldn\'t hand over your {item} while you were in a vehicle. You\'ve been refunded in full.',
        makeRoom: 'It\'s {robot}, I\'m right here with your {item}, but you don\'t have room for it. Make some room and I\'ll hand it over.',
        full: 'We couldn\'t hand over your {item}: there was no room on you. You\'ve been refunded in full.' } } },
  { id: 'gas', outing: 'errand', counterHours: 'continuous', name: 'Gas & Go', verb: 'gas', zones: ['commercial', 'residential', 'suburbs', 'industrial', 'midtown', 'barrio'], count: 6, sign: '#d8402f', signText: 'GAS & GO', atm: true, interior: 'kiosk',
    robbery: { till: 500, fightBack: 0.1 } },
  // Pawn shops: they'll buy what you find on the street (or take off people) over the counter.
  { id: 'pawn', outing: 'errand', counterHours: 'extended', name: 'Second Chance Pawn', verb: 'pawnshop', zones: ['barrio', 'projects', 'commercial', 'midtown'], count: 4, sign: '#d4a64a', signText: 'PAWN',
    interior: 'shop', shelves: 'secondhand', robbery: { till: 900, fightBack: 0.4 } },
  // Auto repair: engine, radiator, brakes, steering, tires (the bodywork's Paint & Body's).
  { id: 'mechanic', name: 'Hank\'s Auto Repair', verb: 'mechanic', zones: ['industrial', 'commercial', 'residential', 'barrio', 'suburbs', 'midtown'], count: 6, sign: '#3d7fb8', signText: 'AUTO REPAIR', late: true },
  // Bayhaven Zoo: fenced off one end of a city park, a pen an exhibit along its promenade
  // (zooAnimals.ts). Placed last, so nothing else in town moves.
  { id: 'zoo', outing: 'leisure', name: 'Bayhaven Zoo', verb: 'zoo', zones: ['park'], count: 1, sign: '#9ccf4a', signText: 'ZOO', late: true,
    exhibits: [
      { animal: 'elephant', count: 2, ground: '#b49a72', space: 1.45, dressing: ['shelter', 'rocks', 'trough', 'hay', 'log'] },
      { animal: 'giraffe', count: 2, ground: '#9aa05a', space: 1.25, dressing: ['shelter', 'acacia', 'acacia', 'hay', 'trough'] },
      { animal: 'lion', count: 2, ground: '#a39a62', barrier: 'glass', dressing: ['rocks', 'acacia', 'log', 'trough'] },
      { animal: 'zebra', count: 3, ground: '#c9b07a', space: 1.1, dressing: ['shelter', 'acacia', 'trough', 'hay'] },
      { animal: 'rhino', count: 1, ground: '#8a7356', space: 1.1, dressing: ['shelter', 'rocks', 'trough', 'log'] },
      { animal: 'penguin', count: 6, ground: '#d8dcd8', pool: true, space: 0.7, barrier: 'glass', dressing: ['', 'rocks', 'rocks'] },
      { animal: 'bear', count: 2, ground: '#7d7a72', space: 0.95, barrier: 'glass', dressing: ['rocks', 'log', 'log', 'trough'] },
      { animal: 'camel', count: 3, ground: '#c9bc9a', dressing: ['shelter', 'hay', 'trough', 'rocks'] },
    ],
    // For sale: run from the office in the keepers' yard (docs/ZOO.md).
    zoo: {
      price: 900000, ticket: { start: 20, fair: 18, max: 80 }, hours: [9, 18], base: 60,
      species: [
        { animal: 'elephant', price: 60000, feed: 450, draw: 160, wants: { grounds: ['dirt', 'savanna'], pool: true, shelter: true, room: 200, herd: [2, 6] } },
        { animal: 'giraffe', price: 40000, feed: 300, draw: 120, wants: { grounds: ['grass', 'savanna'], shelter: true, room: 150, herd: [2, 6] } },
        { animal: 'lion', price: 45000, feed: 350, draw: 180, wants: { grounds: ['savanna', 'grass'], glass: true, room: 110, herd: [2, 5] } },
        { animal: 'zebra', price: 12000, feed: 120, draw: 70, wants: { grounds: ['plains', 'savanna', 'grass'], shelter: true, room: 70, herd: [3, 10] } },
        { animal: 'rhino', price: 55000, feed: 380, draw: 130, wants: { grounds: ['mud', 'dirt'], shelter: true, room: 180, herd: [1, 3] } },
        { animal: 'penguin', price: 3000, feed: 40, draw: 50, wants: { grounds: ['ice', 'rock'], pool: true, glass: true, room: 8, herd: [6, 30] } },
        { animal: 'bear', price: 30000, feed: 260, draw: 140, wants: { grounds: ['rock', 'dirt'], pool: true, glass: true, room: 120, herd: [1, 3] } },
        { animal: 'camel', price: 9000, feed: 140, draw: 60, wants: { grounds: ['sand', 'dirt'], shelter: true, room: 90, herd: [2, 6] } },
      ],
      grounds: [
        { id: 'dirt', name: 'Bare earth', color: '#b49a72' }, { id: 'grass', name: 'Grass', color: '#9aa05a' },
        { id: 'savanna', name: 'Savanna', color: '#a39a62' }, { id: 'plains', name: 'Dry plains', color: '#c9b07a' },
        { id: 'sand', name: 'Sand', color: '#c9bc9a' }, { id: 'mud', name: 'Mud wallow', color: '#8a7356' },
        { id: 'rock', name: 'Rock', color: '#7d7a72' }, { id: 'ice', name: 'Ice and stone', color: '#d8dcd8' },
      ],
      build: { ground: 8000, pool: 25000, shelter: 15000, glass: 30000 },
      staff: [
        { id: 'keeper', name: 'Keeper', does: 'care', profession: 'zookeeper', wage: 180, per: 6, start: 4, most: 12 },
        { id: 'vet', name: 'Vet', does: 'cure', profession: 'vet', wage: 420, per: 3, start: 1, most: 3 },
        { id: 'guard', name: 'Guard', does: 'guard', profession: 'zoo_guard', wage: 220, per: 1, start: 1, most: 4 },
        { id: 'seller', name: 'Ticket seller', does: 'sell', profession: 'ticket_seller', wage: 150, per: 1, start: 1, most: 1 },
      ],
      // Along the promenade (art/zoo_stands.py): the counters' vendors are census residents.
      stands: [
        { id: 'food', name: 'Food stand', model: 'food_stand', size: [3.4, 2.3, 3.1], price: 18000, draw: 15, stay: 0.5,
          sell: { spend: 9, share: 0.55, serves: 40, profession: 'stand_vendor', wage: 130 } },
        { id: 'drinks', name: 'Drinks kiosk', model: 'drinks_stand', size: [2.6, 2.3, 3.1], price: 9000, draw: 8, stay: 0.25,
          sell: { spend: 4, share: 0.6, serves: 60, profession: 'stand_vendor', wage: 120 } },
        { id: 'gifts', name: 'Gift shop', model: 'gift_stand', size: [3.6, 2.3, 3.1], price: 30000, draw: 10, stay: 0.25,
          sell: { spend: 14, share: 0.2, serves: 25, profession: 'stand_vendor', wage: 140 } },
        { id: 'toilets', name: 'Restrooms', model: 'toilet_block', size: [3.6, 2.3, 2.9], price: 22000, draw: 20, stay: 0.75 },
      ],
      visitors: { tourist: 'tourist', most: 24 },
      office: { fightBack: 0.15 },
    } },
  // The county jail (jailPlan.ts): Jail Time sentences are served in its cells, in orange
  // (shared/hardcore.ts). Placed last, so nothing else in town moves.
  { id: 'jail', name: 'Bayhaven County Jail', verb: 'jail', zones: ['industrial', 'midtown', 'commercial', 'barrio', 'projects'], count: 1, sign: '#5a6170', signText: 'COUNTY JAIL',
    late: true, interior: 'jail', jobs: 8,
    jail: { uniform: { top: 'Long sleeve', topColor: '#d9661b', bottom: 'Track pants', bottomColor: '#d9661b', shoes: 'Sneakers', shoesColor: '#f2f2ee', hat: 'No hat', eyewear: 'None', chain: 'None', watch: 'None' } } },
  // The civic offices (civicPlans.ts), facing a town square (squares.ts) where there's room: the
  // courthouse and city hall behind their porticos on the biggest lots, the post office and the paper
  // beside them, the bail bondsmen and the lawyers across the street from the court. Placed last, so
  // nothing else in town moves.
  { id: 'courthouse', counterHours: 'day', name: 'County Courthouse', verb: 'court', zones: CIVIC, count: 1, sign: '#c8b88a', signText: 'COURTHOUSE',
    late: true, onSquare: 'large', front: 'portico', interior: 'courthouse', jobs: 12 },
  { id: 'city_hall', outing: 'errand', counterHours: 'day', name: 'City Hall', verb: 'city_hall', zones: CIVIC, count: 1, sign: '#b8c4d8', signText: 'CITY HALL',
    late: true, onSquare: 'large', front: 'portico', interior: 'city_hall', jobs: 10 },
  { id: 'post_office', outing: 'errand', counterHours: 'day', name: 'Post Office', verb: 'post_office', zones: [...CIVIC, 'residential', 'suburbs'], count: 2, sign: '#d8453a', signText: 'POST OFFICE',
    late: true, onSquare: 'small', interior: 'post_office', jobs: 6 },
  { id: 'paper', counterHours: 'day', name: 'The Bayhaven Courier', verb: 'newspaper', zones: CIVIC, count: 1, sign: '#2a2a2a', signText: 'THE COURIER',
    late: true, onSquare: 'small', interior: 'newsroom', jobs: 8 },
  { id: 'bail_bonds', counterHours: 'continuous', name: 'Liberty Bail Bonds', verb: 'bail_bonds', zones: [...CIVIC, 'residential', 'barrio'], count: 2, sign: '#e0c050', signText: 'BAIL BONDS 24HR',
    late: true, near: 'verb:court', interior: 'bail_bonds', jobs: 2 },
  { id: 'lawyer', counterHours: 'day', name: 'Attorney at Law', names: ['Hale & Moreno, Attorneys', 'Kessler Law'], verb: 'lawyer', zones: [...CIVIC, 'residential'], count: 2, sign: '#3a2a4a', signText: 'ATTORNEYS',
    late: true, near: 'verb:court', interior: 'law_office', jobs: 3 },
];

/** Where the kids are (docs/SPRINT.md 24, server kidLife.ts): the schools, in class on school days
 *  with recess out front, and the children's home, where a kid with nobody left goes to live. Their
 *  own list, put at the very end of the universe's services (index.ts), so every place already in
 *  town keeps its lot, spec and id. Until their own buildings arrive they stand in plain ones, with
 *  a plain walk-in ground floor (classrooms laid out as offices). The Home has its own: generated, its
 * yard behind it, and inside the hall, office, common room, dining room and a dormitory. */
export const KIDS_PLACES: ServiceSpec[] = [
  { id: 'school', name: 'Elementary School', names: ['Harbor View Elementary', 'Lincoln Elementary', 'Bayside Elementary'], verb: 'school',
    zones: ['residential', 'suburbs', 'barrio', 'projects'], count: 3, sign: '#f2c14a', signText: 'ELEMENTARY SCHOOL', late: true, plainInside: 'office' },
  { id: 'childrens_home', name: "Bayhaven Children's Home", verb: 'childrens_home', zones: ['residential', 'suburbs'], count: 1,
    sign: '#f29ac0', signText: "CHILDREN'S HOME", late: true, plainInside: 'orphanage',
    // A tired brick building, its yard out back (client render/rural/home.ts; docs/ARTIST-3.md).
    gen: 'childrens_home', yard: 5 },
];

/** Every strip club, whatever its tier, has the same pin on the map (one legend row). */
const STRIP_ICON = { color: '#ff5fa8', glyph: '♥', label: 'Strip club', group: 'clubs' as const };
const CLUB_MUSIC = ['eagle', 'bayhaven', 'wtf'];
/** A bar's radio shuffles between country, truck-stop rock, alternative rock, the 80s and WTF. */
const BAR_MUSIC = ['eagle', 'lotlizzard', 'flannel', 'mullet', 'wtf'];
/** A nightclub's dance floor shuffles between pop, rap, funk, the 80s and WTF. */
const NIGHTCLUB_MUSIC = ['kiss', 'bayhaven', 'trunk', 'mullet', 'wtf'];
/** An arcade's speakers: pop, the 80s and WTF. */
const ARCADE_MUSIC = ['kiss', 'mullet', 'wtf'];

export const PROPERTIES: PropertySpec[] = [
  { id: 'bungalow', name: 'Bungalow', kind: 'home', zones: ['suburbs'], count: 10, price: 45000, income: 0, garage: 2 },
  { id: 'family_home', name: 'Family Home', kind: 'home', zones: ['suburbs'], count: 6, price: 90000, income: 0, garage: 4 },
  { id: 'apartment', name: 'Apartment', kind: 'home', zones: ['residential', 'midtown', 'barrio'], count: 8, price: 30000, income: 0, garage: 1, interior: 'apartments' },
  { id: 'loft', name: 'Warehouse Loft', kind: 'home', zones: ['industrial'], count: 3, price: 65000, income: 0, garage: 6 },
  { id: 'penthouse', name: 'Penthouse', kind: 'home', zones: ['downtown'], count: 4, price: 350000, income: 0, garage: 8, interior: 'apartments' },
  { id: 'corner_store', outing: 'errand', counterHours: 'continuous', name: 'Corner Store', kind: 'business', zones: ['commercial', 'residential', 'barrio', 'projects'], count: 8, price: 25000, income: 450, garage: 0, signText: '24/7', signColor: '#2bb34a', atm: true, interior: 'shop',
    robbery: { till: 700, fightBack: 0.15 }, icon: { color: '#6fd37f', glyph: '24', label: 'Corner store', group: 'shops' } },
  { id: 'diner', outing: 'leisure', counterHours: 'extended', name: 'Diner', kind: 'business', zones: ['commercial', 'midtown'], count: 4, price: 50000, income: 900, garage: 0, signText: 'DINER', signColor: '#e04e8c', atm: true, interior: 'diner', onSquare: 'small',
    robbery: { till: 900, fightBack: 0.1 }, icon: { color: '#f07aa8', glyph: 'cup', label: 'Diner', group: 'shops' } },
  // Neighborhood bars: pool tables and a dartboard (tables.ts), the regulars to play for money.
  { id: 'dive_bar', outing: 'leisure', counterHours: 'extended', name: 'Bar', kind: 'business', zones: ['barrio', 'commercial', 'industrial', 'docks', 'midtown', 'projects'], count: 6, price: 60000, income: 1100, garage: 0,
    signText: 'BAR', signColor: '#e8a030', atm: true, interior: 'barroom', music: BAR_MUSIC, shuffle: true, icon: { color: '#e8a030', glyph: 'mug', label: 'Bar', group: 'clubs' }, robbery: { till: 1000, fightBack: 0.3 } },
  // The harbor's trades (zones.ts harbour premises): the crews' bar on the quay, and the shops that
  // fit out the boats and the anglers.
  { id: 'crew_bar', outing: 'leisure', counterHours: 'extended', name: 'The Rusty Hook', kind: 'business', zones: ['harbour'], premises: 'crew_bar', count: 1, price: 55000, income: 1000, garage: 0,
    signText: 'THE RUSTY HOOK', signColor: '#c8a04a', atm: true, interior: 'barroom', music: BAR_MUSIC, shuffle: true, icon: { color: '#e8a030', glyph: 'mug', label: 'Bar', group: 'clubs' }, robbery: { till: 900, fightBack: 0.45 } },
  { id: 'chandlery', outing: 'errand', counterHours: 'day', name: 'Ship Chandler', kind: 'business', zones: ['harbour'], premises: 'chandlery', count: 1, price: 40000, income: 650, garage: 0,
    signText: 'SHIP CHANDLER', signColor: '#2f6f9a', interior: 'shop', shelves: 'parts', robbery: { till: 600, fightBack: 0.2 } },
  { id: 'bait_tackle', outing: 'errand', counterHours: 'day', name: 'Bait & Tackle', kind: 'business', zones: ['harbour'], premises: 'bait_tackle', count: 1, price: 22000, income: 380, garage: 0,
    signText: 'BAIT & TACKLE', signColor: '#5e8a3a', interior: 'shop', robbery: { till: 400, fightBack: 0.1 } },
  { id: 'car_wash', name: 'Car Wash', kind: 'business', zones: ['commercial', 'industrial'], count: 3, price: 70000, income: 1300, garage: 0, signText: 'CAR WASH', signColor: '#3ab0e0', atm: true, perk: 'wash',
    icon: { color: '#7fd0f0', glyph: '≈', label: 'Car wash', group: 'shops' } },
  { id: 'nightclub', outing: 'leisure', counterHours: 'extended', name: 'Nightclub', kind: 'business', zones: ['midtown', 'downtown'], count: 3, price: 180000, income: 3500, garage: 0, signText: 'CLUB', signColor: '#a040ff', atm: true, perk: 'club', interior: 'club', music: NIGHTCLUB_MUSIC, shuffle: true, icon: { color: '#a040ff', glyph: '♪', label: 'Nightclub', group: 'clubs' },
    robbery: { till: 2400, fightBack: 0.35 } },
  { id: 'warehouse', counterHours: 'day', name: 'Warehouse', kind: 'business', zones: ['industrial', 'docks'], count: 4, price: 120000, income: 2200, garage: 0, signText: 'STORAGE', signColor: '#d9661b', perk: 'fence', interior: 'warehouse',
    icon: { color: '#e8955a', glyph: '▣', label: 'Warehouse', group: 'shops' } },
  // Strip clubs: the nicer the part of town, the nicer the club (stripClubs.ts). Each plays rock,
  // rap or anything goes: The Eagle, Radio Bayhaven or WTF.
  { id: 'peaches', outing: 'leisure', counterHours: 'extended', name: 'Peaches', kind: 'business', zones: ['docks', 'industrial', 'projects', 'barrio'], count: 3, price: 55000, income: 1000, garage: 0,
    signText: 'PEACHES', signColor: '#ff8a5c', atm: true, interior: 'stripclub_dive', music: CLUB_MUSIC, lapDance: { price: 40, seconds: 30 }, icon: STRIP_ICON, robbery: { till: 800, fightBack: 0.35 } },
  { id: 'velvet_room', outing: 'leisure', counterHours: 'extended', name: 'Velvet Room', kind: 'business', zones: ['commercial', 'midtown'], count: 3, price: 140000, income: 2600, garage: 0,
    signText: 'VELVET ROOM', signColor: '#c0306a', atm: true, interior: 'stripclub', music: CLUB_MUSIC, lapDance: { price: 100, seconds: 40 }, icon: STRIP_ICON, robbery: { till: 1600, fightBack: 0.4 } },
  { id: 'crown_club', outing: 'leisure', counterHours: 'extended', name: 'The Crown Club', kind: 'business', zones: ['downtown'], count: 2, price: 420000, income: 7500, garage: 0,
    signText: 'CROWN', signColor: '#c9a227', atm: true, interior: 'stripclub_vip', music: CLUB_MUSIC, lapDance: { price: 250, seconds: 50 }, icon: STRIP_ICON, robbery: { till: 3200, fightBack: 0.5 } },
  { id: 'office_tower', counterHours: 'day', name: 'Office Tower', kind: 'business', zones: ['downtown'], count: 3, price: 600000, income: 11000, garage: 0, signText: 'OFFICES', signColor: '#9fb4c4', interior: 'tower' },
  // Amusement arcades: cabinets round the walls (tables.ts), a dollar a play, half the coins the
  // owner's. (Last in the list, so placing them moves none of the others.)
  { id: 'arcade', outing: 'leisure', counterHours: 'extended', name: 'Arcade', kind: 'business', zones: ['commercial', 'midtown', 'downtown', 'residential'], count: 3, price: 80000, income: 1200, garage: 0,
    signText: 'ARCADE', signColor: '#3cf0ff', atm: false, interior: 'arcade', music: ARCADE_MUSIC, shuffle: true, icon: { color: '#3cf0ff', glyph: '▶', label: 'Arcade', group: 'clubs' }, robbery: { till: 600, fightBack: 0.1 } },
  // Vet's offices (interiorPlans.ts `vet`): a vet, a vet nurse and a receptionist, census hires on
  // their shifts, paid by whoever owns it. (After the arcades, so placing them moves nothing else.)
  { id: 'vet_office', outing: 'errand', counterHours: 'day', name: 'Vet\'s Office', kind: 'business', zones: ['residential', 'suburbs', 'commercial', 'midtown'], count: 3, price: 95000, income: 1100, garage: 0,
    signText: 'VET', signColor: '#2f9e8a', atm: false, interior: 'vet', robbery: { till: 500, fightBack: 0.05 },
    icon: { color: '#2f9e8a', glyph: 'V', label: 'Vet\'s office', group: 'services' } },
  // The airport's bar, airside past security against the glass onto the apron (world/terminalLayout.ts):
  // the terminal is its premises, and it prices like an airport (airportFood.ts). (Last, so placing
  // it moves nothing else.)
  { id: 'airport_bar', outing: 'leisure', counterHours: 'extended', name: 'Departures Bar', kind: 'business', zones: ['airport'], airport: 'terminal', count: 1, price: 160000, income: 1700, garage: 0,
    atm: true, interior: 'terminal', icon: { color: '#e8a030', glyph: 'mug', label: 'Bar', group: 'clubs' }, robbery: { till: 1500, fightBack: 0.1 } },
];
