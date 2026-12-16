// Races at a circuit (ServiceSpec.circuit.racing; docs/SPEEDWAY.md slice 2). A player starts one at
// the race office's counter: a course, how many laps and how big a field. It's announced to the room
// and takes entries at the counter for a minute; then the field lines up on the grid behind the line
// (systems/raceGrid.ts), a countdown, and the green. Laps are timed through sector gates (shared/
// race.ts); computer drivers drive the line (systems/raceDriver.ts). The first places win a purse,
// and the fastest laps go on the race office's board, the one thing kept with the room's save.
import { StreetRace } from './streetRace';
import { streetLoops } from '../../../shared/world/streetLoop';
import { SERVICES, UNIVERSE } from '../../../shared/packs';
import type { S2C } from '../../../shared/protocol';
import { type BestLaps, classLabel, distance, lapClock, onBoard, type RaceCar, type RaceView, track } from '../../../shared/race';
import { circuitSpec, toCircuit } from '../../../shared/world/circuit';
import type { Player } from '../entities';
import type { World } from '../world';
import { type Car, clearField, hold, lineUp, worldLine } from './raceGrid';
import { raceControls } from './raceDriver';
import { raceTraffic } from './raceTraffic';

/** How near the counter (m) to do business; the countdown on the grid (s); how long after the winner
 *  the rest have to finish, and how long the results stay up (s); a car off the course this long is
 *  out (s); the most a lap may take before the race is called (s). */
const AT_COUNTER = 6, GRID_S = 6, AFTER_WIN = 45, RESULTS_S = 12, OFF_OUT = 20, LAP_LIMIT = 240;
/** How often the race is sent to everyone (s). */
const SEND_S = 0.5;

/** A race: what's shown, its cars once they're on the grid, how big a field it was started for, when
 *  the winner came home (s), and its course's line on the map. */
interface Race { view: RaceView; cars: Car[]; field: number; firstDone: number; pts: [number, number][] }

const $ = (n: number) => `$${n.toLocaleString('en-US')}`;
/** A player on the entry list. */
const entry = (pl: Player): RaceCar => ({ pid: pl.id, name: pl.name, num: 0, lap: 0, best: 0, last: 0, done: 0, at: 0 });

export class Races {
  private races: Race[] = [];
  private nextId = 1;
  private sendT = 0;
  private ended = false;
  board: BestLaps = {};

  private street?: StreetRace;
  private readonly loops: ReturnType<typeof streetLoops>;

  constructor(private w: World) { this.loops = streetLoops(w.city, UNIVERSE.id); }

  private streetEntry(pl: Player, id: string): string | null {
    if (id === 'street:start' || id.startsWith('street:start:')) {
      const key = id === 'street:start' ? 'four' : id.slice('street:start:'.length);
      const loop = this.loops.find(route => route.id === key);
      if (!loop) return 'No street route here.';
      if (this.street || this.races.length) return 'Wait for the other race to clear.';
      const event = new StreetRace(this.w, loop, pl, this.nextId++);
      const error = event.respond(pl, 'join');
      if (error) return error;
      this.street = event;
      this.tell(pl.name + ' invites you to ' + loop.name + '. Open Races on your phone within 30 seconds.');
      this.sendT = 0;
      return null;
    }
    const match = /^street:(join|decline):(\d+)$/.exec(id);
    if (!match || !this.street || this.street.view.id !== Number(match[2])) return 'Invitation expired.';
    this.sendT = 0;
    return this.street.respond(pl, match[1]);
  }

  load(saved: BestLaps | undefined): void { this.board = saved && typeof saved === 'object' ? saved : {}; }
  saved(): BestLaps { return this.board; }

