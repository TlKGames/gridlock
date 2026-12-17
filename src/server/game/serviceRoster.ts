// A position belongs to a workplace. Each daily shift has its own resident, including reserve crews.
import { ZONES, PEDS, PROFESSIONS, SERVICES, SERVICE_CALLS, VEHICLES, WANTED, pedIndex, pedWith, vehicleIndex } from '../../shared/packs';
import type { PlanJob } from '../../shared/packs/types';
import { appendResident, householdResidents, residentView } from '../censusSnapshot';
import { airportPosts, type AirportPost } from './airportRoster';
import { assignEmployers } from './firms';
import { settleProfession } from './professions';
import { SHIFT_LENGTH, SHOP_SHIFTS, workingShift } from '../../shared/shopHours';
import { heavyImpound, impound } from '../../shared/world/impound';
import { harbourCrew } from '../../shared/world/harbourCrew';
import { assignFamilyNames } from './familyNames';
import { assignHealth } from './residentHealth';
import { setHabits } from './habits';
import { canWork, scheduledLot, shiftsClash, type Census, type Job, type Resident } from './census';
import type { Ped } from './entities';
import { footDestination } from './ai/commute';
import { roomAt } from './ai/doors';
import { setTask } from './ai/tasks';
import { spawnPed, unseatPed } from './factory';
import type { ResidentPool } from './residentPool';
import type { World } from './world';

export interface ServicePost {
  lot: number; key: string; title: string; arch: string;
  staff: (Resident | undefined)[];
  /** Someone with a day job can take it as their second (not the emergency services, nor a seat). */
  second: boolean;
  /** Its shifts' starts (game minutes), one resident each: round the clock unless it says (a
   *  day-only warden, a jail yard not kept at night: PlanJob). */
  starts: readonly number[];
  /** A shift's length (minutes) where it isn't SHIFT_LENGTH: a trade's own hours (ServiceSpec.staff,
   *  a ranch hand's ten). */
  length?: number;
  /** The profession its holder takes up when it's their only job (dress, title, means). */
  profession?: string;
  /** One resident round the clock who never goes home (a prisoner: PlanJob `held`). */
  held?: boolean;
}
export interface Unit {
  lot: number; kind: 'patrol' | 'medic' | 'fire' | 'reserve' | 'rounds' | 'roads'; model: string; posts: ServicePost[];
  beat: { x: number; y: number }[];
  waypoint: number;
  /** A road crew truck (systems/roadCrew.ts): the street it's working (a plow, in this lane), how
   *  far it's come down the street it's on, and the streets swept so far this round. */
  street?: number;
  lane?: number;
  run?: { seg: number; m: number; x: number; y: number };
  swept?: number;
  /** Rounds (a delivery van): each stop's doorstep, beside `beat`'s curbside points, and when the
   *  current delivery's done (while the courier's at the door). */
  doors?: { x: number; y: number }[];
  stopUntil?: number;
  vehicle?: number;
  squad?: number;
  returning?: boolean;
  deployed?: boolean;
  retry?: number;
}
/** The key a post made for one job starts with (missions/crew.ts): it goes when the job does. */
export const GIG = 'gig/';
export const emergencyBehaviour =(behaviour: string) => ['police', 'military', 'medic', 'firefighter'].includes(behaviour);

export class ServiceRoster {
  readonly posts = new Map<string, ServicePost>();
  readonly units: Unit[] = [];
  readonly airport: AirportPost[];
  pool!: ResidentPool;
  // Keep the tracked resident for writes. Reading the live view avoids
  // repeatedly traversing census proxies for every post and shift.
  private readonly available: { person: Resident; view: Readonly<Resident> }[];
  private readonly employees = new Map<string, Resident>();
  private nextReview = 0;
  // Nobody can move house during the initial synchronous hiring pass.
  private initialLots?: number[];
  /** While addPost hires: households to hire from last. */
  private spread?: ReadonlySet<number>;

