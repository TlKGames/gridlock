// A move on foot as the body does it (client game/moves.ts says how far through it is; the path and
// height are the server's, shared/sim/parkour.ts): laid over the ped's pose for the frame, after
// animatePed (render/pedMesh.ts). A jump crouches, pushes off with the arms swinging up, tucks in the
// air and lands with the knees giving; a running one's a stride through the air. A climb reaches up,
// gets both hands on the top and keeps them there while it pulls up, a knee up the face, a leg swung
// across, then drops down the far side or stands up on it. A vault plants a hand on top and swings
// both legs through to one side; a hood slide turns side-on onto a hip, a hand flat on the hood; a drop
// steps off, arms out, and lands. Whatever's in hand is put away for the climb, vault and slide.
import * as THREE from 'three';
import { MOVE,RUNG } from '../../shared/sim/parkour';
import { LAND, type MoveNow } from '../game/moves';
import { POLE_L, POLE_R, reach, SHOULDER_L, SHOULDER_R } from './armIk';
import type { PedView } from './pedMesh';

const clamp = (k: number) => Math.max(0, Math.min(1, k));
const ease = (k: number) => { const t = clamp(k); return t * t * (3 - 2 * t); };
/** Up over `a`..`b` of the way, down again over `c`..`d`. */
const span = (u: number, a: number, b: number, c: number, d: number) => Math.min(ease((u - a) / (b - a)), 1 - ease((u - c) / (d - c)));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Whose weapon's put away for the move (shown again after). */
const stowed = new WeakSet<PedView>();
const target = new THREE.Vector3();

/** Poses `v` for the move `n`; `scale`: how big the ped's drawn (WorldSpec.pedScale); `speed`: how
 *  fast they're going (m/s). */
export function movePose(v: PedView, n: MoveNow, scale: number, speed: number): void {
  const k = n.m.k;
  const hands = k === MOVE.ladder || k === MOVE.climb || k === MOVE.vault || k === MOVE.slide;
  if (hands && v.gun.visible) { v.gun.visible = false; stowed.add(v); }
  // The landing, past the move's end: u from 1 to this.
  const end = 1 + LAND / n.m.dur;
  if (k === MOVE.jump) jumping(v, n.u, end, speed > 5);
  else if (k === MOVE.dodge) dodging(v, n.u, end);
  else if (k === MOVE.drop) dropping(v, n.u, end);
  else if(k===MOVE.ladder){
    const hold=handsOn(n),phase=Math.PI*n.z/RUNG;
    const step=Math.cos(phase)*hold;
    legs(v,.69*hold-.48*step,-.9*hold+.72*step,.69*hold+.48*step,-.9*hold-.72*step);
    arms(v,1.45*hold+.65*step,1.45*hold-.65*step,.95*hold-.48*step,.95*hold+.48*step);
    v.body.rotation.z-=.12*hold;
    v.body.position.y-=.055*hold;
  }
  else if (k === MOVE.climb) climbing(v, n, scale);
  else if (k === MOVE.vault) vaulting(v, n, scale, end);
  else sliding(v, n, scale, end);
}

/** How far the hands are onto what's gone over (0 at the sides, 1 on it): both for a climb, the left
 *  for a vault or a hood slide (none for a jump or a drop). First person shows them too (fpWeapon.ts). */
export function handsOn(n: MoveNow): number {
  const u = n.u, k = n.m.k;
  if(k===MOVE.ladder)return Math.min(ease(n.t/.35),ease((n.m.dur-n.t)/.35));
  if (k === MOVE.climb) return n.m.z1 >= n.m.top - 0.05 ? span(u, 0, 0.12, 0.82, 0.95) : span(u, 0, 0.12, 0.7, 0.82);
  if (k === MOVE.vault) return span(u, 0.05, 0.25, 0.6, 0.8);
  if (k === MOVE.slide) return span(u, 0.05, 0.25, 0.7, 0.92);
  return 0;
}

/** Not in a move (any more): their weapon back in hand. */
export function moveDone(v: PedView): void {
  if (!stowed.has(v)) return;
  stowed.delete(v);
  v.gun.visible = true;
}

