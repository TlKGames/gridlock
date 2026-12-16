// Traffic-light heads, drawn live (packs streetProps `head`): a three-section head over each lane
// coming up to the junction, hung under the mast arm, and one on a bracket on the side of the post,
// all facing that traffic. The lenses face the driver (first person, chase view); the lit section's
// visor carries its color on its top, so the overhead camera reads the light too. A knocked-over
// post's heads go with it (the post and arm fall: render/breakables.ts). They are drawn in the
// post's map tile (render/tileBatches.ts), so they go with its other props when far off.
import * as THREE from 'three';
import { STREET_PROPS } from '../../shared/packs';
import type { SignalHeadSpec } from '../../shared/packs/types';
import type { Breakables } from '../../shared/world/breakables';
import type { RoadNode } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { CYCLE, lightState } from '../../shared/world/traffic';
import { atEyeLevel } from './eyeLevel';
import { byTile } from './instancing';
import { pedPushButtonTexture, pedSignalAtlas } from './pedSignalArt';
import { signalHalo } from './signalHalo';
import { bothSides, type BatchSlot, type TileBatches } from './tileBatches';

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

/** Current LED atlas tile (0=WALK, 1=HAND, 2..6=HAND+5..1, 7..11=OFF+5..1) for a signal's crosswalk. */
function pedTile(node: RoadNode, axis: 'h' | 'v', t: number): number {
  const phase = (t + node.id * 3.7) % CYCLE;
  const [start, end] = axis === 'h' ? [0, 9.5] : [11, 20.5];
  const greenEnd = end - 2;
  if (phase < start || phase >= greenEnd) return 1;
  const rem = greenEnd - phase;
  if (rem > 5) return 0;
  const sec = Math.max(1, Math.min(5, Math.ceil(rem)));
  return (rem - Math.floor(rem) >= 0.45 ? 2 : 7) + (5 - sec);
}

function pedScreenMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  mat.customProgramCacheKey = () => 'ped-led-atlas';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aUvRect;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = uv * aUvRect.zw + aUvRect.xy;\n#endif');
  };
  return mat;
}

interface PedHandle { mesh: THREE.InstancedMesh; attr: THREE.InstancedBufferAttribute; idx: number; matrix: THREE.Matrix4 }

export class SignalHeads {
  readonly signals: Signal[] = [];
  private spec: SignalHeadSpec | undefined;
  private lit: THREE.Color[] = []; private dark: THREE.Color[] = []; private capOff = new THREE.Color();
  private halo?: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private phases?: THREE.InstancedBufferAttribute;
  private firstHead: number[] = [];
  private shown: number[] = [];
  private pedShown: number[] = [];
  private pedHandles: (PedHandle | undefined)[] = [];
  private pedAtlas = pedSignalAtlas();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  /** Each signal's parts, and the caps and lenses of its heads' sections (three a head, in order). */
  private parts: BatchSlot[][] = [];
  private caps: BatchSlot[][] = [];
  private lenses: BatchSlot[][] = [];

