// What you hold, in first person on foot (render/fpRig.ts builds it): it sways as you walk and turn,
// kicks back with each shot, dips while you reload, drops out of view and comes back up with the next
// weapon on a switch, punches, slashes and swings with a melee blow, and pulls back and throws.
// Drawn over the world in its own little scene after the frame (its own lens and depth), so it never
// pokes into a wall you're standing against, and aim's zoom doesn't blow it up.
import * as THREE from 'three';
import { type CharLook, RULES, WEAPONS } from '../../shared/packs';
import { grownProgress, LOADED, type SwingTimes } from '../../shared/meleeSwing';
import { FX } from '../../shared/protocol';
import { gunStats } from '../../shared/weaponParts';
import { MOVE } from '../../shared/sim/parkour';
import type { MoveNow } from '../game/moves';
import { eyeKick } from './eyeKick';
import { FpRig } from './fpRig';
import { type FpBlow, fpBlow, fpGuard } from './fpSwing';
import { handsOn } from './movePose';
import { dressOf } from './pedDress';
import { ACTION, actionProgress, type ActionWire } from '../../shared/sim/weaponAction';
import { reviveHands } from './revivePose';
import { firstDischarge } from '../game/shotFeedback';

/** What the frame knows: the weapon in hand (`wi` its index, -1 none; `parts` fitted), reload time
 *  left (s), walking speed (m/s), where you look (rad), aim held, fire held, the optic's zoom (0:
 *  none), and who you are (your figure's look id, archetype, color and chosen look: your sleeves and skin). */
export interface FpState {
  wi: number; parts: readonly number[]; rl: number; speed: number; wa?: ActionWire;
  yaw: number; pitch: number; aim: boolean; fire: boolean; optic: number;
  /** Getting someone up: how far through (0..1), or -1. */
  revive: number;
  who: { id: number; arch: number; color: string | null; look?: CharLook };
  /** A jump, climb, vault, slide or drop of yours under way (game/moves.ts). */
  move?: MoveNow | null;
}

/** Your eyes over your feet on foot (m; game/viewMode.ts): where a ledge is from them. */
const EYE = 1.65;

/** The lens it's drawn through (degrees tall), and the lights' floor (indoors at night). */
const FOV = 54, MIN_LIGHT = 0.55;
/** Fallback view-entry blend (s). Actual weapon equip/reload presentation uses the server action clock. */
const HALF_SWAP = 0.125;
/** A shot's kick: how fast it settles (1/s), how far back toward you (m) and up (rad) at full. */
const KICK_SETTLE = 13, KICK_BACK = 0.07, KICK_UP = 0.22;
/** A gun's kick in hand: this much at the least, and this much more per radian its recoil climbs. */
const KICK_BASE = 0.15, KICK_PER = 9;
/** A muzzle flash lasts this long (s). */
const FLASH_S = 0.05;
/** Walking sway: the bob's pace (rad per m walked) and size (m) at a run. */
const BOB_PACE = 1.9, BOB_X = 0.012, BOB_Y = 0.01;
/** Turning, it lags behind your head this much (m per rad/s), at most this far, catching up at this rate (1/s). */
const LAG = 0.011, LAG_MAX = 0.045, LAG_RATE = 10;
/** Aim held: it comes in toward the middle at this pace (1/s), this share of the way (the rest of it
 *  would hide what you're aiming at), the sights this far under the eye (m). */
const AIM_RATE = 12, AIM_IN = 0.7, SIGHT_Y = -0.075;
/** A throw: how long the arm takes to go through (s). */
const THROW_S = 0.38;
/** A gun's carried low until it's aimed or fired: it comes up this fast (1/s: a shot never waits on
 *  it), stays up this long after the last shot (s), then goes back down at this pace (1/s). */
const RAISE_RATE = 28, FIRE_HOLD = 1, LOWER_RATE = 5;
/** A melee guard comes up and drops this fast (1/s). */
const GUARD_RATE = 14;

