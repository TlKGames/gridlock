// Persistent room residents. Unit numbers are logical addresses even in buildings without interiors.
// Households are families (families.ts) and jobs are professions (professions.ts).
import { residentView } from '../censusSnapshot';
import { FIRMS, PROPERTIES, RULES, SERVICES, ZONES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { Building, City } from '../../shared/world/cityTypes';
import { flatsIn } from '../../shared/world/buildingUse';
import { closedCircuitLot, tryRelocateCircuitAddresses } from './circuitAddresses';
import { FLOOR_H } from '../../shared/world/levels';
import { ADULT, family, linkGrownChildren } from './families';
import { createFirms, type Firm } from './firms';
import { hauntAt } from './habits';
import { seedHealth } from './residentHealth';
import { outingAt } from './outings';
import { assignJobs, professionOf } from './professions';
import { addCampResidents, homeless } from './campCensus';

export interface Address {
  lot: number;
  homes: number;
  jobs: number;
  /** Included in jobs, but filled only by the airport roster. */
  airportShifts?: number;
}

export interface Household {
  id: number;
  lot: number;
  unit: number;
  surname?: string;
  /** The household its head grew up in (their parents' home): their family name comes from it. */
  from?: number;
  /** What it has to live on, 0 hard up .. 3 wealthy: its best earner's (ProfessionSpec.means). */
  means?: number;
  /** Set up by someone out of a homeless camp (housing.ts takeHome): no car of their own, so they're
   *  never handed one in traffic (residentPool.ts householdCar). */
  carless?: boolean;
  /** The housing market (housing.ts): this family no longer lives here (a newer household has the
   *  home); the record stays for who was related to whom. */
  gone?: boolean;
  /** Nobody left living here since this absolute game minute (day × 1440 + minutes). */
  emptySince?: number;
  /** On the market: the asking price and since when (absolute game minute). */
  sale?: { price: number; since: number };
  /** A player's home (their room profile key): nobody else lives here. */
  owner?: string;
  /** What the player paid for it (refunded if the city's reset: server/reset.ts). */
  paid?: number;
  /** Up for rent (rentals.ts), a day's rent: by its player owner, or by the market when it has none. */
  let?: { rent: number; since: number };
  /** A player renting it (their profile key): the day's rent, rent due and not yet paid, and the last
   *  game day they were in town (and paid for: rentals.ts), and the real time (ms) they were last in
   *  town (how long they've been away: rentals.ts). */
  tenant?: { key: string; rent: number; owed: number; in?: number; seen?: number };
  /** Days behind with the rent, with nobody earning (homelessness.ts): evicted at evictDays. */
  behind?: number;
  /** First game day without income or under sustained district crime pressure. */
  joblessSince?: number;
  roughSince?: number;
}

/** A member's place in their household. */
export type HouseRole = 'head' | 'partner' | 'child' | 'parent' | 'roommate';

export interface Resident {
  /** Stable corner and last completed shift, keyed by the evening it started. */
  nightPost?: number;
  nightDone?: number;
  conditions?: import('./residentHealth').Condition[];
  id: number;
  household: number;
  identity?: { name: string; gender: 'male' | 'female' };
  /** Years old (absent in hires made before families: treated as working age). */
  age?: number;
  role?: HouseRole;
  /** A roommate's own family name (the household's is the head's). */
  surname?: string;
  /** What they do for a living, or their stage of life (packs PROFESSIONS id). */
  profession?: string;
  commuteVin?: string;
  pickupVin?: string;
  occupiedLot?: number;
  /** In the hospital (`occupiedLot` its lot) till this game minute (day × 1440 + minute): taken
   *  there on a gurney (ai/gurney.ts), let out after (residentPool.ts updateOccupant). */
  ward?: number;
  walk?: { lot: number; minute: number; speed: number; points: { x: number; y: number; cross?: boolean }[] };
  archetype?: string;
  /** Gone from the city: died, or (`moved`) moved away with their household (housing.ts). */
  deceased?: boolean;
  moved?: boolean;
  /** Calendar label at arrival, independent of later calendar setting changes. */
  arrived?: string;
  /** Their habit (habits.ts): the place they stop by and when (minute of the day); null: none. */
  haunt?: { lot: number; at: number } | null;
  /** Their errand and their time out each day (outings.ts); null: none. */
  outings?: import('./outings').Outing[] | null;
  /** How they feel about each player (room profile key): -100 hate .. 100 (feelings.ts). */
  feelings?: Record<string, number>;
  /** Players (room profile keys) who've talked with them (systems/meet.ts): not strangers now. */
  met?: string[];
  /** Players (room profile keys) who got them up off the ground, and who killed them (got up again
   *  since, or they'd be gone): never forgotten (feelings.ts). */
  savedBy?: string[];
  killedBy?: string[];
  /** Dollars each player (room profile key) has spent on them at work: a dancer's tips and dances
   *  (systems/dancerNumbers.ts). */
  spent?: Record<string, number>;
  /** What's happened to them and theirs, newest last (lifeEvents.ts, feelings.ts). */
  history?: string[];
  /** Their death has been mourned: the household's moved on (lifeEvents.ts). */
  mourned?: boolean;
  /** `firm`: the business at the workplace they're on the books of (firms.ts). */
  job: Job | null;
  /** A second job, on a shift at least an hour clear of the first (serviceRoster.ts: a club's
   *  dancer who works days in an office). */
  side?: Job | null;
}

export interface Job { lot: number; start: number; duration: number; role?: 'clerk' | 'service'; post?: string; title?: string; travelMinutes?: number; firm?: number }

/** Whether `minutes` (time of day) falls in a job's shift, or (`trip`) the trip there just before it. */
export const onShift = (job: Job, minutes: number, trip = true) => {
  const lead = trip ? job.travelMinutes ?? 0 : 0;
  return (minutes - job.start + lead + 1440) % 1440 < job.duration + lead;
};

/** The job a resident's at (or on the way to) at `minutes`: the one whose shift it is (never leaving
 *  one early for the other), else their second job if they're on the way to it, else their first. */
export const activeJob = (r: Resident, minutes: number): Job | null => {
  if (!r.side) return r.job;
  if (onShift(r.side, minutes, false)) return r.side;
  if (r.job && onShift(r.job, minutes, false)) return r.job;
  return onShift(r.side, minutes) ? r.side : r.job;
};

/** The staff post (a counter, a service post) a resident's working or heading to at `minutes`. */
export const staffJob = (r: Resident, minutes: number): Job | undefined => {
  const job = activeJob(r, minutes);
  return job?.role ? job : undefined;
};

/** Whether two jobs' shifts come within an hour of each other (time to get from one to the other). */
export function shiftsClash(a: Job, b: Job): boolean {
  const GAP = 60;
  const span = (j: Job) => [j.start - GAP, j.duration + 2 * GAP];
  const [a0, al] = span(a), [b0, bl] = span(b);
  return ((b0 - a0) % 1440 + 1440) % 1440 < al || ((a0 - b0) % 1440 + 1440) % 1440 < bl;
}

export interface Census {
  /** Keep the previous shelter type between the build and thaw depths. */
  winterCamps?: boolean;
  /** Elapsed game dates, independent of the calendar display and household moves. */
  campRecovery?: { nextDay: number; lastLot?: number; sweptDay?: number };
  /** Absence means a pre-health census that needs its initial draw. */
  healthReady?: boolean;
  outsideMoveDay?: number;
  /** Regional applicant ID to permanent local ID. A move must never run twice. */
  settledOutside?: Record<number, number>;
  /** Separate from residents and households. No local home or vehicle entitlement. */
  outside?: import('./outsideWorkers').OutsideWorker[];
  householdParkingSeeded?: boolean;
  addresses: Address[];
  households: Household[];
  residents: Resident[];
  /** The businesses in the workplaces, by id - 1 (firms.ts). */
  firms?: Firm[];
  /** The last year the census aged into (game day / RULES.yearDays: lifeEvents.ts). */
  year?: number;
}

/** Homes in an apartment building: one per RULES.flatArea of floor space, so a wide block holds more
 *  than a narrow one of the same height. */
export function flatsOf(b: Building): number {
  const area = b.obb ? 4 * b.obb.hl * b.obb.hw : (b.rect.x1 - b.rect.x0) * (b.rect.y1 - b.rect.y0);
  return Math.max(1, Math.round((area * Math.max(1, Math.floor(b.h / FLOOR_H))) / RULES.flatArea));
}

/** Older cities can lack a harbor address entirely, or have an ordinary office where a
 *  trade now operates. Keep existing firm IDs, player investments and employees intact. */
export function restoreHarbourWorkplaces(city: City, census: Census): void {
  if (!city.harbours?.length) return;
  const addresses = new Map(census.addresses.map(a => [a.lot, a]));
  const firms = census.firms ??= [];
  const byLot = new Map(firms.map(f => [f.lot, f]));
  const missing: Address[] = [];
  for (const l of city.lots) {
    if (l.premises === undefined || !l.building) continue;
    const spec = ZONES[l.zone].premises![l.premises];
    let address = addresses.get(l.id);
    if (!address) {
      address = { lot: l.id, homes: 0, jobs: spec.jobs ?? Math.max(2, Math.min(20, Math.ceil(l.building.h / 2))) };
      census.addresses.push(address);
    }
    if (l.property !== undefined) continue;
    const firm = byLot.get(l.id);
    if (!firm || (!firm.player && !FIRMS.find(f => f.id === firm.spec)?.at.includes('premises:' + spec.id))) missing.push(address);
  }
  // Generate only the missing businesses without rerolling any resident's employer.
  if (!missing.length) return;
  for (const f of createFirms(city, { addresses: missing, households: [], residents: [] }, city.seed)) {
    const old = byLot.get(f.lot);
    if (old) { old.spec = f.spec; old.name = f.name; }
    else firms.push({ ...f, id: firms.length + 1 });
  }
}

export function createCensus(city: City, seed: number): Census {
  // Preserve established seeds and IDs. Only reroll a fresh city that could
  // never start, excluding track scenery before allocating homes and jobs.
  const census = rollCensus(city, seed, false);
  return tryRelocateCircuitAddresses(city, census) ? census : rollCensus(city, seed, true);
}

function rollCensus(city: City, seed: number, excludeTrack: boolean): Census {
  // Isolated stream: generating residents must never change streets, traffic, or mission rolls.
  const rng = new Rng(seed ^ 0x4c494645);
  const addresses: Address[] = [];
  const households: Household[] = [];
  const residents: Resident[] = [];
  const jobSlots: number[] = [];
  const heads = new Map<number, Resident>();
  // Homes standing empty, on the market from the start (RULES.homeVacancy; housing.ts lists them),
  // drawn from their own stream.
  const vacant = new Rng(seed ^ 0x56414341);
  const vacancy = city.geography ? Math.max(.01, RULES.homeVacancy + (city.geography.density-1)*.6) : RULES.homeVacancy;
  // A lot is one workplace: a generated building on a lot that already has one (a farm's outbuildings,
  // a walled site's halls, render/rural/) adds no jobs of its own.
  const staffed = new Set<number>();
  for (const building of city.buildings) {
    const lot = city.lots[building.lot];
    if (excludeTrack && closedCircuitLot(city, lot.id)) {
      addresses.push({ lot: lot.id, homes: 0, jobs: 0 });
      continue;
    }
    const property = lot.property === undefined ? undefined : PROPERTIES[lot.property];
    // (No one lives at the airport, world/airportLots.ts, nor in a harbor's premises: they're workplaces.)
    const residential = property ? property.kind === 'home' : lot.service === undefined && lot.airport === undefined && lot.premises === undefined &&
      (building.kind === 'house' || (building.kind === 'block' && (building.occupancy ? building.occupancy==='flats' : flatsIn(city.seed, lot.id))));
    const homes = residential ? (building.kind === 'house' ? 1 : flatsOf(building)) : 0;
    const service = lot.service === undefined ? undefined : SERVICES[lot.service];
    const premises = lot.premises === undefined ? undefined : ZONES[lot.zone].premises?.[lot.premises];
    const extra = building.gen !== undefined && staffed.has(lot.id);
    const jobs = residential || extra ? 0 : service?.jobs ?? premises?.jobs ?? Math.max(2, Math.min(20, Math.ceil(building.h / 2)));
    if (jobs > 0) staffed.add(lot.id);
    addresses.push({ lot: lot.id, homes, jobs });
    for (let j = 0; j < jobs; j++) jobSlots.push(lot.id);
    for (let unit = 1; unit <= homes; unit++) {
      const id = households.length + 1;
      households.push({ id, lot: lot.id, unit });
      if (!property && vacant.chance(vacancy)) continue;
      for (const m of family(rng, building.kind === 'house')) {
        const r: Resident = { id: residents.length + 1, household: id, job: null, age: m.age, role: m.role, identity: { name: '', gender: m.gender } };
        residents.push(r);
        if (m.role === 'head') heads.set(id, r);
      }
    }
  }
  linkGrownChildren(rng, households, heads);
  assignJobs(rng, city, residents, jobSlots);
  for (const r of residents) {
    const h = households[r.household - 1], m = professionOf(r)?.means;
    if (m !== undefined) h.means = Math.max(h.means ?? 0, m);
  }
  const census: Census = { addresses, households, residents };
  census.firms = createFirms(city, census, seed);
  addCampResidents(city, census, seed);
  seedHealth(census, seed);
  return census;
}

/** The workplaces' unfilled jobs, a lot id per opening (newcomers, school leavers). */
export function openJobSlots(census: Census): number[] {
  const workers = new Map<number, number>();
  for (const r of census.residents) {
    const { job, side, deceased } = residentView(census, r);
    if (deceased) continue;
    if (job && !job.post?.startsWith('airport/')) workers.set(job.lot, (workers.get(job.lot) ?? 0) + 1);
    if (side) workers.set(side.lot, (workers.get(side.lot) ?? 0) + 1);
  }
  for (const r of census.outside ?? []) {
    if (r.job && !r.deceased) workers.set(r.job.lot, (workers.get(r.job.lot) ?? 0) + 1);
  }
  const slots: number[] = [];
  for (const a of census.addresses) for (let n = workers.get(a.lot) ?? 0; n < a.jobs - (a.airportShifts ?? 0); n++) slots.push(a.lot);
  return slots;
}

/** Out and about on their own: everyone but children (who are in the census, never on the street). */
export const outAlone = (r: Resident): boolean => (r.age ?? ADULT) >= ADULT;

/** Can take a job (working age, alive, not already working, with an address). */
export const canWork = (r: Resident): boolean => !r.deceased && !r.job && (r.age ?? 30) >= ADULT && (r.age ?? 30) < 65 && !homeless(r);

/** Scheduled destination, including shifts spanning midnight. No offscreen tick is required. */
export function scheduledLot(census: Census, resident: Resident, minutes: number): number {
  // Counter staff travel before clock-in so the outgoing clerk can leave at shift end.
  const job = activeJob(resident, minutes);
  if (job && onShift(job, minutes)) return job.lot;
  return hauntAt(resident, minutes) ?? outingAt(resident, minutes) ?? census.households[resident.household - 1].lot;
}