/** Knees giving under a landing (0..1): thighs forward, shins back, hips down, leaning in. */
function crouch(v: PedView, c: number): void {
  v.legL.rotation.set(0, 0, 1.1 * c); v.legR.rotation.set(0, 0, 0.9 * c);
  v.shinL.rotation.set(0, 0, -1.5 * c); v.shinR.rotation.set(0, 0, -1.3 * c);
  v.body.position.y -= 0.42 * c;
  v.body.rotation.z -= 0.3 * c;
}

function legs(v: PedView, l: number, sl: number, r: number, sr: number): void {
  v.legL.rotation.set(0, 0, l); v.shinL.rotation.set(0, 0, sl);
  v.legR.rotation.set(0, 0, r); v.shinR.rotation.set(0, 0, sr);
}

function arms(v: PedView, l: number, r: number, fl: number, fr: number, out = 0): void {
  v.armL.rotation.set(-out, 0, l); v.armR.rotation.set(out, 0, r);
  v.foreL.rotation.set(0, 0, fl); v.foreR.rotation.set(0, 0, fr);
}

function jumping(v: PedView, u: number, end: number, running: boolean): void {
  // Pushing off (the arms swinging up), tucked or striding in the air, then landing.
  const push = 1 - ease(u / 0.15), air = span(u, 0.1, 0.35, 0.7, 0.92), land = span(u, 0.85, 1, 1, end);
  if (running) legs(v, lerp(0.3, 1.15, air), lerp(-0.4, -0.5, air), lerp(-0.2, -0.55, air), lerp(-0.3, -1.3, air));
  else legs(v, 0.9 * air + 0.5 * push, -1.4 * air - 0.8 * push, 0.75 * air + 0.5 * push, -1.3 * air - 0.8 * push);
  v.body.position.y -= 0.2 * push;
  v.body.rotation.z -= 0.25 * push + (running ? 0.2 * air : 0);
  const up = ease(u / 0.25) * (1 - ease((u - 0.6) / 0.4));
  if (!v.gun.visible || !v.hold) arms(v, running ? lerp(-0.6, 2.2, up) : 2.4 * up - 0.5 * push, running ? lerp(0.8, 1.2, up) : 2.4 * up - 0.5 * push, 0.4, 0.4, 0.15 * up);
  if (land > 0) crouch(v, land);
}

/** A dodge (guarding with a melee weapon): low and quick, knees bent, the body ducked away and
 *  the weapon kept up in front. */
function dodging(v: PedView, u: number, end: number): void {
  const low = span(u, 0, 0.15, 0.7, end);
  legs(v, 0.55 * low, -0.9 * low, -0.35 * low, -0.6 * low);
  v.body.position.y -= 0.16 * low;
  v.body.rotation.z += 0.18 * low;
}

function dropping(v: PedView, u: number, end: number): void {
  // A step off the edge, then dropping with the arms out for balance, and landing.
  const step = span(u, 0, 0.2, 0.3, 0.5), fall = span(u, 0.25, 0.45, 0.85, 1), land = span(u, 0.88, 1, 1, end);
  legs(v, 0.8 * step + 0.35 * fall, -0.3 * step - 0.6 * fall, -0.2 * step + 0.2 * fall, -0.4 * fall);
  if (!v.gun.visible || !v.hold) arms(v, 0.6 * fall, 0.6 * fall, 0.3, 0.3, 1.1 * fall);
  if (land > 0) crouch(v, land);
}

/** Both hands on the edge `n.m.edge` along the way and `top` high, as near as the arms reach; `on`:
 *  how far they've got there (0 at the sides, 1 on it). */
