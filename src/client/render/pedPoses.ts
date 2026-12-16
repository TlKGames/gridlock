// How someone kept at a spot passes the time there (packs PostPose; server snapshot PF.dance /
// PF.pole / PF.lap / PF.sit), posed on the ped's limbs each frame by animatePed (render/pedMesh.ts).
// A dancer runs through a set of moves (render/danceMoves.ts), a few seconds each, flowing out of
// one into the next over its last BLEND seconds (never back to standing still between them); each
// dancer starts somewhere different in the set, so a stage never moves in step, though everyone
// keeps the same beat.
import * as THREE from 'three';
import { bedHeightAt } from '../../shared/world/campProps';
import type { City } from '../../shared/world/cityTypes';
import { FLOOR_H, LEVEL_BAND } from '../../shared/world/levels';
import { SEAT_H, seatHeightAt } from '../../shared/world/seats';
import { heightAt } from '../../shared/world/ways';
import { FLOOR, LAP, type Move, POLE } from './danceMoves';
import { clearFloor } from './footContact';
import type { PedView } from './pedMesh';

/** Seconds a move lasts, and the last part of it spent flowing into the next. */
const SEG = 7, BLEND = 1.4;

/** The pose as numbers: the body's position and turn, then each limb's turn. */
const SIZE = 6 + 8 * 3;
const limbs = (v: PedView) => [v.legL, v.legR, v.shinL, v.shinR, v.armL, v.armR, v.foreL, v.foreR];
const base = new Float32Array(SIZE), from = new Float32Array(SIZE), to = new Float32Array(SIZE);

function read(v: PedView, out: Float32Array): void {
  const p = v.body.position, r = v.body.rotation;
  out[0] = p.x; out[1] = p.y; out[2] = p.z; out[3] = r.x; out[4] = r.y; out[5] = r.z;
  let i = 6;
  for (const m of limbs(v)) { out[i++] = m.rotation.x; out[i++] = m.rotation.y; out[i++] = m.rotation.z; }
}

/** Poses `a` blended `f` of the way to `b`, the body turning by `b`'s turn less `wrap` (whole turns). */
function write(v: PedView, a: Float32Array, b: Float32Array, f: number, wrap = 0): void {
  const mix = (i: number) => a[i] + (b[i] - a[i]) * f;
  const turn = a[4] + (b[4] - wrap - a[4]) * f;
  v.body.position.set(mix(0), mix(1), mix(2));
  v.body.rotation.set(mix(3), turn, mix(5));
  let i = 6;
  for (const m of limbs(v)) { m.rotation.set(mix(i), mix(i + 1), mix(i + 2)); i += 3; }
}

/** The club's beat clock (shared, so everyone dances to the same time). */
const beat = () => performance.now() / 1000;

/** Runs a set of moves: this one, flowing into the next near its end. */
function perform(v: PedView, dt: number, moves: Move[], s: number, b = beat()): void {
  v.danceT = (v.danceT ?? v.phase * 37) + dt;
  const n = moves.length, t = v.danceT, m = Math.floor(t / SEG) % n, u = (t % SEG) / SEG;
  read(v, base); // standing, as animatePed left her
  moves[m](v, b, u, s);
  const into = (u * SEG - (SEG - BLEND)) / BLEND;
  if (into <= 0) return;
  read(v, from);
  write(v, base, base, 0);
  moves[(m + 1) % n](v, b, 0, s);
  read(v, to);
  // Which way round she turns into the next move: the short way, settled as the blend starts (a
  // sway either side of a half turn mustn't flip it mid-turn).
  const blend = Math.floor(t / SEG);
  if (v.danceBlend !== blend) { v.danceBlend = blend; v.danceWrap = Math.round((to[4] - from[4]) / (2 * Math.PI)) * 2 * Math.PI; }
  const e = Math.min(1, into);
  write(v, from, to, e * e * (3 - 2 * e), v.danceWrap);
}

/** Dancing on the spot. */
export function dancing(v: PedView, dt: number, seconds = beat()): void { perform(v, dt, FLOOR, 1, seconds); clearFloor(v); }

/** Giving a lap dance, facing her customer. */
export function lapDancing(v: PedView, dt: number): void { perform(v, dt, LAP, 1); }

/** Dancing on her pole (0.5 m behind her spot). */
export function poleDancing(v: PedView, dt: number, s: number): void { perform(v, dt, POLE, s); }

/** Where the hip joints are on a standing figure, and how far above a cushion they sit (half a
 *  thigh's thickness): life size, scaled with the figure (WorldSpec.pedScale). */
const HIP = 0.86, THIGH_R = 0.075;

