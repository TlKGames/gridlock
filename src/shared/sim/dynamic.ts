// Moving things in the way: vehicles as oriented boxes. The server pushes vehicles and peds apart
// (systems/contacts.ts); the client's prediction of its own car or ped (client/game/predict.ts) uses
// `blockBy` to stop at other vehicles where they're drawn, instead of driving or walking into them
// and being pulled back out by the server a moment later.
import type { StaticWorld } from '../world/collision';
import { rigMass, strikeBody } from './launch';
import { obbVsCircle, rayAabb } from '../world/collision';
import { contactImpulse } from './impact';
import type { Body } from './physics';

/** A vehicle's footprint: center, heading, half length and half width (`id`: which vehicle);
 *  `vx`/`vy`/`heft`: how it's moving and its weight, for a bump (the client's obstacles); `h`: how
 *  tall (a hood to slide across, sim/parkour.ts). */
export interface Obb { x: number; y: number; angle: number; hl: number; hw: number; id?: number; vx?: number; vy?: number; heft?: Heft; h?: number; alt?: number }
export interface Hit { nx: number; ny: number; depth: number }

/** How far (0..1) along the segment (x0, y0) + (dx, dy) it first meets box `o`, or null. */
export function rayObb(x0: number, y0: number, dx: number, dy: number, o: Obb): number | null {
  const c = Math.cos(o.angle), s = Math.sin(o.angle);
  const lx = (x0 - o.x) * c + (y0 - o.y) * s, ly = -(x0 - o.x) * s + (y0 - o.y) * c;
  const h = rayAabb(lx, ly, dx * c + dy * s, -dx * s + dy * c, { x0: -o.hl, y0: -o.hw, x1: o.hl, y1: o.hw, h: 0 });
  return h ? h.t : null;
}

/** Boolean separating-axis test for clearance checks that do not need a contact normal. */
export function boxesOverlap(a: Obb, b: Obb): boolean {
  const dx = a.x - b.x, dy = a.y - b.y;
  const reach = a.hl + a.hw + b.hl + b.hw;
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return false;
  const ca = Math.cos(a.angle), sa = Math.sin(a.angle), cb = Math.cos(b.angle), sb = Math.sin(b.angle);
  const parallel = Math.abs(ca * cb + sa * sb), across = Math.abs(ca * sb - sa * cb);
  return Math.abs(dx * ca + dy * sa) < a.hl + b.hl * parallel + b.hw * across &&
    Math.abs(dy * ca - dx * sa) < a.hw + b.hl * across + b.hw * parallel &&
    Math.abs(dx * cb + dy * sb) < b.hl + a.hl * parallel + a.hw * across &&
    Math.abs(dy * cb - dx * sb) < b.hw + a.hl * across + a.hw * parallel;
}

/** Separating-axis test of two boxes: the normal points from b toward a, depth is the overlap. */
export function obbVsObb(a: Obb, b: Obb): Hit | null {
  const dx = a.x - b.x, dy = a.y - b.y;
  // No projection can exceed the sum of the half extents, at any heading.
  const reach = a.hl + a.hw + b.hl + b.hw;
  if (Math.abs(dx) > reach || Math.abs(dy) > reach) return null;
  const ca = Math.cos(a.angle), sa = Math.sin(a.angle), cb = Math.cos(b.angle), sb = Math.sin(b.angle);
  let best = Infinity, nx = 0, ny = 0;
  // Keep axis order for equal-depth contacts without allocating four vectors per pair.
  for (let axis = 0; axis < 4; axis++) {
    const ax = axis === 0 ? ca : axis === 1 ? -sa : axis === 2 ? cb : -sb;
    const ay = axis === 0 ? sa : axis === 1 ? ca : axis === 2 ? sb : cb;
    const ra = a.hl * Math.abs(ca * ax + sa * ay) + a.hw * Math.abs(-sa * ax + ca * ay);
    const rb = b.hl * Math.abs(cb * ax + sb * ay) + b.hw * Math.abs(-sb * ax + cb * ay);
    const d = dx * ax + dy * ay;
    const o = ra + rb - Math.abs(d);
    if (o <= 0) return null;
    if (o < best) { best = o; const s = d < 0 ? -1 : 1; nx = ax * s; ny = ay * s; }
  }
  return { nx, ny, depth: best };
}

