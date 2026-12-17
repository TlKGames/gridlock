// A house's laser projector (a story street's `decorate` kind `laser`: shared story/streetRow.ts), up
// with December's lights (render/holidayLights.ts places it): a little projector on a stake in the
// front yard throwing hundreds of red and green dots over the house's front, its roof and the lawn,
// the reds drifting one way and the greens the other. Every such house's dots are one cloud of points,
// moved along their surfaces each frame (a few hundred, cheap); they go with the house when the walk-in
// cutaway hides it.
import * as THREE from 'three';
import { hiddenOwners } from './hideable';
import { softTexture } from './particles';

type V = [number, number, number];
/** A surface the dots fall on: corner `o`, sides `a` (the way they drift) and `b`; ground x, y and z up. */
export interface Patch { o: V; a: V; b: V }
/** One projector: where it stands (ground x, y) facing `angle`, its surfaces and its dots (on patch
 *  `k` at `u` along and `v` up it, drifting `s` of its length a second, in `color`); `owner` the house. */
export interface Laser {
  x: number; y: number; z?: number; angle: number; owner: number; patches: Patch[];
  dots: { k: number; u: number; v: number; s: number; color: number }[];
}

/** A dot's size (m across). */
const DOT = 0.6;

export class LaserView {
  private pts: THREE.Points;
  private mat: THREE.PointsMaterial;
  private glow: THREE.PointsMaterial;
  /** Per dot: patch o, a, b (9), then u, v, s. */
  private at: Float32Array;
  private owners: Int32Array;

  constructor(group: THREE.Group, lasers: Laser[]) {
    const dots = lasers.flatMap((l) => l.dots.map((d) => ({ ...d, p: l.patches[d.k], owner: l.owner })));
    const n = dots.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), c = new THREE.Color();
    this.at = new Float32Array(n * 12);
    this.owners = new Int32Array(n);
    dots.forEach((d, i) => {
      this.at.set([...d.p.o, ...d.p.a, ...d.p.b, d.u, d.v, d.s], i * 12);
      this.owners[i] = d.owner;
      col.set([c.setHex(d.color).r, c.g, c.b], i * 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // Each dot laid over the snow (added to it, red on the blue night reads pink), in a soft glow of
    // its own color.
    this.mat = new THREE.PointsMaterial({
      map: softTexture(), vertexColors: true, size: DOT, sizeAttenuation: true, transparent: true,
      depthWrite: false, opacity: 0, fog: false, toneMapped: false,
    });
    this.glow = new THREE.PointsMaterial({
      map: softTexture(), vertexColors: true, size: DOT * 2.2, sizeAttenuation: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false, toneMapped: false,
    });
    this.pts = new THREE.Points(geo, this.mat);
    const halo = new THREE.Points(geo, this.glow);
    this.pts.renderOrder = halo.renderOrder = 2;
    this.pts.frustumCulled = halo.frustumCulled = false;
    this.pts.add(halo);
    group.add(this.pts);
    // The projectors: a dark box on a stake, its lens lit green.
    const box = new THREE.BoxGeometry(0.3, 0.2, 0.22).translate(0, 0.5, 0), stake = new THREE.CylinderGeometry(0.025, 0.025, 0.42).translate(0, 0.21, 0);
    const lens = new THREE.CircleGeometry(0.06, 10).rotateY(Math.PI / 2).translate(0.151, 0.5, 0);
    const dark = new THREE.MeshLambertMaterial({ color: 0x1b1d22 }), lit = new THREE.MeshBasicMaterial({ color: 0x7dff6a });
    for (const l of lasers) {
      const p = new THREE.Group();
      p.add(new THREE.Mesh(box, dark), new THREE.Mesh(stake, dark), new THREE.Mesh(lens, lit));
      p.position.set(l.x, l.z ?? 0, l.y);
      p.rotation.y = -l.angle;
      group.add(p);
    }
  }

  /** Each frame in December: `lit` 0 by day to 1 in the dark, `t` seconds. */
  update(lit: number, t: number): void {
    this.pts.visible = lit > 0.03;
    if (!this.pts.visible) return;
    this.mat.opacity = lit;
    this.glow.opacity = lit * (0.45 + 0.15 * Math.sin(t * 5.3));
    const attr = this.pts.geometry.attributes.position as THREE.BufferAttribute, pos = attr.array as Float32Array, a = this.at;
    const hid = hiddenOwners();
    for (let i = 0, n = this.owners.length; i < n; i++) {
      const j = i * 12, v = a[j + 10];
      let u = (a[j + 9] + a[j + 11] * t) % 1;
      if (u < 0) u += 1;
      const x = a[j] + a[j + 3] * u + a[j + 6] * v, y = a[j + 1] + a[j + 4] * u + a[j + 7] * v, z = a[j + 2] + a[j + 5] * u + a[j + 8] * v;
      pos[i * 3] = x; pos[i * 3 + 1] = hid.has(this.owners[i]) ? -500 : z; pos[i * 3 + 2] = y;
    }
    attr.needsUpdate = true;
  }
}
