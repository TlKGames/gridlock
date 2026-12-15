// Tire tracks in lying snow. Every wheeled vehicle near the camera, yours and the traffic's, rolls a
// rut along each tire's own path into one ground-space texture: a 192 m square around the camera,
// addressed by world position modulo its size (a ring buffer: as the camera moves, only the strips
// it moves into are wiped). The ground's shader reads it (snowTrackLook.ts): a fresh rut is the snow
// pressed down; wear (how many wheels have been along there) turns the wheel paths of a busy
// street to slush, and the edges and lots nobody drives on stay white. While it snows the ruts fill
// back in (faster in a blizzard) and the slush more slowly; once it stops they stay as they are.
// No snow lying: nothing drawn, nothing read.
//   Cost: one instanced draw a frame for the wheels that moved (a few hundredths of a ms on the GPU
// with 200 vehicles about), a full-texture pass now and then to fill the ruts in, and one texture
// read in the ground's shader. Nothing at all with no snow.
import * as THREE from 'three';
import type { VehicleSpec } from '../../shared/packs';
import { marksSnow } from '../../shared/sim/kinds';
import { snowCover } from './seasonLook';
import { trackMap, trackWindow } from './snowTrackLook';
import type { VehicleView } from './vehicleMesh';
import { contactsOf } from './wheelContacts';

/** The buffer's size (m) and texels a side: 10.7 a meter, a tire's tread two or three across. */
const SIZE = 192, RES = 2048, TEXEL = SIZE / RES;
/** Wheel stamps a frame, at most (wheels moved, and their copies across the buffer's wrap). */
const MAX = 2048;
/** A wheel lays its next stretch of rut once it's this far (m) from the last; past JUMP it jumped. */
const STEP = 0.12, JUMP = 8;
/** One wheel over the snow wears it this much (a busy street's wheel paths go to slush). */
const WEAR = 0.07;
/** In a steady snow a rut fills in about this long (s; a blizzard about twice as fast); slush, WEAR_S. */
const FILL_S = 80, WEAR_S = 400;

const STAMP_VS = /* glsl */ `
  attribute vec4 seg;  // the stretch: from (xy) to (zw), in the buffer's texture space
  attribute vec3 prm;  // half the tread's width (texture space), the rut, the wear
  varying float vAcross;
  varying vec2 vMark;
  void main() {
    vec2 d = seg.zw - seg.xy;
    float l = length(d);
    vec2 t = l > 1e-7 ? d / l : vec2(1.0, 0.0);
    // (Wider than the tread: the slush spreads either side of the wheel path.)
    float w = prm.x * 1.9 + ${(1.5 / RES).toFixed(7)};
    vec2 p = mix(seg.xy, seg.zw, position.x) + vec2(-t.y, t.x) * position.y * w;
    vAcross = position.y * w / prm.x;
    vMark = prm.yz;
    gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
  }`;
const STAMP_FS = /* glsl */ `
  varying float vAcross;
  varying vec2 vMark;
  void main() {
    float a = abs(vAcross);
    gl_FragColor = vec4(vMark.x * (1.0 - smoothstep(0.85, 1.2, a)), 0.0, 0.0, vMark.y * (1.0 - smoothstep(0.5, 1.9, a)));
  }`;
const WIPE_VS = /* glsl */ `
  attribute vec4 rect;
  void main() { gl_Position = vec4(mix(rect.xy, rect.zw, position.xy) * 2.0 - 1.0, 0.0, 1.0); }`;
const FILL_FS = /* glsl */ `
  uniform vec2 uFill;
  void main() { gl_FragColor = vec4(uFill.x, 0.0, 0.0, uFill.y); }`;

