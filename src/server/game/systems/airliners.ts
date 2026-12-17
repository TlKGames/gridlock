// Airliners at the airports (AirportSpec.traffic; routes: systems/airlinerRoutes.ts). On the
// timetable one appears far out over the map's edge on the day's landing line, comes down the steep
// glide path, rolls out, taxis to a free stand and parks nose in; the ground crew work it
// (systems/groundCrew.ts) and its passengers come out into town. When its time's up the tug pushes it
// back and it taxis out, waits at the holding point for a clear runway, takes off and climbs away
// over the far edge. Like a train's cars they're vehicles set where they are each tick (movement
// 'jet': no physics step, nobody gets in, nothing stops them).
import { advanceFlight, clearFlight, flightProgress, loadFlight, planFlight, type FlightJob } from './flightJobs';
import { FLIGHT_PAY, Mode, type C2S, type YouState } from '../../../shared/protocol';
import { payCashFirst } from './economy';
import { newVin, type Registration } from '../vehicleRegistry';
import { assignHangar, hangars } from '../hangars';
import { VEHICLES, ZONES, vehicleIndex } from '../../../shared/packs';
import type { AirTraffic } from '../../../shared/packs/types';
import type { Airport } from '../../../shared/world/airportLots';
import { LAND0, LAND_X1, LAND_Y1 } from '../../../shared/world/cityTypes';
import { LEVEL_BAND } from '../../../shared/world/levels';
import { atDesk, flightDesk, onStrip, TRAINER_PRICE, TRAINING_TIME } from '../../../shared/sim/trainer';
import type { Player, Ped } from '../entities';
import { removeVehicle, spawnVehicle, seatPed, unseatPed } from '../factory';
import type { World } from '../world';
import {
  airportFrame, approachPath, departurePath, type Frame, glideAlt, type Landing, landing, parkCentre, Path, type Pt,
  pushbackPath, taxiInPath, taxiOutPath, TOUCHDOWN,
} from './airlinerRoutes';
import { GroundCrew } from './groundCrew';

/** How far past the land's edge (m) they appear and go: further than an airliner's sent to anyone
 *  (snapshot.ts JET_SIGHT), out in the haze over the sea. */
const PAST_EDGE = 1000;
/** Approach and touchdown speed, taxi speed, pushback speed (m/s); braking on the runway and on the
 *  ground, take-off acceleration (m/s²); the speed they lift off at and climb out at (m/s). */
const V_APP = 62, V_TD = 54, V_TAXI = 8, V_PUSH = 1.6, BRAKE = 1.4, ACC_TAXI = 0.8, ACC_ROLL = 3.4, V_ROTATE = 54, V_CLIMB = 75;
/** Taxiing, stop for one this close ahead (m); a pushback waits for the taxiway clear this far (m). */
const AHEAD = 75, PUSH_CLEAR = 110;
// Leave a margin above 40 m even after braking from a full-speed taxi.
const SEPARATION = 44, TAXI_BUFFER = SEPARATION + V_TAXI ** 2 / (2 * BRAKE);
/** Unhooking the tug after the pushback (s); the most the tug and crew are waited for (s). */
const UNHOOK = 6, CREW_WAIT = 90;

type Phase = 'approach' | 'taxiIn' | 'parked' | 'hook' | 'pushback' | 'unhook' | 'taxiOut' | 'takeoff';
interface Flight {
  vid: number; len: number; ld: Landing; stand: number;
  phase: Phase; path: Path; s: number; v: number; alt: number;
  /** parked: when it pushes back (s, world time); unhook: when it's free to taxi. */
  until: number;
  /** taxiOut: how far along it holds short of the runway; takeoff: where it lifted off. */
  mark: number;
  finished?: boolean;
}
interface Lesson { job?: FlightJob; owned?: boolean; vid: number; pilot: number; start: number; warned?: boolean }
interface Field { lesson?: Lesson; ap: Airport; fr: Frame; spec: AirTraffic; fleet: { type: number; weight: number }[]; flights: Flight[]; next: number; crew: GroundCrew }

const fields = new WeakMap<World, Field[]>();

