// A stopped driver can split a rig or wagon, then back a compatible tractor
// or team to the same coupling. Only the power unit changes type in place.
import { parkingFits } from '../ai/parking';
import { VEHICLES, vehicleIndex } from '../../../shared/packs';
import { hitchOffset, trailerCentre } from '../../../shared/sim/physics';
import { seatCount } from '../../../shared/sim/truckBed';
import type { Player, Vehicle } from '../entities';
import { removeVehicle, spawnVehicle, unseatPed } from '../factory';
import { loadHorse } from './horseboxes';
import type { Registration } from '../vehicleRegistry';
import type { World } from '../world';

/** Too fast to hitch or unhitch (m/s). */
const STILL = 1.5;
/** How near the team's tail must be to a wagon's pole (m), and how square to it (rad). */
const REACH = 3.5, SQUARE = 0.9;
const FREIGHT_ANGLE = 35 * Math.PI / 180;
const FREIGHT_REACH = 3.2, FREIGHT_LATERAL = 1.25;

export function toggleHitch(w: World, pl: Player, v: Vehicle): void {
  if (v.spec.comesWhenCalled) { loadHorse(w, pl, v); return; } // riding: up a horse trailer's ramp
  if (!v.spec.hitch && !VEHICLES.some((s) => s.hitch?.team === v.spec.id)) return; // nothing here hitches
  if (Math.hypot(v.body.vx, v.body.vy) > (v.spec.roles.includes('sleighTeam') ? 0.3 : v.spec.movement === 'wheels' ? 0.6 : STILL)) { w.notify('info', 'Stop first.', pl); return; }
  if (v.spec.movement === 'wheels' && !w.registry.get(v)) {
    w.registry.registerSpawn(v);
    // Inventory and older untitled vehicles also need a durable cab identity
    // before accepting someone else's trailer.
    if (!w.registry.get(v)) w.registry.registerSpawn(v,v.owner === pl.id ? 'player:'+pl.ownerKey : 'fleet:unassigned');
  }
  if (v.spec.hitch) {
    const freight = v.spec.movement === 'wheels';
    const runners = v.spec.runners;
    unhitch(w, v);
    if (runners) w.notify('info', 'Runners parked. Back up to the pole and press Hitch to reconnect.', pl);
    if (freight) w.notify('info', 'Trailer unhitched.', pl);
  }
  else if (!hitch(w, v)) w.notify('info', v.spec.movement === 'wheels' ? 'Back the fifth wheel closer to the front of the trailer.' : 'Back up to a wagon’s pole to hitch on.', pl);
  else if (v.spec.runners) w.notify('info', 'Sleigh hitched. The runners need snow to move.', pl);
  else if (v.spec.movement === 'wheels') w.notify('info', 'Trailer hitched.', pl);
}

/** Changes a vehicle's type in place: health as the same share, riders past its seats put out. */
export function retype(w: World, v: Vehicle, type: number): void {
  const spec = VEHICLES[type];
  for (let s = seatCount(spec); s < v.seats.length; s++) {
    const p = v.seats[s] ? w.peds.get(v.seats[s]) : undefined;
    if (p) unseatPed(w, p, true);
  }
  v.hp = Math.max(1, (v.hp / v.spec.hp) * spec.hp);
  v.seats = Array.from({ length: seatCount(spec) }, (_, s) => v.seats[s] ?? 0);
  v.type = type;
  v.spec = spec;
  const record = w.registry.get(v);
  if (record) record.model = spec.id;
  v.stamina = Math.min(v.stamina, spec.stamina?.gallop ?? 0);
}

export function unhitch(w: World, v: Vehicle): Vehicle {
  const c = trailerCentre(v.body, v.spec, v.trailer);
  const cab = w.registry.get(v);
  const saved = cab?.freight;
  const wagon = spawnVehicle(w, vehicleIndex(v.spec.hitch!.wagon), c.x, c.y, v.trailer, saved?.color ?? v.color,
    v.spec.movement === 'wheels' ? {vin:saved?.vin, owner:saved?.owner ?? cab?.owner} : {});
  if (v.spec.runners) wagon.persistent = v.persistent;
  wagon.owner = v.owner;
  const record = w.registry.get(wagon);
  if (record && saved) { Object.assign(record,saved); wagon.hp = saved.hp; }
  else if (record && cab) { record.taken = cab.taken; record.reported = cab.reported; record.disguised = cab.disguised; }
  if (cab) delete cab.freight;
  retype(w, v, vehicleIndex(v.spec.hitch!.team));
  v.trailer = v.body.angle;
  delete v.trailerMotion;
  return wagon;
}

