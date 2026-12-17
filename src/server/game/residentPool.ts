import { vehicleAccess } from './vehicleAccess';
import { householdResidents, residentView } from '../censusSnapshot';
import { npcObserved } from './systems/streamIn';
import { vacatePost } from './systems/vacatePost';
import { collectionTractor } from './ai/freightPickup';
import { heavyImpound } from '../../shared/world/impound';
import type { Registration } from './vehicleRegistry';
import { feederRoute } from '../../shared/world/busRoute';
import { approachingBusStops, planBusTrip } from './systems/buses';
import { planRailTrip } from './systems/trains';
import { groundOf, LEVEL_BAND } from '../../shared/world/levels';
import { inSight } from './systems/sightLines';
import { LOAD_IN } from './systems/streamIn';
// Home and work indexes cover the whole room; only nearby, currently scheduled residents spawn.
import { PEDS, RULES, vehicle, pedIndex, pedWith } from '../../shared/packs';
import { removePed, seatPed, spawnPed } from './factory';
import { setTask } from './ai/tasks';
import { footDestination, destination, pickupDestination, walkingTrip, checkpointWalk, indoorSpot, resumeRoute, walkPosition, type Destination } from './ai/commute';
import type { Ped, Vehicle } from './entities';
import { obbVsCircle } from '../../shared/world/shapes';
import { conditionFlags, walkFactor } from './residentHealth';
import { assignFamilyNames } from './familyNames';
import type { Census, Resident } from './census';
import { workingShift } from '../../shared/shopHours';
import { hireClerk, type ShopCounter } from './shopStaff';
import { activeJob, outAlone, scheduledLot, staffJob as staffAt } from './census';
import { householdCar } from './professions';
import { homeless } from './campCensus';
import { onTheWay, setTravelTimes, TransitIndex } from './transit';
import { setHabits } from './habits';
import type { Rng } from '../../shared/rng';
import { TICK_HZ } from '../../shared/protocol';
import { aiNow } from './determinism';
import type { HouseholdParking } from './householdParking';
import type { World } from './world';
import { roomToWalk } from './walkers';

const CELL = 120;
const PARKING_SWEEP_SECONDS = 3;
const PARKING_SLICE_MS = 1.5;
/** A pass of the station leg's search (stationTraffic); a nearby() is about 1 ms. */
const STATION_SLICE_MS = 3;
const WALK_TO_WORK = 160; // meters along the sidewalk route
/** How far (m) the clerk going off has to be from the till before the next shift steps up to it. */
const HANDOVER = 2.5;
const key = (x: number, y: number) => x + ':' + y;

// The walker can finish a step just short of the open waypoint beside a bumper or corner.
function besideVehicle(ped: Ped, car: Vehicle): boolean {
  const b = car.body;
  return !!obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle),
    car.spec.length / 2, car.spec.width / 2, { x: ped.body.x, y: ped.body.y, r: 1.9 });
}

// A shift change or a reloaded district can make many residents due at once.
// Freeze the visit order and check membership again when resuming a slice.
class ResidentSweep {
  private batch?: Resident[];
  private index = 0;

  constructor(private members: Set<Resident>, private visit: (r: Resident) => void) {}

  begin(): void {
    this.batch = Array.from(this.members);
    this.index = 0;
  }

  refresh(w: World, budgetMs: number): void {
    if (!this.batch && this.members.size) this.begin();
    this.advance(w, budgetMs);
  }

  advance(w: World, budgetMs: number): void {
    if (!this.batch) return;
    const start = this.index;
    w.traceWork?.('sweep');
    const until = aiNow() + budgetMs;
    while (this.index < this.batch.length) {
      const r = this.batch[this.index++];
      if (this.members.has(r)) this.visit(r);
      if (aiNow() >= until) break;
    }
    w.traceWork?.('sweep', this.index - start);
    if (this.index === this.batch.length) this.batch = undefined;
  }
}

interface LocationEntry {
  resident: Resident; view: Readonly<Resident>; lot: number;
  next?: LocationEntry;
}

export class ResidentPool {
  private cells = new Map<string, LocationEntry[]>();
  private locations = new WeakMap<Resident, LocationEntry>();
  private footGoals = new Map<number, Destination>();
  private destinations = new Map<number, Destination>();
  private occupants = new Set<Resident>();
  private walking = new Set<Resident>();
  private active = new Map<number, number>();
  private transit: TransitIndex;

  private occupantSweep = new ResidentSweep(this.occupants, r => this.updateOccupant(r));
  private walkSweep = new ResidentSweep(this.walking, r => this.resumeWalk(r));

  beginRestore(): void {
    this.occupantSweep.begin();
    this.walkSweep.begin();
  }

  continueSweeps(budgetMs: number): void {
    this.occupantSweep.advance(this.w, budgetMs);
    this.walkSweep.advance(this.w, budgetMs);
  }

  constructor(private w: World, private census: Census, private parking?: HouseholdParking,
      private counters = new Map<number, ShopCounter>()) {
    assignFamilyNames(census, w.seed);
    setTravelTimes(w.city, census);
    setHabits(w.city, census);
    this.transit = new TransitIndex(w.city, census);
    for (const resident of census.residents) {
      if (resident.deceased || resident.moved) continue;
      if (resident.occupiedLot !== undefined) this.occupants.add(resident);
      if (resident.walk) this.walking.add(resident);
      this.indexLocations(resident);
    }
  }

