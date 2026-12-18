import { appendHousehold, appendResident, householdResidents, householdView, housingRevision, playerHomes, residentView } from '../censusSnapshot';
// The housing market (PLAN M5). When nobody's left living in a home (they died, or moved out) it goes
// up for sale, priced by its district and size. A family buys it after a while: someone leaving a
// shared apartment or their parents' home, or newcomers to the city with their own jobs. A city keeps a
// few homes on the market (RULES.homeVacancy): some stand empty from the start, and while the
// market's thin, families sell up slower and now and then one moves out of town. Some of the
// market's empty homes are up for rent instead (rentals.ts), taken by a family the same way. Players
// buy homes on the phone and sell them back to the market. Everything is kept on the census (saved).
import { DISTRICTS, PROFESSIONS, RULES, ZONES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import type { HomeListing } from '../../shared/protocol';
import type { Census, Household, Resident } from './census';
import { canWork, openJobSlots, outAlone } from './census';
import type { Player } from './entities';
import { dateOf, formatDate } from '../../shared/calendar';
import { closedCircuitLot } from './circuitAddresses';
import { assignEmployers, employerBatch, wageOf } from './firms';
import { family } from './families';
import { flatLabel, flatPlace } from './flats';
import { textTo } from './missions/cell';
import { assignHealth } from './residentHealth';
import { assignFamilyNames } from './familyNames';
import { assignJobs, professionOf, settleProfession } from './professions';
import { setTravelTimes } from './transit';
import type { World } from './world';

/** A home as the phone lists it, with its owner's key (the room names them): whether it's for sale,
 *  its rent a day if it's up for rent, and who rents it (rentals.ts). */
export type HomeInfo = Omit<HomeListing, 'owner' | 'mine'> & { key?: string; forSale: boolean; rent?: number; tenant?: Household['tenant'] };

// Addresses are fixed for the lifetime of a census. Apartment prices used to
// search the whole city for the unit count on every comparison in a sort.
const unitCounts = new WeakMap<Census, Map<number, number>>();

/** Floor area of a home (m²): a house is its footprint; an apartment its share of the building's floors. */
export function homeArea(city: City, census: Census, h: Household): number {
  const b = city.lots[h.lot].building;
  if (!b) return 60;
  const foot = (b.rect.x1 - b.rect.x0) * (b.rect.y1 - b.rect.y0);
  if (b.kind === 'house') return Math.round(foot);
  const floors = Math.max(1, Math.floor(b.h / 3));
  let counts = unitCounts.get(census);
  if (!counts) {
    counts = new Map();
    for (const a of census.addresses) counts.set(a.lot, a.homes);
    unitCounts.set(census, counts);
  }
  const homes = counts.get(h.lot) ?? 1;
  return Math.round(Math.max(35, Math.min(220, foot * floors / homes)));
}

/** What the home's worth: its district's price per m² times its floor, to the nearest $500. */
export function homePrice(city: City, census: Census, h: Household): number {
  const rate = ZONES[city.lots[h.lot].zone]?.homePrice ?? 300;
  return Math.max(5000, Math.round(rate * homeArea(city, census, h) / 500) * 500);
}

// A farm's house, stalls and workshop all share a lot. Keep the actual
// residential interior so storage can also distinguish those buildings.
const residences = new WeakMap<City, Map<number, City['interiors'][number]>>();
export function homeInterior(city: City, lot: number) {
  let homes = residences.get(city);
  if (!homes) {
    homes = new Map();
    for (const i of city.interiors) {
      if (i.layout === 'home' || i.layout === 'flats') homes.set(i.place.lot, i);
    }
    residences.set(city, homes);
  }
  return homes.get(lot);
}

/** Where you'd stand at the home: its door, or the street nearest a building without one. */
export function homeDoor(w: World, h: { lot: number }): { x: number; y: number } {
  const home = homeInterior(w.city, h.lot);
  if (home) return { x: home.place.x, y: home.place.y };
  return workplaceDoor(w, h);
}

const entrances = new WeakMap<City, Map<number, { x: number; y: number }>>();
/** Firms and lots without a residential interior use the general entrance. */
export function workplaceDoor(w: World, h: { lot: number }): { x: number; y: number } {
  const lot = w.city.lots[h.lot];
  if (lot.door) return lot.door;
  // Generic apartments and offices have their entrance on the interior.
  let doors = entrances.get(w.city);
  if (!doors) {
    doors = new Map();
    for (const i of w.city.interiors) if (i.generic) doors.set(i.place.lot, { x: i.place.x, y: i.place.y });
    entrances.set(w.city, doors);
  }
  const door = doors.get(h.lot);
  if (door) return door;
  const n = w.map.nearestNode((lot.rect.x0 + lot.rect.x1) / 2, (lot.rect.y0 + lot.rect.y1) / 2);
  return { x: n.x, y: n.y };
}

const meansFor = (price: number) => {
  const tier = RULES.homeMeansCeiling.findIndex(top => price <= top);
  return tier < 0 ? RULES.homeMeansCeiling.length : tier;
};

// Purchases use the city's price tiers. Rentals use actual daily shift earnings.
const dailyPay = (r: Resident) => wageOf(r) * ((r.job?.duration ?? 0) + (r.side?.duration ?? 0)) / 60;

export function affordable(h: Household, members: Resident[]): boolean {
  if (h.let && RULES.migration) {
    const pay = members.reduce((sum, r) => sum + dailyPay(r), 0);
    return h.let.rent <= pay * RULES.migration.rentShare;
  }
  if (!h.sale) return false;
  const tier = meansFor(h.sale.price);
  return members.some(r => (professionOf(r)?.means ?? 0) >= tier);
}

/** Hooks into the people on the street (ResidentPool): who's out right now, and a resident's new address. */
export interface Street { refresh(r: Resident): void; live(r: Resident): unknown; rehome(r: Resident, newcomer: boolean): void }

export class HousingMarket {
  afterLocalHiring?: (vacancies: number[]) => boolean;
  regionalBuyer?: (listing: Household) => import('./outsideWorkers').OutsideWorker | undefined;
  /** Listings or player homes changed: tell the players, save. */
  onChange: (ownership?: boolean) => void = () => {};
  /** A player no longer lives in a home (sold it, moved out, evicted): what they kept there goes to
   *  their safe deposit box (game/movingOut.ts). */
  onVacate: (key: string, h: Household) => void = () => {};
  private hour = -1;
  private occupied = new Uint8Array(0);
  private marketRows = new Uint32Array(0);

  constructor(private w: World, private census: Census, private street: Street) {
    // A new city's empty homes (census.ts, RULES.homeVacancy) are on the market from the start.
    this.prepare(Infinity);
    const living = this.occupied, now = this.now();
    for (const h of census.households) {
      this.clearOwnerLease(h); // Repair homes bought by their tenants in older saves.
      if (this.market(h) && !h.sale && !h.let && !living[h.id]) this.list(h, now);
    }
  }

  /** An empty home goes on the market: for rent (RULES.listings.rent.share of them), or for sale. */
  list(h: Household, now = this.now()): void {
    delete h.emptySince;
    if (new Rng(this.w.seed ^ Math.imul(h.id, 0x2545f491) ^ now).chance(RULES.listings.rent.share)) h.let = { rent: this.rentOf(h), since: now };
    else h.sale = { price: this.asking(h), since: now };
  }

  /** A day's rent on the market: a share of its Sellestimate, to the nearest $10. */
  rentOf(h: Household): number { return Math.max(10, Math.round((this.asking(h) * RULES.listings.rent.rate) / 10) * 10); }

  private now(): number { return this.w.gameDay * 1440 + Math.floor(this.w.gameMinutes); }
  /** What the home's asked for (and what selling it to the market is reckoned on): its Sellestimate,
   *  its price in its district's market today. */
  asking(h: Household): number {
    const price = homePrice(this.w.city, this.census, h), est = this.w.estimates;
    return est ? est.value(price, est.districtOf(h.lot)) : price;
  }
  /** A home's Sellestimate by its id (households index + 1), before what's been done to it. */
  worth(id: number): number { const h = this.census.households[id - 1]; return h ? this.asking(h) : 0; }
  // Household IDs are one-based and takeOver appends new rows. Rebuild
  // occupancy before moves, retaining only the storage across hourly scans.
  private scan?: { revision: number | undefined; resident: number; home: number; count: number; listed: number };

  // Prepare the read-only portion between hours. A death, move or listing
  // change invalidates it. At the boundary finish any remainder synchronously
  // before drawing random numbers, changing balances or publishing listings.
  private prepare(limit: number) {
    const revision = housingRevision(this.census);
    if (!this.scan || revision === undefined || revision !== this.scan.revision) {
      const size = this.census.households.length + 1;
      if (size > this.occupied.length) {
        this.occupied = new Uint8Array(size + 256);
        this.marketRows = new Uint32Array(size + 256);
      } else this.occupied.fill(0);
      this.scan = { revision, resident: 0, home: 0, count: 0, listed: 0 };
    }
    const scan = this.scan;
    while (scan.resident < this.census.residents.length && limit > 0) {
      const view = residentView(this.census, this.census.residents[scan.resident++]);
      if (!view.deceased) this.occupied[view.household] = 1;
      limit--;
    }
    while (scan.home < this.census.households.length && limit > 0) {
      const i = scan.home++;
      limit--;
      const view = householdView(this.census, this.census.households[i]);
      if (!this.market(view)) continue;
      this.marketRows[scan.count++] = i;
      if (view.sale || view.let) scan.listed++;
    }
    return scan;
  }
  /** A home the market deals in: lived in or empty, not a player's or rented by one, not a property
   *  bought at its door, not a spot in a homeless camp. */
  market(h: Household): boolean {
    const lot = this.w.city.lots[h.lot];
    // (Not the children's home's: a service's lot, kids/kidPlaces.ts.)
    return !h.gone && !closedCircuitLot(this.w.city, h.lot) && !h.owner && !h.tenant && lot.property === undefined && lot.service === undefined && lot.use !== 'camp';
  }
  /** Busy right now: out on the street, at work at a post, on the move. */
  busy(r: Resident): boolean {
    return !!(r.deceased || !outAlone(r) || r.job?.role || r.side || this.onTheMove(r));
  }
  /** Out just now (in the street, on the way somewhere, in at a place): over in a while, unlike a
   *  post or a second job. */
  onTheMove(r: Resident): boolean {
    return !!(r.occupiedLot !== undefined || r.walk || r.commuteVin || r.pickupVin || this.street.live(r));
  }

  /** Once a game hour: empty homes go on the market, families buy listed ones; with too few on the
   *  market, a family may move out of town. */
  update(): void {
    const now = this.now(), hour = Math.floor(now / 60);
    if (hour === this.hour) {
      if (housingRevision(this.census) !== undefined) this.prepare(768);
      return;
    }
    const first = this.hour < 0, newDay = Math.floor(this.hour / 24) !== this.w.gameDay;
    this.hour = hour;
    if (first) return;
    const { count, listed } = this.prepare(Infinity);
    const living = this.occupied, homes = this.marketRows;
    const rng = new Rng(this.w.seed ^ Math.imul(hour, 0x9e3779b1));
    const target = Math.ceil(count * RULES.homeVacancy), quiet = listed <= target;
    let changed = false;
    // Ease off as listings recover. A single missing listing shouldn't trigger a wave of departures.
    const pressure = RULES.migration && target ? Math.max(0, 1 - listed / target) : 1;
    if (quiet) for (let n = RULES.homeMoveOutPerHour * pressure; n > 0; n--) if (rng.chance(Math.min(1, n))) changed = this.moveOut(rng, now) || changed;
    // Each vacancy can be used only once in this pass. Local applicants get first consideration.
    let vacancies: number[] | undefined;
    const jobs = () => vacancies ??= openJobSlots(this.census);
    if (newDay && RULES.migration) changed = this.localJobs(rng, jobs, RULES.migration) || changed;
    // Multiple listings can sell together. Keep eligible residents in census
    // order for this pass, dropping each one as soon as they move.
    let candidates: Resident[] | undefined;
    const leavers = () => candidates ??= this.census.residents.filter(r => (r.role === 'roommate' || r.role === 'child') &&
      !this.busy(r) && !this.census.households[r.household - 1].gone);
    // Several families may arrive together. Find the highest existing ID once,
    // only when the first move succeeds, including residents who left town.
    let highest: number | undefined;
    let hire: ReturnType<typeof employerBatch> | undefined;
    const arrivals = {
      hire: (members: Resident[]) => (hire ??= employerBatch(this.census))(members),
      nextId: () => {
        highest ??= this.census.residents.reduce((max, r) => Math.max(max, residentView(this.census, r).id), 0);
        return ++highest;
      },
    };
    for (let i = 0; i < count; i++) {
      const h = this.census.households[homes[i]];
      const view = householdView(this.census, h);
      const on = view.sale ?? view.let;
      if (on) {
        if (now - on.since >= RULES.homeListedHours * 60 && rng.chance(quiet ? RULES.homeSaleQuietPerHour : RULES.homeSalePerHour)) changed = this.moveIn(h, rng, leavers, jobs, arrivals) || changed;
      } else if (living[view.id]) { if (view.emptySince !== undefined) delete h.emptySince; }
      else if (view.emptySince === undefined) h.emptySince = now;
      else if (now - view.emptySince >= RULES.homeVacantHours * 60) {
        this.list(h, now);
        changed = true;
      }
    }
    if (newDay && this.afterLocalHiring) changed = this.afterLocalHiring(jobs()) || changed;
    if (changed) this.onChange();
  }

  /** Ordinary employees may leave a job. Give them at least a day between jobs.
   *  Dedicated posts, second jobs and player payrolls have their own staffing rules. */
  private localJobs(rng: Rng, jobs: () => number[], rules: NonNullable<typeof RULES.migration>): boolean {
    let changed = false;
    const idle = PROFESSIONS.find(p => p.life === 'unemployed');
    const applicants: Resident[] = [];
    for (const r of this.census.residents) {
      const view = residentView(this.census, r);
      if (view.deceased || view.side) continue;
      if (!view.job) {
        if (canWork(view) && rng.chance(rules.search) && !this.busy(r)) applicants.push(r);
      } else if (!view.job.role && view.job.firm && !this.census.firms?.[view.job.firm - 1]?.player &&
          rng.chance(rules.turnover) && !this.busy(r)) {
        r.job = null;
        this.street.refresh(r);
        settleProfession(r, idle);
        changed = true;
      }
    }
    if (!applicants.length || !jobs().length) return changed;
    assignJobs(rng, this.w.city, applicants, jobs());
    const hired = applicants.filter(r => r.job);
    assignEmployers(this.census, hired);
    setTravelTimes(this.w.city, this.census, hired);
    for (const r of hired) {
      this.street.refresh(r);
      const home = this.census.households[r.household - 1];
      home.means = Math.max(home.means ?? 0, professionOf(r)?.means ?? 0);
      delete home.joblessSince;
    }
    return changed || hired.length > 0;
  }

  /** A new household takes the home over; the old one's record stays (gone). */
  private takeOver(h: Household): Household {
    const fresh: Household = { id: this.census.households.length + 1, lot: h.lot, unit: h.unit };
    h.gone = true;
    delete h.sale; delete h.let; delete h.emptySince;
    return appendHousehold(this.census, fresh);
  }

  /** Someone buys the home and moves in: true if anyone could. */
  private moveIn(h: Household, rng: Rng, candidates: () => Resident[], jobs: () => number[],
      arrivals: { nextId(): number; hire(members: Resident[]): void }): boolean {
    const means = RULES.migration ? 0 : meansFor(h.sale?.price ?? this.asking(h));
    // Leaving home: a roommate, or a grown child, who can afford it.
    const migration = RULES.migration, rent = h.let?.rent;
    const tier = migration ? (h.sale ? meansFor(h.sale.price) : Infinity) : means;
    const leavers = candidates().filter(r => {
      const view = residentView(this.census, r);
      if (view.role === 'head' || (migration && !view.job)) return false;
      if (migration && rent !== undefined) return rent <= dailyPay(view) * migration.rentShare;
      return (professionOf(view)?.means ?? 0) >= tier;
    });
    // Open positions attract outside applicants. Otherwise keep the usual local split.
    if (leavers.length && rng.chance(RULES.migration && jobs().length ? 1 - RULES.migration.jobPull : 0.5)) {
      const r = rng.pick(leavers), old = this.census.households[r.household - 1];
      const fresh = this.takeOver(h);
      if (r.role === 'child') { fresh.from = old.id; fresh.surname = old.surname; }
      else fresh.surname = r.surname ?? old.surname;
      fresh.means = professionOf(r)?.means ?? 0;
      r.household = fresh.id;
      r.role = 'head';
      delete r.surname;
      this.settle([r], false);
      return true;
    }
    // A commuter already has a job. Only consume an empty, affordable sale
    // after local movers have had their chance, without taking another vacancy.
    if (h.sale && this.regionalBuyer && this.market(h) &&
        !householdResidents(this.census, h.id).some(r => !r.deceased && !r.moved)) {
      const worker = this.regionalBuyer(h);
      if (worker?.job && worker.identity && !this.census.settledOutside?.[worker.id]) {
        const fresh = this.takeOver(h), id = arrivals.nextId();
        fresh.surname = worker.identity.name.split(' ').at(-1);
        fresh.means = professionOf(worker)?.means ?? 0;
        const date = dateOf(this.w.calendarDay, 0, this.w.calendar);
        const resident = appendResident(this.census, {
          id, household: fresh.id, role: 'head', age: worker.age, identity: worker.identity,
          job: { ...worker.job }, profession: worker.profession, archetype: worker.archetype,
          arrived: formatDate(date, this.w.calendar) + ' ' + date.year,
          history: ['Moved here from ' + worker.origin + '.'],
        });
        (this.census.settledOutside ??= {})[worker.id] = id;
        this.settle([resident], true);
        return true;
      }
    }
    // Try the job offers before consuming a listing, a household ID or any vacancies.
    const slots = jobs();
    if (RULES.migration && !slots.length) return false;
    const house = this.w.city.lots[h.lot].building?.kind === 'house';
    const members: Resident[] = family(rng, house).map(m => ({ id: 0, household: 0, job: null, age: m.age, role: m.role,
      identity: { name: '', gender: m.gender } }));
    assignJobs(rng, this.w.city, members, slots);
    if (RULES.migration && (!members.some(r => r.job) || !affordable(h, members))) {
      for (const r of members) if (r.job) slots.push(r.job.lot);
      return false;
    }
    const fresh = this.takeOver(h);
    const calendar = this.w.calendar, date = dateOf(this.w.calendarDay, 0, calendar);
    const arrival = `${formatDate(date, calendar)} ${date.year}`;
    for (const r of members) {
      r.id = arrivals.nextId();
      r.household = fresh.id;
      if (RULES.migration) r.arrived = arrival;
    }
    fresh.means = Math.max(means, ...members.map(r => professionOf(r)?.means ?? 0));
    for (let i = 0; i < members.length; i++) members[i] = appendResident(this.census, members[i]);
    arrivals.hire(members);
    this.settle(members, true);
    assignFamilyNames(this.census, this.w.seed, members);
    return true;
  }

  /** Someone with work now and no home of their own (out of a homeless camp: homelessness.ts) takes
   *  one of the cheaper listings they can afford: true if there was one. */
  takeHome(r: Resident, rng: Rng): boolean {
    const means = professionOf(r)?.means ?? 0;
    const fits: { home: Household; price: number }[] = [];
    for (const h of this.census.households) {
      if (!(h.sale || h.let) || !this.market(h)) continue;
      const price = h.sale?.price ?? this.asking(h);
      if (RULES.migration ? !affordable(h, [r]) : meansFor(price) > means) continue;
      let i = fits.length;
      while (i && fits[i - 1].price > price) i--;
      if (i < 5) fits.splice(i, 0, { home: h, price });
      if (fits.length > 5) fits.pop();
    }
    if (!fits.length) return false;
    const old = this.census.households[r.household - 1], fresh = this.takeOver(rng.pick(fits).home);
    fresh.surname = old.surname;
    fresh.means = means;
    fresh.carless = true;
    r.household = fresh.id;
    r.role = 'head';
    delete r.haunt; delete r.outings;
    // Their camp spot's record goes with them (nobody else lives in it).
    if (!householdResidents(this.census, old.id).some(o => !o.deceased)) old.gone = true;
    // (New to the street's indexes at work as well as home.)
    assignEmployers(this.census, [r]);
    this.settle([r], true);
    this.onChange();
    return true;
  }

  /** A family moves out of town, all of them at home and none at a post: they're gone from the city
   *  (`deceased`, never mourned: `moved`), and the home goes straight on the market. */
  private moveOut(rng: Rng, now: number): boolean {
    for (let tries = 0; tries < 20; tries++) {
      const h = rng.pick(this.census.households);
      if (!this.market(h) || h.sale || h.let) continue;
      const members = householdResidents(this.census, h.id).filter(r => !r.deceased);
      if (!members.length || members.some(r => outAlone(r) && this.busy(r))) continue;
      this.depart(h, members, now);
      return true;
    }
    return false;
  }

  /** Only for households cleared to move together. Keep history and release all their positions. */
  depart(h: Household, members: Resident[], now = this.now()): void {
    for (const r of members) { r.deceased = true; r.moved = true; r.mourned = true; this.street.refresh(r); }
    delete h.behind; delete h.joblessSince; delete h.roughSince;
    this.list(h, now);
  }

  /** New addresses and jobs are decided. Refresh travel times and the street's indexes. */
  private settle(moved: Resident[], newcomers: boolean): void {
    if (newcomers) for (const r of moved) assignHealth(r, this.w.seed);
    for (const r of moved) if (r.job && !r.job.role) delete r.job.travelMinutes;
    setTravelTimes(this.w.city, this.census, moved);
    for (const r of moved) this.street.rehome(r, newcomers);
  }

  /** Listings and players' homes, for the phone. */
  homes(): HomeInfo[] {
    const city = this.w.city;
    return this.census.households.filter(h => !h.gone && !closedCircuitLot(city, h.lot) && (h.sale || h.owner || h.let || h.tenant)).map(h => {
      const door = homeDoor(this.w, h);
      return { id: h.id, lot: h.lot, unit: h.unit, x: door.x, y: door.y,
        zone: ZONES[city.lots[h.lot].zone]?.name ?? '', area: homeArea(city, this.census, h),
        price: h.sale?.price ?? this.asking(h), key: h.owner, forSale: !!h.sale, rent: h.let?.rent, tenant: h.tenant };
    });
  }

  /** A home's player owner (their profile key), if it's a player's. */
  ownerOf(id: number): string | undefined { const h = this.census.households[id - 1]; return h && !h.gone ? h.owner : undefined; }

  // Each relisting creates a new ad, even at the same price in the same game minute.
  // Keep IDs out of the census and invalidate outstanding quotes on room reload.
  private readonly rentalIds = new WeakMap<NonNullable<Household['let']>, string>();
  rentQuote(id: number): string | undefined {
    const ad = this.census.households[id - 1]?.let;
    if (!ad) return undefined;
    let quote = this.rentalIds.get(ad);
    if (!quote) {
      quote = crypto.randomUUID();
      this.rentalIds.set(ad, quote);
    }
    return quote;
  }

  /** Public terms of possession, independent of private identity, arrears and billing dates. */
  offerTerms(id: number, buyer: string): string | undefined {
    const h = this.census.households[id - 1];
    if (!h?.owner || h.gone) return undefined;
    if (h.tenant) return (h.tenant.key === buyer ? 'self:' : 'occupied:') + h.tenant.rent;
    return h.let ? 'listed:' + h.let.rent : 'vacant';
  }

  /** The homes a player lives in: their own (not let out to someone), and the one they rent. */
  homesOf(key: string): Household[] {
    return playerHomes(this.census).filter(h => !h.gone && ((h.owner === key && !h.tenant) || h.tenant?.key === key));
  }

  // The tenant stays in place as owner. Normal lease termination would move their
  // belongings out and advertise the home for rent again.
  private clearOwnerLease(h: Household): void {
    if (!h.owner || h.tenant?.key !== h.owner) return;
    delete h.tenant;
    delete h.let;
  }

  /** A player's home changes hands (sold to another player in the property app, game/sellowDeals.ts). */
  transfer(id: number, to: string, paid: number): void {
    const h = this.census.households[id - 1];
    if (!h || h.gone) return;
    const from = h.owner;
    h.owner = to; h.paid = paid;
    delete h.let; // The seller's rental ad ends at closing. A third-party lease continues.
    this.clearOwnerLease(h);
    if (from && from !== to) this.onVacate(from, h);
    this.onChange(true);
  }

  /** The homes a player owns. */
  owned(key: string): Household[] { return playerHomes(this.census).filter(h => !h.gone && h.owner === key); }

  /** A player buys a listed home: from the bank first, then cash on hand. Error or null. */
  buy(pl: Player, id: number): string | null {
    const h = this.census.households[id - 1];
    if (!h) return 'That home isn\'t for sale.';
    // Sold while the list was on your phone: a family moved in, or another player bought it.
    if (h.gone) return 'Someone else just bought that home.';
    if (!h.sale || closedCircuitLot(this.w.city, h.lot)) return 'That home isn\'t for sale anymore.';
    const price = h.sale.price;
    if (pl.bank + pl.cash < price) return `You need $${price.toLocaleString('en-US')}.`;
    const fromBank = Math.min(pl.bank, price);
    pl.bank -= fromBank; pl.cash -= price - fromBank;
    const home = this.takeOver(h);
    home.owner = pl.ownerKey; home.paid = price;
    // Where it is, said in full: an apartment's number, floor, building and district; a house's district.
    const city = this.w.city, flat = flatPlace(city, h.lot, h.unit);
    const district = (city.geography?.districts ?? DISTRICTS)[city.blocks[city.lots[h.lot].block]?.district]?.name ?? 'the city';
    this.w.notify('money', `Bought ${flat ? flatLabel(flat) : `a house in ${district}`}: -$${price.toLocaleString('en-US')}`, pl);
    textTo(pl, RULES.listings.name, `${flat ? flatLabel(flat) : `Your house in ${district}`} is yours. Its front door is pinned on your map, and its listing can take you there.`);
    this.onChange(true);
    return null;
  }

  /** A character started over (server/startOver.ts): their homes go back on the market as sell()
   *  puts them, with nothing paid. */
  release(key: string): void {
    for (const h of this.owned(key)) {
      delete h.owner; delete h.paid; delete h.let;
      if (!h.tenant) h.sale = { price: this.asking(h), since: this.now() };
      this.onVacate(key, h);
    }
    this.onChange(true);
  }

  /** A player sells their home to the market: paid into the bank now, and it's listed for a family. */
  sell(pl: Player, id: number): string | null {
    const h = this.census.households[id - 1];
    if (!h || h.gone || h.owner !== pl.ownerKey) return 'That isn\'t your home.';
    const price = this.asking(h), paid = Math.round(price * RULES.homeSellBack);
    delete h.owner; delete h.paid; delete h.let;
    // Let to someone, it stays theirs to rent from the market (it's listed when they move out).
    if (!h.tenant) h.sale = { price, since: this.now() };
    this.onVacate(pl.ownerKey, h);
    pl.bank += paid;
    this.w.notify('money', `Sold your home: +$${paid.toLocaleString('en-US')} to the bank`, pl);
    this.onChange(true);
    return null;
  }
}
