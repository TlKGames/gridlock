// Sellow photo grading and JPEG encoding off the game thread. A single request is
// in flight; the game keeps its existing key-based cache and queues new photos.
import { gradePixels, topDownPixels } from './photoGrade';
import { PHOTO_H, PHOTO_W } from './photoSpec';

interface Request { id: number; pixels: ArrayBuffer; bottomUp: boolean; dusk: boolean }
interface Result { id: number; blob?: Blob; error?: string }
const scope = self as unknown as {
  onmessage: ((event: MessageEvent<Request>) => void) | null;
  postMessage: (message: Result) => void;
};
const canvas = new OffscreenCanvas(PHOTO_W, PHOTO_H);
const ctx = canvas.getContext('2d', { willReadFrequently: true });
scope.onmessage = (event) => {
  const { id, pixels, bottomUp, dusk } = event.data;
  void (async () => {
    if (!ctx) throw Error('OffscreenCanvas 2D context unavailable');
    const upright = topDownPixels(new Uint8Array(pixels), PHOTO_W, PHOTO_H, bottomUp);
    const graded = gradePixels(upright, PHOTO_W, PHOTO_H, dusk);
    const image = new ImageData(PHOTO_W, PHOTO_H);
    image.data.set(graded);
    ctx.putImageData(image, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    if (!blob.type.includes('jpeg')) throw Error('Worker JPEG encoding unavailable');
    scope.postMessage({ id, blob });
  })().catch((error: unknown) => {
    scope.postMessage({ id, error: String(error) });
  });
};