  constructor(private w: World, readonly census: Census, private readonly fromSave = false) {
    // Older saves may have a service worker recorded as a roommate in a formerly
    // vacant unit. Repair that specific case without changing established families.
    const lone = new Map<number, Resident | null>();
    for (const r of census.residents) if (!r.deceased && !r.moved)
      lone.set(r.household, lone.has(r.household) ? null : r);
    for (const r of lone.values()) {
      if (r?.role !== 'roommate' || r.job?.role !== 'service') continue;
      const h = census.households[r.household - 1];
      if (!h || h.gone || h.owner || h.tenant || h.sale || h.let || h.unit <= 0) continue;
      r.role = 'head';
      if (r.surname) h.surname = r.surname;
    }
    // Hands hired for one job (missions/crew.ts) work it alone: one that outlived it (a restart
    // mid-job) is let go.
    for (const r of census.residents) for (const job of [r.side, r.job]) if (job?.role === 'service' && job.post?.startsWith(GIG)) {
      letGo(this.pool, r, job.lot, job.post);
      if (!r.job && !r.deceased) settleProfession(r, PROFESSIONS.find(s => s.life === 'unemployed'));
    }
    this.airport = airportPosts(w.city).filter(c => PROFESSIONS.some(p => p.id === c.profession));
    // Retire assignments saved against a removed facility before constructing the hiring pool.
    const active = new Set(this.airport.map(c => c.lot + '/' + c.duty));
    for (const r of census.residents) {
      const job = r.job;
      if (!job?.post?.startsWith('airport/') || active.has(job.lot + '/' + job.post)) continue;
      letGo(this.pool, r, job.lot, job.post);
      if (r.occupiedLot === job.lot) delete r.occupiedLot;
      if (r.walk?.lot === job.lot) delete r.walk;
      if (!r.job && !r.deceased) settleProfession(r, PROFESSIONS.find(s => s.life === 'unemployed'));
    }
    // Those free to work, and those with a day job who could take a second (hire() checks the shifts).
    this.initialLots = census.households.map(h => h.lot);
    this.available = census.residents.filter(r => (canWork(r) || (r.job && !r.job.role && !r.side && !r.deceased)) && !r.walk && !r.commuteVin && !r.pickupVin)
      .map(person => ({ person, view: residentView(census, person) }));
    for (const r of census.residents) for (const job of [r.job, r.side]) if (job?.role === 'service' && !r.deceased)
      this.employees.set([job.lot, job.post, job.start].join('/'), r);
    const stations = (verb: string) => w.city.services.filter(p => SERVICES[p.spec].verb === verb);
    const police = stations('police'), bases = stations('military');
    const cityPolice = police.filter(p => !SERVICES[p.spec].ruralPatrol);
    for (const station of police) {
      const patrol = SERVICES[station.spec].ruralPatrol ?? WANTED[0].squads[0].squad;
      for (let n = 0; n < 2; n++) this.unit(station.lot, 'patrol', n, patrol.vehicle, patrol.crew);
      const desk = w.city.interiors.find(i => i.place.lot === station.lot);
      if (desk?.clerkArch) this.add(station.lot, 'desk', 'Desk officer', SERVICES[station.spec].ruralPatrol?.crew[0] ?? desk.clerkArch);
    }
    for (const place of w.city.services) {
      const spec = SERVICES[place.spec];
      const title = spec.verb === 'military' ? 'Base guard' : 'Security guard';
      for (const guard of spec.guards ?? []) {
        for (let n = 0; n < guard.count; n++) this.add(place.lot, 'guard/' + guard.archetype + '/' + n, title, guard.archetype);
      }
      // Its trades' posts: dressed, titled and on shift as the profession says.
      for (const s of spec.staff ?? []) for (let n = 0; n < s.count; n++) this.trade(place.lot, s.profession, n);
    }
    // A harbor's premises' people out in the open: the market's traders and buyers, the boats'
    // crews, the boatyard's hands, the shacks' cooks (world/harbourCrew.ts).
    for (const c of harbourCrew(w.city)) this.trade(c.lot, c.profession, c.n);
    // A room's people, called what they are: a security guard, a club's dancers and its bouncer, a
    // jail's officers, warden and prisoners (their plan's PlanJob).
    for (const interior of w.city.interiors) for (const [i, guard] of interior.guards.entries()) {
      // The seated (a club's customers) are nobody's second job.
      this.planPost(interior.place.lot, 'interior-guard/' + i, PEDS[pedIndex(guard.arch)].name, guard.arch, guard.pose !== 'sit', guard.job);
    }
    // A counter that isn't a shop's, with a job of its own (a jail's desk sergeant).
    for (const interior of w.city.interiors) {
      if (interior.clerkJob && !interior.property && !this.posts.has(interior.place.lot + '/desk')) {
        this.planPost(interior.place.lot, 'desk', 'Desk officer', interior.clerkArch, true, interior.clerkJob);
      }
    }
    for (const kind of ['medic', 'fire'] as const) {
      const call = SERVICE_CALLS[kind];
      for (const station of stations(kind === 'medic' ? 'hospital' : 'fire').slice(0, call.maxActive)) {
        this.unit(station.lot, kind, 0, call.squad.vehicle, call.squad.crew);
      }
    }
    // One finite citywide reserve per vehicle/crew configuration, sized to the highest wanted tier using it.
    const reserve = new Map<string, { model: string; crew: string[]; count: number }>();
    for (const tier of WANTED) for (const { squad, max } of tier.squads) {
      const key = [squad.vehicle, ...squad.crew].join('/');
      if ((reserve.get(key)?.count ?? 0) < max) reserve.set(key, { model: squad.vehicle, crew: squad.crew, count: max });
    }
    let cursor = 0;
    for (const { model, crew, count } of reserve.values()) {
      const places = PEDS[pedIndex(crew[0])].behaviour === 'military' ? bases : cityPolice;
      if (!places.length) continue;
      for (let n = 0; n < count; n++) {
        const station = places[cursor % places.length];
        this.unit(station.lot, 'reserve', ++cursor, model, crew);
      }
    }
    // Depots' vans on their rounds (delivery drivers hired like any crew).
    for (const place of w.city.services) {
      const rounds = SERVICES[place.spec].rounds;
      for (let n = 0; rounds && n < rounds.count; n++) this.unit(place.lot, 'rounds', n, rounds.vehicle, rounds.crew);
      // A public works yard's road crew: plows in a snowy season, sweepers otherwise.
      const roads = SERVICES[place.spec].roadCrew;
      for (let n = 0; roads && n < roads.count; n++) this.unit(place.lot, 'roads', n, roads.plow, roads.crew);
    }
    const regular = impound(w.city), heavy = heavyImpound(w.city), civilian = PEDS[pedWith('civilian')].id;
    if (regular) this.add(regular.lot, 'flatbed', 'Flatbed operator', civilian);
    if (heavy) {
      this.add(heavy.lot, 'heavy', 'Heavy wrecker operator', civilian);
      this.add(heavy.lot, 'tractor', 'Yard tractor operator', civilian);
    }
    const shifts = new Map<number, number>();
    for (const c of this.airport) {
      const post = this.trade(c.lot, c.profession, c.duty)!;
      shifts.set(c.lot, (shifts.get(c.lot) ?? 0) + post.starts.length);
    }
    // Rebuild reserved capacity, including vacancies, without adding it again on reload.
    for (const a of census.addresses) {
      const count = shifts.get(a.lot) ?? 0;
      if (!a.airportShifts && !count) continue;
      a.jobs = Math.max(0, a.jobs - (a.airportShifts ?? 0)) + count;
      if (count) a.airportShifts = count;
      else delete a.airportShifts;
    }
    this.initialLots = undefined;
    this.countJobs();
    this.assignBeats();
  }

