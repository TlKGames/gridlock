import type { Body } from './physics';
import type { StaticWorld } from '../world/collision';
import { GRAVITY } from '../world/practiceRamp';
import { rigMass } from './launch';
import type { Heft } from './dynamic';

// Outward normal at contact, including swept impacts. Carry a fraction
// of tangential velocity across the hood instead of throwing sideways
// at the vehicle's full speed on a glancing hit.
export function throwPed(b: Body, car: Heft, vx: number, vy: number, nx: number, ny: number) {
  const approach = vx*nx+vy*ny;
  const mass = rigMass(car);
  const impulse = Math.max(0, approach-b.vx*nx-b.vy*ny)*mass/(mass+78);
  const lift = Math.min(.42,.55/Math.max(1,car.height ?? 1.5));
  const normal = impulse*Math.sqrt(1-lift*lift);
  b.vx += normal*nx + .23*(vx-approach*nx);
  b.vy += normal*ny + .23*(vy-approach*ny);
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