/** The standing wagon whose pole the team's tail is at, squared up to it; hitches on. */
export function hitch(w: World, v: Vehicle, target?: Vehicle): boolean {
  let best: { wagon: Vehicle; as: number } | null = null, bd = REACH;
  for (const o of target ? [target] : w.vehicles.values()) {
    if (!o.spec.hitchAs || o.wrecked || o.burning >= 0 || o.towedBy || Math.hypot(o.body.vx,o.body.vy) > STILL) continue;
    const as = vehicleIndex(o.spec.hitchAs);
    if (VEHICLES[as].hitch?.team !== v.spec.id) continue;
    // The pole: the front of the wagon. The team's tail: where its hitch would be.
    const px = o.body.x + Math.cos(o.body.angle) * o.spec.length / 2, py = o.body.y + Math.sin(o.body.angle) * o.spec.length / 2;
    const off = hitchOffset(VEHICLES[as]);
    const tx = v.body.x - Math.cos(v.body.angle) * off, ty = v.body.y - Math.sin(v.body.angle) * off;
    const d = Math.hypot(px - tx, py - ty);
    const square = Math.abs(Math.atan2(Math.sin(v.body.angle - o.body.angle), Math.cos(v.body.angle - o.body.angle)));
    if (v.spec.movement === 'wheels') {
      const lateral = Math.abs((tx-px)*Math.sin(o.body.angle)-(ty-py)*Math.cos(o.body.angle));
      const aligned = {x:px+Math.cos(v.body.angle)*off,y:py+Math.sin(v.body.angle)*off,angle:v.body.angle};
      if (square > FREIGHT_ANGLE || lateral > FREIGHT_LATERAL || d > FREIGHT_REACH || !parkingFits(w,v.spec,aligned,v,o)) continue;
    }
    if (VEHICLES[as].runners) {
      const aligned = { x: px + Math.cos(v.body.angle) * off, y: py + Math.sin(v.body.angle) * off, angle: v.body.angle };
      if (d > 1.5 || !parkingFits(w, v.spec, aligned, v, o)) continue;
    }
    if (d < bd && square < SQUARE) { bd = d; best = { wagon: o, as }; }
  }
  if (!best) return false;
  const o = best.wagon;
  const px = o.body.x + Math.cos(o.body.angle) * o.spec.length / 2, py = o.body.y + Math.sin(o.body.angle) * o.spec.length / 2;
  const cab = w.registry.get(v), trailer = w.registry.get(o);
  if (cab && trailer && v.spec.movement === 'wheels') {
    cab.freight = freightIdentity(trailer,o);
    if (cab.holder && cab.holder !== trailer.owner) cab.freight.taken = true;
    if (cab.holder === trailer.owner) cab.freight.taken = cab.freight.reported = cab.freight.disguised = false;
    const mate = trailer.recoveryMate && w.registry.find(trailer.recoveryMate);
    if (mate) delete mate.recoveryMate;
    delete cab.recoveryMate; delete cab.trailerBay;
  }
  retype(w, v, best.as);
  // The team's hitch onto the pole; the wagon trails from it at its own heading.
  const off = hitchOffset(v.spec);
  v.body.x = px + Math.cos(v.body.angle) * off;
  v.body.y = py + Math.sin(v.body.angle) * off;
  v.body.vx = 0; v.body.vy = 0;
  v.trailer = o.body.angle;
  delete v.trailerMotion; // the wagon starts at rest on the pole
  removeVehicle(w, o);
  return true;
}

function freightIdentity(r: Registration, v: Vehicle): NonNullable<Registration['freight']> {
  const {vin,owner,taken,reported,disguised} = r;
  return {vin,owner,taken,reported,disguised,color:v.color,hp:v.hp};
}