/** A deeply overlapping nose-to-tail pair should separate along the cars'
 *  length, not across a door. SAT normally picks its shallowest axis, which
 *  becomes a sideways 2m jump if a fast rear hit drives one car deep inside
 *  another. Only override SAT for nearly parallel, centered bumper contacts;
 *  side-swipes, crossing traffic and angled hits keep their original normals.
 *
 *  Requires an actual SAT overlap, and returns null for non-bumper contacts.
 *  The normal still points from b toward a (the convention of obbVsObb). */
export function bumperContact(a: Obb, b: Obb, overlap: Hit | null = obbVsObb(a, b)): Hit | null {
  if (!overlap) return null;
  const ca = Math.cos(a.angle), sa = Math.sin(a.angle);
  const cb = Math.cos(b.angle), sb = Math.sin(b.angle);
  const dot = ca * cb + sa * sb;
  if (Math.abs(dot) < 0.96) return null;
  // A symmetric shared axis: the server visits pairs in ID order, while
  // client prediction visits the player's car first. Averaging the parallel
  // headings means both orders yield the same normal and depth.
  const align = dot < 0 ? -1 : 1;
  const ax = ca + align * cb, ay = sa + align * sb;
  const invLength = 1 / Math.hypot(ax, ay);
  const ux = ax * invLength, uy = ay * invLength;
  const dx = a.x - b.x, dy = a.y - b.y;
  const along = dx * ux + dy * uy, aside = dy * ux - dx * uy;
  // Centers should be in a front/rear relationship, in the same lane.
  // Do not redirect real side-swipe or almost-coincident contacts.
  if (Math.abs(along) < Math.max(0.5, Math.min(a.hw, b.hw) * 0.5) ||
      Math.abs(along) < Math.abs(aside) * 1.5 ||
      Math.abs(aside) >= (a.hw + b.hw) * 0.42) return null;
  const reachA = a.hl * Math.abs(ca * ux + sa * uy) + a.hw * Math.abs(-sa * ux + ca * uy);
  const reachB = b.hl * Math.abs(cb * ux + sb * uy) + b.hw * Math.abs(-sb * ux + cb * uy);
  const depth = reachA + reachB - Math.abs(along);
  if (depth <= 0) return null;
  const sign = along < 0 ? -1 : 1;
  return { nx: ux * sign, ny: uy * sign, depth };
}

/** Shared contact normal for server bumps and local car prediction: choose
 *  the longitudinal bumper direction only for centered nose-to-tail cars. */
export function vehicleContact(a: Obb, b: Obb): Hit | null {
  const hit = obbVsObb(a, b);
  return hit ? bumperContact(a, b, hit) ?? hit : null;
}

/** Static geometry alone cannot tell a rear-end from a lateral shove when
 * deeply overlapping parallel cars sit nearly center-to-center. Keep the
 * bumper override for genuine closing along the length, but choose the SAT
 * side normal if the pair is moving predominantly into that side. This
 * avoids teleporting a side-struck vehicle forward or backward.
 *
 * The server and local predictor use this same decision for live contacts;
 * clearance checks can continue using ordinary vehicleContact(). */
export function movingVehicleContact(a: Obb, b: Obb, avx: number, avy: number,
    bvx: number, bvy: number): Hit | null {
  const sat = obbVsObb(a, b);
  if (!sat) return null;
  const bumper = bumperContact(a, b, sat);
  if (!bumper) return sat;
  const vx = avx - bvx, vy = avy - bvy;
  const sideClosing = -(vx * sat.nx + vy * sat.ny);
  const bumperClosing = -(vx * bumper.nx + vy * bumper.ny);
  // Only override when there's meaningful motion INTO the side. A stopped
  // pile or a hard rear hit keeps the old bumper direction, avoiding jitter.
  return sideClosing > 0.5 && sideClosing > Math.max(0, bumperClosing) * 1.5
    ? sat : bumper;
}


