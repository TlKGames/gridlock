// An airport's ground crew around its stands (systems/airliners.ts tells it when an airliner parks and
// pushes back). Each stand keeps a pushback tug and a baggage tractor parked to its side; the fuel
// farm keeps a fuel truck in each bay. When an airliner's on stand the baggage tractor goes to its hold,
// a fuel truck comes out from the farm to its wing, fills it and goes back, and its passengers come out
// of the terminal's front doors into town; at the end the tug hooks onto its nose and pushes it back.
// A parked flight can offer its tractor and bowser to players. One controller at a
// time drives each vehicle. When the loan ends the same rig resumes crew service.
import { PEDS, VEHICLES, ZONES, vehicleIndex } from '../../../shared/packs';
import type { AirTraffic } from '../../../shared/packs/types';
import type { Airport, Stand } from '../../../shared/world/airportLots';
import type { Spot } from '../../../shared/world/interiors';
import { setTask } from '../ai/tasks';
import { spawnPed, spawnVehicle } from '../factory';
import type { World } from '../world';
import { handBack, type RampJob, workRamp } from './rampJobs';
import { type Frame, Path, type Pt } from './airlinerRoutes';

/** Crew vehicles' speed (m/s) and how fast they turn to face their spot once there (rad/s). */
const SPEED = 6, TURN = 1.2;
/** After an airliner parks (s): the baggage tractor goes, the fuel truck, the passengers come out. */
const BAGS_AT = 5, FUEL_AT = 15, OFF_AT = 25;
/** How long the fuel truck's at the wing (s); between passengers coming out (s). */
const FUELLING = 40, EACH_OFF = 2.2;
/** Nobody within this (m) of a crew vehicle's spot: a lost one's replaced there unseen. */
const UNSEEN = 160;

interface Car { job?: RampJob; expedited?: boolean; type: number; vid: number; home: Spot; route: Path | null; s: number; face: number }
interface StandCrew {
  tug: Car; bags: Car; stand: Stand;
  /** The airliner on stand: its middle, heading and length (null: none). */
  plane: { c: Pt; h: number; len: number } | null;
  closing: boolean; parkedAt: number; bagsOut: boolean; bowser: Car | null; fuelDone: number; off: number; nextOff: number;
}

/** Where things go around an airliner on stand, from its middle (m forward, m to its right): the
 *  baggage tractor at the aft hold; the fuel truck ahead of the wing, coming around past the wingtip. */
const HOLD = [-7, 3.6], WING = [9, 11.5], TIP = 19;

const right = (h: number): Pt => ({ x: -Math.sin(h), y: Math.cos(h) });
const at = (p: Pt, h: number, fwd: number, side: number): Pt => {
  const r = right(h);
  return { x: p.x + Math.cos(h) * fwd + r.x * side, y: p.y + Math.sin(h) * fwd + r.y * side };
};

export class GroundCrew {
  private stands: StandCrew[];
  private bowsers: Car[];
  private bowserType: number;
  private exits: Spot[] = [];
  private mix: number[] = [];

  constructor(private w: World, ap: Airport, private fr: Frame, private spec: AirTraffic) {
    const car = (id: string, home: Spot): Car => ({ type: vehicleIndex(id), vid: 0, home, route: null, s: 0, face: home.angle });
    this.stands = ap.stands.map((stand) => {
      const back = stand.angle + Math.PI, nose = { x: stand.x, y: stand.y };
      return {
        stand, plane: null, closing: false, parkedAt: 0, bagsOut: false, bowser: null, fuelDone: 0, off: 0, nextOff: 0,
        tug: car(spec.tug, { ...at(nose, stand.angle, 0, 15), angle: back }),
        bags: car(spec.baggage, { ...at(nose, stand.angle, -5, 9), angle: back }),
      };
    });
    this.bowserType = vehicleIndex(spec.bowser);
    this.bowsers = ap.fuel.map((b) => car(spec.bowser, { x: b.x, y: b.y, angle: b.angle }));
    const room = w.city.interiors.find((i) => i.place.lot === ap.terminal && i.terminal);
    this.exits = room?.terminal?.arrivals ?? [];
    const zone = ZONES[ap.zone];
    for (const p of zone?.peds ?? []) {
      const arch = PEDS.findIndex((a) => a.id === p.id);
      if (arch >= 0 && PEDS[arch].behaviour === 'civilian') for (let k = 0; k < p.weight; k++) this.mix.push(arch);
    }
    for (const c of this.cars()) this.place(c);
  }

