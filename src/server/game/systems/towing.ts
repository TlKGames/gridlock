import type { YouState } from '../../../shared/protocol';
import { offset } from '../ai/wheelLift';
import { holdWrecker } from '../ai/wreckerManoeuvre';
import { clearTowJunction, heavyHome, heavyRecovery, type HeavyRecovery } from './heavyRecovery';
import { type Apron, driveways, insideApron } from '../../../shared/world/driveway';
import { angleDiff } from '../../../shared/math';
import { obbVsObb } from '../../../shared/sim/dynamic';
// Each municipal truck owns its dispatch, return trip, and call observation timers.
import { pedWith, vehicleIndex, VEHICLES } from '../../../shared/packs';
import { heavyImpound, impound, type Yard } from '../../../shared/world/impound';
import { findRoute, laneOf } from '../ai/route';
import { backToPickup, approachAislePickup, cancelDeparture, finishParking, departureStatus, preparePickupExit, reservePickupExit, pickupTurnState, leaveParking, recoverPickup, recoveringPickup, returnToBay } from '../ai/manoeuvres';
import { passingToPickup } from '../ai/towPass';
import { driveTo } from '../ai/driving';
import { fitsFlatbed } from '../../../shared/sim/wheelLift';
import { legallyParked, occupiedParking, parkingFits } from '../ai/parking';
import type { Vehicle } from '../entities';
import { removeVehicle, seatPed, spawnPed, spawnVehicle } from '../factory';
import type { World } from '../world';

interface Job { heavy?: HeavyRecovery; progress: {x: number; y: number; at: number}; clearance?: string; aisle?: Apron; atDriveway?: boolean; stageBlockedAt?: number; truck: Vehicle; car: Vehicle; bay: number; originalPersistent: boolean; started: number; hitched?: number; cornerArrival?: number; cornerClear?: number; enteringYard?: boolean; unloading?: number; winch?: { x: number; y: number; angle: number; start: number }; via?: { x: number; y: number; avoid: number }; checkApproach: number; retryExit?: number }
interface Service { truck?: Vehicle; returning?: Vehicle; atYardGate?: boolean; scan: number; since: Map<string, number>; job?: Job }
type Fleet = { regular: Service; heavy: Service; tractor: Service; gateUser?: Vehicle };
const fleets = new WeakMap<World, Fleet>();
export function recoveryMarker(w: World, kind: 'regular' | 'heavy' | 'tractor'): YouState['towTruck'] {
  const unit = fleets.get(w)?.[kind], truck = unit?.truck;
  if (!truck || !w.vehicles.has(truck.id) || truck.wrecked) return;
  const loaded = !!unit.job && unit.job.car.towedBy === truck.id;
  const state = unit.job ? (loaded ? 'hauling' : 'responding') : unit.returning ? 'returning' : 'standby';
  return { x: truck.body.x, y: truck.body.y, state, loaded, heavy: kind !== 'regular' };
}
export function activeTow(w: World, heavy = false) {
  const kind = heavy ? 'heavy' : 'regular';
  if (fleets.get(w)?.[kind].job) return recoveryMarker(w,kind);
}
const heavyActivity: Record<HeavyRecovery['phase'], string> = {
  depart: 'Leaving the tow yard', approach: 'Driving to a tow call', stage: 'Lining up for pickup',
  hook: 'Backing onto the axle', lift: 'Lifting the vehicle', haul: 'Towing to the impound',
  leaveLot: 'Leaving the pickup lot through its driveway', deliver: 'Positioning the load in its bay', lower: 'Lowering the vehicle',
};
export function towActivity(w: World, truck: Vehicle): string {
  const service = fleets.get(w)?.[truck.spec.id === 'yardtractor' ? 'tractor' : truck.spec.id === 'wrecker' ? 'heavy' : 'regular'];
  if (service?.returning === truck) return 'Returning to the tow yard';
  const job = service?.job;
  if (!job || job.truck !== truck) return 'On standby at the tow yard';
  if (truck.spec.id === 'yardtractor' && job.heavy) return job.car.towedBy ? 'Hauling a semi-trailer to storage' : 'Collecting a semi-trailer';
  if (job.heavy?.exit?.curb) return 'Pulling the load into the travel lane';
  if (job.heavy) return job.heavy.exit ? 'Clearing the intersection with the load' : heavyActivity[job.heavy.phase];
  if (job.winch) return 'Winching the vehicle onto the flatbed';
  if (job.enteringYard) return 'Unloading at the impound';
  return job.car.towedBy ? 'Towing to the impound' : 'Driving to a tow call';
}
export function towStatus(w: World, heavy = false, tractor = false): string {
  const name = tractor ? 'Yard tractor' : heavy ? 'Heavy wrecker' : 'Flatbed';
  const service = fleets.get(w)?.[tractor ? 'tractor' : heavy ? 'heavy' : 'regular'];
  const truck = service?.truck;
  if (!service || !truck) return name + ' has no standby vehicle.';
  const job = service.job;
  const drive = w.peds.get(truck.seats[0])?.ai?.drive;
  const routeReason = drive?.why && drive.sampledAt !== undefined && w.time-drive.sampledAt < 0.2 ? drive.why +
    (drive.blocker ? ', blocking entity #' + drive.blocker : '') : undefined;
  if (!job) return `${name} #${truck.id}: ${service.returning ? 'returning to standby' : 'standing by'}, ${service.since.size} illegally parked vehicle(s) under observation.${service.returning && routeReason ? ' ' + routeReason : ''}`;
  const stage = job.heavy ? job.heavy.phase : job.enteringYard ? 'unloading at yard' :
    job.car.towedBy && truck.departureBay !== undefined ? 'leaving pickup lot, ' + departureStatus(truck) :
    job.car.towedBy ? 'hauling to yard' :
    job.truck.departureBay !== undefined ? 'leaving yard through driveway' : job.via ? 'alternate approach to pickup' : 'approaching pickup';
  const times = Object.entries({corner: job.cornerArrival, cleared: job.cornerClear, hitched: job.hitched})
    .filter((entry): entry is [string, number] => entry[1] !== undefined)
    .map(([stage, time]) => stage + ' +' + Math.floor(time - job.started) + 's');
  const exit = job.heavy?.exit;
  const exitReason = exit?.curb ? 'pulling the load into the travel lane' : 'clearing the intersection with the load';
  const details = [exit ? exitReason : routeReason, job.clearance].filter(Boolean).join(', ');
  return `${name} #${truck.id}: ${stage}, target #${job.car.id}, bay ${job.bay}, ${Math.floor(w.time - job.started)}s on job, ${Math.floor(w.time-job.progress.at)}s since moving 1 m. ${details} ${times.join(', ')}`.trimEnd();
}
const empty = (v: Vehicle) => !v.seats.some(Boolean);
const stopped = (v: Vehicle) => Math.hypot(v.body.vx, v.body.vy) < 0.6;

