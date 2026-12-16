// The people sitting in vehicles (server systems/occupants.ts): drivers and passengers, players and
// everyone else, in their seats, made out through the glass (render/cabinGlass.ts) in every view.
// Near you, and anyone in your own vehicle, a whole blocky body in their own look, sat in the seat
// (game/carEye.ts puts the eyes): the driver's hands on the wheel, everyone else's in their lap, legs
// out of sight under the doors. Further off, one shared blocky head-and-shoulders bust each, drawn
// instanced: a street full of traffic is one draw. Past that, nothing. In first person your own
// head isn't drawn (the camera's in it); the rest of you is, and everyone else in there with you.
import * as THREE from 'three';
import type { VehicleSpec } from '../../shared/packs';
import type { EntityStore } from '../net/entities';
import type { PlayerTag } from './worldView';
import { eyePoint } from '../game/carEye';
import { bedSpot } from '../../shared/sim/truckBed';
import { POLE_L, POLE_R, reach, relax, SHOULDER_L, SHOULDER_R } from './armIk';
import { HIP_H, makePed, PED_S, type PedView } from './pedMesh';
import { PED_EYE_Y } from './pedDress';
import type { VehicleView } from './vehicleMesh';

/** Whole bodies within this far (m); busts out to FAR, then nothing. */
export const SEATED_NEAR = 35, SEATED_FAR = 110;
/** Someone seated is drawn this size against the standing figure (as a passenger leaning out is). */
const K = 0.9 / PED_S;
/** The eyes over the hips, and the hips back from the eyes (m, drawn seated). */
const EYE_UP = 0.86 * PED_S * K, EYE_BACK = 0.1;
/** Seated a little narrower and a little in from the door than the eyes put them, so shoulders and
 *  elbows stay inside a cabin that narrows toward the roof. */
const NARROW = 0.85, INBOARD = 0.9;
/** Seated: the thighs out ahead and the shins bent down into the footwell (rad). */
const THIGH = 1.6, SHIN = -0.5;
/** The driver's hands on the wheel, and a passenger's in their lap (life size, the body's own space). */
const WHEEL_L = new THREE.Vector3(0.52, 1.15, -0.17), WHEEL_R = new THREE.Vector3(0.52, 1.15, 0.17);
const LAP_L = new THREE.Vector3(0.38, 0.98, -0.14), LAP_R = new THREE.Vector3(0.38, 0.98, 0.14);

interface Sitter { v: PedView; key: string; used: number }

const MAX_BUSTS = 512;

