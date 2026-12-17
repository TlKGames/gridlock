// Seat permissions for a known VIN. Probing an unloaded registration must never
// materialize it, release its bay, consume a key or alter a theft report.
import { canClaim } from './systems/rampJobs';
import type { Ped, Player, Vehicle } from './entities';
import { initialLock, type CarSkill } from './vehicleLocks';
import { holdsKey } from './items/gear';
import type { Registration } from './vehicleRegistry';
import type { World } from './world';

type Target = Vehicle | Registration;
type Assignment = 'mission' | 'valet' | 'loaner';
type Role = Assignment | 'owner' | 'service' | 'key' | 'passenger' | 'stranger' | 'restricted';
export interface Access {
  role: Role;
  enter: boolean;
  ignition: boolean;
  reason?: string;
  challenge?: CarSkill;
}

export function keeper(p: Ped): string | undefined {
  if (p.player) return 'player:' + p.player.ownerKey;
  if (p.resident) return 'house:' + p.resident.household;
}

// The registry keeps the same object through streaming. Unregistered house
// vehicles live only for the event. Neither form of permission goes in a save.
export class VehicleGrants {
  readonly reservations = new WeakSet<Target>();
  readonly assignments = new WeakMap<Target, { driver: number; role: Assignment }>();
}
const identity = (w: World, target: Target) => w.registry.find(target.vin) ?? target;

export function reserveAtTrack(w: World, target: Target, hold: boolean): void {
  const key = identity(w, target);
  const live = w.registry.liveVehicle(target.vin) ?? ('body' in target ? target : undefined);
  if (hold) {
    w.registry.grants.reservations.add(key);
    if (live) live.raceReserved = true;
  } else {
    w.registry.grants.reservations.delete(key);
    if (live) delete live.raceReserved;
  }
}

export const reservedAtTrack = (w: World, target: Target) => w.registry.grants.reservations.has(identity(w, target));

export function assignDriver(w: World, v: Vehicle, driver: number, role: Assignment): void {
  w.registry.grants.assignments.set(identity(w, v), { driver, role });
  v.authorizedDriver = driver;
}

export function releaseDriver(w: World, target: Target, role: Assignment): void {
  const key = identity(w, target), grant = w.registry.grants.assignments.get(key);
  const v = w.registry.liveVehicle(target.vin) ?? ('body' in target ? target : undefined);
  if (grant?.role !== role) return;
  w.registry.grants.assignments.delete(key);
  if (v?.authorizedDriver === grant.driver) delete v.authorizedDriver;
}

export const assigned = (w: World, target: Target) => w.registry.grants.assignments.get(identity(w, target));

/** A registered owner always takes precedence over a reused live player ID. */
export function ownsCar(w: World, pl: Player, v: Vehicle): boolean {
  const r = w.registry.get(v);
  return r ? r.owner === 'player:' + pl.ownerKey : v.owner === pl.id;
}

export function inTransit(r: Registration): boolean {
  return r.impoundBay !== undefined && r.slot !== 'parking:' + r.impoundBay;
}

const deny = (reason: string): Access => ({ role: 'restricted', enter: false, ignition: false, reason });
const permit = (role: Role): Access => ({ role, enter: true, ignition: role !== 'passenger' });

export function vehicleAccess(w: World, p: Ped, target: Target, seat = 0): Access {
  if (!Number.isInteger(seat) || seat < 0) return deny('Invalid seat.');
  const r = w.registry.find(target.vin);
  const v = w.registry.liveVehicle(target.vin) ?? ('body' in target ? target : undefined);
  if (p.dead || ('body' in target ? w.vehicles.get(target.id) !== target : r !== target)) return deny('Vehicle unavailable.');
  if (r?.stored || (v ? v.wrecked || v.burning >= 0 : !r || r.hp <= 0)) return deny('Vehicle unavailable.');
  if (v?.voyageDock) return deny('Board the Bayhaven Loop at the pier.');
  if (v?.towedBy || v?.recoveryDriver || (r && inTransit(r))) return deny('Vehicle in recovery.');
  if (v?.raceReserved || w.registry.grants.reservations.has(r ?? target)) return deny('The speedway is holding this car until results clear.');
  const owner = r ? keeper(p) === r.owner : !!p.player && v?.owner === p.player.id;
  if (r?.impoundBay !== undefined && !owner) return deny('Only the registered owner can collect this vehicle.');
  const grant = w.registry.grants.assignments.get(r ?? target);
  const driver = v?.seats[0] ? w.peds.get(v.seats[0]) : undefined;
  const job = v && w.rampJobs.get(v.id);
  if (job) {
    if (seat === 0 && p.player && (job.driver === p.player || canClaim(w, job, p.player))) return permit('service');
    return deny('This vehicle is assigned to the ramp crew.');
  }
  if (seat > 0) {
    if (!v || seat >= v.seats.length || v.seats[seat] || !driver?.player || v.raceLoaner || grant?.role === 'valet') {
      return deny('Passenger seat unavailable.');
    }
    return permit('passenger');
  }
  if (v?.skipper) return v.skipper===p.player?.ownerKey ? permit('owner') : deny('Only the registered skipper can take the helm.');
  if (driver?.player && driver !== p) return deny('The driver seat is occupied.');
  if (grant) {
    if (grant.driver === p.id) return permit(grant.role);
    return deny(grant.role === 'loaner' ? 'This loaner is assigned to another racer.'
      : grant.role === 'valet' ? 'Wait for the valet to park.' : 'This vehicle is assigned to the mission driver.');
  }
  if (v?.raceLoaner) return deny('This car belongs to the speedway.');
  if (owner) return permit('owner');
  // Ranch sleigh teams are shared, including after parking the runners.
  if (!r && v?.spec.roles.includes('sleighTeam') && !v.owner) return permit('service');
  if (v?.authorizedDriver === p.id) return permit('service');
  if (p.player && holdsKey(p.player.gear, target.vin)) return permit('key');
  // A returning driver keeps the same stolen vehicle. A key never erases its report.
  if (p.player && !v?.publicService && !(r ? r.taken && r.lastDriver === keeper(p) : v?.stolenBy === p.player.id)) {
    const lock = r ? r.lock : v && (v.lock ?? initialLock(v.vin, v.spec.id));
    if (lock === 'locked') {
      return { role: 'stranger', enter: false, ignition: false, challenge: 'lockpicking', reason: 'Locked' };
    }
    if (lock && !driver) {
      return { role: 'stranger', enter: true, ignition: false, challenge: 'hotwiring', reason: 'Hot-wiring required' };
    }
  }
  return permit('stranger');
}
