// Firms (PLAN M6): the businesses in the city's workplaces (packs FIRMS). A building can hold several,
// a suite or floor each, and its workers are each firm's staff. Every firm has an owner: one of the
// city's better-off residents, a holding company, the gang whose turf it's on, or a player who bought
// it. Whoever owns it pays the wages (RULES.wages by the worker's means) and keeps the takings
// (FirmSpec.revenue an hour worked); the payroll itself is firmBook.ts.
import { DISTRICTS, FACTIONS, FIRMS, NAME_PARTS, RULES, type FirmSpec } from '../../shared/packs';
import { residentView } from '../censusSnapshot';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { turfDistrict, turfGang } from '../../shared/world/gangTurf';
import type { Census, Resident } from './census';
import { professionOf, workplaceTags } from './professions';

export interface Firm {
  id: number;
  lot: number;
  /** Its suite or floor in the building (1 when it has the place to itself). */
  suite: number;
  spec: string;
  name: string;
  /** Who owns it when no player does: 'resident:<id>', 'gang:<faction id>' or 'company'. */
  owner: string;
  /** The player who bought it (room profile key). */
  player?: string;
  /** Today's takings and wages so far (a player's firm; settled at midnight). */
  ledger?: { revenue: number; wages: number };
}

export const firmSpec = (f: Firm): FirmSpec | undefined => FIRMS.find(s => s.id === f.spec);

/** Sets up the city's firms and puts each workplace's workers on their staff. */
export function createFirms(city: City, census: Census, seed: number): Firm[] {
  const firms: Firm[] = [];
  if (!FIRMS.length) return firms;
  const rng = new Rng(seed ^ 0x4649524d);
  const owners = census.residents.filter(r => (professionOf(r)?.means ?? 0) >= 2 && (r.age ?? 30) >= 30);
  const surname = () => rng.pick(NAME_PARTS.last);
  for (const a of census.addresses) {
    const lot = city.lots[a.lot];
    if (!a.jobs || lot.service !== undefined || lot.property !== undefined) continue;
    // A place with its own firms (a harbor premises: 'premises:<id>') is that one business.
    const { place, general } = workplaceTags(city, a.lot);
    const own = FIRMS.filter(f => f.at.some(t => place.includes(t)));
    let options = own.length ? own : FIRMS.filter(f => f.at.some(t => t !== 'any' && general.includes(t)));
    if (!options.length) options = FIRMS.filter(f => f.at.includes('any'));
    if (!options.length) continue;
    const district = city.blocks[lot.block].district, gang = turfGang(city, turfDistrict(city.blocks[lot.block]));
    const suites = own.length || a.jobs <= 5 ? 1 : Math.min(4, 1 + Math.floor(a.jobs / 8));
    for (let suite = 1; suite <= suites; suite++) {
      const spec = rng.weighted(options.map(f => ({ ...f, weight: f.weight ?? 1 })));
      const name = rng.pick(spec.names).replace('{surname}', surname()).replace('{surname2}', surname())
        .replace('{place}', (city.geography?.districts ?? DISTRICTS)[district]?.name ?? 'Bay');
      const owner = gang && rng.chance(0.15) ? 'gang:' + gang : owners.length && rng.chance(0.5) ? 'resident:' + rng.pick(owners).id : 'company';
      firms.push({ id: firms.length + 1, lot: a.lot, suite, spec: spec.id, name, owner });
    }
  }
  assignEmployers(census, census.residents, firms);
  return firms;
}

/** Whether a job is on its workplace's books: a census job there, or a post its firm keeps out in
 *  the open (a harbor premises' traders and crews: serviceRoster.ts 'staff/...'). */
const onBooks = (job: NonNullable<Resident['job']>): boolean =>
  !job.role || (job.role === 'service' && !!job.post?.startsWith('staff/'));

/** Only hiring, generation and legacy save repair can assign a worker to a suite.
 * Count existing jobs once per batch, keeping census order as the tie breaker. */
export function assignEmployers(census: Census, hires: Resident[], firms = census.firms ?? []): void {
  if (!firms.length || !hires.length) return;
  employerBatch(census, firms)(hires);
}