/** A unit quad, x along 0..1 and y across -1..1 (the stamps), or 0..1 both ways (the wipes). */
function quad(y0: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, y0, 0, 1, y0, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** A stretch from t to t + d (texture space, give or take m) is drawn where it is, and again a
 *  whole buffer over wherever it crosses the wrap. */
const WRAP: number[][] = [[0], [0, 1], [0, -1], [0, 1, -1]];
const wraps = (t: number, d: number, m: number): number[] =>
  WRAP[(Math.min(t, t + d) - m < 0 ? 1 : 0) + (Math.max(t, t + d) + m > 1 ? 2 : 0)];

function pass(geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial, order: number): THREE.Mesh {
  mat.depthTest = false; mat.depthWrite = false;
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false; m.renderOrder = order; m.visible = false;
  return m;
}

export class SnowTracks {
  private target = new THREE.WebGLRenderTarget(RES, RES, {
    type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true,
  });
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera();
  /** This frame's stretches of rut, in the world: x0 z0 x1 z1 halfWidth. */
  private laid = new Float32Array(MAX * 5);
  private nLaid = 0;
  private seg = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private prm = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private rects = new THREE.InstancedBufferAttribute(new Float32Array(4 * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private stamps: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private wipes: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private fill: THREE.Mesh;
  private fillBy = new THREE.Vector2();
  /** Where each vehicle's wheels last laid a rut (world x z after one another). */
  private wheels = new Map<number, number[]>();
  /** The window's corner, in texels (null: nothing in the buffer yet). */
  private at: { i: number; j: number } | null = null;
  /** Fill-in owed but not yet done (it's done in whole 1/255 steps). */
  private owed = { rut: 0, wear: 0 };

  constructor() {
    trackMap.value = this.target.texture;
    trackWindow.value.set(0, 0, SIZE, 0);
    const stampGeo = quad(-1);
    stampGeo.setAttribute('seg', this.seg).setAttribute('prm', this.prm);
    // The rut: the deepest press wins (max); the wear adds up (alpha, added).
    this.stamps = pass(stampGeo, new THREE.ShaderMaterial({
      vertexShader: STAMP_VS, fragmentShader: STAMP_FS, blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation, blendEquationAlpha: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    }), 2) as THREE.Mesh<THREE.InstancedBufferGeometry>;
    const wipeGeo = quad(0);
    wipeGeo.setAttribute('rect', this.rects);
    this.wipes = pass(wipeGeo, new THREE.ShaderMaterial({
      vertexShader: WIPE_VS, fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }', blending: THREE.NoBlending,
    }), 0) as THREE.Mesh<THREE.InstancedBufferGeometry>;
    // The fill-in: every texel less a step (subtracted, so it stops at none).
    const full = new THREE.InstancedBufferGeometry();
    full.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    full.setIndex([0, 1, 2, 0, 2, 3]);
    full.setAttribute('rect', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 1, 1]), 4));
    this.fill = pass(full, new THREE.ShaderMaterial({
      vertexShader: WIPE_VS, fragmentShader: FILL_FS, uniforms: { uFill: { value: this.fillBy } },
      blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendEquationAlpha: THREE.ReverseSubtractEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    }), 1);
    this.scene.add(this.wipes, this.fill, this.stamps);
  }

  /** Compile all three passes on the caller's small linear target, even when
   *  the car hasn't yet moved far enough to expose an edge of the buffer. */
  prepare(renderer: THREE.WebGLRenderer): void {
    renderer.compile(this.scene, this.camera);
  }

  forget(id: number): void { this.wheels.delete(id); }

  /** One vehicle, every frame (render/worldView.ts): where it is (x, z on the ground), its heading
   *  and its trailer's, and whether its wheels are on the ground here (not up a viaduct or a ramp). */
  vehicle(id: number, type: number, spec: VehicleSpec, v: VehicleView, x: number, z: number, a: number, trailerA: number, grounded: boolean): void {
    if (snowCover.value <= 0 || !grounded || !marksSnow(spec)) { this.wheels.delete(id); return; }
    const { cab, trailer } = contactsOf(type, spec, v);
    const n = cab.length + (v.trailer ? trailer.length : 0);
    if (!n) return;
    let c = Math.cos(a), s = Math.sin(a);
    const was = this.wheels.get(id);
    // Parked, or hardly moved since the last stretch: nothing to lay (checked on its first wheel,
    // which moves when it turns on the spot too: no wheel's at the middle).
    const w0 = cab[0] ?? trailer[0];
    if (was && was.length === n * 2 && cab.length
      && (x + c * w0.x - s * w0.z - was[0]) ** 2 + (z + s * w0.x + c * w0.z - was[1]) ** 2 < STEP * STEP) return;
    const now: number[] = [];
    for (const w of cab) now.push(x + c * w.x - s * w.z, z + s * w.x + c * w.z);
    if (v.trailer) {
      // The trailer swings about its hitch.
      const hx = x + c * v.trailer.position.x, hz = z + s * v.trailer.position.x;
      c = Math.cos(trailerA); s = Math.sin(trailerA);
      for (const w of trailer) now.push(hx + c * w.x - s * w.z, hz + s * w.x + c * w.z);
    }
    if (!was || was.length !== now.length) { this.wheels.set(id, now); return; }
    const moved = Math.hypot(now[0] - was[0], now[1] - was[1]);
    if (moved < STEP && Math.hypot(now[now.length - 2] - was[now.length - 2], now[now.length - 1] - was[now.length - 1]) < STEP) return;
    this.wheels.set(id, now);
    if (moved > JUMP) return;
    for (let k = 0; k < n && this.nLaid < MAX; k++) {
      const o = this.nLaid++ * 5, w = k < cab.length ? cab[k] : trailer[k - cab.length];
      this.laid.set([was[k * 2], was[k * 2 + 1], now[k * 2], now[k * 2 + 1], w.hw], o);
    }
  }

  /** Once a frame, after the vehicles and before the scene's drawn: the window follows (cx, cz),
   *  the ruts fill in as it snows (`snow`, `storm`: render/weather.ts sky), and this frame's
   *  stretches go down. */
  draw(renderer: THREE.WebGLRenderer, cx: number, cz: number, dt: number, snow: number, storm: number): void {
    const laid = this.nLaid;
    this.nLaid = 0;
    let rects = 0;
    if (snowCover.value <= 0) {
      trackWindow.value.w = 0;
      if (!this.at) return;
      // The snow's gone: so are the tracks.
      this.at = null; this.wheels.clear();
      this.rects.array.set([0, 0, 1, 1]); rects = 1;
      this.render(renderer, rects, 0, 0);
      return;
    }
    // The window moves a whole texel at a time; the strips it moves into are wiped.
    const i = Math.floor((cx - SIZE / 2) / TEXEL), j = Math.floor((cz - SIZE / 2) / TEXEL);
    if (!this.at || Math.abs(i - this.at.i) >= RES || Math.abs(j - this.at.j) >= RES) {
      this.rects.array.set([0, 0, 1, 1]); rects = 1;
      this.owed.rut = this.owed.wear = 0;
    } else {
      rects = this.strips(this.at.i, i, true, rects);
      rects = this.strips(this.at.j, j, false, rects);
    }
    this.at = { i, j };
    const x0 = i * TEXEL, z0 = j * TEXEL;
    trackWindow.value.set(x0 + SIZE / 2, z0 + SIZE / 2, SIZE, 1);
    // Filling in while it snows, in whole steps (the buffer holds 1/255ths).
    if (snow > 0.05) {
      this.owed.rut += dt * snow * (1 + storm) / FILL_S;
      this.owed.wear += dt * snow * (1 + storm) / WEAR_S;
    }
    const rut = this.owed.rut >= 2 / 255 ? Math.floor(this.owed.rut * 255) / 255 : 0;
    const wear = this.owed.wear >= 1 / 255 ? Math.floor(this.owed.wear * 255) / 255 : 0;
    this.owed.rut -= rut; this.owed.wear -= wear;
    // This frame's stretches, in texture space; one near the wrap is laid on both sides of it.
    const seg = this.seg.array as Float32Array, prm = this.prm.array as Float32Array;
    let n = 0;
    for (let k = 0; k < laid; k++) {
      const o = k * 5, ax = this.laid[o], az = this.laid[o + 1], bx = this.laid[o + 2], bz = this.laid[o + 3];
      const m = this.laid[o + 4] + 0.5;
      if (Math.min(ax, bx) < x0 + m || Math.max(ax, bx) > x0 + SIZE - m || Math.min(az, bz) < z0 + m || Math.max(az, bz) > z0 + SIZE - m) continue;
      const u = ax / SIZE - Math.floor(ax / SIZE), v = az / SIZE - Math.floor(az / SIZE);
      const du = (bx - ax) / SIZE, dv = (bz - az) / SIZE, mu = m / SIZE;
      for (const su of wraps(u, du, mu)) {
        for (const sv of wraps(v, dv, mu)) {
          if (n >= MAX) break;
          seg.set([u + su, v + sv, u + su + du, v + sv + dv], n * 4);
          prm.set([this.laid[o + 4] / SIZE, 1, WEAR], n * 3);
          n++;
        }
      }
    }
    if (rects || rut || wear || n) this.render(renderer, rects, n, rut, wear);
  }

  /** Wipes the texels moved into along one axis (the window's corner from `was` to `now` texels). */
  private strips(was: number, now: number, alongX: boolean, rects: number): number {
    if (was === now) return rects;
    const lo = Math.min(was, now), hi = Math.max(was, now);
    const a = ((lo % RES) + RES) % RES, b = a + (hi - lo);
    const put = (p: number, q: number) => {
      this.rects.array.set(alongX ? [p / RES, 0, q / RES, 1] : [0, p / RES, 1, q / RES], rects++ * 4);
    };
    if (b <= RES) put(a, b);
    else { put(a, RES); put(0, b - RES); }
    return rects;
  }

  private render(renderer: THREE.WebGLRenderer, rects: number, stamps: number, rut: number, wear = 0): void {
    this.wipes.visible = rects > 0; this.wipes.geometry.instanceCount = rects;
    this.rects.needsUpdate = rects > 0;
    this.fill.visible = rut > 0 || wear > 0; this.fillBy.set(rut, wear);
    this.stamps.visible = stamps > 0; this.stamps.geometry.instanceCount = stamps;
    if (stamps) {
      this.seg.clearUpdateRanges(); this.seg.addUpdateRange(0, stamps * 4); this.seg.needsUpdate = true;
      this.prm.clearUpdateRanges(); this.prm.addUpdateRange(0, stamps * 3); this.prm.needsUpdate = true;
    }
    // Seen at a slant from the street: sharp down the road.
    this.target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
  }

  dispose(): void {
    this.target.dispose();
    for (const m of [this.stamps, this.wipes, this.fill]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    if (trackMap.value === this.target.texture) { trackMap.value = null; trackWindow.value.w = 0; }
  }
}
