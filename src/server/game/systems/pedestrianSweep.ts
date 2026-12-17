import { angleDiff } from '../../../shared/math';
import { PED_RADIUS } from '../../../shared/sim/physics';
import { sweepPed, type BumperStep } from '../../../shared/sim/pedImpact';
import type { Vehicle } from '../entities';

interface Path { time: number; count: number; steps: BumperStep[] }
const paths = new WeakMap<Vehicle, Path>();

// Record actual physics steps only. Never sweep from a previous tick across a
// teleport, recovery placement or a vehicle-vehicle separation correction.
export function recordDrive(v: Vehicle, time: number, x: number, y: number, angle: number, vx: number, vy: number, dt: number): void {
  const speed2 = vx * vx + vy * vy;
  if (speed2 <= 25) return;
  const dx = v.body.x - x, dy = v.body.y - y;
  if (dx * dx + dy * dy > (Math.sqrt(speed2) * dt + PED_RADIUS) ** 2) return;
  let path = paths.get(v);
  if (!path) paths.set(v, path = { time, count: 0, steps: [] });
  if (path.time !== time) { path.time = time; path.count = 0; }
  const step = path.steps[path.count++] ??= {} as BumperStep;
  step.x = x; step.y = y; step.angle = angle;
  step.dx = dx; step.dy = dy; step.turn = angleDiff(angle, v.body.angle);
  step.vx = vx; step.vy = vy;
}

export function drivePath(v: Vehicle, time: number) {
  const path = paths.get(v);
  return path?.time === time && path.count ? path : undefined;
}

// Sample the same rounded footprint as the resting contact. Limit corner
// travel per sample so a bumper can't advance past the walker to the side face.
export function firstImpact(path: Path, hl: number, hw: number, circle: { x: number; y: number; r: number }) {
  for (let i = 0; i < path.count; i++) {
    const q = path.steps[i];
    const hit = sweepPed(q,hl,hw,circle);
    if (hit) return hit;
  }
}