  /** Each workplace's address counts the jobs there (at least as many as are held: `lots`, or
   *  everywhere), so a post made since (addPost) is in it as it will be when the room's reloaded. */
  private countJobs(lots?: ReadonlySet<number>) {
    const counts = new Map<number, number>();
    for (const r of this.census.residents) for (const job of [r.job, r.side]) {
      if (job && !r.deceased && (!lots || lots.has(job.lot))) counts.set(job.lot, (counts.get(job.lot) ?? 0) + 1);
    }
    const addresses = new Map(this.census.addresses.map(a => [a.lot, a]));
    for (const [lot, employed] of counts) {
      const address = addresses.get(lot);
      if (address) address.jobs = Math.max(address.jobs, employed);
      else this.census.addresses.push({lot, homes: 0, jobs: employed});
    }
  }

  /** A trade's post (ServiceSpec.staff, PremisesSpec.staff): dressed, titled and on shift as the
   *  profession says, the trade's own and nobody's second job. */
  private trade(lot: number, profession: string, position: number | string) {
    const key = typeof position === 'number' ? staffDuty(profession, position) : position;
    const job = PROFESSIONS.find(p => p.id === profession);
    if (!job) return;
    const starts = job.shifts ? job.shifts.map(h => h * 60) : SHOP_SHIFTS.continuous;
    const length = job.hours && job.hours * 60 !== SHIFT_LENGTH ? job.hours * 60 : undefined;
    return this.add(lot, key, job.title, job.arch, false, starts, job.id, false, length);
  }

