// A depot's vans on their rounds (ServiceSpec.rounds): each round calls at a few homes in one part of
// town. At each, the van pulls up at the curb, the courier walks the parcel to the door, stands
// there a moment and walks back, and the van goes on; after the last it heads back to the depot.
// StationFleet deploys and recalls the vans; this plans a round and runs a stop.
import { SERVICES } from '../../../shared/packs';
import { homes } from '../../../shared/story/streetRow';
import { DIR_VEC, SIDEWALK_W, type Lot } from '../../../shared/world/cityTypes';
import { frontStep } from '../../../shared/world/frontDoor';
import { laneOf } from '../ai/route';
import { setTask } from '../ai/tasks';
import type { Ped, Vehicle } from '../entities';
import { unseatPed } from '../factory';
import type { Unit } from '../serviceRoster';
import type { World } from '../world';

type Point = { x: number; y: number };

/** Front doors: houses (and their yards) facing a street (shared story/streetRow.ts). */
export { homes };

/** The step outside the house's front door (shared world/frontDoor.ts: the one painted there). */
export const doorstep = (lot: Lot): Point => frontStep(lot);

/** A curbside spot in the outer lane of the street nearest `at` (`offset` m along it from the point
 *  level with `at`), facing the way that lane runs. */
export function kerbPose(w: World, at: Point, offset = 0): Point & { angle: number } {
  const { seg, t } = w.map.nearestSegment(at.x, at.y);
  const dir = (seg.axis === 'h' ? at.y - seg.y0 : seg.x0 - at.x) >= 0 ? 1 : -1;
  const lane = laneOf(w, seg, dir, seg.lanes - 1);
  const length = Math.hypot(lane.ex - lane.sx, lane.ey - lane.sy);
  const center = seg.axis === 'h' ? seg.x0 + t : seg.y0 + t;
  const along = (center - (seg.axis === 'h' ? lane.sx : lane.sy)) * dir;
  const s = Math.max(8, Math.min(length - 8, along + offset));
  return { x: lane.sx + s * lane.hx, y: lane.sy + s * lane.hy, angle: Math.atan2(lane.hy, lane.hx) };
}

/** Where to pull up for a lot's front door at `door`: the curb of the street it faces (out past its
 *  front edge and the sidewalk, so a corner lot's side street isn't taken for it). */
export function kerbFor(w: World, lot: Lot, door: Point): Point & { angle: number } {
  if (lot.front < 0) return kerbPose(w, door);
  const r = lot.rect, [dx, dy] = DIR_VEC[lot.front];
  const edge = dx > 0 ? r.x1 - door.x : dx < 0 ? door.x - r.x0 : dy > 0 ? r.y1 - door.y : door.y - r.y0;
  const out = Math.max(0, edge) + SIDEWALK_W + 1;
  return kerbPose(w, { x: door.x + dx * out, y: door.y + dy * out });
}

/** A fresh round for a van: `stops` homes near one another, from a random one onward, each next
 *  the nearest not just next door. `kerb(door)`: where the van pulls up for it. */
export function planRound(w: World, u: Unit, kerb: (door: Point) => Point | undefined): void {
  const spec = SERVICES[w.city.services.find((p) => p.lot === u.lot)!.spec].rounds!;
  const all = homes(w.city);
  u.beat = []; u.doors = []; u.waypoint = 0; delete u.stopUntil;
  if (!all.length) return;
  let at = doorstep(w.rng.pick(all));
  const used = new Set<Point>();
  for (let n = 0; n < spec.stops; n++) {
    const kerbside = kerb(at);
    if (kerbside) { u.beat.push(kerbside); u.doors.push(at); }
    used.add(at);
    let next: Point | undefined, best = Infinity;
    for (const lot of all) {
      const d = doorstep(lot), far = Math.hypot(d.x - at.x, d.y - at.y);
      if (far > 40 && far < best && ![...used].some((p) => Math.hypot(p.x - d.x, p.y - d.y) < 40)) { best = far; next = d; }
    }
    if (!next) break;
    at = next;
  }
}

/** A van at its current stop: pulls up, sends the courier to the door, waits. True while the stop
 *  has the van (the fleet leaves it be); false when it's driving (or the courier's walking back). */
export function runStop(w: World, u: Unit, v: Vehicle, courier: Ped): boolean {
  const kerb = u.beat[u.waypoint], door = u.doors?.[u.waypoint];
  if (!kerb || !door) return false;
  const spec = SERVICES[w.city.services.find((p) => p.lot === u.lot)!.spec].rounds!;
  const hold = () => { v.waitingForCrew = true; v.ctl.throttle = v.ctl.steer = 0; v.ctl.handbrake = true; delete v.serviceGoal; return true; };
  if (u.stopUntil !== undefined) {
    if (w.time < u.stopUntil && courier.vehicle !== v.id) return hold();
    // Delivered: back to the van (the fleet sends the crew back) and on to the next.
    delete u.stopUntil;
    u.waypoint++;
    return false;
  }
  // A siren stop near the address is not an invitation to step into traffic.
  if (courier.vehicle !== v.id || v.seats[0] !== courier.id || courier.ai?.drive?.yieldT) return false;
  if (Math.hypot(v.body.x - kerb.x, v.body.y - kerb.y) > 9 || Math.hypot(v.body.vx, v.body.vy) > 1) return false;
  unseatPed(w, courier, true);
  courier.ai!.post = { x: door.x, y: door.y, angle: Math.atan2(door.y - courier.body.y, door.x - courier.body.x), doing: 'Making a delivery' };
  setTask(courier, 'stand');
  u.stopUntil = w.time + spec.dwell;
  return hold();
}
