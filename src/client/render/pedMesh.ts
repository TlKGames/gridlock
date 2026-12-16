// Box-built pedestrians with walk / aim / down / dead poses, dressed by pedDress.ts (a player's
// chosen look, or their archetype's). Body (torso, head, hair, hat), each limb (with hand / shoe)
// are merged vertex-colored meshes.
import * as THREE from 'three';
import { gaitPose, plantFoot } from './gaitPose';
import type { Gait } from '../../shared/packs/gaits';
import { PF } from '../../shared/protocol';
import { ActorRoot } from './actorRoot';
import { hash32 } from '../../shared/math';
import { grownProgress, type SwingTimes } from '../../shared/meleeSwing';
import { type CharLook, type VehicleSpec, PEDS, WEAPONS } from '../../shared/packs';
import type { Slot } from '../../shared/packs/wardrobe';
import { WORLD } from '../../shared/world/worldSpec';
import { FORE, handOf, POLE_L, POLE_R, reach, relax, SHOULDER_L, SHOULDER_R, UPPER } from './armIk';
import { gunWithParts } from './gunBuild';
import { weaponGlb } from './models';
import { dressGeometry, dressOf, KNEE, piecesOf } from './pedDress';
import { carrying, dancing, holdBox, lapDancing, lying, peeing, poleDancing, sitting } from './pedPoses';
import { holdCandle, holdingCandle } from './candles';
import { reviving, RISE_S, rising } from './revivePose';
import { grieving } from './griefPose';
import { animatedPedMaterial, standingBody, type PedestrianBody } from './pedestrianBody';
import { SHADOW_ONLY } from './shadowLayer';
import { CALF, fitStirrups, joinBoots, type RidingBoots } from './riderPose';
import { skating } from './skatePose';
import { weaponModel } from './weaponMesh';
import { blowBody, blowPose, fistGuard, punchPose } from './meleePose';
import { type HoldInfo, holdInfo, makePose, type Pose, weaponPose } from './weaponPose';

/** How large people are drawn against life (WorldSpec.pedScale; larger than life so they read from
 *  the air). The world is installed before any render code loads. */
const S = WORLD.pedScale ?? 1.55;
/** A ped model's own scale, for anything sizing a ped relative to life (riders, seats). */
export const PED_S = S;

// Active models share parts. Keep a small set of recently released parts for people re-entering view.
interface Part { key: string; geometry: THREE.BufferGeometry; users: number }
const geoCache = new Map<string, Part>();
const idleParts = new Set<Part>();
const MAX_IDLE_PARTS = 64;
function cached(key: string, make: () => THREE.BufferGeometry): Part {
  let part = geoCache.get(key);
  if (!part) {
    part = { key, geometry: make(), users: 0 };
    geoCache.set(key, part);
  }
  part.users++;
  idleParts.delete(part);
  return part;
}

function release(part: Part): void {
  if (--part.users > 0) return;
  idleParts.add(part);
  if (idleParts.size > MAX_IDLE_PARTS) {
    const oldest = idleParts.values().next().value!;
    idleParts.delete(oldest);
    geoCache.delete(oldest.key);
    oldest.geometry.dispose();
  }
}

const mat = animatedPedMaterial.clone();