  private indexLocations(r: Resident): void {
    const home = this.census.households[r.household - 1].lot;
    this.index(r, home);
    if (r.job && r.job.lot !== home) this.index(r, r.job.lot);
    if (r.side && r.side.lot !== home) this.index(r, r.side.lot);
    if (r.haunt) this.index(r, r.haunt.lot);
    for (const o of r.outings ?? []) this.index(r, o.lot);
  }

  private cellOf(lot: number) {
    const r = this.w.city.lots[lot].rect;
    return key(Math.floor((r.x0 + r.x1) / (2 * CELL)), Math.floor((r.y0 + r.y1) / (2 * CELL)));
  }

  // Repeated moves and shift changes must not leave old locations or extra
  // chances of selecting the same person. Preserve the other residents' order.
  refresh(r: Resident): void {
    for (let entry = this.locations.get(r); entry; entry = entry.next) {
      const cell = this.cellOf(entry.lot), list = this.cells.get(cell)!;
      const i = list.indexOf(entry);
      if (i >= 0) list.splice(i, 1);
      if (!list.length) this.cells.delete(cell);
    }
    this.locations.delete(r);
    if (r.deceased || r.moved) {
      this.occupants.delete(r);
      this.walking.delete(r);
    } else {
      this.indexLocations(r);
      if (r.occupiedLot !== undefined) this.occupants.add(r);
      if (r.walk) this.walking.add(r);
    }
    this.transit.add(r);
  }

  private index(resident: Resident, lot: number): void {
    const cell = this.cellOf(lot);
    let entries = this.cells.get(cell);
    if (!entries) this.cells.set(cell, entries = []);
    const entry = { resident, view: residentView(this.census, resident), lot, next: this.locations.get(resident) };
    entries.push(entry);
    this.locations.set(resident, entry);
  }

  /** A resident who'd be about here now: at home or work near (x, y), or passing on their way.
   *  `travelling`: those on their way count at the end they're making for (the L's riders). */
  nearby(x: number, y: number, eligible?: (r: Resident) => boolean, travelling = false): Resident | undefined {
    const candidates = this.nearbyCandidates(x, y, eligible, travelling);
    return candidates.length ? this.w.rng.pick(candidates) : undefined;
  }