const crateGeo = new THREE.BoxGeometry(0.46, 0.36, 0.52);
const crateMat = new THREE.MeshLambertMaterial({ color: '#c89a5b' });

/** A cardboard box held in both arms (shown while carrying, `s` the ped's scale), made the first
 *  time it's wanted. */
export function holdBox(v: PedView, on: boolean, s: number): void {
  if (!on) { if (v.crate) v.crate.visible = false; return; }
  if (!v.crate) {
    v.crate = new THREE.Mesh(crateGeo, crateMat);
    v.crate.castShadow = true;
    v.crate.scale.setScalar(s);
    v.crate.position.set(0.4 * s, 1.02 * s, 0);
    v.body.add(v.crate);
  }
  v.crate.visible = true;
}

/** Carrying a box: both arms out in front, hands under it, elbows bent up (the legs walk on). */
export function carrying(v: PedView): void {
  v.armL.rotation.set(-0.18, 0, 1.0); v.armR.rotation.set(0.18, 0, 1.0);
  v.foreL.rotation.z = v.foreR.rotation.z = 0.75;
}

/** Peeing on a wall (PF.pee): feet apart, hips forward and shoulders back a touch, both hands down
 *  in front at the fly. */
export function peeing(v: PedView): void {
  v.body.rotation.z = -0.07;
  v.legL.rotation.set(-0.1, 0, 0.04); v.legR.rotation.set(0.1, 0, 0.04);
  v.shinL.rotation.set(0, 0, 0); v.shinR.rotation.set(0, 0, 0);
  v.armL.rotation.set(-0.28, 0, 0.42); v.armR.rotation.set(0.28, 0, 0.42);
  v.foreL.rotation.z = v.foreR.rotation.z = 0.95;
}

let seatCity: City | null = null;
/** The town whose seats people sit on (client game/seats.ts hands it over). */
export const useSeatCity = (c: City): void => { seatCity = c; };

/** How high the cushion under a sitter is (a chair's, a bar stool's), from where they're drawn: over
 *  the map at their floor's height (world/levels.ts). */
function cushionUnder(v: PedView): number {
  if (!seatCity) return SEAT_H;
  const p = v.root.position, f = Math.max(0, Math.round((p.y - heightAt(p.x, p.z)) / FLOOR_H));
  return seatHeightAt(seatCity, p.x + f * LEVEL_BAND, p.z);
}

/** Sat down (on a chair, a couch, a stool; `s` the figure's scale): the hips on the cushion, thighs
 *  level out in front, the shins down to the floor (or hanging, on a stool), hands on the knees. */
export function sitting(v: PedView, s: number): void {
  v.body.position.y = cushionUnder(v) + THIGH_R * s - HIP * s * v.body.scale.y;
  v.legL.rotation.set(0.06, 0, 1.5); v.legR.rotation.set(-0.06, 0, 1.5);
  v.shinL.rotation.set(0, 0, -1.38); v.shinR.rotation.set(0, 0, -1.38);
  v.armL.rotation.z = v.armR.rotation.z = 0.75;
  v.foreL.rotation.z = v.foreR.rotation.z = 0.6;
}

/** How a sleeper lies (`s` the figure's scale): rolled onto the right side (a quarter turn about the
 *  way they face), so they lie out toward their right, the curled shape centered where they're drawn
 *  (MID up the figure, BACK behind its front), propped SIDE up on the lower shoulder; hips and knees
 *  drawn up toward the chest along the ground, the lower (right) arm folded up by the face, the upper
 *  arm over in front. */
const LIE = { MID: 1.06, BACK: 0.24, SIDE: 0.42 };

/** Asleep (PF.lie: bedded down in a camp), on the ground or on a camp's bed (world/campProps.ts). */
export function lying(v: PedView, s: number): void {
  const p = v.root.position, bed = seatCity?.camps ? bedHeightAt(seatCity.camps, p.x, p.z) : 0;
  v.body.rotation.set(Math.PI / 2, 0, 0);
  v.body.position.set(-LIE.BACK * s, bed + LIE.SIDE * s, -LIE.MID * s);
  v.legL.rotation.set(-0.3, 0, 1.25); v.legR.rotation.set(-0.35, 0, 1.05);
  v.shinL.rotation.set(0, 0, -1.75); v.shinR.rotation.set(0, 0, -1.6);
  v.armR.rotation.set(-0.8, 0, 2.4); v.foreR.rotation.set(0, 0, 1.2);
  v.armL.rotation.set(-0.9, 0, 0.8); v.foreL.rotation.set(0, 0, 0.6);
}
