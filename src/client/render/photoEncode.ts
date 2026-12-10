// JPEG processing for Sellow listing photos. The WebGL readback finishes asynchronously;
// the worker then flips rows, grades pixels and compresses without blocking game frames.
// If module workers or OffscreenCanvas aren't available, keep the old canvas path.
import { gradePixels, topDownPixels } from './photoGrade';
import { PHOTO_W, PHOTO_H } from './photoSpec';
import type { RawPhoto } from './photoCapture';

interface Pending {
  id: number;
  photo: RawPhoto;
  dusk: boolean;
  resolve: (url: string) => void;
  timeout: ReturnType<typeof setTimeout>;
}
interface Result { id: number; blob?: Blob; error?: string }

export class PhotoEncoder {
  private worker: Worker | null = null;
  private pending: Pending | null = null;
  private serial = 0;
  private urls = new Set<string>();
  private canvas?: HTMLCanvasElement;
  private disposed = false;

  constructor(private readonly timeoutMs = 1800) {
    if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    try {
      const worker = new Worker(new URL('./photoWorker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<Result>) => this.complete(event.data);
      worker.onerror = (event) => { event.preventDefault(); this.failWorker(); };
      this.worker = worker;
    } catch { /* Browser or CSP without module workers: use the canvas fallback. */ }
  }

  encode(photo: RawPhoto, dusk: boolean): Promise<string> {
    if (this.disposed) return Promise.resolve('');
    if (!this.worker) return Promise.resolve(this.encodeHere(photo, dusk));
    return new Promise((resolve) => {
      const id = ++this.serial;
      // Do not let a stalled worker hold up all subsequent listing previews.
      // A worker can load yet never answer (including while encoding JPEG).
      this.pending = { id, photo, dusk, resolve,
        timeout: setTimeout(() => this.failWorker(), this.timeoutMs) };
      // Keep the original bytes in case the worker fails after accepting the transfer.
      const bytes = photo.bytes.slice();
      try {
        this.worker!.postMessage({ id, pixels: bytes.buffer, bottomUp: photo.bottomUp, dusk }, [bytes.buffer]);
      } catch {
        this.failWorker();
      }
    });
  }

  private complete(result: Result): void {
    const p = this.pending;
    if (!p || p.id !== result.id) return;
    if (result.error || !result.blob || result.blob.size === 0) { this.failWorker(); return; }
    clearTimeout(p.timeout);
    this.pending = null;
    try {
      const url = URL.createObjectURL(result.blob);
      this.urls.add(url);
      p.resolve(url);
    } catch {
      p.resolve(this.encodeHere(p.photo, p.dusk));
    }
  }

  private failWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    const p = this.pending;
    this.pending = null;
    if (p) {
      clearTimeout(p.timeout);
      p.resolve(this.disposed ? '' : this.encodeHere(p.photo, p.dusk));
    }
  }

  private encodeHere(photo: RawPhoto, dusk: boolean): string {
    const out = this.canvas ??= document.createElement('canvas');
    out.width = PHOTO_W; out.height = PHOTO_H;
    const g = out.getContext('2d', { willReadFrequently: true })!;
    const upright = topDownPixels(photo.bytes, PHOTO_W, PHOTO_H, photo.bottomUp);
    const image = new ImageData(PHOTO_W, PHOTO_H);
    image.data.set(gradePixels(upright, PHOTO_W, PHOTO_H, dusk));
    g.putImageData(image, 0, 0);
    return out.toDataURL('image/jpeg', 0.86);
  }

  dispose(): void {
    this.disposed = true;
    this.worker?.terminate(); this.worker = null;
    if (this.pending) { clearTimeout(this.pending.timeout); this.pending.resolve(''); }
    this.pending = null;
    for (const url of this.urls) URL.revokeObjectURL(url);
    this.urls.clear();
    this.canvas = undefined;
  }
}
