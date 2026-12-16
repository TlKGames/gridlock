import { CONDITIONS } from './health';
import type { CrimeKind, CrimeSpec, RoleCrew, ServiceCall, Squad, WantedLevel } from '../../shared/packs/types';
import type { Respect, Rules } from '../../shared/packs/defaults';

const patrol: Squad = { vehicle: 'police', crew: ['cop', 'cop'] };
const motor: Squad = { vehicle: 'police_bike', crew: ['cop'] };
const interceptor: Squad = { vehicle: 'police_suv', crew: ['cop', 'cop'] };
const swat: Squad = { vehicle: 'swat', crew: ['swat', 'swat', 'swat', 'swat'] };
const air: Squad = { vehicle: 'heli_police', crew: ['cop', 'swat'] };
const feds: Squad = { vehicle: 'federal', crew: ['agent', 'agent', 'agent'] };
const army: Squad = { vehicle: 'army_truck', crew: ['soldier', 'soldier', 'soldier', 'soldier'] };
const gunTruck: Squad = { vehicle: 'humvee_gun', crew: ['soldier', 'soldier', 'soldier'] };
const mrap: Squad = { vehicle: 'mrap_gun', crew: ['soldier', 'soldier', 'soldier', 'soldier'] };
const armor: Squad = { vehicle: 'tank', crew: ['soldier'] };
const gunship: Squad = { vehicle: 'gunship', crew: ['soldier'] };

/** Wanted levels 1..5 (index 0 = level 1). */
export const WANTED: WantedLevel[] = [
  { heat: 10, lethal: false, respond: 10, every: 9, squads: [{ squad: patrol, max: 3 }, { squad: motor, max: 1 }] },
  { heat: 40, lethal: true, respond: 7, every: 6, squads: [{ squad: patrol, max: 4 }, { squad: motor, max: 2 }, { squad: interceptor, max: 2 }] },
  { heat: 100, lethal: true, respond: 5, every: 4.5, squads: [{ squad: patrol, max: 3 }, { squad: interceptor, max: 2 }, { squad: swat, max: 2 }, { squad: air, max: 1 }] },
  { heat: 200, lethal: true, respond: 3, every: 3.5, squads: [{ squad: interceptor, max: 2 }, { squad: swat, max: 2 }, { squad: feds, max: 2 }, { squad: air, max: 1 }] },
  { heat: 350, lethal: true, respond: 3, every: 3.5, squads: [{ squad: feds, max: 2 }, { squad: army, max: 1 }, { squad: gunTruck, max: 2 }, { squad: mrap, max: 1 }, { squad: armor, max: 1 }, { squad: gunship, max: 1 }] },
];

/** Crimes: heat added when witnessed by a lawful unit (civilian witnesses report half), and the
 *  felony it puts on the offender's record (witnessed or not). `cooldown` stops one ongoing act
 *  (standing in a base, one blast) from being recorded many times. */
export const CRIMES: Record<CrimeKind, CrimeSpec> = {
  gunfire: { heat: 2 },
  assault: { heat: 6, felony: 'Assault', bail: 500 },
  assaultLaw: { heat: 25, felony: 'Assaulting an officer', bail: 2500 },
  murder: { heat: 18, felony: 'Murder', bail: 10000 },
  murderLaw: { heat: 60, felony: 'Murdering an officer', bail: 25000 },
  escape: { heat: 100, felony: 'Prison escape' },
  vehicularHomicide: { heat: 18, felony: 'Vehicular homicide', bail: 5000 },
  // A cop who sees you take a car makes you wanted; a passer-by only reports it (half: no star alone).
  carjack: { heat: 14, felony: 'Carjacking', bail: 1500 },
  vehicleTheft: { heat: 10, felony: 'Grand theft auto', bail: 1000 },
  explosion: { heat: 15, felony: 'Arson', cooldown: 3, bail: 2000 },
  trespass: { heat: 30, felony: 'Trespassing on a military base', cooldown: 60, bail: 1500 },
  bankRobbery: { heat: 200, felony: 'Bank robbery', cooldown: 30, bail: 15000 },
  robbery: { heat: 30, felony: 'Armed robbery', cooldown: 20, bail: 3000 },
};

