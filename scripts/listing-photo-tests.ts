// Sellow grading and 3:2 crop parity (day, golden hour, dusk), plus GPU readback orientation.
// This covers the worker's pure input/output logic without a WebGL context.
import assert from 'node:assert/strict';
import { gradePixels, topDownPixels } from '../src/client/render/photoGrade';
import { PHOTO_W, PHOTO_H, PHOTO_ASPECT, PHOTO_FOV } from '../src/client/render/photoSpec';

function originalGrade(src: Uint8ClampedArray, w: number, h: number, dusk: boolean): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const [kr, kg, kb] = dusk ? [1.03, 1, 0.97] : [1.06, 1.02, 0.93];
  const cx = w / 2, cy = h / 2, r2 = cx * cx + cy * cy;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const vig = 1 - 0.28 * (((x - cx) ** 2 + (y - cy) ** 2) / r2);
    for (let c = 0; c < 3; c++) {
      let v = src[i + c];
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
          sum += src[i + (dy * w + dx) * 4 + c];
        v += 0.35 * (v - sum / 9);
      }
      v = (v - 128) * 1.08 + 128;
      out[i + c] = v * (c === 0 ? kr : c === 1 ? kg : kb) * vig;
    }
  }
  return out;
}

assert.equal(PHOTO_W, 480); assert.equal(PHOTO_H, 320); assert.equal(PHOTO_ASPECT, 1.5);
assert.equal(PHOTO_FOV, 56);
let compared = 0;
for (const [scenario, dusk, offset] of [
  ['day', false, 70], ['golden', false, 135], ['dusk', true, 25],
] as const) for (const [w, h] of [[3, 4], [17, 11], [PHOTO_W, PHOTO_H]] as const) {
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] = (offset + i * 13) % 256;
    pixels[i + 1] = (offset + i * 5) % 256;
    pixels[i + 2] = (offset + i * 3) % 256;
    pixels[i + 3] = 255;
  }
  const flipped = new Uint8Array(pixels.length);
  const row = w * 4;
  for (let y = 0; y < h; y++)
    flipped.set(pixels.subarray(y * row, (y + 1) * row), (h - y - 1) * row);
  const upright = topDownPixels(flipped, w, h, true);
  assert.deepEqual(upright, pixels, scenario + ' GPU row inversion');
  assert.deepEqual(topDownPixels(new Uint8Array(pixels), w, h, false), pixels, scenario + ' canvas rows');
  assert.deepEqual(gradePixels(upright, w, h, dusk), originalGrade(pixels, w, h, dusk),
    scenario + ' worker grading matches original canvas formula');
  compared += pixels.length / 4;
}
// Cropping the old screen canvas to 3:2 is exactly the FOV and aspect of the new target,
// on portrait, square, widescreen, and ultrawide devices.
const vfov = PHOTO_FOV * Math.PI / 180;
for (const screenAspect of [0.5, 0.75, 1, 1.25, 1.5, 16 / 9, 21 / 9, 3]) {
  const oldHalfTan = Math.tan(vfov / 2) * Math.max(1, PHOTO_ASPECT / screenAspect);
  const cropX = Math.min(1, PHOTO_ASPECT / screenAspect);
  const cropY = Math.min(1, screenAspect / PHOTO_ASPECT);
  assert.ok(Math.abs(oldHalfTan * screenAspect * cropX - Math.tan(vfov / 2) * PHOTO_ASPECT) < 1e-12);
  assert.ok(Math.abs(oldHalfTan * cropY - Math.tan(vfov / 2)) < 1e-12);
}
console.log('Sellow photos: ' + compared + ' sample pixels across day, golden hour and dusk; crop and orientation match.');

// A worker that never replies must not leave the entire Sellow queue stuck.
// Force the short test deadline, then verify the legacy JPEG encoder is used.
{
  const priorWorker = (globalThis as Record<string, unknown>).Worker;
  const priorOffscreen = (globalThis as Record<string, unknown>).OffscreenCanvas;
  const priorImageData = (globalThis as Record<string, unknown>).ImageData;
  const priorDocument = (globalThis as Record<string, unknown>).document;
  let terminated = 0, encoded = 0;
  class SilentWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: ErrorEvent) => void) | null = null;
    postMessage(): void { /* Simulate a module worker hanging during JPEG encoding. */ }
    terminate(): void { terminated++; }
  }
  class FakeImageData {
    data: Uint8ClampedArray;
    constructor(w: number, h: number) { this.data = new Uint8ClampedArray(w * h * 4); }
  }
  Object.assign(globalThis, {
    Worker: SilentWorker, OffscreenCanvas: class {},
    ImageData: FakeImageData,
    document: { createElement: () => ({
      width: 0, height: 0,
      getContext: () => ({ putImageData: () => { encoded++; } }),
      toDataURL: () => 'data:image/jpeg;base64,/9j/',
    }) },
  });
  try {
    const { PhotoEncoder } = await import('../src/client/render/photoEncode');
    const encoder = new PhotoEncoder(20);
    const raw = { bytes: new Uint8Array(PHOTO_W * PHOTO_H * 4).fill(128), bottomUp: false };
    const jpeg = await Promise.race([
      encoder.encode(raw, false),
      new Promise<string>((_, reject) => setTimeout(() => reject(Error('Worker timeout fallback did not resolve')), 2000)),
    ]);
    assert.equal(jpeg, 'data:image/jpeg;base64,/9j/');
    assert.equal(terminated, 1, 'stalled worker must be terminated');
    assert.equal(encoded, 1, 'fallback must encode the same pixels on the main thread');
    encoder.dispose();
  } finally {
    Object.assign(globalThis, {
      Worker: priorWorker, OffscreenCanvas: priorOffscreen,
      ImageData: priorImageData, document: priorDocument,
    });
  }
}
console.log('Sellow photo encoding: stalled-worker fallback resolves instead of blocking previews.');