/** What a vehicle brings to a bump: its mass, the load behind it, how it
 *  moves and its length (wheeled cars scrape and turn by the geometry of the hit: sim/impact.ts). */
export interface Heft { gaits?: unknown; trailer?: {mass?:number}; mass: number; crushes?: boolean; movement?: string; length?: number; width?: number; height?: number }

// Mass resists translation. Dimensions enter the rotational inertia below.
export const collisionMass = (s: Heft) => Math.max(1,rigMass(s));
export function bumpMasses(a: Heft,b: Heft): [number,number] {
  return [collisionMass(a),collisionMass(b)];
}

/** Project each oriented box onto the impact normal and tangent. The
 * midpoint of the overlapping contact patch gives both bodies one common
 * point of application, so their equal and opposite impulses conserve yaw. */
function extent(s: Heft, angle: number, x: number, y: number) {
  const c=Math.cos(angle), sn=Math.sin(angle);
  return .5*((s.length??4.5)*Math.abs(x*c+y*sn)+(s.width??1.8)*Math.abs(y*c-x*sn));
}
function roadImpulse(a:Body, ha:Heft, b:Body, hb:Heft, nx:number, ny:number, ia:number, ib:number) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const separation=dx*nx+dy*ny, offset=dy*nx-dx*ny;
  const ta=extent(ha,a.angle,-ny,nx), tb=extent(hb,b.angle,-ny,nx);
  const tangent=(Math.max(-ta,offset-tb)+Math.min(ta,offset+tb))*.5;
  const normal=(separation+extent(hb,b.angle,nx,ny)-extent(ha,a.angle,nx,ny))*.5;
  // Lever arms in the normal/tangent basis and inverse moments of inertia.
  const an=-tangent, bn=offset-tangent, at=normal, bt=normal-separation;
  const ra=12*ia/((ha.length??4.5)**2+(ha.width??1.8)**2);
  const rb=12*ib/((hb.length??4.5)**2+(hb.width??1.8)**2);
  const vx=a.vx-b.vx, vy=a.vy-b.vy;
  const closing=-(vx*nx+vy*ny+a.av*an-b.av*bn);
  if (closing<=0 || !(ia+ib)) return 0;
  const slip=vy*nx-vx*ny+a.av*at-b.av*bt;
  const nn=ia+ib+ra*an*an+rb*bn*bn, tt=ia+ib+ra*at*at+rb*bt*bt;
  const nt=ra*an*at+rb*bn*bt;
  // Crumpling absorbs more energy as closing speed increases. Solve both
  // axes together, limiting friction to the sliding cone.
  const rebound=closing*(1+.24/(1+closing/12));
  const stick=(-slip*nn-nt*rebound)/(nn*tt-nt*nt);
  const jt=Math.max(-.32*rebound/(nn-.32*nt),Math.min(.32*rebound/(nn+.32*nt),stick));
  const jn=(rebound-nt*jt)/nn;
  const x=jn*nx-jt*ny, y=jn*ny+jt*nx;
  a.vx+=ia*x; a.vy+=ia*y; a.av+=ra*(an*jn+at*jt);
  b.vx-=ib*x; b.vy-=ib*y; b.av-=rb*(bn*jn+bt*jt);
  if (ia) strikeBody(a,ha,ia*x,ia*y,hb.height??1.5);
  if (ib) strikeBody(b,hb,-ib*x,-ib*y,ha.height??1.5);
  return closing;
}

/** Lever arm of the surface nearest the other vehicle's center. A rear-corner
 * hit has a long sideways lever arm; a blow through the center has none.
 * No allocations in this hot path. */