export interface PedView {
  dispose(): void;
  root: THREE.Group;
  body: THREE.Group;
  /** The torso (with the head, unless that's its own part): left out from your own eyes in a vehicle. */
  torso: THREE.Mesh;
  /** The head as its own part, turning at the top of the neck (only when made with `head`). */
  head?: THREE.Group;
  /** Thighs, hung from the hips; each shin (with its foot) hangs from its knee, bending back (z < 0). */
  legL: THREE.Mesh; legR: THREE.Mesh;
  shinL: THREE.Mesh; shinR: THREE.Mesh;
  boots?: RidingBoots;
  splitBoots(): RidingBoots;
  /** Upper arms, hung from the shoulders; each forearm (with its hand) hangs from its elbow. */
  armL: THREE.Mesh; armR: THREE.Mesh;
  foreL: THREE.Mesh; foreR: THREE.Mesh;
  /** Holds the weapon model in the hand (empty when unarmed). */
  gun: THREE.Group;
  /** How the held weapon is held (weaponPose.ts), and the pose it's in now (eased toward each
   *  frame's), when one is drawn. */
  hold?: HoldInfo | null;
  pose?: Pose;
  /** Just changed weapon: seconds left of bringing the new one up from low (server players.ts RAISE_S). */
  raiseT?: number;
  /** Just fired: seconds left the gun stays up, pointed, before it goes back to how it's carried. */
  upT?: number;
  /** A passenger leaning out to shoot (render/leanOut.ts): how far out (0..1) and out of which window. */
  leanK?: number;
  leanSide?: 1 | -1 | 0;
  /** Getting someone up (render/revivePose.ts): how far through (0..1; -1 not) and its length (s). */
  reviveK?: number;
  reviveDur?: number;
  /** On the back: a weapon's pack (the flamethrower's fuel tanks), when it has one. */
  pack: THREE.Group;
  /** A box held in both arms (pose 'carry', render/pedPoses.ts), once one has been. */
  crate?: THREE.Mesh;
  /** A lit candle held in both hands (pose 'candle': a caroling kid, render/candles.ts), once one has been. */
  candle?: THREE.Group;
  weapon: number;
  /** The held gun's fitted parts (item indices, comma-joined; render/gunBuild.ts). */
  weaponParts?: string;
  phase: number;
  deadT: number;
  /** How quickly the legs step for a speed against a grown-up's (a child's short legs, quicker). */
  stride?: number;
  /** A child (PedArchetype.child): never drawn down, dead or flinching from a blow. */
  child?: boolean;
  /** Seconds a kid's been down grieving (render/griefPose.ts). */
  griefT?: number;
  /** Skating: the stride's phase (render/skatePose.ts). */
  skateT?: number;
  /** What's worn on the back or chest against the body (pedGear.ts): bigger on a small figure, as a
   *  child's schoolbag is. */
  bag?: number;
  lookArch?: number;
  lookKey?: string;         // what the look was built from (players rebuild when it changes)
  /** The held weapon's muzzle in the gun's own space (setPedWeapon), where shots leave it. */
  muzzle?: THREE.Vector3 | null;
  /** Throwing a melee blow or a throw: seconds into it, its timeline (the server's: shared/meleeSwing.ts)
   *  and which side it comes from (fists alternate). */
  swingT?: number;
  swingPh?: SwingTimes;
  swingSide?: number;
  /** How far through its pose the blow is (0..1), whether it's a heavy one, how far the pose has
   *  gone over to the heavy shape (eased), and where a light wind-up was when it grew heavy. */
  swingU?: number;
  swingHeavyOn?: boolean;
  swingHeavy?: number;
  swingFrom?: { u: number; t: number };
  /** Taking a blow: seconds left of the flinch (of `flinchDur`: a stagger's longer), and the way it
   *  knocks them (in their own frame: forward x, sideways z). */
  flinchT?: number;
  flinchDur?: number;
  flinchX?: number; flinchZ?: number;
  /** How hard the flinch rocks them (1 a punch's; a heavy blow or a finisher more). */
  flinchK?: number;
  /** A hit pause: seconds left with the body held still in its pose (a heavy blow landing). */
  holdT?: number;
  /** Stamping on someone down: seconds left of the stomp. */
  stompT?: number;
  /** Seconds into a dance, the move it's blending out of and which way round it turns into the
   *  next (pedPoses.ts). */
  danceT?: number;
  danceBlend?: number; danceWrap?: number;
  /** What's worn on the back and chest, and the worn code it was made for (pedGear.ts). */
  gear?: THREE.Group;
  gearCode?: number;
  /** Far off, one standing figure casts the shadow instead of every limb (pedShadowLod). */
  shadow?: PedestrianBody;
}

