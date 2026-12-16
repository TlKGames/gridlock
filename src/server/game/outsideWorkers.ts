// Regional applicants share profession and payroll rules. Until they buy a
// home, they stay outside the local household index. Rebuild trips from the
// clock and current services on load, never from saved seat or vehicle IDs.
import { feederRoute } from '../../shared/world/busRoute';
import { PEDS, RULES } from '../../shared/packs';
import { generateName } from '../../shared/packs/characters';
import { Rng } from '../../shared/rng';
import { collectCar, enterRegion, headHome, regionalLeg, releaseCar, type RegionalLeg } from './regionalCommute';
import { affordable } from './housing';
import { openJobSlots, type Census, type Household, type Resident } from './census';
import { footDestination, indoorSpot, pickupDestination, resumeRoute, walkingTrip, walkPosition } from './ai/commute';
import { setTask } from './ai/tasks';
import { removePed, spawnPed } from './factory';
import { acceptOffer } from './professions';
import type { World } from './world';

export interface OutsideWorker extends Resident {
  household: 0;
  mode?: RegionalLeg['mode'];
  gateway?: string;
  hiredDay?: number;
  origin: string;
  entry: string;
  exit: number;
}
// Stable across reload and rehiring. Local census IDs grow up from 1.
const applicantId = (town: number, slot: number) => 1_000_000_000 + town * 1000 + slot;
type Phase = 'home' | 'inbound' | 'working' | 'returning';

function route(w: World, r: OutsideWorker) {
  const station = w.city.railway?.stations.find(s => s.name === r.entry);
  const job = r.job;
  const point = station?.exits[r.exit] ?? ((!w.city.railway || r.mode) && job && w.city.lots[job.lot]?.building
    ? footDestination(w, job.lot).curb : undefined);
  if (!point || !job || !w.city.lots[job.lot]?.building || !r.archetype) return;
  const arch = PEDS.findIndex(a => a.id === r.archetype);
  if (PEDS[arch]?.behaviour !== 'civilian') return;
  const work = footDestination(w, job.lot);
  work.entrance = indoorSpot(w, work, r.id);
  const entry = pickupDestination(w, -1, point);
  entry.urgentPickup = false;
  const inbound = walkingTrip(w, point, work), returning = walkingTrip(w, work.entrance, entry);
  const speed = PEDS[arch].walkSpeed / RULES.gameMinutesPerSecond;
  const before = Math.ceil(inbound.length / speed), after = Math.ceil(returning.length / speed);
  if (before > 180 || after > 180 || before + after + job.duration >= 1440) return;
  return { work, entry, inbound, returning, before, after, speed, arch };
}

type Route = NonNullable<ReturnType<typeof route>>;
interface Trip { returned?: boolean; retryAt?: number; leg?: RegionalLeg; person: OutsideWorker; path: Route; ped?: number; phase: Phase }

export class OutsideWorkers {
  private trips = new Map<number, Trip>();

  private service?: string;

  constructor(private w: World, private c: Census) {
    this.service = this.serviceKey();
    const saved = c.outside;
    c.outside = [];
    // Validate against local occupancy first, even if the save repeats a person or position.
    const slots = openJobSlots(c);
    for (const person of saved ?? []) this.assign(person, slots);
    if (!saved) this.hire(slots);
  }

  private assign(person: OutsideWorker, slots: number[]): boolean {
    const job = person.job;
    const index = RULES.outsideTowns.findIndex(t => t.name === person.origin);
    const town = RULES.outsideTowns[index], slot = (person.id - applicantId(index, 0)) % 1_000_000;
    if (this.c.settledOutside?.[person.id] || !town || !Number.isInteger(slot) || slot < 0 || slot >= town.workers ||
        !job?.firm || job.role || !(job.start >= 0 && job.start < 1440 && job.duration > 0) ||
        person.household !== 0 || !person.identity?.name || person.deceased || person.side ||
        this.trips.has(person.id) || this.c.firms?.[job.firm - 1]?.lot !== job.lot ||
        this.c.outside!.some(r => r.job?.lot === job.lot)) return false;
    const i = slots.indexOf(job.lot);
    if (i < 0) return false;
    const path = route(this.w, person);
    if (!path) return false;
    person.hiredDay ??= this.w.gameDay;
    slots.splice(i, 1);
    this.c.outside!.push(person);
    const leg = regionalLeg(this.w, person, path.work);
    if (leg) { person.mode = leg.mode; person.gateway = leg.name; }
    else { delete person.mode; delete person.gateway; }
    this.trips.set(person.id, { person, path, leg, phase: 'home' });
    return true;
  }

