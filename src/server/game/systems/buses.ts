import { pedWith, vehicleIndex } from '../../../shared/packs';
import { feederRoute, type BusRoute } from '../../../shared/world/busRoute';
import { PED_RADIUS, trailerCentre } from '../../../shared/sim/physics';
import { obbVsCircle } from '../../../shared/world/collision';
import { roomAt } from '../ai/doors';
import { pickupDestination } from '../ai/commute';
import { setTask } from '../ai/tasks';
import type { Ped, Player, Vehicle } from '../entities';
import { freeSeat, seatPed, spawnPed, spawnVehicle, unseatPed } from '../factory';
import type { World } from '../world';
import { planRailTrip } from './trains';

const services = new WeakMap<World, { buses: Vehicle[]; queue: Map<number, number> }>();
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function planBusTrip(w: World, p: Ped, allowRailFirst = true) {
  const route = feederRoute(w.city), goal = p.commute;
  if (!route || !goal || p.vehicle || p.collectingVin || p.railTrip) return;
  const nearest = (pt: Point) => route.stops.reduce((best, s, i, all) => distance(pt, s) < distance(pt, all[best]) ? i : best, 0);
  const from = nearest(p.body);
  let to = nearest(goal.entrance);
  if (distance(route.stops[from], p.body) > 140) {
    if (allowRailFirst && distance(route.stops[to], goal.entrance) < 140) {
      const station = w.city.railway!.stations[route.station];
      if (distance(route.stops[to], station.exits[0]) > 180) planRailTrip(w, p, station.exits[0]);
    }
    return;
  }
  if (distance(route.stops[to], goal.entrance) > 170) {
    const rail = w.city.railway!;
    if (!rail.stations.some((s, i) => i !== route.station && s.exits.some(e => distance(e, goal.entrance) < 240))) return;
    to = nearest(rail.stations[route.station].exits[0]);
  }
  if (distance(route.stops[from], route.stops[to]) < 180) return;
  p.busTrip = { from, to, entrance: pickupDestination(w, -1, route.stops[from]) };
}

// Hold the timeout independently of the driver's AI. Traffic replanning can
// reset a driver's timers without the bus or its passengers going anywhere.
const stationary = new WeakMap<Vehicle, Point & { seconds: number }>();
const STALL_SECONDS = 15;
function stopped(bus: Vehicle) {
  const b = bus.body;
  return Math.hypot(b.vx, b.vy) < 0.5 && Math.abs(b.av) < 0.1;
}

function trackStop(w: World, bus: Vehicle, dt: number) {
  if (!stopped(bus)) { stationary.delete(bus); return; }
  let at = stationary.get(bus);
  if (!at || distance(at, bus.body) > 1.5) {
    at = { x: bus.body.x, y: bus.body.y, seconds: 0 };
    stationary.set(bus, at);
  }
  if (at.seconds >= STALL_SECONDS) return;
  at.seconds += dt;
  if (at.seconds >= STALL_SECONDS - 1e-8) {
    at.seconds = STALL_SECONDS;
    for (const id of bus.seats) {
      const player = w.peds.get(id)?.player;
      if (player) w.notify('info', 'Bus delayed. Use Action to get off at the curb.', player);
    }
  }
}

function clearExit(w: World, x: number, y: number) {
  if (w.map.onRoad(x, y) || w.map.isWater(x, y) || roomAt(w, x, y) ||
      w.map.onRoad(x - PED_RADIUS, y) || w.map.onRoad(x + PED_RADIUS, y) ||
      w.map.onRoad(x, y - PED_RADIUS) || w.map.onRoad(x, y + PED_RADIUS) ||
      w.statics.resolveCircle({ x, y }, PED_RADIUS, 0, true)) return false;
  const foot = { x, y, r: PED_RADIUS + 0.1 };
  let busy = false;
  w.vehiclesNear(x, y, 25, v => {
    const b = v.body, spec = v.spec;
    if (busy || b.alt > 2) return;
    if (obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle), spec.length / 2, spec.width / 2, foot)) busy = true;
    if (spec.trailer) {
      const t = trailerCentre(b, spec, v.trailer);
      if (obbVsCircle(t.x, t.y, Math.cos(v.trailer), Math.sin(v.trailer), spec.trailer.length / 2, spec.trailer.width / 2, foot)) busy = true;
    }
  });
  if (busy) return false;
  // The pedestrian index still omits riders who stepped off earlier this tick.
  for (const p of w.peds.values()) {
    if (!p.vehicle && Math.abs(x - p.body.x) < 0.8 && distance(foot, p.body) < 0.8) return false;
  }
  return true;
}

