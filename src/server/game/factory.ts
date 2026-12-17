import { weighBoat } from './systems/boatLoad';
// Creating, seating and removing entities.
import { newVin } from './vehicleRegistry';
import { generateName } from '../../shared/packs/characters';
import { Rng } from '../../shared/rng';
import { PEDS, UNARMED, VEHICLES, WEAPONS, paletteFor, weaponIndex } from '../../shared/packs';
import { emptyControls, newBody, trailerCentre } from '../../shared/sim/physics';
import { freshParts } from '../../shared/sim/parts';
import { onRoof, ROOF_MIN } from '../../shared/sim/roofWalk';
import { obbVsCircle } from '../../shared/world/collision';
import { flies } from '../../shared/sim/kinds';
import { cabSeats, seatCount } from '../../shared/sim/truckBed';
import type { Ai, HeldWeapon, Ped, Vehicle } from './entities';
import { giveGun, readyThrowable } from './items/gearGuns';
import { sitWith, standWith } from './combat/driverGun';
import { loose } from './determinism';
import type { World } from './world';

export function newAi(w: World): Ai {
  return {
    task: 'none', t: 0, think: loose(w) * 0.5, target: 0, tx: 0, ty: 0,
    block: -1, corner: 0, cdir: 1, crossing: 'none', drive: null, post: null, squad: 0, crew: 0, panicT: 0,
    enemy: 0, enemyT: 0, workT: 0,
  };
}

export function spawnPed(w: World, arch: number, x: number, y: number, angle = 0, withAi = true): Ped {
  const spec = PEDS[arch];
  const weapons: HeldWeapon[] = [{ w: UNARMED, ammo: 0, clip: 0 }];
  for (const l of spec.loadout) {
    if (w.rng.chance(l.chance)) giveWeapon({ weapons } as Ped, weaponIndex(l.weapon), l.ammo);
  }
  const p: Ped = {
    id: w.id(), kind: 'ped', walkDeferred: false, arch, spec, faction: spec.faction,
    body: newBody(x, y, angle), ctl: emptyControls(),
    hp: spec.hp, armor: spec.armor, dead: false, deadT: 0, down: 0, burning: 0,
    weapons, wi: weapons.length - 1, fireCd: 0, reloadT: 0, trigger: false, triggerPrev: false, aim: angle,
    cash: Math.round(w.rng.range(spec.cash[0], spec.cash[1])),
    vehicle: 0, seat: -1, player: null, ai: withAi ? newAi(w) : null,
    lastHitBy: 0, lastHitT: -99, persistent: false, revived: false, swimT: 0, jumpT: 0,
  };
  if (withAi) {
    const rng = new Rng(w.seed ^ Math.imul(p.id, 2654435761));
    const coin = rng.chance(0.5) ? 'female' : 'male';
    p.npcGender = spec.gender ?? coin;
    p.npcName = generateName(() => rng.next(), p.npcGender);
  }
  w.peds.set(p.id, p);
  return p;
}

/** Adds a weapon (or ammo for one already held). Returns the slot index. `bought`: it's the
 *  player's own now (kept when they die; entities HeldWeapon). */
export function giveWeapon(p: Ped, wi: number, ammo: number, bought = false): number {
  // A player's guns are their gear's (docs/INVENTORY.md): -1, nowhere to put it.
  if (p.player) return giveGun(p.player.gear, p, wi, ammo, bought).wi;
  const spec = WEAPONS[wi];
  const have = p.weapons.findIndex((h) => h.w === wi);
  if (have >= 0) {
    p.weapons[have].ammo += ammo;
    readyThrowable(p.weapons[have]);
    if (bought) p.weapons[have].bought = true;
    return have;
  }
  const clip = Math.min(spec.clip, ammo);
  p.weapons.push({ w: wi, ammo: ammo - clip, clip, ...(bought ? { bought: true as const } : {}) });
  p.weapons.sort((a, b) => WEAPONS[a.w].slot - WEAPONS[b.w].slot || a.w - b.w);
  return p.weapons.findIndex((h) => h.w === wi);
}