function setup(w: World): Field[] {
  let fs = fields.get(w);
  if (fs) return fs;
  fs = [];
  for (const ap of w.city.airports ?? []) {
    const spec = ZONES[ap.zone]?.airport?.traffic;
    const fleet = (spec?.fleet ?? []).map((f) => ({ type: vehicleIndex(f.id), weight: f.weight })).filter((f) => f.type >= 0);
    if (ap.ends.length !== 2 || !spec || !fleet.length || !ap.stands.length) continue;
    const fr = airportFrame(ap);
    const field: Field = { ap, fr, spec, fleet, flights: [], next: w.gameDay * 1440 + w.gameMinutes + spec.every * w.rng.next(), crew: new GroundCrew(w, ap, fr, spec) };
    // A couple already on stand when the town wakes up.
    for (let k = 0; k < Math.min(2, ap.stands.length); k++) {
      const free = freeStands(field);
      parkNew(w, field, free[Math.floor(w.rng.next() * free.length)]);
    }
    fs.push(field);
  }
  fields.set(w, fs);
  return fs;
}

/** Which end they land over today (it changes from day to day, as the wind would). */
const dayEnd = (w: World): number => (Math.imul(Math.floor(w.gameMinutes / 1440) + 1, 2654435761) >>> 16) & 1;

function pick(w: World, f: Field): number {
  const total = f.fleet.reduce((s, x) => s + x.weight, 0);
  let r = w.rng.next() * total;
  for (const x of f.fleet) if ((r -= x.weight) < 0) return x.type;
  return f.fleet[0].type;
}

const freeStands = (f: Field) => f.ap.stands.map((_, k) => k).filter((k) => !f.flights.some((x) => x.stand === k && x.phase !== 'taxiOut' && x.phase !== 'takeoff'));

function spawn(w: World, f: Field, type: number, at: Pt, heading: number): number {
  const v = spawnVehicle(w, type, at.x, at.y, heading);
  v.persistent = true;
  return v.id;
}

/** One parked on stand `k` already (at start). */
function parkNew(w: World, f: Field, k: number): void {
  if (!freeStands(f).includes(k)) return;
  const type = pick(w, f), len = VEHICLES[type].length, st = f.ap.stands[k], c = parkCentre(st, len);
  const ld = landing(f.ap, dayEnd(w));
  const fl: Flight = { vid: spawn(w, f, type, c, st.angle), len, ld, stand: k, phase: 'parked', path: new Path([c, c]), s: 0, v: 0, alt: 0, until: 0, mark: 0 };
  f.flights.push(fl);
  park(w, f, fl);
}

function park(w: World, f: Field, fl: Flight): void {
  const t = f.spec.turnaround, st = f.ap.stands[fl.stand];
  fl.phase = 'parked'; fl.v = 0;
  fl.until = w.time + t[0] + w.rng.next() * (t[1] - t[0]);
  f.crew.park(fl.stand, parkCentre(st, fl.len), st.angle, fl.len, fl.vid, fl.until);
}

/** How far (m) out along `dir` from `p` to PAST_EDGE beyond the land, staying on the street map's
 *  strip (x under LEVEL_BAND). */
function reach(p: Pt, dir: Pt): number {
  const leave = (q: number, d: number, land1: number) => (d > 1e-6 ? (land1 - q) / d : d < -1e-6 ? (LAND0 - q) / d : Infinity);
  const want = Math.min(leave(p.x, dir.x, LAND_X1), leave(p.y, dir.y, LAND_Y1)) + PAST_EDGE;
  return dir.x > 0 ? Math.min(want, (LEVEL_BAND - 60 - p.x) / dir.x) : want;
}

/** On the runway or about to be: something landing, rolling out, lined up or taking off (or, with
 *  `margin`, within that many m of the holding point: an arrival's not started in on top of it). */
const runwayBusy = (f: Field, me?: Flight, margin = 0) =>
  !!f.lesson || f.flights.some((x) => x !== me && (x.phase === 'approach' || x.phase === 'takeoff' || (x.phase === 'taxiOut' && x.s > x.mark - margin)));

