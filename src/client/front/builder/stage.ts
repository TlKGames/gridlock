// The builder's stage: the character full size beside the menu, lit like a studio (warm key, cool
// rim, a shadow at their feet) over the blurred city. The camera eases between the whole figure
// and the part being chosen (head, chest, legs, feet). Turn them by dragging, with the right
// stick, or Q / E; the wheel or the left / right triggers move in and out.
import * as THREE from 'three';
import { menuFrameDue } from '../../render/menuFrames';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GAITS, type GaitKey } from '../../../shared/packs/gaits';
import { footPace } from '../../../shared/sim/physics';
import { type CharLook, PEDS, PLAYER_ARCHETYPE } from '../../../shared/packs';
import { HEIGHTS } from '../../../shared/packs/wardrobe';
import { Pad } from '../../game/gamepad';
import { animatePed, makePed, PED_S, type PedView } from '../../render/pedMesh';
import { Idler } from './idle';

export type View = 'full' | 'head' | 'torso' | 'legs' | 'feet' | 'bust' | 'stand';
/** Where the camera looks (height, m) and how far back it stands, for each part. Bust: the title
 *  screen's portrait, from mid-stomach up; stand: head to toe beside the other menus, further off
 *  than the builder's and standing a little high, their feet clear of the character card below. */
