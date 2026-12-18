import { Euler, Quaternion, Vector3, type Object3D } from 'three';
import type { VehicleSpec } from '../../shared/packs';
import { trailerAxle } from '../../shared/sim/trailer';
import { heightAt } from '../../shared/world/ways';

const hitch = new Vector3(), contact = new Vector3(), orientation = new Euler(), inverse = new Quaternion();
const tilt = (sine: number) => Math.asin(Math.max(-0.5, Math.min(0.5, sine)));

/** Keep the pivot on the cab, but support the trailer on its own axle.
 * The semi's detailed rear tires sit slightly behind the tandem steering center. */
export function trailerRide(cab: Object3D, pivot: Object3D, spec: VehicleSpec, angle: number, sink = 0): void {
  const semi = spec.id === 'semi';
  const reach = semi ? spec.trailer!.length / 2 + 4.62 : trailerAxle(spec);
  const track = semi ? 1.105 : spec.trailer!.width * 0.42;
  hitch.copy(pivot.position).applyQuaternion(cab.quaternion).add(cab.position);
  orientation.set(0, -angle, 0, 'YXZ');
  function floor(side: number) {
    contact.set(-reach, 0, side).applyEuler(orientation).add(hitch);
    return heightAt(contact.x, contact.z) - sink;
  }
  // Refine contact coordinates after the horizontal projection shortens on a grade.
  for (let i = 0; i < 3; i++) {
    const left = floor(-track), right = floor(track);
    orientation.x = tilt((left - right) / (2 * track));
    orientation.z = tilt((hitch.y - (left + right) / 2) / (reach * Math.cos(orientation.x)));
  }
  pivot.quaternion.setFromEuler(orientation).premultiply(inverse.copy(cab.quaternion).invert());
}
