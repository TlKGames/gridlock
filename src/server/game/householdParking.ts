import { restrictedCurb } from '../../shared/world/driveway';
import { impoundAt } from '../../shared/world/impound';
// A parked household car has a persistent title even when neither end of its trip is streamed.
import { VEHICLES, ZONES, paletteFor, vehicle, vehicleIndex } from '../../shared/packs';
import { Rng } from '../../shared/rng';
import { buildingAccess } from './ai/commute';
import { parkingFits } from './ai/parking';
import { scheduledLot, type Census, type Resident } from './census';
import { householdCar } from './professions';
import { newVin, type Registration } from './vehicleRegistry';
import type { World } from './world';

const RANGE = 75;

/** A car a household can keep in a bay: on wheels, no trailer, not a rig. */
export const parkable = (id: string): boolean => {
  const spec = VEHICLES[vehicleIndex(id)];
  return spec.movement === 'wheels' && !spec.trailer && spec.length < 7;
};
const cell = (x: number, y: number) => x + ':' + y;

export class HouseholdParking {
  readonly driverByVin = new Map<string, Resident>();
  assignDriver(r: Resident, vin: string) {
    const previous = this.driverByVin.get(vin);
    if (previous && previous !== r) delete previous.commuteVin;
    if (r.commuteVin && this.driverByVin.get(r.commuteVin) === r) this.driverByVin.delete(r.commuteVin);
    r.commuteVin = vin;
    this.driverByVin.set(vin, r);
  }

  private pickups = new Map<string, Resident>();

  releasePickup(r: Resident) {
    if (r.pickupVin && this.pickups.get(r.pickupVin) === r) this.pickups.delete(r.pickupVin);
    delete r.pickupVin;
  }

  reservePickup(r: Resident, vin: string) {
    this.releasePickup(r);
    this.pickups.set(vin, r);
    r.pickupVin = vin;
  }

  available(r: Resident, origin: number, home: number) {
    for (const car of this.w.registry.owned('house:' + r.household) ?? []) {
      const reserved = this.pickups.get(car.vin);
      if (reserved?.deceased) this.releasePickup(reserved);
      else if (reserved && reserved !== r) continue;
      if (car.impoundBay !== undefined || car.stored || car.taken || car.reported || car.holder || car.hp <= 0 || !car.slot?.startsWith('parking:')) continue;
      if (!vehicle(car.model).seats) continue;
      if (car.parkedLot === undefined) {
        const door = buildingAccess(this.w, origin).entrance;
        if (Math.hypot(door.x - car.parked.x, door.y - car.parked.y) > RANGE) continue;
      } else if (car.parkedLot !== origin) continue;
      if (origin !== home && this.driverByVin.get(car.vin) !== r) continue;
      return car;
    }
  }

  private buckets = new Map<string, number[]>();
  private bays = new Map<number, number[]>();
  private curbNeighbours = new Map<number, number[]>();

  constructor(private w: World, census: Census) {
    for (const r of census.residents) {
      if (r.pickupVin && !r.deceased && !this.pickups.has(r.pickupVin)) this.reservePickup(r, r.pickupVin);
      else delete r.pickupVin;
    }
    w.city.parking.forEach((s, i) => {
      if (s.garage || w.registry.dealerAt(s.x, s.y)) return;
      if (impoundAt(w.city, s.lot)) return;
      const key = cell(Math.floor(s.x / RANGE), Math.floor(s.y / RANGE));
      const list = this.buckets.get(key) ?? [];
      list.push(i);
      this.buckets.set(key, list);
    });
    if (census.householdParkingSeeded) {
      for (const r of census.residents) if (r.commuteVin && !r.deceased) this.assignDriver(r, r.commuteVin);
      return;
    }
    const assigned = new Set(census.residents.filter(r => r.commuteVin).map(r => r.household));
    for (const r of census.residents) {
      if (r.deceased || !r.job || r.job.role) continue;
      if (r.commuteVin) { this.assignDriver(r, r.commuteVin); continue; }
      if (assigned.has(r.household)) continue;
      const rng = new Rng(w.seed ^ Math.imul(r.household, 0x85ebca6b));
      const owner = 'house:' + r.household;
      const owned = w.registry.owned(owner);
      const existing = [...owned ?? []].find(v => v.impoundBay === undefined && v.slot?.startsWith('parking:') && vehicle(v.model).seats > 0 && !v.stored && !v.taken && !v.reported);
      if (!existing && owned?.size) continue;
      // What the household can afford, or what the driver's trade needs (packs CARS_BY_MEANS).
      const byMeans = existing ? undefined : householdCar(rng, r, census.households[r.household - 1].means, parkable);
      if (byMeans === null || (byMeans === undefined && !existing && !rng.chance(0.4))) continue;
      const lot = r.occupiedLot ?? scheduledLot(census, r, w.gameMinutes);
      const zone = w.city.blocks[w.city.lots[lot].block].zone;
      const models = ZONES[zone].parked.filter(e => parkable(e.id));
      if (!existing && !byMeans && !models.length) continue;
      const model = existing?.model ?? byMeans ?? rng.weighted(models).id;
      const spec = VEHICLES[vehicleIndex(model)];
      const car = existing ?? { vin: newVin(), model, owner, color: rng.pick(paletteFor(spec.colors)),
        hp: spec.hp, angle: 0, at: { x: 0, y: 0 }, parked: { x: 0, y: 0 }, taken: false, reported: false, disguised: false };
      if (!this.park(car, lot)) continue;
      this.assignDriver(r, car.vin);
      if (!r.walk) r.occupiedLot = lot;
      assigned.add(r.household);
    }
    census.householdParkingSeeded = true;
  }