  private *cars(): Generator<Car> {
    for (const s of this.stands) { yield s.tug; yield s.bags; }
    yield* this.bowsers;
  }

  /** An airliner's parked on stand `k`. */
  park(k: number, c: Pt, h: number, len: number, flight: number, until: number): void {
    const s = this.stands[k];
    if (s.plane) this.release(k);
    s.closing = false;
    s.plane = { c, h, len }; s.parkedAt = this.w.time; s.bagsOut = false; s.bowser = null; s.fuelDone = 0;
    s.off = Math.round(this.spec.visitors[0] + this.w.rng.next() * (this.spec.visitors[1] - this.spec.visitors[0]));
    s.nextOff = this.w.time + OFF_AT;
    if (this.spec.rampPay) {
      if (this.offer(s, s.bags, 'bags', flight, until, at(c, h, HOLD[0], HOLD[1]))) s.bagsOut = true;
      const truck = this.freeBowser();
      if (truck && this.offer(s, truck, 'fuel', flight, until, at(c, h, WING[0], WING[1]))) s.bowser = truck;
    }
  }

  private offer(s: StandCrew, car: Car, kind: RampJob['kind'], flight: number, until: number, target: Pt): boolean {
    const w = this.w, vehicle = w.vehicles.get(car.vid);
    if (!vehicle || car.route || car.job || vehicle.seats.some(Boolean) || vehicle.wrecked ||
        vehicle.burning >= 0 || !this.near(car, car.home)) return false;
    // Leave a recovery window before pushback, even on the shortest turn.
    const due = Math.min(until - (kind === 'fuel' ? 75 : 40), w.time + (kind === 'fuel' ? 95 : 65));
    const claimBy = Math.min(w.time + 30, due - 15);
    if (claimBy <= w.time) return false;
    car.job = { flight, stand: s.stand.n, kind, vehicle, target, pay: this.spec.rampPay![kind], claimBy, due };
    w.rampJobs.set(car.vid, car.job);
    return true;
  }

  private service(s: StandCrew, car: Car): void {
    const job = car.job!;
    const state = workRamp(this.w, job);
    if (state === 'working') return;
    const delivered = state === 'delivered';
    car.job = undefined;
    handBack(this.w, job, delivered);
    const v = this.w.vehicles.get(car.vid);
    if (!v || v.wrecked || v.burning >= 0 || v.towedBy || v.recoveryDriver || v.seats.some(Boolean)) {
      if (job.kind === 'fuel') s.bowser = null;
      else s.bagsOut = false;
      return;
    }
    if (job.kind === 'bags') {
      if (!delivered) this.send(car, [job.target], s.plane!.h);
      return;
    }
    // A late handoff must still leave time to return to the farm. Unclaimed
    // flights keep the normal forty-second fill.
    car.expedited = !!job.driver;
    if (delivered) s.fuelDone = this.w.time;
    else this.dispatchFuel(s, car);
  }

  /** Its time's nearly up: the baggage tractor comes away. */
  finish(k: number): void {
    const s = this.stands[k];
    if (s.closing) return;
    s.closing = true;
    if (s.bags.vid && s.plane) this.send(s.bags, [s.bags.home], s.bags.home.angle);
  }

  /** Everyone's clear of it: the baggage tractor and the bowser back on their spots. */
  ready(k: number): boolean {
    const s = this.stands[k];
    const b = s.bowser;
    return !s.bags.job && !s.bags.route && (!b || (!b.job && !b.route && this.near(b, b.home))) &&
      this.w.time > s.parkedAt + FUEL_AT + 1;
  }

