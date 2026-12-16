// A race's cars (systems/races.ts): lining the field up on the grid behind the start/finish line, two
// by two, players in the car they drove in (or one the circuit lends them), the computer drivers
// filling it out; holding them there until the green; and clearing the computer drivers away after.
import { pedIndex, type RaceClass, vehicleIndex } from '../../../shared/packs';
import { eligible, newTracker, rating, type Tracker } from '../../../shared/race';
import { emptyControls } from '../../../shared/sim/physics';
import { type CircuitSite, circuitSpec, toWorld } from '../../../shared/world/circuit';
import type { CourseLine } from '../../../shared/world/circuitTrack';
import type { Ped, Vehicle } from '../entities';
import { removePed, removeVehicle, seatPed, spawnPed, spawnVehicle, unseatPed } from '../factory';
import { assignDriver, releaseDriver, reserveAtTrack } from '../vehicleAccess';
import type { World } from '../world';
import { cornerSpeeds } from './raceDriver';

type Pt = [number, number];

/** A car in a race. `pid`: its player's id (0 a computer driver); `ped`/`veh`: who's driving it and
 *  in what; `num` its number; lap times in ms; `done` its finishing time (ms, -1 out of the race);
 *  the computer driver's lane, pace, how long it's been stuck and backing out. `grid`: its spot. */
export interface Car {
  pid: number; ped: number; veh: number; name: string; num: number; t: Tracker;
  best: number; last: number; done: number; loaner: boolean; reserved?: number; reservedVin?: string; offT: number;
  lane: number; laneT: number; pace: number; stuck: number; rev: number; speeds?: Float32Array;
  grid: { x: number; y: number; angle: number };
}

/** How far apart the grid's rows are (points of the line: 4 m each) and its columns (m either side). */
const ROW = 3, COLUMN = 3.4;
/** How near its car's limit a computer driver goes (raceDriver.ts `pace`), drawn for each: on the oval
 *  the cars run out of speed before grip, so the field only strings out below ~0.94 (a lap there is
 *  about 42 s at the top, 47 s at the bottom). */
const PACE = [0.86, 0.98];

/** A course's line on the map. */
export const worldLine = (site: CircuitSite, line: CourseLine): Pt[] => line.pts.map(([u, w]) => toWorld(site, u, w));

/** Grid spot k: two columns, the rows back from the line. */
function spot(pts: Pt[], k: number): { x: number; y: number; angle: number; i: number } {
  const n = pts.length, i = (n - 2 - Math.floor(k / 2) * ROW + n) % n, p = pts[i], q = pts[(i + 1) % n];
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, side = k % 2 ? COLUMN : -COLUMN;
  return { x: p[0] - (dy / l) * side, y: p[1] + (dx / l) * side, angle: Math.atan2(dy, dx), i };
}

/** Puts a car on its spot, stopped. */
export function park(v: Vehicle, g: { x: number; y: number; angle: number }): void {
  v.body.x = g.x; v.body.y = g.y; v.body.angle = g.angle;
  v.body.vx = v.body.vy = v.body.av = 0;
  v.ctl = { ...emptyControls(), handbrake: true };
}

/** Whether a player can race the vehicle they're driving: a car on wheels. */
const raceable = (v: Vehicle | undefined): v is Vehicle => !!v && v.spec.movement === 'wheels' && !v.spec.trailer && !v.spec.gaits && !v.wrecked;

/** Lines the field up: each player (by ped) in their own car or a lent one, then computer drivers to
 *  `field` cars in all. The cars, in grid order (the players at the back, as entries come in late). */