export function spawnVehicle(w: World, type: number, x: number, y: number, angle: number, color = -1, registration: { publicService?: boolean; vin?: string; owner?: string; slot?: string } = {}): Vehicle {
  const spec = VEHICLES[type];
  const pal = paletteFor(spec.colors);
  const v: Vehicle = {
    // These fields change throughout a commute. Keep the same object layout
    // as a car leaves a bay, drives and reserves the next one.
    parkingTarget: undefined, departureBay: undefined, surface: undefined,
    publicService: registration.publicService, vin: registration.vin ?? newVin(), id: w.id(), kind: 'veh', type, spec, body: newBody(x, y, angle), ctl: emptyControls(),
    color: color >= 0 ? color : pal[Math.floor(w.rng.next() * pal.length)],
    hp: spec.hp, burning: -1, wrecked: false, wreckT: 0,
    seats: new Array(seatCount(spec)).fill(0),
    siren: false, turret: angle, fireCd: 0, vw: 0, owner: 0, persistent: false, sinkT: 0, idleT: 0, spot: -1,
    stolenBy: 0, horn: false, trailer: angle, dents: [0, 0, 0, 0], parts: freshParts(),
    stamina: spec.stamina?.gallop ?? 0, blown: false, calledBy: 0, rearT: 0, boltT: 0, boltX: 0, boltY: 0,
  };
  if (!registration.publicService) w.registry.registerSpawn(v, registration.owner, registration.slot);
  w.vehicles.set(v.id, v);
  return v;
}

export function seatPed(w: World, p: Ped, v: Vehicle, seat: number): void {
  if (p.vehicle) unseatPed(w, p, false);
  p.move = null; p.jumpT = 0; // (any jump or climb under way ends: systems/parkour.ts)
  p.body.dive = undefined;
  v.seats[seat] = p.id;
  if (v.spec.movement === 'boat') weighBoat(w,v);
  if (seat === 0) {
    if(v.tie)v.tie=undefined;
    const slot = w.registry.get(v)?.slot;
    const bay = v.spot >= 0 ? v.spot : slot?.startsWith('parking:') ? Number(slot.slice(8)) : undefined;
    v.departureBay = !p.player && v.spec.movement === 'wheels' && !v.spec.trailer ? bay : undefined;
    v.spot = -1;
    w.registry.drive(p, v);
  }
  p.vehicle = v.id;
  p.seat = seat;
  sitWith(p, v.spec, seat); // (at the wheel, a one-handed weapon only)
  p.body.x = v.body.x; p.body.y = v.body.y;
  p.body.vx = 0; p.body.vy = 0;
}

/** Removes a ped from its vehicle, placing it beside the door if `place`. */
export function unseatPed(w: World, p: Ped, place = true): void {
  const v = w.vehicles.get(p.vehicle);
  if (v) w.registry.exit(p, v);
  leaveSeat(w, p, v, place);
}

function leaveSeat(w: World, p: Ped, v: Vehicle | undefined, place: boolean): void {
  if (v) {
    if (v.spec.runners && p.seat === 0 && v.seats[0] === p.id) {
      v.body.vx = v.body.vy = v.body.av = 0;
      v.ctl = emptyControls();
      delete v.trailerMotion;
      for (const id of v.seats.slice(1)) {
        const rider = w.peds.get(id);
        if (rider?.vehicle === v.id) unseatPed(w, rider);
      }
    }
    const curbExit = p.seat === 0 && !!v.parkingTarget;
    if (p.seat === 0) { v.pump = undefined; v.parkingTarget = undefined; v.departureBay = undefined; }
    if (v.seats[p.seat] === p.id) v.seats[p.seat] = 0;
    if (v.spec.movement === 'boat') weighBoat(w,v);
    if (place && v.spec.runners) stepOffBench(w, p, v);
    else if (place) placeBeside(w, p, v, p.seat % 2 === 0 && !curbExit ? -1 : 1, v.spec.saddles?.[p.seat]?.x ?? 0);
    // Out facing the way the vehicle was.
    p.body.angle = v.body.angle;
  }
  p.vehicle = 0;
  p.seat = -1;
  p.armAcross = undefined; p.armUntil = undefined;
  standWith(p);
}

/** Out on `side` (-1 left), level with `at` (m forward of the middle: where they sat, on a saddle),
 *  else the other side, else behind (or ahead, off a roof). */
function placeBeside(w: World, p: Ped, v: Vehicle, side: number, at = 0): void {
  const b = v.body;
  // A helicopter set down on a roof: you step out onto the roof, clear of its edge.
  // (The roof it's resting on: under it, or, by a taller block, the height it's at.)
  const under = w.statics.floorAt(b.x, b.y);
  const roof = flies(v.spec) && b.alt > ROOF_MIN ? (Math.abs(under - b.alt) < 1 ? under : b.alt) : 0;
  const fits = (x: number, y: number) => !roof || onRoof(w.statics, x, y, roof);
  const off = v.spec.width / 2 + 0.7, back = v.spec.length / 2 + 1;
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const spots = [[at, side * off], [at, -side * off], [-back, 0], [back, 0]];
  for (const [along, across] of roof ? spots : spots.slice(0, 2)) {
    const x = b.x + c * along - s * across, y = b.y + s * along + c * across;
    if (!w.statics.resolveCircle({ x, y }, 0.35, roof) && !w.map.isWater(x, y) && fits(x, y)) {
      p.body.x = x; p.body.y = y; p.body.alt = roof;
      return;
    }
  }
  p.body.alt = roof;
  if (roof) { p.body.x = b.x; p.body.y = b.y; return; } // nowhere else on the roof: under the rotor
  p.body.x = b.x - c * back;
  p.body.y = b.y - s * back;
  w.statics.resolveCircle(p.body, 0.35);
}

