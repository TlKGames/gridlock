import { restorePlane } from './hangars';
import { initialLock } from './vehicleLocks';
import { assigned, keeper, reservedAtTrack, VehicleGrants } from './vehicleAccess';
import { fitsFlatbed } from '../../shared/sim/wheelLift';
import { parks } from '../../shared/sim/kinds';
import { needsMultiple, parkingFootprint } from './ai/parkingFootprint';
import { restrictedCurb } from '../../shared/world/driveway';
// The room keeps the registration when a parked vehicle leaves an observer's simulation.
import { parkingSteps, occupiedParking, parkedAngle, parkingFits, vehicleBoxes } from './ai/parking';
import { aiNow, uuid } from './determinism';
import { rectContains, type Rect } from '../../shared/math';
import type { Census } from './census';
import { obstructsRoad } from './ai/roadObstruction';
import { heavyImpound, impound, impoundAt } from '../../shared/world/impound';
import type { VehicleSpec } from '../../shared/packs/types';
import { RULES, SERVICES, VEHICLES, vehicle } from '../../shared/packs';
import type { Ped, Vehicle } from './entities';
import { spawnVehicle } from './factory';
import { allFresh, packParts, unpackParts } from '../../shared/sim/parts';
import { wornBefore } from '../../shared/tack';
import type { World } from './world';
import type { ParkSpot } from '../../shared/world/cityTypes';

type Spot = { x: number; y: number };

export interface Registration {
  hangar?: { key: string; recover: boolean };
  fuel?: number; // percentage by VIN, omitted for a full tank and on pre-fuel saves
  lock?: import('./vehicleLocks').DoorLock;
  vin: string; model: string; color: number; hp: number; angle: number; at: Spot;
  owner: string; parked: Spot; taken: boolean; reported: boolean; disguised: boolean;
  stored?: boolean; slot?: string; parkingSpaces?: number[]; parkedLot?: number;
  towReservation?: number; // Dispatched, awaiting pickup.
  impoundBay?: number; // In transit to the yard or awaiting collection.
  freight?: Pick<Registration,'vin'|'owner'|'color'|'hp'|'taken'|'reported'|'disguised'>;
  trailerAngle?: number;
  trailerBay?: number; // Second bay reserved before dispatching to an intact rig.
  recoveryMate?: string; // Cab and trailer to reunite for a household pickup.
  holder?: string; lastDriver?: string;
  /** What's wrong with it besides its health: its parts (shared/sim/parts.ts packParts) and the
   *  dents per side; absent, nothing. */
  parts?: number[]; dents?: number[];
  /** A horse's fitted tack (shared/tack.ts), kept while it's stabled or parked. */
  tack?: import('../../shared/tack').HorseTack;
  /** A horse riding in a horse trailer: the trailer's VIN (systems/horseboxes.ts). Kept `stored`
   *  till it's whistled down the ramp. */
  boxedIn?: string;
  /** Stored in a numbered ranch stall. Order chooses the most recently boarded mount. */
  stable?: { place: number; bay: number; order: number };
  /** What a tuning garage has done to it (shared/garage.ts). */
  mods?: import('../../shared/packs/garageTypes').CarMods;
  /** A player's car: which of their cars it is (the id their saved mods know it by, CarModsOf.id),
   *  the same in every room and save (systems/carMods.ts applyMods). */
  car?: string;
  /** A snowmobile kept for winter (systems/sledYards.ts), its owner the yard it's kept in
   *  (`farm:<lot>`, `home:<lot>`): put away out of season. `ride`: one a resident took out riding
   *  (owner `ride:<household>`), gone with the snow. Neither counts as a household's car. */
  yard?: 'yard' | 'ride';
}
export const newVin = () => uuid();
export { keeper } from './vehicleAccess';

const parkingMillimetres = (x: number, y: number) => Math.round(x*1000) + ',' + Math.round(y*1000);

export class VehicleRegistry {
  readonly grants = new VehicleGrants();
  private records = new Map<string, Registration>();
  /** Traffic whose offscreen trip ended with no free bay. Keep the VIN until a bay opens. */
  private pendingParking = new Map<Registration, Generator<void, void>>();
  private parkingRetry = new WeakMap<Registration, number>();
  private live = new Map<string, Vehicle>();
  private byOwner = new Map<string, Set<Registration>>();