export const SERVICE_CALLS: { medic: ServiceCall; fire: ServiceCall } = {
  medic: { squad: { vehicle: 'ambulance', crew: ['paramedic', 'paramedic'] }, maxActive: 3 },
  fire: { squad: { vehicle: 'firetruck', crew: ['firefighter', 'firefighter'] }, maxActive: 2 },
};

/** Traffic drivers by vehicle role (first matching role wins); everything else is driven by a
 *  civilian of the zone. */
export const ROLE_CREWS: Record<string, RoleCrew> = {
  police: { driver: 'cop', partner: 'cop', partnerChance: 0.5, crew: true },
  military: { driver: 'soldier' },
  farm: { driver: 'ranch_hand', firm: true },
  // Swiftbox's trucks out on the industrial roads: a courier from the depot at the wheel.
  delivery: { driver: 'courier', firm: true },
};

/** Bayhaven plays on the engine's default tuning (packs/defaults.ts); these name its own ids. */
export const RULES: Partial<Rules> = {
  clerk: 'clerk',
  // Cars are insured with Anchor Mutual: 10% of the price for coverage, a 5% deductible on a claim, back in a minute.
  insurer: { name: 'Anchor Mutual', premium: 0.1, excess: 0.05, minExcess: 250, wait: 60 },
  counterGun: { weapon: 'shotgun', ammo: 24 },
  // Property's on Sellow, the town's own listings app.
  listings: { name: 'Sellow', estimateName: 'Sellestimate', kinds: { house: 'Houses', flat: 'Apartments', business: 'Businesses', grounds: 'Ranches & zoos' },
    roomArea: 22, nearby: 40, bands: [50000, 150000, 500000], offerHours: 24, rent: { rate: 0.004, share: 0.35, evictDays: 3, awayRealDays: 14 },
    estimate: { drift: 0.012, revert: 0.08, crimeKeep: 0.85, crimePer: 0.0005, crimeFloor: 0.75, item: 1500, items: 30000, takingsDays: 10, days: 30 },
    // The apartment buildings' names (server/game/flats.ts): a name and a form, "Marlowe Arms".
    buildings: {
      names: ['Marlowe', 'Harbor', 'Calloway', 'Bayview', 'Ashford', 'Pier Street', 'Whitmore', 'Lantern', 'Delancey', 'Tidewater',
        'Remington', 'Crown', 'Belmont', 'Saltmarsh', 'Carrington', 'Ferry', 'Halloway', 'Gull Point', 'Kensey', 'Anchor', 'Fairmont',
        'Driftwood', 'Stanton', 'Beacon', 'Morrow', 'Wharfside', 'Vandermeer', 'Dockside', 'Prescott', 'Seawall'],
      forms: ['House', 'Court', 'Arms', 'Towers', 'Lofts', 'Place', 'Terrace', 'Apartments'] } },
  startWeapons: [{ weapon: 'pistol', ammo: 60 }],
  citySeed: 1337,
  homeMoveOutPerHour: 0.25,
  winterCamps: { buildIn: 12, thawIn: 6 },
  campSweeps: { intervalDays: 7, hour: 9, rebuildDays: 3 },
  nightWork: { zones: ['projects', 'barrio', 'commercial', 'docks'], perDistrict: 2,
    start: 21 * 60, end: 5 * 60, price: 60, recovery: 20, sting: 0.12, affiliated: 0.6, arch: 'streetwalker' },
  residentHealth: { conditions: CONDITIONS, campMental: 2, campAddiction: 4, lossChance: .08, evictionChance: .15 },
  regionalCommute: { car: 'sedan', settleDays: 7 },
  outsideTowns: [
    { name: 'Cedar Vale', entry: 'first', workers: 3 },
    { name: 'Port Alder', entry: 'last', workers: 3 },
  ],
  migration: { turnover: 0.001, search: 0.2, jobPull: 0.8, rentShare: 0.5, joblessDays: 7, leaveJobless: 0.2,
    crimeHeat: 200, roughDays: 3, leaveRough: 0.01 },
};

export const RESPECT: Partial<Respect> = {};