const ease = (t: number) => t * t * (3 - 2 * t);
/** This frame's blow offsets (render/fpSwing.ts). */
const B: FpBlow = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, roll: 0, fx: 0, fy: 0, fz: 0 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class FpWeapon {
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(FOV, 1, 0.01, 6);
  private rig = new FpRig();
  private hemi = new THREE.HemisphereLight();
  private sun = new THREE.DirectionalLight();
  /** What's in hand now (`wi:parts`), and how far it's dropped out of view (0 up, 1 gone). */
  private key = '';
  private low = 1;
  private kick = 0;
  private kickSide = 0;
  private flash = 0;
  /** A melee blow or a throw under way: how far through (0..1, -1: none), which fist leads. */
  private swing = -1;
  private swingAt = 0;
  private swingTimes: SwingTimes = { windUp: 0.1, active: 0.1, recovery: 0.1 };
  /** A heavy one (and how far the pose has gone over to its shape), where a light wind-up was when
   *  it grew heavy, and whether the view has turned with this one yet. */
  private swingHeavyOn = false;
  private swingHeavy = 0;
  private swingFrom: { u: number; t: number } | null = null;
  private swingTurned = false;
  private throwT = -1;
  private leftLead = false;
  private bob = 0;
  private lagX = 0;
  private lagY = 0;
  private aim = 0;
  /** How far up a melee guard is (0..1: Aim held, dropped while a blow's thrown). */
  private guard = 0;
  /** Up, pointed (1), or carried low (0); and seconds left it stays up after a shot. */
  private ready = 0;
  private upT = 0;
  private last: { yaw: number; pitch: number } | null = null;
  private t = 0;
  private who: FpState['who'] | null = null;
  /** Your hands getting someone up (eye space). */
  private handR = new THREE.Vector3();
  private handL = new THREE.Vector3();
  /** A throw held back ready (0..1): the arm pulls back while a throw's aimed, until it goes. */
  windUp = 0;

  constructor() {
    this.scene.add(this.rig.root, this.hemi, this.sun);
    this.sun.position.set(0.6, 1, 0.5);
    this.rig.root.visible = false;
  }

  /** Your own shots, blows and throws among a snapshot's effects (`me`: your figure's id). */
  events(fx: number[][], me: number): void {
    const seen = new Set<number>();
    for (const e of fx) {
      if (e[0] === FX.Shot && !firstDischarge(e, seen)) continue;
      if (e[0] === FX.Shot && e[7] === me) this.shot(e[5]);
      else if (e[0] === FX.Swing && e[1] === me) this.blow({ windUp: e[4] / 1000, active: e[5] / 1000, recovery: e[6] / 1000 }, !!e[3], e[7]);
      else if (e[0] === FX.SnowThrow && e[3] === me) { this.throwT = 0; this.windUp = 0; }
      else if (e[0] === FX.Throw && e[1] === me) {
        if (WEAPONS[e[2]]?.kind === 'projectile') this.shot(e[2]);
        else { this.throwT = 0; this.windUp = 0; }
      }
    }
  }

  private shot(wi: number): void {
    const w = WEAPONS[wi];
    if (!w) return;
    // By the gun's recoil (shared/sim/recoil.ts, with its parts): its kick, and aside the way it drifts.
    const [held, parts] = this.key.split(':');
    const rc = w.recoil ? gunStats(wi, Number(held) === wi && parts ? parts.split(',').map(Number) : []).recoil ?? w.recoil : null;
    const k = rc ? Math.min(1, KICK_BASE + rc.kick * KICK_PER) : Math.min(1, 0.3 + (w.projectile ? 70 : w.damage * (w.pellets ?? 1)) / 90);
    this.kick = Math.min(1.2, this.kick + k);
    this.kickSide = rc ? (Math.sign(rc.drift) * 0.3 + (Math.random() - 0.5) * 0.4) * k : (Math.random() - 0.5) * k;
    this.flash = w.kind === 'hitscan' ? FLASH_S : 0;
    this.upT = FIRE_HOLD;
  }

  /** Your swing, by the server's timeline (shared/meleeSwing.ts); a heavy one it grew into carries
   *  on the wind-up already under way. `side` -1: the other fist. */
  private blow(t: SwingTimes, heavy: boolean, side = 1): void {
    if (heavy && this.swing >= 0 && this.swingAt < this.swingTimes.windUp) {
      this.swingFrom = { u: this.swing, t: this.swingAt };
      this.swingTimes = { ...t, windUp: this.swingAt + t.windUp };
      this.swingHeavyOn = true;
      return;
    }
    this.swingTimes = t;
    this.swingAt = 0;
    this.swing = 0;
    this.swingFrom = null;
    this.swingHeavyOn = heavy;
    this.swingHeavy = heavy ? 1 : 0;
    this.swingTurned = false;
    this.leftLead = side < 0;
  }

  /** Each frame: `s` while you're on foot in first person, null otherwise (it drops away). */
  update(dt: number, s: FpState | null): void {
    this.t += dt;
    const want = s ? `${s.wi}:${s.parts.join(',')}` : this.key;
    // A switch: down and out, then the new one up (and up into view coming into first person).
    if (s?.wa?.[0] === ACTION.equip) {
      const u = actionProgress(s.wa); this.low = u < 0.5 ? u * 2 : (1 - u) * 2;
      if (want !== this.key && u >= 0.5) { this.key = want; this.rig.hold(s.wi, s.parts); this.swing = this.throwT = -1; }
    } else if (!s || want !== this.key) {
      this.low = Math.min(1, this.low + dt / HALF_SWAP);
      if (s && this.low >= 1) { this.key = want; this.rig.hold(s.wi, s.parts); this.swing = this.throwT = -1; }
    } else this.low = Math.max(0, this.low - dt / HALF_SWAP);
    this.rig.root.visible = !!s || this.low < 1;
    if (!s) { this.last = null; if (!this.rig.root.visible) return; }
    const was = this.who;
    if (s && (!was || s.who.look !== was.look || s.who.id !== was.id || s.who.color !== was.color)) {
      this.who = s.who;
      this.rig.dress(dressOf(s.who.id, s.who.arch, s.who.color, s.who.look));
    }
    // Getting someone up: what's in hand put away, your palms rubbed together low in view, then laid
    // on them (render/revivePose.ts); after, it comes back up as on a switch.
    if (s && s.revive >= 0) {
      reviveHands(s.revive, RULES.revive.hold, this.t, this.handR, this.handL);
      this.rig.hand.position.copy(this.handR);
      this.rig.orient(0.4, 0, 0);
      this.rig.gun.visible = this.rig.flash.visible = false;
      this.rig.reach(this.handL, 0, 0);
      this.low = 1;
      return;
    }
    const rig = this.rig, p = rig.pose, grip = rig.grip, melee = grip === 'fists' || grip === 'blade' || grip === 'stab' || grip === 'bat';
    // Aim: a gun comes in to the middle, its sights under your eye; with an optic it drops away
    // (the scope's view takes over).
    const aiming = !!s?.aim && !melee && grip !== 'throw';
    this.aim += ((aiming ? 1 : 0) - this.aim) * Math.min(1, dt * AIM_RATE);
    const steady = 1 - this.aim * 0.75;
    // Sway: a bob as you walk, a breath standing, and lagging behind as you turn your head.
    const run = Math.min(1, (s?.speed ?? 0) / 6);
    this.bob += dt * (s?.speed ?? 0) * BOB_PACE;
    if (s && this.last) {
      const dy = wrap(s.yaw - this.last.yaw) / Math.max(dt, 1e-3), dp = (s.pitch - this.last.pitch) / Math.max(dt, 1e-3);
      const r = Math.min(1, dt * LAG_RATE);
      this.lagX += (THREE.MathUtils.clamp(-dy * LAG, -LAG_MAX, LAG_MAX) - this.lagX) * r;
      this.lagY += (THREE.MathUtils.clamp(dp * LAG, -LAG_MAX, LAG_MAX) - this.lagY) * r;
    }
    if (s) this.last = { yaw: s.yaw, pitch: s.pitch };
    const a = this.aim * AIM_IN;
    let x = p.at[0] * (1 - a) + (Math.sin(this.bob) * BOB_X * run + this.lagX) * steady;
    let y = p.at[1] + (SIGHT_Y - p.at[1]) * a + (-Math.abs(Math.cos(this.bob)) * BOB_Y * run + Math.sin(this.t * 1.7) * 0.003 + this.lagY) * steady;
    let z = p.at[2] + 0.04 * a;
    let pitch = p.pitch * (1 - a), yaw = p.yaw * (1 - a) + this.lagX * 2, roll = p.roll;
    if (s?.optic && this.aim > 0) y -= 0.35 * this.aim;
    // Carried low until it's aimed or fired (and a moment after the last shot): a handgun hangs at
    // the bottom of the view, muzzle down; a long gun sits at the low ready, across you and down.
    if (aiming || s?.fire) this.upT = FIRE_HOLD; else this.upT = Math.max(0, this.upT - dt);
    const gunUp = aiming || this.upT > 0;
    this.ready += ((gunUp ? 1 : 0) - this.ready) * Math.min(1, dt * (gunUp ? RAISE_RATE : LOWER_RATE));
    const lowK = ease(1 - this.ready);
    if (grip === 'pistol') { x += 0.02 * lowK; y -= 0.045 * lowK; z += 0.02 * lowK; pitch -= 0.6 * lowK; }
    else if (grip === 'long' || grip === 'hip') { x -= 0.02 * lowK; y -= 0.05 * lowK; pitch -= 0.35 * lowK; yaw += 0.45 * lowK; roll += 0.25 * lowK; }
    // A shot kicks it back toward you and its nose up, settling fast.
    this.kick *= Math.exp(-dt * KICK_SETTLE);
    z += this.kick * KICK_BACK; pitch += this.kick * KICK_UP; yaw += this.kickSide * this.kick * 0.15;
    // Reloading: tipped in and down, the other hand off to fetch a magazine, and back up.
    // The reload's full length with the gun's parts (a fitted mag changes it: shared/weaponParts.ts).
    const reload = s && s.rl > 0 && WEAPONS[s.wi] ? gunStats(s.wi, s.parts).reload : 0;
    const u = reload > 0 ? s?.wa ? actionProgress(s.wa) : THREE.MathUtils.clamp(1 - s!.rl / reload, 0, 1) : 0;
    const dip = reload > 0 ? ease(Math.min(1, u / 0.2, (1 - u) / 0.2)) : 0;
    let drop = 0, show = true;
    if (grip === 'throw') { y -= 0.3 * dip; show = u > 0.5 || !reload; }
    else if (dip > 0) { y -= 0.06 * dip; roll += 0.6 * dip; pitch += 0.08 * dip; x -= 0.02 * dip; drop = 0.16 * Math.sin(Math.PI * Math.min(1, Math.max(0, (u - 0.15) / 0.6))); }
    // A melee blow (render/fpSwing.ts): a jab or hook, a blade driven in, a one-handed weapon cut
    // across or chopped down, a bat swept across the whole view; a left the same mirrored.
    let leftAt = grip === 'fists' || grip === 'throw' || grip === 'blade' || grip === 'stab' ? FpRig.FIST_L.clone() : null;
    if (this.swing >= 0) {
      this.swingAt += dt;
      const k = grownProgress(this.swingTimes, this.swingAt, this.swingFrom) ?? 1;
      this.swing = k;
      this.swingHeavy += ((this.swingHeavyOn ? 1 : 0) - this.swingHeavy) * Math.min(1, dt * 10);
      if (fpBlow(grip, k, this.swingHeavy, B)) {
        if (grip === 'fists' && this.leftLead && leftAt) {
          leftAt.x -= B.x; leftAt.y += B.y; leftAt.z += B.z;
          x -= B.fx; y += B.fy; z += B.fz;
        } else {
          x += B.x; y += B.y; z += B.z; pitch += B.pitch; yaw += B.yaw; roll += B.roll;
          if (leftAt) { leftAt.x += B.fx; leftAt.y += B.fy; leftAt.z += B.fz; }
        }
      }
      // As it comes through, your view turns a touch with it: across for a swing, a dip for a jab.
      if (!this.swingTurned && k >= LOADED) {
        this.swingTurned = true;
        const across = grip === 'bat' || grip === 'blade' ? 1 : grip === 'fists' && this.swingHeavy > 0.5 ? (this.leftLead ? -0.6 : 0.6) : 0;
        eyeKick.flinch(across, (grip === 'bat' ? 0.7 : 0.45) * (1 + this.swingHeavy * 0.6));
      }
      if (k >= 1) this.swing = -1;
    }
    // Guarding (Aim held with a melee weapon: server combat/meleeGuard.ts): brought up across you,
    // let go into a blow and back up after it.
    this.guard += ((melee && s?.aim && this.swing < 0 ? 1 : 0) - this.guard) * Math.min(1, dt * GUARD_RATE);
    if (this.guard > 0.005 && fpGuard(grip, ease(this.guard), B)) {
      x += B.x; y += B.y; z += B.z; pitch += B.pitch; yaw += B.yaw; roll += B.roll;
      if (leftAt) { leftAt.x += B.fx; leftAt.y += B.fy; leftAt.z += B.fz; }
    }
    // A throw: pulled back while held, then the arm goes through and the hand comes back empty.
    if (this.throwT >= 0) {
      this.throwT += dt / THROW_S;
      const k = Math.min(1, this.throwT), out = Math.sin(Math.PI * k);
      z -= 0.28 * out; y += 0.1 * out - 0.05 * k; pitch -= 0.6 * out;
      show = show && k < 0.35;
      if (this.throwT >= 1) this.throwT = -1;
    } else if (this.windUp > 0) {
      const w = ease(Math.min(1, this.windUp));
      x += 0.06 * w; y += 0.1 * w; z += 0.14 * w; pitch += 0.5 * w; roll -= 0.3 * w;
    }
    // Switching: down out of the bottom of the view, nose tipped down.
    const l = ease(this.low);
    y -= 0.32 * l; pitch -= 0.7 * l; x += 0.04 * l;
    rig.hand.position.set(x, y, z);
    rig.orient(pitch, yaw, roll);
    rig.gun.visible = show;
    if (leftAt) leftAt.y -= 0.32 * l;
    // A handgun's in one hand until you aim; then the other comes up onto it.
    rig.reach(leftAt, drop, grip === 'pistol' ? this.aim : 1);
    // A climb, vault or hood slide (render/movePose.ts): what's held goes, your hands come up onto the
    // top of it and stay there as you go up and over (the left alone vaulting or sliding).
    const on = s?.move ? handsOn(s.move) : 0;
    if (on > 0.01) {
      // Up high reaching for it, then pressing down as you come up over it: kept in sight throughout.
      const n = s!.move!, top = THREE.MathUtils.clamp(-0.02 + (n.m.top - n.z - EYE + 0.3) * 0.35, -0.22, 0.04);
      const hand = (x: number) => new THREE.Vector3(x * (1 + 0.4 * (1 - on)), THREE.MathUtils.lerp(-0.5, top, on), -0.4 - 0.06 * on);
      if(n.m.k===MOVE.ladder){
        const lift=.15*Math.cos(n.z*Math.PI/.35)*on;
        const left=hand(-.17),right=hand(.17);
        left.y+=lift;right.y-=lift;
        rig.grab(left,right);
      }else rig.grab(hand(-0.15), n.m.k === MOVE.climb ? hand(0.15) : null);
      show = false;
    }
    // The muzzle flash: a blink, turned each time.
    this.flash = Math.max(0, this.flash - dt);
    rig.flash.visible = this.flash > 0 && show;
    if (rig.flash.visible) rig.flash.rotation.x = this.t * 37;
  }

  /** Where the gun's muzzle shows, as a point of the world `main` (the frame's camera) looks at, in
   *  the scene's coordinates: a shot's tracer leaves it. Null with no gun up in view. */
  muzzleAt(main: THREE.PerspectiveCamera): THREE.Vector3 | null {
    if (!this.rig.root.visible || !this.rig.gun.visible || this.low > 0.5) return null;
    // In the gun's little scene its lens sits at the middle looking ahead (-z): the flash is where it
    // shows. The same spot on the screen, as far ahead, through the frame's own lens.
    const p = this.rig.flash.getWorldPosition(new THREE.Vector3());
    const k = Math.tan(THREE.MathUtils.degToRad(main.getEffectiveFOV() / 2)) / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    p.x *= k; p.y *= k;
    return main.localToWorld(p);
  }

  /** Draws it over the frame just rendered, lit like the world (`light`: the scene's sky and sun). */
  draw(renderer: THREE.WebGLRenderer, main: THREE.PerspectiveCamera, light: { hemi: THREE.HemisphereLight; sun: THREE.DirectionalLight }): void {
    if (!this.rig.root.visible) return;
    this.hemi.color.copy(light.hemi.color);
    this.hemi.groundColor.copy(light.hemi.groundColor);
    this.hemi.intensity = Math.max(MIN_LIGHT, light.hemi.intensity);
    this.sun.color.copy(light.sun.color);
    this.sun.intensity = light.sun.intensity * 0.7;
    if (this.cam.aspect !== main.aspect) { this.cam.aspect = main.aspect; this.cam.updateProjectionMatrix(); }
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.scene, this.cam);
    renderer.autoClear = auto;
  }
}