  /** A post a plan keeps (InteriorPlan guards and clerkJob): its trade's title, worked on the shifts
   *  its trade starts in (not overnight if `night: false`), or one resident held there round the
   *  clock. A post with a trade of its own (a warden) is their job, not a waiter's evenings. */
  private planPost(lot: number, key: string, title: string, arch: string, second: boolean, job?: PlanJob) {
    const spec = job?.profession ? PROFESSIONS.find(p => p.id === job.profession) : undefined;
    if (job?.held) return this.add(lot, key, title, arch, false, [0], undefined, true);
    const starts = SHOP_SHIFTS.continuous.filter(start => !(job?.night === false && workingShift(start, NIGHT)) &&
      !(spec?.shifts && !spec.shifts.some(h => workingShift(start, h * 60))));
    return this.add(lot, key, spec?.title ?? title, arch, second && !spec, starts, spec?.id);
  }

  /** A post a place makes for itself (a zoo's keepers, game/zoo/zooCrew.ts): its holders hired from
   *  the census now, on `starts`, taking up `profession`. Taken back with dropPost. `spread`:
   *  households hired from last (a job's hands, missions/crew.ts: not all one family). */
  addPost(lot: number, key: string, profession: string, starts: readonly number[], second = false, spread?: ReadonlySet<number>): ServicePost {
    const spec = PROFESSIONS.find(p => p.id === profession)!;
    const had = this.posts.get(lot + '/' + key);
    if (had) return had;
    this.spread = spread;
    try { return this.add(lot, key, spec.title, spec.arch, second, starts, profession); } finally { this.spread = undefined; this.countJobs(new Set([lot])); }
  }

  /** A post done away with: whoever's on duty there goes home, and its holders lose the job (out
   *  of work, if it was their only one). */
  dropPost(lot: number, key: string): void {
    const post = this.posts.get(lot + '/' + key);
    if (!post) return;
    for (const r of post.staff) {
      if (!r) continue;
      const p = this.pool?.live(r);
      if (p?.duty === key) this.release(p);
      letGo(this.pool, r, lot, key);
      if (!r.job && !r.deceased) {
        settleProfession(r, PROFESSIONS.find(s => s.life === 'unemployed'));
        this.available.push({ person: r, view: residentView(this.census, r) });
      }
    }
    this.posts.delete(lot + '/' + key);
  }

  private add(lot: number, key: string, title: string, arch: string, second = true, starts: readonly number[] = SHOP_SHIFTS.continuous, profession?: string, held = false, length?: number) {
    const post: ServicePost = { lot, key, title, arch, staff: [], second: second && !emergencyBehaviour(PEDS[pedIndex(arch)].behaviour), starts, profession,
      ...(held ? { held: true } : {}), ...(length ? { length } : {}) };
    const gender = PEDS[pedIndex(arch)].gender;
    // Pre-airport saves have no reserved shifts. Hire as a batch before ResidentPool
    // builds the name index, rather than rebuilding it for every hire on the first tick.
    const initialize = !this.fromSave || this.pool || !this.employees.size ||
      (key.startsWith('airport/') && !this.census.addresses.some(a => a.lot === lot && a.airportShifts));
    for (const start of starts) {
      let r = this.employees.get([lot, key, start].join('/'));
      // A post only one sex works, held by someone else (hired before it was): they're let go.
      if (r && gender && r.identity?.gender !== gender) { letGo(this.pool, r, lot, key); r = undefined; }
      // A prisoner's spot held by a shift worker, or the other way about (the plan's spots moved): rehired.
      if (r && (postJob(r, lot, key)?.duration === 1440) !== !!post.held) { letGo(this.pool, r, lot, key); r = undefined; }
      // Someone's second job on a post that's nobody's second (hired before it was a trade's): rehired.
      if (r && !post.second && r.side && r.side === postJob(r, lot, key)) { letGo(this.pool, r, lot, key); r = undefined; }
      // Hired before posts were called what they are: the post's title now.
      const held = r && postJob(r, lot, key);
      if (held && r) { held.title = postTitle(post, r); this.applyTrade(post, r); }
      // A saved vacancy is filled by review() during play. A legacy census
      // with no roster still needs its initial shifts before the first tick.
      if (initialize) r ??= this.hire(post, start);
      if (r && !r.walk && r.occupiedLot === undefined) r.occupiedLot = scheduledLot(this.census, r, this.w.gameMinutes);
      post.staff.push(r);
    }
    this.posts.set(lot + '/' + key, post);
    return post;
  }

