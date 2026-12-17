import { at as marinaPoint, SLIPS } from '../../../shared/world/marinas';
import { restrictedCurb } from '../../../shared/world/driveway';
import { impoundAt } from '../../../shared/world/impound';
// Keeps the streets alive around players: ambient peds, traffic, parked cars, and
// the fixed vehicles/guards at services. Despawns what nobody can see.
import { TICK_HZ } from '../../../shared/protocol';
import { aiNow } from '../determinism';
import { Rng } from '../../../shared/rng';
import { approachingBusStops, planBusTrip } from './buses';
import { parkingFits } from '../ai/parking';
import { dist2 } from '../../../shared/math';
import { flies, onSkis } from '../../../shared/sim/kinds';
import { sledRider } from './sledYards';
import { type PedArchetype, PEDS, PROFESSIONS, ROLE_CREWS, RULES, SERVICES, VEHICLES, ZONES, faction, pedIndex, pedWith, vehicleIndex } from '../../../shared/packs';
import { WORLD } from '../../../shared/world/worldSpec';
import type { PostPose } from '../../../shared/packs/types';
import type { Ped, Vehicle } from '../entities';
import { removePed, removeVehicle, seatPed, spawnPed, spawnVehicle } from '../factory';
import { setTask } from '../ai/tasks';
import type { World } from '../world';
import { gangCarColor, gangMember, pedPool, turfDistrict, turfGang } from '../../../shared/world/gangTurf';
import { laneSpawn, pedSpawn } from './spawnPoints';
import { inSight, SIGHT } from './sightLines';
import { HOLD_S, LET_GO, LOAD_IN, npcObserved, trafficAhead, type Point, Watch } from './streamIn';
import { vacatePost } from './vacatePost';
import { groundOf } from '../../../shared/world/levels';
import { HouseholdParking, parkable } from '../householdParking';
import { assignEmployers } from '../firms';
import { ServiceRoster, emergencyBehaviour, staffDuty } from '../serviceRoster';
import { shopCounters } from '../shopStaff';
import { NightWork } from './nightWork';
import { ResidentPool } from '../residentPool';
import { roomToWalk } from '../walkers';
import type { Census, Resident } from '../census';
import { mooredBoats } from './moorings';
import { yardVans } from './depotYard';
import { type Hours, inHours, marketVans } from './fishMarket';
import { harbourCrew } from '../../../shared/world/harbourCrew';
import { CampLife } from '../campLife';
import { KidLife } from '../kids/kidLife';
import { keepDrifters } from './drifters';
import { keepRovers, noteFirms, runRovers } from './rovers';
import { keepSalvage } from './salvage';
import { keepUnit } from './unit404';
import { runOrders } from './roverOrders';

// Spread building occupants and walkers across ticks, including immediately after loading.
const RESIDENT_SLICE_MS = 1.5;

/** Gang rides added to the traffic on turf. */
const GANG_CARS = VEHICLES.filter((v) => v.roles.includes('gang')).map((v) => ({ id: v.id, weight: 2.5 }));

/** `leash`: how far (m) it may get from its spot before it's let go and another takes its place (default 15).
 *  `hours`: only then (hours of the day; default always). */
/** `home`, `typeOf`, `clear`: a yard's van's (systems/depotYard.ts YardVan). */
interface FixedSpawn {
  marina?:boolean;
  ranch?: number;
  boarded?: { horse: Vehicle; stall: import('./stables').Stall };
  managed?: boolean; x: number; y: number; angle: number; type: number; veh: number; readyAt: number; leash?: number; hours?: Hours;
  home?: () => boolean; typeOf?: () => number; clear?: number }
/** `indoor`: under a roof (a clerk), so it may appear close by; others only out of sight (60 m+). */
interface FixedGuard { duty?: string; lot?: number; x: number; y: number; angle: number; arch: number; ped: number; readyAt: number; indoor?: boolean; pose?: PostPose }

const STANDERS = new Set(['dealer', 'streetwalker', 'guard', 'gang']);

/** The pack's crew for a vehicle type: the first of its roles that ROLE_CREWS lists. */
const roleCrew = (type: number) => {
  const role = VEHICLES[type].roles.find((r) => ROLE_CREWS[r]);
  return role ? ROLE_CREWS[role] : undefined;
};
const BUCKET = 64;

export class Population {
  private fixed: FixedSpawn[] = [];
  private guards: FixedGuard[] = [];
  private spotState = new Map<number, number>();   // parking spot -> vehicle id (0 = rolled empty)
  private spotBuckets = new Map<number, number[]>();
  /** The bays parked() looked after last time. */
  private watched: Uint8Array;
  private nextWatched: Uint8Array;
  private nearbyBays: number[] = [];
  /** When a bay's car was last within the despawn ring of a player (or the point ahead of one) or
   *  seen down the street (world time). */
  private seenAt = new Map<number, number>();
  /** parked()'s per-bay scratch: each bay's squared distance to the nearest center, valid where
   *  its stamp is this pass's; each bay's registry slot; 1 where nothing's ever made unless a
   *  car's registered there (an impound, a household's bay, a roll that came up empty), 2 where
   *  one may be, 0 not known yet. */
  private bayD2: Float64Array;
  private bayStamp: Uint32Array;
  private pass = 0;
  private baySlot: string[];
  private bayBare: Uint8Array;
  private timer = 0;
  private refillDeferred = false;
  private cleanup?: { cars: number[]; people: number[]; car: number; person: number };
  private routinesDue = false;
  private stationDue = false;
  // Player ids, never stale positions or player references across ticks.
  private ambientQueue: number[] = [];
  private pedQueue: { id: number; left: number }[] = [];
  private trafficRetries: { id: number; left: number }[] = [];
  private restoringParked: boolean;

  private parking?: HouseholdParking;
  readonly residents?: ResidentPool;
  /** The homeless camps' people (campLife.ts). */
  readonly camps?: CampLife;
  /** The town's kids out in the street (kids/kidLife.ts). */
  readonly kids?: KidLife;

