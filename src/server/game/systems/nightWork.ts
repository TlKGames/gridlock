// A supplemental night roster. Never replace the resident's employer or side job.
import { GANGS, PEDS, RULES, WANTED, ZONES, pedIndex, pedWith } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import { Rng } from '../../../shared/rng';
import { gangMember, turfDistrict, turfGang } from '../../../shared/world/gangTurf';
import { setTask } from '../ai/tasks';
import { homeless } from '../campCensus';
import type { Census, Resident } from '../census';
import type { Ped, Player, Vehicle } from '../entities';
import { ADULT, RETIRE } from '../families';
import { freeSeat, removePed, seatPed, spawnPed, unseatPed } from '../factory';
import { feel } from '../feelings';
import type { ResidentPool } from '../residentPool';
import type { World } from '../world';
import { sidewalkPoint, type Spot } from './spawnPoints';
import { npcObserved } from './streamIn';
import { addHeat } from './wanted';

type Rules = NonNullable<typeof RULES.nightWork>;
type Ride = { driver: Ped; car: Vehicle; until: number; still?: number };
interface Corner extends Spot {
  block: number;
  gang?: string;
  resident?: Resident;
  worker?: Ped;
  minder?: Ped;
  ride?: Ride;
}

const distance = (a: Pick<Spot, 'x' | 'y'>, b: Pick<Spot, 'x' | 'y'>) => Math.hypot(a.x - b.x, a.y - b.y);
const stopped = (v: Vehicle) => Math.hypot(v.body.vx, v.body.vy) < 0.5;

export function eligibleForNight(r: Resident, rules: Rules): boolean {
  if (!r.identity || r.age === undefined || !(r.age >= ADULT && r.age < RETIRE) || r.deceased || r.moved ||
      r.side || r.job?.role || homeless(r)) return false;
  if (!r.job) return true;
  // Reserve the commute and at least one hour on either side of the overnight shift.
  return r.job.start - (r.job.travelMinutes ?? 0) >= rules.end + 60 &&
    r.job.start + r.job.duration <= rules.start - 60;
}

export class NightWork {
  readonly corners: Corner[] = [];
  private offers = new WeakMap<Player, { worker: Ped; car: Vehicle; at: number }>();
  private next = 0;
  private replacements: Resident[] = [];
  private night?: number;

  constructor(private w: World, census: Census, private pool: ResidentPool, private rules: Rules) {
    const rng = new Rng(w.seed ^ 0x4e495445);
    const counts = new Map<number, number>();
    for (const b of rng.shuffle([...w.city.blocks])) {
      const d = turfDistrict(b), count = counts.get(d) ?? 0;
      if (d < 0 || count >= rules.perDistrict || b.square !== undefined || !rules.zones.includes(ZONES[b.zone].id)) continue;
      // A sidewalk can face a rail corridor or a gap in the road. Require a clear
      // route to a drivable curb, without moving other districts when retrying.
      const retries = new Rng(w.seed ^ Math.imul(b.id, 0x7117));
      let spot: Spot | undefined;
      for (let attempt = 0; attempt < 6; attempt++) {
        const s = sidewalkPoint(w, b, attempt ? retries : rng);
        const { seg, d, t } = w.map.nearestSegment(s.x, s.y);
        if (seg.alley || seg.bridge || d > seg.width / 2 + 2 || w.map.isWater(s.x, s.y) ||
            w.statics.resolveCircle({ ...s }, 0.4)) continue;
        const x = seg.x0 + (seg.axis === 'h' ? t : 0), y = seg.y0 + (seg.axis === 'v' ? t : 0);
        if (!w.statics.raycast(s.x, s.y, x, y, 1)) { spot = s; break; }
      }
      if (!spot) continue;
      const owner = turfGang(w.city, d);
      const gang = owner && GANGS.includes(owner) && rng.chance(rules.affiliated) ? owner : undefined;
      this.corners.push({ ...spot, block: b.id, gang });
      counts.set(d, count + 1);
    }
    const byBlock = new Map(this.corners.map(c => [c.block, c]));
    const candidates = this.replacements;
    for (const r of census.residents) {
      const post = r.nightPost === undefined ? undefined : byBlock.get(r.nightPost);
      if (r.nightPost !== undefined && (!post || post.resident || !eligibleForNight(r, rules))) delete r.nightPost;
      if (post && r.nightPost !== undefined) post.resident = r;
      else if (eligibleForNight(r, rules)) candidates.push(r);
    }
    rng.shuffle(candidates);
    for (const c of this.corners) {
      c.resident ??= candidates.pop();
      if (c.resident) c.resident.nightPost = c.block;
    }
  }

