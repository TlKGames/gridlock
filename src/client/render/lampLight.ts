// Street lamps at night as you see them from the street: the head lit (its lens glows), and a soft
// halo round it that shows through the dark and the fog, and the few lamps nearest you light the
// sidewalk, walls and cars under them for real. From above, the pools of light on the ground
// (worldView lampGlows) do the work; halo and lights are only on at eye level (eyeLevel.ts).
import * as THREE from 'three';
import { atEyeLevel } from './eyeLevel';
import { lightHalo } from './lightHalo';

/** Lamp heads' material (render/breakables.ts): plain by day, glowing warm at night. */
export const lampHeadMaterial = new THREE.MeshLambertMaterial({ emissive: '#ffd9a0', emissiveIntensity: 0 });

/** The head's height (packs streetProps: the lamp part's y), the halo's size (m), how bright. */
export const HEAD_Y = 6.55;
const HALO = 2.6, HALO_A = 0.55;

export class LampLight {
  private pos: Float32Array;
  private halo: THREE.Points;
  private mat: THREE.PointsMaterial;
  /** Which lamps are down, as last drawn (-1: not drawn yet). */
  private shown = -1;

  /** Real light from the lamps nearest you, at eye level: the sidewalk, walls and cars under them lit
   *  warm. Always in the scene (off by day and from above) so turning them on recompiles nothing. */
  private lights: THREE.PointLight[] = [];
  private near: { i: number; d: number }[] = [];

  /** `h`: the head's height, when not a street lamp's (a park lamp's, render/parkView.ts); `dim`: the
   *  share of a street lamp's light it gives (a bulb over a back door). */
  constructor(scene: THREE.Scene, private lamps: { x: number; y: number; off?: boolean; h?: number; dim?: number }[]) {
    for (let k = 0; k < LIGHTS; k++) {
      const light = new THREE.PointLight('#ffc98a', 0, REACH, 2);
      this.lights.push(light);
      scene.add(light);
    }
    this.pos = new Float32Array(Math.max(1, lamps.length) * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.mat = lightHalo(scene, { size: HALO, color: '#ffcf8a' }, 6);
    this.halo = new THREE.Points(geo, this.mat);
    this.halo.frustumCulled = false;
    this.halo.visible = false;
    this.halo.renderOrder = 2;
    scene.add(this.halo);
  }

  /** Each frame: `night` 0 (day) to 1; (`x`, `y`) where you are. */
  update(night: number, x: number, y: number): void {
    lampHeadMaterial.emissiveIntensity = night * 1.4;
    const eyes = atEyeLevel() && night > 0.05;
    this.halo.visible = eyes;
    if (!eyes) { for (const l of this.lights) l.intensity = 0; return; }
    this.mat.opacity = HALO_A * night;
    this.light(night, x, y);
    // Lamps knocked down go dark: rebuild the positions only when that changes.
    let key = 0;
    for (let i = 0; i < this.lamps.length; i++) if (this.lamps[i].off) key += (i + 1) * 2654435761 % 1e9;
    if (key === this.shown) return;
    this.shown = key;
    this.lamps.forEach((l, i) => this.pos.set([l.x, l.off ? -500 : l.h ?? HEAD_Y, l.y], i * 3));
    this.halo.geometry.attributes.position.needsUpdate = true;
  }

  /** The LIGHTS standing lamps nearest you get a light each. Each fades out as it gets as far as
   *  the next-nearest lamp, so walking on, one hands over to the next without popping. */
  private light(night: number, x: number, y: number): void {
    const near = this.near;
    near.length = 0;
    for (let i = 0; i < this.lamps.length; i++) {
      const l = this.lamps[i];
      if (l.off) continue;
      const d = Math.hypot(l.x - x, l.y - y);
      if (near.length > LIGHTS && d >= near[LIGHTS].d) continue;
      let k = near.length;
      near.push({ i, d });
      while (k > 0 && near[k - 1].d > d) { near[k] = near[k - 1]; k--; }
      near[k] = { i, d };
      if (near.length > LIGHTS + 1) near.length = LIGHTS + 1;
    }
    const edge = near[LIGHTS]?.d ?? Infinity;
    this.lights.forEach((light, k) => {
      const n = near[k];
      if (!n) { light.intensity = 0; return; }
      const l = this.lamps[n.i];
      light.position.set(l.x, (l.h ?? HEAD_Y) - 0.4, l.y);
      light.intensity = BRIGHT * (l.dim ?? 1) * night * Math.min(1, (edge - n.d) / HANDOVER);
    });
  }
}

/** Lamps lit for real round you, how far each reaches (m), how bright (cd), and how far (m) one
 *  fades out ahead of handing over to the next. */
const LIGHTS = 4, REACH = 24, BRIGHT = 85, HANDOVER = 8;