function contactTorque(body: Body, heft: Heft, other: Body, nx: number, ny: number): number {
  const c = Math.cos(body.angle), s = Math.sin(body.angle);
  const dx = other.x - body.x, dy = other.y - body.y;
  const hl = (heft.length ?? 4.5) * 0.5, hw = (heft.width ?? 1.8) * 0.5;
  const along = Math.max(-hl, Math.min(hl, dx * c + dy * s));
  const aside = Math.max(-hw, Math.min(hw, -dx * s + dy * c));
  const rx = along * c - aside * s, ry = along * s + aside * c;
  return rx * ny - ry * nx;
}

/** Restitution of a bump between anything but two wheeled cars or two boats; the spin a glancing
 *  blow gives it, per m/s of impact. */
const BOUNCE = 0.25, SPIN = 0.03;
/** The longest a hit leaves a car skidding (s), and the share of the impact (m/s) that does it. */
const SKID_TIME = 0.8, SKID_HARD = 6;
// Debounce duplicate damage reports only. Momentum transfers on contact.
export const GROUND_CRASH_PULSE = .09;

/** Ground vehicles use the same relative-mass impulse/contact-point spin
 * regardless of how many wheels or tracks they have. Boats retain their
 * distinct low-friction coefficient; legged mounts and aircraft use the
 * existing general response. */
export function rollingContact(a: Heft, b: Heft): boolean {
  const ground = (h: Heft) => h.movement === 'wheels' || h.movement === 'bike' ||
    h.movement === 'tracks' || h.movement === 'sled';
  return ground(a) && ground(b);
}

/** Two vehicles that overlap (`h`: from obbVsObb(a, b), pointing from b toward a): pushed apart by
 *  weight, then the impact. Two wheeled cars, or two boats, take sim/impact.ts's: the closing speed
 *  and a scrape along the contact limited by it, and a turn from how the hit meets each one's
 *  heading. Anything else gets a plain impulse with a little bounce and a spin from how glancing
 *  the blow is. `rigA`/`rigB`: held in a tow truck's wheel lift (it doesn't give way; the other
 *  takes it all). The server resolves every bump with it (systems/contacts.ts) and the client
 *  predicts its own car's bumps with it too (game/predict.ts), so the two agree on where a crash
 *  leaves you: nothing in it is random. Returns the impact (closing speed, m/s; 0 when parting). */
export function bump(a: Body, ha: Heft, b: Body, hb: Heft, h: Hit, afloat = false, rigA = false, rigB = false): number {
  const [ma, mb] = bumpMasses(ha, hb);
  const ka = rigA ? 0 : rigB ? 1 : mb / (ma + mb), kb = rigB ? 0 : rigA ? 1 : ma / (ma + mb);
  a.x += h.nx * h.depth * ka; a.y += h.ny * h.depth * ka;
  b.x -= h.nx * h.depth * kb; b.y -= h.ny * h.depth * kb;
  const vn = (a.vx - b.vx) * h.nx + (a.vy - b.vy) * h.ny;
  const road = !afloat && rollingContact(ha,hb);
  const impact = road ? roadImpulse(a,ha,b,hb,h.nx,h.ny,rigA ? 0 : 1/ma,rigB ? 0 : 1/mb) : -vn;
  if (impact <= 0) return 0;
  // A solid hit from the side knocks the tires loose (physics.ts Body.skid): the car slides the way
  // it was hit for a moment, the more so the harder and squarer on its side it took it. A blow along
  // its length (nose first, rear-ended) doesn't: tires don't lose their grip rolling.
  const side = (body: Body) => Math.abs(Math.cos(body.angle) * h.ny - Math.sin(body.angle) * h.nx);
  a.skid = Math.max(a.skid ?? 0, SKID_TIME * Math.min(1, (impact * ka * side(a)) / SKID_HARD));
  b.skid = Math.max(b.skid ?? 0, SKID_TIME * Math.min(1, (impact * kb * side(b)) / SKID_HARD));
  if (road) return impact;
  if (afloat) {
    const imp = contactImpulse(a.vx - b.vx, a.vy - b.vy, h.nx, h.ny, afloat);
    const ix = imp.x, iy = imp.y;
    // Off-center force creates angular momentum. Use each vehicle's actual
    // footprint for the lever arm and yaw inertia, not direction-only yaw:
    // a corner strike spins, a centered bumper strike does not.
    const torqueA = contactTorque(a, ha, b, ix, iy);
    const torqueB = contactTorque(b, hb, a, -ix, -iy);
    a.vx += ka * ix; a.vy += ka * iy;
    b.vx -= kb * ix; b.vy -= kb * iy;
    const inertiaA = Math.max(1, ((ha.length ?? 4.5) ** 2 + (ha.width ?? 1.8) ** 2) / 12);
    const inertiaB = Math.max(1, ((hb.length ?? 4.5) ** 2 + (hb.width ?? 1.8) ** 2) / 12);
    if (!rigA) a.av += Math.max(-2.5, Math.min(2.5, torqueA * ka / inertiaA));
    if (!rigB) b.av += Math.max(-2.5, Math.min(2.5, torqueB * kb / inertiaB));
    return impact;
  }
  // The general path must respect the same rig locks and effective masses
  // as positional separation so a fixed tow-lift load stays in place.
  const impulse = -(1 + BOUNCE) * vn;
  if (!rigA) { a.vx += ka * impulse * h.nx; a.vy += ka * impulse * h.ny; }
  if (!rigB) { b.vx -= kb * impulse * h.nx; b.vy -= kb * impulse * h.ny; }
  // Head on, center to center, no spin; the more the blow glances off to one side, the more.
  const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
  const glance = (dx / d) * h.ny - (dy / d) * h.nx;
  if (!rigA) a.av += glance * impact * SPIN * ka;
  if (!rigB) b.av += glance * impact * SPIN * kb;
  return impact;
}