  /** The tug to the nose; true once it's hooked on (or there's no tug to wait for). */
  hook(k: number): boolean {
    const s = this.stands[k], tug = s.tug, p = s.plane;
    if (!p || !tug.vid) return true;
    const v = this.w.vehicles.get(tug.vid)!, spot = at(p.c, p.h, p.len / 2 + VEHICLES[tug.type].length / 2 + 0.5, 0);
    if (Math.hypot(v.body.x - spot.x, v.body.y - spot.y) < 0.6) return true;
    if (!tug.route) this.send(tug, [at(p.c, p.h, p.len / 2 + 4, 7), spot], p.h + Math.PI);
    return false;
  }

  /** The tug held to the nose of the airliner being pushed back. */
  push(k: number, c: Pt, h: number): void {
    const s = this.stands[k], tug = s.tug, v = tug.vid ? this.w.vehicles.get(tug.vid) : undefined;
    if (!v || !s.plane) return;
    const p = at(c, h, s.plane.len / 2 + VEHICLES[tug.type].length / 2 + 0.5, 0);
    Object.assign(v.body, { x: p.x, y: p.y, angle: h + Math.PI, vx: 0, vy: 0, av: 0 });
  }

  /** Pushed back: the tug unhooks and goes back to its spot; the stand's free. */
  release(k: number): void {
    const s = this.stands[k];
    for (const car of [s.bags, s.bowser]) {
      if (!car) continue;
      if (car.job) { handBack(this.w, car.job, false); car.job = undefined; }
      if (!this.near(car, car.home)) this.send(car, [car.home], car.home.angle);
    }
    s.plane = null; s.bowser = null;
    if (s.tug.vid) this.send(s.tug, [s.tug.home], s.tug.home.angle);
  }

  update(dt: number): void {
    const w = this.w;
    for (const s of this.stands) {
      const p = s.plane;
      if (!p) continue;
      if (s.bags.job) this.service(s, s.bags);
      if (s.bowser?.job) this.service(s, s.bowser);
      if (w.time > s.parkedAt + BAGS_AT && !s.bagsOut && !s.closing) { s.bagsOut = true; this.send(s.bags, [at(p.c, p.h, HOLD[0], HOLD[1])], p.h); }
      if (w.time > s.parkedAt + FUEL_AT && !s.bowser && !s.closing) this.fuel(s);
      if (s.bowser && !s.bowser.vid) { s.bowser = null; s.fuelDone = 0; }
      const b = s.bowser;
      if (b && !b.job && !b.route && !s.fuelDone && this.near(b, at(p.c, p.h, WING[0], WING[1]))) s.fuelDone = w.time + (b.expedited ? 8 : FUELLING);
      if (b && s.fuelDone && w.time > s.fuelDone && !b.route && !this.near(b, b.home)) {
        // Back out round the wingtip the way it came, to its bay.
        this.send(b, [at(p.c, p.h, WING[0], TIP), this.behind(p, TIP), this.bayRoad(b.home), b.home], b.home.angle);
      }
      if (s.off > 0 && w.time >= s.nextOff) { s.off--; s.nextOff = w.time + EACH_OFF * (0.6 + w.rng.next()); this.passenger(); }
    }
    for (const c of this.cars()) this.drive(c, dt);
  }

  /** A free bowser out from the farm, round the wingtip and in ahead of the wing. */
  private freeBowser(): Car | undefined {
    return this.bowsers.find(b => b.vid && !b.route && !b.job && this.near(b, b.home) && !this.stands.some(o => o.bowser === b));
  }

  private fuel(s: StandCrew): void {
    const free = this.freeBowser();
    if (!free) return;
    s.bowser = free;
    free.expedited = false;
    this.dispatchFuel(s, free);
  }

  private dispatchFuel(s: StandCrew, free: Car): void {
    const p = s.plane!;
    this.send(free, [this.bayRoad(free.home), this.behind(p, TIP), at(p.c, p.h, WING[0], TIP), at(p.c, p.h, WING[0], WING[1])], p.h);
  }