export function updateAirliners(w: World, dt: number): void {
  for (const f of setup(w)) {
    if (f.lesson) updateLesson(w, f, f.lesson);
    // The timetable: the next one in, once there's a stand for it and the runway's clear.
    const hour = (w.gameMinutes % 1440) / 60, [h0, h1] = f.spec.hours;
    const minute = w.gameDay * 1440 + w.gameMinutes;
    if (minute >= f.next) {
      if (hour < h0 || hour > h1) f.next = minute + 30;
      else if (!runwayBusy(f, undefined, 40) && freeStands(f).length) {
        arrive(w, f);
        f.next = minute + f.spec.every * (0.75 + w.rng.next() * 0.5);
      }
    }
    for (const fl of f.flights) step(w, f, fl, dt);
    f.flights = f.flights.filter((fl) => !fl.finished);
    f.crew.update(dt);
  }
}

function arrive(w: World, f: Field): void {
  // A late departure can overlap tomorrow's first arrival. Keep the shared
  // links one-way until the last flight using the old runway end has gone.
  const ld = f.flights[0]?.ld ?? landing(f.ap, dayEnd(w)), free = freeStands(f);
  const type = pick(w, f);
  const out = reach({ x: ld.T.x + ld.F.x * TOUCHDOWN, y: ld.T.y + ld.F.y * TOUCHDOWN }, { x: -ld.F.x, y: -ld.F.y });
  const path = approachPath(f.fr, ld, out);
  const p = path.point(0);
  f.flights.push({
    vid: spawn(w, f, type, p, p.heading), len: VEHICLES[type].length, ld, stand: free[Math.floor(w.rng.next() * free.length)],
    phase: 'approach', path, s: 0, v: V_APP, alt: glideAlt(out, f.spec.glide), until: 0, mark: out,
  });
}

function step(w: World, f: Field, fl: Flight, dt: number): void {
  const v = w.vehicles.get(fl.vid);
  if (!v) {
    if (fl.phase === 'parked' || fl.phase === 'hook' || fl.phase === 'pushback') f.crew.release(fl.stand);
    fl.finished = true;
    return;
  }
  const left = fl.path.length - fl.s;
  switch (fl.phase) {
    case 'approach': {
      // Down the glide path at approach speed, flare and touch down, brake to taxi speed by the turn off.
      const td = fl.mark;
      if (fl.s < td) fl.v = fl.s > td - 300 ? V_TD + (V_APP - V_TD) * ((td - fl.s) / 300) : V_APP;
      else fl.v = Math.max(V_TAXI, fl.v - ((V_TD * V_TD - V_TAXI ** 2) / (2 * Math.max(50, fl.path.length - td))) * dt);
      fl.alt = fl.s < td ? glideAlt(td - fl.s, f.spec.glide) : 0;
      if (left <= 0.01) next(fl, 'taxiIn', taxiInPath(f.fr, fl.ld, parkCentre(f.ap.stands[fl.stand], fl.len)));
      break;
    }
    case 'taxiIn':
    case 'taxiOut': {
      const holding = fl.phase === 'taxiOut' && fl.s <= fl.mark && fl.mark - fl.s < 25 && runwayBusy(f, fl);
      const stopAt = holding ? fl.mark - fl.s : left;
      const want = blocked(f, fl, v.body.angle) || stopAt < 0.3 ? 0 : Math.min(V_TAXI, Math.sqrt(2 * BRAKE * Math.max(0, stopAt - 0.3)) + 0.4);
      fl.v = want > fl.v ? Math.min(want, fl.v + ACC_TAXI * dt) : Math.max(want, fl.v - BRAKE * 2 * dt);
      if (left <= 0.3 && !holding) {
        fl.s = fl.path.length;
        if (fl.phase === 'taxiIn') park(w, f, fl);
        else { next(fl, 'takeoff', departurePath(f.fr, fl.ld, fl.path.point(fl.path.length), reach(fl.ld.far, fl.ld.F))); fl.mark = -1; }
      }
      break;
    }
    case 'parked':
      if (w.time > fl.until - 25) f.crew.finish(fl.stand);
      if (w.time > fl.until && (f.crew.ready(fl.stand) || w.time > fl.until + CREW_WAIT)) {
        if (f.flights.some(reserving)) break;
        const path = pushbackPath(f.fr, fl.ld, parkCentre(f.ap.stands[fl.stand], fl.len));
        if (pushClear(f, fl, path)) next(fl, 'hook', path);
      }
      break;
    case 'hook':
      // A late tug can time out, but clearance can never time out.
      if ((f.crew.hook(fl.stand) || w.time > fl.until + CREW_WAIT * 2) && !occupied(f, fl, fl.path, SEPARATION))
        fl.phase = 'pushback';
      break;
    case 'pushback':
      fl.v = occupied(f, fl, fl.path, SEPARATION) ? 0 : Math.min(V_PUSH, 0.3 + left * 0.3);
      if (left <= 0.05) { fl.phase = 'unhook'; fl.v = 0; fl.until = w.time + UNHOOK; f.crew.release(fl.stand); }
      break;
    case 'unhook':
      if (w.time > fl.until) {
        const p = fl.path.point(fl.path.length);
        next(fl, 'taxiOut', taxiOutPath(f.fr, fl.ld, p));
        fl.mark = holdShort(f.fr, fl.path);
      }
      break;
    case 'takeoff': {
      fl.v = Math.min(V_CLIMB, fl.v + (fl.v < V_ROTATE ? ACC_ROLL : 1.2) * dt);
      if (fl.mark < 0 && fl.v >= V_ROTATE) fl.mark = fl.s;
      // Rotate and climb: rounded into the climb over its first 60 m.
      const k = Math.tan((f.spec.climb * Math.PI) / 180), d = fl.mark < 0 ? 0 : fl.s - fl.mark;
      fl.alt = d < 60 ? (k * d * d) / 120 : k * (d - 30);
      if (left <= 0.01) { removeVehicle(w, v); fl.finished = true; return; }
      break;
    }
  }
  fl.s = Math.min(fl.path.length, fl.s + fl.v * dt);
  place(v, fl, f);
}

