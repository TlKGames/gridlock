// A named shop's awning: canvas in the shop's own color slanting out over the sidewalk from above
// its door and windows, a deep valance hanging at the front, closed cheeks at the ends, on steel
// arms. The shop's name is printed big on the slope, reading from the road (its baseline along the
// front edge, its top to the wall), where the camera overhead sees it, and along the valance and both
// cheeks, where you read it walking or driving down the street (shown at eye level only).
// Every awning in the city is one mesh for the canvas and two for the names (render/nameAtlas.ts).
import { type Roofs } from './rainCover';
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { PROPERTIES, SERVICES } from '../../shared/packs';
import { VERBS } from '../../shared/verbs';
import type { Lot } from '../../shared/world/cityTypes';
import { onEyeLevel } from './eyeLevel';
import { NameAtlas, type NamePatch } from './nameAtlas';
import { playerFade } from './playerFade';
import { add, QuadBuilder, scale, type V3 } from './quadBuilder';

/** Whether a lot's building carries a shop's name (what Storefronts gives a name). */
export function shopSign(lot: Lot): boolean {
  if (lot.service !== undefined) {
    const site = VERBS[SERVICES[lot.service].verb].site;
    return site !== 'compound' && site !== 'clearing' && site !== 'grounds' && site !== 'forecourt';
  }
  if (lot.property !== undefined) return !!PROPERTIES[lot.property].signText;
  return lot.studio !== undefined;
}

export interface AwningAt {
  /** The building's footprint, the curb round its block, the way its front faces (x, y on the map). */
  b: Rect; curb: Rect; dx: number; dy: number;
  /** The door's place along the frontage (x on a north or south front, y on an east or west one). */
  door: number; doorH: number;
  text: string; color: string; seed: number;
}

const CREAM = '#efe9dc', INK_DARK = '#1c1c1e', STEEL = '#34383d';