/** Finish a previously processed car contact without applying a second impulse or
 *  repeat crash damage. Uses the same mass shares and tow-lift rules as bump().
 *  A chain solver may revisit a pair after another car pushes into it. */
export function separateContact(a: Body, ha: Heft, b: Body, hb: Heft, h: Hit, rigA = false, rigB = false): void {
  const [ma, mb] = bumpMasses(ha, hb);
  const ka = rigA ? 0 : rigB ? 1 : mb / (ma + mb), kb = rigB ? 0 : rigA ? 1 : ma / (ma + mb);
  a.x += h.nx * h.depth * ka; a.y += h.ny * h.depth * ka;
  b.x -= h.nx * h.depth * kb; b.y -= h.ny * h.depth * kb;
}

/** Pushes a body out of the boxes in `others` (which don't move) and takes away its speed into
 *  them: a vehicle (`box`: its half length and width) or a ped (`r`: its radius). `self`: the
 *  vehicle being moved, never in its own way. */
export function blockBy(b: Body, shape: { hl: number; hw: number } | { r: number }, others: Obb[], self = 0): void {
  for (const o of others) {
    if (self && o.id === self) continue;
    let h: Hit | null;
    if ('r' in shape) {
      const g = obbVsCircle(o.x, o.y, Math.cos(o.angle), Math.sin(o.angle), o.hl, o.hw, { x: b.x, y: b.y, r: shape.r });
      // That normal pushes the box off the circle: the ped goes the other way.
      h = g && { nx: -g.nx, ny: -g.ny, depth: g.depth };
    } else {
      h = obbVsObb({ x: b.x, y: b.y, angle: b.angle, hl: shape.hl, hw: shape.hw }, o);
    }
    if (!h) continue;
    b.x += h.nx * h.depth;
    b.y += h.ny * h.depth;
    const vn = b.vx * h.nx + b.vy * h.ny;
    if (vn < 0) { b.vx -= vn * h.nx; b.vy -= vn * h.ny; }
  }
}

// A sweep stops at contact time. Spend the remainder at the new velocity
// without applying throttle, drag or gravity for a second time.
export function finishContact(b:Body, s:Heft, seconds:number, world:StaticWorld) {
  if (seconds<=0 || !s.length || !s.width) return;
  b.x+=b.vx*seconds; b.y+=b.vy*seconds;
  world.resolveObb?.(b,s.length/2,s.width/2,b.alt,undefined,s.height);
}