  private households: number[] = [];
  private districts = new Map<number, number[]>();
  private dealerLots: Rect[] = [];
  private parkingIndices = new Map<string, number>();
  private adjacentParking = new Map<string, number>();
  private towClaims = new Map<number, Registration>();
  private slots = new Map<string, Registration>();

  constructor(private w: World) {
    const city = w.city;
    city.parking.forEach((spot, i) => {
      this.parkingIndices.set(spot.x + ',' + spot.y, i);
      this.adjacentParking.set(parkingMillimetres(spot.x, spot.y), i);
    });
    this.dealerLots = city.services.filter(p => SERVICES[p.spec].verb === 'dealer').map(p => city.lots[p.lot].rect);
  }

  setCensus(census: Census): void {
    const { city } = this.w;
    const lived = census.households.filter(h => !h.gone && !h.owner && !h.sale && !h.let && !h.tenant);
    this.households = lived.map(h => h.id);
    this.districts.clear();
    for (const h of lived) {
      const district = city.blocks[city.lots[h.lot].block].district;
      let ids = this.districts.get(district);
      if (!ids) this.districts.set(district, ids = []);
      ids.push(h.id);
    }
  }
  liveVehicle(vin: string) { return this.live.get(vin); }
  /** A new record that isn't out in the world yet (systems/sledYards.ts). */
  keep(r: Registration): void { this.index(r); }
  parkingIndex(x: number, y: number): number | undefined {
    return this.parkingIndices.get(x + ',' + y);
  }
  // Computed neighbors in a multi-space footprint can differ by rounding.
  adjacentParkingIndex(x: number, y: number) {
    return this.adjacentParking.get(parkingMillimetres(x, y));
  }
  atSlot(slot: string) { return this.slots.get(slot); }
  reserveTow(r: Registration, bay: number): void {
    r.towReservation = bay;
    this.towClaims.set(bay, r);
  }
  reserveTrailer(r: Registration, bay: number) {
    r.trailerBay = bay;
    this.towClaims.set(bay,r);
  }
  *pendingTows(bays: number[], accepts: (r: Registration) => boolean = () => true) {
    for (const bay of bays) {
      const r = this.towClaims.get(bay);
      if (r?.towReservation === bay && this.records.get(r.vin) === r && accepts(r)) yield r;
    }
  }
  availableParking(spec: VehicleSpec, index: number, vin?: string, otherTargets?: ReadonlySet<number>) {
    const pose = parkingFootprint(this.w, spec, index);
    if (!pose) return;
    // A limo or a rig is parked at the curb, never turned across a row of a lot's stalls (impound
    // yards have bays for them). A player who leaves one in a lot isn't towed for it (legallyParked).
    if (pose.spaces.length > 1 && this.w.city.parking[index].lot !== undefined && !impoundAt(this.w.city, this.w.city.parking[index].lot)) return;
    const call = this.towClaims.get(index);
    if (call && call.vin !== vin && this.records.get(call.vin) === call &&
        (call.towReservation === index || call.impoundBay === index || call.trailerBay === index)) return;
    for (const i of pose.spaces) {
      const owner = this.atSlot('parking:' + i);
      if (owner && owner.vin !== vin) return;
      if (otherTargets) {
        if (otherTargets.has(i)) return;
        continue;
      }
      for (const v of this.w.vehicles.values()) {
        const t = v.parkingTarget;
        if (t && v.vin !== vin && (t.index === i || t.spaces?.includes(i))) return;
      }
    }
    return pose;
  }
  leaveSlot(v: Vehicle): void {
    const r = this.get(v);
    if (r) this.releaseSlot(r);
  }
  private releaseSlot(r: Registration): void {
    if (r.slot && this.slots.get(r.slot) === r) this.slots.delete(r.slot);
    for (const i of r.parkingSpaces ?? []) if (this.atSlot('parking:'+i) === r) this.slots.delete('parking:'+i);
    delete r.parkingSpaces;
    delete r.slot;
  }

  clearParking(r: Registration): void {
    this.releaseSlot(r);
    delete r.impoundBay;
    delete r.towReservation;
    delete r.trailerBay;
    delete r.parkedLot;
  }

