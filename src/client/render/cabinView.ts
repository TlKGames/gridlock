// The cabin you sit in (art/cabin.py): dash, seats, door cards and mirror, the steering wheel turning
// as you turn, and the instrument cluster drawing your speed and revs live (dashFace.ts). The detail
// is drawn only for the vehicle you're in, seen from its seat. Its coarse cabin (`cabin`: the seats,
// the dash's shape, the door cards, the floor) is drawn there too, and in every vehicle near you,
// seen through its glass (render/cabinGlass.ts, tinted the same full or empty), so no car near you is a
// hollow box. Live in your own: the handbrake lever pulled up while you hold it,
// the head unit showing the station on air (radioFace.ts), legends and pointers lit at night, the
// turn signals ticking while you swing the wheel for a turn, the high beams out on dark roads. A
// `helm` is a steer seen from outside too (a bike's bars, a boat's wheel or tiller): it turns only
// while you're aboard, and sits straight otherwise.
import * as THREE from 'three';
import type { VehicleSpec } from '../../shared/packs';
import type { VehicleView } from './vehicleMesh';
import { VF } from '../../shared/protocol';
import { cabinDepth } from './cabinDepth';
import { DashFace } from './dashFace';
import { mirrors, type MirrorKind } from './mirrorView';
import { makeWindscreen, stepWindscreen, windscreenParts, type Windscreen } from './windscreen';
import { RadioFace } from './radioFace';
import { eyePoint } from '../game/carEye';
import { ASSETS } from '../assets';

const TAGS = ['cabin', 'interior', 'steer', 'helm', 'dash', 'mirror', 'radio', 'backlit', 'hbrake'] as const;
export type CabinTag = (typeof TAGS)[number];
export const isCabinTag = (t: unknown): t is CabinTag => (TAGS as readonly unknown[]).includes(t);

/** What the game tells the cabin you're in each frame: the station on air (null: the radio's off),
 *  the rain and the snow falling (0..1), the night (0..1), the handbrake held, and whether the road's
 *  dark (out of town: the high beams on, with the lights). */
export interface CabinLive { fuel?: number; radio: string | null; rain: number; snow: number; night: number; handbrake: boolean; dark: boolean }

/** A part seen only from the seat, waiting to be made the first time you sit in its car. */
interface Pending { tag: CabinTag; geo: THREE.BufferGeometry; offset: THREE.Vector3; mat: THREE.Material; axis?: THREE.Vector3; ratio?: number }

export interface Cabin {
  /** Its parts seen only from the seat: made the first time you sit in it (`pending` till then), so
   *  traffic doesn't carry a dozen hidden meshes a car (the draw guard counts objects). */
  parts: THREE.Object3D[];
  pending: Pending[];
  /** The coarse cabin, drawn from outside too (near you, people inside), and whether it is now. */
  coarse: THREE.Object3D[];
  coarseShown: boolean;
  /** Rain and wipers on its windshield, once you've sat in it (null: it has none). */
  screen?: Windscreen | null;
  steer?: THREE.Mesh;
  axis?: THREE.Vector3;
  /** The steer's turn for the road wheels' (the model's own, else a car's). */
  ratio: number;
  /** The handbrake lever, on its foot, and how far it's pulled up (rad). */
  hbrake?: THREE.Mesh;
  pull: number;
  /** Its legends lit at night (the material's the bridge fade's copy, worldView.ts: set on the mesh). */
  backlit?: THREE.Mesh;
  /** The turn signal on (-1 left, 1 right, 0 off), set by the wheel's swing. */
  signal: number;
  /** Its mirrors' glass (the rear-view, the doors'), to show the road behind on. */
  mirrors: Partial<Record<MirrorKind, THREE.Mesh>>;
  shown: boolean;
  /** The wheel's turn (rad, + clockwise as you see it) and the heading it was worked out from. */
  wheel: number;
  heading?: number;
}

/** One dash face and head unit for the car you're in (there's only ever one). */
const face = new DashFace();
const radioFace = new RadioFace();
/** Legends and pointers: pale by day, lit at night in the kind's ink (the cluster's own). */
const backlit = new THREE.MeshStandardMaterial({ color: '#8c9196', roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0 });

