import { throwPed } from '../../../shared/sim/pedImpact';
// Articulated trailers: swing behind the tractor (shared/sim/trailer.ts, as the client predicts
// them), stop or drag the rig against walls, shove cars, flatten people.
import { flies, floats } from '../../../shared/sim/kinds';
import { PED_RADIUS, stepTrailer, trailerBraking, trailerCentre, trailerFold } from '../../../shared/sim/physics';
import { wrapAngle } from '../../../shared/math';
import { obbVsCircle } from '../../../shared/world/collision';
import { bump, vehicleContact } from '../../../shared/sim/dynamic';
import { tunedSpec } from '../../../shared/sim/tuning';
import { settleTrailerContacts } from './contacts';
import { damagePed, protectedPlayer, wallCrash } from '../combat/damage';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { untouchable } from '../../../shared/kids';

export function updateTrailers(w: World, dt: number): void {
  const hitVehicles: Vehicle[] = [];
  const hitIds = new Set<number>();
  const remember = (v: Vehicle) => { if (!hitIds.has(v.id)) { hitIds.add(v.id); hitVehicles.push(v); } };
  for (const v of w.vehicles.values()) {
    const t = v.spec.trailer;
    if (!t) continue;
    if (v.plannedTrailer !== undefined) {
      // A yard shunt (ai/freightExit.ts) lays the trailer where it planned it.
      v.trailer = v.plannedTrailer;
      delete v.plannedTrailer;
    } else {
      const vx = v.body.vx, vy = v.body.vy;
      // With its mass, braking on the rig's own surface (as the client predicts it).
      const motion = (v.trailerMotion ??= { rate: 0, vx: 0, vy: 0, at: NaN });
      const step = stepTrailer(v.body, v.spec, v.trailer, dt, w.statics, { motion, braking: trailerBraking(v.body, v.ctl), surface: v.surface ?? 0 });
      v.trailer = step.angle;
      // The trailer's corner into a wall dents the rig like the cab's would.
      if (step.wall) wallCrash(w, v, step.wall, vx, vy);
      jackknife(w, v, step.bound, step.folded);
    }
    const ctr = trailerCentre(v.body, v.spec, v.trailer);
    shove(w, v, ctr.x, ctr.y, Math.cos(v.trailer), Math.sin(v.trailer), t.length / 2, t.width / 2, remember);
  }
  // Trailers move after the ordinary vehicle-contact phase. Immediately
  // revisit only impacted traffic, including any car-to-car chain they start.
  settleTrailerContacts(w, hitVehicles);
}

/** Folded hard against the tractor (shared/sim/trailer.ts), backed into the stop (the rig binds) or
 *  slammed into it at speed (a jackknife on a slick road): the trailer's nose dents the cab, and the
 *  driver hears about it once per fold. */
function jackknife(w: World, v: Vehicle, bound: boolean, hit: boolean): void {
  const folded = Math.abs(wrapAngle(v.trailer - v.body.angle)) >= trailerFold(v.spec) - 0.02;
  if (!folded) { v.jackknifed = false; return; }
  if (v.jackknifed || !(bound || (hit && Math.hypot(v.body.vx, v.body.vy) > 3))) return;
  v.jackknifed = true;
  v.hp = Math.max(1, v.hp - v.spec.hp * 0.02);
  const pl = v.seats[0] ? w.peds.get(v.seats[0])?.player : undefined;
  if (pl) w.notify('info', 'Jackknifed. Pull forward to straighten it out.', pl);
}

/** Full oriented-box trailer contacts (the old three circles could miss
 * long-car corners). The trailer remains tied to its tractor while the hit
 * shares momentum by actual mass. Only active contacts construct a scratch
 * body or run the regular vehicle collision solver. */
