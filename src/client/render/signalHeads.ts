// Traffic-light heads, drawn live (packs streetProps `head`): a three-section head over each lane
// coming up to the junction, hung under the mast arm, and one on a bracket on the side of the post,
// all facing that traffic. The lenses face the driver (first person, chase view); the lit section's
// visor carries its color on its top, so the overhead camera reads the light too. A knocked-over
// post's heads go with it (the post and arm fall: render/breakables.ts).
import * as THREE from 'three';
import { STREET_PROPS } from '../../shared/packs';
import type { SignalHeadSpec } from '../../shared/packs/types';
import { signalPosts } from '../../shared/world/breakables';
import type { City, RoadNode } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { lightState } from '../../shared/world/traffic';
import { addStreetBatch } from './nearbyStreetProps';

/** One head: its middle (x, y on the map, z up), the way its lenses face (unit fx, fy), the ground
 *  its post stands on (`g`: on the raised sidewalk). */
interface Head { x: number; y: number; z: number; fx: number; fy: number; g: number }
export interface Signal { node: RoadNode; axis: 'h' | 'v'; heads: Head[]; down?: boolean }
/** A lit lens, for its glow; the part of the map on screen. */
export interface SignalGlow { x: number; y: number; z: number; state: number }
export type View = { x0: number; y0: number; x1: number; y1: number };

/** A section's height for its lens; how far the visors stand out; the side head out from the
 *  post (m). */
const SEC = 1.27, VISOR = 0.24, POST = 0.56;

export class SignalHeads {
  readonly signals: Signal[] = [];
  private spec: SignalHeadSpec | undefined;
  private parts: THREE.InstancedMesh[] = [];
  private housing!: THREE.InstancedMesh; private plate!: THREE.InstancedMesh; private border!: THREE.InstancedMesh;
  private steel!: THREE.InstancedMesh; private visor!: THREE.InstancedMesh; private cap!: THREE.InstancedMesh; private lens!: THREE.InstancedMesh;
  private lit: THREE.Color[] = []; private dark: THREE.Color[] = []; private capOff = new THREE.Color();
  private shown: number[] = [];
  /** The first head of each signal (its heads run on from there). */
  private first: number[] = [];

  constructor(scene: THREE.Scene, city: City) {
    const prop = STREET_PROPS.find((p) => p.along === 'signal' && p.head);
    this.spec = prop?.head;
    if (!prop || !this.spec) return;
    const armY = prop.parts.find((p) => p.span === 'arm')?.y ?? 6;
    const L = this.spec.lens, H = 3 * L * SEC;
    let n = 0;
    for (const s of signalPosts(city)) {
      const fx = -s.ry, fy = s.rx, ox = -s.rx, oy = -s.ry, g = groundAt(s.x, s.y);
      // Over each lane, its top just under the arm; then on the post's road side, a step ahead of it.
      const heads: Head[] = s.lanes.map((d) => ({ x: s.x + ox * d, y: s.y + oy * d, z: g + armY - 0.15 - H / 2, fx, fy, g }));
      heads.push({ x: s.x + ox * POST + fx * 0.2, y: s.y + oy * POST + fy * 0.2, z: g + this.spec.poleY, fx, fy, g });
      this.first.push(n); n += heads.length;
      this.signals.push({ node: s.node, axis: s.axis, heads });
    }
    if (!n) return;
    this.heads = n;
    this.build(scene, n, L, H, armY);
  }