  private index(r: Registration): void {
    if (r.lock !== 'open' && r.lock !== 'locked' && r.lock !== 'picked') r.lock = initialLock(r.vin, r.model);
    if (r.slot) this.slots.set(r.slot, r);
    for (const i of r.parkingSpaces ?? []) this.slots.set('parking:'+i,r);
    this.records.set(r.vin, r);
    if (r.stable) this.w.stables.restore(r);
    let list = this.byOwner.get(r.owner);
    if (!list) this.byOwner.set(r.owner, list = new Set());
    list.add(r);
  }
  dealerAt(x: number, y: number) { return this.dealerLots.some(lot => rectContains(lot, x, y)); }
  parkHousehold(r: Registration, index: number, heading?: number, loader?: Vehicle): boolean {
    const spec = VEHICLES.find(v => v.id === r.model)!;
    const pose = this.availableParking(spec, index, r.vin);
    if (!pose || ((pose.spaces.length > 1 || impoundAt(this.w.city,pose.lot)?.longBays.length) && !parkingFits(this.w,spec,pose,this.live.get(r.vin),loader))) return false;
    this.releaseSlot(r);
    const { x, y } = pose;
    r.parkingSpaces = pose.spaces.length > 1 ? pose.spaces : undefined;
    Object.assign(r, { at: { x, y }, parked: { x, y }, angle: heading ?? pose.angle, slot: 'parking:' + index });
    if (spec.trailer) r.trailerAngle = r.angle;
    this.index(r);
    return true;
  }
  registrations() { return this.records.values(); }
  owned(owner: string) { return this.byOwner.get(owner); }
  get(v: Vehicle) { return this.records.get(v.vin); }
  find(vin: string) { return this.records.get(vin); }
  /** Horses riding in the trailer with this VIN (systems/horseboxes.ts). */
  boxed(vin: string): Registration[] { return [...this.records.values()].filter((r) => r.boxedIn === vin); }
  /** Whether the trailer with this VIN is still about, standing on its own or behind a cab. */
  trailerExists(vin: string): boolean { return this.records.has(vin) || [...this.records.values()].some((r) => r.freight?.vin === vin); }
  registerSpawn(v: Vehicle, owner?: string, slot?: string): void {
    if (this.get(v)) return;
    const { x, y, angle } = v.body;
    if (!owner) {
      if (!parks(v.spec) || !this.households.length || this.dealerAt(x, y)) return;
      const pool = this.districts.get(this.w.map.districtAt(x, y)) ?? this.households;
      owner = 'house:' + pool[parseInt(v.vin.slice(0, 8), 16) % pool.length];
    }
    const placement = slot?.startsWith('parking:') ? this.availableParking(v.spec,Number(slot.slice(8)),v.vin) : undefined;
    if (slot?.startsWith('parking:') && !placement) slot = undefined;
    this.index({ vin: v.vin, lock: v.lock, owner, slot, parkingSpaces: placement && placement.spaces.length > 1 ? placement.spaces : undefined, model: v.spec.id, at: { x, y }, parked: { x, y }, angle,
      hp: v.hp, color: v.color, taken: false, reported: false, disguised: false });
    this.live.set(v.vin, v);
  }
  drive(p: Ped, v: Vehicle): void {
    const r = this.get(v);
    if (!r) return;
    if (p.player && r.owner === keeper(p)) v.owner = p.player.id;
    this.clearParking(r);
    r.holder = (assigned(this.w, v)?.driver ?? v.authorizedDriver) === p.id ? r.owner : keeper(p);
    r.lastDriver = r.holder;
    if (r.lock === 'picked' && keeper(p) === r.owner) r.lock = 'locked';
    if (r.holder === r.owner) {
      r.reported = r.taken = r.disguised = false;
    } else r.taken = true;
  }
  exit(p: Ped, v: Vehicle): void {
    if (p.seat !== 0) return;
    // Dealer inventory can leave its lot before receiving a registration.
    if (!this.get(v) && !v.publicService && !v.recoveryDriver && !v.feeder) this.registerSpawn(v);
    const r = this.get(v);
    if (!r) return;
    const roadVehicle = parks(v.spec);
    const stopped = Math.hypot(v.body.vx, v.body.vy) < 0.6;
    const spot = v.parkingTarget ?? (roadVehicle && stopped ? occupiedParking(this.w, v) : undefined);
    const destination = v.parkingTarget?.lot;
    if (spot && (!v.parkingTarget || Math.hypot(v.body.x - spot.x, v.body.y - spot.y) < 1.2)) {
      const i = spot.index ?? this.parkingIndex(spot.x, spot.y);
      if (i !== undefined && this.availableParking(v.spec, i, v.vin)) {
        if (p.resident && r.holder === r.owner && this.w.map.hasLot(destination)) r.parkedLot = destination;
        r.slot = 'parking:' + i;
        r.parkingSpaces = spot.spaces && spot.spaces.length > 1 ? spot.spaces : undefined;
        this.index(r);
        v.spot = i;
      }
    }
    if (r.holder === r.owner) r.parked = { x: v.body.x, y: v.body.y };
    r.holder = undefined;
  }
  location(r: Registration): Spot { return this.live.get(r.vin)?.body ?? r.at; }
  checkSpot(p: Ped): void {
    const owner = keeper(p);
    if (!owner || p.vehicle || p.dead || p.down > 0) return;
    for (const r of this.owned(owner) ?? []) {
      if (r.impoundBay !== undefined || !r.taken || r.reported || Math.hypot(p.body.x - r.parked.x, p.body.y - r.parked.y) > 6) continue;
      const actual = this.live.get(r.vin)?.body ?? r.at;
      if (Math.hypot(actual.x - r.parked.x, actual.y - r.parked.y) < 10) continue;
      r.reported = true;
      if (p.player) this.w.notify('info', 'Your vehicle is missing. Theft reported to police.', p.player);
    }
  }
  respray(v: Vehicle): void {
    const r = this.get(v);
    if (r?.taken) r.disguised = true;
  }
  hot(p: Ped, v: Vehicle): boolean {
    const r = this.get(v);
    return !!r?.reported && !r.disguised && r.owner !== keeper(p) && v.seats[0] === p.id;
  }
  private capture(v: Vehicle, r: Registration): void {
    r.at = { x: v.body.x, y: v.body.y };
    r.model = v.spec.id;
    if (v.spec.trailer && v.spec.hitch) r.trailerAngle = v.trailer;
    else delete r.trailerAngle;
    r.color = v.color; r.hp = v.hp; r.angle = v.body.angle;
    if (v.fuel !== undefined && v.fuel < 100) r.fuel = v.fuel;
    else if (r.fuel !== undefined) delete r.fuel;
    // Its parts and bodywork, while there's anything wrong with them.
    if (allFresh(v.parts)) delete r.parts; else r.parts = packParts(v.parts);
    if (v.dents.some(Boolean)) r.dents = v.dents.map((d) => Math.round(d)); else delete r.dents;
    // Kept even when it's all been taken off ({}), so a bare horse stays bare (load: wornBefore).
    if (v.tack) r.tack = { ...v.tack }; else delete r.tack;
    if (v.mods) r.mods = v.mods; else delete r.mods;
  }
  remove(v: Vehicle, unload: boolean, deferParking = false): void {
    const r = this.get(v);
    if (!r) return;
    this.live.delete(v.vin);
    if (r.hangar) {
      this.capture(v,r);
      r.hangar.recover ||= !r.stored || v.wrecked || v.hp <= 0;
      r.hp = Math.max(1,r.hp);
      r.stored = true;
      restorePlane(this.w.city,r);
      return;
    }
    if (unload && !v.wrecked) {
      this.capture(v, r);
      if (!r.taken && r.holder === r.owner) r.parked = { ...r.at };
      r.holder = undefined;
      this.parkReturningTraffic(r, v.spec, deferParking);
    } else {
      this.releaseSlot(r);
      this.records.delete(r.vin);
      this.byOwner.get(r.owner)?.delete(r);
    }
  }
  /** A record that's not out in the world, gone (a character started over: server/startOver.ts). */
  forget(r: Registration): void {
    if (this.live.has(r.vin)) return;
    this.w.stables.release(r);
    this.releaseSlot(r);
    this.records.delete(r.vin);
    this.byOwner.get(r.owner)?.delete(r);
  }
  /** Cars brought in from another game, put away in storage here (a deleted game's: server/deleteGame.ts). */
  adopt(records: Registration[]): void {
    for (const r of records) {
      if (this.records.has(r.vin)) continue;
      if (r.hangar) restorePlane(this.w.city,r);
      r.stored = true;
      delete r.slot; delete r.parkingSpaces;
      this.index(r);
    }
  }
  save(): Registration[] {
    for (const [vin, v] of this.live) this.capture(v, this.records.get(vin)!);
    return [...this.records.values()].filter(r => r.hp > 0 || r.hangar);
  }
  load(records: Registration[]): void {
    const displaced: Registration[] = [];
    const pairedRecords: Registration[] = [];
    const yard = impound(this.w.city), heavy = heavyImpound(this.w.city);
    const flatbed = yard && vehicle('towtruck');
    const storageBays = (spec: VehicleSpec): number[] =>
      (flatbed && (fitsFlatbed(spec,flatbed) ? yard : heavy)?.bays) ?? [];
    const converted = new Set<Registration>();
    const manualParking: Registration[] = [];
    for (const r of records) {
      if (r.hangar && r.model === 'trainer') {
        if (this.records.has(r.vin)) continue;
        this.clearParking(r);
        restorePlane(this.w.city,r);
        this.index(r);
        continue;
      }
      // A player's horse from before tack was gear (no tack record at all) keeps what it rode in.
      if (r.tack === undefined && r.owner.startsWith('player:') && VEHICLES.find(v => v.id === r.model)?.comesWhenCalled) {
        const before = wornBefore();
        if (before) r.tack = before;
      }
      if (r.parkedLot !== undefined && !this.w.map.hasLot(r.parkedLot)) delete r.parkedLot;
      if (r.impoundBay !== undefined && !r.slot && (r.recoveryMate || VEHICLES.find(v => v.id===r.model)?.hitchAs)) {
        r.towReservation = r.impoundBay;
        delete r.impoundBay;
      }
      // Older garages kept the impound claim even after returning the VIN to a home pad.
      const bay = r.impoundBay === undefined ? undefined : this.w.city.parking[r.impoundBay];
      const recalled = bay && r.slot === 'parking:' + r.impoundBay && r.owner.startsWith('player:') &&
        Math.hypot(r.at.x - bay.x, r.at.y - bay.y) > 5 && r.at.x === r.parked.x && r.at.y === r.parked.y &&
        this.w.city.properties.some(place => {
          const pad = place.pad ?? place;
          return pad.x === r.at.x && pad.y === r.at.y;
        });
      if (r.stored || recalled) this.clearParking(r);
      if (!r.stored && !r.holder && r.lastDriver?.startsWith('player:') && r.impoundBay === undefined &&
          r.towReservation === undefined && (!r.slot || r.slot.startsWith('parking:'))) manualParking.push(r);
    }
    const claimed = new Set<number>();
    // Load ordinary claims first so upgrading an old single-space truck
    // cannot displace a saved neighbor.
    const ordinary: Registration[] = [];
    for (const r of records) {
      if (r.hangar && r.model === 'trainer') continue; // Already restored by VIN above.
      const spec = VEHICLES.find(v => v.id === r.model);
      if (!spec) continue;
      const spot = r.slot?.startsWith('parking:') && this.w.city.parking[Number(r.slot.slice(8))];
      if (spot && impoundAt(this.w.city,spot.lot) && r.impoundBay === undefined &&
          (spot.lot === heavy?.lot || !yard?.bays.includes(Number(r.slot!.slice(8))))) {
        delete r.slot; delete r.parkingSpaces;
        converted.add(r); displaced.push(r);
      }
      // A space in the converted public lot is free after its former occupant moves.
      // Protect valid saved destinations before choosing replacements for older saves.
      const bays = storageBays(spec);
      if (r.impoundBay !== undefined && bays.includes(r.impoundBay)) claimed.add(r.impoundBay);
      if (r.trailerBay !== undefined && bays.includes(r.trailerBay)) { claimed.add(r.trailerBay); this.reserveTrailer(r,r.trailerBay); }
      if (r.towReservation !== undefined && bays.includes(r.towReservation)) claimed.add(r.towReservation);
      if (r.impoundBay === undefined && r.slot?.startsWith('parking:')) claimed.add(Number(r.slot.slice(8)));
      if (r.slot && spot && r.impoundBay === undefined && needsMultiple(spec, spot.lot === undefined)) pairedRecords.push(r);
      else ordinary.push(r);
    }
    for (const r of ordinary) {
      if (!r.taken && r.holder === r.owner) r.parked = { ...r.at };
      r.holder = undefined;
      if (r.impoundBay !== undefined && yard) {
        const spec = VEHICLES.find(v => v.id === r.model)!;
        const bays = storageBays(spec);
        const previous = r.impoundBay;
        const choices = bays.filter(i => i !== previous && !claimed.has(i));
        if (bays.includes(previous)) choices.unshift(previous);
        const bay = choices.find(i => this.parkHousehold(r,i,r.slot === 'parking:'+i ? r.angle : undefined));
        if (bay !== undefined) {
          r.impoundBay = bay;
          claimed.add(bay);
          continue;
        }
        // A full or obstructed replacement yard must still retain the VIN.
        delete r.slot; delete r.parkingSpaces;
      }
      delete r.impoundBay;
      if (r.slot?.startsWith('parking:')) {
        const previous = this.w.city.parking[Number(r.slot.slice(8))];
        const exact = this.parkingIndex(r.at.x, r.at.y);
        if (exact !== undefined) r.slot = 'parking:' + exact;
        else if (!previous || Math.hypot(previous.x - r.at.x, previous.y - r.at.y) >= 1.5) {
          delete r.slot;
          if (!r.taken && !r.reported && !r.stored && r.owner.startsWith('house:')) displaced.push(r);
        }
      }
      // Two saved registrations can resolve to the same physical stall.
      // Keep the first claim and allocate the other after all claims are known.
      if (r.slot?.startsWith('parking:') && this.atSlot(r.slot)) {
        delete r.slot;
        if (!r.stored && !r.taken && !r.reported) displaced.push(r);
      }
      // Older commuters saved their final approach pose. Only correct a claimed bay
      // when the car is still there and the corrected footprint is clear.
      const bay = r.slot?.startsWith('parking:') && this.w.city.parking[Number(r.slot.slice(8))];
      if (bay && r.owner.startsWith('house:') && !r.taken && !r.stored && Math.hypot(r.at.x - bay.x, r.at.y - bay.y) < 1.5) {
        const angle = parkedAngle(r.vin, r.angle, bay.angle);
        const spec = VEHICLES.find(v => v.id === r.model)!;
        if (parkingFits(this.w, spec, { ...bay, angle })) {
          r.angle = angle;
          r.at = { x: bay.x, y: bay.y };
          r.parked = { ...r.at };
        }
      }
      this.index(r);
    }
    for (const r of pairedRecords) {
      const i = Number(r.slot!.slice(8));
      r.holder = undefined;
      delete r.parkingSpaces;
      if (this.parkHousehold(r,i, r.impoundBay === i ? r.angle : undefined)) continue;
      delete r.slot;
      this.index(r);
      displaced.push(r);
    }
    // Old single-space manual parking had no slot. Recover the physical space after
    // loading explicit claims, before relocating displaced cars or seeding households.
    for (const r of manualParking) {
      if (r.slot || converted.has(r) || !this.find(r.vin)) continue;
      const spec = VEHICLES.find(v => v.id === r.model)!;
      if (!parks(spec)) continue;
      const spot = occupiedParking(this.w, { vin: r.vin, spec, body: { ...r.at, angle: r.angle }, trailer: r.angle });
      if (spot) {
        r.slot = 'parking:' + spot.index;
        r.parkingSpaces = spot.spaces.length > 1 ? spot.spaces : undefined;
        this.index(r);
      }
    }
    for (const r of displaced) {
      if (r.slot) continue;
      const spec = VEHICLES.find(s => s.id === r.model)!;
      let index = -1, best = converted.has(r) ? Infinity : 75;
      this.w.city.parking.forEach((spot, i) => {
        const distance = Math.hypot(spot.x - r.at.x, spot.y - r.at.y);
        if (impoundAt(this.w.city, spot.lot)) return;
        if (distance >= best) return;
        const pose = this.availableParking(spec,i,r.vin);
        if (pose && (spot.lot !== undefined || !restrictedCurb(this.w.map, spot.x, spot.y, spec.length)) && !this.dealerAt(spot.x, spot.y) && !this.atSlot('parking:' + i) && parkingFits(this.w, spec, pose)) {
          best = distance; index = i;
        }
      });
      if (index >= 0) this.parkHousehold(r, index);
    }
    // Reserve the original saved bays first, then repair older in-lane registrations.
    for (const r of this.records.values()) {
      const spec = VEHICLES.find(s => s.id === r.model)!;
      if (r.towReservation !== undefined) {
        const bays = storageBays(spec);
        const previous = r.towReservation;
        const detached = spec.hitch && spec.movement === 'wheels' ? vehicle(spec.hitch.team) : spec;
        const free = (i: number) => i !== r.trailerBay && !!this.availableParking(detached,i,r.vin);
        const bay = bays.includes(previous) && free(previous) ? previous : bays.find(i => !claimed.has(i) && free(i));
        if (bay === undefined || r.impoundBay !== undefined) { delete r.towReservation; delete r.trailerBay; }
        else { this.reserveTow(r,bay); claimed.add(bay); }
      }
      this.parkReturningTraffic(r, spec);
    }
  }
  // Traffic drivers are unloaded with their cars. When the car next streams in alone,
  // finish the offscreen trip in a parking space instead of leaving it in a travel lane.
  private parkReturningTraffic(r: Registration, spec: VehicleSpec, defer = false): void {
    this.pendingParking.delete(r);
    const search = this.returnTrip(r, spec);
    if (defer) this.pendingParking.set(r, search);
    else while (!search.next().done) { /* synchronous recovery */ }
  }