function exitPoint(w: World, bus: Vehicle, stop?: Point): Point | undefined {
  if (stop) {
    // The feeder serves horizontal curbs. Stay close to the marked stop.
    for (let i = 0; i <= 12; i++) {
      const dx = Math.ceil(i / 2) * (i % 2 ? 0.9 : -0.9);
      for (const dy of [0, 0.55, -0.55, 1.1, -1.1]) {
        const x = stop.x + dx, y = stop.y + dy;
        if (clearExit(w, x, y)) return { x, y };
      }
    }
    return;
  }
  // Between stops scan outwards to the first clear roadside, including the
  // corners of intersections. Never jump to the scheduled stop or through walls.
  const b = bus.body;
  for (let r = bus.spec.width / 2 + 1; r <= 17; r += 1) {
    for (let i = 0; i < 16; i++) {
      const angle = b.angle + Math.PI / 2 + i * Math.PI / 8;
      const x = b.x + r * Math.cos(angle), y = b.y + r * Math.sin(angle);
      if (clearExit(w, x, y) && !w.statics.raycast(b.x, b.y, x, y, 1, true)) return { x, y };
    }
  }
}

function alight(w: World, p: Ped, bus: Vehicle, stop?: Point) {
  const exit = exitPoint(w, bus, stop);
  if (!exit) {
    if (p.player) w.notify('info', 'No clear curb nearby. Try again when there is space.', p.player);
    return false;
  }
  unseatPed(w, p, false);
  Object.assign(p.body, { x: exit.x, y: exit.y, vx: 0, vy: 0, alt: 0 });
  delete p.arrivedAt;
  delete p.busTrip;
  if (p.ai) { setTask(p, 'wander'); planRailTrip(w, p); }
  return true;
}

function board(w: World, p: Ped, bus: Vehicle) {
  const seat = freeSeat(bus, 1);
  if (seat < 1 || (!p.player && seat === bus.seats.length - 1)) return false;
  seatPed(w, p, bus, seat);
  if (p.player) w.notify('info', `On ${feederName(w)}. Use Action at a stop to get off.`, p.player);
  return true;
}

/** "the L feeder bus": named after the railway line it feeds (RailSpec.line). */
const feederName = (w: World): string => w.city.railway ? `the ${w.city.railway.spec.line} feeder bus` : 'the feeder bus';

function spawn(w: World, route: BusRoute, index: number) {
  const s = route.stops[index], road = w.city.segs[s.road];
  const angle = s.y > road.y0 ? 0 : Math.PI;
  const bus = spawnVehicle(w, vehicleIndex('bus'), s.lane.x, s.lane.y, angle, -1, { publicService: true });
  const driver = spawnPed(w, pedWith('civilian'), bus.body.x, bus.body.y);
  seatPed(w, driver, bus, 0);
  setTask(driver, 'drive');
  bus.persistent = true;
  bus.feeder = { next: index, dwell: 8 };
  return bus;
}