/** Reuse counts only within one synchronous series of new hires. Each group
 * arrives without a firm and gets its assignment before its commute is set. */
export function employerBatch(census: Census, firms = census.firms ?? []): (hires: Resident[]) => void {
  if (!firms.length) return () => {};
  const byLot = new Map<number, number[]>();
  for (const f of firms) {
    const ids = byLot.get(f.lot);
    if (ids) ids.push(f.id); else byLot.set(f.lot, [f.id]);
  }
  const counts = new Uint32Array(firms.length + 1);
  for (const r of census.residents) {
    const { job, deceased } = residentView(census, r);
    if (!deceased && job?.firm && onBooks(job) && firms[job.firm - 1]?.lot === job.lot) counts[job.firm]++;
  }
  return hires => {
    for (const r of hires) {
      const job = r.job;
      if (!job || r.deceased || !onBooks(job)) continue;
      const ids = byLot.get(job.lot);
      if (!ids || (job.firm && ids.includes(job.firm))) continue;
      const id = ids.reduce((a, b) => counts[b] < counts[a] ? b : a);
      job.firm = id;
      counts[id]++;
    }
  };
}

/** A read-only payroll view, also used by inspections and phone listings. */
export function staffOf(census: Census, firms = census.firms ?? []): Map<number, Resident[]> {
  const staff = new Map<number, Resident[]>(firms.map(f => [f.id, []]));
  for (const r of census.residents) {
    const { job, deceased } = residentView(census, r);
    if (job?.firm && !deceased && onBooks(job) && firms[job.firm - 1]?.lot === job.lot) staff.get(job.firm)?.push(r);
  }
  for (const r of census.outside ?? []) {
    if (r.job?.firm && !r.deceased && firms[r.job.firm - 1]?.lot === r.job.lot) staff.get(r.job.firm)?.push(r);
  }
  return staff;
}

/** What a worker's paid an hour. */
export const wageOf = (r: Resident): number =>
  RULES.wages[Math.max(0, Math.min(RULES.wages.length - 1, professionOf(r)?.means ?? 1))] ?? 0;

/** What a firm clears in a day at full staff: each worker's takings over their shift, less wages. */
export function dailyNet(f: Firm, staff: Resident[]): number {
  const revenue = firmSpec(f)?.revenue ?? 0;
  return Math.round(staff.reduce((sum, r) => sum + (revenue - wageOf(r)) * (r.job!.duration / 60), 0));
}

/** What a firm sells for. */
export const firmPrice = (f: Firm, staff: Resident[]): number =>
  Math.max(RULES.firmMinPrice, Math.round(dailyNet(f, staff) * RULES.firmPriceDays / 1000) * 1000);

/** Who owns a firm, in words. */
export function firmOwner(census: Census, f: Firm, playerName: (key: string) => string): string {
  if (f.player) return playerName(f.player);
  if (f.owner.startsWith('gang:')) return FACTIONS.find(g => g.id === f.owner.slice(5))?.name ?? 'A gang';
  if (f.owner.startsWith('resident:')) {
    const r = census.residents.find(p => p.id === Number(f.owner.slice(9)));
    if (r?.identity?.name && !r.deceased) return r.identity.name;
  }
  return f.name + ' Holdings';
}

/** The building inspection's rows for its firms. */
export function firmRows(census: Census, lot: number, playerName: (key: string) => string): [string, string][] {
  const here = (census.firms ?? []).filter(f => f.lot === lot);
  if (!here.length) return [];
  const staff = staffOf(census);
  return here.map(f => [here.length > 1 ? 'Suite ' + f.suite : 'Business',
    `${f.name} · ${firmSpec(f)?.trade ?? 'Business'} · owned by ${firmOwner(census, f, playerName)} · ${staff.get(f.id)!.length} staff`]);
}

/** The firm a resident works for. */
export const firmOf = (census: Census, r: Resident | undefined): Firm | undefined =>
  r?.job?.firm === undefined ? undefined : census.firms?.[r.job.firm - 1];