/** Far from you, a ped's shadow is one draw (its figure standing) rather than one a limb: nine
 *  shadow draws a ped add up to hundreds in a busy street, and at that range the swing of an arm in
 *  a shadow doesn't show. */
export function pedShadowLod(v: PedView, far: boolean): void {
  const s = v.shadow;
  if (!s || s.far === far) return;
  s.far = far;
  for (const m of s.parts) m.castShadow = !far;
  s.proxy.visible = far;
}

/** How long a melee blow's arm movement takes, a flinch from one, and a stomp (s). */
export const SWING_TIME = 0.24, FLINCH_TIME = 0.32, STOMP_TIME = 0.42;

/** Where a separate head turns (the top of the neck, life size). */
const NECK_Y = 1.6;

/** `head`: the head (with its hair, hat and glasses) as its own part that can turn and nod, `PedView.head`
 *  (the title screen's figure); everyone else's is one with the body. */
export function makePed(id: number, arch: number, playerColor: string | null, chosen?: CharLook, opts: { head?: boolean; traits?: number } = {}): PedView {
  const h = hash32(id);
  const dress = dressOf(id, arch, playerColor, chosen);
  const traits = opts.traits ?? 0;
  if (traits) dress.key += ':' + traits;
  dress.eyePatch = !!(traits & PF.patch);
  const pieces = piecesOf(dress);
  // People in different outfits often share the exact same limbs. Key those by the
  // finished pieces (including fit and colors), keeping full outfits for heads and shadows.
  const part = (slot: Slot | 'head', extra?: Slot | 'head') => {
    const list = extra ? pieces[slot].concat(pieces[extra]) : pieces[slot];
    const key = slot === 'body' || slot === 'head' ? `${slot}${extra ?? ''}:${dress.key}` : JSON.stringify(list);
    return cached(key, () => dressGeometry(list, S));
  };
  const bodyGeo = part('body', opts.head ? undefined : 'head');
  // Each leg a thigh, and the shin and foot hung from its knee (KNEE down).
  const legGeo = part('thigh'), shinGeo = part('shin'), armGeo = part('upper');
  // The left forearm carries a watch, when there's one.
  const foreGeo = part('fore');
  // The stock hand is the skin block at the end of the forearm. Preserve
  // the other hand and the geometry shared by everyone in the same outfit.
  const foreLGeo = traits & PF.leftHandAbsent
    ? cached('left:' + dress.key, () => dressGeometry(pieces.fore.filter(([p]) => p[5] !== -FORE), S))
    : dress.watch.length ? part('fore', 'foreL') : foreGeo;
  const root = new ActorRoot();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (part: Part) => {
    const m = new THREE.Mesh(part.geometry, mat);
    m.castShadow = true;
    body.add(m);
    return m;
  };
  const torso = mesh(bodyGeo);
  const legL = mesh(legGeo), legR = mesh(legGeo);
  legL.position.set(0, 0.86 * S, -0.11 * S); legR.position.set(0, 0.86 * S, 0.11 * S);
  const shin = (leg: THREE.Mesh) => {
    const m = new THREE.Mesh(shinGeo.geometry, mat);
    m.castShadow = true;
    m.position.set(0, -KNEE * S, 0);
    leg.add(m);
    return m;
  };
  const shinL = shin(legL), shinR = shin(legR);
  const armL = mesh(armGeo), armR = mesh(armGeo);
  armL.position.copy(SHOULDER_L).multiplyScalar(S); armR.position.copy(SHOULDER_R).multiplyScalar(S);
  const forearm = (arm: THREE.Mesh, geo: Part) => {
    const m = new THREE.Mesh(geo.geometry, mat);
    m.castShadow = true;
    m.position.set(0, -UPPER * S, 0);
    arm.add(m);
    return m;
  };
  const foreL = forearm(armL, foreLGeo), foreR = forearm(armR, foreGeo);
  const gun = new THREE.Group();
  gun.visible = false;
  body.add(gun);
  // The pack's frame sits against the back of the chest, its tanks from the belt to the shoulders.
  const pack = new THREE.Group();
  pack.position.set(-0.28 * S, 0.86 * S, 0);
  pack.scale.setScalar(S);
  body.add(pack);
  // Built (and, for a player, as tall) as the archetype and the chosen body make them; a child small.
  const look = PEDS[arch].look, size = look.size ?? 1;
  const build = (look.build ?? 1) * dress.body.build * size;
  body.scale.set(build, dress.height * size, build);
  const parts = [bodyGeo, legGeo, shinGeo, armGeo, foreGeo];
  if (foreLGeo !== foreGeo) parts.push(foreLGeo);
  // The far shadow: every part merged where it hangs standing (shared by everyone dressed the same).
  let shadow: PedView['shadow'];
  if (!opts.head) {
    const joints = [torso, legL, legR, shinL, shinR, armL, armR, foreL, foreR];
    const geo = cached(`shadow:${dress.key}`, () => standingBody(body, joints));
    parts.push(geo);
    // Seen only by the sun's shadow camera: never drawn itself.
    const proxy = new THREE.Mesh(geo.geometry, mat);
    proxy.layers.set(SHADOW_ONLY);
    proxy.castShadow = true;
    proxy.visible = false;
    body.add(proxy);
    shadow = { proxy, parts: joints, far: false };
  }
  let head: THREE.Group | undefined;
  if (opts.head) {
    const headGeo = part('head');
    parts.push(headGeo);
    head = new THREE.Group();
    head.position.y = NECK_Y * S;
    const m = new THREE.Mesh(headGeo.geometry, mat);
    m.castShadow = true;
    m.position.y = -NECK_Y * S;
    head.add(m);
    body.add(head);
  }
  return { root, body, torso, head, shadow, legL, legR, shinL, shinR, armL, armR, foreL, foreR, gun, pack, weapon: -1, phase: (h % 100) / 16, deadT: 0,
    stride: 1 / size, child: !!PEDS[arch].child, bag: Math.sqrt(1 / size),
    // Only a mounted rider needs ankle joints. Ordinary pedestrians retain their merged shins.
    splitBoots() {
      const shoes: typeof pieces.shin = [];
      const calves = piecesOf(dress, shoes).shin;
      const calf = cached(JSON.stringify(calves), () => dressGeometry(calves, S));
      const boot = cached('boot:' + JSON.stringify(shoes), () => dressGeometry(shoes, S).translate(0, CALF * S, 0));
      parts.push(calf, boot);
      const attach = (shin: THREE.Mesh) => {
        const m = new THREE.Mesh(boot.geometry, mat);
        m.castShadow = true;
        m.position.y = -CALF * S;
        shin.add(m);
        return m;
      };
      if (!boot.geometry.boundingBox) boot.geometry.computeBoundingBox();
      const bounds = boot.geometry.boundingBox!;
      const sole = bounds.getCenter(new THREE.Vector3());
      sole.y = bounds.min.y;
      return { left: attach(shinL), right: attach(shinR), calf: calf.geometry, combined: shinGeo.geometry, sole };
    },
    dispose() { root.removeFromParent(); shadow?.skin?.skeleton.dispose(); for (const part of parts.splice(0)) release(part); } };
}