  /** A counter's business: `start:<course>:<laps>:<field>[:<class>]`, `join` or `leave`. An error, or null. */
  buy(pl: Player, id: string, place: number): string | null {
    if (id.startsWith('street:')) return this.streetEntry(pl, id);
    if (this.street) return 'Wait for the street race to clear.';
    const w = this.w, svc = w.city.services.find((s) => s.id === place), spec = svc && SERVICES[svc.spec]?.circuit;
    const siteIx = (w.city.circuits ?? []).findIndex((c) => c.lot === svc?.lot);
    const p = w.peds.get(pl.pid);
    if (!svc || !spec?.racing || siteIx < 0 || !p || p.dead) return 'Not here.';
    const pos = w.pedPos(p), at = svc.counter ?? svc;
    if (Math.hypot(at.x - pos.x, at.y - pos.y) > AT_COUNTER) return 'Races are entered at the race office counter.';
    const on = this.races.find((r) => r.view.site === siteIx && r.view.phase !== 'done');
    const parts = id.split(':');
    const [what, c, l, f, classId] = parts;
    if (what === 'join' || what === 'leave') {
      if (parts.length !== 1) return 'Invalid entry.';
      if (!on || on.view.phase !== 'open') return 'There\'s no race taking entries.';
      const i = on.view.cars.findIndex((x) => x.pid === pl.id);
      if (what === 'leave') { if (i >= 0) on.view.cars.splice(i, 1); this.cancelEmpty(on); return null; }
      if (i >= 0) return 'You\'re already entered.';
      if (on.view.cars.length >= spec.racing.field) return 'The field is full.';
      on.view.cars.push(entry(pl));
      this.tell(`${pl.name} has entered the race.`);
      return null;
    }
    if (what !== 'start') return 'Not here.';
    if (this.races.some((r) => r.view.site === siteIx && r.view.phase === 'done' && r.view.t > 0)) return 'Wait for the results to clear.';
    if (on) return 'There\'s a race on already.';
    const site = w.city.circuits![siteIx], course = Number(c), laps = Number(l), field = Number(f);
    // Old clients omit the class and continue to start unrestricted races.
    const raceClass = spec.racing.classes?.find((group) => classId === undefined ? group.maxRating === undefined : group.id === classId);
    if (parts.length > 5 || (classId !== undefined && !raceClass)) return 'Unknown race class.';
    if (!c || !Number.isInteger(course) || !Number.isInteger(field) || !site.courses[course] || !spec.racing.laps.includes(laps) || !(field >= 1 && field <= spec.racing.field)) return 'Not a race we run.';
    const view: RaceView = { id: this.nextId++, site: siteIx, course, laps, raceClass, host: pl.name, phase: 'open', t: spec.racing.open, cars: [] };
    view.cars.push(entry(pl));
    this.races.push({ view, cars: [], field, firstDone: 0, pts: worldLine(site, site.courses[course]) });
    this.tell(`${pl.name} is starting a ${laps}-lap race on the ${site.courses[course].name} at ${svc.name.split(',')[0]}. ${raceClass ? classLabel(raceClass) + '. ' : ''}Enter at the race office within a minute.`);
    this.sendT = 0;
    return null;
  }

  update(dt: number): void {
    if (this.street) {
      const phase = this.street.view.phase;
      if (!this.street.step(dt)) { this.street = undefined; this.ended = true; }
      if (phase !== this.street?.view.phase || this.street?.gateChanged) this.sendT = 0;
    }
    for (const r of this.races) this.step(r, dt);
    const over = this.races.filter((r) => r.view.phase === 'done' && r.view.t <= 0);
    for (const r of over) clearField(this.w, r.cars);
    if (over.length) { this.races = this.races.filter((r) => !over.includes(r)); this.sendT = 0; this.ended = true; }
    // While there's a race (and once more when the last is over), everyone's sent it twice a second.
    if ((this.street || this.races.length || this.ended) && (this.sendT -= dt) <= 0) { this.sendT = SEND_S; this.ended = false; this.sendAll(); }
  }

  /** What a player who's just come in is sent. */
  sendTo(pl: Player): void { pl.send(this.message()); }

  private step(r: Race, dt: number): void {
    const w = this.w, v = r.view;
    if (v.phase === 'open') {
      v.t -= dt;
      v.cars = v.cars.filter((c) => w.players.has(c.pid));
      if (this.cancelEmpty(r) || v.t > 0) return;
      const site = w.city.circuits![v.site];
      const players = v.cars.flatMap((c) => { const pl = w.players.get(c.pid), ped = pl && w.peds.get(pl.pid); return pl && ped && !ped.dead && !pl.jailed ? [{ pid: pl.id, ped, name: pl.name }] : []; });
      if (!players.length) { v.cars = []; this.cancelEmpty(r); return; }
      r.cars = lineUp(w, site, v.course, players, r.field, 0, v.raceClass);
      v.phase = 'grid'; v.t = GRID_S; this.sendT = 0;
      this.show(r);
      return;
    }
    if (v.phase === 'grid') {
      v.t -= dt;
      hold(w, r.cars);
      if (v.t <= 0) { v.phase = 'racing'; v.t = 0; this.sendT = 0; for (const c of r.cars) { c.t.lapStart = 0; const veh = w.vehicles.get(c.veh); if (veh) veh.ctl.handbrake = false; } }
      this.show(r);
      return;
    }
    if (v.phase === 'done') { v.t -= dt; return; }
    v.t += dt;
    const site = w.city.circuits![v.site], line = site.courses[v.course];
    for (const c of r.cars) {
      if (c.done) continue;
      const veh = w.vehicles.get(c.veh), ped = w.peds.get(c.ped);
      if (!veh || !ped || ped.dead || ped.vehicle !== veh.id || ped.seat !== 0 || veh.wrecked || (c.pid && !w.players.has(c.pid))) { c.done = -1; continue; }
      const [u, wv] = toCircuit(site, veh.body.x, veh.body.y);
      const lap = track(c.t, line, u, wv, v.t);
      if (lap > 0) this.lapDone(r, c, Math.round(lap * 1000), line.name);
      c.offT = c.t.off > 6 ? c.offT + dt : 0;
      if (c.offT > OFF_OUT) { c.done = -1; continue; }
      if (c.t.lap >= v.laps) { c.done = Math.round(v.t * 1000); if (!r.firstDone) r.firstDone = v.t; continue; }
      if (!c.pid) this.drive(c, veh, r, dt);
    }
    const running = r.cars.filter((c) => !c.done);
    const playersOut = !r.cars.some((c) => c.pid && !c.done);
    if (!running.length || (r.firstDone && v.t - r.firstDone > AFTER_WIN) || v.t > v.laps * LAP_LIMIT || (playersOut && r.cars.every((c) => !c.pid || c.done))) this.finish(r);
    this.show(r);
  }

