import type { Gait } from '../../shared/packs/gaits';
import { PEDS, PLAYER_ARCHETYPE } from '../../shared/packs';
import { SPRINT } from '../../shared/sim/physics';
import { lowestPoint } from './footContact';
import type { PedView } from './pedMesh';

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Pose a moving player before any item-specific arm positions. World translation stays on the network/prediction root. */
export function gaitPose(v: PedView, gait: Gait, dt: number, speed: number, scale: number): void {
  const base = PEDS[PLAYER_ARCHETYPE].runSpeed;
  const run = Math.min(1, Math.max(0, (speed / base - 1) / (SPRINT - 1)));
  const weight = Math.min(1, speed / 2), { walk: a, run: b } = gait;
  const cadence = mix(a.cadence, b.cadence, run);
  v.phase += dt * Math.min(speed, base * SPRINT) * mix(1.94, 1.65, run) * cadence * (v.stride ?? 1);
  // Shorten the time spent on the affected side. Keep the cycle continuous at wraparound.
  const phase = v.phase + gait.limp * Math.cos(v.phase);
  const swing = Math.sin(phase), transfer = Math.cos(phase);
  const stride = mix(a.stride, b.stride, run) * weight;
  const lift = mix(a.lift, b.lift, run) * weight;
  const arm = mix(a.arms, b.arms, run) * weight * swing;
  const side = transfer * weight * (1 - .4 * run);
  const lean = mix(a.lean, b.lean, run) * weight;
  const dip = Math.max(0, transfer) * gait.limp * weight;
  const body = v.body;
  body.rotation.set(side * gait.roll + dip * .16, swing * weight * gait.twist, -lean);
  body.position.z = side * gait.sway * scale;
  // Positive derivative of the thigh angle is the forward swing. Fold that
  // knee and let the opposite shoe bear the weight.
  const left = lift * Math.max(0, transfer), right = lift * Math.max(0, -transfer) * (1 - gait.limp);
  const bend = weight * (.10 + gait.spring * 5 * swing * swing) + dip;
  const width = gait.width * weight;
  v.legL.rotation.set(width, 0, lean + stride * swing + .58 * left + .5 * bend);
  v.legR.rotation.set(-width, 0, lean - stride * swing * (1 - gait.limp) + .58 * right + .5 * bend);
  v.shinL.rotation.set(0, 0, -bend - left);
  v.shinR.rotation.set(0, 0, -bend - right);
  v.armL.rotation.z = -arm;
  v.armR.rotation.z = arm * (1 - gait.limp);
  const elbow = .12 + .72 * run;
  v.foreL.rotation.z = elbow + Math.max(0, -arm) * .55;
  v.foreR.rotation.z = elbow + Math.max(0, arm) * .55;
}

/** After final torso rotation, including any upper-body overlays. */
export function plantFoot(v: PedView): void {
  const body = v.body;
  // Both the creator and the street use the actual shoes, including their
  // soles and heel height. Only translate the body, never the camera or root.
  body.position.y -= Math.min(lowestPoint(body, v.legL, v.shinL), lowestPoint(body, v.legR, v.shinR));
}
