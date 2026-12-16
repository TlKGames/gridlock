// A regional trip joins existing traffic. A timetable never creates a private
// train or bus. Boarding, capacity, stops and transfers belong to city services.
import { RULES, VEHICLES } from '../../shared/packs';
import { feederRoute } from '../../shared/world/busRoute';
import { destination, pickupDestination, type Destination } from './ai/commute';
import { laneOf } from './ai/route';
import { setTask } from './ai/tasks';
import { parkingFits } from './ai/parking';
import { removeVehicle, seatPed, spawnVehicle } from './factory';
import type { Ped } from './entities';
import type { OutsideWorker } from './outsideWorkers';
import type { World } from './world';

type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export interface RegionalLeg {
  mode: 'car' | 'bus' | 'train';
  from: number;
  to: number;
  start: Point;
  minutes: number;
  name: string;
  angle?: number;
  car?: number;
  pickup?: Destination;
}

export function regionalLeg(w: World, r: OutsideWorker, work: Destination): RegionalLeg | undefined {
  const config = RULES.regionalCommute;
  if (!config) return;
  const rail = w.city.railway, slot = r.id % 1000;
  const to = rail?.stations.findIndex(s => s.name === r.entry) ?? -1;
  if (rail?.strip && to >= 0 && rail.tracks.length && rail.spec.cars && rail.spec.trains && rail.spec.speed > 0 &&
      rail.stations.length > 1 && VEHICLES.some(v => v.id === rail.spec.car) && slot % 3 !== 0) {
    const feeder = slot % 3 === 2 && VEHICLES.some(v => v.id === 'bus') && feederRoute(w.city);
    if (feeder && feeder.stops.length > 1 && feeder.station !== to) {
      const transfer = rail.stations[feeder.station]?.exits[0];
      if (transfer) {
        const stops = feeder.stops;
        const end = stops.reduce((a, s, i) => distance(s, transfer) < distance(stops[a], transfer) ? i : a, 0);
        const from = stops.reduce((a, s, i) => distance(s, transfer) > distance(stops[a], transfer) ? i : a, 0);
        if (from !== end && distance(stops[end], transfer) < 160) {
          const seconds = distance(stops[from], stops[end]) / 8 + distance(transfer, stops[end]) / 1.4 +
            Math.abs(rail.stations[to].a - rail.stations[feeder.station].a) / rail.spec.speed + 270;
          return { mode: 'bus', from, to: end, start: stops[from], name: stops[from].name,
            minutes: Math.ceil(seconds * RULES.gameMinutesPerSecond) };
        }
      }
    }
    const from = to === 0 ? 1 : to - 1, origin = rail.stations[from];
    if (origin?.exits.length) return { mode: 'train', from, to, start: origin.exits[0], name: origin.name,
      minutes: Math.ceil((Math.abs(origin.a - rail.stations[to].a) / rail.spec.speed + 225) * RULES.gameMinutesPerSecond) };
  }
  // Enter on a connected road, facing the workplace, with room to join the lane.
  const parking = destination(w, work.lot);
  const street = parking.parkingStreet ?? work.street;
  if (!street || street.trail || street.bridge || !VEHICLES.some(v => v.id === config.car)) return;
  const side = street.axis === 'h' ? parking.pullOver.y - street.y0 : street.x0 - parking.pullOver.x;
  const dir = side >= 0 ? 1 : -1;
  let road = street;
  for (let i = 0; i < 2; i++) {
    const node = dir === 1 ? road.a : road.b;
    const next = w.city.nodes[node].segs.map(k => w.city.segs[k]).find(s =>
      s.axis === road.axis && !s.trail && !s.bridge && !s.alley && (dir === 1 ? s.b : s.a) === node);
    if (!next) break;
    road = next;
  }
  const lane = laneOf(w, road, dir, road.lanes - 1);
  const start = { x: (lane.sx + lane.ex) / 2, y: (lane.sy + lane.ey) / 2 };
  if (distance(start, work.entrance) < 20) return;
  return { mode: 'car', from: road.id, to: street.id, start, angle: Math.atan2(lane.hy, lane.hx),
    name: 'Road ' + road.id, minutes: Math.ceil((distance(start, work.entrance) / 8 + 55) * RULES.gameMinutesPerSecond) };
}

export function enterRegion(w: World, p: Ped, leg: RegionalLeg, work: Destination): boolean {
  p.commute = work;
  if (leg.mode === 'car') {
    const type = VEHICLES.findIndex(v => v.id === RULES.regionalCommute?.car);
    if (type < 0 || !parkingFits(w, VEHICLES[type], { ...leg.start, angle: leg.angle! })) return false;
    // Transient regional plates must not take a local household's parking or duplicate on reload.
    const v = spawnVehicle(w, type, leg.start.x, leg.start.y, leg.angle!, -1, { publicService: true });
    leg.car = v.id;
    v.persistent = true;
    p.commute = destination(w, work.lot);
    seatPed(w, p, v, 0);
    setTask(p, 'drive');
  } else {
    const ride = { from: leg.from, to: leg.to, entrance: pickupDestination(w, -1, leg.start) };
    if (leg.mode === 'train') p.railTrip = ride;
    else p.busTrip = ride;
  }
  return true;
}

export function headHome(w: World, p: Ped, leg: RegionalLeg): void {
  delete p.arrivedAt;
  const end = pickupDestination(w, -2, leg.start);
  end.urgentPickup = false;
  p.commute = end;
  if (leg.mode === 'car') {
    const v = leg.car && w.vehicles.get(leg.car);
    if (!v || v.wrecked || v.seats.some(Boolean)) return;
    leg.pickup = pickupDestination(w, -3, { x: v.body.x, y: v.body.y });
    p.commute = leg.pickup;
    return;
  }
  const rail = w.city.railway, feeder = feederRoute(w.city);
  const from = rail?.stations.findIndex(s => s.name === p.outside?.entry) ?? -1;
  const exit = rail?.stations[from]?.exits[p.outside!.exit];
  if (exit && from >= 0) p.railTrip = { from, to: leg.mode === 'bus' && feeder ? feeder.station : leg.from,
    entrance: pickupDestination(w, -1, exit) };
}

export function collectCar(w: World, p: Ped, leg: RegionalLeg): void {
  if (p.vehicle && p.vehicle === leg.car) {
    const car = w.vehicles.get(p.vehicle);
    if (car && distance(car.body, leg.start) < 18) p.arrivedAt = -2;
    return;
  }
  if (!leg.pickup || p.vehicle) return;
  const v = leg.car && w.vehicles.get(leg.car);
  const available = v && !v.wrecked && !v.seats.some(Boolean) && !v.towedBy;
  if (available && distance(v.body, p.body) > 4 && p.arrivedAt !== -3) return;
  delete leg.pickup;
  delete p.arrivedAt;
  p.commute = pickupDestination(w, -2, leg.start);
  if (available && distance(v.body, p.body) < 5) {
    v.serviceGoal = { ...leg.start, returning: true };
    seatPed(w, p, v, 0);
    setTask(p, 'drive');
  }
}

export function releaseCar(w: World, leg?: RegionalLeg): void {
  if (!leg?.car) return;
  const v = w.vehicles.get(leg.car);
  if (v && !v.seats.some(Boolean) && !v.towedBy) removeVehicle(w, v);
  else if (v) v.persistent = false;
  delete leg.car; delete leg.pickup;
}