  private shift() {
    const { gameMinutes: minute, gameDay: day } = this.w;
    return minute >= this.rules.start ? day : minute < this.rules.end ? day - 1 : undefined;
  }

  // An unloaded worker is at the corner, unavailable to other ambient spawn requests.
  reserved(r: Resident): boolean {
    const night = this.shift();
    return night !== undefined && night !== r.nightDone && r.nightPost !== undefined &&
      !r.pickupVin && r.ward === undefined && eligibleForNight(r, this.rules);
  }

  update(): void {
    const w = this.w, night = this.shift();
    if (night === this.night && (night === undefined || w.time < this.next)) return;
    this.next = w.time + 0.25;
    for (const c of this.corners) {
      if (night !== undefined && this.night !== night && (!c.resident || !eligibleForNight(c.resident, this.rules))) {
        if (c.worker) this.release(c);
        if (c.resident) delete c.resident.nightPost;
        delete c.resident;
        // Only vacancies draw from the existing applicant list. No nightly census scan.
        while (this.replacements.length) {
          const r = this.replacements.pop()!;
          if (!eligibleForNight(r, this.rules)) continue;
          r.nightPost = c.block;
          c.resident = r;
          break;
        }
      }
      const r = c.resident;
      if (c.worker && (this.night !== night || !w.peds.has(c.worker.id) || c.worker.dead ||
          c.worker.down > 0 || !r || !eligibleForNight(r, this.rules) || r.ward !== undefined || r.pickupVin)) {
        this.release(c);
      }
      if (night === undefined || !r || !this.reserved(r)) continue;
      if (c.ride) { this.trip(c); continue; }
      if (c.worker) {
        if (!npcObserved(w, c.worker.body.x, c.worker.body.y) && !npcObserved(w, c.x, c.y)) this.release(c, true);
        continue;
      }
      if (w.nearestPlayerDist2(c.x, c.y) > RULES.spawnRadius[1] ** 2 || w.peds.size >= RULES.pedCap ||
          r.walk || r.ward !== undefined || r.pickupVin || this.pool.live(r)) continue;
      const p = c.worker = spawnPed(w, pedIndex(this.rules.arch), c.x, c.y, c.angle);
      p.duty = 'nightCorner';
      p.persistent = true;
      this.pool.bind(r, p);
      p.ai!.post = { x: c.x, y: c.y, angle: c.angle };
      setTask(p, 'stand');
      if (c.gang && w.peds.size < RULES.pedCap) {
        const x = c.x - 3 * Math.sin(c.angle), y = c.y + 3 * Math.cos(c.angle);
        if (w.map.blockAt(x, y)?.id !== c.block || w.statics.resolveCircle({ x, y }, 0.4)) continue;
        const m = c.minder = spawnPed(w, gangMember(c.gang), x, y, c.angle);
        m.ai!.post = { x, y, angle: c.angle, doing: 'Watching the corner' };
        m.persistent = true;
        setTask(m, 'stand');
      }
    }
    this.night = night;
  }

  hurt(victim: Ped, attacker: Ped): void {
    const c = this.corners.find(c => c.worker === victim);
    if (!c) return;
    const m = c.minder;
    if (m && this.w.peds.has(m.id) && !m.dead && m.ai && distance(m.body, victim.body) < 30) setTask(m, 'attack', attacker.id);
    this.release(c);
  }