const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
};
const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${((ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
};

/** Up from the wall to the awning's head, its drop over its depth, the valance's depth (m). */
const HEAD = 0.9, VALANCE = 0.55, EPS = 0.012;

export class ShopAwnings {
  constructor(private roofs?: Roofs) {}
  private atlas = new NameAtlas();
  private canvas = new QuadBuilder();
  private names = new QuadBuilder();
  /** The valance and cheek names: seen from straight above they lie edge-on or upside down, so they
   *  show only at eye level. */
  private sides = new QuadBuilder();
  private printed: { plate: NamePatch; bare: NamePatch; put: (p: NamePatch, q: NamePatch) => void }[] = [];
  private nameMat: THREE.MeshLambertMaterial | null = null;

  add(at: AwningAt): void {
    const { b, curb, dx, dy } = at;
    const along = dy !== 0; // the frontage runs along x on a north or south front
    const lo = along ? b.x0 : b.y0, hi = along ? b.x1 : b.y1;
    const W = Math.min(14, hi - lo - 0.8);
    if (W < 2.5) return;
    const mid = Math.min(Math.max(at.door, lo + 0.4 + W / 2), hi - 0.4 - W / 2);
    // Out over the sidewalk, clear of the lamps and trees along the curb.
    const room = dx > 0 ? curb.x1 - b.x1 : dx < 0 ? b.x0 - curb.x0 : dy > 0 ? curb.y1 - b.y1 : b.y0 - curb.y0;
    const D = Math.max(1.2, Math.min(2.0, room - 1.3));
    const yT = at.doorH + HEAD, yF = yT - Math.min(0.6, D * 0.3), V = VALANCE;
    const wall = dx > 0 ? b.x1 : dx < 0 ? b.x0 : dy > 0 ? b.y1 : b.y0;
    const O: V3 = along ? [mid, 0, wall] : [wall, 0, mid];
    const n: V3 = [dx, 0, dy], r: V3 = [dy, 0, -dx], Y: V3 = [0, 1, 0];
    /** A point `a` along the frontage (to the right, looking at the shop), `o` out, `y` up. */
    const P = (a: number, o: number, y: number): V3 => add(add(add(O, r, a), n, o), Y, y);

    this.roofs?.quad([P(-W / 2, D, yF), P(W / 2, D, yF), P(W / 2, 0, yT), P(-W / 2, 0, yT)]);
    const main = at.color, light = lum(main) > 0.55;
    const trim = light ? shade(main, 0.45) : CREAM;
    const striped = (at.seed * 2654435761 >>> 0) % 100 < 55;
    const c = this.canvas;
    // The slope, in stripes running out from the wall (main color at both edges) or plain.
    const slope: V3 = add(scale(n, -D), Y, yT - yF);
    const k = striped ? Math.max(3, Math.round(W / 0.5) | 1) : 1, sw = W / k;
    for (let j = 0; j < k; j++) c.quad(P(-W / 2 + j * sw, D, yF), scale(r, sw), slope, j % 2 ? trim : main);
    // The valance and both cheeks: a band of the main color, piped in the trim along its foot.
    c.quad(P(-W / 2, D, yF - V), scale(r, W), scale(Y, V), main);
    c.quad(P(-W / 2, D + 0.004, yF - V), scale(r, W), scale(Y, 0.04), trim);
    c.quad(P(-W / 2, D + 0.004, yF - 0.04), scale(r, W), scale(Y, 0.04), trim);
    for (const e of [1, -1]) {
      const a = e * W / 2, R = scale(n, -e * D);
      c.quad(P(a, e > 0 ? D : 0, yF - V), R, scale(Y, V), main);
      c.quad(add(P(a, e > 0 ? D : 0, yF - V), r, e * 0.004), R, scale(Y, 0.04), trim);
      c.tri(P(a, 0, yT), P(a, D, yF), P(a, 0, yF), scale(r, e), main);
    }
    // The head rail along the wall and the folding arms under the canvas.
    c.box(P(-W / 2 - 0.04, 0, yT - 0.1), scale(r, W + 0.08), scale(n, 0.12), scale(Y, 0.14), shade(main, 0.6));
    const arms = Math.max(2, Math.round(W / 2.4));
    for (let i = 0; i < arms; i++) {
      const a = -W / 2 + 0.25 + (i * (W - 0.5)) / (arms - 1);
      c.box(P(a - 0.025, 0.05, yT - 0.16), scale(r, 0.05), add(scale(n, D - 0.12), Y, yF - yT + 0.04), scale(Y, 0.05), STEEL);
    }

    // Piping along the slope's front edge and down its sides, so its outline holds from above.
    c.quad(P(-W / 2, D, yF + 0.006), scale(r, W), add(scale(n, -0.06), Y, (yT - yF) * 0.06 / D), trim);

    // The name: on the slope, the valance and both cheeks.
    const ink = light ? INK_DARK : '#ffffff';
    const plate = this.atlas.add(at.text, main, ink, trim), bare = this.atlas.add(at.text, null, ink, trim);
    const L = Math.hypot(D, yT - yF);
    this.printed.push({ plate, bare, put: (p, q) => {
      // On the slope: the plate's size along it, then on the ground plan (u2: its top's way).
      let h = 0.8 * L, w = h * p.aspect;
      if (w > 0.92 * W) { w = 0.92 * W; h = w / p.aspect; }
      const S = (a: number, o: number): V3 => P(a, o, yT - (yT - yF) * (o / D) + EPS);
      // Read from the road: the baseline along the awning's front edge, the letters' tops to the wall.
      const right2 = [dy, -dx], up2 = [-dx, -dy];
      const toA = (v: number[]) => v[0] * dy - v[1] * dx, toO = (v: number[]) => v[0] * dx + v[1] * dy;
      const hp = h * D / L;
      const ca = -toA(right2) * w / 2 - toA(up2) * hp / 2, co = D / 2 - toO(right2) * w / 2 - toO(up2) * hp / 2;
      const p0 = S(ca, co);
      const sub = (q: V3): V3 => [q[0] - p0[0], q[1] - p0[1], q[2] - p0[2]];
      this.names.quad(p0, sub(S(ca + toA(right2) * w, co + toO(right2) * w)), sub(S(ca + toA(up2) * hp, co + toO(up2) * hp)), p);
      // Valance: across the front.
      let vh = 0.9 * V, vw = vh * q.aspect;
      if (vw > 0.94 * W) { vw = 0.94 * W; vh = vw / q.aspect; }
      this.sides.quad(P(-vw / 2, D + EPS, yF - V / 2 - vh / 2), scale(r, vw), scale(Y, vh), q);
      // Cheeks: each read from its own side, so from the front of the shop toward the wall on the
      // right-hand cheek and from the wall out on the left.
      let ch = 0.9 * V, cw = ch * q.aspect;
      if (cw > 0.9 * D) { cw = 0.9 * D; ch = cw / q.aspect; }
      for (const e of [1, -1]) {
        this.sides.quad(P(e * (W / 2 + EPS), D / 2 + e * cw / 2, yF - V / 2 - ch / 2), scale(n, -e * cw), scale(Y, ch), q);
      }
    } });
  }

  build(scene: THREE.Scene): void {
    if (!this.printed.length) return;
    const tex = this.atlas.build();
    for (const { plate, bare, put } of this.printed) put(plate, bare);
    const body = new THREE.Mesh(this.canvas.build(), playerFade.wrap(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    body.castShadow = true;
    body.receiveShadow = true;
    this.nameMat = new THREE.MeshLambertMaterial({
      map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0, transparent: true, depthWrite: false, alphaTest: 0.02,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const mat = playerFade.wrap(this.nameMat);
    const names = new THREE.Mesh(this.names.build(), mat), sides = new THREE.Mesh(this.sides.build(), mat);
    names.receiveShadow = sides.receiveShadow = true;
    onEyeLevel((eyes) => { sides.visible = eyes; });
    for (const m of [body, names, sides]) {
      m.matrixAutoUpdate = false;
      scene.add(m);
      m.updateMatrixWorld(true);
      m.matrixWorldAutoUpdate = false;
    }
  }

  /** The names light up after dark (a backlit print), `lit` 0..1. */
  setLit(lit: number): void {
    if (this.nameMat) this.nameMat.emissiveIntensity = 0.55 * lit;
  }
}