/** Puts weapon `wi` (-1: none) in the ped's hands, with `parts` fitted (item indices, comma-joined). */
export function setPedWeapon(v: PedView, wi: number, parts = ''): void {
  if (v.weapon === wi && (v.weaponParts ?? '') === parts) return;
  v.weapon = wi;
  v.weaponParts = parts;
  const spec = wi >= 0 ? WEAPONS[wi] : null;
  v.gun.clear();
  v.pack.clear();
  if (spec && weaponGlb(`${spec.id}_pack`)) v.pack.add(weaponModel(`${spec.id}_pack`, []));
  v.gun.visible = !!spec?.model && spec.size > 0;
  v.hold = null;
  v.pose = undefined; // a new weapon comes up from low into its own pose (holdWeapon)
  v.raiseT = RAISE_S;
  if (!spec?.model || !v.gun.visible) return;
  // The ped is drawn larger than life (S), so its weapon is too.
  const model = gunWithParts(spec, parts ? parts.split(',').map(Number) : []);
  // How it's held goes by the gun itself (its own meshes); the muzzle by the front tip of it all (it
  // points along +x), a suppressor's end if one's on, where shots leave it.
  const box = new THREE.Box3(), all = new THREE.Box3().setFromObject(model);
  for (const o of model.children) if ((o as THREE.Mesh).isMesh) { const g = (o as THREE.Mesh).geometry; g.computeBoundingBox(); box.union(g.boundingBox!); }
  v.gun.add(model);
  v.gun.scale.setScalar(S);
  v.muzzle = all.isEmpty() ? null : new THREE.Vector3(all.max.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
  v.hold = holdInfo(spec, box);
}

/** Where a ped's held weapon's muzzle is in the world right now (the scene's x, height, y), or
 *  null when they hold nothing drawn. */
export function muzzleOf(v: PedView): THREE.Vector3 | null {
  if (!v.muzzle || !v.gun.visible || !v.root.visible) return null;
  v.root.updateMatrixWorld(true);
  return v.gun.localToWorld(v.muzzle.clone());
}

/** Hip height in the ped's own space (legs hang from here). */
export const HIP_H = 0.86 * S;

/** Place the rider on the saddle. In an open car, keep their hips on the cushion across
 *  character heights and stretch their legs forward into the footwell. */
export function ridePed(v: PedView, saddle: NonNullable<VehicleSpec['saddles']>[number], aiming: boolean, footwell: boolean, tread?: THREE.Vector3): void {
  const b = v.body, lean = saddle.lean;
  const hip = v.root.scale.y * HIP_H * (footwell || tread ? b.scale.y : 1);
  v.root.position.set(saddle.x - hip * Math.sin(lean), saddle.z - hip * Math.cos(lean), saddle.y ?? 0);
  v.deadT = 0;
  b.position.set(0, 0, 0);
  b.rotation.set(0, 0, -lean);
  if (tread) fitStirrups(v, tread);
  else {
    joinBoots(v);
    const angle = (footwell ? 1.65 : 1.3) + lean * 0.6;
    v.legL.rotation.set(-0.12, 0, angle); v.legR.rotation.set(0.12, 0, angle);
    const knee = footwell ? -0.48 : -1.25;
    v.shinL.rotation.set(0, 0, knee); v.shinR.rotation.set(0, 0, knee);
  }
  relax(v.armL, v.foreL); relax(v.armR, v.foreR);
  v.armL.rotation.set(0.25, 0, 1.0 + lean * 0.8);
  v.armR.rotation.set(-0.25, 0, 1.0 + lean * 0.8);
  const gun = v.hold && v.gun.visible && v.hold.grip !== 'bat' && v.hold.grip !== 'blade' && v.hold.grip !== 'stab' && v.hold.grip !== 'throw';
  if (aiming && gun) {
    // One hand off the bars, pointing it ahead (the other keeps the bike going).
    TARGET.g.set(0.55, 1.42, 0.28); TARGET.q.identity(); TARGET.left = false;
    place(v, TARGET);
  } else gunInHand(v, 0);
}

/** This frame's pose for the weapon, before easing. */
const TARGET = makePose();
const inv = new THREE.Quaternion(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), other = new THREE.Vector3(), hang = new THREE.Vector3();
/** How quickly the other hand comes onto a handgun and goes back to the side (1/s). */
const CUP_RATE = 14;

/** Puts the weapon at a pose (aim frame: the root's, whatever the body is doing) and bends the
 *  arms onto it: the gun hand on the grip, the other on its support when both hold it. */
export function place(v: PedView, p: Pose): void {
  inv.copy(v.body.quaternion).invert();
  at.copy(p.g).applyQuaternion(inv);
  turn.copy(inv).multiply(p.q);
  v.gun.position.copy(at).multiplyScalar(S);
  v.gun.quaternion.copy(turn);
  reach(v.armR, v.foreR, SHOULDER_R, at, POLE_R);
  // The other hand on its hold, or part way between it and where it swings at the side.
  const cup = p.cup ?? (p.left ? 1 : 0);
  if (cup > 0.01 && v.hold?.support) {
    other.copy(v.hold.support).applyQuaternion(turn).add(at);
    if (cup < 0.99) other.lerp(handOf(v.armL, v.foreL, hang, S).divideScalar(S), 1 - cup);
    reach(v.armL, v.foreL, SHOULDER_L, other, POLE_L);
  }
}

/** Eases the held pose toward this frame's (`quick`: raising to fire or mid-blow), turns the body
 *  into it and places the weapon and arms. */
function holdWeapon(v: PedView, dt: number, target: Pose, quick: boolean): void {
  // A weapon just taken out starts low, pointed at the ground, and comes up over RAISE_S.
  const p = v.pose ??= { g: target.g.clone().add(LOWERED), q: target.q.clone().premultiply(DIPPED), yaw: target.yaw * 0.5, left: target.left };
  const raising = (v.raiseT ?? 0) > 0;
  if (raising) v.raiseT = Math.max(0, v.raiseT! - dt);
  const k = 1 - Math.exp(-dt * (quick && !raising ? 30 : 12));
  p.g.lerp(target.g, k);
  p.q.slerp(target.q, k);
  p.yaw += (target.yaw - p.yaw) * k;
  p.left = target.left;
  const want = p.left ? 1 : 0, was = p.cup ?? want;
  p.cup = was + (want - was) * (1 - Math.exp(-dt * CUP_RATE));
  v.body.rotation.y += p.yaw;
  place(v, p);
}

/** Changing weapon: the new one's brought up over this long (s; the server holds its fire as long:
 *  players.ts RAISE_S), from this far down and this tipped toward the ground. */
const RAISE_S = 0.25;
const LOWERED = new THREE.Vector3(0, -0.35, 0.05);
const DIPPED = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.9);

