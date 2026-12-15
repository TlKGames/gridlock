import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { OverheadFade } from './overheadFade';

export class BridgeFade extends OverheadFade {
  // Only the local boat can open this mask. Other cutaways still close at eye level.
  protected enabled = { value: 1 };

  constructor(private spans: Rect[]) { super(); }

  /** Road occupants and replacement glass can bypass the deck material.
   * Hide the whole vehicle only in the fully open part of the sightline. */
  hidesTraffic(x: number, y: number): boolean {
    const f = this.focus.value, b = this.bounds, s = this.segment;
    if (3 * f.w <= 3.5 || x < b.x || x > b.z || y < b.y || y > b.w) return false;
    const dx = x - f.x, dy = y - f.z;
    const t = THREE.MathUtils.clamp((dx * s.x + dy * s.y) * s.z, 0, 1);
    return (dx - t * s.x) ** 2 + (dy - t * s.y) ** 2 < this.shape.x ** 2;
  }

  follow(x: number, y: number, length: number, camera?: THREE.Vector3, facing?: number): void {
    this.focus.value.set(x, -4, y, 0);
    this.segment.set(0, 0, 0);
    if (!length) return;
    let dx = camera ? camera.x - x : 0, dy = camera ? camera.z - y : 0;
    // At the helm, look through the far parapet too. Limit the opening to
    // the current deck even if the player turns across the river.
    if (facing !== undefined) {
      dx += 20 * Math.cos(facing);
      dy += 20 * Math.sin(facing);
    }
    // Keep the opening over the actual orbit, even after the stern has left
    // the deck. Never extend it toward the distant overhead camera.
    const half = length / 2;
    const radius = camera ? Math.max(4, half + 1) : 7.8;
    this.shape.set(radius, camera ? radius + 4 : 13, 0.5, 1e6);
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq > 0) this.segment.set(dx, dy, 1 / distanceSq);
    for (const b of this.spans) {
      const edge = facing !== undefined
        ? Math.max(b.x0 - x, x - b.x1, b.y0 - y, y - b.y1)
        : Math.max(b.x0 - x - Math.max(dx, 0), x + Math.min(dx, 0) - b.x1,
          b.y0 - y - Math.max(dy, 0), y + Math.min(dy, 0) - b.y1);
      const strength = 1 - THREE.MathUtils.smoothstep(edge - half, 0, 3);
      if (strength <= 0) continue;
      this.bounds.set(b.x0 - 0.5, b.y0 - 1, b.x1 + 0.5, b.y1 + 1);
      // Clear all four stipple samples in the sightline. Keep the original
      // three-sample overhead pattern so the deck remains legible from above.
      this.focus.value.w = strength * (camera ? 4 / 3 : 1);
      return;
    }
  }
}
