// You through whatever is over you: after the frame, your ped (or the car you drive) is drawn again
// as a flat pale shape only where something nearer the camera covers it. A stencil pre-pass marks
// where you're already seen, so your shoulders don't show your own legs through them.
import * as THREE from 'three';

const LAYER = 5;
const PASSES = ['seen', 'shape'] as const;

class Xray {
  private cur: THREE.Object3D | null = null;
  private next: THREE.Object3D | null = null;
  /** What the two passes draw: just the subject, held here without leaving its place in the world
   *  (its matrices are this frame's already). Rendering the whole scene again for one ped walked
   *  every object in the city twice a frame, several ms each. */
  private stage = new THREE.Scene();
  /** Marks where you're in plain view (stencil 1); draws nothing. */
  private seen = new THREE.MeshBasicMaterial({
    colorWrite: false, depthWrite: false, depthFunc: THREE.LessEqualDepth,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });
  /** Behind something, and not where you're already seen. */
  private shape = new THREE.MeshBasicMaterial({
    color: '#f4e9cf', transparent: true, opacity: 0.5, fog: false, depthWrite: false, depthFunc: THREE.GreaterDepth,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilFail: THREE.KeepStencilOp,
  });

  /** A pass's material for one part. Turning wheels (wheelSpin.ts spinMesh) get a turned copy of
   *  their own: drawn unturned, the copy sat half behind the real wheel and striped it pale. */
  private passFor(p: THREE.Mesh, pass: 'seen' | 'shape'): THREE.Material {
    const turned = p.userData.turned as (<M extends THREE.Material>(m: M) => M) | undefined;
    if (!turned) return this[pass];
    const own = (p.userData.xray ??= {}) as Record<string, THREE.Material>;
    return (own[pass] ??= turned(this[pass]));
  }

  /** Match the isolated, unlit pass used for the vehicle outline. */
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera, wheels: THREE.Mesh): void {
    const samples = new THREE.Scene();
    for (const pass of PASSES) {
      samples.add(new THREE.Mesh(wheels.geometry, this.passFor(wheels, pass)));
    }
    renderer.compile(samples, camera);
  }

  /** This frame's subject: your ped on foot, or what you drive (worldView.ts). */
  mark(o: THREE.Object3D): void { this.next = o; }

  /** A subject leaving the world (worldView.ts dropVehicle): frees its wheels' turned copies. */
  forget(o: THREE.Object3D): void {
    o.traverse((p) => {
      const own = p.userData.xray as Record<string, THREE.Material> | undefined;
      if (!own) return;
      for (const m of Object.values(own)) m.dispose();
      delete p.userData.xray;
    });
    if (this.cur === o) this.cur = null;
  }

  /** This frame's solid parts and their own materials: reused, so a frame allocates no arrays. */
  private parts: THREE.Mesh[] = [];
  private own: (THREE.Material | THREE.Material[])[] = [];

  constructor() {
    this.stage.matrixWorldAutoUpdate = false;
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const o = this.next;
    this.next = null;
    if (o !== this.cur) {
      this.cur?.traverse((p) => p.layers.disable(LAYER));
      this.cur = o;
    }
    if (!o || !o.parent || !o.visible) return;
    // Include the car’s depth-writing glass so its own windows mask the outline behind them.
    const { parts, own } = this;
    o.traverse((p) => { if (solid(p)) { p.layers.enable(LAYER); parts.push(p as THREE.Mesh); own.push((p as THREE.Mesh).material); } });
    const { autoClear } = renderer, shadows = renderer.shadowMap.autoUpdate, mask = camera.layers.mask;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    camera.layers.set(LAYER);
    // Held, not added: add() would take it out of the world.
    this.stage.children.push(o);
    for (const pass of PASSES) {
      for (const p of parts) p.material = this.passFor(p, pass);
      renderer.render(this.stage, camera);
    }
    for (let i = 0; i < parts.length; i++) parts[i].material = own[i];
    parts.length = own.length = 0; // emptied each frame: holds nothing of a car once it's gone
    this.stage.children.length = 0;
    camera.layers.mask = mask;
    renderer.shadowMap.autoUpdate = shadows;
    renderer.autoClear = autoClear;
  }
}

const solid = (p: THREE.Object3D): boolean => {
  if (!(p as THREE.Mesh).isMesh) return false;
  const m = (p as THREE.Mesh).material;
  if (Array.isArray(m)) return m.every(mat => !mat.transparent);
  return !m.transparent || (m.depthWrite && (p as THREE.Mesh).geometry.userData.panes !== undefined);
};

export const xray = new Xray();
