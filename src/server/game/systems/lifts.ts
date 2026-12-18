import { FX } from '../../../shared/protocol';
import { ladderMove,moveWire } from '../../../shared/sim/parkour';
// Elevators and stairwells between a tower's or apartment building's floors (world/levels.ts,
// world/floors.ts, world/stairs.ts). A player stands at the elevator and picks a floor, or walks the
// stairs a floor at a time; AI chasing someone on another floor of the same building walks to the
// elevator (in an apartment building, the stairwell's landing) and comes up after them (`route`).
import { dist } from '../../../shared/math';
import { flies } from '../../../shared/sim/kinds';
import { ROOF_MIN } from '../../../shared/sim/roofWalk';
import type { City } from '../../../shared/world/cityTypes';
import type { Interior } from '../../../shared/world/interiors';
import { FLOOR_H, LEVEL_BAND, floorOf, groundOf, isWayStrip } from '../../../shared/world/levels';
import { type FireEscape, fireEscapes } from '../../../shared/world/fireEscapes';
import { type RoofDoor, roofDoors } from '../../../shared/world/roofDoors';
import { StairIndex, stairwellOn } from '../../../shared/world/stairs';
import { doorway } from '../ai/doors';
import type { Ped, Player, Vehicle } from '../entities';
import { seatPed } from '../factory';
import type { World } from '../world';

/** The elevator spot of interior `i` on floor f (0 = the lobby). */
export const liftOn = (i: Interior, f: number): { x: number; y: number } | null =>
  f === 0 ? i.lift ?? null : i.floors[f - 1]?.lift ?? null;

const inRoom = (i: Interior, x: number, y: number, m = 0.4) => x > i.room.x0 - m && x < i.room.x1 + m && y > i.room.y0 - m && y < i.room.y1 + m;

/** The building with elevators a point (on any floor) is in. */
export function liftBuilding(w: World, x: number, y: number): Interior | undefined {
  const g = groundOf(x, y);
  return w.city.interiors.find((i) => i.lift && inRoom(i, g.x, g.y));
}

/** Puts a ped at a spot, at a height (0 indoors and on the street; a roof's, up on one). */
function moveTo(p: Ped, at: { x: number; y: number }, alt = 0): void {
  p.body.x = at.x; p.body.y = at.y; p.body.vx = 0; p.body.vy = 0; p.body.alt = alt;
}

/** How near a fire escape's foot (or its top, on the roof) you have to be to climb it (m). */
const LADDER_R = 0.9;

const doorsOf = new WeakMap<City, RoofDoor[]>();
/** Interior k's roof door (world/roofDoors.ts), if its stairs go up to one. */
function roofDoor(w: World, k: number): RoofDoor | undefined {
  let all = doorsOf.get(w.city);
  if (!all) { all = roofDoors(w.city); doorsOf.set(w.city, all); }
  return all.find((d) => d.k === k);
}

/** A player at an elevator rides it to floor `to` (interior index `k`). */
export function ride(w: World, pl: Player, k: number, to: number): string | null {
  const p = w.peds.get(pl.pid), i = w.city.interiors[k];
  if (!p || p.dead || p.vehicle || !i?.lift) return 'Not now.';
  const here = liftOn(i, floorOf(p.body.x)), there = liftOn(i, to);
  if (!here || !there) return 'No such floor.';
  if (dist(p.body.x, p.body.y, here.x, here.y) > 2.5) return 'Stand at the elevator.';
  if(p.move||p.down>0)return 'Not now.';
  if(i.layout==='barn'&&floorOf(p.body.x)!==to){
    const f=floorOf(p.body.x),rail=i.lift!;
    beginLadder(w,p,{x:rail.x+f*LEVEL_BAND,y:rail.y},there,f*FLOOR_H,to*FLOOR_H,rail.angle);
    return null;
  }
  moveTo(p, there);
  return null;
}

/** From the elevator, up to the roof: out of the roof door onto it, or (a building with no stairs up
 *  there) straight into a helicopter waiting on it. */
export function toRoof(w: World, pl: Player, k: number): string | null {
  const p = w.peds.get(pl.pid), i = w.city.interiors[k];
  if (!p || p.dead || p.vehicle || !i?.lift) return 'Not now.';
  const here = liftOn(i, floorOf(p.body.x));
  if (!here || dist(p.body.x, p.body.y, here.x, here.y) > 2.5) return 'Stand at the elevator.';
  const door = roofDoor(w, k);
  if (door) { swingRoofDoor(w, k); moveTo(p, door.step, door.h); return null; }
  return boardRoofHeli(w, p, i);
}

/** Someone on a roof walking into its stair housing's door goes in, onto the top floor's landing. */
function inAtRoofDoor(w: World, p: Ped): void {
  const bi = w.statics.roofAt(p.body.x, p.body.y);
  if (bi < 0) return;
  const k = w.city.interiors.findIndex((i) => i.building === bi);
  const door = k < 0 ? undefined : roofDoor(w, k);
  if (!door || Math.abs(p.body.alt - door.h) > 1 || dist(p.body.x, p.body.y, door.door.x, door.door.y) > 0.75) return;
  if (p.ctl.mx * door.out.x + p.ctl.my * door.out.y > -0.3) return; // walking in, not along the wall
  const i = w.city.interiors[k], top = stairwellOn(i, i.floors.length);
  if (top) { swingRoofDoor(w, k); moveTo(p, top.landing); }
}