  // Tracked census jobs can be proxies. Match the primary assignment by its stable post
  // and lot, including on reload, without changing a moonlighter's day trade.
  private applyTrade(post: ServicePost, r: Resident) {
    if (!post.profession || r.job?.lot !== post.lot || r.job.post !== post.key) return;
    const trade = PROFESSIONS.find(p => p.id === post.profession);
    if (trade) {
      settleProfession(r, trade);
      const h = this.census.households[r.household - 1];
      h.means = Math.max(h.means ?? 0, trade.means);
    }
  }

  private hire(post: ServicePost, start: number) {
    const site = this.w.city.lots[post.lot].rect;
    // A post only one sex works (a club's dancers): only them.
    const gender = PEDS[pedIndex(post.arch)].gender;
    // Anyone free to work, or (where the post allows) someone with a day job whose shift is well
    // clear of this one: it's their second job.
    const second = post.second;
    const travel = (d: number) => Math.min(360, Math.ceil(d * 1.3 + 30));
    // Households already giving the hirer a hand (addPost `spread`) come last: the next nearest first.
    let nearest = -1, distance = Infinity, best = Infinity;
    for (let i = 0; i < this.available.length; i++) {
      const { person, view: r } = this.available[i];
      if (r.job && !second) continue;
      if (r.deceased || r.walk || r.pickupVin || r.commuteVin || this.pool?.live(person)) continue;
      if (gender && r.identity?.gender !== gender) continue;
      const home = this.initialLots?.[r.household - 1] ?? this.census.households[r.household - 1].lot;
      if (home === post.lot) continue;
      const rect = this.w.city.lots[home].rect;
      const dx = rect.x0 + rect.x1 - site.x0 - site.x1, dy = rect.y0 + rect.y1 - site.y0 - site.y1;
      if (Math.abs(dx) >= best * 2 || Math.abs(dy) >= best * 2) continue;
      const d = Math.hypot(dx, dy) / 2;
      const rank = d + (this.spread?.has(r.household) ? 1e6 : 0);
      if (rank >= best) continue;
      if (r.job && (r.side || r.job.role ||
        shiftsClash(r.job, { lot: post.lot, start, duration: post.length ?? SHIFT_LENGTH, travelMinutes: travel(d) }))) continue;
      best = rank; distance = d; nearest = i;
    }
    let r: Resident;
    if (nearest >= 0) {
      r = this.available.splice(nearest, 1)[0].person;
    } else {
      // Small towns and long-running rooms can exhaust their unassigned residents.
      // Add the new hire to a real household, keeping every existing job and vehicle assignment.
      const homes = this.census.households.filter(h => h.lot !== post.lot && !h.gone && !h.owner && !h.sale && !h.let && !h.tenant);
      // Preserve the original deterministic choice when eligible. Look up only the
      // candidate families, rather than scanning the city again for each hire.
      if (!homes.length) return;
      const first = (this.census.residents.length + post.lot) % homes.length;
      let household;
      for (let i = 0; i < homes.length; i++) {
        const h = homes[(first + i) % homes.length];
        if (h.unit <= 0 || this.w.city.lots[h.lot].use === 'camp') continue;
        if (householdResidents(this.census, h.id).some(p => p.role === 'head' && !p.moved && !p.deceased)) {
          household = h;
          break;
        }
      }
      if (!household) return;
      r = { id: this.census.residents.reduce((max, p) => Math.max(max, p.id), 0) + 1, household: household.id, job: null,
        age: 20 + (post.lot % 30), role: 'roommate', identity: { name: '', gender: gender ?? (post.lot % 2 ? 'male' : 'female') } };
      // These hires can plan outings before the initial pool is built.
      assignHealth(r, this.w.seed);
      r = appendResident(this.census, r);
      if (this.pool) assignFamilyNames(this.census, this.w.seed);
      const rect = this.w.city.lots[household.lot].rect;
      distance = Math.hypot(rect.x0 + rect.x1 - site.x0 - site.x1, rect.y0 + rect.y1 - site.y0 - site.y1) / 2;
    }
    const job: Job = post.held
      ? { lot: post.lot, start: 0, duration: 1440, role: 'service', post: post.key, title: postTitle(post, r), travelMinutes: 0 }
      : { lot: post.lot, start, duration: post.length ?? SHIFT_LENGTH, role: 'service', post: post.key, title: post.title, travelMinutes: travel(distance) };
    if (r.job) r.side = job; else r.job = job;
    this.applyTrade(post, r);
    if (this.pool && r.job?.lot === post.lot && r.job.post === post.key && post.key.startsWith('staff/')) assignEmployers(this.census, [r]);
    r.occupiedLot = scheduledLot(this.census, r, this.w.gameMinutes);
    // Someone new to town: their haunts and outings, as everyone's (and as a reload would give them).
    if (nearest < 0) setHabits(this.w.city, this.census, [r]);
    this.pool?.refresh(r);
    return r;
  }