function next(fl: Flight, phase: Phase, path: Path): void {
  fl.phase = phase; fl.path = path; fl.s = 0;
}

/** How far along a taxi-out route it holds short: where it comes within the protected margin of the runway's line. */
function holdShort(fr: Frame, path: Path): number {
  const i = path.pts.findIndex((p) => Math.abs(fr.u(p) - fr.uRunway) < SEPARATION);
  if (i < 0) return path.length;
  if (!i) return 0;
  // The threshold may lie midway along a long link between two bends.
  const before = Math.abs(fr.u(path.pts[i-1]) - fr.uRunway);
  const after = Math.abs(fr.u(path.pts[i]) - fr.uRunway);
  return path.at[i-1] + (path.at[i]-path.at[i-1]) * (before-SEPARATION)/(before-after);
}

/** Another on the ground within AHEAD m in front of it. */
function blocked(f: Field, fl: Flight, heading: number): boolean {
  const me = fl.path.point(fl.s), hx = Math.cos(heading), hy = Math.sin(heading);
  return f.flights.some((o) => {
    if (o === fl || o.alt > 1 || o.phase === 'approach' || o.phase === 'takeoff') return false;
    // A nose-in turn can point briefly at the neighbouring occupied stand.
    // Only an actual departure from that stand can enter the taxi lane.
    if (o.phase === 'parked') return false;
    if (reserving(o) && o.path.within(me, TAXI_BUFFER)) return true;
    const p = o.path.point(o.s), dx = p.x - me.x, dy = p.y - me.y, d = Math.hypot(dx, dy);
    return d < AHEAD && d > 0.1 && (dx * hx + dy * hy) / d > 0.75;
  });
}

// The flight's route itself is the reservation. Switching to taxiOut or
// removing a flight releases it without a separate lock or expiry timer.
const reserving = (fl: Flight) => !fl.finished && (fl.phase === 'hook' || fl.phase === 'pushback' || fl.phase === 'unhook');

function occupied(f: Field, fl: Flight, path: Path, radius: number): boolean {
  return f.flights.some(o => o !== fl && !o.finished && (o.phase === 'taxiIn' || o.phase === 'taxiOut') &&
    path.within(o.path.point(o.s), radius));
}