  constructor(private w: World, census?: Census, staffServices = false, fromSave = false) {
    this.restoringParked = !w.registry.registrations().next().done;
    if (census) {
      // Older saves can contain a temporary pickup waypoint (-1) as a home/work location.
      // Drop the interrupted trip before household parking and the resident indexes read it.
      for (const r of census.residents) {
        if (r.occupiedLot !== undefined && !w.map.hasLot(r.occupiedLot)) delete r.occupiedLot;
        if (r.walk && !w.map.hasLot(r.walk.lot)) delete r.walk;
      }
      const restoring = census.residents.some(r => r.walk || r.occupiedLot !== undefined);
      const counters = shopCounters(w, census, fromSave);
      if (staffServices) w.services = new ServiceRoster(w, census, fromSave);
      assignEmployers(census, census.residents);
      w.registry.setCensus(census);
      noteFirms(w.city, census.firms ?? []);
      if (WORLD.householdParking) this.parking = new HouseholdParking(w, census);
      this.residents = new ResidentPool(w, census, this.parking, counters);
      if (RULES.nightWork) w.nightWork = new NightWork(w, census, this.residents, RULES.nightWork);
      if (restoring) this.residents.beginRestore();
      if (w.services) w.services.pool = this.residents;
      if (w.city.camps?.length) this.camps = new CampLife(w, census, this.residents);
      this.kids = new KidLife(w, census);
    }
    const bays = w.city.parking.length;
    this.bayD2 = new Float64Array(bays);
    this.watched = new Uint8Array(bays);
    this.nextWatched = new Uint8Array(bays);
    this.bayStamp = new Uint32Array(bays);
    this.bayBare = new Uint8Array(bays);
    this.baySlot = w.city.parking.map((_, i) => 'parking:' + i);
    w.city.parking.forEach((s, i) => {
      const k = Math.floor(s.y / BUCKET) * 64 + Math.floor(s.x / BUCKET);
      let arr = this.spotBuckets.get(k);
      if (!arr) { arr = []; this.spotBuckets.set(k, arr); }
      arr.push(i);
    });
    this.buildFixed();
  }

  private buildFixed(): void {
    const w = this.w;
    for (const m of mooredBoats(w)) this.fixed.push({ ...m, veh: 0, readyAt: 0 });
    for (const m of yardVans(w)) this.fixed.push({ ...m, veh: 0, readyAt: 0 });
    // A clerk behind every walk-in counter (world/interiors.ts), kept like the services' guards.
    for (const i of w.city.interiors) {
      if (i.clerkArch && !this.residents?.hasCounter(i.place.lot)) this.guards.push({ lot:i.place.lot, duty:w.services?.posts.has(i.place.lot + '/desk') ? 'desk' : undefined, x: i.clerk.x, y: i.clerk.y, angle: i.clerk.angle, arch: pedIndex(i.clerkArch), ped: 0, readyAt: 0, indoor: true });
      for (const [n, g] of i.guards.entries()) this.guards.push({ lot:i.place.lot, duty:'interior-guard/' + n, x: g.spot.x, y: g.spot.y, angle: g.spot.angle, arch: pedIndex(g.arch), ped: 0, readyAt: 0, indoor: true, ...(g.pose ? { pose: g.pose } : {}) });
    }
    for (const place of w.city.services) {
      const spec = SERVICES[place.spec];
      const pad = place.pad ?? { x: place.x, y: place.y, angle: 0 };
      if (spec.verb === 'military') {
        const lot = w.city.lots[place.lot];
        const block = w.city.blocks[lot.block];
        const spots = block.lots.map((i) => w.city.lots[i]).filter((l) => l.use === 'pad' || l.use === 'parking')
          .map((l) => ({ x: (l.rect.x0 + l.rect.x1) / 2, y: (l.rect.y0 + l.rect.y1) / 2 }));
        let k = 0;
        for (const s of spec.spawns ?? []) {
          for (let n = 0; n < s.count; n++, k++) {
            const at = spots[k % spots.length] ?? pad;
            const off = Math.floor(k / Math.max(1, spots.length)) * 9 - 4;
            this.fixed.push({ x: at.x + off, y: at.y, angle: -Math.PI / 2, type: vehicleIndex(s.vehicle), veh: 0, readyAt: 0 });
          }
        }
        for (const g of spec.guards ?? []) {
          for (let n = 0; n < g.count; n++) {
            const at = spots[n % Math.max(1, spots.length)] ?? pad;
            this.guards.push({ lot:place.lot, duty:w.services ? 'guard/' + g.archetype + '/' + n : undefined, x: at.x + (n % 2 ? 10 : -10), y: at.y + 6, angle: n * 1.3, arch: pedIndex(g.archetype), ped: 0, readyAt: 0 });
          }
        }
        continue;
      }
      const rx = -Math.sin(pad.angle), ry = Math.cos(pad.angle);
      let k = 0;
      for (const s of spec.spawns ?? []) {
        for (let n = 0; n < s.count; n++, k++) {
          const off = (k - ((spec.spawns!.reduce((a, b) => a + b.count, 0) - 1) / 2)) * (flies(VEHICLES[vehicleIndex(s.vehicle)]) ? 14 : 4.5);
          this.fixed.push({ managed: !!w.services && ['police','hospital','fire'].includes(spec.verb), x: pad.x + rx * off, y: pad.y + ry * off, angle: pad.angle, type: vehicleIndex(s.vehicle), veh: 0, readyAt: 0 });
        }
      }
      for (const g of spec.guards ?? []) {
        for (let n = 0; n < g.count; n++) {
          this.guards.push({ lot:place.lot, duty:'guard/' + g.archetype + '/' + n, x: place.x + rx * (2 + n * 1.5), y: place.y + ry * (2 + n * 1.5), angle: pad.angle + Math.PI, arch: pedIndex(g.archetype), ped: 0, readyAt: 0 });
        }
      }
      // Its trades (ServiceSpec.staff): where its grounds say they work (a ranch's yard), else by the door.
      const work = (w.city.grounds ?? []).find((g) => g.place === place.id)?.work;
      let k2 = 0;
      for (const s of spec.staff ?? []) {
        const arch = PROFESSIONS.find((p) => p.id === s.profession)?.arch;
        for (let n = 0; arch && n < s.count; n++, k2++) {
          const at = work?.length ? work[k2 % work.length] : { x: place.x + rx * (2 + k2 * 1.5), y: place.y + ry * (2 + k2 * 1.5), angle: pad.angle + Math.PI };
          this.guards.push({ lot: place.lot, duty: staffDuty(s.profession, n), x: at.x, y: at.y, angle: at.angle, arch: pedIndex(arch), ped: 0, readyAt: 0 });
        }
      }
    }
    // A zoo's pens, each kept stocked with its animals (world/grounds.ts), spread down the ground
    // they roam (clear of the shelter and rocks round the back). A zoo that can be owned keeps its
    // own (game/zoo/zooStock.ts, to its book).
    for (const g of w.city.grounds ?? []) for (const pen of g.pens) {
      if (SERVICES[w.city.services[g.place]?.spec]?.zoo) break;
      const r = pen.roam, wide = r.x1 - r.x0 >= r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
      const leash = Math.hypot(r.x1 - r.x0, r.y1 - r.y0) + 1;
      for (let n = 0; n < pen.count; n++) {
        const off = (n - (pen.count - 1) / 2) * 6, side = n % 2 ? 3 : -3;
        this.fixed.push({ x: cx + (wide ? off : side), y: cy + (wide ? side : off), angle: n * 1.7, type: vehicleIndex(pen.animal), ranch: g.kind === 'ranch' ? g.place : undefined, veh: 0, readyAt: 0, leash });
      }
    }
    // A harbor market's buyers' vans, at their hours (last: the slots above keep their numbers), and
    // the harbor's people at their posts out in the open, on shift (world/harbourCrew.ts).
    for (const v of marketVans(w)) this.fixed.push({ ...v, veh: 0, readyAt: 0 });
    // Append after all existing posts to preserve the registry's saved slot numbers.
    for(const m of w.map.marinas){
      this.fixed.push({...marinaPoint(m,SLIPS[0],13.5),angle:Math.atan2(m.ny,m.nx),
        type:vehicleIndex('skiff'),marina:true,veh:0,readyAt:0});
    }
    for (const c of w.services?.airport ?? []) {
      const post = w.services!.posts.get(c.lot + '/' + c.duty)!;
      this.guards.push({ ...c, arch: pedIndex(post.arch), ped: 0, readyAt: 0 });
    }
    for (const c of harbourCrew(w.city)) {
      const arch = PROFESSIONS.find((p) => p.id === c.profession)?.arch;
      if (arch) this.guards.push({ lot: c.lot, duty: staffDuty(c.profession, c.n), x: c.x, y: c.y, angle: c.angle, arch: pedIndex(arch), ped: 0, readyAt: 0 });
    }
  }