  /** On the service road behind an airliner on stand, `side` m to its right. */
  private behind(p: { c: Pt; h: number }, side: number): Pt {
    return at(p.c, p.h, -(this.fr.u(p.c) - this.fr.uService), side);
  }

  /** Out in front of a bay on the apron's service road. */
  private bayRoad(home: Spot): Pt {
    const f = this.fr;
    return f.pt(f.uService, f.t(home));
  }

  private passenger(): void {
    const w = this.w;
    if (!this.exits.length || !this.mix.length) return;
    // Only while someone's about to see them (the town clears them away like anyone else).
    const e = this.exits[Math.floor(w.rng.next() * this.exits.length)];
    let seen = false;
    for (const pl of w.players.values()) {
      const me = w.peds.get(pl.pid);
      if (me && Math.hypot(me.body.x - e.x, me.body.y - e.y) < 300) { seen = true; break; }
    }
    if (!seen) return;
    const p = spawnPed(w, this.mix[Math.floor(w.rng.next() * this.mix.length)], e.x, e.y, e.angle);
    setTask(p, 'wander');
  }

  private near(c: Car, p: Pt, r = 1.5): boolean {
    const v = c.vid ? this.w.vehicles.get(c.vid) : undefined;
    return !!v && Math.hypot(v.body.x - p.x, v.body.y - p.y) < r;
  }

  /** Off on a route through `to`, to face `face` at the end. */
  private send(c: Car, to: Pt[], face: number): void {
    const v = c.vid ? this.w.vehicles.get(c.vid) : undefined;
    if (!v) return;
    c.route = new Path([{ x: v.body.x, y: v.body.y }, ...to], 6); c.s = 0; c.face = face;
  }

  private drive(c: Car, dt: number): void {
    const w = this.w;
    if (c.job) return;
    let v = c.vid ? w.vehicles.get(c.vid) : undefined;
    // Taken, wrecked or gone: not ours any more. A new one on its spot once nobody's looking.
    if (v && (v.wrecked || v.burning >= 0 || v.towedBy || v.recoveryDriver || v.seats.some(Boolean))) { v.persistent = false; v = undefined; }
    if (!v) {
      c.vid = 0; c.route = null;
      if (this.unseen(c.home)) this.place(c);
      return;
    }
    if (!c.route) return;
    const left = c.route.length - c.s, speed = Math.min(this.spec.rampPay && c.type === this.bowserType ? 12 : SPEED, 1 + left * 0.8);
    c.s = Math.min(c.route.length, c.s + speed * dt);
    const q = c.route.point(c.s), done = c.s >= c.route.length;
    const a = done ? turnToward(v.body.angle, c.face, TURN * dt) : q.heading;
    Object.assign(v.body, { x: q.x, y: q.y, angle: a, vx: done ? 0 : Math.cos(q.heading) * speed, vy: done ? 0 : Math.sin(q.heading) * speed, av: 0 });
    if (done && Math.abs(angleTo(v.body.angle, c.face)) < 0.02) c.route = null;
  }

  private unseen(p: Pt): boolean {
    for (const pl of this.w.players.values()) {
      const me = this.w.peds.get(pl.pid);
      if (me && Math.hypot(me.body.x - p.x, me.body.y - p.y) < UNSEEN) return false;
    }
    return true;
  }

  private place(c: Car): void {
    if (c.type < 0) return;
    const v = spawnVehicle(this.w, c.type, c.home.x, c.home.y, c.home.angle);
    v.persistent = true;
    c.vid = v.id;
  }

  /** Every crew vehicle (for checks). */
  vehicleIds(): number[] { return [...this.cars()].map((c) => c.vid).filter(Boolean); }
}

const angleTo = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const turnToward = (a: number, b: number, step: number): number => { const d = angleTo(a, b); return Math.abs(d) <= step ? b : a + Math.sign(d) * step; };