export function updateBuses(w: World, dt: number) {
  const route = feederRoute(w.city);
  if (!route) return;
  let service = services.get(w);
  if (!service) {
    service = { buses: [spawn(w, route, 0), spawn(w, route, Math.floor(route.stops.length / 2))], queue: new Map() };
    services.set(w, service);
  }
  for (const [id, si] of service.queue) {
    const pl = w.players.get(id), p = pl && w.peds.get(pl.pid);
    if (!p || p.dead || p.vehicle || distance(p.body, route.stops[si]) > 6) service.queue.delete(id);
  }
  // Preserve pedestrian insertion order when multiple buses dwell together.
  // Alighting can remove a bus trip, so recheck eligibility at each bus.
  let waiting: Ped[] | undefined;
  for (const [i, bus] of service.buses.entries()) {
    const state = bus.feeder;
    if (!state || !w.vehicles.has(bus.id) || bus.wrecked || bus.burning >= 0 || !w.peds.get(bus.seats[0]) || w.peds.get(bus.seats[0])!.dead) {
      if (state) {
        delete bus.feeder; bus.persistent = false;
        for (const pid of bus.seats.slice(1)) {
          const p = w.peds.get(pid);
          if (p) { unseatPed(w, p, true); delete p.busTrip; }
        }
      }
      const stop = route.stops[(i + 1) % route.stops.length];
      let busy = false;
      w.vehiclesNear(stop.lane.x, stop.lane.y, 15, () => busy = true);
      if (!busy) service.buses[i] = spawn(w, route, (i + 1) % route.stops.length);
      continue;
    }
    const stop = route.stops[state.next];
    if (state.dwell <= 0) {
      if (distance(bus.body, stop.lane) > 3 || Math.hypot(bus.body.vx, bus.body.vy) > 2) {
        trackStop(w, bus, dt);
        continue;
      }
      stationary.delete(bus);
      state.dwell = 8;
      for (const id of bus.seats) {
        const pl = w.peds.get(id)?.player;
        if (pl) w.notify('info', stop.name + ' · Use Action to get off.', pl);
      }
    }
    for (let seat = 1; seat < bus.seats.length; seat++) {
      const pid = bus.seats[seat];
      if (!pid) continue;
      const p = w.peds.get(pid);
      // With the curb full the remaining riders cannot land this tick either.
      if (p?.busTrip?.to === state.next && !alight(w, p, bus, stop)) break;
    }
    for (const [id, si] of service.queue) {
      const pl = w.players.get(id), p = pl && w.peds.get(pl.pid);
      if (si === state.next && p && board(w, p, bus)) service.queue.delete(id);
    }
    const seat = freeSeat(bus, 1);
    if (seat > 0 && seat < bus.seats.length - 1) {
      if (!waiting) {
        waiting = [];
        for (const p of w.peds.values()) if (p.busTrip && !p.vehicle) waiting.push(p);
      }
      for (const p of waiting) {
        if (p.busTrip?.from === state.next && !p.vehicle && !p.dead && !p.down && p.ai?.task === 'wander' &&
            distance(p.body, stop) < 5 && !board(w, p, bus)) break;
      }
    }
    state.dwell -= dt;
    if (state.dwell <= 0) state.next = (state.next + 1) % route.stops.length;
  }
}

export function busEnter(w: World, pl: Player, p: Ped) {
  const service = services.get(w), route = feederRoute(w.city);
  if (!route || !service) return false;
  const si = route.stops.findIndex(s => distance(s, p.body) < 4);
  if (si < 0) return false;
  const bus = service.buses.find(v => v.feeder?.next === si && v.feeder.dwell > 0);
  if (!bus || !board(w, p, bus)) {
    service.queue.set(pl.id, si);
    w.notify('info', `Waiting for ${feederName(w)}.`, pl);
  }
  return true;
}

export function busLeave(w: World, pl: Player, p: Ped, v: Vehicle) {
  const state = v.feeder!;
  const at = stationary.get(v);
  if (state.dwell > 0) alight(w, p, v, feederRoute(w.city)!.stops[state.next]);
  else if (at && at.seconds >= STALL_SECONDS && stopped(v) && distance(at, v.body) <= 1.5) alight(w, p, v);
  else w.notify('info', 'Wait for the next bus stop to get off.', pl);
}

/** Stops where a service bus will next exchange riders, even outside player interest. */
export function approachingBusStops(w: World): Set<number> {
  return new Set(services.get(w)?.buses.flatMap(v => v.feeder ? [v.feeder.next] : []));
}

export function otherBusPassengers(bus: Vehicle, observer: number): number {
  return bus.seats.slice(1).filter(id => id && id !== observer).length;
}

export function busPositions(w: World): [number, number][] {
  return services.get(w)?.buses.filter(b => b.feeder).map(b => [Math.round(b.body.x), Math.round(b.body.y)]) ?? [];
}