  checkpoint(): void {
    for (const ped of this.w.peds.values()) this.residents?.checkpoint(ped);
  }

  update(dt: number): void {
    // The room combines up to three steps under load. Keep the limits then too.
    const sliced = dt <= 3 / TICK_HZ + 1e-6;
    const until = sliced ? aiNow() + 5 : Infinity;
    this.w.nightWork?.update();
    this.w.registry.advanceParking();
    this.timer -= dt;
    if (this.timer > 0) {
      // No movement runs between these jobs. Share one live observer set
      // instead of rebuilding it and sampling each driver's trail three times.
      let watch: Watch | undefined;
      if (this.w.registry.scanning) {
        this.w.traceStep?.('population', 'Continue vehicle registry');
        const eyes = watch = new Watch(this.w);
        this.w.registry.advanceScan((x, y) => eyes.wants(x, y, RULES.spawnRadius[1]) && !eyes.behind(x, y), sliced);
      }
      if (this.cleanup) {
        this.w.traceStep?.('population', 'Vehicle cleanup');
        this.despawn(watch ??= new Watch(this.w), sliced);
      }
      if (this.restoringParked) {
        this.w.traceStep?.('population', 'Restore parked vehicles');
        this.parked(watch ??= new Watch(this.w));
      }
      if (this.routinesDue) {
        this.routinesDue = false;
        this.routines(dt, true);
        return;
      }
      if (this.stationDue && !this.ambientQueue.length) {
        this.stationTraffic();
        return;
      }
      this.w.traceStep?.('population', 'Continue resident sweeps');
      this.residents?.continueSweeps(RESIDENT_SLICE_MS);
      this.w.traceStep?.('population', 'Household parking');
      this.residents?.updateHouseholdParking();
      // Never add a new search to an already expensive maintenance pass
      // if a spare turn remains. Keep every request and guarantee progress.
      const pending = this.ambientQueue.length * 2 + this.pedQueue.length + this.trafficRetries.length + Number(this.stationDue);
      if (pending && !this.refillDeferred && this.timer > (pending + 1) * dt && aiNow() >= until) {
        this.refillDeferred = true;
        return;
      }
      this.refillDeferred = false;
      if (this.ambientQueue.length) this.fillNext(true);
      else if (this.pedQueue.length) {
        const { id, left } = this.pedQueue.shift()!;
        this.fillPedestrians(id, left);
      } else if (this.trafficRetries.length) {
        const { id, left } = this.trafficRetries.shift()!;
        this.fillTraffic(id, left);
      }
      return;
    }
    this.timer = 0.5;
    const watch = new Watch(this.w);
    this.w.traceStep?.('population', 'Despawn');
    this.despawn(watch, sliced);
    this.w.traceStep?.('population', 'Vehicle registry');
    this.w.registry.update((x, y) => watch.wants(x, y, RULES.spawnRadius[1]) && !watch.behind(x, y), sliced);
    // The first person in a room also incurs all the district work. Only
    // defer when there is space in the pass for a turn per district.
    this.routinesDue = this.w.players.size > 0 && dt * (this.w.players.size + 1) < 0.5;
    if (!this.routinesDue) this.routines(dt);
    this.w.traceStep?.('population', 'Stream parked vehicles');
    this.parked(watch);
    this.w.traceStep?.('population', 'Fixed spawns');
    this.fixedSpawns();
  }

