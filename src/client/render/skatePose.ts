// Skating (server PF.skate: on a rink in skates, shared/sim/skate.ts), posed on the ped's limbs by
// animatePed (render/pedMesh.ts) after the walk: knees bent and leaning into it, each stride a push
// out to the side and back while the other leg glides under the body, the weight rocking over the
// gliding foot and the arms swinging across with it. Slow, it's short choppy pushes; standing, the
// knees just soft. Anything held (a gun, a blow) poses the arms over this afterward.
import { clearFloor } from './footContact';
import type { PedView } from './pedMesh';

/** Strides a second standing and per m/s more; the crouch (thigh forward, rad) slow and at speed. */
const RATE = 1.4, PER_MS = 0.32, BEND = [0.18, 0.42];
/** A push: the leg out to the side and back (rad), the shin straightening; the body's rock and lean. */
const OUT = 0.42, BACK = 0.55, ROCK = 0.1, LEAN = 0.45;
/** The hips over the knees (m of a 1-high figure): the thigh's share of the leg. */
const HIP = 0.86;

/** Poses a skater going `speed` m/s; `scale` the figure's size (pedMesh S). */
export function skating(v: PedView, dt: number, speed: number, scale: number): void {
  const go = Math.min(1, speed / 4);
  v.skateT = (v.skateT ?? 0) + dt * (RATE + speed * PER_MS) * Math.PI;
  const s = Math.sin(v.skateT);
  // Which leg pushes now (L while s > 0), and how hard: none standing still.
  const pushL = Math.max(0, s) * go, pushR = Math.max(0, -s) * go;
  const bend = BEND[0] + (BEND[1] - BEND[0]) * go;
  // The gliding leg bent under the body; the pushing one out, back and straighter.
  v.legL.rotation.set(-OUT * pushL, 0, bend - BACK * pushL);
  v.legR.rotation.set(OUT * pushR, 0, bend - BACK * pushR);
  v.shinL.rotation.set(0, 0, -2 * bend * (1 - 0.7 * pushL));
  v.shinR.rotation.set(0, 0, -2 * bend * (1 - 0.7 * pushR));
  // Down into the knees, leaning forward, the weight over the gliding foot.
  v.body.position.y -= HIP * scale * (1 - Math.cos(bend)) * 0.9;
  v.body.rotation.z -= bend * LEAN + 0.12 * go;
  v.body.rotation.x += ROCK * (pushR - pushL);
  // Arms across with the stride (the one opposite the pushing leg forward), elbows a little bent.
  v.armL.rotation.set(0.25 * go * s, 0, -0.55 * go * s);
  v.armR.rotation.set(0.25 * go * s, 0, 0.55 * go * s);
  v.foreL.rotation.z = v.foreR.rotation.z = 0.25 + 0.2 * go;
  clearFloor(v);
}