  /** Asks `batches` for its heads' places, and places them once it's built. */
  constructor(scene: THREE.Scene, posts: Breakables['signals'], batches: TileBatches) {
    const prop = STREET_PROPS.find((p) => p.along === 'signal' && p.head);
    this.spec = prop?.head;
    if (!prop || !this.spec) return;
    let headCount = 0;
    const sp = this.spec, armY = prop.parts.find((p) => p.span === 'arm')?.y ?? 6;
    const L = sp.lens, H = 3 * L * SEC, D = L * 0.85, r = L / 2 + 0.025;
    // The visor: a cap over the top and down the sides, open underneath; its top strip, a hair
    // outside it, carries the lit color up to the overhead camera.
    const shell = (rad: number, arc: number) => new THREE.CylinderGeometry(rad, rad, VISOR, 14, 1, true, Math.PI - arc / 2, arc)
      .rotateX(Math.PI / 2).translate(0, 0, D / 2 + VISOR / 2);
    const box = new THREE.BoxGeometry(1, 1, 1), visor = bothSides(shell(r, (4 * Math.PI) / 3));
    const cap = shell(r + 0.006, (5 * Math.PI) / 9), lens = new THREE.CircleGeometry(L / 2, 20);
    this.lit = sp.lit.map((c) => new THREE.Color(c));
    this.dark = sp.dark.map((c) => new THREE.Color(c));
    this.capOff.set(sp.housing);
    const color = { housing: new THREE.Color(sp.housing), plate: new THREE.Color(sp.backplate), border: new THREE.Color(sp.border), steel: new THREE.Color('#3b3f44') };
    const W = L * 1.4, PW = W + 0.28, PH = H + 0.28, B = 0.07;
    const plaqueGeo = new THREE.PlaneGeometry(0.165, 0.3).rotateY(-Math.PI / 2).translate(-0.203, 1.395, 0);
    const plaqueMat = new THREE.MeshStandardMaterial({ map: pedPushButtonTexture(), roughness: 0.42, metalness: 0.08 });
    const pedTodo: { k: number; x: number; y: number; m: THREE.Matrix4 }[] = [];
    const todo: { slot: BatchSlot; m: THREE.Matrix4; c: THREE.Color }[] = [];
    const base = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const s of posts) {
      const fx = -s.ry, fy = s.rx, ox = -s.rx, oy = -s.ry, g = groundAt(s.x, s.y), k = this.signals.length;
      // Over each lane, its top just under the arm; then on the post's road side, a step ahead of it.
      const heads: Head[] = s.lanes.map((d) => ({ x: s.x + ox * d, y: s.y + oy * d, z: g + armY - 0.15 - H / 2, fx, fy, g }));
      heads.push({ x: s.x + ox * POST + fx * 0.2, y: s.y + oy * POST + fy * 0.2, z: g + sp.poleY, fx, fy, g });
      this.signals.push({ node: s.node, axis: s.axis, heads });
      const parts: BatchSlot[] = [], caps: BatchSlot[] = [], lenses: BatchSlot[] = [];
      // Readable MUTCD R10-3e push-button sign plaque + live LED countdown display anchored to the pole.
      const poleMat = new THREE.Matrix4().compose(v.set(s.x, g, s.y), q.setFromAxisAngle(up, Math.atan2(-oy, ox)), sc.set(1, 1, 1));
      const plaqueSlot = batches.add(s.x, s.y, 'solid', plaqueGeo, plaqueMat);
      parts.push(plaqueSlot);
      todo.push({ slot: plaqueSlot, m: poleMat.clone(), c: new THREE.Color(1, 1, 1) });
      pedTodo.push({ k, x: s.x, y: s.y, m: poleMat.clone() });
      // In the post's tile, all of them.
      const put = (look: 'solid' | 'glow', geo: THREE.BufferGeometry, c: THREE.Color, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
        const slot = batches.add(s.x, s.y, look, geo);
        parts.push(slot);
        todo.push({ slot, c, m: new THREE.Matrix4().compose(v.set(x, y, z), q.identity(), sc.set(sx, sy, sz)).premultiply(base) });
        return slot;
      };
      this.firstHead[k] = headCount;
      headCount += heads.length;
      heads.forEach((hd, j) => {
        base.compose(v.set(hd.x, hd.z, hd.y), q.setFromAxisAngle(up, Math.atan2(hd.fx, hd.fy)), sc.set(1, 1, 1));
        put('solid', box, color.housing, 0, 0, 0, W, H, D);
        // Modular 3-section signal caps & horizontal divider ribs so each lens module reads distinctly.
        put('solid', box, color.plate, 0, H / 2 + 0.014, 0, W + 0.04, 0.03, D + 0.028);
        put('solid', box, color.plate, 0, -H / 2 - 0.014, 0, W + 0.04, 0.03, D + 0.028);
        for (const dy of [L * SEC * 0.5, -L * SEC * 0.5]) put('solid', box, color.plate, 0, dy, 0.008, W + 0.024, 0.024, D + 0.02);
        // Backplate: black behind, the reflective yellow border, black again inside it.
        put('solid', box, color.plate, 0, 0, -D / 2 - 0.022, PW, PH, 0.02);
        put('solid', box, color.border, 0, 0, -D / 2 - 0.008, PW - 0.004, PH - 0.004, 0.01);
        put('solid', box, color.plate, 0, 0, -D / 2 - 0.002, PW - 2 * B, PH - 2 * B, 0.01);
        if (j < heads.length - 1) {
          // Hung from the tapered mast arm: top clevis knuckle, vertical hanger stem, and saddle clamp.
          const arm = hd.g + armY - hd.z, top = arm - 0.02;
          put('solid', box, color.steel, 0, H / 2 + 0.045, 0, 0.14, 0.05, 0.14);
          put('solid', box, color.steel, 0, (H / 2 + top) / 2, 0, 0.075, top - H / 2, 0.075);
          put('solid', box, color.steel, 0, arm + 0.085, 0, 0.13, 0.25, 0.23);
        } else {
          // On the side of the post: twin truss arms + pole wrap collars clamping onto the vertical mast.
          const side = postSide(hd, heads[0]);
          for (const yy of [H / 3, -H / 3]) {
            put('solid', box, color.steel, side * POST / 2, yy, -0.2, POST, 0.062, 0.062);
            put('solid', box, color.steel, side * POST, yy, -0.2, 0.28, 0.085, 0.28);
          }
        }
        for (let i = 0; i < 3; i++) {
          const y = L * SEC * (1 - i);
          put('solid', visor, color.housing, 0, y, 0);
          caps.push(put('glow', cap, this.capOff, 0, y, 0));
          lenses.push(put('glow', lens, this.dark[i], 0, y, D / 2 + 0.006));
        }
      });
      this.parts[k] = parts; this.caps[k] = caps; this.lenses[k] = lenses;
    }
    const quad = new THREE.PlaneGeometry(1, 1);
    this.phases = new THREE.InstancedBufferAttribute(new Int8Array(headCount).fill(-1), 1).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('phase', this.phases);
    const halo = this.halo = new THREE.InstancedMesh(quad, signalHalo(scene, this.lit, L * SEC), headCount);
    const offset = D / 2 + VISOR;
    this.signals.forEach((s, k) => s.heads.forEach((hd, j) => {
      base.makeRotationY(Math.atan2(hd.fx, hd.fy)).setPosition(hd.x + hd.fx * offset, hd.z, hd.y + hd.fy * offset);
      halo.setMatrixAt(this.firstHead[k] + j, base);
    }));
    halo.visible = false;
    halo.frustumCulled = false;
    scene.add(halo);
    this.shown = this.signals.map(() => -1);
    this.pedShown = this.signals.map(() => -1);
    // Live LED countdown pedestrian displays (1 instanced draw call per tile, synced to lightState).
    const screenGeo = new THREE.PlaneGeometry(0.43, 0.31).rotateY(Math.PI).translate(-0.25, 2.58, -0.283);
    const screenMat = pedScreenMaterial(this.pedAtlas.texture);
    for (const group of byTile(pedTodo, (p) => [p.x, p.y]).values()) {
      const gScr = screenGeo.clone(), uvRects = new Float32Array(group.length * 4);
      const attr = new THREE.InstancedBufferAttribute(uvRects, 4);
      gScr.setAttribute('aUvRect', attr);
      const mesh = new THREE.InstancedMesh(gScr, screenMat, group.length);
      group.forEach((p, idx) => {
        mesh.setMatrixAt(idx, p.m);
        uvRects.set(this.pedAtlas.uvOf(1), idx * 4);
        this.pedHandles[p.k] = { mesh, attr, idx, matrix: p.m };
      });
      mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.computeBoundingSphere(); mesh.matrixAutoUpdate = false;
      scene.add(mesh);
    }
    batches.afterBuild(() => { for (const t of todo) { t.slot.setMatrix(t.m); t.slot.setColor(t.c); } });
  }

  private setPhase(k: number, state: number): void {
    const phases = this.phases!;
    const start = this.firstHead[k];
    phases.array.fill(state, start, start + this.signals[k].heads.length);
    phases.needsUpdate = true;
  }

  /** Lights each head's lens + live pedestrian countdown display for the time; returns lit lenses in `view`. */
  update(serverSeconds: number, view: View, gloom: number, night: number): SignalGlow[] {
    const out: SignalGlow[] = [];
    if (!this.spec || !this.halo) return out;
    const eyes = atEyeLevel();
    this.halo.visible = eyes;
    this.halo.material.uniforms.gloom.value = gloom;
    this.halo.material.uniforms.night.value = night;
    const sec = this.spec.lens * SEC, D = this.spec.lens * 0.85;
    this.signals.forEach((s, k) => {
      const st = lightState(s.node, s.axis, serverSeconds);
      if (st !== this.shown[k]) {
        this.shown[k] = st;
        if (!s.down) this.setPhase(k, st);
        this.lenses[k].forEach((l, n) => l.setColor(n % 3 === st ? this.lit[st] : this.dark[n % 3]));
        this.caps[k].forEach((c, n) => c.setColor(n % 3 === st ? this.lit[st] : this.capOff));
      }
      // Update live Walk / Flashing Hand + 5..1 countdown display when tile changes.
      const pt = pedTile(s.node, s.axis, serverSeconds);
      if (pt !== this.pedShown[k]) {
        this.pedShown[k] = pt;
        const h = this.pedHandles[k];
        if (h) {
          const uv = this.pedAtlas.uvOf(pt);
          h.attr.setXYZW(h.idx, uv[0], uv[1], uv[2], uv[3]);
          h.attr.needsUpdate = true;
        }
      }
      // Down, or its tile too far off to draw.
      // The street view's camera-facing halos have their own batch. Overhead keeps the flat glows.
      if (eyes || s.down || !this.lenses[k][0]?.drawn) return;
      for (const hd of s.heads) if (hd.x >= view.x0 && hd.x <= view.x1 && hd.y >= view.y0 && hd.y <= view.y1) out.push({ x: hd.x + hd.fx * (D / 2 + 0.12), y: hd.y + hd.fy * (D / 2 + 0.12), z: hd.z + sec * (1 - st), state: st });
    });
    return out;
  }

  /** A traffic light knocked over (or stood up again): its heads & pedestrian display go (or come back). */
  setDown(k: number, down: boolean): void {
    const s = this.signals[k];
    if (!s || !!s.down === down) return;
    s.down = down;
    this.setPhase(k, down ? -1 : this.shown[k]);
    for (const p of this.parts[k]) p.setVisible(!down);
    const h = this.pedHandles[k];
    if (h) { h.mesh.setMatrixAt(h.idx, down ? this.zero : h.matrix); h.mesh.instanceMatrix.needsUpdate = true; }
  }
}

/** Which way the post is from its side head `hd`, along the head's own x (+1 or -1): the arm heads
 *  (`arm`, the first) are out over the road from the post, the post the other way. */
function postSide(hd: Head, arm: Head): number {
  const dx = arm.x - hd.x, dy = arm.y - hd.y;
  const yaw = Math.atan2(hd.fx, hd.fy);
  return dx * Math.cos(yaw) - dy * Math.sin(yaw) > 0 ? -1 : 1;
}