  private unit(lot: number, kind: Unit['kind'], n: number, model: string, crew: string[]) {
    const posts = crew.slice(0, VEHICLES[vehicleIndex(model)].seats).map((arch, seat) => {
      const title = kind === 'patrol' ? PEDS[pedIndex(arch)].name + ' · patrol' : PEDS[pedIndex(arch)].name;
      // A road crew's drivers are on call round the clock (a storm at night), so nobody's second
      // job: someone working across town all day never makes the yard for the evening shift.
      return this.add(lot, [kind, n, seat].join('/'), title, arch, kind !== 'roads');
    });
    this.units.push({ lot, kind, model, posts, beat: [], waypoint: 0 });
  }

  private assignBeats() {
    const patrols = this.units.filter(u => u.kind === 'patrol');
    if (!patrols.length) return;
    const stations = this.w.city.services.filter(p => SERVICES[p.spec].verb === 'police');
    // Assign jurisdiction first, then the nearest precinct and finally each car's sector.
    const county = stations.filter(s => SERVICES[s.spec].ruralPatrol);
    const urban = stations.filter(s => !SERVICES[s.spec].ruralPatrol);
    const roads = this.w.city.segs.filter(s => !s.bridge).map(s => {
      const x = (s.x0 + s.x1) / 2, y = (s.y0 + s.y1) / 2;
      return { x, y, rural: county.length > 0 && ZONES[this.w.map.zoneAt(x, y)]?.rural };
    });
    const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const station of stations) {
      const beats = patrols.filter(u => u.lot === station.lot);
      const area = roads.filter(p => {
        const offices = p.rural ? county : urban;
        return offices.includes(station) && offices.every(other => distance(p, station) <= distance(p, other));
      });
      if (!area.length) continue;
      const farthest = (from: { x: number; y: number }) => area.reduce((a, b) => distance(a, from) > distance(b, from) ? a : b);
      const anchors = [farthest(station), farthest(farthest(station))];
      beats.forEach((unit, index) => {
        const anchor = anchors[index], other = anchors[1 - index];
        const sector = area.filter(p => distance(p, anchor) <= distance(p, other)).sort((a, b) => distance(a, anchor) - distance(b, anchor));
        unit.beat = [anchor, ...[0.25, 0.55, 0.8].map(t => sector[Math.floor(sector.length * t)] ?? station)];
      });
    }
  }

  canLeaveBeat(squadId: number) {
    const unit = this.units.find(u => u.kind === 'patrol' && u.squad === squadId);
    if (!unit) return true;
    return !unit.returning && this.units.some(other => {
      if (other === unit || other.kind !== 'patrol' || other.lot !== unit.lot || !other.squad || other.returning) return false;
      const squad = this.w.squads.get(other.squad);
      const driver = squad && this.w.peds.get(this.w.vehicles.get(squad.vehicle)?.seats[0] ?? 0);
      return squad?.key === 'patrol' && !squad.player && driver?.ai?.task === 'drive';
    });
  }

  /** Who's on shift at the post now: nobody between a trade's shifts. */
  current(post: ServicePost) {
    if (post.held) return post.staff[0]; // there round the clock
    const m = this.w.gameMinutes, length = post.length;
    const index = post.starts.findIndex(start => length ? (m - start + 1440) % 1440 < length : workingShift(start, m));
    return index < 0 ? undefined : post.staff[index];
  }

  review() {
    if (this.w.time < this.nextReview) return;
    this.nextReview = this.w.time + 5;
    for (const post of this.posts.values()) post.staff.forEach((r, i) => {
      if (r && !r.deceased) {
        if (!r.walk && r.occupiedLot === undefined && !this.pool.live(r)) {
          r.occupiedLot = scheduledLot(this.census, r, this.w.gameMinutes);
          this.pool.trackOccupant(r);
        }
        return;
      }
      const live = r && this.pool.live(r);
      if (live?.dead && live.deadT < 120) return;
      const next = this.hire(post, post.starts[i]);
      if (next) {
        if (r) letGo(this.pool, r, post.lot, post.key);
        post.staff[i] = next;
      }
    });
  }

  ready(post: ServicePost) {
    const r = this.current(post);
    if (!r || r.deceased || r.occupiedLot !== post.lot || r.pickupVin) return;
    const p = this.pool.live(r);
    if (p && (p.duty || p.dead || p.down > 0 || p.vehicle || p.ai?.task !== 'wander')) return;
    return r;
  }

  readyAt(post: ServicePost, x: number, y: number) {
    const r = this.ready(post);
    if (!r) return;
    const p = this.pool.live(r);
    if (p && Math.hypot(p.body.x - x, p.body.y - y) > 12 &&
      Math.min(this.w.nearestPlayerDist2(p.body.x, p.body.y), this.w.nearestPlayerDist2(x, y)) < 150 ** 2) {
      // Someone watching the station sees the incoming employee walk up to the post.
      if (p.commute?.entrance.x !== x || p.commute.entrance.y !== y) {
        p.commute = { ...footDestination(this.w, post.lot), entrance: { x, y }, indoors: !!roomAt(this.w, x, y) };
        delete p.arrivedAt;
      }
      return;
    }
    return r;
  }

  take(post: ServicePost, x: number, y: number): Ped | undefined {
    const r = this.readyAt(post, x, y);
    if (!r) return;
    let p = this.pool.live(r);
    if (p) {
      this.pool.unload(p);
    }
    p = spawnPed(this.w, pedIndex(post.arch), x, y);
    p.duty = post.key;
    this.pool.bind(r, p);
    p.persistent = true;
    return p;
  }

  release(p: Ped) {
    if (p.vehicle) unseatPed(this.w, p, true);
    const key = p.duty;
    delete p.duty;
    if (p.ai) { p.ai.crew = p.ai.squad = 0; p.ai.post = null; p.ai.drive = null; }
    p.persistent = false;
    if (!p.resident || p.dead) return;
    const r = p.resident;
    const job = r.side?.post === key ? r.side : r.job;
    if (job) r.occupiedLot = job.lot;
    delete p.commute; delete p.arrivedAt;
    // Workers leaving duty use civilian perception and equipment on the trip home.
    const at = { ...p.body };
    this.pool.unload(p);
    const civilian = r.archetype && PEDS[pedIndex(r.archetype)]?.behaviour === 'civilian' ? pedIndex(r.archetype) : pedWith('civilian');
    const walker = spawnPed(this.w, civilian, at.x, at.y, at.angle);
    this.pool.bind(r, walker);
    setTask(walker, 'wander');
  }
}

/** A trade's post at a service (ServiceSpec.staff): its duty key, `n` of that trade there. */
export const staffDuty = (profession: string, n: number): string => 'staff/' + profession + '/' + n;

/** Two in the morning: the night shift is the one working then. */
const NIGHT = 2 * 60;

/** What a post's holder is called: its title, and a prisoner's sentence ("Inmate, 3 years"), drawn
 *  from who they are so it stays the same. */
function postTitle(post: ServicePost, r: Resident): string {
  if (!post.held) return post.title;
  const years = 1 + ((r.id * 2654435761) >>> 0) % 9;
  return `${post.title}, ${years} year${years === 1 ? '' : 's'}`;
}

/** Which of a resident's jobs is this post (their first or their second), if either. */
function postJob(r: Resident, lot: number, key: string): Job | undefined {
  return [r.job, r.side].find((j): j is Job => !!j && j.role === 'service' && j.lot === lot && j.post === key);
}

/** Lets a resident go from a post: their second job goes, or their first (the second moving up). */
function letGo(pool: ResidentPool | undefined, r: Resident, lot: number, key: string): void {
  if (r.side && r.side === postJob(r, lot, key)) r.side = null;
  else { r.job = r.side ?? null; r.side = null; }
  pool?.refresh(r);
}