  private nearby(lot: number) {
    const cached = this.bays.get(lot);
    if (cached) return cached;
    const door = buildingAccess(this.w, lot).entrance;
    const cx = Math.floor(door.x / RANGE), cy = Math.floor(door.y / RANGE);
    const indices: number[] = [];
    const dist = (i: number) => {
      const s = this.w.city.parking[i];
      return (s.x - door.x) ** 2 + (s.y - door.y) ** 2;
    };
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
      for (const i of this.buckets.get(cell(x, y)) ?? []) if (dist(i) <= RANGE ** 2) indices.push(i);
    }
    const score = (i: number) => {
      const parcel = this.w.city.parking[i].lot;
      const publicLot = parcel !== undefined && this.w.city.lots[parcel].use === 'parking';
      return Math.sqrt(dist(i)) - (publicLot ? 25 : 0);
    };
    indices.sort((a, b) => score(a) - score(b));
    this.bays.set(lot, indices);
    return indices;
  }

  private crowdedCurb(index: number, car: Registration) {
    let neighbours = this.curbNeighbours.get(index);
    if (!neighbours) {
      neighbours = [];
      const bay = this.w.city.parking[index];
      const cx = Math.floor(bay.x / RANGE), cy = Math.floor(bay.y / RANGE);
      for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) {
        for (const i of this.buckets.get(cell(x, y)) ?? []) {
          const s = this.w.city.parking[i];
          if (s.angle === bay.angle && Math.hypot(s.x - bay.x, s.y - bay.y) < 12) neighbours.push(i);
        }
      }
      this.curbNeighbours.set(index, neighbours);
    }
    for (const i of neighbours) {
      const occupied = this.w.registry.atSlot('parking:' + i);
      if (occupied && occupied !== car) return true;
    }
    return false;
  }

  park(car: Registration, lot: number): boolean {
    if (car.impoundBay !== undefined || car.taken || car.reported || car.stored || car.holder || this.w.registry.liveVehicle(car.vin)) return false;
    const spec = VEHICLES[vehicleIndex(car.model)];
    for (const i of this.nearby(lot)) {
      const slot = 'parking:' + i;
      const bay = this.w.city.parking[i];
      if (car.slot !== slot && this.w.registry.atSlot(slot)) continue;
      if (bay.lot === undefined && restrictedCurb(this.w.map, bay.x, bay.y, spec.length)) continue;
      if (car.slot === slot) { car.parkedLot = lot; return true; }
      if (this.w.nearestPlayerDist2(bay.x, bay.y) < 70 ** 2) continue;
      // Leave enough room to swing out of a parallel space even at shift change.
      if (bay.lot === undefined && this.crowdedCurb(i, car)) continue;
      const pose = this.w.registry.availableParking(spec,i,car.vin);
      if (!pose || !parkingFits(this.w, spec, pose)) continue;
      if (!this.w.registry.parkHousehold(car, i)) continue;
      car.parkedLot = lot;
      return true;
    }
    return false;
  }
}
