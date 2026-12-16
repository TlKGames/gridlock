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
import { DIR_VEC, type City, type Dir } from '../../shared/world/cityTypes';
import type { Rect } from '../../shared/math';
import { groundAt } from '../../shared/world/terrain';
import type { Ground } from './ground';
import type { Stage } from './scene';
import { gradePhoto } from './photoGrade';

/** What a photo's asked for with: a listing's key, its door or gate, its price. */
export interface PhotoAsk { key: string; lot: number; x: number; y: number; price: number }

const W = 480, H = 320, ASPECT = W / H, FOV = 56;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

interface Shot { key: string; cam: THREE.PerspectiveCamera; focus: { x: number; y: number }; area: Rect; minutes: number; dusk: boolean }

export class ListingPhotos {
  private cache = new Map<string, string>();
  private queue: PhotoAsk[] = [];
  private shot: Shot | null = null;
  private out = document.createElement('canvas');
  /** A photo's ready (the phone redraws). */
  onReady: () => void = () => {};

  constructor(private stage: Stage, private ground: Ground, private city: City, private uNight: { value: number },
    /** Who and what's about in the street (hidden for a shot). */
    private crowd: () => Iterable<THREE.Object3D>) {
    this.out.width = W; this.out.height = H;
  }

  /** The listing's photo (a data URL), or '' till it's taken: asking queues it. */
  photo(ask: PhotoAsk): string {
    const done = this.cache.get(ask.key);
    if (done !== undefined) return done;
    if (this.shot?.key !== ask.key && !this.queue.some((q) => q.key === ask.key)) this.queue.unshift(ask);
    this.queue.length = Math.min(this.queue.length, 6); // only what's being looked at now
    return '';
  }

  /** Each frame, before the game's own render: readies the next shot's ground a chunk at a time,
   *  then takes it. */
  pump(): void {
    if (!this.shot) {
      const next = this.queue.shift();
      if (!next) return;
      this.shot = this.frame(next);
      // A temporarily unavailable lot must not poison the cache with an empty image.
      if (!this.shot) return;
    }
    if (!this.ground.prepare(this.shot.area)) return;
    const s = this.shot;
    this.shot = null;
    try {
      const image = this.take(s);
      if (!image.startsWith('data:image/jpeg')) throw new Error('Photo capture returned no JPEG');
      this.cache.set(s.key, image);
      this.onReady();
    } catch (err) {
      // A failed capture can be requested again when the listing is reopened.
      console.warn('Sellow photo capture failed for', s.key, err);
    } finally {
      this.ground.releasePrepared();
    }
  }

  /** Where to stand and when to shoot. */
  private frame(ask: PhotoAsk): Shot | null {
    // A firm's waypoint can be a road junction well away from its building.
    // Use the exact city lot sent by the server; never guess from that waypoint.
    const lot = this.city.lots[ask.lot];
    if (!lot) {
      console.warn('Sellow listing has no city lot', ask.key, ask.lot);
      return null;
    }
    const { cam, cx, cy, nx, dist, halfW } = listingView(this.city, ask);
    const { x: px, z: py } = cam.position;
    // The light: dusk for the dearest; else bright day or golden hour, the sun round on its front.
    const dusk = ask.price >= (RULES.listings.bands.at(-1) ?? Infinity);
    const golden = (hash(ask.key) >> 1) & 1;
    const minutes = dusk ? 18 * 60 + 5 : nx > 0.5 ? (golden ? 7 * 60 + 20 : 10 * 60) : nx < -0.5 || golden ? 16 * 60 + 40 : 13 * 60;
    const m = dist + halfW + 30;
    return { key: ask.key, cam, focus: { x: cx, y: cy }, minutes, dusk,
      area: { x0: Math.min(px, cx) - m * 0.5, y0: Math.min(py, cy) - m * 0.5, x1: Math.max(px, cx) + m * 0.5, y1: Math.max(py, cy) + m * 0.5 } };
  }

  /** Takes it: the city alone, its light, onto the canvas and off again, then graded. */
  private take(s: Shot): string {
    const { stage } = this, canvas = stage.renderer.domElement;
    // The canvas's own shape: shot to fill it, the photo's 3:2 cut from the middle.
    const cw = canvas.width, ch = canvas.height, aspect = cw / ch;
    s.cam.aspect = aspect;
    if (aspect < ASPECT) s.cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(s.cam.fov) / 2) * ASPECT / aspect));
    s.cam.updateProjectionMatrix();
    const hidden: THREE.Object3D[] = [], night = this.uNight.value;
    try {
      for (const o of this.crowd()) if (o.visible) { o.visible = false; hidden.push(o); }
      this.uNight.value = s.dusk ? 1 : 0;
      stage.snapshot(s.cam, s.minutes, s.focus.x, s.focus.y);
      const sw = aspect > ASPECT ? ch * ASPECT : cw, sh = aspect > ASPECT ? ch : cw / ASPECT;
      const g = this.out.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(canvas, (cw - sw) / 2, (ch - sh) / 2, sw, sh, 0, 0, W, H);
      gradePhoto(g, W, H, s.dusk);
      return this.out.toDataURL('image/jpeg', 0.86);
    } finally {
      for (const o of hidden) o.visible = true;
      this.uNight.value = night;
    }
  }
}

