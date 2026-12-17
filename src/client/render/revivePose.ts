// Getting someone up (server systems/revive.ts; a medic, server ai/tasks.ts), as everyone sees it:
// kneeling at them, palms rubbed briskly together to warm them for most of it, then both hands laid
// flat on their chest for the last moment, and they get up as it's done (pedMesh.ts rising). Timed
// by how far through it is, sent with the ped (protocol REVIVE_SLOT), so it keeps in step however
// long a revive takes. First person, your own hands do the same in view (render/fpWeapon.ts).
import * as THREE from 'three';
import { RULES } from '../../shared/packs';
import type { PedView } from './pedMesh';

/** The hands go on this long (s) before the end, and take this long (s) to get there. */
const LAY_S = 0.65, REACH_S = 0.2;
/** Rubbing: strokes a second, and how far each forearm slides either way (rad). */
const RUB_HZ = 6.5, RUB = 0.18;

/** How far through (0..1) from the row's slot, or -1: not getting anyone up. */
export const reviveK = (slot: number | undefined): number => (slot && slot>0 ? Math.min(1, (slot - 1) / 100) : -1);

/** How long it takes (s): a player holding the action button, or a medic at work. */
export const reviveTime = (player: boolean): number => (player ? RULES.revive.hold : RULES.revive.medic);

/** From rubbing (0) to the hands laid on (1): in the last LAY_S of a revive `dur` s long. */
export function layK(k: number, dur: number): number {
  const left = (1 - k) * dur;
  const u = Math.min(1, Math.max(0, (LAY_S - left) / REACH_S));
  return u * u * (3 - 2 * u);
}

/** The rubbing stroke now (-1..1), by the clock `t` (s). */
export const rubStroke = (t: number): number => Math.sin(t * RUB_HZ * Math.PI * 2);

/** A body kneeling at work (pedMesh.ts has the legs): the arms, and leaning in over them. `k` how far
 *  through, `dur` its length (s), `t` the clock (s). */
export function reviving(v: PedView, k: number, dur: number, t: number): void {
  const lay = layK(k, dur), rub = 1 - lay, w = rubStroke(t) * RUB * rub;
  // Rubbing: the upper arms forward and in, elbows bent up, palms together under the chin. Laying
  // on: both arms out and down in front, near straight, hands a little apart.
  const fwd = 0.7 * rub + 1.2 * lay, inward = 0.38 * rub + 0.1 * lay;
  v.armL.rotation.set(inward, 0, fwd); v.armR.rotation.set(-inward, 0, fwd);
  v.foreL.rotation.z = 1.35 * rub + 0.12 * lay + w;
  v.foreR.rotation.z = 1.35 * rub + 0.12 * lay - w;
  v.body.rotation.z = 0.06 * rub + 0.42 * lay;
}

/** Getting up off your back takes this long (s). */
export const RISE_S = 0.7;

/** Coming up off the ground (`u` 1 lying flat .. 0 standing): sitting up, knees drawn in, hands
 *  pushing off behind, then onto the feet. */
export function rising(v: PedView, u: number): void {
  const e = u * u * (3 - 2 * u);
  v.body.rotation.set(0, 0, -Math.PI / 2 * e);
  v.body.position.set(0, 0.3 * e, 0);
  const tuck = Math.sin(Math.PI * Math.min(1, u * 1.4));
  v.legL.rotation.set(0, 0, 1.1 * tuck); v.legR.rotation.set(0, 0, 0.9 * tuck);
  v.shinL.rotation.set(0, 0, -1.6 * tuck); v.shinR.rotation.set(0, 0, -1.4 * tuck);
  v.armL.rotation.set(0, 0, -0.7 * tuck); v.armR.rotation.set(0, 0, -0.7 * tuck);
  v.foreL.rotation.z = v.foreR.rotation.z = 0.2;
}

/** Your own hands in first person (eye space, m; -z ahead): right and left. */
export function reviveHands(k: number, dur: number, t: number, right: THREE.Vector3, left: THREE.Vector3): void {
  const lay = layK(k, dur), rub = 1 - lay, w = rubStroke(t) * 0.035 * rub;
  // Rubbing in the middle of the view where the gun was held, palms together, sliding past each other; then reaching
  // down and away to lay them on (at the bottom edge of the view, still in sight).
  const y = -0.11 * rub - 0.25 * lay, z = -0.33 * rub - 0.5 * lay, apart = 0.035 * rub + 0.09 * lay;
  right.set(apart, y - w, z);
  left.set(-apart, y + w, z);
}
