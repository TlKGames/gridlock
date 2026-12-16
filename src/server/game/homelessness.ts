// Losing a home and finding one (PLAN: homeless camps). Census families don't pay rent the way a
// player does, so a household's rent rides on whether anyone in it earns: with nobody working or
// drawing a pension, each day there's a chance it can't be paid (RULES.homeless.behindPerDay), and
// `listings.rent.evictDays` days behind it's evicted. Grown-ups with no children go to the homeless
// camps (world/camps.ts), one to a spot, if there's room for them all; a family with children, or
// one the camps can't take, moves out of town. Their home goes on the market. The other way: each
// day someone of working age in a camp may find work (a job opening: RULES.homeless.hiredPerDay)
// and, with a listed home they can afford, moves out of the camp into it.
import { appendHousehold, householdResidents, residentView } from '../censusSnapshot';
import { CAMPS, PROFESSIONS, RULES } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import type { CampLife } from './campLife';
import type { Census, Household, Resident } from './census';
import { openJobSlots, outAlone } from './census';
import { ADULT, RETIRE } from './families';
import { healthEvent } from './residentHealth';
import { remember } from './feelings';
import type { HousingMarket } from './housing';
import { assignJobs, idleLife, professionOf, settleProfession } from './professions';
import type { World } from './world';

export class Homelessness {
  private day = -1;

  constructor(private w: World, private census: Census, private housing: HousingMarket, private camps: CampLife) {}

  /** At the turn of each game day: the rent, then the camps' job hunting. */
  update(): void {
    const day = this.w.gameDay;
    if (day === this.day) return;
    const first = this.day < 0;
    this.day = day;
    if (first) return;
    const rng = new Rng(this.w.seed ^ Math.imul(day + 1, 0x68b3c1d7));
    const evicted = this.rent(rng), hired = this.hire(rng);
    if (evicted || hired) this.camps.refresh();
    if (evicted) this.housing.onChange();
  }

  /** Who's living where, alive. */
  private members(): Map<number, Resident[]> {
    const out = new Map<number, Resident[]>();
    for (const r of this.census.residents) {
      if (r.deceased) continue;
      const list = out.get(r.household);
      if (list) list.push(r); else out.set(r.household, [r]);
    }
    return out;
  }

  /** Households with nobody earning fall behind; those too far behind are evicted. True if any were. */
  rent(rng: Rng): boolean {
    let evicted = false;
    // Preserve first-resident order for seeded eviction rolls. Earning homes
    // need no member list. Retain tracked references for any actual move.
    const families = new Map<number, Resident[] | null>();
    for (const r of this.census.residents) {
      const view = residentView(this.census, r);
      if (view.deceased) continue;
      const id = view.household, family = families.get(id);
      if (family === null) continue;
      if (earns(view)) families.set(id, null);
      else if (family) family.push(r);
      else families.set(id, [r]);
    }
    const rules = RULES.migration, day = this.w.gameDay;
    const moves = new Rng(this.w.seed ^ Math.imul(day + 1, 0x57bc9123));
    for (const [id, people] of families) {
      const h = this.census.households[id - 1];
      if (!this.housing.market(h)) continue;
      if (rules) {
        if (people) h.joblessSince ??= day;
        else if (h.joblessSince !== undefined) delete h.joblessSince;
        if ((this.w.estimates?.crimeHeat(h.lot) ?? 0) >= rules.crimeHeat) h.roughSince ??= day;
        else if (h.roughSince !== undefined) delete h.roughSince;
        const outOfWork = h.joblessSince !== undefined && day - h.joblessSince >= rules.joblessDays && moves.chance(rules.leaveJobless);
        const rough = h.roughSince !== undefined && day - h.roughSince >= rules.roughDays && moves.chance(rules.leaveRough);
        if (outOfWork || rough) {
          const members = people ?? householdResidents(this.census, id).filter(r => !r.deceased);
          if (members.some(outAlone) && !members.some(r => outAlone(r) && this.housing.busy(r))) {
            for (const r of members) remember(r, outOfWork ? 'left town to find work' : 'moved away after a run of local crime', day);
            this.housing.depart(h, members);
            evicted = true;
            continue;
          }
        }
      }
      if (!people) { if (h.behind !== undefined) delete h.behind; continue; }
      if (!rng.chance(RULES.homeless.behindPerDay)) continue;
      h.behind = (h.behind ?? 0) + 1;
      // Not while any of them is out in the street (they're turned out when they're next home).
      if (h.behind >= RULES.listings.rent.evictDays && !people.some((r) => outAlone(r) && this.housing.busy(r))) evicted = this.evict(h, people) || evicted;
    }
    return evicted;
  }