  private build(scene: THREE.Scene, n: number, L: number, H: number, armY: number): void {
    const sp = this.spec!;
    const box = new THREE.BoxGeometry(1, 1, 1);
    const flat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
    const glowing = (side: THREE.Side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ side, toneMapped: false });
    const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, count: number, shadow = false) => {
      const m = new THREE.InstancedMesh(geo, mat, count);
      m.castShadow = shadow;
      this.parts.push(m);
      return m;
    };
    const r = L / 2 + 0.025, D = L * 0.85;
    // The visor: a cap over the top and down the sides, open underneath; its top strip, a hair
    // outside it, carries the lit color up to the overhead camera.
    const shell = (rad: number, arc: number) => new THREE.CylinderGeometry(rad, rad, VISOR, 14, 1, true, Math.PI - arc / 2, arc)
      .rotateX(Math.PI / 2).translate(0, 0, D / 2 + VISOR / 2);
    this.housing = mesh(box, flat(sp.housing), n, true);
    this.plate = mesh(box, flat(sp.backplate), 2 * n, true);
    this.border = mesh(box, flat(sp.border), n);
    this.steel = mesh(box, flat('#3b3f44'), 2 * n, true);
    this.visor = mesh(shell(r, (4 * Math.PI) / 3), new THREE.MeshLambertMaterial({ color: sp.housing, side: THREE.DoubleSide }), 3 * n);
    this.cap = mesh(shell(r + 0.006, (5 * Math.PI) / 9), glowing(), 3 * n);
    this.lens = mesh(new THREE.CircleGeometry(L / 2, 20), glowing(), 3 * n);
    this.lit = sp.lit.map((c) => new THREE.Color(c));
    this.dark = sp.dark.map((c) => new THREE.Color(c));
    this.capOff.set(sp.housing);
    const W = L * 1.4, PW = W + 0.28, PH = H + 0.28, B = 0.07;
    const base = new THREE.Matrix4(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const v = new THREE.Vector3(), sc = new THREE.Vector3();
    const put = (target: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) =>
      target.setMatrixAt(i, m.compose(v.set(x, y, z), q.identity(), sc.set(sx, sy, sz)).premultiply(base));
    let h = 0;
    this.signals.forEach((s, k) => s.heads.forEach((hd, j) => {
      const yaw = Math.atan2(hd.fx, hd.fy);
      base.compose(v.set(hd.x, hd.z, hd.y), q.setFromAxisAngle(up, yaw), sc.set(1, 1, 1));
      put(this.housing, h, 0, 0, 0, W, H, D);
      // Backplate: black behind, the reflective border, black again inside it.
      put(this.plate, 2 * h, 0, 0, -D / 2 - 0.022, PW, PH, 0.02);
      put(this.border, h, 0, 0, -D / 2 - 0.008, PW - 0.004, PH - 0.004, 0.01);
      put(this.plate, 2 * h + 1, 0, 0, -D / 2 - 0.002, PW - 2 * B, PH - 2 * B, 0.01);
      if (j < s.heads.length - 1) {
        // Hung from the arm: a stem up from the housing and a clamp round the arm.
        const arm = hd.g + armY - hd.z, top = arm - 0.05;
        put(this.steel, 2 * h, 0, (H / 2 + top) / 2, 0, 0.09, top - H / 2, 0.09);
        put(this.steel, 2 * h + 1, 0, arm + 0.085, 0, 0.13, 0.27, 0.25);
      } else {
        // On the side of the post: two arms from behind the backplate back to the pole.
        const side = this.postSide(hd, k);
        for (const [i, yy] of [[0, H / 3], [1, -H / 3]] as const) put(this.steel, 2 * h + i, side * POST / 2, yy, -0.2, POST, 0.07, 0.07);
      }
      for (let i = 0; i < 3; i++) {
        const y = L * SEC * (1 - i);
        put(this.visor, 3 * h + i, 0, y, 0);
        put(this.cap, 3 * h + i, 0, y, 0);
        put(this.lens, 3 * h + i, 0, y, D / 2 + 0.006);
        this.lens.setColorAt(3 * h + i, this.dark[i]);
        this.cap.setColorAt(3 * h + i, this.capOff);
      }
      h++;
    }));
    this.shown = this.signals.map(() => -1);
    for (const p of this.parts) addStreetBatch(scene, p);
  }

  /** Which way the post is from its side head, along the head's own x (+1 or -1). */
  private postSide(hd: Head, k: number): number {
    const arm = this.signals[k].heads[0];
    // The arm heads are out over the road from the post; the post is the other way from this head.
    const dx = arm.x - hd.x, dy = arm.y - hd.y;
    const yaw = Math.atan2(hd.fx, hd.fy);
    return dx * Math.cos(yaw) - dy * Math.sin(yaw) > 0 ? -1 : 1;
  }

  /** Lights each head's lens for the time; returns the lit lenses of standing posts in `view`, for
   *  glows. */
  update(serverSeconds: number, view: View): SignalGlow[] {
    const out: SignalGlow[] = [];
    if (!this.spec || !this.lens) return out;
    const sec = this.spec.lens * SEC, D = this.spec.lens * 0.85;
    let dirty = false;
    this.signals.forEach((s, k) => {
      const st = lightState(s.node, s.axis, serverSeconds);
      if (st !== this.shown[k]) {
        this.shown[k] = st; dirty = true;
        for (let h = this.first[k]; h < this.first[k] + s.heads.length; h++) {
          for (let i = 0; i < 3; i++) {
            this.lens.setColorAt(3 * h + i, i === st ? this.lit[i] : this.dark[i]);
            this.cap.setColorAt(3 * h + i, i === st ? this.lit[i] : this.capOff);
          }
        }
      }
      if (s.down) return;
      for (const hd of s.heads) if (hd.x >= view.x0 && hd.x <= view.x1 && hd.y >= view.y0 && hd.y <= view.y1) out.push({ x: hd.x + hd.fx * (D / 2 + 0.12), y: hd.y + hd.fy * (D / 2 + 0.12), z: hd.z + sec * (1 - st), state: st });
    });
    if (dirty) { this.lens.instanceColor!.needsUpdate = true; this.cap.instanceColor!.needsUpdate = true; }
    return out;
  }

  /** A traffic light knocked over (or stood up again): its heads go (or come back). */
  setDown(k: number, down: boolean): void {
    const s = this.signals[k];
    if (!s || !this.lens || !!s.down === down) return;
    s.down = down;
    const none = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4();
    for (const p of this.parts) {
      // Each part has one, two or three instances to a head, in head order.
      const per = p.count / this.heads;
      for (let i = this.first[k] * per; i < (this.first[k] + s.heads.length) * per; i++) {
        const key = `${p.id}:${i}`;
        if (down) { p.getMatrixAt(i, m); this.saved.set(key, m.clone()); p.setMatrixAt(i, none); }
        else { const was = this.saved.get(key); if (was) p.setMatrixAt(i, was); }
      }
      p.instanceMatrix.needsUpdate = true;
    }
  }

  /** Every head; a knocked post's instance matrices, to stand it back up. */
  private heads = 0;
  private saved = new Map<string, THREE.Matrix4>();
}