  private stationTraffic(): void {
    this.stationDue = false;
    this.w.traceStep?.('population', 'Station traffic');
    this.residents?.stationTraffic();
  }

  private routines(dt: number, split = false): void {
    this.w.traceStep?.('population', 'Resident routines');
    this.residents?.update(RESIDENT_SLICE_MS);
    this.w.traceStep?.('population', 'Resume walks');
    this.residents?.resumeWalks(RESIDENT_SLICE_MS);
    // Run station searches on their own turn after district traffic. A
    // switch to coarse steps must not starve a previously queued search.
    if (!this.stationDue && split && this.timer > (2 * this.w.players.size + 1) * dt) {
      this.stationDue = true;
    } else this.stationTraffic();
    this.w.traceStep?.('population', 'Camp life');
    this.camps?.update();
    this.w.traceStep?.('population', 'Kids');
    this.kids?.update();
    // Fill one district at a time instead of doing every player's spawn searches on
    // the registry/parking tick. Large time steps still complete a whole pass.
    // A new district pass recomputes every target, superseding unfinished requests.
    this.trafficRetries.length = 0;
    this.pedQueue.length = 0;
    this.ambientQueue = [...this.w.players.keys()];
    if (dt * this.ambientQueue.length >= 0.5 || (!split && this.ambientQueue.length === 1)) {
      while (this.ambientQueue.length) this.fillNext();
    }
    this.w.traceStep?.('population', 'Salvage crew');
    keepSalvage(this.w);
    this.w.traceStep?.('population', 'Rovers on their rounds');
    runRovers(this.w);
    this.w.traceStep?.('population', 'Player delivery orders');
    runOrders(this.w);
  }

  private fillNext(split = false): void {
    const id = this.ambientQueue.shift();
    if (id === undefined) return;
    // Keep traffic on its original cadence. If the half-second pass has
    // enough ticks, fill the sidewalks after all districts have traffic.
    if (split && this.timer > (this.ambientQueue.length * 2 + this.pedQueue.length + 1) / TICK_HZ) {
      this.pedQueue.push({ id, left: 3 });
    } else this.fillPedestrians(id, split ? 3 : undefined);
    this.fillTraffic(id, split ? 4 : undefined);
  }

  private fillPedestrians(id: number, attempts?: number): void {
    const pl = this.w.players.get(id);
    if (!pl) return;
    const p = this.w.peds.get(pl.pid);
    if (!p) return;
    const at = this.w.pedPos(p), pos = groundOf(at.x, at.y); // upstairs: the street below
    this.w.traceStep?.(pl.pid, 'Ambient pedestrians');
    const retry = this.ambientPeds(pos.x, pos.y, attempts);
    if (retry) this.pedQueue.push({ id, left: retry });
    // Services run once per district, even when sidewalk searches need another turn.
    if (attempts !== undefined && attempts < 3) return;
    this.w.traceStep?.(pl.pid, 'District services');
    // A zone's bums: the camps' people who're out, or (no camp within reach) people of nowhere.
    this.camps?.keep(pos.x, pos.y);
    this.w.traceStep?.(pl.pid, 'District children');
    this.kids?.keep(pos.x, pos.y);
    if (!this.camps?.reaches(pos.x, pos.y)) keepDrifters(this.w, pos.x, pos.y);
    this.w.traceStep?.(pl.pid, 'District rovers');
    keepRovers(this.w, pos.x, pos.y);
    keepUnit(this.w, pos.x, pos.y, pl);
  }

  private fillTraffic(id: number, attempts?: number): void {
    const pl = this.w.players.get(id);
    const p = pl && this.w.peds.get(pl.pid);
    if (!pl || !p) return;
    const at = this.w.pedPos(p), pos = groundOf(at.x, at.y);
    this.w.traceStep?.(pl.pid, attempts !== undefined && attempts < 4 ? 'Ambient traffic retry' : 'Ambient traffic');
    const car = p.vehicle ? this.w.vehicles.get(p.vehicle) : undefined;
    const retry = this.traffic(pos.x, pos.y, trafficAhead(pos, car?.body ?? p.body), attempts);
    if (retry) this.trafficRetries.push({ id, left: retry });
  }

  // Count the requested population only. Vehicle total and district count
  // come from the same pass, including drivers outside the district.
  private localWalkers(x: number, y: number): number {
    let count = 0;
    for (const p of this.w.peds.values()) {
      if (p.player || p.persistent || p.dead || p.vehicle || p.spec.rover) continue;
      const g = groundOf(p.body.x, p.body.y);
      if (dist2(x, y, g.x, g.y) < 170 ** 2) count++;
    }
    return count;
  }

  private trafficCounts(x: number, y: number, ahead?: Point): { local: number; total: number } {
    let local = 0, total = 0;
    for (const v of this.w.vehicles.values()) {
      if (!v.seats[0]) continue;
      total++;
      if (v.persistent && !v.crawl) continue;
      const g = groundOf(v.body.x, v.body.y);
      if (dist2(x, y, g.x, g.y) >= 180 ** 2 && (!ahead || dist2(ahead.x, ahead.y, g.x, g.y) >= 180 ** 2)) continue;
      const driver = this.w.peds.get(v.seats[0]);
      if (driver && !driver.player) local++;
    }
    return { local, total };
  }