  /** Out of their home: to a camp, or out of town. */
  private evict(h: Household, people: Resident[]): boolean {
    const day = this.w.gameDay, spec = PROFESSIONS.find((p) => p.life === 'homeless');
    const home = this.w.city.lots[h.lot].rect;
    const spots = spec && people.every((r) => (r.age ?? ADULT) >= ADULT) ? this.camps.freeSpots((home.x0 + home.x1) / 2, (home.y0 + home.y1) / 2) : [];
    if (spots.length >= people.length) {
      for (const [k, r] of people.entries()) {
        const id = this.census.households.length + 1;
        appendHousehold(this.census, { id, lot: spots[k].lot, unit: spots[k].unit, means: 0, surname: r.surname ?? h.surname });
        r.household = id;
        r.role = 'head';
        delete r.surname; delete r.occupiedLot; delete r.walk;
        r.haunt = null;
        r.outings = null;
        settleProfession(r, spec);
        healthEvent(r, this.w.seed, day, 'eviction');
        const camp = this.w.city.camps?.find((c) => c.lot === spots[k].lot);
        remember(r, camp ? CAMPS[camp.kind].says.movedIn : 'lost their home', day);
      }
    } else {
      for (const r of people) {
        r.deceased = true; r.moved = true; r.mourned = true;
        remember(r, 'lost their home and moved out of town', day);
      }
    }
    for (const r of people) this.w.services?.pool?.refresh(r);
    delete h.behind; delete h.joblessSince; delete h.roughSince;
    this.housing.list(h);
    return true;
  }

  /** Dev only (room.ts "/evict <lot>"): the households the market houses on a lot are turned out
   *  now, as if too far behind with the rent; not one where someone holds a post (a clerk, service
   *  staff: their counter keeps them), nor while one of them is out just now (housing.ts onTheMove:
   *  try again later). */
  devEvict(lot: number): string {
    const members = this.members();
    const homes = this.census.households.filter((h) => h.lot === lot && this.housing.market(h) && members.get(h.id)?.length);
    const posted = homes.filter((h) => members.get(h.id)!.some((r) => !!(r.job?.role || r.side?.role)));
    const out = homes.filter((h) => !posted.includes(h) && members.get(h.id)!.some((r) => outAlone(r) && this.housing.onTheMove(r)));
    const go = homes.filter((h) => !posted.includes(h) && !out.includes(h));
    for (const h of go) this.evict(h, members.get(h.id)!);
    if (go.length) { this.camps.refresh(); this.housing.onChange(); }
    if (!homes.length) return `Nobody the market houses lives on lot ${lot}.`;
    return `${go.length} household(s) on lot ${lot} evicted` + (out.length ? `; ${out.length} out in the street just now, try again later` : '') +
      (posted.length ? `; ${posted.length} where someone holds a post (a clerk or service staff), left be` : '') + '.';
  }

  /** Dev only ("/layoff <lot>"): everyone with their job there loses it, unless they're out just now
   *  (in the street, on the move: housing.ts onTheMove) or it's a post (a clerk or service staff:
   *  their counter keeps them). With nobody else in their home earning (a second job is earning),
   *  falling behind with the rent follows. */
  devLayoff(lot: number): string {
    let n = 0, busy = 0, posts = 0;
    for (const r of this.census.residents) {
      if (r.deceased || r.job?.lot !== lot) continue;
      if (r.job.role) { posts++; continue; }
      if (this.housing.onTheMove(r)) { busy++; continue; }
      r.job = null;
      this.w.services?.pool?.refresh(r);
      settleProfession(r, PROFESSIONS.find((p) => p.life === idleLife(r)));
      n++;
    }
    return `${n} laid off at lot ${lot}` + (busy ? `; ${busy} out just now, try again later` : '') +
      (posts ? `; ${posts} hold a post there (a clerk or service staff), left be` : '') + '.';
  }


  /** Someone in a camp finds work and a home. True if anyone did. */
  hire(rng: Rng): boolean {
    let moved = false;
    let openings: number[] | undefined;
    for (const r of this.camps.residents()) {
      const age = r.age ?? ADULT;
      if (age < ADULT || age >= RETIRE || this.housing.busy(r) || !rng.chance(RULES.homeless.hiredPerDay)) continue;
      // Shuffle a copy. Failed placements leave the original vacancy order intact.
      const slots = (openings ??= openJobSlots(this.census)).slice();
      if (!slots.length) break;
      const was = professionOf(r);
      assignJobs(rng, this.w.city, [r], slots);
      if (r.job && this.housing.takeHome(r, rng)) {
        remember(r, 'found work and a place to live', this.w.gameDay);
        const filled = openings.indexOf(r.job.lot);
        if (filled >= 0) openings.splice(filled, 1);
        moved = true;
        continue;
      }
      // No home they could afford, or no taker: still in the camp, still out of work.
      r.job = null;
      settleProfession(r, was);
    }
    return moved;
  }
}

/** Brings money in: a job, or a pension. */
const earns = (r: Resident) => !!(r.job || r.side || professionOf(r)?.life === 'retired');