/** Let traffic already passing the stand clear before reserving the corridor. */
function pushClear(f: Field, fl: Flight, path: Path): boolean {
  const end = path.point(Infinity);
  return !occupied(f, fl, path, TAXI_BUFFER) && !f.flights.some((o) => {
    if (o === fl || o.finished) return false;
    if (o.phase !== 'taxiIn' && o.phase !== 'taxiOut') return false;
    const p = o.path.point(o.s);
    return Math.hypot(p.x - end.x, p.y - end.y) < PUSH_CLEAR;
  });
}

function place(v: import('../entities').Vehicle, fl: Flight, f: Field): void {
  const q = fl.path.point(fl.s), b = v.body;
  const back = fl.phase === 'pushback';
  const heading = fl.phase === 'parked' || fl.phase === 'hook' ? f.ap.stands[fl.stand].angle : back ? q.heading + Math.PI : q.heading;
  b.x = q.x; b.y = q.y; b.alt = fl.alt; b.angle = heading;
  b.vx = Math.cos(q.heading) * fl.v; b.vy = Math.sin(q.heading) * fl.v; b.av = 0;
  v.hp = v.spec.hp; v.burning = -1; v.wrecked = false; // nothing stops an airliner
  if (back) f.crew.push(fl.stand, q, heading);
}

/** Every airliner's vehicle id and phase (for checks). */
export function airlinerStates(w: World): { vid: number; phase: string; stand: number; alt: number; until: number; ready: boolean }[] {
  return (fields.get(w) ?? []).flatMap((f) => f.flights.map((fl) => ({ vid: fl.vid, phase: fl.phase, stand: fl.stand, alt: fl.alt, until: fl.until, ready: f.crew.ready(fl.stand) })));
}

function stripObstructed(w: World, ap: Airport, except?: number) {
  for (const v of w.vehicles.values()) {
    if (v.id!==except && v.body.alt < 12 && onStrip(ap,v.body.x,v.body.y,v.spec.length/2)) return true;
  }
  for (const ped of w.peds.values()) {
    if (!ped.vehicle && !ped.dead && ped.body.alt < 6 && onStrip(ap,ped.body.x,ped.body.y,1)) return true;
  }
  return false;
}

export function flightView(w: World, pl: Player) {
  const f = fields.get(w)?.find(field=>field.lesson?.pilot===pl.id);
  const l = f?.lesson;
  if (!f || !l?.job) return;
  const v = w.vehicles.get(l.vid);
  if (v) return flightProgress(l.job,f.ap,v,w.time-l.start);
}

export function handleFlight(w: World, pl: Player, msg: Extract<C2S,{t:'flight'}>) {
  if (w.players.get(pl.id)!==pl) return;
  if (msg.op==='cancel') {
    const f = fields.get(w)?.find(field=>field.lesson?.pilot===pl.id);
    if (f?.lesson?.job && f.lesson.vid===msg.vid) releaseLesson(w,f,'Flight cancelled. No pay.');
    return;
  }
  if (msg.op!=='charter' && msg.op!=='cargo') return;
  const p = w.peds.get(pl.pid);
  if (!p || pl.gone || pl.jailed || pl.down || pl.mode!==Mode.Foot || p.vehicle || p.dead) return;
  if (pl.mission || pl.storyRun) return w.notify('info','Finish your current job first.',pl);
  const ap = atDesk(w.city,p.body.x,p.body.y);
  if (!ap) return;
  const job = planFlight(w,ap,dayEnd(w),msg.op);
  if (!job) return w.notify('info','Route unavailable at this airport.',pl);
  beginLesson(w,pl,p,undefined,job);
}

function titles(w: World, pl: Player) {
  return [...w.registry.owned('player:'+pl.ownerKey) ?? []].filter(r=>r.hangar && r.model==='trainer');
}

function facilities(w: World, ap: Airport) {
  return hangars(w.city).filter(h=>h.ap===ap);
}

export function hangarView(w: World, pl: Player, p: Ped): YouState['hangar'] {
  if (p.vehicle || p.dead || p.down) return;
  const ap = atDesk(w.city,p.body.x,p.body.y);
  if (!ap || !ZONES[ap.zone]?.airport?.traffic || vehicleIndex('trainer')<0) return;
  const flights = (['charter','cargo'] as const).filter(kind=>planFlight(w,ap,dayEnd(w),kind));
  return {flights,available: facilities(w,ap).length>0, planes:titles(w,pl).map(r=>{
    const h = hangars(w.city).find(h=>h.key===r.hangar!.key);
    return {vin:r.vin, home:h ? (h.ap===ap ? h.name : h.ap.name+' · '+h.name) : 'Awaiting assignment',
      state:!r.stored ? 'deployed' : r.hangar!.recover ? 'recoverable' : 'stored'};
  })};
}

