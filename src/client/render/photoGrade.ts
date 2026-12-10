// The estate agent's touch on a listing photo (render/listingPhotos.ts): warmed a little, a touch
// more contrast, sharpened (an unsharp mask), and a soft vignette. Dusk shots are warmed less: their
// lit windows carry it.
const WARM: [number, number, number] = [1.06, 1.02, 0.93];
const DUSK: [number, number, number] = [1.03, 1.0, 0.97];
const CONTRAST = 1.08, SHARPEN = 0.35, VIGNETTE = 0.28;

export function gradePixels(src: Uint8ClampedArray, w: number, h: number, dusk: boolean): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src);
  const [kr, kg, kb] = dusk ? DUSK : WARM;
  const cx = w / 2, cy = h / 2, r2 = cx * cx + cy * cy;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const vig = 1 - VIGNETTE * (((x - cx) ** 2 + (y - cy) ** 2) / r2);
      for (let c = 0; c < 3; c++) {
        let v = src[i + c];
        // Sharpen against the 3×3 mean (edges just keep their own value).
        if (x > 0 && y > 0 && x < w - 1 && y < h - 1) {
          let sum = 0;
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += src[i + (dy * w + dx) * 4 + c];
          v += SHARPEN * (v - sum / 9);
        }
        v = (v - 128) * CONTRAST + 128;
        out[i + c] = v * (c === 0 ? kr : c === 1 ? kg : kb) * vig;
      }
    }
  }
  return out;
}

/** WebGL readPixels writes rows bottom-first; canvas ImageData is top-first. */
export function topDownPixels(src: Uint8Array, w: number, h: number, bottomUp: boolean): Uint8ClampedArray {
  const row = w * 4, out = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    const from = (bottomUp ? h - 1 - y : y) * row;
    out.set(src.subarray(from, from + row), y * row);
  }
  return out;
}

/** Legacy canvas grading remains the reference used by regression checks. */
export function gradePhoto(g: CanvasRenderingContext2D, w: number, h: number, dusk: boolean): void {
  const img = g.getImageData(0, 0, w, h);
  img.data.set(gradePixels(img.data, w, h, dusk));
  g.putImageData(img, 0, 0);
}