  /** Round robin, with fresh eligibility and a final live bay check. Never
   *  stream an unslotted car back into a travel lane during its search. */
  advanceParking(): void {
    if (!this.pendingParking.size) return;
    const deadline = aiNow() + 1.5;
    let slices = 4;
    this.w.traceStep?.('population', 'Offscreen parking');
    do {
      const [r, search] = this.pendingParking.entries().next().value!;
      this.pendingParking.delete(r);
      if (this.records.get(r.vin) === r && !this.live.has(r.vin) && !r.stored && !r.slot &&
          !r.taken && !r.reported && r.towReservation === undefined && r.impoundBay === undefined &&
          !search.next().done) this.pendingParking.set(r, search);
    } while (--slices && this.pendingParking.size && aiNow() < deadline);
  }

  private *returnTrip(r: Registration, spec: VehicleSpec): Generator<void, void> {
    this.parkingRetry.delete(r);
    if (r.towReservation !== undefined || r.impoundBay !== undefined || r.stored || r.slot || r.taken || r.reported || !parks(spec)) return;
    if (!r.owner.startsWith('house:') && !(r.yard === 'ride' && r.owner.startsWith('ride:'))) return;
    // Older riderless motorcycles can have no last driver when the seat was torn down
    // after the registration. An identified third party's parking is left for the tow service.
    if (r.lastDriver !== r.owner && !(spec.movement === 'bike' && r.lastDriver === undefined)) return;
    const { x, y } = r.at;
    const boxes = vehicleBoxes(spec, { x, y, angle: r.angle }, r.trailerAngle);
    if (!boxes.some(box => obstructsRoad(this.w, box.x, box.y, box.angle, { length: box.hl*2, width: box.hw*2 }))) return;
    const length = spec.length + (spec.trailer?.length ?? 0);
    const owner = r.owner;
    const accepts = (spot: ParkSpot, i: number) => {
      if (impoundAt(this.w.city, spot.lot)) return false;
      if (this.slots.has('parking:' + i)) return false;
      // An offscreen trip must also end offscreen for every observer.
      if (this.w.nearestPlayerDist2(spot.x, spot.y) < RULES.spawnRadius[0] ** 2) return false;
      const placement = this.availableParking(spec,i,r.vin);
      if (!placement || !parkingFits(this.w,spec,placement,this.live.get(r.vin))) return false;
      if (spot.lot === undefined && restrictedCurb(this.w.map, spot.x, spot.y, length)) return false;
      const pose = { x: spot.x, y: spot.y, angle: spot.angle };
      if (this.w.statics.resolveObb(pose, length / 2, spec.width / 2)) return false;
      for (const other of this.w.vehicles.values()) {
        if (Math.hypot(other.body.x - spot.x, other.body.y - spot.y) < (other.spec.length + length) / 2) return false;
      }
      return true;
    };
    const index = yield* parkingSteps(this.w, x, y, accepts);
    if (r.at.x !== x || r.at.y !== y || r.owner !== owner) return;
    if (index < 0 || !accepts(this.w.city.parking[index], index) || !this.parkHousehold(r, index)) this.parkingRetry.set(r, this.w.time + 10);
  }
  showIfClear(r: Registration): Vehicle | undefined {
    const live = this.live.get(r.vin);
    if (live) return live;
    const spec = VEHICLES.find(v => v.id === r.model);
    if (spec && parkingFits(this.w,spec,{...r.at,angle:r.angle},undefined,undefined,false,r.trailerAngle)) return this.show(r);
  }
  show(r: Registration): Vehicle {
    this.pendingParking.delete(r);
    this.w.stables.release(r);
    delete r.stored;
    const live = this.live.get(r.vin);
    if (live) return live;
    const type = VEHICLES.findIndex(s => s.id === r.model);
    const v = spawnVehicle(this.w, type, r.at.x, r.at.y, r.angle, r.color, { vin: r.vin });
    const grant = assigned(this.w, r);
    if (grant) v.authorizedDriver = grant.driver;
    if (reservedAtTrack(this.w, r)) v.raceReserved = true;
    v.hp = r.hp;
    if (r.fuel !== undefined) v.fuel = r.fuel;
    if (r.parts) v.parts = unpackParts(r.parts);
    if (r.dents?.length === 4) v.dents = r.dents.map(Number);
    if (r.tack) v.tack = { ...r.tack };
    if (r.mods) v.mods = r.mods;
    if (v.spec.trailer && r.trailerAngle !== undefined) v.trailer = r.trailerAngle;
    this.live.set(v.vin, v);
    return v;
  }
  /** `wants`: whether a car left at (x, y) is shown now (population.ts: round the players and ahead
   *  of a fast one, and down the street they see). */
  // A live map iterator skips deleted VINs. Read position, ownership, parking
  // and visibility anew when each record gets its turn, even after a long tick.
  private scan?: IterableIterator<Registration>;
  private retried = false;
  get scanning(): boolean { return !!this.scan; }