  /** Valid for one synchronous selection only. A bind, a vehicle claim or a
   *  change of game time can all change the result. */
  nearbyCandidates(x: number, y: number, eligible?: (r: Resident) => boolean, travelling = false): Resident[] {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    const candidates: Resident[] = [];
    // (A camp's people are brought out by campLife.ts.)
    const free = (resident: Resident, r: Readonly<Resident>) =>
      r.occupiedLot === undefined && !r.deceased && (r.nightPost === undefined || !this.w.nightWork?.reserved(resident)) && outAlone(r) && !homeless(r) &&
      !this.walking.has(resident) && !this.w.peds.has(this.active.get(r.id) ?? 0) && !staffAt(r, minutes);
    const minutes = this.w.gameMinutes;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const { resident, view, lot } of this.cells.get(key(cx + dx, cy + dy)) ?? []) {
        // Someone on their way isn't at either end yet (transit.ts).
        if (free(resident, view) && scheduledLot(this.census, view, minutes) === lot && (travelling || !onTheWay(this.w.city, this.census, view, minutes)) &&
            (!eligible || eligible(resident))) candidates.push(resident);
      }
    }
    // Commuters passing through on foot, by bus or the L (those with a car drive it: householdParking).
    const passing: Resident[] = [];
    this.transit.passing(x, y, minutes, passing);
    for (const r of passing) if (free(r, r) && !this.w.registry.owned('house:' + r.household)?.size && (!eligible || eligible(r))) candidates.push(r);
    return candidates;
  }

  checkpoint(ped: Ped): void {
    if (!ped.resident) return;
    // A camp's people keep their hours off the street (campLife.ts): nothing to resume.
    if (homeless(ped.resident)) {
      delete ped.resident.walk;
      delete ped.resident.occupiedLot;
      this.walking.delete(ped.resident);
      this.occupants.delete(ped.resident);
      return;
    }
    if (ped.resident.occupiedLot !== undefined) this.occupants.add(ped.resident);
    delete ped.resident.walk;
    if ((ped.commute && !this.w.map.hasLot(ped.commute.lot)) ||
        (ped.collectingVin && this.w.registry.find(ped.collectingVin)?.impoundBay !== undefined)) {
      // A yard errand can send someone to an ordinary parked tractor to collect their trailer.
      this.walking.delete(ped.resident);
      return;
    }
    if (ped.collectingVin && ped.commute) {
      ped.resident.occupiedLot = ped.commute.lot;
      this.occupants.add(ped.resident);
    } else if ((ped.railTrip || ped.busTrip) && ped.commute && !ped.dead) {
      // An unloaded passenger resumes on the street network. Elevated car coordinates
      // cannot be used as ground-floor waypoints in the room save.
      const pos = this.w.pedPos(ped), rail = this.w.city.railway!;
      const alight = ped.busTrip ? feederRoute(this.w.city)!.stops[ped.busTrip.to] : rail.stations[ped.railTrip!.to].exits[0];
      const start = ped.vehicle ? { x: alight.x, y: alight.y } : groundOf(pos.x, pos.y);
      const trip = walkingTrip(this.w, start, ped.commute);
      if (Number.isFinite(trip.length)) {
        const remaining = ped.vehicle ? Math.hypot(groundOf(pos.x, pos.y).x - start.x, pos.y - start.y) / (ped.busTrip ? 8 : rail.spec.speed) : 0;
        ped.resident.walk = { lot: ped.commute.lot, points: trip.points, speed: ped.spec.walkSpeed * (ped.walkFactor ?? 1) / RULES.gameMinutesPerSecond,
          minute: this.w.gameDay * 1440 + this.w.gameMinutes + remaining * RULES.gameMinutesPerSecond };
      }
    } else checkpointWalk(this.w, ped);
    if (ped.resident.walk) this.walking.add(ped.resident);
    else this.walking.delete(ped.resident);
  }

  resumeWalks(budgetMs = Infinity): void {
    this.walkSweep.refresh(this.w, budgetMs);
  }

  private resumeWalk(r: Resident): void {
    const w = this.w;
    if (w.peds.has(this.active.get(r.id) ?? 0)) return;
    if (!r.deceased && r.walk && this.w.gameDay * 1440 + this.w.gameMinutes < r.walk.minute &&
        scheduledLot(this.census, r, this.w.gameMinutes) === r.walk.lot) return;
    const target = scheduledLot(this.census, r, w.gameMinutes);
    const continuing = r.walk?.lot === target;
    // Staff (either job) walk between home and their post.
    const staff = !!(r.job?.role || r.side?.role);
    const pos = r.walk && !r.deceased && (continuing || staff) ? walkPosition(w, r.walk) : null;
    if (pos && !continuing) {
      const goal = { ...this.footGoal(target) };
      if (goal.indoors) goal.entrance = this.indoorPosition(goal, r);
      const trip = walkingTrip(w, pos, goal);
      if (Number.isFinite(trip.length)) {
        r.walk = { ...r.walk!, lot: target, points: trip.points, minute: w.gameDay * 1440 + w.gameMinutes };
        return;
      }
    }
    if (!pos) {
      if (!r.deceased && r.walk && (staff || continuing)) {
        r.occupiedLot = r.walk.lot;
        this.occupants.add(r);
      }
      delete r.walk;
      this.walking.delete(r);
      return;
    }
    if (!staff && !roomToWalk(w)) return;
    const distance2 = w.nearestPlayerDist2(pos.x, pos.y);
    if (distance2 > RULES.spawnRadius[1] ** 2 &&
        (pos.x >= LEVEL_BAND || distance2 > LOAD_IN ** 2 || !inSight(w, pos.x, pos.y, LOAD_IN, 'riders'))) return;
    if (w.map.isWater(pos.x, pos.y)) return;
    const probe = { ...pos };
    if (w.statics.resolveCircle(probe, 0.4)) return;
    const arch = r.archetype ? pedIndex(r.archetype) : pedWith('civilian');
    const ped = spawnPed(w, arch, pos.x, pos.y);
    const steps = r.walk!.points.slice(pos.index);
    const crossing = !!steps[0]?.cross && w.map.onRoad(pos.x, pos.y);
    this.bind(r, ped);
    if (continuing) resumeRoute(ped, steps, crossing);
    setTask(ped, 'wander');
  }

  // Household sweeps and staff reuse the doorway and sidewalk. Copy the
  // destination before choosing a particular resident’s indoor position.
  private footGoal(lot: number): Destination {
    let goal = this.footGoals.get(lot);
    if (!goal) { goal = footDestination(this.w, lot); this.footGoals.set(lot, goal); }
    return goal;
  }

  private goal(lot: number): Destination {
    let goal = this.destinations.get(lot);
    if (!goal) { goal = destination(this.w, lot); this.destinations.set(lot, goal); }
    return goal;
  }

  private nearLot(lot: number): boolean {
    const rect = this.w.city.lots[lot].rect;
    return this.w.nearestPlayerDist2((rect.x0 + rect.x1) / 2, (rect.y0 + rect.y1) / 2) < (RULES.spawnRadius[1] + 30) ** 2;
  }

  private walkable = new Map<string, boolean>();

  private tripCar(r: Resident, origin: number, target: number) {
    const home = this.census.households[r.household - 1].lot;
    const car = this.parking?.available(r, origin, home);
    if (!car || origin === target) return;
    // Bring a car already at work home even if this older save has a short commute.
    if (origin !== home) return car;
    const key = origin + ':' + target;
    let walk = this.walkable.get(key);
    if (walk === undefined) {
      const start = this.footGoal(origin).entrance, goal = this.footGoal(target);
      walk = Math.hypot(goal.entrance.x - start.x, goal.entrance.y - start.y) <= WALK_TO_WORK &&
        walkingTrip(this.w, start, goal).length <= WALK_TO_WORK;
      this.walkable.set(key, walk);
    }
    return walk ? undefined : car;
  }

  private retrieveImpounds(cars: Iterable<Registration>, urgent: boolean): void {
    const w = this.w;
    const heavy = heavyImpound(w.city);
    for (const impounded of cars) {
      let car = impounded;
      if (car.impoundBay === undefined || !car.slot || !car.owner.startsWith('house:')) continue;
      if (!urgent && heavy?.bays.includes(car.impoundBay)) continue;
      if (vehicle(car.model).hitchAs) {
        const tractor = collectionTractor(w,car);
        if (!tractor || tractor.holder || tractor.towReservation !== undefined ||
            (tractor.impoundBay !== undefined && !tractor.slot)) continue;
        car = tractor;
      }
      const mate = car.recoveryMate && w.registry.find(car.recoveryMate);
      if (mate && !mate.slot && (mate.towReservation !== undefined || mate.impoundBay !== undefined)) continue;
      const house = this.census.households[Number(car.owner.slice(6))-1];
      if (!house) continue;
      const members = householdResidents(this.census, house.id).filter(r => !r.deceased && outAlone(r) &&
        !this.live(r)?.duty && scheduledLot(this.census, r, w.gameMinutes) !== staffAt(r, w.gameMinutes)?.lot);
      members.sort((a,b) => Number(b.commuteVin === car.vin) - Number(a.commuteVin === car.vin));
      if (members.some(r => r.pickupVin === car.vin && w.peds.get(this.active.get(r.id) ?? 0)?.collectingVin === car.vin)) continue;
      const from = (r: Resident) => {
        const p = w.peds.get(this.active.get(r.id) ?? 0);
        if (p) return groundOf(p.body.x, p.body.y);
        const pos = r.walk && walkPosition(w, r.walk);
        if (pos) return pos;
        return this.footGoal(r.walk?.lot ?? r.occupiedLot ?? scheduledLot(this.census,r,w.gameMinutes)).entrance;
      };
      const distance = (r: Resident) => { const p = from(r); return Math.hypot(p.x-car.parked.x,p.y-car.parked.y); };
      if (urgent) members.sort((a,b) => distance(a)-distance(b));
      const resident = members.find(r => {
        const p = w.peds.get(this.active.get(r.id) ?? 0);
        if ((!urgent && r.walk) || (r.pickupVin && r.pickupVin !== car.vin)) return false;
        if (!p) return w.peds.size < RULES.pedCap;
        return !p.vehicle && !p.dead && p.down <= 0 && !p.collectingVin && p.ai?.task === 'wander';
      });
      if (!resident) continue;
      let ped = w.peds.get(this.active.get(resident.id) ?? 0);
      if (!ped) {
        const door = from(resident);
        ped = spawnPed(w,resident.archetype ? pedIndex(resident.archetype) : pedWith('civilian'),door.x,door.y);
        this.bind(resident,ped);
      }
      this.parking!.reservePickup(resident,car.vin);
      delete ped.busTrip; delete ped.railTrip; delete ped.arrivedAt;
      delete resident.occupiedLot;
      ped.collectingVin = car.vin;
      ped.commute = pickupDestination(w,-1,car.parked,urgent);
      setTask(ped,'wander');
    }
  }
  hasCounter(lot: number): boolean { return this.counters.has(lot); }

  private indoorPosition(goal: Destination, resident: Resident) {
    const counter = resident.job?.role === 'clerk' && resident.job.lot === goal.lot && this.counters.get(goal.lot);
    return (counter && counter.relief) || indoorSpot(this.w, goal, resident.id);
  }

  private staffCounters(): void {
    const w = this.w;
    for (const [lot, counter] of this.counters) {
      const post = counter.interior.clerk;
      const distance = w.nearestPlayerDist2(post.x, post.y);
      for (const [slot, start] of counter.starts.entries()) {
        let r = counter.staff[slot];
        let ped = r && w.peds.get(this.active.get(r.id) ?? 0);
        if (r?.deceased || (!r && w.time >= counter.nextHiring)) {
          // A medic may still revive this resident. Replace only after that window closes.
          if (ped?.dead && ped.deadT < 120 && w.nearestPlayerDist2(ped.body.x, ped.body.y) <= 300 ** 2) continue;
          if (ped?.dead) vacatePost(w, ped);
          r = counter.staff[slot] = hireClerk(w, this.census, counter, start);
          if (r) { this.refresh(r); this.occupants.add(r); }
          else counter.nextHiring = w.time + 30;
          ped = undefined;
        }
        if (!r) continue;
        const target = scheduledLot(this.census, r, w.gameMinutes);
        if (!ped && !r.walk && r.occupiedLot === undefined) {
          r.occupiedLot = target;
          this.occupants.add(r);
        }
        if (target === lot && r.pickupVin && !ped?.vehicle) {
          this.parking?.releasePickup(r);
          if (ped?.collectingVin) { delete ped.collectingVin; delete ped.commute; delete ped.arrivedAt; }
        }
        const due = workingShift(start, w.gameMinutes);
        if (ped?.ai?.post === post) {
          if (!due) {
            ped.ai.post = null;
            ped.persistent = false;
            if (ped.ai.task === 'stand') setTask(ped, 'wander');
          } else if (distance > 300 ** 2 && !ped.dead && !npcObserved(w, ped.body.x, ped.body.y)) {
            this.checkpoint(ped);
            removePed(w, ped);
          }
          continue;
        }
        if (!due || distance >= 220 ** 2 || (!ped && r.walk) || r.pickupVin) continue;
        // One at a time behind the counter: the clerk going off comes out before the next steps in.
        if (counter.staff.some((o, k) => {
          const out = k !== slot && o && w.peds.get(this.active.get(o.id) ?? 0);
          return out && !out.dead && !out.vehicle && Math.hypot(out.body.x - post.x, out.body.y - post.y) < HANDOVER;
        })) continue;
        if (!ped && r.occupiedLot === lot) {
          ped = spawnPed(w, pedIndex(counter.interior.clerkArch), post.x, post.y, post.angle);
          this.bind(r, ped);
        } else if (!ped || ped.dead || ped.down || ped.vehicle || ped.arrivedAt !== lot || ped.ai?.task !== 'wander') continue;
        delete r.walk;
        this.walking.delete(r);
        ped.commute = undefined;
        ped.arrivedAt = lot;
        r.occupiedLot = lot;
        this.occupants.add(r);
        ped.persistent = true;
        ped.ai!.post = post;
        setTask(ped, 'stand');
      }
    }
  }

  private parkingCursor = 0;
  private nextParkingSweep = 0;

  /** Recheck off-screen households in census order. Read each resident and VIN live:
   *  either may have streamed in, changed shifts or been claimed since the last slice. */
  updateHouseholdParking(): void {
    const residents = this.census.residents;
    if (!this.parking || !residents.length) return;
    if (this.parkingCursor === 0) {
      if (this.w.time < this.nextParkingSweep) return;
      this.nextParkingSweep = this.w.time + PARKING_SWEEP_SECONDS;
    }
    // Aim for one sweep in three seconds. Expensive shifts may take longer.
    const count = Math.max(8, Math.ceil(residents.length / (PARKING_SWEEP_SECONDS * TICK_HZ)));
    const end = Math.min(this.parkingCursor + count, residents.length);
    const deadline = aiNow() + PARKING_SLICE_MS;
    do {
      this.updateHousehold(residents[this.parkingCursor++], this.parking);
    } while (this.parkingCursor < end && aiNow() < deadline);
    if (this.parkingCursor >= residents.length) this.parkingCursor = 0;
  }

  private updateHousehold(r: Resident, parking: HouseholdParking): void {
    if (r.nightPost !== undefined && this.w.nightWork?.reserved(r)) return;
    if (!r.job || r.job.role || !this.w.registry.owned('house:' + r.household)?.size) return;
    // (Kept in at the hospital, ai/gurney.ts: they're let out by updateOccupant, not walked off.)
    if (r.deceased || r.walk || r.ward !== undefined || this.w.peds.has(this.active.get(r.id) ?? 0)) return;
    const lot = scheduledLot(this.census, r, this.w.gameMinutes);
    if (r.occupiedLot === lot) {
      if (!r.pickupVin || this.w.registry.find(r.pickupVin)?.impoundBay === undefined) parking.releasePickup(r);
      return;
    }
    const previousCar = r.commuteVin && this.w.registry.find(r.commuteVin);
    if (r.occupiedLot === undefined && previousCar && previousCar.slot && previousCar.parkedLot !== undefined) {
      r.occupiedLot = previousCar.parkedLot;
      this.occupants.add(r);
      if (r.occupiedLot === lot) return;
    }
    if (r.occupiedLot === undefined && !previousCar) {
      r.occupiedLot = lot;
      this.occupants.add(r);
      return;
    }
    const car = r.occupiedLot === undefined ? previousCar || undefined : this.tripCar(r, r.occupiedLot, lot);
    if (r.occupiedLot !== undefined && this.nearLot(r.occupiedLot)) return;
    if (car && this.w.nearestPlayerDist2(car.parked.x, car.parked.y) < RULES.spawnRadius[1] ** 2) {
      // A driver can stream out between leaving the car and reaching the door.
      if (r.occupiedLot === undefined && car.slot?.startsWith('parking:') && !car.taken && !car.stored) {
        const home = this.census.households[r.household - 1].lot;
        const places = [home, ...(r.job ? [r.job.lot] : [])];
        const distance = (id: number) => {
          const door = this.footGoal(id).entrance;
          return Math.hypot(car.parked.x - door.x, car.parked.y - door.y);
        };
        const origin = car.parkedLot ?? places.sort((a, b) => distance(a) - distance(b))[0];
        if (car.parkedLot !== undefined || distance(origin) <= 100) {
          r.occupiedLot = origin;
          this.occupants.add(r);
        }
      }
      return;
    }
    if (!car && r.occupiedLot !== undefined) {
      parking.releasePickup(r);
      const trip = walkingTrip(this.w, this.footGoal(r.occupiedLot).entrance, this.footGoal(lot));
      if (Number.isFinite(trip.length)) {
        r.walk = { lot, minute: this.w.gameDay * 1440 + this.w.gameMinutes,
          speed: PEDS[r.archetype ? pedIndex(r.archetype) : pedWith('civilian')].walkSpeed * walkFactor(r) / RULES.gameMinutesPerSecond,
          points: trip.points };
        delete r.occupiedLot;
        this.occupants.delete(r);
        this.walking.add(r);
        return;
      }
    }
    if (!car || car.taken || car.reported || car.stored || parking.park(car, lot)) {
      parking.releasePickup(r);
      if (car && car.parkedLot === lot) parking.assignDriver(r, car.vin);
      r.occupiedLot = lot;
      this.occupants.add(r);
    }
  }

  private nextHeavyPickup = 0;
  private nextImpoundCheck = 0;
  update(budgetMs = Infinity): void {
    this.w.traceStep?.('population', 'Shop shifts');
    this.staffCounters();
    this.w.traceStep?.('population', 'Impound pickups');
    const heavy = heavyImpound(this.w.city);
    if (this.parking && heavy && this.w.time >= this.nextHeavyPickup) {
      this.nextHeavyPickup = this.w.time + 1;
      const ready = heavy.bays.map(i => this.w.registry.atSlot('parking:' + i)).filter((r): r is Registration => !!r);
      this.retrieveImpounds(ready, true);
    }
    if (this.parking && this.w.time >= this.nextImpoundCheck) {
      this.nextImpoundCheck = this.w.time + 3;
      this.retrieveImpounds(this.w.registry.registrations(), false);
    }
    this.w.traceStep?.('population', 'Household parking');
    this.updateHouseholdParking();
    this.w.traceStep?.('population', 'Building occupants');
    this.occupantSweep.refresh(this.w, budgetMs);
    this.w.traceStep?.('population', 'Active resident routines');
    this.w.traceWork?.('active');
    let visited = 0;
    for (const [id, pid] of this.active) {
      visited++;
      const ped = this.w.peds.get(pid);
      if (!ped?.resident) { this.active.delete(id); continue; }
      if (ped.duty) continue;
      if (ped.collectingVin && !ped.dead && !ped.vehicle && ped.ai?.task === 'wander') {
        const r = this.w.registry.find(ped.collectingVin);
        const due = scheduledLot(this.census, ped.resident, this.w.gameMinutes) !== ped.commute?.lot;
        if (due && r && !r.stored) {
          const live = this.w.registry.liveVehicle(r.vin);
          const eligible = !r.holder && (r.impoundBay !== undefined || (!r.taken && !r.reported)) && vehicleAccess(this.w, ped, r).role === 'owner';
          const beside = eligible && live && besideVehicle(ped, live);
          if (!r.holder || r.taken) {
            const reached = eligible && live ? beside : Math.hypot(ped.body.x - r.parked.x, ped.body.y - r.parked.y) < 4;
            if (!reached && !(eligible && live && ped.commute && ped.arrivedAt === ped.commute.lot)) continue;
          }
          this.w.registry.checkSpot(ped);
          const actual = this.w.registry.location(r);
          if (eligible && (beside || (!live && Math.hypot(actual.x - ped.body.x, actual.y - ped.body.y) < 6))) {
            const car = live ?? this.w.registry.showIfClear(r);
            if (car && !car.wrecked && !car.seats[0]) {
              seatPed(this.w, ped, car, 0);
              this.parking?.assignDriver(ped.resident, car.vin);
              setTask(ped, 'drive');
            }
          }
        }
        ped.arrivedAt = undefined;
        if (ped.resident) delete ped.resident.occupiedLot;
        this.parking?.releasePickup(ped.resident);
        ped.collectingVin = undefined;
        ped.commute = ped.vehicle && !ped.resident.job ? this.goal(this.census.households[ped.resident.household - 1].lot) : undefined;
      }
      this.assign(ped, ped.resident);
      if (!ped.dead && !ped.vehicle && ped.ai?.task === 'wander' && ped.commute && !ped.commute.indoors &&
          ped.arrivedAt === ped.commute.lot && ped.resident.occupiedLot === ped.arrivedAt &&
          !npcObserved(this.w, ped.body.x, ped.body.y)) {
        this.checkpoint(ped);
        removePed(this.w, ped);
        this.active.delete(id);
      }
    }
    this.w.traceWork?.('active', visited);
  }

  private updateOccupant(r: Resident): void {
    const view = residentView(this.census, r);
    if (view.nightPost !== undefined && this.w.nightWork?.reserved(r)) return;
    if (this.w.peds.has(this.active.get(view.id) ?? 0)) return;
    const old = view.occupiedLot;
    if (old === undefined || view.deceased) { this.occupants.delete(r); return; }
    // In the hospital (ai/gurney.ts): kept in till they're let out, then out of its door like anyone.
    if (view.ward !== undefined) {
      if (this.w.gameDay * 1440 + this.w.gameMinutes < view.ward) return;
      delete r.ward;
    }
    const target = scheduledLot(this.census, view, this.w.gameMinutes);
    const due = target !== old;
    // Staff walk to their posts: the post they're working or due at, else (heading home from it) either.
    const staffJob = staffAt(view, this.w.gameMinutes);
    if (staffJob && !due && target === staffJob.lot && (this.w.gameMinutes - staffJob.start + 1440) % 1440 < staffJob.duration) return;
    const householdCars = staffJob ? undefined : this.parking && this.w.registry.owned('house:' + view.household);
    let carNearby = false;
    if (due && householdCars) for (const car of householdCars) {
      if (this.w.nearestPlayerDist2(car.parked.x, car.parked.y) < RULES.spawnRadius[1] ** 2) { carNearby = true; break; }
    }
    if (householdCars?.size && !carNearby && !this.nearLot(old)) return;
    const ride = carNearby ? this.tripCar(r, old, target) : undefined;
    const observedCar = !!ride && this.w.nearestPlayerDist2(ride.parked.x, ride.parked.y) < RULES.spawnRadius[1] ** 2;
    const origin = this.footGoal(old);
    const near = this.w.nearestPlayerDist2(origin.entrance.x, origin.entrance.y) < RULES.spawnRadius[1] ** 2;
    if (staffJob && due && !near) {
      const goal = { ...this.footGoal(target) };
      if (goal.indoors) goal.entrance = this.indoorPosition(goal, r);
      const trip = walkingTrip(this.w, origin.entrance, goal);
      if (Number.isFinite(trip.length)) {
        r.walk = { lot: target, points: trip.points, minute: this.w.gameDay * 1440 + this.w.gameMinutes,
          speed: PEDS[r.archetype ? pedIndex(r.archetype) : pedWith('civilian')].walkSpeed * walkFactor(r) / RULES.gameMinutesPerSecond };
        this.walking.add(r);
        delete r.occupiedLot;
        this.occupants.delete(r);
        return;
      }
    }
    if (!near && due && !r.commuteVin && !staffJob) { delete r.occupiedLot; this.occupants.delete(r); return; }
    if ((!near && !observedCar) || (!due && !origin.indoors)) return;
    // (Seated traffic and staff at their posts don't use up the walking budget: walkers.ts.)
    if (!staffJob && !roomToWalk(this.w)) return;
    const at = origin.indoors ? this.indoorPosition(origin, r) : origin.entrance;
    const arch = r.archetype ? pedIndex(r.archetype) : pedWith('civilian');
    const ped = spawnPed(this.w, arch, at.x, at.y);
    this.bind(r, ped);
    if (!due) { ped.arrivedAt = old; r.occupiedLot = old; }
    setTask(ped, 'wander');
  }

  private assign(ped: Ped, resident: Resident): void {
    const job = activeJob(resident, this.w.gameMinutes);
    if (!job || ped.duty) return;
    if (job.role === 'clerk' && ped.ai?.post && ped.ai.post === this.counters.get(job.lot)?.interior.clerk) return;
    const lot = scheduledLot(this.census, resident, this.w.gameMinutes);
    if (ped.commute?.lot === lot) return;
    if (ped.vehicle && (ped.busTrip || ped.railTrip)) return; // Finish the current ride before changing destinations.
    delete ped.busTrip;
    delete ped.railTrip;
    this.parking?.releasePickup(resident);
    const parked = resident.commuteVin ? this.w.registry.find(resident.commuteVin) : undefined;
    const previous = resident.occupiedLot ?? ped.arrivedAt ?? parked?.parkedLot;
    delete resident.occupiedLot;
    this.occupants.delete(resident);
    const goal = job.role && !ped.vehicle ? this.footGoal(lot) : this.goal(lot);
    ped.commute = goal.indoors ? { ...goal, entrance: this.indoorPosition(goal, resident) } : goal;
    ped.arrivedAt = undefined;
    if (job.role) return; // Staff are hired locally and walk to their shifts.
    if (!ped.vehicle && !resident.walk && this.w.map.hasLot(previous) && previous !== lot) {
      if (this.parking) {
        // An unreported theft is only discovered when the household checks the bay.
        const missing = parked && parked.taken && !parked.reported && !parked.stored &&
          Math.hypot(parked.parked.x - ped.body.x, parked.parked.y - ped.body.y) <= 100 ? parked : undefined;
        const car = this.tripCar(resident, previous, lot) ?? missing;
        if (car) {
          this.parking.reservePickup(resident, car.vin);
          ped.collectingVin = car.vin;
          ped.commute = pickupDestination(this.w, previous, car.parked);
        } else { planRailTrip(this.w, ped); planBusTrip(this.w, ped); }
        return;
      }
      for (const car of this.w.registry.owned('house:' + resident.household) ?? []) {
        if (resident.commuteVin && resident.commuteVin !== car.vin) continue;
        if (car.stored || car.reported || (car.holder === car.owner) || (car.parkedLot !== previous && Math.hypot(car.parked.x - ped.body.x, car.parked.y - ped.body.y) > 100)) continue;
        ped.collectingVin = car.vin;
        ped.commute = pickupDestination(this.w, previous, car.parked);
        break;
      }
    }
  }

  private nextStationTraffic = 0;
  private stationCursor = 0;
  /** Where a search cut short by its slice carries on: the next destination from `stationCursor`. */
  private stationDest = 1;

  /** Stream the station leg of offscreen commutes as an observer approaches the L. A search that
   *  finds nobody asks about every other stop, so it's sliced (STATION_SLICE_MS a pass) and carries
   *  on at the next population pass. */
  stationTraffic(): void {
    const w = this.w, rail = w.city.railway;
    if (!rail?.strip || !w.players.size || w.time < this.nextStationTraffic || w.peds.size >= RULES.pedCap) return;
    this.nextStationTraffic = w.time + 4;
    const busStops = feederRoute(w.city)?.stops ?? [];
    const approaching = approachingBusStops(w);
    const stops = [...rail.stations.map(s => s.exits[0]), ...busStops];
    const until = aiNow() + STATION_SLICE_MS;
    for (let n = 0; n < stops.length; n++) {
      const si = (this.stationCursor + n) % stops.length;
      const entry = stops[si], busIndex = si - rail.stations.length;
      const byBus = busIndex >= 0;
      if (!approaching.has(busIndex) && w.nearestPlayerDist2(entry.x, entry.y) > RULES.interestRadius ** 2) continue;
      let waiting = 0;
      for (const p of w.peds.values()) if (!p.vehicle && (byBus ? p.busTrip?.from === busIndex : p.railTrip?.from === si)) waiting++;
      if (waiting >= 3) continue;
      const from = n === 0 ? this.stationDest : 1;
      this.stationDest = 1;
      for (let j = from; j < stops.length; j++) {
        if (aiNow() >= until) { this.stationCursor = si; this.stationDest = j; this.nextStationTraffic = w.time; return; }
        const di = (si + j) % stops.length;
        const dest = stops[di];
        if (!byBus && di >= rail.stations.length) continue;
        if (byBus && Math.hypot(dest.x - entry.x, dest.y - entry.y) < 300) continue;
        const resident = this.nearby(dest.x, dest.y, r => {
          if (!r.job) return false;
          const home = this.census.households[r.household - 1].lot;
          const target = scheduledLot(this.census, r, w.gameMinutes);
          const origin = target === home ? r.job.lot : home;
          // Coming from near this stop: the cheap test first. Most of the commuters passing fail it,
          // and the household's parking and the doorway lookups cost far more (on the wide map a
          // pass that found nobody spent up to 69 ms).
          const rect = w.city.lots[origin].rect;
          if (Math.hypot((rect.x0 + rect.x1) / 2 - entry.x, (rect.y0 + rect.y1) / 2 - entry.y) >= (byBus ? 140 : 240)) return false;
          if (this.parking?.available(r, origin, home) || r.pickupVin) return false;
          const goal = this.footGoal(target).entrance;
          const toDest = Math.hypot(goal.x - dest.x, goal.y - dest.y);
          // The ride has to beat walking there from this stop (trains.ts planRailTrip).
          return toDest < (byBus ? 120 : 210) && toDest + 100 < Math.hypot(goal.x - entry.x, goal.y - entry.y);
        }, true);
        if (!resident) continue;
        const exit = byBus ? entry : rail.stations[si].exits[resident.id % rail.stations[si].exits.length];
        const along = 1 + resident.id % 4;
        const horizontal = byBus || rail.axis === 'h';
        const x = exit.x + (horizontal ? along : 0), y = exit.y + (horizontal ? 0 : along);
        if (w.statics.resolveCircle({ x, y }, 0.45) || w.map.isWater(x, y)) continue;
        const p = spawnPed(w, resident.archetype ? pedIndex(resident.archetype) : pedWith('civilian'), x, y);
        this.bind(resident, p);
        setTask(p, 'wander');
        if (byBus) planBusTrip(w, p);
        else planRailTrip(w, p);
        this.stationCursor = (si + 1) % stops.length;
        return;
      }
    }
  }

  live(r: Resident) { return this.w.peds.get(this.active.get(r.id) ?? 0); }

  /** Update the home, workplace, outings and route together after a move. */
  rehome(r: Resident, newcomer = false): void {
    delete r.haunt;
    delete r.outings;
    setHabits(this.w.city, this.census, [r]);
    this.refresh(r);
  }

  /** The car this resident's household keeps (professions.ts householdCar): none, for one just out of
   *  a homeless camp (Household.carless). */
  householdCar(r: Resident, rng: Rng, fits: (id: string) => boolean) {
    const h = this.census.households[r.household - 1];
    return h.carless ? null : householdCar(rng, r, h.means, fits);
  }

  trackOccupant(r: Resident): void { this.occupants.add(r); }

  unload(p: Ped): void {
    if (p.resident) this.active.delete(p.resident.id);
    removePed(this.w, p);
  }

  bind(resident: Resident, ped: Ped): void {
    this.walking.delete(resident);
    this.assign(ped, resident);
    delete resident.walk;
    this.active.set(resident.id, ped.id);
    // Who they are follows them (their profession's clothes); one seen before it was known keeps
    // what they were first seen as.
    if (!ped.duty && !resident.archetype) resident.archetype = ped.spec.id;
    ped.resident = resident;
    ped.residentFlags = resident.conditions ? conditionFlags(resident) : 0;
    ped.walkFactor = walkFactor(resident);
    ped.npcName = resident.identity!.name;
    ped.npcGender = resident.identity!.gender;
  }
}
