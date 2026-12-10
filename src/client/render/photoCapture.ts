// Small, off-screen Sellow photo capture. The scene renders in linear light; OutputPass
// applies the same ACES tone mapping and sRGB conversion as the visible game canvas.
// Neither the player's canvas size nor its framebuffer is changed by the fast path.
import * as THREE from 'three';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Stage } from './scene';
import { PHOTO_W, PHOTO_H, PHOTO_ASPECT, PHOTO_FOV } from './photoSpec';
export { PHOTO_W, PHOTO_H, PHOTO_ASPECT, PHOTO_FOV } from './photoSpec';
export interface RawPhoto { bytes: Uint8Array; bottomUp: boolean }

export class PhotoCapture {
  private linear?: THREE.WebGLRenderTarget;
  private color?: THREE.WebGLRenderTarget;
  private output?: OutputPass;
  private fallbackCanvas?: HTMLCanvasElement;

  constructor(private stage: Stage) {
    // Half-float color attachments are not universal. Use the old canvas path if missing.
    if (!stage.renderer.getContext().getExtension('EXT_color_buffer_float')) return;
    this.linear = new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H, {
      type: THREE.HalfFloatType, depthBuffer: true, samples: 4,
    });
    this.color = new THREE.WebGLRenderTarget(PHOTO_W, PHOTO_H, { depthBuffer: false });
    // OutputPass writes display-encoded bytes into a linear/untagged byte target.
    // Do not also mark that target sRGB: doing so would encode the bytes twice.
    this.output = new OutputPass();
    this.output.renderToScreen = false;
  }

  /** Returns pixels before the scene's hidden people and lighting are restored. */
  take(cam: THREE.PerspectiveCamera, minutes: number, x: number, y: number): RawPhoto {
    const renderer = this.stage.renderer, was = renderer.getRenderTarget();
    if (!this.linear || !this.color || !this.output) return this.legacy(cam, minutes, x, y);
    try {
      renderer.setRenderTarget(this.linear);
      this.stage.snapshot(cam, minutes, x, y);
      this.output.render(renderer, this.color, this.linear, 0, false);
      const bytes = new Uint8Array(PHOTO_W * PHOTO_H * 4);
      // Read only the finished 480x320 target. The asynchronous GPU path could leave
      // a promise pending forever on some drivers, blocking every later listing.
      // The JPEG grading and compression still happen in a worker.
      renderer.readRenderTargetPixels(this.color, 0, 0, PHOTO_W, PHOTO_H, bytes);
      const middleAlpha = bytes[(Math.floor(PHOTO_H / 2) * PHOTO_W + Math.floor(PHOTO_W / 2)) * 4 + 3];
      if (!bytes[3] && !middleAlpha && !bytes[bytes.length - 1])
        throw new Error('Empty Sellow render target');
      return { bytes, bottomUp: true };
    } catch (err) {
      console.warn('Sellow photo render target unavailable; using canvas capture', err);
      this.disableFastPath();
      return this.legacy(cam, minutes, x, y);
    } finally {
      renderer.setRenderTarget(was);
    }
  }

  /** Retain the original full-canvas crop on devices without half-float attachments. */
  private legacy(cam: THREE.PerspectiveCamera, minutes: number, x: number, y: number): RawPhoto {
    const renderer = this.stage.renderer, canvas = renderer.domElement;
    const wasTarget = renderer.getRenderTarget();
    const oldAspect = cam.aspect, oldFov = cam.fov;
    const cw = canvas.width, ch = canvas.height, aspect = cw / ch;
    try {
      cam.aspect = aspect;
      cam.fov = aspect < PHOTO_ASPECT
        ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(PHOTO_FOV) / 2) * PHOTO_ASPECT / aspect))
        : PHOTO_FOV;
      cam.updateProjectionMatrix();
      renderer.setRenderTarget(null);
      this.stage.snapshot(cam, minutes, x, y);
      const out = this.fallbackCanvas ??= document.createElement('canvas');
      out.width = PHOTO_W; out.height = PHOTO_H;
      const sw = aspect > PHOTO_ASPECT ? ch * PHOTO_ASPECT : cw;
      const sh = aspect > PHOTO_ASPECT ? ch : cw / PHOTO_ASPECT;
      const g = out.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(canvas, (cw - sw) / 2, (ch - sh) / 2, sw, sh, 0, 0, PHOTO_W, PHOTO_H);
      return { bytes: new Uint8Array(g.getImageData(0, 0, PHOTO_W, PHOTO_H).data), bottomUp: false };
    } finally {
      cam.aspect = oldAspect; cam.fov = oldFov; cam.updateProjectionMatrix();
      renderer.setRenderTarget(wasTarget);
    }
  }

  private disableFastPath(): void {
    this.linear?.dispose(); this.color?.dispose(); this.output?.dispose();
    this.linear = undefined; this.color = undefined; this.output = undefined;
  }

  dispose(): void {
    this.disableFastPath();
    this.fallbackCanvas = undefined;
  }
}