export function handleHangar(w: World, pl: Player, msg: Extract<C2S,{t:'hangar'}>) {
  const p = w.peds.get(pl.pid);
  if (!p || p.dead || p.down || p.vehicle || p.move || p.body.alt>.2 || pl.gone || pl.jailed) return;
  const ap = atDesk(w.city,p.body.x,p.body.y);
  const type = vehicleIndex('trainer');
  if (!ap || type<0 || !setup(w).some(f=>f.ap===ap)) return;
  const say = (s:string) => w.notify('info',s,pl);
  const mine = titles(w,pl);
  const local = facilities(w,ap);
  if (!local.length) return say('No suitable hangar at this airport.');
  if (msg.op==='buy') {
    if (mine.length) return say('You already own a Skylark in this world.');
    if (!payCashFirst(pl,TRAINER_PRICE)) return say('Not enough money for a Skylark.');
    // Share buildings, with one reserved storage position per VIN.
    const counts = new Map<string,number>();
    for (const r of w.registry.registrations()) if (r.hangar) {
      const key = r.hangar.key;
      counts.set(key,(counts.get(key)??0)+1);
    }
    const h = local.sort((a,b)=>(counts.get(a.key)??0)-(counts.get(b.key)??0))[0];
    const r: Registration = {vin:newVin(),owner:'player:'+pl.ownerKey,model:'trainer',color:0,
      at:{x:h.x,y:h.y},parked:{x:h.x,y:h.y},angle:0,hp:VEHICLES[type].hp,taken:false,reported:false,disguised:false};
    assignHangar(r,h,false);
    w.registry.keep(r);
    w.onCars(pl);
    return say('Skylark purchased and stored in '+h.name+'.');
  }
  const r = mine.find(r=>r.vin===msg.vin);
  if (!r || !r.stored || w.registry.liveVehicle(r.vin)) return say('Aircraft unavailable.');
  const h = local.find(h=>h.key===r.hangar!.key);
  if (!h) return say('Visit the assigned airport.');
  if (msg.op==='recover' && r.hangar!.recover) {
    r.hp = VEHICLES[type].hp;
    delete r.parts;
    delete r.dents;
    assignHangar(r,h,false);
    w.onCars(pl);
    return say('Skylark recovered to '+h.name+'.');
  }
  if (msg.op==='deploy' && !r.hangar!.recover) beginLesson(w,pl,p,r);
}

// A practice loan owns one local runway slot. Existing flights keep priority.
// Hold subsequent departures at their usual line and leave arrivals queued.
export function beginLesson(w: World, pl: Player, p: Ped, title?: Registration, job?: FlightJob): boolean {
  if (p.vehicle || p.dead || p.down || p.body.alt > .2 || p.move) return false;
  const ap = atDesk(w.city,p.body.x,p.body.y);
  if (!ap) return false;
  const f = setup(w).find(field => field.ap === ap), type = job?.type ?? vehicleIndex('trainer');
  if (!f || type < 0) return false;
  if (runwayBusy(f,undefined,40) || stripObstructed(w,ap)) {
    w.notify('info','Runway occupied. Try again when traffic clears.',pl);
    return true;
  }
  const e = ap.ends[dayEnd(w)];
  const x = e.x+e.fx*22, y = e.y+e.fy*22, angle = Math.atan2(e.fy,e.fx);
  if (title) {
    if (title.owner!=='player:'+pl.ownerKey || !title.stored || !title.hangar || title.hangar.recover ||
        w.registry.liveVehicle(title.vin) || !facilities(w,ap).some(h=>h.key===title.hangar?.key)) return false;
    title.at = {x,y};
    title.angle = angle;
  }
  const v = title ? w.registry.show(title) : spawnVehicle(w,type,x,y,angle,0,{publicService:true});
  v.persistent = true;
  seatPed(w,p,v,0);
  f.lesson = { vid:v.id, pilot:pl.id, start:w.time, owned:!!title, job };
  if (job) {
    loadFlight(w,job,v);
    w.notify('info','Runway '+e.num+' clear. Fly through the gold markers above 100 ft, then land and stop.',pl);
    return true;
  }
  if (title) {
    w.onCars(pl);
    w.notify('info','Runway '+e.num+' clear. Five-minute slot. Land and stop to store your plane.',pl);
    return true;
  }
  w.notify('info', 'Runway ' + e.num + ' clear. Five-minute practice flight. Accelerate to 52 mph and hold climb.',pl);
  return true;
}

