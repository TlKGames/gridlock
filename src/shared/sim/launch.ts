import type { VehicleSpec } from '../packs';
import type { StaticWorld } from '../world/collision';
import { GRAVITY } from '../world/practiceRamp';
import type { Body } from './physics';
import type { Heft } from './dynamic';

export function roadBody(s: Heft) {
  return !s.gaits && (s.movement === 'bike' || s.movement === 'wheels' || s.movement === 'tracks');
}

export const rigMass = (s: Heft) => s.mass + (s.trailer ? s.trailer.mass ?? s.mass * .5 : 0);

// A wheel cannot pull the road upward. At a convex break the normal force
// goes to zero when v² / radius exceeds gravity normal to the road. Use the
// wheelbase along the path to filter curb seams and estimate the incoming
// tangent. Intersect the two tangents inside this tick to locate the lip.
export function takeoff(w: StaticWorld, s: VehicleSpec, b: Body, x: number, y: number): number {
  const speed2 = b.vx*b.vx + b.vy*b.vy;
  if (speed2 < 4 || !roadBody(s) || !w.flightFloor) return 0;
  const dx = b.x-x, dy = b.y-y, ds = Math.hypot(dx,dy);
  if (ds < 1e-5) return 0;
  const ux = dx/ds, uy = dy/ds;
  const load = rigMass(s) / s.mass;
  const forward = Math.abs(ux*Math.cos(b.angle) + uy*Math.sin(b.angle));
  // A coupled axle spreads the change of grade across a longer support base.
  const span = Math.max(.65, .34*(s.length*forward + s.width*Math.sqrt(Math.max(0,1-forward*forward)))
    + (s.trailer?.length ?? 0)*.35*(1-1/load));
  const z0 = w.flightFloor(x,y), z1 = w.flightFloor(b.x,b.y);
  const incoming = (z0-w.flightFloor(x-ux*span,y-uy*span))/span;
  const across = (z1-z0)/ds;
  if (incoming <= across + 1e-6) return 0;
  const outgoing = (w.flightFloor(b.x+ux*span,b.y+uy*span)-z1)/span;
  // A step down can start and finish inside one tick. In that case
  // both distant tangents are level, but support has disappeared.
  // Ignore isolated height changes within the suspension travel.
  const drop = (incoming-across)*ds;
  const bend = incoming-(drop > .2 ? Math.min(across,outgoing) : outgoing);
  // Heavier sprung loads take longer to unload at the same suspension stiffness.
  const inertia = Math.cbrt(rigMass(s)/1500);
  if (bend <= 0 || speed2*bend <= GRAVITY*(span+ds)*(1+incoming*incoming)*Math.max(.55, inertia)) return 0;
  // Springs can follow an isolated step, even if the one-tick slope
  // looks like a steep ramp. Check the relief beyond both axles.
  const back = w.flightFloor(x-2*ux*span,y-2*uy*span);
  const reach = Math.max(4,2*span);
  const ahead = w.flightFloor(b.x+ux*reach,b.y+uy*reach);
  const rear = z0-incoming*span, front = z1+outgoing*span;
  const relief = Math.max(back,rear,z0,z1,front,ahead)-Math.min(back,rear,z0,z1,front,ahead);
  if (relief <= .17) return 0;
  // The unloaded suspension must extend before all four tires leave.
  // At low speeds the axles cross the crest separately. A genuine drop
  // still leaves the car unsupported even at low forward speed.
  if (drop <= .2 && (speed2 < GRAVITY*span*8 || speed2*bend*bend < 2*GRAVITY*.18*inertia)) return 0;
  const left = Math.min(1, (incoming-across)/bend);
  if (left <= 0 || Math.abs(incoming) > 1.25) return 0;
  // Redirect speed, never add kinetic energy. A flat lip starts with zero
  // vertical speed. A falling road can still fall away faster than the body.
  // A short, slow climb spends part of its vertical motion unloading
  // the suspension. Blend back to the approach tangent at speed.
  const release = Math.min(1,Math.max(0,(speed2/(GRAVITY*Math.min(1.6,span))-8)/15));
  const slope = incoming>0 ? incoming*release : incoming;
  const scale = 1/Math.hypot(1,slope);
  b.vx *= scale; b.vy *= scale;
  b.flight = Math.sqrt(speed2)*scale*slope;
  const facing = ux*Math.cos(b.angle)+uy*Math.sin(b.angle);
  b.pitch = Math.atan(incoming*facing);
  // Carry the angular speed of the approach into free flight. A straight
  // ramp has zero pitch rate, even when the flight path later turns down.
  const prior = (rear-back)/span;
  const rate = (b.pitch-Math.atan(prior*facing))*Math.sqrt(speed2)/span;
  b.pitchRate = Math.max(-.55,Math.min(.55,rate*release));
  return left;
}