function grip(v: PedView, n: MoveNow, scale: number, on: number, which: 'both' | 'left' | 'right' = 'both', across = 0.3): void {
  if (on <= 0.01) return;
  const m = n.m, d = Math.hypot(m.x1 - m.x0, m.y1 - m.y0);
  // Where along the way you are now, from the share of the path you've come.
  const along = d > 0.01 ? Math.hypot(pathX(n) - m.x0, pathY(n) - m.y0) : 0;
  const k = scale * v.body.scale.y, lean = v.body.rotation.z;
  const fx = (m.edge + 0.12 - along) / k, fy = (m.top - n.z) / k;
  // Into the body's own frame (it leans), life size, as armIk wants it.
  const c = Math.cos(-lean), s = Math.sin(-lean);
  const bx = fx * c - fy * s, by = fx * s + fy * c;
  for (const side of which === 'both' ? ['left', 'right'] as const : [which]) {
    const left = side === 'left';
    const rest = left ? SHOULDER_L : SHOULDER_R;
    target.set(lerp(0.05, bx, on), lerp(0.75, by, on), (left ? -across : across) * (1 + 0.3 * (1 - on)));
    reach(left ? v.armL : v.armR, left ? v.foreL : v.foreR, rest, target, left ? POLE_L : POLE_R);
  }
}

// Where the path has you now (the drawn root follows the snapshots; this is near enough for the hands).
const pathX = (n: MoveNow) => n.m.x0 + (n.m.x1 - n.m.x0) * pathAlong(n);
const pathY = (n: MoveNow) => n.m.y0 + (n.m.y1 - n.m.y0) * pathAlong(n);
function pathAlong(n: MoveNow): number {
  const u = clamp(n.u), s = (a: number, b: number) => ease((u - a) / (b - a));
  return n.m.k === MOVE.climb ? 0.15 * s(0, 0.3) + 0.85 * s(0.45, 1) : u;
}

function climbing(v: PedView, n: MoveNow, scale: number): void {
  const u = n.u, onto = n.m.z1 >= n.m.top - 0.05;
  const pull = span(u, 0.05, 0.2, 0.45, 0.6), over = span(u, 0.45, 0.6, 0.78, 0.92);
  // A knee up the face as the arms pull, then a leg swung across the top.
  legs(v, 1.25 * pull + 1.4 * over, -1.6 * pull - 1.2 * over, 0.25 * pull + 1.55 * over, -0.4 * pull - 0.5 * over);
  v.legR.rotation.x = -0.55 * over;
  v.body.rotation.z -= 0.25 * pull + 0.55 * over;
  // Down the far side: knees giving at the bottom; or up onto it, standing from a crouch.
  const land = onto ? span(u, 0.8, 0.9, 0.92, 1.05) : span(u, 0.88, 0.97, 1, 1.15);
  if (land > 0) crouch(v, land * (onto ? 0.9 : 1));
  grip(v, n, scale, handsOn(n));
}

function vaulting(v: PedView, n: MoveNow, scale: number, end: number): void {
  const u = n.u;
  // A hand planted on top, the legs swung through to the right together, and down running.
  const tuck = span(u, 0.15, 0.4, 0.6, 0.85), land = span(u, 0.85, 1, 1, end);
  legs(v, 1.3 * tuck, -1.1 * tuck, 1.45 * tuck, -1.0 * tuck);
  v.legL.rotation.x = v.legR.rotation.x = 0.55 * tuck;
  v.body.rotation.z -= 0.35 * tuck;
  v.body.rotation.x = -0.3 * tuck;
  if (land > 0) crouch(v, 0.6 * land);
  arms(v, 0, 0.7 * tuck + 0.3, 0.3, 0.2, 0.9 * tuck);
  grip(v, n, scale, handsOn(n), 'left', 0.15);
}

function sliding(v: PedView, n: MoveNow, scale: number, end: number): void {
  const u = n.u;
  // Side-on onto the left hip, legs out together, a hand flat on the hood, the other arm up.
  const on = span(u, 0.05, 0.25, 0.7, 0.92), land = span(u, 0.88, 1, 1, end);
  v.root.rotation.y += 0.9 * on;
  legs(v, 1.25 * on, -0.25 * on, 1.35 * on, -0.3 * on);
  v.body.rotation.x = -0.5 * on;
  v.body.rotation.z += 0.25 * on;
  v.body.position.y -= 0.15 * on;
  if (land > 0) crouch(v, 0.55 * land);
  arms(v, 0, 1.4 * on, 0.2, 0.6 * on, 0.7 * on);
  grip(v, n, scale, handsOn(n), 'left', 0.55);
}