/** The weapon in the gun hand wherever the arm is (down, dead, hands up, on the bars): pointing the
 *  body's way, tipped up by `pitch`. */
function gunInHand(v: PedView, pitch: number): void {
  if (!v.gun.visible) return;
  handOf(v.armR, v.foreR, v.gun.position, S);
  v.gun.rotation.set(0, 0, pitch);
}

/** How long a gun stays up after the last shot (s), and the ways of holding that are guns (the rest,
 *  blades, bats and throws, go by the blow or the aim alone). */
export const FIRE_HOLD = 1;
export const GUN_GRIPS = new Set(['pistol', 'long', 'hip', 'shoulder']);

/** Poses the ped for this frame. speed in m/s. `aiming`: the weapon's up (aiming or firing);
 *  `sight`: aiming down the sights, the only time a handgun takes both hands (weaponPose.ts). */
export function animatePed(v: PedView, dt: number, speed: number, aiming: boolean, down: boolean, dead: boolean, busy: boolean, hands = false,
  pose: 'dance' | 'pole' | 'sit' | 'lap' | 'lie' | 'carry' | 'pee' | 'grief' | 'candle' | 'skate' | null = null, sight = aiming, gait?: Gait): void {
  joinBoots(v);
  const b = v.body;
  // A hit pause: the blow and the one it landed on hang a beat before going on.
  if (v.holdT) { v.holdT = Math.max(0, v.holdT - dt); dt = 0; }
  relax(v.armL, v.foreL); relax(v.armR, v.foreR);
  // Kids are never hurt: never down, dead or flinching.
  if (v.child) { dead = down = false; v.flinchT = v.stompT = 0; }
  holdBox(v, pose === 'carry' && !dead && !down, S);
  holdCandle(v, pose === 'candle' && !dead && !down, S, performance.now() / 1000);
  if (dead || down) {
    v.deadT = Math.min(1, v.deadT + dt * 5);
    b.rotation.set(0, 0, -Math.PI / 2 * v.deadT);
    b.position.y = 0.3 * v.deadT;
    v.legL.rotation.z = v.legR.rotation.z = v.legL.rotation.y = v.legR.rotation.y = 0;
    v.shinL.rotation.set(0, 0, 0); v.shinR.rotation.set(0, 0, 0);
    v.armL.rotation.z = 0.5; v.armR.rotation.z = -0.3;
    gunInHand(v, 0);
    return;
  }
  // Got up (revived, back on their feet): up off their back over a moment, not all at once.
  if (v.deadT > 0) { v.deadT = Math.max(0, v.deadT - dt / RISE_S); if (v.deadT > 0) { rising(v, v.deadT); return; } }
  b.rotation.set(0, 0, 0); // (holding a weapon or throwing a blow turns it)
  b.position.set(0, busy ? -0.55 : 0, 0); // (a pole dance moves it round the pole)
  v.legL.rotation.x = v.legR.rotation.x = v.legL.rotation.y = v.legR.rotation.y = 0; // (a blow's stance turns them)
  const styled = gait && speed > 0 && !busy && !pose && !hands && !aiming && !sight &&
    !v.swingPh && !v.stompT && !v.flinchT && !(v.upT && v.upT > 0);
  if (!styled) v.phase += dt * Math.min(speed, 8) * 2.1 * (v.stride ?? 1);
  const swing = Math.min(1, speed / 2) * 0.7;
  const s = Math.sin(v.phase) * swing;
  v.legL.rotation.z = s; v.legR.rotation.z = -s;
  // Each knee bends as its leg swings through from behind.
  const knee = swing / 0.7;
  v.shinL.rotation.set(0, 0, -knee * (0.1 + 0.9 * Math.max(0, -Math.sin(v.phase - 0.7))));
  v.shinR.rotation.set(0, 0, -knee * (0.1 + 0.9 * Math.max(0, Math.sin(v.phase - 0.7))));
  // Kneeling at work (a medic over someone): one knee down, the other foot planted.
  if (busy) { v.legL.rotation.z = 1.2; v.shinL.rotation.z = -1.5; v.legR.rotation.z = -0.2; v.shinR.rotation.z = -1.35; }
  // Getting someone up: hands rubbed warm, then laid on them (render/revivePose.ts).
  if (busy && (v.reviveK ?? -1) >= 0) { gunInHand(v, 0); v.phase += dt; reviving(v, v.reviveK!, v.reviveDur ?? 1, v.phase); return; }
  // Arms swing with the stride, each elbow bending more as it comes forward.
  v.armL.rotation.z = -s; v.armR.rotation.z = s;
  v.foreL.rotation.z = 0.12 + Math.max(0, -s) * 0.6; v.foreR.rotation.z = 0.12 + Math.max(0, s) * 0.6;
  // Skating (render/skatePose.ts): its stride over the walk's; what's held still poses the arms after.
  if (pose === 'skate') { skating(v, dt, speed, S); pose = null; }
  // A kid down by a parent's body (render/griefPose.ts).
  if (pose === 'grief') { gunInHand(v, 0); v.griefT = (v.griefT ?? 0) + dt; grieving(v, v.griefT); return; }
  if (v.griefT) { v.griefT = 0; v.head?.rotation.set(0, 0, 0); }
  if (pose === 'carry') { gunInHand(v, 0); carrying(v); return; }
  if (pose === 'candle') { gunInHand(v, 0); holdingCandle(v); return; }
  if (pose === 'pee') { gunInHand(v, 0); peeing(v); return; }
  if (pose === 'lie') { gunInHand(v, 0); lying(v, S); return; }
  if (pose) {
    gunInHand(v, 0);
    if (pose === 'dance') dancing(v, dt); else if (pose === 'pole') poleDancing(v, dt, S); else if (pose === 'lap') lapDancing(v, dt); else sitting(v, S);
    return;
  }
  if (hands) {
    // Held up: both hands raised, a little forward and apart.
    v.armL.rotation.set(-0.25, 0, 2.75); v.armR.rotation.set(0.25, 0, 2.75);
    v.foreL.rotation.z = v.foreR.rotation.z = 0;
    gunInHand(v, Math.PI / 2);
    return;
  }
  // Keep the normal upper-body overlays when carrying an item.
  if (styled) gaitPose(v, gait, dt, speed, S);
  const u = blowNow(v, dt);
  // A gun's carried (hanging at the side, or at the low ready) until it's aimed or fired; fired from
  // the hip it stays up a moment after the last shot (shot(): render/worldView.ts), then goes back down.
  const gun = !!v.hold && GUN_GRIPS.has(v.hold.grip);
  if (gun && aiming && !sight) v.upT = FIRE_HOLD;
  else if (v.upT) v.upT = Math.max(0, v.upT - dt);
  const up = aiming || (gun && (v.upT ?? 0) > 0);
  // A melee blow (render/meleePose.ts): the weapon's path, then the body's weight under it.
  const heavy = v.swingHeavy ?? 0, side = (v.swingSide ?? 1) < 0 ? -1 : 1;
  if (v.hold && v.gun.visible) {
    const blow = u !== null ? blowPose(v.hold, u, heavy, TARGET) : null;
    holdWeapon(v, dt, blow ?? weaponPose(v.hold, up, styled ? -v.armL.rotation.z : s, u, TARGET, sight), up || u !== null);
    if (blow) blowBody(v, u!, S);
  } else if (u !== null) { punchPose(v, u, heavy, side, S); blowBody(v, u, S, side); }
  else if (!v.hold && sight) fistGuard(v, S);
  if (styled) plantFoot(v);
  if (v.stompT && v.stompT > 0) { v.stompT = Math.max(0, v.stompT - dt); stomping(v, 1 - v.stompT / STOMP_TIME); }
  if (v.flinchT && v.flinchT > 0) { v.flinchT = Math.max(0, v.flinchT - dt); flinching(v, 1 - v.flinchT / (v.flinchDur ?? FLINCH_TIME)); }
}