  /** A computer driver at the wheel: the line, a lane that changes now and then and moves over for a
   *  car ahead, backing out when stuck. */
  private drive(c: Car, veh: import('../entities').Vehicle, r: Race, dt: number): void {
    if ((c.laneT -= dt) <= 0) { c.laneT = 3 + this.w.rng.next() * 4; c.lane = (this.w.rng.next() - 0.5) * 4; }
    const others = r.cars.flatMap((o) => { const ov = o !== c && this.w.vehicles.get(o.veh); return ov ? [{ body: ov.body, width: ov.spec.width, length: ov.spec.length }] : []; });
    const widest = this.w.city.circuits![r.view.site].courses[r.view.course].width / 2 - 2.5;
    const traffic = raceTraffic(veh.body, veh.spec, r.pts, c.t.i, c.lane, others, widest);
    if (traffic.lane !== c.lane) { c.lane = traffic.lane; c.laneT = 3; }
    if (c.rev > 0) { c.rev -= dt; veh.ctl.throttle = -1; veh.ctl.steer = 0; veh.ctl.handbrake = false; return; }
    const speed = Math.hypot(veh.body.vx, veh.body.vy);
    c.stuck = speed < 2 ? c.stuck + dt : 0;
    if (c.stuck > 2) { c.stuck = 0; c.rev = 1.2; return; }
    raceControls(veh.body, veh.spec, veh.ctl, r.pts, c.speeds!, c.t.i, c.lane, c.pace, this.w.statics.bankAt(veh.body.x, veh.body.y), traffic.speed);
  }

  private lapDone(r: Race, c: Car, ms: number, course: string): void {
    c.last = ms;
    if (!c.best || ms < c.best) c.best = ms;
    if (!c.pid) return;
    const board = (this.board[course] ??= []);
    if (onBoard(board, c.name, ms)) this.w.players.get(c.pid)?.send({ t: 'msg', kind: 'info', text: `${lapClock(ms)}: onto the ${course} board.` } satisfies S2C);
  }

  /** The flag: places, the purse paid, the result told. Whoever's still running is placed by how far
   *  they got, behind everyone who finished (no prize, but not out). */
  private finish(r: Race): void {
    const v = r.view, w = this.w, racing = circuitSpec(w.city.circuits![v.site]).racing!;
    v.phase = 'done'; v.t = RESULTS_S; this.sendT = 0;
    this.show(r);
    const lines: string[] = [];
    v.cars.forEach((c, i) => {
      if (c.done <= 0) return;
      const prize = Math.round(racing.prize * v.laps * (racing.purse[i] ?? 0));
      const pl = c.pid ? w.players.get(c.pid) : undefined;
      if (pl && prize > 0) { pl.cash += prize; pl.send({ t: 'msg', kind: 'money', text: `P${i + 1}: ${$(prize)} prize money.` } satisfies S2C); }
      if (i < 3) lines.push(`${i + 1}. ${c.name}`);
    });
    const course = w.city.circuits![v.site].courses[v.course].name;
    if (lines.length) this.tell(`${course}, ${v.laps} laps: ${lines.join(', ')}.`);
  }

  /** The cars in running order into the view. */
  private show(r: Race): void {
    const line = this.w.city.circuits![r.view.site].courses[r.view.course];
    const order = [...r.cars].sort((a, b) =>
      (b.done > 0 ? 1 : 0) - (a.done > 0 ? 1 : 0) || (a.done > 0 && b.done > 0 ? a.done - b.done : 0)
      || (a.done < 0 ? 1 : 0) - (b.done < 0 ? 1 : 0) || distance(b.t, line) - distance(a.t, line));
    r.view.cars = order.map((c) => ({ pid: c.pid, name: c.name, num: c.num, lap: Math.max(0, c.t.lap), best: c.best, last: c.last, done: c.done, at: c.t.lapStart }));
  }

  /** A race with nobody left in it is called off. */
  private cancelEmpty(r: Race): boolean {
    if (r.view.cars.length) return false;
    r.view.phase = 'done'; r.view.t = 0;
    this.tell('The race was called off: nobody entered.');
    return true;
  }

  private message(): S2C { return { t: 'race', race: this.street?.view ?? this.races.find((r) => r.view.phase !== 'done')?.view ?? this.races[0]?.view ?? null, board: this.board }; }
  private sendAll(): void { const m = this.message(); for (const pl of this.w.players.values()) pl.send(m); }
  private tell(text: string): void { for (const pl of this.w.players.values()) pl.send({ t: 'msg', kind: 'info', text } satisfies S2C); }
}
