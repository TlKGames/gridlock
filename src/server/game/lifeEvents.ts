import { assignHealth, healthEvent } from './residentHealth';
import { setOutings } from './outings';
import { aiNow } from './determinism';
import { appendResident, householdResidents, residentView } from '../censusSnapshot';
// Family life (PLAN M3). A year passes every RULES.yearDays game days: everyone's a year older,
// school leavers look for work, sixty-five-year-olds retire, the old may die, and young couples may
// have a baby. A death ripples through the family: the household gets a new head, children left
// with nobody go to their grandparents or other kin, the family remembers (Resident.history), and a
// home with nobody left goes on the market (housing.ts).
import { PROFESSIONS, RULES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { Census, Household, Resident } from './census';
import { canWork, openJobSlots } from './census';
import { ADULT, RETIRE } from './families';
import { assignFamilyNames } from './familyNames';
import { remember } from './feelings';
import { kinIndex, relation, relatives } from './kinship';
import { assignEmployers } from './firms';
import { assignJobs, idleLife, settleProfession } from './professions';
import { careLot, newHome } from './kids/kidPlaces';
import { setTravelTimes } from './transit';
import type { World } from './world';

/** The street's side (ResidentPool): who's out now, and someone with a new job to be found at. */
export interface Street { live(r: Resident): unknown; refresh(r: Resident): void; rehome(r: Resident): void }

export class LifeEvents {
  private hour = -1;

  constructor(private w: World, private census: Census, private street: Street) {
    census.year ??= Math.floor(w.gameDay / RULES.yearDays);
  }

  private members(h: number): Resident[] { return householdResidents(this.census, h).filter(r => !r.deceased); }

  private annual?: Generator<void>;
  get aging(): boolean { return !!this.annual; }

  // Never persist a half-aged census. Normal autosaves wait for completion,
  // but a forced checkpoint, shutdown or another clock jump finishes it now.
  finishYear(): void {
    while (this.annual && !this.annual.next().done) { /* drain remaining stages */ }
    this.annual = undefined;
  }

  /** Standalone callers can advance a full hour in one call. Rooms budget the
   * annual work over consecutive ticks, in census and seeded draw order. */
  update(budgetMs = Infinity): void {
    const hour = this.w.gameDay * 24 + Math.floor(this.w.gameMinutes / 60);
    if (hour !== this.hour) {
      this.finishYear();
      this.hour = hour;
      for (const r of this.census.residents) if (r.deceased && !r.mourned && !this.street.live(r)) this.mourn(r);
      const year = Math.floor(this.w.gameDay / RULES.yearDays);
      if (year > this.census.year!) {
        this.census.year = year;
        const rng = new Rng(this.w.seed ^ Math.imul(year, 0x2545f491));
        if (budgetMs === Infinity) this.newYear(rng);
        else this.annual = this.yearSteps(rng);
      }
    }
    if (!this.annual) return;
    const until = aiNow() + budgetMs;
    do {
      if (this.annual.next().done) { this.annual = undefined; break; }
    } while (aiNow() < until);
  }

  /** Someone's gone for good: the household carries on without them. */
  mourn(r: Resident): void {
    r.mourned = true;
    this.street.refresh(r);
    const h = this.census.households[r.household - 1];
    if (h.gone) return;
    const left = this.members(h.id);
    if (r.role === 'head') {
      const next = left.find(m => m.role === 'partner') ?? [...left].filter(m => (m.age ?? ADULT) >= ADULT).sort((a, b) => (b.age ?? 0) - (a.age ?? 0))[0];
      if (next) next.role = 'head';
    }
    if (left.length && left.every(m => (m.age ?? ADULT) < ADULT)) this.takeIn(h, left);
    // What they owned goes to their next of kin (or to the company, with nobody grown to take it).
    const owned = (this.census.firms ?? []).filter(f => f.owner === 'resident:' + r.id);
    if (owned.length) {
      const heir = relatives(this.census, r).map(k => k.r).filter(k => !k.deceased && (k.age ?? ADULT) >= ADULT)
        .sort((a, b) => (b.age ?? 0) - (a.age ?? 0))[0];
      for (const f of owned) {
        f.owner = heir ? 'resident:' + heir.id : 'company';
        if (heir) remember(heir, `inherited ${f.name}`, this.w.gameDay);
      }
    }
  }

  /** Children left with no grown-up: to their grandparents or other kin, else the children's home
   *  (kids/kidPlaces.ts), else (a town without one) a family nearby. */
  private takeIn(h: Household, kids: Resident[]): void {
    // (Never to a camp: world/camps.ts.)
    const grown = (id: number) => { const o = this.census.households[id - 1]; return !o.gone && !o.owner && this.w.city.lots[o.lot].use !== 'camp' && this.members(id).some(m => (m.age ?? ADULT) >= ADULT); };
    let home = newHome(this.w, this.census, h);
    const care = home !== undefined && this.census.households[home - 1].lot === careLot(this.w);
    const where = care ? `went to live at ${this.census.households[home! - 1].surname}` : home ? 'went to live with family' : 'were taken in by a family nearby';
    if (!home) {
      const district = this.w.city.blocks[this.w.city.lots[h.lot].block].district;
      home = this.census.households.find(o => o.id !== h.id && grown(o.id) && this.w.city.blocks[this.w.city.lots[o.lot].block].district === district)?.id;
    }
    if (!home) return;
    for (const k of kids) { k.household = home; k.role = 'child'; this.street.rehome(k); remember(k, `lost their family and ${where}`, this.w.gameDay); }
  }

  private newYear(rng: Rng): void {
    this.annual = this.yearSteps(rng);
    this.finishYear();
  }

  private *yearSteps(rng: Rng): Generator<void> {
    const day = this.w.gameDay, hired: Resident[] = [];
    // Build once for all deaths. Preserve census order for family memories.
    const family = kinIndex(this.census);
    const residents = this.census.residents, count = residents.length;
    yield;
    for (let i = 0; i < count; i++) {
      if (i && i % 128 === 0) yield;
      const r = residents[i];
      const view = residentView(this.census, r);
      if (view.deceased || view.age === undefined || this.census.households[view.household - 1].gone) continue;
      const age = r.age = view.age + 1;
      if (age === ADULT && canWork(r)) hired.push(r);
      if (age === RETIRE && r.job && !r.job.role) { r.job = null; this.street.refresh(r); settleProfession(r, PROFESSIONS.find(p => p.life === 'retired')); }
      // Old age: a little likelier every year.
      if (age >= RULES.oldAge && !this.street.live(r) && rng.chance((r.age - RULES.oldAge + 1) * RULES.oldAgeRisk)) {
        r.deceased = true;
        this.street.refresh(r);
        remember(r, `died, aged ${r.age}`, day);
        for (const { r: kin } of relatives(this.census, r, family)) if (!kin.deceased) {
          if (healthEvent(kin, this.w.seed, day, 'loss')) {
            delete kin.outings;
            setOutings(this.w.city, this.census, [kin]);
            this.street.refresh(kin);
          }
          remember(kin, `${relation(this.census, kin, r) ?? 'relative'} ${r.identity?.name ?? ''} died, aged ${r.age}`, day);
        }
      }
    }
    yield;
    // School leavers look for work; whoever's left idle gets their stage of life.
    if (hired.length) {
      // A school leaver may have taken a job between slices.
      const available = hired.filter(canWork);
      assignJobs(rng, this.w.city, available, openJobSlots(this.census));
      assignEmployers(this.census, available);
      setTravelTimes(this.w.city, this.census, available);
      for (const r of available) {
        if (!r.job) settleProfession(r, PROFESSIONS.find(p => p.life === idleLife(r)));
        // Adults can now go out alone, including those still looking for work.
        this.street.rehome(r);
      }
    }
    yield;
    // Gather couples in slices, then create and name all babies together.
    let id = 0, born = false;
    const couples = new Map<number, Resident[]>();
    for (let i = 0; i < residents.length; i++) {
      if (i && i % 256 === 0) yield;
      const r = residents[i];
      const view = residentView(this.census, r);
      id = Math.max(id, view.id);
      if (view.deceased || (view.role !== 'head' && view.role !== 'partner')) continue;
      const c = couples.get(view.household);
      if (c) c.push(r); else couples.set(view.household, [r]);
    }
    yield;
    const before = residents.length;
    // New arrivals between slices also consume IDs.
    id = Math.max(id, residents.at(-1)?.id ?? 0);
    for (const [h, pair] of couples) {
      if (pair.length !== 2 || this.census.households[h - 1].gone || pair.some(p => p.deceased || p.household !== h || (p.age ?? 30) < 20 || (p.age ?? 30) > 42)) continue;
      if (!rng.chance(RULES.birthChance)) continue;
      const gender = rng.chance(0.5) ? 'male' : 'female';
      const baby: Resident = { id: ++id, household: h, job: null, age: 0, role: 'child', identity: { name: '', gender } };
      settleProfession(baby, PROFESSIONS.find(p => p.life === 'child'));
      assignHealth(baby, this.w.seed);
      this.street.refresh(appendResident(this.census, baby));
      for (const p of pair) remember(p, `had a baby ${gender === 'male' ? 'boy' : 'girl'}`, this.w.gameDay);
      born = true;
    }
    if (born) assignFamilyNames(this.census, this.w.seed, residents.slice(before));
  }
}