function releaseLesson(w: World, f: Field, message?: string, store = false) {
  const l = f.lesson!;
  delete f.lesson;
  if (l.job) clearFlight(w,l.job);
  const pl = w.players.get(l.pilot), v = w.vehicles.get(l.vid);
  const ped = pl && w.peds.get(pl.pid);
  if (ped && (ped.vehicle === l.vid || (l.job && !ped.vehicle && !ped.dead && !pl?.jailed))) {
    if (ped.vehicle) unseatPed(w,ped,false);
    const desk = flightDesk(w.city,f.ap)!;
    Object.assign(ped.body,desk,{alt:0,vx:0,vy:0,av:0});
  }
  if (v) {
    const r = w.registry.get(v);
    if (r?.hangar) {
      r.stored = true;
      r.hangar.recover = !store || !!v.body.crashed || v.wrecked || v.burning>=0 || v.hp<=0;
    }
    removeVehicle(w,v);
    if (pl && r?.hangar) {
      if (message) message = r.hangar.recover ? 'Recover your Skylark at the airport desk.' : 'Skylark stored in your hangar.';
      w.onCars(pl);
    }
  }
  if (pl && message) w.notify('info',message,pl);
}

export function pilotReturn(w: World, pl: Player) {
  const f = fields.get(w)?.find(field => field.lesson?.pilot === pl.id);
  return f && flightDesk(w.city,f.ap);
}

export function endLesson(w: World, pl: Player, leaving = false) {
  const f = fields.get(w)?.find(field => field.lesson?.pilot === pl.id);
  if (f?.lesson?.job && !leaving) return; // Flight options confirms cancellation.
  if (f) releaseLesson(w,f,leaving ? undefined : 'Trainer returned. Practice flight complete.',!leaving);
}

function updateLesson(w: World, f: Field, l: Lesson) {
  const v = w.vehicles.get(l.vid), pl = w.players.get(l.pilot);
  const p = pl && w.peds.get(pl.pid);
  if (!v || !p || p.dead || p.vehicle !== l.vid || v.seats[0] !== p.id) {
    releaseLesson(w,f);
  } else if (v.body.crashed || v.wrecked || v.burning >= 0 || v.hp <= 0) {
    if (l.job) return releaseLesson(w,f,'Flight lost. No pay.');
    releaseLesson(w,f,'Trainer crashed. Back at flight school for another try.');
  } else if (w.time-l.start >= TRAINING_TIME || (pl.starved ?? 0) > 150) {
    if (l.job) return releaseLesson(w,f,'Flight ended. No pay.');
    releaseLesson(w,f,'Practice flight ended. The runway is clear again.',w.time-l.start>=TRAINING_TIME);
  } else if (l.job) {
    const result = advanceFlight(w,l.job,f.ap,v,pl,()=>stripObstructed(w,f.ap,v.id));
    if (result==='cancel') return releaseLesson(w,f,'Flight cancelled. No pay.');
    if (result==='complete') {
      const pay = FLIGHT_PAY[l.job.kind];
      releaseLesson(w,f);
      w.earn(pl,pay);
      w.onRampPaid(pl);
      w.notify('money',(l.job.kind==='cargo' ? 'Cargo delivered' : 'Charter complete')+' · +$'+pay,pl);
    }
  } else if (!l.warned && w.time-l.start > TRAINING_TIME-30) {
    l.warned = true;
    w.notify('info',l.owned ? '30 seconds until automatic hangar storage.' : '30 seconds until the trainer returns to flight school.',pl);
  }
}
