// A fishing harbor's structures (world/harbour.ts) from Blender models (art/harbour.py): the wharf in
// 4 m bays along the quay with its fender piles, bollards and ladders down its face; each finger pier
// in bays out from it, its pile heads, bollards both sides and a ladder off its end; the breakwater's
// crown walk and wave wall down its root arm and across the mouth, its armor stones (the obstacles'
// own boxes, turned and colored) and the light on its head, which lights at night with the street
// lamps; the boatyard's hardstand and the slipway down from it. Nothing is drawn if the models
// didn't load: the decks are still dry ground, the stones still solid.
import * as THREE from 'three';
import type { City } from '../../shared/world/cityTypes';
import { HARD_D, HARD_L, type Harbour, MOLE_OUT, MOLE_W, PIER_L, WHARF_D } from '../../shared/world/harbour';
import { Kit } from './industrialKit';
import { Batch, lambert } from './instancing';
import { harbourModel } from './models';

/** A bay of the wharf, the piers and the breakwater, as modeled (m). */
const BAY = 4;
/** Bollards along the wharf's face every so far (m), ladders every so far. */
const BOLLARD_EVERY = 8, LADDER_EVERY = 26;
/** The light's lantern height (m), for the night glow (render/lampLight.ts). */
const LANTERN = 6.9;

/** Draws every harbor; its lights' heads, for the night glow. */
export function buildHarbours(scene: THREE.Scene, city: City): { x: number; y: number; h: number }[] {
  const lamps: { x: number; y: number; h: number }[] = [];
  if (!city.harbours?.length || !harbourModel('wharf_bay')) return lamps;
  const kit = new Kit(harbourModel);
  for (const h of city.harbours) {
    harbour(kit, h);
    lamps.push({ x: h.light.x, y: h.light.y, h: LANTERN });
  }
  kit.build(scene);
  stones(scene, city);
  return lamps;
}

function harbour(kit: Kit, h: Harbour): void {
  const across = h.shore === 'n' || h.shore === 's', sea = h.shore === 'n' || h.shore === 'w' ? -1 : 1;
  /** The ground point `t` along the shore and `d` out from the quay. */
  const P = (t: number, d: number): [number, number] => across ? [t, h.quay + sea * d] : [h.quay + sea * d, t];
  const out = Math.atan2(across ? sea : 0, across ? 0 : sea), along = across ? 0 : Math.PI / 2;
  const put = (id: string, t: number, d: number, angle: number, stretch = 1) => { const [x, y] = P(t, d); kit.add(id, x, y, angle, stretch); };
  /** `t0`..`t1` in whole bays, each with its middle. */
  const bays = (t0: number, t1: number, f: (t: number, stretch: number) => void) => {
    const n = Math.max(1, Math.round((t1 - t0) / BAY)), l = (t1 - t0) / n;
    for (let k = 0; k < n; k++) f(t0 + (k + 0.5) * l, l / BAY);
  };
  const piers = h.piers.map((p) => across ? (p.x0 + p.x1) / 2 : (p.y0 + p.y1) / 2);
  const clear = (t: number, r: number) => piers.every((p) => Math.abs(p - t) > r);

  // The wharf, with its ladders and bollards along the face, clear of the piers' roots.
  const w0 = h.a + MOLE_W, w1 = h.b - HARD_L;
  bays(w0, w1, (t, s) => put('wharf_bay', t, 0, out, s));
  for (let t = w0 + LADDER_EVERY / 2; t < w1 - 4; t += LADDER_EVERY) if (clear(t, 6)) put('ladder', t, WHARF_D, out);
  for (let t = w0 + 3; t < w1 - 2; t += BOLLARD_EVERY) if (clear(t, 3.5) && clear(t - LADDER_EVERY / 2, 0)) put('bollard', t, WHARF_D - 0.55, 0);

  // The piers: bays out from the wharf's face, bollards both sides, a ladder and fenders at the end.
  for (const tc of piers) {
    bays(WHARF_D, WHARF_D + PIER_L, (d, s) => put('pier_bay', tc, d, along, s));
    for (const d of [WHARF_D + 4.5, WHARF_D + PIER_L - 3]) for (const s of [-1, 1]) put('bollard', tc + s * 1.3, d, 0);
    put('ladder', tc, WHARF_D + PIER_L, out);
    for (const s of [-1, 1]) put('fender', tc + s * 1.93, WHARF_D + PIER_L + 0.1, 0);
  }

  // The breakwater: its root arm out from the quay (the stones on its outer side, toward `a`), then
  // its arm across the mouth (the stones to seaward); the light on its head.
  bays(0, MOLE_OUT, (d, s) => put('mole_bay', h.a, d, along, s));
  const arm = Math.min(150, (h.b - h.a) * 0.6);
  bays(h.a + MOLE_W, h.a + arm, (t, s) => put('mole_bay', t, MOLE_OUT, out + Math.PI, s));
  const [lx, ly] = [h.light.x, h.light.y];
  kit.add('light', lx, ly, along);

  // The boatyard's hardstand, and the slipway down from its face.
  put('hard', h.b - HARD_L / 2, 0, out);
  put('slip', h.b - HARD_L / 2, HARD_D, out);
}

/** The breakwaters' armor stones (City.obstacles 'harbour' with a turned box), each a lumpy stone
 *  in its own color, sat down a little into the water. */
function stones(scene: THREE.Scene, city: City): void {
  const models = ['rock0', 'rock1', 'rock2'].map((id) => harbourModel(id)?.parts[0]?.geometry).filter((g): g is THREE.BufferGeometry => !!g);
  if (!models.length) return;
  const batches = models.map((g) => new Batch(g, lambert()));
  let k = 0;
  for (const o of city.obstacles) {
    if (o.kind !== 'harbour' || !o.obb) continue;
    const b = o.obb;
    batches[k++ % batches.length].add(b.cx, -1.65, b.cy, b.hl * 2.2, o.h + 1.65, b.hw * 2.2, o.color, Math.atan2(-b.uy, b.ux));
  }
  for (const b of batches) b.build(scene);
}
