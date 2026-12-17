import { PED_RADIUS, type Body } from './physics';
import { obbVsCircle, type StaticWorld } from '../world/collision';
import { GRAVITY } from '../world/practiceRamp';
import { rigMass } from './launch';
import type { Heft } from './dynamic';

// Outward normal at contact, including swept impacts. Carry a fraction
// of tangential velocity across the hood instead of throwing sideways
// at the vehicle's full speed on a glancing hit.
export function throwPed(b: Body, car: Heft, vx: number, vy: number, nx: number, ny: number, source?: Body) {
  const approach = vx*nx+vy*ny;
  const mass = rigMass(car);
  const impulse = Math.max(0, approach-b.vx*nx-b.vy*ny)*mass/(mass+78);
  const lift = Math.min(.42,.55/Math.max(1,car.height ?? 1.5));
  const normal = impulse*Math.sqrt(1-lift*lift);
  const slip = (vy-b.vy)*nx-(vx-b.vx)*ny;
  const friction = Math.max(-impulse*.32,Math.min(impulse*.32,.23*slip));
  const dx=normal*nx-friction*ny, dy=normal*ny+friction*nx;
  b.vx+=dx; b.vy+=dy;
  if (source) {
    source.vx-=dx*78/mass; source.vy-=dy*78/mass;
  }
  b.tumble = Math.min(8,impulse*lift);
  b.angle = Math.atan2(b.vy,b.vx);
}

export function stepThrown(b: Body, dt: number, world: StaticWorld) {
  const count = Math.max(1,Math.ceil(Math.hypot(b.vx,b.vy)*dt/.32));
  const h = dt/count;
  for (let i=0; i<count && b.tumble !== undefined; i++) {
    const z = world.groundAt(b.x,b.y)+b.alt;
    b.x += b.vx*h; b.y += b.vy*h;
    const hit = world.resolveCircle(b,.35,b.alt,true);
    if (hit) {
      const vn = Math.min(0,b.vx*hit.nx+b.vy*hit.ny);
      b.vx -= hit.nx*vn*1.15; b.vy -= hit.ny*vn*1.15;
    }
    b.alt = z+(b.tumble-GRAVITY*h*.5)*h-world.groundAt(b.x,b.y);
    b.tumble -= GRAVITY*h;
    let drag = Math.exp(-.38*h);
    if (b.alt <= 0) {
      b.alt = 0;
      if (b.tumble < -3) {
        b.tumble *= -.22;
        drag *= .46;
      } else {
        b.tumble = 0;
        drag = Math.exp(-4*h);
        if (Math.hypot(b.vx,b.vy)<.45) b.tumble = undefined;
      }
    }
    b.vx *= drag; b.vy *= drag;
  }
}

export interface BumperStep {
  x: number; y: number; angle: number; dx: number; dy: number; turn: number;
  vx: number; vy: number;
}

// Test both the server's tick and the driver's rendered frame against
// the same rotating footprint. Return the fraction left after first touch.
export function sweepPed(q:BumperStep,hl:number,hw:number,circle:{x:number;y:number;r:number}) {
  const distance = Math.hypot(q.dx, q.dy) + (hl + hw) * Math.abs(q.turn);
  const n = Math.max(1, Math.ceil(distance / (PED_RADIUS * 0.5)));
  for (let j = 0; j <= n; j++) {
    const t = j / n, angle = q.angle + q.turn * t;
    const h = obbVsCircle(q.x + q.dx * t, q.y + q.dy * t, Math.cos(angle), Math.sin(angle), hl, hw, circle);
    if (!h) continue;
    if (-q.vx * h.nx - q.vy * h.ny > 5) return { ...h, vx: q.vx, vy: q.vy, remaining: 1-t };
    break;
  }
}