  // Only a second, separate honk after seeing the price can start an encounter.
  horn(pl: Player, driver: Ped, car: Vehicle): void {
    const w = this.w, night = this.shift();
    if (night === undefined || night !== this.night || pl.mode === Mode.Dead || pl.mode === Mode.Busted || pl.down || pl.gone ||
        !stopped(car) || driver.dead || driver.down > 0 || car.wrecked || car.burning >= 0 || car.towedBy ||
        driver.vehicle !== car.id || car.seats[0] !== driver.id || driver.player !== pl ||
        car.spec.movement !== 'wheels' || car.spec.length > 6 || car.seats.slice(1).some(Boolean) ||
        freeSeat(car, 1) < 0 || pl.wanted || pl.mission || pl.storyRun) return;
    const c = this.corners.find(c => c.worker?.ai?.task === 'stand' && !c.ride &&
      Math.abs(c.worker.body.alt - car.body.alt) < 1 && distance(c.worker.body, car.body) <= 7 && !w.statics.raycast(c.worker.body.x, c.worker.body.y, car.body.x, car.body.y, 1));
    const p = c?.worker, r = c?.resident;
    if (!c || !p || !r || p.dead || p.down > 0 || p.vehicle || this.pool.live(r) !== p ||
        !eligibleForNight(r, this.rules) || (r.feelings?.[pl.ownerKey] ?? 0) < 0) return;
    const offer = this.offers.get(pl), cost = this.rules.price;
    if (!offer || offer.worker !== p || offer.car !== car || w.time - offer.at > 8) {
      this.offers.set(pl, { worker: p, car, at: w.time });
      w.notify('info', '$' + cost + ' cash. Honk again within 8 seconds to accept.', pl);
      return;
    }
    if (w.time - offer.at < 0.5) return;
    this.offers.delete(pl);
    if (pl.cash < cost) { w.notify('warn', 'Not enough cash.', pl); return; }
    // One local vice detail per selected corner and night, even across midnight and reloads.
    if (new Rng(w.seed ^ Math.imul(night, 7919) ^ Math.imul(c.block, 65537)).chance(this.rules.sting)) {
      addHeat(pl, WANTED[0].heat);
      pl.seenT = 0;
      w.notify('warn', 'Vice sting! An undercover officer caught you.', pl);
      this.release(c);
      return;
    }
    c.ride = { driver, car, until: w.time + 90 };
    seatPed(w, p, car, freeSeat(car, 1));
    w.notify('info', 'Drive away and park off the road, away from other people. Stay still for 3 seconds.', pl);
  }

  private trip(c: Corner): void {
    const w = this.w, ride = c.ride!, { driver, car } = ride, pl = driver.player, p = c.worker!;
    if (!pl || pl.mode === Mode.Dead || pl.mode === Mode.Busted || pl.down || pl.gone || w.players.get(pl.id) !== pl || w.peds.get(pl.pid) !== driver ||
        driver.vehicle !== car.id || driver.dead || driver.down > 0 ||
        w.vehicles.get(car.id) !== car || car.wrecked || car.burning >= 0 || car.towedBy || car.seats[0] !== driver.id || p.vehicle !== car.id ||
        car.seats[p.seat] !== p.id || car.seats.some(id => id && id !== driver.id && id !== p.id) ||
        pl.wanted || pl.mission || pl.storyRun || w.time >= ride.until || pl.cash < this.rules.price) {
      this.release(c);
      return;
    }
    const { x, y } = car.body;
    let quiet = stopped(car) && distance(car.body, c) >= 25 && !w.map.onRoad(x, y) && !w.map.isWater(x, y);
    if (quiet) w.pedsNear(x, y, 12, o => { if (o !== p && o !== driver && !o.dead) quiet = false; });
    // Seated bystanders are in the vehicle index, never in the pedestrian hash.
    if (quiet) w.vehiclesNear(x, y, 12, v => { if (v !== car && v.seats.some(Boolean)) quiet = false; });
    if (!quiet) { delete ride.still; return; }
    ride.still ??= w.time;
    if (w.time - ride.still < 3) return;
    pl.cash -= this.rules.price;
    p.cash += this.rules.price;
    driver.hp = Math.min(driver.spec.hp, driver.hp + this.rules.recovery);
    feel(c.resident!, pl.ownerKey, 5);
    this.release(c);
    pl.send({ t: 'nightFade' });
    w.notify('money', '-$' + this.rules.price + ' · Night out', pl);
  }

  private release(c: Corner, unload = false): void {
    const w = this.w, p = c.worker!, m = c.minder;
    delete c.worker; delete c.minder; delete c.ride;
    if (m) {
      m.persistent = false;
      if (m.ai) m.ai.post = null;
      if (unload && !npcObserved(w, m.body.x, m.body.y)) removePed(w, m);
      else if (m.ai?.task === 'stand') setTask(m, 'wander');
    }
    if (!unload && c.resident) c.resident.nightDone = this.night;
    if (!w.peds.has(p.id)) return;
    if (p.vehicle) unseatPed(w, p, true);
    delete p.duty;
    p.persistent = false;
    if (p.ai) p.ai.post = null;
    if (unload) { this.pool.unload(p); return; }
    if (p.dead) return;
    // Keep the same body in view. Normal resident planning resumes on the next pool update.
    const arch = p.resident?.archetype;
    p.arch = arch && PEDS[pedIndex(arch)]?.behaviour === 'civilian' ? pedIndex(arch) : pedWith('civilian');
    p.spec = PEDS[p.arch];
    p.faction = p.spec.faction;
    if (p.ai?.task === 'stand') setTask(p, 'wander');
  }
}