/** Dry ground to step out of a boat onto: beside it, ahead or behind, within a long step of the
 *  hull (the bank, a quay, a bridge end), or null out on open water. */
export function shoreBeside(w: World, v: Vehicle): { x: number; y: number } | null {
  const b = v.body, c = Math.cos(b.angle), s = Math.sin(b.angle);
  const hw = v.spec.width / 2, hl = v.spec.length / 2;
  for (const reach of [0.6, 1.2, 2.0, 3.0]) {
    for (const [fwd, side] of [[0, 1], [0, -1], [0.6, 1], [0.6, -1], [-0.6, 1], [-0.6, -1], [1, 0], [-1, 0]]) {
      const along = side ? fwd * hl : fwd * (hl + reach); // beside the hull, or off the bow / stern
      const across = side * (hw + reach);
      const x = b.x + c * along - s * across, y = b.y + s * along + c * across;
      if (!w.map.isWater(x, y) && !w.statics.resolveCircle({ x, y }, 0.35)) return { x, y };
    }
  }
  return null;
}

/** The first empty seat in the cab from `from` (-1: none); `bed`, in an open load bed's instead
 *  (shared/sim/truckBed.ts: only players ride there). */
export function freeSeat(v: Vehicle, from = 0, bed = false): number {
  const cab = cabSeats(v.spec);
  for (let i = bed ? Math.max(from, cab) : from, end = bed ? v.seats.length : Math.min(cab, v.seats.length); i < end; i++) if (!v.seats[i]) return i;
  return -1;
}

export function driverOf(w: World, v: Vehicle): Ped | null {
  return v.seats[0] ? w.peds.get(v.seats[0]) ?? null : null;
}

export function removePed(w: World, p: Ped): void {
  if (p.vehicle) unseatPed(w, p, false);
  w.peds.delete(p.id);
}

export function removeVehicle(w: World, v: Vehicle, unload = false, deferParking = false): void {
  w.registry.remove(v, unload, deferParking);
  for (const id of v.seats) {
    const p = id ? w.peds.get(id) : undefined;
    if (!p) continue;
    // The registry has already parked or removed this VIN. A rider leaving with it
    // must not register the vehicle again or replace its offscreen parking claim.
    leaveSeat(w, p, v, !!p.player);
    if (!p.player) removePed(w, p);
  }
  w.vehicles.delete(v.id);
}

// Follow the swung bench, checking both sides and successive rows for
// solid ground. Each released passenger reserves their own landing space.
function stepOffBench(w: World, p: Ped, v: Vehicle): void {
  const t = v.spec.trailer!, seat = v.spec.saddles![p.seat];
  const at = trailerCentre(v.body, v.spec, v.trailer);
  const c = Math.cos(v.trailer), s = Math.sin(v.trailer);
  const along = seat.x + t.hitch! + t.length / 2;
  const side = Math.sign(seat.y!);
  for (let row = 0; row < 8; row++) for (const sign of [side, -side]) {
    const a = along - Math.floor(row / 2) * 0.9, b = sign * (t.width / 2 + 0.75 + row % 2);
    const x = at.x + a * c - b * s, y = at.y + a * s + b * c;
    if (w.map.isWater(x, y) || w.statics.resolveCircle({ x, y }, 0.4)) continue;
    const foot = { x, y, r: 0.4 };
    let busy = false;
    w.vehiclesNear(x, y, 20, other => {
      const b = other.body, spec = other.spec;
      if (b.alt > 2 || busy) return;
      if (obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle), spec.length / 2, spec.width / 2, foot)) busy = true;
      if (spec.trailer) {
        const ctr = trailerCentre(b, spec, other.trailer);
        if (obbVsCircle(ctr.x, ctr.y, Math.cos(other.trailer), Math.sin(other.trailer), spec.trailer.length / 2, spec.trailer.width / 2, foot)) busy = true;
      }
    });
    for (const other of w.peds.values()) if (!other.vehicle && Math.hypot(other.body.x - x, other.body.y - y) < 0.8) { busy = true; break; }
    if (busy) continue;
    Object.assign(p.body, { x, y, alt: 0, vx: 0, vy: 0 });
    return;
  }
  placeBeside(w, p, v, side);
}
