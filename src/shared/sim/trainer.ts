import { approach } from '../math';
import type { VehicleSpec } from '../packs';
import type { Airport } from '../world/airportLots';
import type { City } from '../world/cityTypes';
import type { StaticWorld } from '../world/collision';
import { MAP_W, MAP_H } from '../world/worldSpec';
import type { Body, Controls } from './physics';

export const ROTATE = 23, STALL = 16, LAND_MAX = 30;
export const TRAINER_PRICE = 120_000;
export const TRAINING_TIME = 300;
export function flightDesk(city: City, ap: Airport) {
  const door = city.lots[ap.terminal]?.door;
  if (!door || ap.ends.length !== 2) return;
  const [a,b] = ap.ends;
  if (Math.hypot(a.x-b.x,a.y-b.y) < 280) return;
  // Landside, off the main doors. Follow the local terminal orientation.
  const r = ap.runway;
  return ap.axis === 'ns'
    ? { x: door.x + 4*Math.sign(door.x-(r.x0+r.x1)/2), y: door.y+8 }
    : { x: door.x+8, y: door.y + 4*Math.sign(door.y-(r.y0+r.y1)/2) };
}
export function atDesk(city: City, x: number, y: number) {
  return city.airports?.find(ap => {
    if (x < ap.site.x0 || x > ap.site.x1 || y < ap.site.y0 || y > ap.site.y1) return false;
    const d = flightDesk(city,ap);
    return d && Math.hypot(x-d.x,y-d.y) < 3;
  });
}

export function onStrip(ap: Airport, x: number, y: number, pad = 0): boolean {
  const r = ap.runway;
  return x >= r.x0-pad && x <= r.x1+pad && y >= r.y0-pad && y <= r.y1+pad;
}
export function aligned(ap: Airport, b: Body): boolean {
  const e = ap.ends[0];
  return onStrip(ap,b.x,b.y,-4) && Math.abs(e.fx*Math.cos(b.angle) + e.fy*Math.sin(b.angle)) > .965;
}

export function trainerPhase(alt: number, speed: number, climb: number): string {
  if (alt <= 0) return speed < 1 ? 'Stopped' : speed < ROTATE ? 'Rolling' : 'Ready to lift';
  if (speed < STALL) return 'Stall · accelerate';
  if (climb > .5) return 'Climbing';
  if (climb < -.5) return speed > LAND_MAX ? 'Descending · slow down' : 'Descending';
  return 'Level';
}

// Fixed-wing control is speed dependent. Releasing the throttle holds cruise.
// The stored vertical velocity survives input replay, including during a stall.
export function stepTrainer(b: Body, s: VehicleSpec, c: Controls, dt: number, world: StaticWorld, driven: boolean) {
  if (b.crashed) return 0;
  const air = b.alt > 0;
  const power = driven ? c.throttle : -1;
  let speed = Math.hypot(b.vx,b.vy);
  speed = Math.max(0, Math.min(s.maxSpeed, speed + dt *
    (power > 0 ? power*s.accel : power < 0 ? power*(air ? 6 : s.brake) : air ? 0 : -1.2)));
  const turn = air ? Math.min(1,speed/STALL)*Math.min(s.turnRate,18/Math.max(1,speed)) : Math.min(.65,speed*.08);
  b.av = approach(b.av, driven ? turn*c.steer : 0, 1.8*dt);
  b.angle += b.av*dt;
  b.vx = speed*Math.cos(b.angle); b.vy = speed*Math.sin(b.angle);
  b.x += b.vx*dt; b.y += b.vy*dt;
  const strip = world.airports.find(ap => onStrip(ap,b.x,b.y));
  const up = driven && c.up && !c.down;
  if (air || (strip && up && speed >= ROTATE && aligned(strip,b))) {
    const target = !driven || speed < STALL ? -12 : c.down ? -4 : up && speed >= ROTATE ? 8 : 0;
    b.vz = approach(b.vz ?? 0, target, 10*dt);
    b.alt = Math.min(120,b.alt+b.vz*dt);
    if (b.alt === 120) b.vz = Math.min(0,b.vz);
    if (b.alt <= 0) {
      if (!strip || !aligned(strip,b) || speed > LAND_MAX || speed < STALL || b.vz < -5) b.crashed = true;
      b.alt = 0; b.vz = 0;
    }
  }
  // Leave room to turn over the water without ever entering the indoor map strips.
  if ((!air && !strip) || (!world.launchMap?.city.exits && (b.x < -200 || b.y < -200 || b.x > MAP_W+200 || b.y > MAP_H+200)) ||
      world.resolveObb(b,s.length/2,s.width/2,b.alt,undefined,s.height)) b.crashed = true;
  if (b.crashed) b.vx = b.vy = b.av = b.vz = 0;
  return 0;
}