export function lineUp(w: World, site: CircuitSite, course: number, players: { pid: number; ped: Ped; name: string }[], field: number, now: number, raceClass?: RaceClass): Car[] {
  const spec = circuitSpec(site), racing = spec.racing!, line = site.courses[course], pts = worldLine(site, line);
  const lent = vehicleIndex(racing.cars[line.kind]);
  const npcs = Math.max(0, Math.min(racing.field, field) - players.length);
  const cars: Car[] = [];
  const names = [...racing.names];
  for (let k = 0; k < npcs + players.length; k++) {
    const g = spot(pts, k), pl = k >= npcs ? players[k - npcs] : undefined;
    let v: Vehicle, ped: Ped, loaner = false, reserved: number | undefined;
    if (pl) {
      ped = pl.ped;
      const own = ped.vehicle && ped.seat === 0 ? w.vehicles.get(ped.vehicle) : undefined;
      // Use the live vehicle and its actual parts at grid time, never a signup estimate.
      const score = raceable(own) ? rating(own.spec, own.mods) : undefined;
      if (own && score !== undefined && eligible(score, raceClass)) {
        v = own;
        v.raceLimit = raceClass?.maxRating;
      } else {
        const reason = score !== undefined && raceClass
          ? `Rating ${score} exceeds the ${raceClass.name} limit of ${raceClass.maxRating}.`
          : own ? 'This vehicle cannot race.' : 'You were not driving at grid time.';
        if (ped.vehicle) unseatPed(w, ped, false);
        if (own && score !== undefined && !own.seats.some(Boolean)) {
          reserveAtTrack(w, own, true);
          reserved = own.id;
          park(own, own.body);
        }
        // A house car has no resident registration, and is exempt on every course.
        v = spawnVehicle(w, lent, g.x, g.y, g.angle, -1, { publicService: true });
        v.raceLoaner = true;
        assignDriver(w, v, ped.id, 'loaner');
        v.persistent = true;
        seatPed(w, ped, v, 0);
        loaner = true;
        w.players.get(pl.pid)?.send({ t: 'msg', kind: 'info', text: `${reason} The speedway lent you a ${v.spec.name}.` });
      }
    } else {
      v = spawnVehicle(w, lent, g.x, g.y, g.angle, -1, { publicService: true });
      v.raceLoaner = true;
      ped = spawnPed(w, pedIndex(racing.driver), g.x, g.y, g.angle, false);
      ped.persistent = true;
      seatPed(w, ped, v, 0);
      v.persistent = true;
      v.scripted = true;
    }
    park(v, g);
    const name = pl ? pl.name : names.splice(Math.floor(w.rng.next() * names.length), 1)[0] ?? `Driver ${k + 1}`;
    cars.push({
      pid: pl?.pid ?? 0, ped: ped.id, veh: v.id, name, num: k + 1, t: newTracker(g.i, now),
      best: 0, last: 0, done: 0, loaner, reserved, reservedVin: reserved === undefined ? undefined : w.vehicles.get(reserved)?.vin, offT: 0,
      lane: (k % 2 ? 1 : -1) * 2, laneT: 2 + w.rng.next() * 3, pace: PACE[0] + w.rng.next() * (PACE[1] - PACE[0]), stuck: 0, rev: 0,
      speeds: pl ? undefined : cornerSpeeds(pts, v.spec, (x, y) => w.statics.bankAt(x, y)),
      grid: g,
    });
  }
  return cars;
}

/** Holds the field on the grid until the green. */
export function hold(w: World, cars: Car[]): void {
  for (const c of cars) {
    const v = w.vehicles.get(c.veh);
    if (v && Math.hypot(v.body.x - c.grid.x, v.body.y - c.grid.y) > 0.6) park(v, c.grid);
    else if (v) { v.body.vx = v.body.vy = v.body.av = 0; }
  }
}

/** Return the circuit fleet after results. Never move someone who left their loaner. */
export function clearField(w: World, cars: Car[]): void {
  for (const c of cars) {
    const p = w.peds.get(c.ped), v = w.vehicles.get(c.veh);
    if (!c.pid && p) removePed(w, p);
    if (c.pid && !c.loaner) {
      if (v) delete v.raceLimit;
      continue;
    }
    const record = c.reservedVin && w.registry.find(c.reservedVin);
    const original = record ? w.registry.liveVehicle(record.vin) : c.reserved === undefined ? undefined : w.vehicles.get(c.reserved);
    if (record) reserveAtTrack(w, record, false);
    else if (original) reserveAtTrack(w, original, false);
    if (original) {
      if (v && p && !p.dead && p.vehicle === v.id && p.seat === 0 && w.players.get(c.pid)?.pid === p.id
          && !original.wrecked && original.burning < 0 && !original.towedBy && !original.seats.some(Boolean)) seatPed(w, p, original, 0);
    }
    if (v) { releaseDriver(w, v, 'loaner'); removeVehicle(w, v); }
  }
}