/** A cabin part from the model: the coarse cabin's made now (hidden till it's near you), the rest
 *  the first time you sit in the car. */
export function addCabinPart(view: VehicleView, tag: CabinTag, geo: THREE.BufferGeometry, offset: THREE.Vector3, mat: THREE.Material, axis?: THREE.Vector3, ratio?: number): void {
  const c = (view.cabin ??= { parts: [], pending: [], coarse: [], coarseShown: false, mirrors: {}, shown: false, wheel: 0, pull: 0, signal: 0, ratio: RATIO });
  if (tag === 'cabin' || tag === 'helm') makePart(view, c, { tag, geo, offset, mat, axis, ratio });
  else c.pending.push({ tag, geo, offset, mat, axis, ratio });
}

function makePart(view: VehicleView, c: Cabin, { tag, geo, offset, mat, axis, ratio }: Pending): void {
  if ((tag === 'dash' || tag === 'radio') && !geo.getAttribute('uv')) faceUv(geo);
  // A mirror's picture is the view behind, turned round: its left edge shows the car's left. Which
  // mirror it is goes by where it is: in the middle the rear-view, else the door it's on.
  const kind = tag === 'mirror' ? mirrorKind(geo) : null;
  if (kind) faceUv(geo, true);
  const m = new THREE.Mesh(geo, tag === 'dash' ? face.material : tag === 'radio' ? radioFace.material : tag === 'backlit' ? backlit : kind ? mirrors.material(kind) : mat);
  m.visible = tag === 'helm';
  if (tag === 'steer' || tag === 'helm') { m.position.copy(offset); c.steer = m; c.axis = axis ?? new THREE.Vector3(1, 0, 0); c.ratio = ratio ?? RATIO; }
  if (tag === 'hbrake') { m.position.copy(offset); c.hbrake = m; }
  if (tag === 'backlit') c.backlit = m;
  if (kind) c.mirrors[kind] = m;
  if (tag !== 'helm') (tag === 'cabin' ? c.coarse : c.parts).push(m);
  view.root.add(m);
}

/** Steering ratio: the wheel's turn for the road wheels' (a car's is about 15:1), and its lock. */
const RATIO = 15, LOCK = 2.6 * Math.PI, WHEEL_RATE = 10;
/** The handbrake lever's pull (rad, up) and how fast it goes; the wheel's swing (rad) that puts
 *  the signal on for a turn, and back under which it cancels, as a stalk does. */
const PULL = 0.42, PULL_RATE = 14, SIGNAL_ON = 1.6, SIGNAL_OFF = 0.6;

/** Each frame: `inside` while you're in its seat looking out; `near`, seen from outside close by
 *  (CABIN_NEAR, cabinGlass.ts), full or empty; its heading (rad), speed (m/s), flags (protocol VF),
 *  and what the game says (`live`, while inside). */