  /** Called after the local job search and incoming families have consumed their offers. */
  hire(slots: number[]): boolean {
    const { w, c } = this, stations = w.city.railway?.stations;
    if (!stations?.length || !slots.length) return false;
    let changed = false;
    if (this.trips.size >= RULES.outsideTowns.reduce((sum, t) => sum + t.workers, 0)) return false;
    const openings = new Set(slots);
    for (const [index, town] of RULES.outsideTowns.entries()) {
      const station = stations[town.entry === 'first' ? 0 : stations.length - 1];
      if (!station.exits.length) continue;
      const candidates = (c.firms ?? []).filter(f => openings.has(f.lot) && !w.city.lots[f.lot].airport)
        .map(f => {
          const b = w.city.lots[f.lot].rect;
          const distances = station.exits.map(p => Math.hypot(p.x - (b.x0 + b.x1) / 2, p.y - (b.y0 + b.y1) / 2));
          const d = Math.min(...distances);
          return { f, d, exit: distances.indexOf(d) };
        }).filter(x => x.d < 180).sort((a, b) => a.d - b.d);
      for (let i = 0; i < town.workers; i++) {
        let id = applicantId(index, i);
        while (c.settledOutside?.[id]) id += 1_000_000;
        if (this.trips.has(id)) continue;
        const rng = new Rng(w.seed ^ id);
        const gender = rng.chance(0.5) ? 'female' : 'male';
        const identity = { name: generateName(() => rng.next(), gender), gender } as const;
        for (const { f, exit } of candidates) {
          const person: OutsideWorker = { id, identity, household: 0, origin: town.name, entry: station.name,
            exit, age: 22 + i * 7, job: null };
          acceptOffer(rng, w.city, person, f.lot);
          person.job!.firm = f.id;
          if (this.assign(person, slots)) { changed = true; break; }
        }
      }
    }
    return changed;
  }

  /** Called only for an empty sale the housing market is ready to close. */
  buyer(listing: Household): OutsideWorker | undefined {
    const config = RULES.regionalCommute, day = this.w.gameDay;
    if (!config || this.c.outsideMoveDay === day || !listing.sale || listing.gone || listing.owner || listing.tenant) return;
    for (const [id, trip] of this.trips) {
      const r = trip.person, job = r.job;
      if (!job || !r.identity || r.deceased || this.c.settledOutside?.[id] ||
          day - (r.hiredDay ?? day) < config.settleDays || trip.ped || trip.phase !== 'home' ||
          !job.firm || this.c.firms?.[job.firm - 1]?.lot !== job.lot || !affordable(listing, [r])) continue;
      const elapsed = (this.w.gameMinutes - job.start + 1440) % 1440;
      if (elapsed < job.duration || elapsed >= 1440 - trip.path.before - (trip.leg?.minutes ?? 0)) continue;
      this.trips.delete(id);
      this.c.outside = this.c.outside!.filter(o => o.id !== id);
      this.c.outsideMoveDay = day;
      return r;
    }
  }

  private serviceKey(): string {
    const rail = this.w.city.railway;
    return [rail?.stations.length, rail?.tracks.length, rail?.spec.trains, rail?.spec.cars, rail?.spec.speed, rail?.strip && feederRoute(this.w.city)?.stops.length].join('/');
  }