// Compare the incoming lanes near a junction pickup. A grid route based only
// on distance otherwise sends the flatbed straight into the longest line of traffic.
function pickupApproach(w: World, truck: Vehicle, car: Vehicle) {
  const node = w.map.nearestNode(car.body.x, car.body.y);
  if (Math.abs(node.x - car.body.x) > node.wv / 2 + 2 || Math.abs(node.y - car.body.y) > node.wh / 2 + 2) return;
  const from = w.map.nearestNode(truck.body.x, truck.body.y);
  const normal = findRoute(w, from.id, node.id);
  const road = w.map.nearestSegment(truck.body.x, truck.body.y).seg;
  const usual = normal[normal.length - 2] ?? (road.a === node.id ? road.b : road.a);
  const approaches = node.segs.map(id => {
    const road = w.city.segs[id], dir = road.b === node.id ? 1 : -1;
    const lane = laneOf(w, road, dir, 0);
    let queue = 0;
    w.vehiclesNear(node.x, node.y, 50, other => {
      if (other === truck || other === car || !other.seats[0] || !stopped(other)) return;
      const dx = other.body.x - lane.ex, dy = other.body.y - lane.ey;
      const ahead = dx * lane.hx + dy * lane.hy;
      if (ahead < 4 && ahead > -40 && Math.abs(dx * lane.hy - dy * lane.hx) < (truck.spec.width + other.spec.width) / 2) queue++;
    });
    return { upstream: dir === 1 ? road.a : road.b, lane, queue };
  });
  const current = approaches.find(a => a.upstream === usual);
  if (!current?.queue) return;
  const choices = approaches.filter(a => a.queue < current.queue).map(a => {
    const route = findRoute(w, from.id, a.upstream, node.id);
    return { ...a, route };
  }).filter(a => a.route.length).sort((a, b) => a.queue - b.queue || a.route.length - b.route.length);
  const best = choices[0];
  if (best) return { x: best.lane.sx, y: best.lane.sy, avoid: node.id };
}

// A detached bobtail can still cover the kingpin after its driver gets out.
function cabOverKingpin(w: World, trailer: Vehicle, pin: {x:number; y:number}) {
  const team = VEHICLES[vehicleIndex(trailer.spec.hitchAs!)].hitch!.team;
  let cab: Vehicle | undefined;
  w.vehiclesNear(pin.x,pin.y,8, other => {
    if (other.spec.id !== team || !other.spec.fifthWheel) return;
    const plate = offset(other.body,-other.spec.fifthWheel.offset);
    if (Math.hypot(plate.x-pin.x,plate.y-pin.y) <= 2.5) cab = other;
  });
  return cab;
}