  private ambientPeds(x: number, y: number, attempts?: number): number | undefined {
    const w = this.w;
    const zi = w.map.zoneAt(x, y);
    if (zi < 0) return;
    const z = ZONES[zi];
    const want = Math.min(RULES.pedCapPerPlayer, Math.max(4, z.pedDensity * 4.5));
    const have = this.localWalkers(x, y);
    const count = Math.min(attempts ?? 3, Math.ceil(want - have));
    const until = aiNow() + RESIDENT_SLICE_MS;
    for (let k = 0; k < count && roomToWalk(w); k++) {
      // Finish one group atomically, then yield expensive candidate searches.
      if (k && attempts !== undefined && aiNow() >= until) return count - k;
      const s = pedSpawn(w, x, y, RULES.spawnRadius[0], RULES.spawnRadius[1]);
      if (!s) continue;
      const arch = pedIndex(w.rng.weighted(pedPool(w.city, s.block.zone, turfDistrict(s.block))).id);
      const spec = PEDS[arch];
      if (w.services && emergencyBehaviour(spec.behaviour)) continue;
      const groupSize = spec.behaviour === 'gang' ? faction(spec.faction).street?.group ?? [2, 4] : null;
      const group = groupSize ? w.rng.int(groupSize[0], groupSize[1]) : 1;
      for (let g = 0; g < group; g++) {
        const resident = spec.behaviour === 'civilian' ? this.residents?.nearby(s.spot.x, s.spot.y) : undefined;
        if (this.residents && spec.behaviour === 'civilian' && !resident) continue;
        const p = spawnPed(w, resident?.archetype ? pedIndex(resident.archetype) : arch, s.spot.x + g * 0.9, s.spot.y + g * 0.6, s.spot.angle);
        if (resident) { this.residents!.bind(resident, p); planBusTrip(w, p); this.kids?.along(p); }
        this.initNpc(p, p.spec, s.spot, s.block.id);
      }
    }
  }

  private initNpc(p: Ped, spec: PedArchetype, spot: { x: number; y: number; angle: number }, block: number): void {
    const ai = p.ai!;
    ai.block = block;
    if (STANDERS.has(spec.behaviour) && this.w.rng.chance(faction(spec.faction).street?.standChance ?? 0.75)) {
      ai.post = { x: p.body.x, y: p.body.y, angle: spot.angle };
      setTask(p, 'stand');
    } else {
      setTask(p, 'wander');
      ai.corner = Math.floor(this.w.rng.next() * 4);
    }
  }

  private driverFor(vehicleType: number, zone: number, gang: string | null): number {
    const spec = VEHICLES[vehicleType];
    const rc = roleCrew(vehicleType);
    if (rc) return pedIndex(rc.driver);
    const z = ZONES[zone];
    if (gang && spec.roles.includes('gang')) return gangMember(gang);
    const civs = z.peds.filter((e) => PEDS[pedIndex(e.id)].behaviour === 'civilian');
    return civs.length ? pedIndex(this.w.rng.weighted(civs).id) : Math.max(0, pedWith('civilian'));
  }

  /** `ahead`: driving fast, the point down the road they're headed for (streamIn.ts): the traffic's
   *  made round there, out of their sight, and faster; counted with what's round them against the
   *  player's share, and passing through (nobody from round there on their way to park). */
  private traffic(x: number, y: number, ahead?: Point, attempts?: number): number | undefined {
    const w = this.w;
    const zi = w.map.zoneAt(x, y);
    if (zi < 0) return;
    const z = ZONES[zi];
    const want = Math.min(RULES.carCapPerPlayer, Math.max(4, z.trafficDensity * 18));
    const at = ahead ?? { x, y };
    const { local: have, total } = this.trafficCounts(x, y, ahead);
    let cars = total;
    const cap = Math.min(RULES.carCap, RULES.carCapPerPlayer * w.players.size);
    const count = Math.min(ahead ? 4 : 2, Math.ceil(want - have), attempts ?? Infinity);
    const until = attempts === undefined ? Infinity : aiNow() + 3;
    for (let k = 0; k < count && cars < cap; k++) {
      // Finish the current spawn atomically. Under load give the other
      // districts their turns before searching again at a fresh position.
      if (k && attempts !== undefined && aiNow() >= until) return count - k;
      const s = ahead ? laneSpawn(w, at.x, at.y, 0, RULES.spawnRadius[1], undefined, RULES.spawnRadius[0])
        : laneSpawn(w, x, y, RULES.spawnRadius[0] + 10, RULES.spawnRadius[1]);
      if (!s) continue;
      const sz = w.map.zoneAt(s.x, s.y);
      // An unzoned lane beyond the boundary must not inherit a farm traffic pool.
      if (sz < 0 && z.rural) continue;
      const zone = sz < 0 ? zi : sz;
      // On gang turf the gang's own rides cruise too, in the gang's colors.
      const gang = turfGang(w.city, w.map.turfDistrictAt(s.x, s.y));
      const ride = gang && faction(gang).street?.ride;
      const pool = gang ? [...ZONES[zone].traffic, ...(ride ? GANG_CARS.filter(c => c.id === ride) : GANG_CARS)] : ZONES[zone].traffic;
      let type = vehicleIndex(w.rng.weighted(pool).id);
      let sp = VEHICLES[type];
      if (w.services && (sp.roles.some(role => role === 'police' || role === 'military') ||
          (w.services.units.some(u => u.model === sp.id) && !(ZONES[zone].rural && roleCrew(type)?.firm)))) continue;
      const gangRide = gang && sp.roles.includes('gang');
      const driver = this.driverFor(type, zone, gang);
      // A snowmobile: a resident out riding while there's snow (systems/sledYards.ts).
      if (onSkis(sp)) {
        if (!ahead) {
          sledRider(w, this.residents, type, s, driver);
          cars = this.trafficCounts(x, y, ahead).total;
        }
        continue;
      }
      // (A crew's vehicle, a courier's truck, is the firm's: no resident takes it home.)
      const civil = !roleCrew(type) && PEDS[driver].behaviour === 'civilian';
      // A resident in their own car: what their household runs to (or their trade's), if they have one.
      let resident: Resident | undefined, own: string | null | undefined;
      if (civil && this.residents && !ahead) {
        // Rejected car choices don't change eligibility. Keep the same draws
        // and ordering without scanning the neighborhood up to three times.
        const candidates = this.residents.nearbyCandidates(s.x, s.y, r => !w.registry.owned('house:' + r.household)?.size);
        for (let tries = 0; candidates.length && tries < 3; tries++) {
          resident = w.rng.pick(candidates);
          own = this.residents.householdCar(resident, w.rng, parkable);
          if (own !== null) break; // undefined: any of the zone's cars will do
          resident = undefined;
        }
      }
      if (this.residents && civil && !resident && !ahead) continue;
      if (own && sp.movement === 'wheels') { type = vehicleIndex(own); sp = VEHICLES[type]; }
      const v = spawnVehicle(w, type, s.x, s.y, s.angle, gangRide ? gangCarColor(gang) ?? -1 : -1,
        { owner: resident && 'house:' + resident.household, publicService: roleCrew(type)?.firm });
      v.body.vx = Math.cos(s.angle) * 8; v.body.vy = Math.sin(s.angle) * 8;
      const d = spawnPed(w, resident?.archetype ? pedIndex(resident.archetype) : driver, s.x, s.y, s.angle);
      if (resident) {
        this.residents!.bind(resident, d);
        if (this.parking && resident.job && w.registry.get(v)) {
          this.parking.assignDriver(resident, v.vin);
        }
      }
      v.authorizedDriver = d.id;
      seatPed(w, d, v, 0);
      cars++;
      setTask(d, 'drive');
      const rc = roleCrew(type);
      if (rc?.partner && v.seats.length > 1 && w.rng.chance(rc.partnerChance ?? 1)) {
        const partner = spawnPed(w, pedIndex(rc.partner), s.x, s.y);
        seatPed(w, partner, v, 1);
        setTask(partner, 'none');
        partner.ai!.crew = rc.crew ? v.id : 0;
      }
      d.ai!.crew = rc?.crew ? v.id : 0;
    }
  }

