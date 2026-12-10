// Sellow's listing photos (PLAN section O, slice 3; hud/phoneSellow.ts): each listing's real
// building from the street, shot the way an estate agent would. The angle is a flattering three-
// quarter from across the street with a slightly wide lens, from a little higher for a tall
// building. The light is bright day or golden hour, whatever the clock says, picked by which way the
// front faces so the sun's on it. Premium listings (the top price band) get a dusk shot with the
// windows lit. Nobody's in it: people and traffic are hidden. Then it's graded warm, with a
// little vignette and sharpening. Shot one at a time between frames (the stage's own renderer,
// render/scene.ts snapshot), after the ground there is brought up to full detail, then kept per
// listing for the session: the phone never renders live.
import * as THREE from 'three';
import { RULES } from '../../shared/packs';
import { DIR_VEC, type City, type Lot } from '../../shared/world/cityTypes';
import type { Rect } from '../../shared/math';
import { groundAt } from '../../shared/world/terrain';
import type { Ground } from './ground';
import type { Stage } from './scene';
import { PhotoCapture } from './photoCapture';
import { PHOTO_ASPECT as ASPECT, PHOTO_FOV as FOV } from './photoSpec';
import { PhotoEncoder } from './photoEncode';

/** What a photo's asked for with: a listing's key, its door or gate, its price. */
export interface PhotoAsk { key: string; x: number; y: number; price: number }

// The dedicated target uses the same 3:2 crop and lens regardless of window size.
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

interface Shot { key: string; cam: THREE.PerspectiveCamera; focus: { x: number; y: number }; area: Rect; minutes: number; dusk: boolean }

export class ListingPhotos {
  private cache = new Map<string, string>();
  private queue: PhotoAsk[] = [];
  private shot: Shot | null = null;
  private active: string | null = null;
  private disposed = false;
  private capture: PhotoCapture;
  private encoder = new PhotoEncoder();
  /** A photo's ready (the phone redraws). */
  onReady: () => void = () => {};

  constructor(stage: Stage, private ground: Ground, private city: City, private uNight: { value: number },
    /** Who and what's about in the street (hidden for a shot). */
    private crowd: () => Iterable<THREE.Object3D>) {
    this.capture = new PhotoCapture(stage);
  }

  /** The listing's image URL, or '' while it's being captured/encoded. */
  photo(ask: PhotoAsk): string {
    if (this.disposed) return '';
    const done = this.cache.get(ask.key);
    if (done !== undefined) return done;
    if (this.active !== ask.key && this.shot?.key !== ask.key && !this.queue.some((q) => q.key === ask.key)) this.queue.unshift(ask);
    this.queue.length = Math.min(this.queue.length, 6); // only what's being looked at now
    return '';
  }

  /** Each frame, before the game's own render: readies the next shot's ground a chunk at a time,
   *  then takes it. */
  pump(): void {
    if (this.disposed || this.active !== null) return;
    if (!this.shot) {
      const next = this.queue.shift();
      if (!next) return;
      this.shot = this.frame(next);
      if (!this.shot) { this.cache.set(next.key, ''); return; }
    }
    if (!this.ground.prepare(this.shot.area)) return;
    const s = this.shot;
    this.shot = null;
    this.active = s.key;
    void this.take(s).then((url) => {
      if (this.disposed) return;
      this.cache.set(s.key, url);
      this.onReady();
    }).catch((error: unknown) => {
      console.warn('Sellow photo failed', error);
      if (!this.disposed) { this.cache.set(s.key, ''); this.onReady(); }
    }).finally(() => { this.active = null; });
  }