/** Try the preferred angle, its reflection, then progressively closer street views.
 *  No extra renders. Keep a margin around neighboring walls for awnings and trim. */
export function listingView(city: City, ask: PhotoAsk) {
  const lot = city.lots[ask.lot];
  const grounds = city.grounds?.find(g => g.lot === lot.id);
  const r = grounds?.rect ?? lot.building?.rect ?? lot.rect;
  const w = r.x1 - r.x0, depth = r.y1 - r.y0;
  // A park can have no street side on the lot. Its public gate identifies the edge.
  const gate = grounds?.gate;
  let front = lot.front;
  if (gate) {
    const edges = [gate.y - r.y0, r.x1 - gate.x, r.y1 - gate.y, gate.x - r.x0];
    front = edges.indexOf(Math.min(...edges)) as Dir;
  }
  const [nx, ny] = DIR_VEC[front < 0 ? 2 : front];
  const tx = -ny, ty = nx;
  const width = nx ? depth : w;
  // Frame the public entrance of a large site, not the whole park or airport.
  const entry = gate ?? (width > 75 ? lot.door : undefined);
  const cx = entry?.x ?? (r.x0 + r.x1) / 2, cy = entry?.y ?? (r.y0 + r.y1) / 2;
  const halfW = entry ? (gate ? 8 : 15) : width / 2;
  const halfD = entry ? 0 : (nx ? w : depth) / 2;
  const h = lot.building?.h ?? 7;
  const slope = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const fit = Math.max(halfW * 1.25 / (slope * ASPECT), h * 0.7 / slope);
  const dist = THREE.MathUtils.clamp(fit + halfD * 0.4, 9, 150);
  const fx = cx + nx * halfD, fy = cy + ny * halfD;
  const side = hash(ask.key) & 1 ? 1 : -1;
  const cam = new THREE.PerspectiveCamera(FOV, ASPECT, 0.5, 1200);
  const base = groundAt(fx, fy);
  const target = new THREE.Vector3();
  const nearby = (city.buildings ?? []).filter(b => b.lot !== lot.id &&
    b.rect.x0 < fx + dist + 3 && b.rect.x1 > fx - dist - 3 &&
    b.rect.y0 < fy + dist + 3 && b.rect.y1 > fy - dist - 3);
  const box = new THREE.Box3(), ray = new THREE.Ray(), hit = new THREE.Vector3();
  const point = new THREE.Vector3();
  function clear(pad: number) {
    ray.origin.copy(cam.position);
    for (const b of nearby) {
      const q = b.rect;
      box.min.set(q.x0 - pad, 0, q.y0 - pad);
      box.max.set(q.x1 + pad, b.h + pad, q.y1 + pad);
      if (box.containsPoint(ray.origin)) return false;
      // Check the center and both sides of the frontage.
      for (const offset of [0, -0.55, 0.55]) {
        point.copy(target);
        if (offset) point.set(fx + tx * halfW * offset, target.y, fy + ty * halfW * offset);
        ray.direction.subVectors(point, ray.origin).normalize();
        if (ray.intersectBox(box, hit) && hit.distanceToSquared(ray.origin) < point.distanceToSquared(ray.origin)) return false;
      }
    }
    return true;
  }
  // A narrow street may force a closer camera. Widen the lens and keep the
  // entrance in the lower half, even when the roof is too tall to fit.
  const finish = (distance: number) => {
    cam.lookAt(target);
    return { cam, cx, cy, nx, dist: distance, halfW };
  };
  for (const pad of [2, 0]) {
    for (const scale of [1, 0.8, 0.6, 0.4, 0.25]) {
      const distance = dist * scale;
      const close = scale < 1;
      const rise = Math.min(0.92, slope / scale);
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(rise));
      target.set(close ? fx : cx, base + Math.min(h * 0.42, 14, distance * rise * 0.73), close ? fy : cy);
      for (const angle of entry || close ? [0, 16, -16] : [32, -32, 16, -16, 0]) {
        const a = THREE.MathUtils.degToRad(angle * side);
        const px = fx + (nx * Math.cos(a) + tx * Math.sin(a)) * distance;
        const py = fy + (ny * Math.cos(a) + ty * Math.sin(a)) * distance;
        cam.position.set(px, groundAt(px, py) + 1.7 + Math.min(8, h * 0.12), py);
        if (clear(pad)) return finish(distance);
      }
    }
  }
  // An enclosed site may have no clear approach across its full width.
  cam.position.set(fx + nx * 4, base + 1.7, fy + ny * 4);
  target.set(fx, base + 1.7, fy);
  return finish(4);
}