function shove(w: World, v: Vehicle, x: number, y: number, c: number, s: number,
    hl: number, hw: number, remember: (v: Vehicle) => void): void {
  const t = v.spec.trailer!;
  const trailer = { x, y, angle: v.trailer, hl, hw };
  // The trailer's own mass acts at its box. The tractor is connected by a
  // hitch constraint and already participates in separate cab collisions;
  // counting its mass here again overstates the force of trailer impacts.
  const mass = { mass: t.mass ?? v.spec.mass * .5, length: t.length,
    width: t.width, height: t.height, movement: 'wheels' };
  // The index holds vehicle centers in 16 m cells. Include their possible
  // lengths, not only the trailer half-length, before exact OBB testing.
  w.vehHash.query(x, y, hl + 24, (o) => {
    if (o === v || (o.towedBy && !o.liftedEnd) ||
        o.towedBy === v.id || v.towedBy === o.id ||
        (flies(o.spec) && o.body.alt > 2) || floats(o.spec)) return;
    const span = hl + hw + (o.spec.length + o.spec.width) / 2;
    if (Math.abs(x - o.body.x) > span || Math.abs(y - o.body.y) > span) return;
    const floor = w.statics.groundAt(x, y) + v.body.alt;
    const otherFloor = w.statics.groundAt(o.body.x, o.body.y) + o.body.alt;
    if (floor >= otherFloor + o.spec.height ||
        otherFloor >= floor + t.height) return;
    if ((v.liftedEnd || v.wheelLoad) && (o.liftedEnd || o.wheelLoad)) return;
    const h = vehicleContact(trailer, { x: o.body.x, y: o.body.y,
      angle: o.body.angle, hl: o.spec.length / 2, hw: o.spec.width / 2 });
    if (!h) return;
    // A scratch trailer body receives the equal/opposite collision impulse;
    // pass its resulting motion back to the rigid towing tractor.
    const proxy = { ...v.body, x: trailer.x, y: trailer.y, angle: v.trailer };
    const fromVx = proxy.vx, fromVy = proxy.vy, fromAv = proxy.av;
    // A trailer can overlap the side of a small car by several meters in
    // one step, especially while swinging. Resolve contact incrementally;
    // do not teleport the struck car or the entire tractor across that
    // distance in a single 30 Hz update. Repeated ticks remove the rest.
    const contact = { ...h, depth: Math.min(h.depth, 0.3) };
    bump(proxy, mass, o.body, tunedSpec(o.spec, o.mods), contact, false,
      !!(v.liftedEnd || v.wheelLoad), !!(o.liftedEnd || o.wheelLoad));
    v.body.x += proxy.x - trailer.x; v.body.y += proxy.y - trailer.y;
    trailer.x = proxy.x; trailer.y = proxy.y;
    v.body.vx += proxy.vx - fromVx; v.body.vy += proxy.vy - fromVy;
    v.body.flight = proxy.flight; v.body.spin = proxy.spin;
    v.body.av += (proxy.av - fromAv) * 0.5;
    remember(o);
  });
  w.pedHash.query(trailer.x, trailer.y, hl + 2, (p) => {
    if (p.body.tumble !== undefined || p.vehicle || p.dead || p.jumpT > 0) return;
    const foot = w.statics.groundAt(p.body.x, p.body.y) + p.body.alt;
    const bottom = w.statics.groundAt(trailer.x, trailer.y) + v.body.alt;
    if (foot >= bottom + t.height || foot + 1.8 <= bottom) return;
    const h = obbVsCircle(trailer.x, trailer.y, c, s, hl, hw, { x: p.body.x, y: p.body.y, r: PED_RADIUS });
    if (!h) return;
    p.body.x -= h.nx * h.depth; p.body.y -= h.ny * h.depth;
    const closing = -v.body.vx*h.nx-v.body.vy*h.ny;
    if (closing > (p.player ? 7 : 5) && !untouchable(p.spec) && !protectedPlayer(w,p,v.seats[0])) {
      throwPed(p.body,v.spec,v.body.vx,v.body.vy,-h.nx,-h.ny,v.body);
      p.down = Math.max(p.down, 1.2);
      damagePed(w, p, closing * closing * 0.3, v.seats[0], { vehicle: true });
    }
  });
}