  /** The building a listing's door is at: the lot whose building's nearest, else the lot it's on. */
  private lotAt(x: number, y: number): Lot | undefined {
    let best: Lot | undefined, bd = 14;
    for (const lot of this.city.lots) {
      const r = lot.building?.rect ?? lot.rect;
      const d = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.y0 - y, 0, y - r.y1)) + (lot.building ? 0 : 6);
      if (d < bd) { bd = d; best = lot; }
    }
    return best;
  }

  /** Where to stand and when to shoot. */
  private frame(ask: PhotoAsk): Shot | null {
    const lot = this.lotAt(ask.x, ask.y);
    if (!lot) return null;
    const r = lot.building?.rect ?? lot.rect, h = lot.building?.h ?? 8;
    const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    // Out of the front: its street side, or toward its door.
    let [nx, ny] = lot.front >= 0 ? DIR_VEC[lot.front] : [ask.x - cx, ask.y - cy];
    const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
    const tx = -ny, ty = nx;
    const halfW = Math.abs(tx) * (r.x1 - r.x0) / 2 + Math.abs(ty) * (r.y1 - r.y0) / 2;
    const halfD = Math.abs(nx) * (r.x1 - r.x0) / 2 + Math.abs(ny) * (r.y1 - r.y0) / 2;
    const fx = cx + nx * halfD, fy = cy + ny * halfD;
    // Far enough back for the whole of it, three-quarters round to one side.
    const vfov = THREE.MathUtils.degToRad(FOV), hfov = 2 * Math.atan(Math.tan(vfov / 2) * ASPECT);
    const fit = Math.max((halfW * 1.25) / Math.tan(hfov / 2), (h * 0.7) / Math.tan(vfov / 2));
    const dist = THREE.MathUtils.clamp(fit + halfD * 0.4, 9, 150);
    const side = hash(ask.key) & 1 ? 1 : -1, a = THREE.MathUtils.degToRad(32) * side;
    const dx = nx * Math.cos(a) + tx * Math.sin(a), dy = ny * Math.cos(a) + ty * Math.sin(a);
    const px = fx + dx * dist, py = fy + dy * dist;
    const eye = groundAt(px, py) + 1.7 + Math.min(8, h * 0.12);
    const cam = new THREE.PerspectiveCamera(FOV, ASPECT, 0.5, 1200);
    cam.up.set(0, 1, 0);
    cam.position.set(px, eye, py);
    cam.lookAt(cx - nx * halfD * 0.2, groundAt(cx, cy) + Math.min(h * 0.42, 14), cy - ny * halfD * 0.2);
    // The light: dusk for the dearest; else bright day or golden hour, the sun round on its front.
    const dusk = ask.price >= (RULES.listings.bands.at(-1) ?? Infinity);
    const golden = (hash(ask.key) >> 1) & 1;
    const minutes = dusk ? 18 * 60 + 5 : nx > 0.5 ? (golden ? 7 * 60 + 20 : 10 * 60) : nx < -0.5 || golden ? 16 * 60 + 40 : 13 * 60;
    const m = dist + halfW + 30;
    return { key: ask.key, cam, focus: { x: cx, y: cy }, minutes, dusk,
      area: { x0: Math.min(px, cx) - m * 0.5, y0: Math.min(py, cy) - m * 0.5, x1: Math.max(px, cx) + m * 0.5, y1: Math.max(py, cy) + m * 0.5 } };
  }

  /** Capture one building and restore every visible game object before the next frame. */
  private take(s: Shot): Promise<string> {
    const hidden: THREE.Object3D[] = [];
    const night = this.uNight.value;
    try {
      for (const o of this.crowd()) if (o.visible) { o.visible = false; hidden.push(o); }
      this.uNight.value = s.dusk ? 1 : 0;
      // Time and lighting are restored by the next normal game frame, as before.
      // Capture completes before actors and lighting are restored. A worker later
      // grades and encodes the pixels, with a bounded main-thread fallback.
      const pixels = this.capture.take(s.cam, s.minutes, s.focus.x, s.focus.y);
      return this.encoder.encode(pixels, s.dusk);
    } finally {
      for (const o of hidden) o.visible = true;
      this.uNight.value = night;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.queue.length = 0; this.shot = null;
    this.encoder.dispose();
    this.capture.dispose();
    this.cache.clear();
  }

}