export function updateTowing(w: World, dt: number) {
  let fleet = fleets.get(w);
  if (!fleet) {
    const unit = (): Service => ({ scan: 0, since: new Map() });
    fleet = {regular: unit(), heavy: unit(), tractor: unit()};
    fleets.set(w, fleet);
  }
  const regular = impound(w.city), heavy = heavyImpound(w.city);
  if (regular) updateUnit(w, dt, regular, fleet.regular, false);
  if (heavy) {
    if (fleet.gateUser && !w.vehicles.has(fleet.gateUser.id)) delete fleet.gateUser;
    updateUnit(w, dt, heavy, fleet.heavy, true);
    updateUnit(w, dt, heavy, fleet.tractor, true, true);
  }
}
// The two units share one driveway. Hold an arriving vehicle upstream and
// a departing one on its stand until the other has cleared the maneuver.
function useHeavyGate(w: World, truck: Vehicle) {
  const fleet = fleets.get(w)!;
  if (!fleet.gateUser || fleet.gateUser === truck) {
    fleet.gateUser = truck;
    return true;
  }
  holdWrecker(truck);
  return false;
}
function updateUnit(w: World, dt: number, yard: Yard, service: Service, heavyUnit: boolean, tractor = false) {
  const unit = tractor ? 'yardtractor' : heavyUnit ? 'wrecker' : 'towtruck';
  w.traceStep?.(unit, service.job ? 'Validate tow assignment' : 'Standby and staffing');
  const standby = tractor ? yard.tractorStand! : yard.standby;
  const post = w.services?.posts.get(yard.lot + '/' + (tractor ? 'tractor' : heavyUnit ? 'heavy' : 'flatbed'));
  if (!service.job) {
    let v = service.truck;
    const driver = v && w.peds.get(v.seats[0]);
    if (v && (!w.vehicles.has(v.id) || v.wrecked || v.burning >= 0 || driver?.player || (v.recoveryDriver && (!driver?.ai || driver.id !== v.recoveryDriver || driver.dead)))) {
      const operator = w.peds.get(v.recoveryDriver ?? 0);
      if (operator?.duty) w.services?.release(operator);
      if (!v.seats.some(id => w.peds.get(id)?.player)) removeVehicle(w,v);
      else { delete v.recoveryDriver; v.persistent = false; }

      delete service.returning; delete service.truck; service.atYardGate = false;
      v = undefined;
    }
    if (!v) {
      const type = vehicleIndex(unit);
      if ((!tractor && yard.reserved.some(i => w.registry.atSlot('parking:' + i))) || !parkingFits(w,VEHICLES[type],standby)) return;
      const operator = post ? w.services!.take(post,standby.x,standby.y) : spawnPed(w,pedWith('civilian'),standby.x,standby.y);
      if (!operator) return;
      v = spawnVehicle(w,type,standby.x,standby.y,standby.angle,heavyUnit ? 11 : 7,{publicService:true});
      v.stationLot = yard.lot;
      seatPed(w,operator,v,0);
      v.recoveryDriver = operator.id; v.persistent = true; v.ctl.handbrake = true;
      service.truck = v;
    }
    if (heavyUnit && service.returning) {
      w.traceStep?.(unit, 'Return from call');
      if (Math.hypot(v.body.x-yard.x,v.body.y-yard.y) < 40 && !useHeavyGate(w,v)) return;
      if (!heavyHome(w,yard,v,w.peds.get(v.seats[0])!,dt,standby)) return;
      if (fleets.get(w)!.gateUser === v) delete fleets.get(w)!.gateUser;
      delete service.returning;
    }
    if (service.returning) {
      const truck = service.returning;
      // Canceled jobs can leave the truck across town. Inside the yard
      // keep using the parking planner, which can reverse into standby.
      const r = w.city.lots[yard.lot].rect, b = truck.body;
      const gate = driveways(w.map).get(yard.lot)!;
      const inYard = b.x >= r.x0 && b.x <= r.x1 && b.y >= r.y0 && b.y <= r.y1;
      if (!service.atYardGate && !inYard) {
        w.traceStep?.(unit, 'Return road route');
        const frontage = w.map.nearestSegment(gate.x,gate.y).seg;
        const lane = laneOf(w, frontage, (frontage.axis === 'h' ? -gate.fy : gate.fx) > 0 ? 1 : -1, frontage.lanes-1);
        const along = (gate.x-lane.sx)*lane.hx + (gate.y-lane.sy)*lane.hy;
        const x = lane.sx + along*lane.hx, y = lane.sy + along*lane.hy;
        const depth = (b.x-gate.x)*gate.fx + (b.y-gate.y)*gate.fy;
        const onApron = depth >= 0 && insideApron(gate, b.x, b.y);
        if (!onApron && Math.hypot(b.x-x,b.y-y) > 2) {
          driveTo(w, truck, w.peds.get(truck.seats[0])!, x, y, dt, {stopAt: 0.8, ram: false, speed: 8, frontage, returning: true});
          return;
        }
      }
      service.atYardGate = true;
      w.traceStep?.(unit, 'Park at standby');
      if (!finishParking(w, truck, standby, dt, gate)) return;
      delete service.returning;
      service.atYardGate = false;
    }
    w.traceStep?.(unit, 'Standby and staffing');
    v.ctl.throttle = v.ctl.steer = 0;
    v.ctl.handbrake = true;
    if (post) {
      const current = w.peds.get(v.recoveryDriver ?? 0);
      if (current && current.resident !== w.services!.current(post)) {
        w.services!.release(current);
        delete v.recoveryDriver;
      }
      if (!v.recoveryDriver) {
        const next = w.services!.take(post,standby.x,standby.y);
        if (!next) return;
        seatPed(w,next,v,0); v.recoveryDriver = next.id;
      }
    }
    if (w.time < service.scan) return;
    // Restore pending calls immediately. Offset subsequent fleet scans so all
    // three units do not recheck the district on the same tick every two seconds.
    service.scan = w.time + (service.scan ? 2 : tractor ? 4 / 3 : heavyUnit ? 2 / 3 : 2);
    // Restore every pending call, then keep observing new incidents even when
    // a reserved trailer is waiting for its original cab to clear the coupling.
    w.traceStep?.(unit, 'Restore reservations');
    const reserved = [...w.registry.pendingTows(yard.bays,r => !!VEHICLES[vehicleIndex(r.model)].hitchAs === tractor)];
    for (const r of reserved) w.registry.show(r);
    const seen = new Set<string>();
    const observe = (vin: string) => {
      seen.add(vin);
      const since = service.since.get(vin) ?? w.time;
      service.since.set(vin,since);
      return w.time - since;
    };
    w.traceStep?.(unit, 'Observe offscreen trailers');
    if (tractor) {
      // A player can leave the district while the shunter is on another call.
      // Keep the observation keyed to the VIN when population unloads the trailer.
      for (const r of w.registry.registrations()) {
        if (r.stored || r.slot || r.holder || r.impoundBay !== undefined || w.registry.liveVehicle(r.vin)) continue;
        const spec = VEHICLES[vehicleIndex(r.model)];
        if (!spec.hitchAs || occupiedParking(w,{vin:r.vin,spec,body:{...r.at,angle:r.angle},trailer:r.angle})) continue;
        if (observe(r.vin) >= 20 && yard.bays.some(i => w.registry.availableParking(spec,i,r.vin))) w.registry.showIfClear(r);
      }
    }
    w.traceStep?.(unit, 'Scan active vehicles');
    const ready: Vehicle[] = [];
    const blockingCabs = new Set<Vehicle>();
    const flatbed = VEHICLES[vehicleIndex('towtruck')];
    for (const car of w.vehicles.values()) {
      // The yard tractor never dispatches for a car. Skip the parking search too.
      if (tractor && !car.spec.hitchAs) continue;
      const r = w.registry.get(car);
      if (!r || car.raceReserved || car.recoveryDriver || car.towedBy || car.wheelLoad || car.wrecked || car.burning >= 0 ||
          !empty(car) || !stopped(car) || (car.spec.movement !== 'wheels' && car.spec.movement !== 'bike')) continue;
      if (car.spec.trailer && !car.spec.hitch || fitsFlatbed(car.spec,flatbed) === heavyUnit ||
          legallyParked(w,car)) continue;
      if (car.spec.hitchAs) {
        const pin = offset(car.body,car.spec.length/2);
        const cab = cabOverKingpin(w,car,pin);
        if (cab) blockingCabs.add(cab);
        if (!tractor) continue;
        const age = observe(r.vin);
        if (cab || (r.towReservation === undefined && age < 20)) continue;
        const mate = r.recoveryMate && w.registry.find(r.recoveryMate);
        if (mate && (mate.towReservation !== undefined || (mate.impoundBay !== undefined && !mate.slot))) {
          const pos = w.registry.location(mate);
          if (Math.hypot(pos.x-pin.x,pos.y-pin.y) < VEHICLES[vehicleIndex(mate.model)].length/2 + v.spec.length + 4) continue;
        }
      } else {
        if (tractor || (observe(r.vin) < 20 && r.towReservation === undefined)) continue;
      }
      ready.push(car);
    }
    w.traceStep?.(unit, 'Select call and bay');
    for (const r of reserved) {
      const car = w.registry.liveVehicle(r.vin);
      if (!car || !seen.has(car.vin)) { delete r.towReservation; delete r.trailerBay; }
    }
    for (const id of service.since.keys()) if (!seen.has(id)) service.since.delete(id);
    const priority = (v: Vehicle) => w.registry.get(v)!.towReservation !== undefined ? 2 : Number(blockingCabs.has(v));
    ready.sort((a, b) => priority(b) - priority(a) || service.since.get(a.vin)! - service.since.get(b.vin)!);
    for (const car of ready) {
      const r = w.registry.get(car)!;
      const truck = v;
      const bays = yard.bays;
      const coupling = car.spec.hitch;
      const load = coupling ? VEHICLES[vehicleIndex(coupling.team)] : car.spec;
      const free = (i: number, spec = load) => {
        const pose = w.registry.availableParking(spec,i,car.vin);
        return !!pose && parkingFits(w,spec,pose,car,undefined,heavyUnit);
      };
      const bay = r.towReservation !== undefined && bays.includes(r.towReservation) && free(r.towReservation)
        ? r.towReservation : bays.find(i => i !== r.trailerBay && free(i));
      if (bay === undefined) continue;
      if (coupling) {
        const trailer = VEHICLES[vehicleIndex(coupling.wagon)];
        const second = r.trailerBay !== undefined && r.trailerBay !== bay && free(r.trailerBay,trailer)
          ? r.trailerBay : bays.find(i => i !== bay && free(i,trailer));
        if (second === undefined) continue;
        w.registry.reserveTrailer(r,second);
      }
      w.peds.get(truck.seats[0])!.ai!.drive = null;
      if (!heavyUnit) truck.departureBay = yard.reserved[1];
      w.registry.reserveTow(r,bay);
      service.job = { heavy:heavyUnit ? {phase:'depart', elapsed:0} : undefined, truck, car, bay, originalPersistent: car.persistent, started: w.time, progress: {x:truck.body.x, y:truck.body.y, at:w.time}, checkApproach: w.time };
      const block = w.map.blockAt(car.body.x, car.body.y);
      for (const id of block?.lots ?? []) {
        const gate = driveways(w.map).get(id);
        const r = w.city.lots[id].rect;
        if (!gate) continue;
        const depth = (car.body.x-gate.x)*gate.fx + (car.body.y-gate.y)*gate.fy;
        if (depth >= 0 && insideApron(gate, car.body.x, car.body.y)) {
          service.job.aisle = gate;
          break;
        }
        if (car.body.x < r.x0 || car.body.x > r.x1 || car.body.y < r.y0 || car.body.y > r.y1) continue;
        const across = (car.body.y-gate.y)*gate.fx - (car.body.x-gate.x)*gate.fy;
        if (across >= gate.left && across <= gate.right) {
          service.job.aisle = gate;
          break;
        }
      }
      car.persistent = true;
      service.since.delete(car.vin);
      break;
    }
    return;
  }
  const { truck, car, bay, originalPersistent } = service.job;
  const lastMove = service.job.progress;
  if (Math.hypot(truck.body.x-lastMove.x, truck.body.y-lastMove.y) >= 1) {
    lastMove.x = truck.body.x; lastMove.y = truck.body.y; lastMove.at = w.time;
  }
  delete service.job.clearance;
  const driver = w.peds.get(truck.seats[0]), record = w.registry.get(car);
  const target = w.city.parking[bay];
  // Expire an abandoned approach only. A secured load keeps its original
  // dispatch and bay during long waits, unless the rig or call becomes invalid.
  const boxed = !heavyUnit && !car.towedBy && w.time-lastMove.at > 50 &&
    Math.hypot(truck.body.x-car.body.x,truck.body.y-car.body.y) < 20;
  if (!driver || driver.dead || truck.wrecked || truck.burning >= 0 || car.wrecked || !record ||
    !w.vehicles.has(truck.id) || !w.vehicles.has(car.id) || car.burning >= 0 || !empty(car) || boxed || (car.towedBy !== truck.id && w.time - lastMove.at > 300) ||
    (!car.towedBy && (legallyParked(w, car) || !!car.spec.hitch !== (record.trailerBay !== undefined)))) {
    if (boxed) service.since.set(car.vin,w.time+30); // Try other calls while the junction clears.
    car.persistent = originalPersistent;
    car.body.alt = 0;
    delete car.towedBy; delete car.liftedEnd; delete truck.wheelLoad; delete truck.forkReach; delete truck.forkHeight; delete truck.recoveryPose;
    if (record) { delete record.impoundBay; delete record.towReservation; delete record.trailerBay; }
    cancelDeparture(truck);
    service.returning = truck;
    delete service.job;
    return;
  }
  const heavy = service.job.heavy;
  if (heavy) {
    if (!tractor && clearTowJunction(w,truck,driver,heavy,fleets.get(w)!.regular.job?.truck,w.time-lastMove.at,dt)) {
      service.job.clearance = 'clearing the junction for the flatbed';
      return;
    }
    const departing = heavy.phase === 'depart';
    const arriving = heavy.phase === 'haul' && Math.hypot(truck.body.x-yard.x,truck.body.y-yard.y) < 40;
    if ((departing || arriving) && !useHeavyGate(w,truck)) {
      service.job.clearance = 'waiting for the heavy yard entrance';
      lastMove.at = w.time;
      return;
    }
    const drop = yard.longBays.find(b => b.spaces[0] === bay)!.pose;
    w.traceStep?.(unit, heavy.phase);
    const delivered = heavyRecovery(w, yard, truck, car, driver, heavy, dt, w.time - lastMove.at, drop);
    w.traceStep?.(unit, 'Update assignment');
    if (departing && heavy.phase === 'approach') delete fleets.get(w)!.gateUser;
    if (car.towedBy && record.impoundBay === undefined) {
      delete record.towReservation;
      record.impoundBay = bay;
      service.job.hitched = w.time;
    }
    if (delivered && w.registry.parkHousehold(record,bay,car.body.angle,truck)) {
      delete car.towedBy; delete car.liftedEnd; delete truck.forkReach; delete truck.forkHeight; delete record.parkedLot;
      car.spot = bay; car.persistent = originalPersistent;
      service.returning = truck; delete service.job;
    }
    return;
  }
  if (!car.towedBy) {
    const job = service.job;
    if (truck.departureBay !== undefined) {
      w.traceStep?.(unit, 'Leave yard');
      if (leaveParking(w, truck, dt)) { job.clearance = departureStatus(truck); return; }
    }
    if (job.aisle && !job.atDriveway) {
      w.traceStep?.(unit, 'Route to driveway');
      const gate = job.aisle, road = w.map.nearestSegment(gate.x, gate.y).seg;
      const lane = laneOf(w, road, gate.fx - gate.fy > 0 ? 1 : -1, road.lanes - 1);
      const depth = (car.body.x-gate.x)*gate.fx + (car.body.y-gate.y)*gate.fy;
      const pullAhead = depth >= 0 ? truck.spec.length/2 + car.spec.length/2 + 1 : truck.spec.length;
      const anchor = depth >= 0 ? car.body : gate;
      const along = (anchor.x-lane.sx)*lane.hx + (anchor.y-lane.sy)*lane.hy + pullAhead;
      const at = Math.max(1, Math.min(along, Math.hypot(lane.ex-lane.sx,lane.ey-lane.sy)-1));
      const stage = {x: lane.sx + at*lane.hx, y: lane.sy + at*lane.hy};
      if (depth >= 0) {
        stage.x -= gate.fx*0.8;
        stage.y -= gate.fy*0.8;
      }
      const remaining = driveTo(w, truck, driver, stage.x, stage.y, dt,
        {stopAt: 0.8, ram: false, speed: 10, frontage: road, pickup: car});
      if (remaining > (depth >= 0 ? 2 : 4)) {
        if (depth < 0 || remaining > truck.spec.length || !stopped(truck)) {
          delete job.stageBlockedAt;
          return;
        }
        job.stageBlockedAt ??= w.time;
        if (w.time-job.stageBlockedAt < 4) return;
      }
      job.atDriveway = true;
    }
    if (!job.aisle && !job.via && Math.hypot(truck.body.x-car.body.x, truck.body.y-car.body.y) > 25 && w.time >= job.checkApproach) {
      job.checkApproach = w.time + 12;
      w.traceStep?.(unit, 'Select pickup approach');
      job.via = pickupApproach(w, truck, car);
      if (job.via) driver.ai!.drive = null;
    }
    if (job.via) {
      w.traceStep?.(unit, 'Alternate road route');
      const via = job.via;
      if (driveTo(w, truck, driver, via.x, via.y, dt, { stopAt: 0, ram: false, speed: 14, pickup: car, avoidNode: via.avoid }) > 10) return;
      delete job.via;
      job.checkApproach = w.time + 30;
      driver.ai!.drive = null;
    }
    // Clearance stops at the near edge of the pickup. A lengthwise or diagonal
    // vehicle presents a longer footprint than a vehicle approached broadside.
    w.traceStep?.(unit, 'Check winch clearance');
    const sight = Math.atan2(car.body.y - truck.body.y, car.body.x - truck.body.x);
    const extent = (v: Vehicle) => (Math.abs(Math.cos(v.body.angle - sight)) * v.spec.length +
      Math.abs(Math.sin(v.body.angle - sight)) * v.spec.width) / 2;
    const reach = truck.spec.length / 2 + car.spec.width / 2 + 2;
    const dist = Math.hypot(car.body.x - truck.body.x, car.body.y - truck.body.y);
    const hitchRange = Math.max(reach + 1.5, extent(truck) + extent(car) + 2);
    const gate = job.aisle;
    const atApron = gate && (car.body.x-gate.x)*gate.fx + (car.body.y-gate.y)*gate.fy >= 0;
    const hx = Math.cos(truck.body.angle), hy = Math.sin(truck.body.angle);
    const dx = car.body.x-truck.body.x, dy = car.body.y-truck.body.y;
    const behindBed = -(dx*hx + dy*hy) - truck.spec.length/2;
    // The short winch can reach diagonally behind a bed parked beside the apron.
    const alongsideGate = atApron && -hx*gate.fy + hy*gate.fx > 0.9 &&
      behindBed >= 0 && Math.hypot(behindBed, dy*hx-dx*hy) <= 7;
    const linedUp = alongsideGate || (Math.cos(sight - truck.body.angle) < -0.8 && dist <= hitchRange);
    let obstructed = false;
    if (linedUp) {
      obstructed = !!w.statics.raycast(truck.body.x, truck.body.y, car.body.x, car.body.y, 1);
      if (obstructed) job.clearance = 'winch line blocked by scenery';
      const cable = { x: (truck.body.x + car.body.x) / 2, y: (truck.body.y + car.body.y) / 2,
        angle: sight, hl: dist / 2, hw: 0.1 };
      w.vehiclesNear(cable.x, cable.y, dist + 15, other => {
        if (other !== truck && other !== car && other.body.alt < 2 &&
            obbVsObb(cable, {...other.body, hl: other.spec.length / 2, hw: other.spec.width / 2})) {
          obstructed = true;
          job.clearance = 'winch line blocked by vehicle #' + other.id;
        }
      });
    }
    if (alongsideGate && !obstructed) {
      const toX = truck.body.x-1.5*hx, toY = truck.body.y-1.5*hy;
      const yaw = angleDiff(car.body.angle, truck.body.angle);
      const steps = Math.ceil(Math.hypot(toX-car.body.x, toY-car.body.y) + Math.abs(yaw)*car.spec.length/2);
      for (let i = 1; i <= steps && !obstructed; i++) {
        const t = i/steps;
        const pose = {x: car.body.x+(toX-car.body.x)*t, y: car.body.y+(toY-car.body.y)*t,
          angle: car.body.angle+yaw*t};
        obstructed = !parkingFits(w, car.spec, pose, car, truck);
        w.pedsNear(pose.x, pose.y, car.spec.length/2+1, ped => {
          if (!ped.vehicle && !ped.dead && obbVsObb({...pose, hl:car.spec.length/2, hw:car.spec.width/2},
              {...ped.body, hl:0.3, hw:0.3})) obstructed = true;
        });
      }
    }
    if (!linedUp || obstructed) {
      if (!job.clearance && dist < 20) job.clearance = obstructed ? 'winch sweep obstructed' : 'aligning bed with target';
      if (job.aisle) {
        w.traceStep?.(unit, 'Aisle pickup');
        if (approachAislePickup(w, job, job.aisle, dt)) return;
      }
      w.traceStep?.(unit, 'Pickup alignment');
      if (!job.aisle && backToPickup(w, job, dt, hitchRange)) {
        job.clearance = 'backing to pickup';
        return;
      }
      const activeTurn = pickupTurnState(driver.ai!.drive);
      // Keep to a planned approach once begun: its first moves can back the bed off past 20 m.
      if (!((dist < 20 || recoveringPickup(job)) && !passingToPickup(truck, car) && (!activeTurn || activeTurn.finished) && recoverPickup(w, job, dt))) {
        w.traceStep?.(unit, 'Route to pickup');
        driveTo(w, truck, driver, car.body.x, car.body.y, dt, { stopAt: reach, ram: false, speed: 14, pickup: car });
        const turn = pickupTurnState(driver.ai!.drive);
        if (turn) {
          job.cornerArrival = turn.arrived;
          job.cornerClear = turn.cleared;
          if (turn.cleared !== undefined && turn.via) {
            job.via = turn.via;
            driver.ai!.drive = null;
          }
        }
      }
      return;
    }
    truck.ctl.handbrake = true;
    truck.ctl.throttle = truck.ctl.steer = 0;
    if (!stopped(truck)) return;
    if (w.time < (job.retryExit ?? 0)) { job.clearance = 'waiting for loaded exit clearance'; return; }
    w.traceStep?.(unit, 'Plan loaded exit');
    const exit = preparePickupExit(w, truck, car);
    if (exit === undefined) { job.clearance = 'planning loaded exit'; return; }
    if (!exit) {
      job.clearance = 'waiting for loaded exit clearance';
      job.retryExit = w.time + 0.6;
      return;
    }
    job.hitched = w.time;
    job.winch = {x: car.body.x, y: car.body.y, angle: car.body.angle, start: w.time};
    w.registry.leaveSlot(car);
    car.spot = -1;
    car.towedBy = truck.id;
    delete record.towReservation;
    record.impoundBay = bay;
    driver.ai!.drive = null;
  }
  // Follow the entrance to the aisle beside the reserved bay.
  const job = service.job;
  const b = truck.body;
  if (job.winch) {
    w.traceStep?.(unit, 'Winch and secure load');
    reservePickupExit(w, truck);
    const from = job.winch;
    const t = Math.min(1, (w.time-from.start)/2.5);
    const blend = t*t*(3-2*t);
    truck.ctl.handbrake = true; truck.ctl.throttle = truck.ctl.steer = 0;
    Object.assign(car.body, {x: from.x + (b.x-1.5*Math.cos(b.angle)-from.x)*blend,
      y: from.y + (b.y-1.5*Math.sin(b.angle)-from.y)*blend,
      angle: from.angle + angleDiff(from.angle,b.angle)*blend, alt: blend, vx: 0, vy: 0, av: 0});
    if (t < 1) return;
    delete job.winch;
    // A driveway pickup can finish with the cab deep inside the source lot.
    // Give the parking planner the frontage before starting the city road route.
    for (const [id, gate] of driveways(w.map)) {
      const r = w.city.lots[id].rect;
      const inLot = b.x >= r.x0 && b.x <= r.x1 && b.y >= r.y0 && b.y <= r.y1;
      const depth = (b.x-gate.x)*gate.fx + (b.y-gate.y)*gate.fy;
      if (!inLot && !(depth >= 0 && !w.map.onRoad(b.x, b.y) && insideApron(gate, b.x, b.y))) continue;
      const index = w.city.parking.findIndex(spot => spot.lot === id);
      if (index >= 0) {
        cancelDeparture(truck);
        truck.departureBay = index;
      }
      break;
    }
  }
  if (job.unloading === undefined) Object.assign(car.body, {
    x: b.x - 1.5 * Math.cos(b.angle), y: b.y - 1.5 * Math.sin(b.angle), angle: b.angle, alt: 1,
    vx: b.vx, vy: b.vy, av: b.av
  });
  if (truck.departureBay !== undefined) {
    w.traceStep?.(unit, 'Leave pickup lot');
    if (leaveParking(w, truck, dt)) { job.clearance = departureStatus(truck); return; }
  }
  w.traceStep?.(unit, 'Haul to yard');
  const frontage = w.map.nearestSegment(yard.x, yard.y).seg;
  const nearGate = Math.hypot(truck.body.x - yard.x, truck.body.y - yard.y) < 22;
  const street = w.map.nearestSegment(truck.body.x, truck.body.y).seg;
  if (nearGate && street === frontage) job.enteringYard = true;
  let atBay = false;
  if (job.enteringYard) {
    w.traceStep?.(unit, 'Park at impound bay');
    atBay = returnToBay(w, job, driveways(w.map).get(yard.lot)!, target, dt);
  } else {
    const dir = frontage.axis === 'h' ? -yard.fy : yard.fx;
    const lane = laneOf(w, frontage, dir > 0 ? 1 : -1, frontage.lanes - 1);
    const along = (yard.x-lane.sx)*lane.hx + (yard.y-lane.sy)*lane.hy;
    const approach = Math.max(0, along - truck.spec.length);
    driveTo(w, truck, driver, lane.sx + approach*lane.hx, lane.sy + approach*lane.hy, dt,
      { stopAt: 2, ram: false, speed: 12, load: car, frontage });
  }
  w.traceStep?.(unit, 'Check bay and unload');
  if (!atBay || Math.hypot(b.vx, b.vy) > 0.01 || Math.abs(b.av) > 0.01 || !parkingFits(w, car.spec, target, car, truck)) return;
  const progress = Math.min(1, (job.unloading ?? 0) + dt / 2.5);
  const blend = progress * progress * (3 - 2 * progress);
  const bedX = b.x - 1.5 * Math.cos(b.angle), bedY = b.y - 1.5 * Math.sin(b.angle);
  const hx = Math.cos(b.angle), hy = Math.sin(b.angle);
  const travel = (target.x-bedX)*hx + (target.y-bedY)*hy;
  const pose = {x: bedX + hx*travel*blend, y: bedY + hy*travel*blend, angle: b.angle};
  if (!parkingFits(w, car.spec, pose, car, truck)) return;
  Object.assign(car.body, pose, {alt: 1 - blend, vx: 0, vy: 0, av: 0});
  job.unloading = progress;
  if (progress < 1) return;
  delete car.towedBy;
  car.persistent = originalPersistent;
  car.spot = bay;
  w.registry.parkHousehold(record, bay, car.body.angle);
  delete record.parkedLot;
  service.returning = truck;
  delete service.job;
}