  update(wants = (x: number, y: number) => this.w.nearestPlayerDist2(x, y) < RULES.spawnRadius[1] ** 2, deferParking = false): void {
    if (!deferParking || !this.scan) { this.scan = undefined; this.retried = false; }
    this.advanceScan(wants, deferParking);
    for (const p of this.w.peds.values()) this.checkSpot(p);
  }

  advanceScan(wants: (x: number, y: number) => boolean, deferParking = true): void {
    const owners = new Map([...this.w.players.values()].map(pl => ['player:' + pl.ownerKey, pl.id]));

    const until = deferParking ? aiNow() + 1.25 : Infinity;
    const records = this.scan ??= this.records.values();
    let count = 0, tested = 0;
    for (;;) {
      // A time limit alone allows hundreds of expensive visibility checks
      // between clock reads. Check after each placement and each short batch.
      if (deferParking && (count >= 768 || tested >= 3 ||
          (count && (count % 32 === 0 || tested) && aiNow() >= until))) return;
      const next = records.next();
      if (next.done) { this.scan = undefined; return; }
      const r = next.value;
      count++;
      const v = this.live.get(r.vin);
      if (v && r.owner.startsWith('player:')) v.owner = owners.get(r.owner) ?? 0;
      if (r.stored || r.slot || v || this.pendingParking.has(r) || !wants(r.at.x, r.at.y)) continue;
      const retry = this.parkingRetry.get(r);
      if (retry !== undefined) {
        if (!this.retried && this.w.time >= retry) {
          this.retried = true;
          this.parkReturningTraffic(r, vehicle(r.model), deferParking);
        }
        if (r.slot || this.pendingParking.has(r) || this.parkingRetry.has(r)) continue;
      }
      tested++;
      this.showIfClear(r);
    }
  }
}