  update(): void {
    const w = this.w;
    const service = this.serviceKey();
    if (service !== this.service) {
      this.service = service;
      for (const trip of this.trips.values()) {
        const next = regionalLeg(w, trip.person, trip.path.work);
        if (next?.mode === trip.leg?.mode && next?.from === trip.leg?.from && next?.to === trip.leg?.to &&
            next?.minutes === trip.leg?.minutes) continue;
        const p = trip.ped && w.peds.get(trip.ped);
        if (p) removePed(w, p);
        delete trip.ped;
        releaseCar(w, trip.leg);
        trip.leg = next;
        trip.person.mode = trip.leg?.mode;
        trip.person.gateway = trip.leg?.name;
      }
    }
    for (const [id, trip] of this.trips) {
      const { person, path, leg } = trip, job = person.job;
      let p = trip.ped ? w.peds.get(trip.ped) : undefined;
      if (!job || p?.dead || person.deceased) {
        if (p) { p.persistent = false; delete p.outside; if (!p.dead) removePed(w, p); }
        releaseCar(w, leg);
        this.trips.delete(id);
        this.c.outside = this.c.outside!.filter(r => r.id !== id);
        continue;
      }
      const elapsed = (w.gameMinutes - job.start + 1440) % 1440;
      const lead = leg?.minutes ?? 0;
      const inboundAt = 1440 - path.before - lead;
      // Leave a break before the next shift even if a late connection runs over.
      const cutoff = leg ? Math.max(job.duration, inboundAt - 60) : inboundAt;
      let phase: Phase = elapsed >= inboundAt ? 'inbound' : elapsed < job.duration ? 'working'
        : elapsed < cutoff && elapsed < job.duration + path.after + lead ? 'returning' : 'home';
      // A real walker may have waited at a crossing. Let them reach the exit.
      if (phase === 'home' && elapsed < cutoff && trip.phase === 'returning' && p && p.arrivedAt !== (leg ? -2 : -1) &&
          elapsed < job.duration + path.after + lead + (leg ? 300 : 90)) phase = 'returning';
      const changed = phase !== trip.phase;
      trip.phase = phase;
      const leaving = phase === 'returning';
      // A clock jump may skip the overnight break.
      if (changed && phase === 'inbound' && p) {
        removePed(w, p);
        releaseCar(w, leg);
        delete trip.ped;
        p = undefined;
      }
      if (!leaving) trip.returned = false;
      else if (trip.returned) continue;
      const goal = leaving ? path.entry : path.work;
      const points = leaving ? path.returning.points : path.inbound.points;
      const minutes = leaving ? elapsed - job.duration : elapsed - 1440 + path.before;
      const approach = leg && phase === 'inbound' && minutes < 0;
      const pos = !approach && (phase === 'inbound' || leaving) ? walkPosition(w, { lot: goal.lot, points, speed: path.speed,
        minute: w.gameDay * 1440 + w.gameMinutes - minutes }) : null;
      const at = approach ? leg.start : pos ?? goal.entrance;
      if (leg && leaving && p && !p.vehicle && (changed || p.commute?.lot === job.lot)) headHome(w, p, leg);
      if (leg && leaving && p && leg.mode === 'car') collectCar(w, p, leg);
      if (leg && leaving && p?.arrivedAt === -2) {
        trip.returned = true;
        removePed(w, p);
        releaseCar(w, leg);
        delete trip.ped;
        continue;
      }
      if (phase === 'home' || (p && !p.vehicle && !p.busTrip && !p.railTrip && !leg?.car &&
          w.nearestPlayerDist2(p.body.x, p.body.y) > 300 ** 2)) {
        if (p) removePed(w, p);
        releaseCar(w, leg);
        delete trip.ped;
        continue;
      }
      if (!p) {
        if (leg && leaving && !pos) continue;
        if (w.nearestPlayerDist2(at.x, at.y) > 190 ** 2 &&
            !(approach && w.nearestPlayerDist2(path.work.entrance.x, path.work.entrance.y) <= 190 ** 2)) continue;
        if (approach && trip.retryAt && w.time < trip.retryAt) continue;
        p = spawnPed(w, path.arch, at.x, at.y);
        p.outside = person;
        p.npcName = person.identity!.name;
        p.npcGender = person.identity!.gender;
        p.persistent = true;
        trip.ped = p.id;
        setTask(p, 'wander');
        if (approach) {
          if (!enterRegion(w, p, leg, path.work)) { removePed(w, p); delete trip.ped; trip.retryAt = w.time + 2; }
          continue;
        }
        if (leg && leaving) { headHome(w, p, leg); continue; }
        p.commute = goal;
        if (pos) resumeRoute(p, points.slice(pos.index), false);
        else p.arrivedAt = goal.lot;
      } else if (!leg && (changed || p.commute !== goal)) {
        if (p.ai?.task !== 'wander') continue;
        if (p.commute !== goal) delete p.arrivedAt;
        p.commute = goal;
      }
    }
  }
}