/** How quickly a swing's pose goes over to its heavy shape once it grows heavy (1/s). */
const HEAVY_RATE = 10;

/** How far through its blow's pose a ped is (0..1), or null when it isn't throwing one. */
function blowNow(v: PedView, dt: number): number | null {
  if (v.swingT === undefined || !v.swingPh) return null;
  v.swingT += dt;
  const u = grownProgress(v.swingPh, v.swingT, v.swingFrom);
  if (u === null) { v.swingT = v.swingPh = v.swingFrom = undefined; return null; }
  v.swingU = u;
  const h = v.swingHeavy ?? 0;
  v.swingHeavy = h + ((v.swingHeavyOn ? 1 : 0) - h) * (1 - Math.exp(-dt * HEAVY_RATE));
  return u;
}

/** A boot raised and brought down hard: the right leg comes up in front, slams down, the body
 *  dropping onto it (`u` 0..1 through it). */
function stomping(v: PedView, u: number): void {
  const up = u < 0.5 ? Math.sin((u / 0.5) * Math.PI / 2) : u < 0.62 ? 1 - (u - 0.5) / 0.12 : 0;
  v.legR.rotation.z = 1.15 * up; v.legL.rotation.z = -0.15 * up;
  const drop = u >= 0.55 && u < 0.85 ? Math.sin(((u - 0.55) / 0.3) * Math.PI) : 0;
  v.body.rotation.z = -0.12 * up - 0.18 * drop;
  v.body.position.y -= 0.07 * drop;
  // Arms out a little for balance.
  v.armL.rotation.x = -0.35 * up; v.armR.rotation.x = 0.35 * up;
}

/** Rocked by a blow: snapped away the way it came, then back upright. */
function flinching(v: PedView, u: number): void {
  const k = (u < 0.18 ? u / 0.18 : 1 - (u - 0.18) / 0.82) * 0.42 * (v.flinchK ?? 1);
  v.body.rotation.z -= (v.flinchX ?? 0) * k;
  v.body.rotation.x += (v.flinchZ ?? 0) * k;
}