export function showCabin(v: VehicleView, spec: VehicleSpec, inside: boolean, near: boolean, dt: number, heading: number, speed: number, flags: number, live: CabinLive | null): void {
  const c = v.cabin;
  if (!c) return;
  const coarse = inside || near;
  if (c.coarseShown !== coarse) { c.coarseShown = coarse; for (const m of c.coarse) m.visible = coarse; }
  // The windshield's drops and wipers, made the first time you sit in it (render/windscreen.ts).
  if (inside && c.pending.length) { for (const p of c.pending) makePart(v, c, p); c.pending.length = 0; }
  if (inside && c.screen === undefined) {
    c.screen = v.cab.glass ? makeWindscreen(v.root, v.cab.glass.geometry, eyePoint(spec).x) : null;
    if (c.screen) for (const p of windscreenParts(c.screen)) { p.visible = c.shown; c.parts.push(p); }
  }
  if (c.shown !== inside) {
    c.shown = inside;
    for (const m of c.parts) m.visible = inside;
    if (spec.movement !== 'boat') cabinDepth(v.root, inside);
  }
  if (!inside || !live) {
    c.heading = undefined; c.signal = 0;
    if (c.wheel && c.steer) { c.wheel = 0; c.steer.quaternion.identity(); }
    return;
  }
  // The wipers go in snow as well as rain (the flakes melt on the glass).
  if (c.screen) stepWindscreen(c.screen, Math.max(live.rain, live.snow * 0.8), speed, dt);
  // The wheel follows how hard you're turning: the turn rate makes a road-wheel angle over the
  // wheelbase (bicycle model), times the steering ratio.
  if (c.heading !== undefined && dt > 0) {
    const rate = Math.atan2(Math.sin(heading - c.heading), Math.cos(heading - c.heading)) / dt;
    const road = Math.max(-0.6, Math.min(0.6, (rate * spec.length * 0.6) / Math.max(1.5, speed)));
    const want = speed < 0.3 ? c.wheel : Math.max(-LOCK, Math.min(LOCK, road * c.ratio));
    c.wheel += (want - c.wheel) * Math.min(1, dt * WHEEL_RATE);
  }
  c.heading = heading;
  if (c.steer && c.axis) c.steer.quaternion.setFromAxisAngle(c.axis, c.wheel);
  // The lever pulls up about its foot (model z: across the car) while the handbrake's held.
  c.pull += ((live.handbrake ? PULL : 0) - c.pull) * Math.min(1, dt * PULL_RATE);
  if (c.hbrake) c.hbrake.rotation.z = -c.pull;
  // A good wheel's swing at town speed signals the turn (+ wheel: clockwise, a right turn); it
  // cancels once the wheel comes back.
  if (c.signal === 0 && Math.abs(c.wheel) > SIGNAL_ON && speed < 15) c.signal = Math.sign(c.wheel);
  else if (c.signal !== 0 && Math.abs(c.wheel) < SIGNAL_OFF) c.signal = 0;
  const f = ASSETS.dashFaces[spec.dash ?? ''] ?? ASSETS.dashFaces.standard;
  const lit = c.backlit?.material as THREE.MeshStandardMaterial | undefined;
  if (lit) { lit.emissive.set(f?.ink ?? '#e9eef2'); lit.emissiveIntensity = live.night * 1.4; }
  face.draw({ fuel: live.fuel, speed, spec, flags, radio: live.radio, signal: c.signal, high: !!(flags & VF.lights) && live.dark }, dt);
  radioFace.draw(spec, live.radio);
  mirrors.want(v.root, c.mirrors);
}

/** A model part's triangles parted left and right of the middle (model z): the two door mirrors'
 *  glass comes as one piece. */
export function bySide(g: THREE.BufferGeometry): THREE.BufferGeometry[] {
  const flat = g.index ? g.toNonIndexed() : g.clone(), p = flat.getAttribute('position');
  const halves: number[][] = [[], []];
  for (let t = 0; t < p.count; t += 3) {
    const z = p.getZ(t) + p.getZ(t + 1) + p.getZ(t + 2);
    for (let k = 0; k < 3; k++) halves[z < 0 ? 0 : 1].push(p.getX(t + k), p.getY(t + k), p.getZ(t + k));
  }
  return halves.filter((h) => h.length).map((h) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(h, 3));
    return out;
  });
}

/** The rear-view's in the middle (model z, + to the driver's right); a door mirror's out at a side. */
function mirrorKind(g: THREE.BufferGeometry): MirrorKind {
  g.computeBoundingBox();
  const z = (g.boundingBox!.min.z + g.boundingBox!.max.z) / 2;
  return Math.abs(z) < 0.4 ? 'rear' : z < 0 ? 'left' : 'right';
}

/** A face's texture coordinates: straight on from the seat (looking along +x), its left edge to the
 *  driver's left (-z); `flip`ped, the right edge there instead. */
function faceUv(g: THREE.BufferGeometry, flip = false): void {
  g.computeBoundingBox();
  const b = g.boundingBox!, p = g.getAttribute('position'), uv = new Float32Array(p.count * 2);
  const w = b.max.z - b.min.z || 1, h = b.max.y - b.min.y || 1;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getZ(i) - b.min.z) / w;
    uv.set([flip ? 1 - u : u, (p.getY(i) - b.min.y) / h], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