/** Into the helicopter set down on interior i's roof, if there is one free. */
function boardRoofHeli(w: World, p: Ped, i: Interior): string | null {
  let heli: Vehicle | undefined;
  for (const v of w.vehicles.values()) {
    if (!flies(v.spec) || v.wrecked || v.burning >= 0 || w.statics.roofAt(v.body.x, v.body.y) !== i.building) continue;
    if (v.body.alt > w.statics.floorAt(v.body.x, v.body.y) + 1) continue; // still in the air
    heli = v;
    break;
  }
  if (!heli) return 'No helicopter on the roof.';
  const driver = heli.seats[0] ? w.peds.get(heli.seats[0]) : undefined;
  const seat = !driver ? 0 : heli.seats.findIndex((s, n) => n > 0 && !s);
  if (seat < 0 || (driver && !driver.player)) return 'Someone else has it.';
  seatPed(w, p, heli, seat);
  return null;
}

/** When a player last heard the roof door was shut (so walking into it doesn't spam them). */
const roofNag = new WeakMap<Player, number>();

/** A player on foot at the top of the top floor's flight goes out of the roof door onto the roof
 *  (with no door up there, into a helicopter waiting on it). Between floors the stairs are walked
 *  (world/stairs.ts crossLanding, in the foot step). On a roof, in through its door. */
export function climbStairs(w: World, pl: Player, p: Ped): void {
  if (p.dead || p.vehicle || p.move || p.down>0 || p.sitAt) return;
  if (climbLadder(w, p)) return;
  if (p.body.alt > ROOF_MIN) { inAtRoofDoor(w, p); return; }
  const hit = w.stairs.at(p.body.x, p.body.y);
  if (!hit?.s.roof || StairIndex.way(hit.s, p.body.x, p.body.y) <= 0) return;
  const i = w.city.interiors[hit.k];
  const door = roofDoor(w, hit.k);
  if (door) { swingRoofDoor(w, hit.k); moveTo(p, door.step, door.h); return; }
  const err = boardRoofHeli(w, p, i);
  if (err && w.time - (roofNag.get(pl) ?? -99) > 4) { roofNag.set(pl, w.time); w.notify('info', 'The roof door is locked.', pl); }
}

const laddersOf = new WeakMap<City, FireEscape[]>();
/** Every fire escape in the city (world/fireEscapes.ts). */
export function ladders(w: World): FireEscape[] {
  let all = laddersOf.get(w.city);
  if (!all) { all = fireEscapes(w.city); laddersOf.set(w.city, all); }
  return all;
}

function beginLadder(w:World,p:Ped,rail:{x:number;y:number},end:{x:number;y:number},z0:number,z1:number,angle:number){
  p.move=ladderMove(p.body,rail,end,z0,z1,angle);
  p.body.angle=p.aim=angle;
  p.body.vx=p.body.vy=0;
  p.jumpT=p.move.dur;
  w.emit(FX.Move,p.id,...moveWire(p.move));
}

/** Someone walking into a fire escape's foot climbs it to the roof; walking off the roof's edge at
 *  its top, down it to the street. Whether they went. */
function climbLadder(w: World, p: Ped): boolean {
  const onRoof = p.body.alt > ROOF_MIN;
  if (!onRoof && floorOf(p.body.x) !== 0) return false;
  for (const l of ladders(w)) {
    const push = p.ctl.mx * l.out.x + p.ctl.my * l.out.y;
    if (onRoof) {
      if (Math.abs(p.body.alt - l.h) > 1 || push < 0.5 || dist(p.body.x, p.body.y, l.top.x, l.top.y) > LADDER_R) continue;
    } else {
      if (push > -0.5 || dist(p.body.x, p.body.y, l.foot.x, l.foot.y) > LADDER_R) continue;
    }
    beginLadder(w,p,{x:l.at.x+.57*l.out.x,y:l.at.y+.57*l.out.y},onRoof?l.foot:l.top,
      onRoof?l.h:0,onRoof?0:l.h,Math.atan2(-l.out.y,-l.out.x));
    return true;
  }
  return false;
}

/** Interior k's roof door swings open as someone goes through it (world/doors.ts). */
function swingRoofDoor(w: World, k: number): void {
  const d = w.statics.doors.list.find((x) => x.roof && x.k === k);
  if (d) w.statics.doors.open(d.id, 1);
}

/** AI heading for a point: where to walk now when the way isn't straight. On the same floor, through
 *  a walk-in place's doorway (ai/doors.ts); on another floor, in through the door, to the elevator, and
 *  arriving at the elevator takes them up or down. Null when they can head straight there. */
export function route(w: World, p: Ped, tx: number, ty: number): { x: number; y: number } | null {
  const tf = floorOf(tx), mf = floorOf(p.body.x);
  if (tf === mf) return mf === 0 ? doorway(w, p, tx, ty) : null;
  // A railway's viaduct (or a train on it): no walking up to it.
  if (isWayStrip(tf) || isWayStrip(mf)) return null;
  const i = liftBuilding(w, tf > 0 ? tx : p.body.x, tf > 0 ? ty : p.body.y);
  if (!i) return null;
  const here = liftOn(i, mf), there = liftOn(i, tf);
  if (!here || !there) return null;
  // On the ground floor (in the street, or in another shop): through the doors to the lobby elevator.
  if (mf === 0) { const via = doorway(w, p, here.x, here.y); if (via) return via; }
  if (dist(p.body.x, p.body.y, here.x, here.y) < 1.3) { moveTo(p, there); return there; }
  return here;
}