// Delta-v from the shared collision solver. A rising bumper deflects part of
// the crush impulse up. Side loading applies torque about the outside tire.
export function strikeBody(b: Body, s: Heft, dx: number, dy: number, hitHeight: number) {
  if (!roadBody(s) || !s.height || !s.width) return;
  const delta = Math.hypot(dx,dy);
  if (delta < 1) return;
  const side = dy*Math.cos(b.angle)-dx*Math.sin(b.angle);
  const h = s.height*.34, track = s.width*.42;
  const lift = delta*Math.min(.19, .065 + .075*hitHeight/s.height);
  // Energy to unload the springs before leaving contact.
  const up2 = lift*lift - 2*GRAVITY*.12;
  if (up2 > 0 && b.flight === undefined) b.flight = Math.sqrt(up2);
  const inertia = (s.width**2 + s.height**2)/12 + h*h + track*track;
  // Only the part of the impulse below the centerline trips the tires.
  const spin = side*Math.min(h,hitHeight*.45)*.52/inertia;
  if (b.flight !== undefined && s.length) {
    const along = dx*Math.cos(b.angle)+dy*Math.sin(b.angle);
    b.pitchRate = (b.pitchRate ?? 0) - along*h/(s.length**2+s.height**2)*1.5;
  }
  if (s.movement !== 'bike' && Math.abs(spin) > .4) b.spin = (b.spin ?? 0) + spin;
}

// Roll around the supporting edge. The COM climbs to the balance point,
// falls to the next face, and loses energy on each face strike.
export function stepRoll(b: Body, s: VehicleSpec, dt: number, lateral: number, recover: boolean) {
  if (!roadBody(s) || s.movement === 'bike') return;
  const h = s.height*.34, track = s.width*.42;
  const inertia = (s.width**2+s.height**2)/12 + h*h + track*track;
  const air = b.flight !== undefined;
  const r = b.roll ?? 0;
  let spin = b.spin ?? 0;
  if (!r && !spin && (air || Math.abs(lateral)*h <= GRAVITY*track)) return;
  const quarter = Math.PI/2;
  const face = Math.round(r/quarter)*quarter;
  if (!air && recover && Math.abs(spin)<.05 && Math.abs(face)>1 && Math.hypot(b.vx,b.vy)<1) {
    // Rock a stranded car back over its balance point with the controls.
    spin = -Math.sign(face)*Math.sqrt(2*GRAVITY*Math.hypot(track,h)/inertia);
  }
  if (!air && !spin && Math.abs(r-face)<.001 && !lateral) return;
  if (!air) {
    const sn = Math.sin(r), cs = Math.cos(r);
    const restoring = track*cs*Math.sign(sn || spin || lateral) - h*sn*Math.sign(cs);
    spin += (lateral*h - GRAVITY*restoring)*dt/inertia;
    spin *= Math.exp(-.7*dt);
  }
  let next = r + spin*dt;
  if (!air && (r-face)*(next-face) <= 0 && r !== face) {
    spin *= .54;
    if (Math.abs(spin)<1.05) { next=face; spin=0; }
  }
  b.roll = Math.atan2(Math.sin(next),Math.cos(next));
  b.spin = spin;
  if (!air && !spin && Math.abs(b.roll)<1e-4) b.roll = b.spin = undefined;
}