const VIEWS: Record<View, { y: number; dist: number }> = {
  full: { y: 0.96, dist: 5.4 }, head: { y: 1.68, dist: 2.3 }, torso: { y: 1.28, dist: 3.9 }, legs: { y: 0.62, dist: 4.6 }, feet: { y: 0.3, dist: 3.4 },
  bust: { y: 1.7, dist: 3.2 }, stand: { y: 0.8, dist: 7.2 },
};
/** The builder's three-quarter turn toward you, before you turn them. */
const FACING = -0.6;

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private r: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  private ped: PedView | null = null;
  private height = 1;
  private view: View = 'full';
  private at = { ...VIEWS.full };
  private yaw = 0;
  private zoom = 1;
  private pad = new Pad();
  private keys = new Set<string>();
  private raf = 0;
  private last = performance.now();
  private painted = false;
  private t = 0;
  private drag: number | null = null;
  private facing: number;
  /** The turn and the shift across the window as they are, easing onto `facing` and the anchor's. */
  private face: number;
  private shift: number | null = null;

  private anchor?: (w: number, h: number) => number;
  private idler: Idler | null;

  /** `view`: where the camera starts; `facing`: the figure's turn toward you (0 faces you);
   *  `anchor`: where across the window (px) the figure stands, instead of between the menu and panel;
   *  `idle`: they pass the time (a cigarette, a scratch, their watch: idle.ts). */
  constructor(parent: HTMLElement, before: Element | null, opts: { view?: View; facing?: number; anchor?: (w: number, h: number) => number; idle?: boolean } = {}) {
    this.view = opts.view ?? 'full';
    this.at = { ...VIEWS[this.view] };
    this.face = this.facing = opts.facing ?? FACING;
    this.anchor = opts.anchor;
    this.idler = opts.idle ? new Idler() : null;
    this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.r.toneMapping = THREE.ACESFilmicToneMapping;
    this.r.shadowMap.enabled = true;
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = this.r.domElement;
    this.canvas.className = 'fr-stage';
    parent.insertBefore(this.canvas, before);
    const key = new THREE.DirectionalLight('#fff0dc', 2.6);
    key.position.set(3.2, 4.2, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2.5, bottom: -0.5, near: 0.5, far: 12 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.025;
    const rim = new THREE.DirectionalLight('#9cbcff', 2.2);
    rim.position.set(-3, 2.6, -2.2);
    this.scene.add(key, rim, new THREE.HemisphereLight('#dfe6f0', '#30281f', 0.7));
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    this.raf = requestAnimationFrame(this.frame);
  }

  show(look: CharLook): void {
    this.ped?.dispose();
    const v = this.ped = makePed(0, PLAYER_ARCHETYPE, null, look, { head: !!this.idler });
    v.root.scale.setScalar(1 / PED_S);
    v.root.traverse((o) => { o.castShadow = true; });
    this.scene.add(v.root);
    this.height = HEIGHTS[look.height]?.scale ?? 1;
    this.idler?.attach(v);
  }

  private motion?: { key: GaitKey; sprint: boolean };
  focus(view: View): void { this.motion = undefined; this.view = view; }
  previewGait(key: GaitKey, sprint: boolean): void {
    this.view = 'full';
    this.motion = { key, sprint };
  }

  /** A new framing (the title screen's portrait, or standing beside a menu): the camera, the turn
   *  and where they stand all ease over to it. */
  pose(view: View, anchor: (w: number, h: number) => number, facing: number): void {
    this.view = view;
    this.anchor = anchor;
    this.facing = facing;
  }

  /** Behind a cell's bars (a character doing Jail Time), their arms out through them, or not. */
  bars(on: boolean): void {
    if (on && !this.grille) {
      // Only the steel bars reflect the studio. Skin and clothing use Lambert lighting.
      const room = new RoomEnvironment(), pm = new THREE.PMREMGenerator(this.r);
      this.environment = pm.fromScene(room, 0.04);
      this.scene.environment = this.environment.texture;
      this.scene.environmentIntensity = 0.35;
      room.dispose(); pm.dispose();
      this.scene.add(this.grille = grille());
    }
    if (this.grille) this.grille.visible = on;
    if (this.idler) this.idler.behindBars = on;
  }
  private grille: THREE.Group | null = null;
  private environment?: THREE.WebGLRenderTarget;

  /** Stops drawing and hides (another screen is over it), or carries on. */
  pause(on: boolean): void {
    if (on === this.paused) return;
    this.paused = on;
    this.canvas.hidden = on;
    cancelAnimationFrame(this.raf);
    if (!on) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }
  }
  private paused = false;

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    this.idler?.clear();
    this.ped?.dispose();
    this.environment?.dispose();
    this.r.dispose();
    this.r.forceContextLoss();
    this.canvas.remove();
  }

  private frame = (now: number): void => {
    // Warm this figure once behind the splash. Leave the GPU free for the first
    // city draw, then animate both together while the opening checks their frame pacing.
    if ((this.painted && this.canvas.parentElement?.classList.contains('fr-warming')) ||
        (this.idler && !menuFrameDue(now, this.last))) {
      this.raf = requestAnimationFrame(this.frame);
      return;
    }
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    this.pad.poll();
    const turn = (this.keys.has('e') ? 1 : 0) - (this.keys.has('q') ? 1 : 0) + (this.pad.connected ? this.pad.rx : 0);
    this.yaw += turn * dt * 2.6;
    if (this.pad.connected) this.zoom = clamp(this.zoom + (this.pad.lt - this.pad.rt) * dt * 0.9, 0.6, 1.5);
    // Ease the camera onto the part in view.
    const want = VIEWS[this.view], k = 1 - Math.exp(-dt * 5);
    this.at.y += (want.y * this.height - this.at.y) * k;
    // A side-on sprint reaches past the standing silhouette. Leave room
    // between the two desktop panels even on narrow, tall windows.
    const w = window.innerWidth, h = window.innerHeight;
    const gap = w - 140 - Math.min(470, .42 * w) - Math.min(320, .24 * w);
    const distance = this.motion ? Math.max(6.2, w > 1100 ? 3.8 * h / gap : 0) * this.height : want.dist;
    this.at.dist += (distance * this.zoom - this.at.dist) * k;
    this.face += (this.facing - this.face) * k;
    this.layout(k);
    // The floor is the only shadow receiver. A bust portrait never sees it.
    this.r.shadowMap.enabled = this.at.y < this.at.dist * 0.35;
    this.cam.position.set(this.at.dist, this.at.y + this.at.dist * 0.07, 0);
    this.cam.lookAt(0, this.at.y, 0);
    const v = this.ped;
    if (v) {
      if (this.motion) {
        const speed = footPace(PEDS[PLAYER_ARCHETYPE].runSpeed, this.motion.sprint, false);
        animatePed(v, dt, speed, false, false, false, false, false, null, false, GAITS[this.motion.key]);
      } else {
        animatePed(v, dt, 0, false, false, false, false);
        // Standing easy: a breath, a slow shift of weight.
        v.body.position.y += Math.sin(this.t * 1.7) * 0.006;
        v.body.rotation.x = Math.sin(this.t * 0.6) * 0.012;
        v.armL.rotation.x = -0.06 - Math.sin(this.t * 1.7) * 0.015; v.armR.rotation.x = 0.06 + Math.sin(this.t * 1.7) * 0.015;
      }
      v.root.rotation.y = this.face + this.yaw;
      if (this.grille) this.grille.rotation.y = v.root.rotation.y; // the cell turns with them
      this.idler?.update(dt);
    }
    this.r.render(this.scene, this.cam);
    this.painted = true;
    this.raf = requestAnimationFrame(this.frame);
  };

  /** Fills the window, the figure standing right of center (clear of the menu) on a wide screen. */
  private layout(k: number): void {
    const w = window.innerWidth, h = window.innerHeight;
    const c = this.r.domElement;
    // Reserve a separate pane whenever the figure would sit under the controls.
    // Match the compact credit and builder breakpoints in front.css.
    if (!this.idler && w <= 1100) {
      const stacked = w <= 760 && w <= h;
      const width = stacked ? w : Math.floor(w * 0.4);
      const height = stacked ? h * 0.34 : Math.min(w > 760 ? h * 0.57 : h - 24, width * 1.35);
      return this.pane(w - width, stacked ? 80 : w > 760 ? 8 : (h - height) / 2, width, height);
    }
    if (this.view === 'bust' && w <= 940 + 0.62 * h) {
      const gap = w - 32 - Math.min(356, w * 0.4) - 64 - Math.min(470, w * 0.42);
      if (w <= 760 || gap < 160) {
        // A miniature beside the wordmark leaves the navigation and record clear.
        const size = h <= 540 ? 60 : w <= 760 ? 88 : 116;
        return this.pane(w <= 760 ? w - size - 8 : w * 0.60 - size, 8, size, size);
      }
      const height = Math.min(h * 0.78, gap * 1.5);
      return this.pane(w - 32 - Math.min(356, w * 0.4) - gap, h - height, gap, height);
    }
    c.style.top = '';
    this.cam.aspect = w / h;
    // Centered between the menu column and the panel on the right (front.css sizes both).
    const colRight = 84 + Math.min(470, 0.42 * w), panelLeft = w - 56 - Math.min(320, 0.24 * w);
    const want = w <= 760 ? 0 : (this.anchor ? this.anchor(w, h) : (colRight + panelLeft) / 2) - w / 2;
    const shift = this.shift = this.shift === null ? want : this.shift + (want - this.shift) * k;
    // Render only the portrait's strip. Keep the full-window projection and screen
    // anchor so zoom, dragging and the transition into the builder keep their framing.
    const width = this.idler ? Math.min(w, Math.ceil(h * 1.5 / this.zoom)) : w;
    const left = Math.round((w - width) / 2 + shift);
    const ratio = this.r.getPixelRatio();
    if (c.width !== Math.floor(width * ratio) || c.height !== Math.floor(h * ratio)) this.r.setSize(width, h);
    c.style.left = `${this.idler ? left : 0}px`;
    this.cam.setViewOffset(w, h, (this.idler ? left : 0) - shift, 0, width, h);
  }

  private pane(x: number, y: number, w: number, h: number): void {
    const c = this.canvas, ratio = this.r.getPixelRatio();
    w = Math.round(w);
    h = Math.round(h);
    if (c.width !== Math.floor(w * ratio) || c.height !== Math.floor(h * ratio)) this.r.setSize(w, h);
    c.style.left = `${Math.round(x)}px`;
    c.style.top = `${Math.round(y)}px`;
    this.cam.setViewOffset(w, h, 0, 0, w, h);
    this.shift = null;
  }

  private onDown = (e: PointerEvent) => { if (e.button === 0) { this.drag = e.clientX; this.canvas.classList.add('turning'); } };
  private onMove = (e: PointerEvent) => { if (this.drag !== null) { this.yaw += (e.clientX - this.drag) * 0.011; this.drag = e.clientX; } };
  private onUp = () => { this.drag = null; this.canvas.classList.remove('turning'); };
  private onWheel = (e: WheelEvent) => { this.zoom = clamp(this.zoom * (e.deltaY > 0 ? 1.08 : 1 / 1.08), 0.6, 1.5); };
  private onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const k = e.key.toLowerCase();
    if (k !== 'q' && k !== 'e') return;
    if (e.type === 'keydown') this.keys.add(k); else this.keys.delete(k);
  };
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** A cell front just in front of the figure (their forward is +x): painted steel rods 15 cm apart,
 *  set so the face and both forearms fall between them, held by flat bands low, at elbow height
 *  (the forearms hang over it: idle.ts BARS_R) and high. Meters. */
function grille(): THREE.Group {
  // The door's width (half): framing the figure, clear of the menu; a square post at each side.
  const g = new THREE.Group(), X = 0.27, W = 0.72, H = 2.7;
  const steel = new THREE.MeshStandardMaterial({ color: '#4b5058', metalness: 0.65, roughness: 0.42 });
  const rod = new THREE.CylinderGeometry(0.013, 0.013, H, 10);
  for (let z = 0.075; z < W; z += 0.15) for (const s of [1, -1]) {
    const m = new THREE.Mesh(rod, steel);
    m.position.set(X, H / 2, z * s);
    m.castShadow = true;
    g.add(m);
  }
  const post = new THREE.BoxGeometry(0.06, H, 0.06);
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(post, steel);
    m.position.set(X, H / 2, W * s);
    m.castShadow = true;
    g.add(m);
  }
  const band = new THREE.BoxGeometry(0.03, 0.06, W * 2);
  for (const y of [0.14, 1.26, 2.45]) {
    const m = new THREE.Mesh(band, steel);
    m.position.set(X, y, 0);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}