  /** Parked cars round every player and ahead of a fast one getting somewhere (out to `preload`),
   *  and down the street where they can see (out to LOAD_IN), kept to the despawn ring, or `retain`
   *  while seen and for HOLD_S after; not behind a fast driver (streamIn.ts). */
  private parked(watch: Watch): void {
    const w = this.w;
    // Bucket membership is only a broad phase. Use actual ground distance to
    // every observer to decide preload priority and when to release a vehicle.
    const preload = RULES.spawnRadius[1], retain = Math.max(RULES.despawnRadius, LET_GO);
    const centers: Point[] = [...watch.ahead].filter(([pid]) => watch.leading.has(pid)).map(([, a]) => a);
    for (const pl of w.players.values()) {
      const p = w.peds.get(pl.pid);
      if (p) { const at = w.pedPos(p); centers.push(groundOf(at.x, at.y)); }
    }
    const pass = ++this.pass, stamp = this.bayStamp, d2 = this.bayD2, nearby = this.nearbyBays;
    nearby.length = 0;
    for (const pos of centers) {
      const i0 = Math.floor((pos.x - retain) / BUCKET), i1 = Math.floor((pos.x + retain) / BUCKET);
      const j0 = Math.floor((pos.y - retain) / BUCKET), j1 = Math.floor((pos.y + retain) / BUCKET);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        for (const si of this.spotBuckets.get(j * 64 + i) ?? []) {
          const bay = w.city.parking[si], d = dist2(pos.x, pos.y, bay.x, bay.y);
          if (d > retain ** 2) continue;
          if (stamp[si] !== pass) { stamp[si] = pass; d2[si] = d; nearby.push(si); }
          else if (d < d2[si]) d2[si] = d;
        }
      }
    }
    // Compact in place after all observers have contributed. Keep original
    // encounter order for equal distances, even when a later player is nearer.
    let count = 0;
    for (const si of nearby) if (d2[si] <= LOAD_IN ** 2) nearby[count++] = si;
    nearby.length = count;
    const distanceOf = (si: number) => (stamp[si] === pass ? d2[si] : undefined);
    const release = (si: number, vid: number) => {
      this.spotState.delete(si);
      this.seenAt.delete(si);
      const v = w.vehicles.get(vid);
      if (v && v.spot === si && !v.seats.some(Boolean) && !v.persistent && !v.owner) removeVehicle(w, v, true);
    };
    const fringe: [number, number][] = [];
    // Seen down the street, or within HOLD_S of being seen or within the despawn ring (streamIn.ts).
    const kept = (si: number, x: number, y: number) => {
      if (watch.seen(x, y, LET_GO)) { this.seenAt.set(si, w.time); return true; }
      return w.time - (this.seenAt.get(si) ?? -Infinity) < HOLD_S;
    };
    for (const [si, vid] of this.spotState) {
      const d = distanceOf(si), bay = w.city.parking[si];
      if (vid && d !== undefined && d <= RULES.despawnRadius ** 2) this.seenAt.set(si, w.time);
      // A car in it: past the despawn ring only while a player sees it down the street (or saw it
      // a moment ago); behind a fast driver, out of sight, sooner (streamIn.ts). (One rolled empty
      // has nothing to see.)
      if (d === undefined || (vid && (watch.behind(bay.x, bay.y) || (d > RULES.despawnRadius ** 2 && !kept(si, bay.x, bay.y))))) release(si, vid);
      else if (vid && d > preload ** 2) {
        const v = w.vehicles.get(vid);
        if (v?.spot === si && !v.seats.some(Boolean) && !v.persistent && !v.owner) fringe.push([si, vid]);
      }
    }
    fringe.sort(([a], [b]) => d2[a] - d2[b]);
    const roomForCar = () => {
      while (w.vehicles.size >= RULES.vehicleCap && fringe.length) release(...fringe.pop()!);
      return w.vehicles.size < RULES.vehicleCap;
    };
    let restored = 0;
    nearby.sort((a, b) => d2[a] - d2[b]);
    // A bay already in range last time that fills now (someone's just parked there, out of town, or
    // it's come into view round a corner or through a gap) waits till nobody's looking; one just
    // come in range (or on loading) fills at once.
    const was = this.watched, inView = (si: number) => !this.restoringParked && was[si] && inSight(w, w.city.parking[si].x, w.city.parking[si].y);
    // Swap buffers even on partial restore passes. Only mark visited bays.
    this.watched = this.nextWatched;
    this.nextWatched = was;
    this.watched.fill(0);
    for (const si of nearby) {
      const s = w.city.parking[si];
      this.watched[si] = 1;
      const far = d2[si] > preload ** 2;
      if (far && this.spotState.has(si)) continue;
      const slot = this.baySlot[si];
      const saved = w.registry.atSlot(slot);
      if (saved && saved.slot !== slot) continue; // Secondary space of a large vehicle.
      // Nothing to make here, seen or not: decided without looking (and once).
      if (!saved && (s.garage || this.spotState.has(si) || this.bare(si))) continue;
      // Past the preload ring, only what a player can see down the street; never behind a fast
      // driver (streamIn.ts).
      if ((far && !watch.seen(s.x, s.y)) || watch.behind(s.x, s.y)) continue;
      if (saved) {
        const spec = VEHICLES[vehicleIndex(saved.model)];
        const live = w.registry.liveVehicle(saved.vin);
        if (!live && inView(si)) continue;
        if (!live) {
          // At a full fleet with nothing to unload, checking every parked
          // registration against every live vehicle cannot open a slot.
          if (w.vehicles.size >= RULES.vehicleCap && !fringe.length) continue;
          if (!parkingFits(w, spec, { ...saved.at, angle: saved.angle }) || !roomForCar()) continue;
        }
        const v = live ?? w.registry.show(saved);
        v.spot = si;
        this.spotState.set(si, v.id);
        // A restored district can contain hundreds of parked cars. Stream the
        // closest first and reconsider observer positions at the next tick.
        if (!live && this.restoringParked && ++restored >= 16) return;
        continue;
      }
      if (w.nearestPlayerDist2(s.x, s.y) < 70 * 70) continue; // don't pop in view
      let occupied = false;
      w.vehiclesNear(s.x, s.y, 3, () => { occupied = true; });
      if (occupied) continue;
      const z = ZONES[s.zone < 0 ? 0 : s.zone];
      if (inView(si)) continue;
      if (!roomForCar()) continue;
      const type = vehicleIndex(w.rng.weighted(z.parked).id);
      if (s.lot === undefined && restrictedCurb(w.map, s.x, s.y, VEHICLES[type].length)) continue;
      const pose = w.registry.availableParking(VEHICLES[type],si);
      if (!pose || !parkingFits(w,VEHICLES[type],pose)) continue;
      const gang = turfGang(w.city, w.map.turfDistrictAt(s.x, s.y));
      const tint = gang && VEHICLES[type].roles.includes('gang') ? gangCarColor(gang) ?? -1 : -1;
      const v = spawnVehicle(w, type, pose.x, pose.y, pose.angle, tint, { slot });
      v.spot = si;
      this.spotState.set(si, v.id);
    }
    this.restoringParked = false;
  }

  /** Nothing's ever made in this bay unless a car's registered there: an impound's, a household's
   *  (only dealers' bays fill at random then), or one whose roll came up empty (the same every time,
   *  so a car doesn't build up in every bay as players come back to a block). Worked out once. */
  private bare(si: number): boolean {
    if (!this.bayBare[si]) {
      const w = this.w, s = w.city.parking[si];
      const z = ZONES[s.zone < 0 ? 0 : s.zone];
      const chance = s.lot !== undefined ? 0.3 : z.parkedDensity * 0.16;
      const none = !!impoundAt(w.city, s.lot) || (!!this.parking && !w.registry.dealerAt(s.x, s.y))
        || !new Rng(w.seed ^ Math.imul(si + 1, 0x85ebca6b)).chance(chance);
      this.bayBare[si] = none ? 1 : 2;
    }
    return this.bayBare[si] === 1;
  }

  private fixedSpawns(): void {
    const w = this.w, hour = (w.gameMinutes / 60) % 24;
    const night = hour >= 20 || hour < 6;
    for (const [index, f] of this.fixed.entries()) {
      if (f.managed) continue; // The station fleet supplies this vehicle. Keep legacy slot numbering.
      const slot = 'fixed:' + index;
      const near = w.nearestPlayerDist2(f.x, f.y);
      let v = f.veh ? w.vehicles.get(f.veh) : undefined;
      // A paddock slot supplies one horse, either indoors or outside. Return the
      // same animal at dawn or when a player claims its overnight stall.
      if (f.boarded) {
        const { horse, stall } = f.boarded;
        if (stall.overnight === horse) {
          if (night) continue;
          delete stall.row;
          delete stall.overnight;
        }
        delete f.boarded;
        if (near < LOAD_IN ** 2) {
          v = horse;
          w.vehicles.set(v.id, v);
          f.veh = v.id;
        }
      }
      if (v && dist2(v.body.x, v.body.y, f.x, f.y) > (f.leash ?? 15) ** 2) {
        w.registry.leaveSlot(v);
        f.veh = 0; f.readyAt = w.time + 150; v.spot = -1;
        continue;
      }
      if (night && f.ranch !== undefined && near < LOAD_IN ** 2 && w.time >= f.readyAt &&
          w.stables.barns.get(f.ranch)?.stalls.some(s => !s.row)) {
        // Never take a horse a player has ridden, called or led out of its paddock.
        if (!v) {
          v = spawnVehicle(w, f.type, f.x, f.y, f.angle);
          v.spot = -2;
          f.veh = v.id;
        }
        if (!v.owner && !v.persistent && !v.wrecked && !v.ledBy && !v.calledBy && !v.seats.some(Boolean) && !w.registry.get(v)) {
          const stall = w.stables.overnight(f.ranch, v);
          if (stall) {
            f.boarded = { horse: v, stall };
            w.vehicles.delete(v.id);
            f.veh = 0;
            continue;
          }
        }
      }
      if (!v) f.veh = 0;
      if (v && near > 300 * 300 && !v.seats.some((s) => s)) { removeVehicle(w, v, true); f.veh = 0; continue; }
      // Out of its hours (or away: a road crew's truck out on the streets), none comes, and one there
      // goes once nobody's by; so does one of last season's kind (a sweeper when it's plows).
      const type = f.typeOf?.() ?? f.type;
      if ((f.hours && !inHours(hour, f.hours)) || (f.home && !f.home())) {
        if (v && near > 60 * 60 && !v.seats.some((s) => s)) { removeVehicle(w, v, true); f.veh = 0; }
        continue;
      }
      if (v && VEHICLES[type] !== v.spec && near > 60 * 60 && !v.seats.some((s) => s)) { removeVehicle(w, v, true); f.veh = 0; continue; }
      // Made out past what's sent, so a player down the street doesn't watch it appear (streamIn.ts).
      const saved = !f.veh && w.registry.atSlot(slot);
      if (saved && near < LOAD_IN * LOAD_IN) {
        const restored = w.registry.show(saved);
        restored.spot = -2;
        f.veh = restored.id;
        continue;
      }
      if (!f.veh && near < LOAD_IN * LOAD_IN && near > 60 * 60 && w.time >= f.readyAt) {
        let blocked = false;
        w.vehiclesNear(f.x, f.y, f.clear ?? 5, () => { blocked = true; });
        if (blocked) continue;
        const nv = spawnVehicle(w, type, f.x, f.y, f.angle, -1, { slot });
        if(f.marina)nv.tie={x:f.x,y:f.y,angle:f.angle};
        nv.spot = -2;
        f.veh = nv.id;
      }
    }
    for (const g of this.guards) {
      const near = w.nearestPlayerDist2(g.x, g.y);
      const p = g.ped ? w.peds.get(g.ped) : undefined;
      const post = g.duty && w.services?.posts.get(g.lot + '/' + g.duty);
      if (post && p && !p.dead && w.services!.current(post) !== p.resident && p.ai?.task === 'stand') {
        w.services!.release(p); g.ped = 0; continue;
      }
      if (p?.dead) {
        // Keep the post assigned while medics can bring its occupant back.
        g.readyAt = w.time + Math.max(0, 120 - p.deadT);
        if (p.deadT < 120 && near <= 300 * 300) continue;
        vacatePost(w, p);
        g.ped = 0;
      }
      if (!p) g.ped = 0;
      if (p && near > 300 * 300 && !npcObserved(w, p.body.x, p.body.y)) { removePed(w, p); g.ped = 0; continue; }
      if (!g.ped && near < 220 * 220 && (post || g.indoor || near > 60 * 60) && w.time >= g.readyAt) {
        // A visitor on the exact post could push a new screener through a lane divider.
        if (near < 1 && post && post.key.startsWith('airport/')) continue;
        const np = post ? w.services!.take(post, g.x, g.y) : spawnPed(w, g.arch, g.x, g.y, g.angle);
        if (!np) continue;
        np.persistent = true;
        np.ai!.post = { x: g.x, y: g.y, angle: g.angle, ...(g.pose ? { pose: g.pose } : {}) };
        setTask(np, 'stand');
        g.ped = np.id;
      }
    }
  }

  private despawn(watch: Watch, sliced: boolean): void {
    const w = this.w;
    // Snapshot IDs only. Recheck live positions, passengers, observers and
    // ownership on the tick that actually removes each entity.
    const sweep = this.cleanup ??= { cars: [...w.vehicles.keys()], people: [...w.peds.keys()], car: 0, person: 0 };
    let remaining = sliced ? 64 : Infinity;
    const until = sliced ? aiNow() + 1.5 : Infinity;
    const yieldNow = () => remaining-- <= 0 || (sliced && remaining % 8 === 0 && aiNow() >= until);
    const far2 = RULES.despawnRadius * RULES.despawnRadius;
    // Past the despawn radius (of the players, and the point ahead of a fast one), cleared once no
    // player can see it down the street (at eye level a straight road shows a long way,
    // systems/sightLines.ts), and past what's sent at all, anyway. One standing there was made as
    // far out as LOAD_IN where it's seen, so it's kept a little further (streamIn.ts). One a fast
    // driver's left behind, out of sight, goes sooner: the road ahead is filled instead.
    const gone = (v: { body: { x: number; y: number }; seats: number[] }) => watch.behind(v.body.x, v.body.y) ||
      (watch.near2(v.body.x, v.body.y) > far2 && !watch.seen(v.body.x, v.body.y, v.seats[0] ? SIGHT : LET_GO));
    while (sweep.car < sweep.cars.length) {
      if (yieldNow()) return;
      const v = w.vehicles.get(sweep.cars[sweep.car++]);
      if (!v) continue;
      // Parked bays and fixed posts have their own streaming passes.
      if ((v.spot >= 0 || v.spot === -2) && !(v.wrecked && v.wreckT > 25)) continue;
      if (v.owner || v.persistent || v.raceReserved) continue;
      if (v.seats.some((s) => s && w.peds.get(s)?.player)) continue;
      const near = w.nearestPlayerDist2(v.body.x, v.body.y);
      if (v.seats.some(Boolean) && npcObserved(w, v.body.x, v.body.y, near)) continue;
      // (Down a street a player sees, it stays: it'd come straight back, streamIn.ts.)
      const unseen = () => near > RULES.spawnRadius[1] ** 2 && !watch.seen(v.body.x, v.body.y, LET_GO);
      // Keep the wreck visible until all observers have left the area.
      const wreckGone = v.wrecked && v.wreckT > 25 && unseen();
      // Abandoned or hopelessly stuck cars on the street clear once nobody's looking.
      const stalled = !wreckGone && v.spot < 0 && v.spot !== -2 && v.idleT > 25 && unseen();
      if (wreckGone || stalled || (v.spot < 0 && v.spot !== -2 && gone(v))) removeVehicle(w, v, true, sliced);
    }
    w.traceStep?.('population', 'Pedestrian cleanup');
    const approaching = approachingBusStops(w);
    while (sweep.person < sweep.people.length) {
      if (yieldNow()) return;
      const p = w.peds.get(sweep.people[sweep.person++]);
      if (!p) continue;
      if (p.player || p.persistent || p.vehicle) continue;
      if (!p.dead && p.collectingVin) {
        const pickup = w.registry.find(p.collectingVin);
        if (pickup && (pickup.impoundBay !== undefined || (p.commute?.urgentPickup && pickup.recoveryMate))) continue;
      }
      const near = w.nearestPlayerDist2(p.body.x, p.body.y);
      const waitingForBus = !p.dead && p.ai?.task === 'wander' && p.busTrip && approaching.has(p.busTrip.from);
      if (!waitingForBus && !npcObserved(w, p.body.x, p.body.y, near)) {
        this.residents?.checkpoint(p);
        removePed(w, p);
      }
    }
    this.cleanup = undefined;
  }
}