/** A blocky head and shoulders, from the eyes down (model space: x forward, y up, z right). */
function bustGeometry(): THREE.BufferGeometry {
  const part = (w: number, h: number, d: number, x: number, y: number, color: string) => {
    const g = new THREE.BoxGeometry(d, h, w).translate(x, y, 0).toNonIndexed();
    const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  // Light enough to make out through tinted glass.
  const head = part(0.17, 0.21, 0.19, -0.04, 0.02, '#8d6e5a');
  const body = part(0.4, 0.5, 0.22, -0.1, -0.4, '#4a5160');
  const g = new THREE.BufferGeometry();
  const merge = (name: string) => {
    const a = head.getAttribute(name).array as Float32Array, b = body.getAttribute(name).array as Float32Array;
    const out = new Float32Array(a.length + b.length); out.set(a); out.set(b, a.length);
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  };
  merge('position'); merge('normal'); merge('color');
  return g;
}

const seatAt = new THREE.Matrix4(), bustAt = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

export class Seated {
  private sitters = new Map<number, Sitter>();
  private frame = 0;
  private busts: THREE.InstancedMesh;
  private bustCount = 0;

  constructor(scene: THREE.Scene) {
    this.busts = new THREE.InstancedMesh(bustGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true }), MAX_BUSTS);
    this.busts.count = 0;
    this.busts.frustumCulled = false;
    this.busts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.busts);
  }

  begin(): void { this.frame++; this.bustCount = 0; }

  /** Each frame for a vehicle drawn this frame (`view`, its root placed), `d2` its square distance
   *  from you: whoever's in its seats. `mine`: the vehicle you're in; `me` your own ped. True when
   *  anyone in it is drawn. */
  place(vid: number, view: VehicleView, spec: VehicleSpec, occ: number[] | undefined, d2: number, store: EntityStore,
    tags: Map<number, PlayerTag>, me: number, mine: boolean, firstPerson: boolean, leaning: (pid: number) => boolean, boarding?: ReadonlySet<number>): boolean {
    if (!occ || !view.root.visible || d2 > SEATED_FAR * SEATED_FAR) return false;
    let any = false;
    for (let i = 0, seat = 0; i < occ.length; i += 3, seat++) {
      const pid = occ[i];
      // Someone sent as a ped of their own (a rider on a saddle, someone leaning out) draws themselves;
      // back down in a pickup's bed (in plain sight, unlike a closed car's seat), they're drawn here.
      if (!pid || boarding?.has(pid) || (store.all.has(pid) && (!bedSpot(spec, seat) || leaning(pid)))) continue;
      any = true;
      const e = eyePoint(spec, seat);
      if (mine || d2 < SEATED_NEAR * SEATED_NEAR || tags.has(pid)) this.body(pid, occ[i + 1], occ[i + 2], view, spec, seat, e, tags.get(pid), pid === me, firstPerson && mine);
      else if (this.bustCount < MAX_BUSTS) {
        view.root.updateMatrix();
        bustAt.multiplyMatrices(view.root.matrix, seatAt.makeTranslation(e.x, e.z, e.y * INBOARD));
        this.busts.setMatrixAt(this.bustCount++, bustAt);
      }
    }
    return any;
  }

  /** After every vehicle: anyone not seen this frame goes. */
  end(): void {
    for (const [pid, s] of this.sitters) if (s.used !== this.frame) { s.v.dispose(); this.sitters.delete(pid); }
    this.busts.count = this.bustCount;
    this.busts.instanceMatrix.needsUpdate = true;
  }

  dispose(): void { this.begin(); this.end(); this.busts.removeFromParent(); }

  private body(pid: number, arch: number, resident: number, view: VehicleView, spec: VehicleSpec, seat: number, e: { x: number; y: number; z: number },
    tag: PlayerTag | undefined, isMe: boolean, inside: boolean): void {
    const key = `${arch}:${resident}:${tag?.color ?? ''}:${tag?.look ? JSON.stringify(tag.look) : ''}:${isMe}`;
    let s = this.sitters.get(pid);
    if (s && s.key !== key) { s.v.dispose(); s = undefined; }
    if (!s) {
      // Your own body with its head apart, so it can be left out while you look out of it.
      const v = makePed(resident || pid, arch, tag?.color ?? null, tag?.look, { head: isMe });
      // Inside a car its own shadow covers them.
      v.root.traverse((o) => { o.castShadow = false; });
      v.root.scale.set(K, K, K * NARROW);
      s = { v, key, used: 0 };
      this.sitters.set(pid, s);
    }
    s.used = this.frame;
    const v = s.v;
    if (v.root.parent !== view.root) view.root.add(v.root);
    v.root.visible = true;
    // Out of your own eyes, as on foot, your head and body aren't drawn (the camera's where they'd
    // be): only your hands, on the wheel or in your lap.
    const fromInside = isMe && inside;
    if (v.head) v.head.visible = !fromInside;
    v.torso.visible = !fromInside;
    // The hips in the seat under the eyes (model space: x forward, y up, z the driver's right); in a
    // pickup's bed, where it puts them, facing its way.
    const b = bedSpot(spec, seat);
    if (b) {
      v.root.position.set(b.x, b.z - HIP_H * K, b.y);
      v.root.quaternion.setFromAxisAngle(UP, -b.facing);
    } else {
      // Seat tall adults lower so their modeled eyes match the camera. Shorter occupants
      // keep their hips on the cushion. Preserve the exposed seating pose on open vehicles.
      const seatedHeight = !spec.openTop && !spec.saddles?.length
        ? Math.max(EYE_UP + HIP_H * K, PED_EYE_Y * PED_S * K * v.body.scale.y) : EYE_UP + HIP_H * K;
      v.root.position.set(e.x - EYE_BACK, e.z - seatedHeight, e.y * INBOARD);
      v.root.quaternion.identity();
    }
    sit(v, seat === 0, !fromInside && (!!spec.openTop || inside || !!b));
  }
}

/** Sat facing ahead: legs out into the footwell (only shown where they can be seen: an open car, or
 *  your own from inside), hands on the wheel or in the lap. */
function sit(v: PedView, driving: boolean, legs: boolean): void {
  v.deadT = 0;
  v.body.position.set(0, 0, 0);
  v.body.quaternion.identity();
  v.gun.visible = false;
  for (const m of [v.legL, v.legR]) m.visible = legs;
  v.legL.rotation.set(-0.08, 0, THIGH); v.legR.rotation.set(0.08, 0, THIGH);
  v.shinL.rotation.set(0, 0, SHIN); v.shinR.rotation.set(0, 0, SHIN);
  relax(v.armL, v.foreL); relax(v.armR, v.foreR);
  // A driver's wheel is ahead of them, whichever side they sit.
  reach(v.armL, v.foreL, SHOULDER_L, driving ? WHEEL_L : LAP_L, POLE_L);
  reach(v.armR, v.foreR, SHOULDER_R, driving ? WHEEL_R : LAP_R, POLE_R);
}
