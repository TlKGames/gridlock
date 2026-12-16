// Continuous procedural stance. Body translation matches authoritative upper-body proxies.
// Two-link legs keep their soles clear; outfits retain their own segment scale.
import * as THREE from 'three';
import { WORLD } from '../../shared/world/worldSpec';
import { lowestPoint } from './footContact';
import { poseDrop, type CombatPose } from '../../shared/sim/combatPose';
import { KNEE } from './pedDress';
import type { PedView } from './pedMesh';

/** Compatibility helper for pose fixtures and non-leaning characters. */
export function crouchPose(v: PedView, crouched: boolean | number, speed: number): void {
  applyCombatPose(v, { crouch: Number(crouched), side: 0, hug: 0 }, speed);
}

const down = new THREE.Vector3(0, -1, 0), end = new THREE.Vector3(), axis = new THREE.Vector3();
const bend = new THREE.Vector3(), knee = new THREE.Vector3(), lower = new THREE.Vector3();
const q = new THREE.Quaternion(), lift = new THREE.Quaternion(), forwardBend = new THREE.Vector3(0, 0, 1);
export function applyCombatPose(v: PedView, pose: CombatPose, speed: number): void {
  const drop = poseDrop(pose);
  if (drop < 1e-7 && Math.abs(pose.side) < 1e-7) return;
  const k = Math.min(1, pose.crouch + pose.hug + Math.abs(pose.side));
  v.body.position.y -= drop; v.body.position.z += pose.side;
  const length = KNEE * (WORLD.pedScale ?? 1.55);
  for (const [leg, shin, sign] of [[v.legL, v.shinL, 1], [v.legR, v.shinR, -1]] as const) {
    const stride = Math.sin(v.phase) * Math.min(1, speed / 3) * 0.12 * sign * k;
    const reach = Math.max(0.6 * length, 2 * length - drop / v.body.scale.y);
    end.set(Math.min(reach * .5, stride + drop * .15), -reach, -0.6 * pose.side / v.body.scale.z);
    // Keep a forward knee direction even when cover lowers the hip almost to the floor.
    const distance = Math.max(0.05, Math.min(length * 2 - 1e-6, end.length()));
    axis.copy(end).normalize(); end.copy(axis).multiplyScalar(distance);
    // Knees bend toward the facing direction, projected perpendicular to the hip-ankle line.
    bend.set(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
    knee.copy(end).multiplyScalar(0.5).addScaledVector(bend, Math.sqrt(Math.max(0, length * length - distance * distance / 4)));
    leg.quaternion.setFromUnitVectors(down, lower.copy(knee).normalize());
    lower.copy(end).sub(knee).normalize(); q.setFromUnitVectors(down, lower);
    shin.quaternion.copy(leg.quaternion).invert().multiply(q);
    // The shoe turns with the shin. Raise the knee by the actual penetration,
    // keeping the lower leg orientation and the server's torso height fixed.
    const y = lowestPoint(v.body, leg, shin);
    if (y < 0) {
      const radius = Math.hypot(knee.x, knee.y);
      const angle = Math.asin(Math.min(1, (knee.y - y / v.body.scale.y) / radius));
      lift.setFromAxisAngle(forwardBend, angle - Math.atan2(knee.y, knee.x));
      leg.quaternion.premultiply(lift);
      shin.quaternion.copy(leg.quaternion).invert().multiply(q);
    }
  }
}
