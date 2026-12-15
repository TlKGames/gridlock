// The job objective's badge: one round icon that says what the objective is (a parcel to drop, a bay
// to park in, a car to take...), with how far there is to go. On screen it hangs over the spot with
// its point down at it, and fades as you get close (the marking on the ground takes over: render/
// objective.ts); off screen it slides to the screen edge on its side and its point turns toward it.
// One element throughout, eased, so it never pops between the two.
import type * as THREE from 'three';
import { Vector3 } from 'three';
import { MarkKind } from '../../shared/marks';
import type { YouState } from '../../shared/protocol';
import { FLOOR_H } from '../../shared/world/levels';
import { distanceText } from '../game/units';
import { HudLayout, placeBadge, type Side } from './hudLayout';
import { MARK_ICON, markColor } from './markIcons';

/** Over the spot on screen (px); fully faded by NEAR m, starting at FADE m. */
const LIFT = 46, NEAR = 10, FADE = 26;
/** The job panel's height at the top left (px): the badge pins below it along the top. */
const TOP_CLEAR = 96;
const v = new Vector3();

export class ObjectiveBadge {
  private el = document.createElement('div');
  private icon: SVGPathElement;
  private dir: HTMLElement;
  private dist: HTMLElement;
  private x = 0;
  private y = 0;
  private layout?: HudLayout;
  private side: Side = 'above';
  private onScreen = false;
  private angle = Math.PI / 2;
  private alpha = 0;
  private key = '';
  private last: { x: number; y: number } | null = null;

  constructor(private parent: HTMLElement) {
    this.el.className = 'ob';
    this.el.innerHTML = '<span class="ob-dir"></span><span class="ob-pin"><svg viewBox="0 0 24 24"><path/></svg></span><span class="ob-dist"></span>';
    this.icon = this.el.querySelector('path')!;
    this.dir = this.el.querySelector('.ob-dir')!;
    this.dist = this.el.querySelector('.ob-dist')!;
    this.el.style.opacity = '0';
    parent.appendChild(this.el);
  }

  /** `at`: where the marking is drawn (on a moving objective, the car or person as drawn);
   *  `metres`: how far to go (by road where there's a route); `floor`: the one you're on. */
  update(camera: THREE.Camera, dt: number, you: YouState | null, at: { x: number; y: number } | null, metres: number | null, floor: number): void {
    const mt = you?.mt;
    if (!mt || !at) {
      this.fadeTo(0, dt);
      if (!this.alpha && this.layout) {
        this.layout.remove();
        this.layout = undefined;
        delete this.el.dataset.side;
      }
      this.last = null;
      return;
    }
    const kind = (you.mk ?? MarkKind.Go) as MarkKind, tf = mt[2] ?? 0;
    // A new objective (another kind, or somewhere else): its icon, and it pops in.
    const moved = !this.last || Math.hypot(at.x - this.last.x, at.y - this.last.y) > 12;
    this.last = { x: at.x, y: at.y };
    if (`${kind}` !== this.key || moved) {
      this.key = `${kind}`;
      this.icon.setAttribute('d', MARK_ICON[kind]);
      this.el.style.setProperty('--mc', markColor(kind));
      this.el.classList.remove('ob-new'); void this.el.offsetWidth; this.el.classList.add('ob-new');
    }
    const w = innerWidth, h = innerHeight, cx = w / 2, cy = h / 2;
    v.set(at.x, tf > 0 && tf === floor ? tf * FLOOR_H : 0, at.y).project(camera);
    let sx = (v.x * 0.5 + 0.5) * w, sy = (-v.y * 0.5 + 0.5) * h;
    if (v.z > 1) { sx = cx - (sx - cx) * 1e4; sy = cy - (sy - cy) * 1e4; }
    // In from the edges: clear of the job panel along the top, and of the corners' HUD.
    const inset = Math.max(52, Math.min(w, h) * 0.09), top = Math.max(inset, TOP_CLEAR);
    const onScreen = v.z < 1 && sx > inset && sx < w - inset && sy - LIFT > top && sy < h - inset * 0.5;
    let tx: number, ty: number, ta: number, side: Side;
    if (onScreen) {
      tx = sx; ty = sy - LIFT; ta = Math.PI / 2; side = 'above';
    } else {
      // Pinned where the line from the screen's center to it crosses the inset edge.
      const dx = sx - cx, dy = sy - cy;
      const kx = (cx - inset) / Math.max(1e-6, Math.abs(dx)), ky = (dy < 0 ? cy - top : cy - inset) / Math.max(1e-6, Math.abs(dy)), k = Math.min(kx, ky);
      tx = cx + dx * k; ty = cy + dy * k; ta = Math.atan2(dy, dx);
      side = kx <= ky ? (dx > 0 ? 'left' : 'right') : (dy > 0 ? 'above' : 'below');
    }
    const first = this.alpha < 0.02;
    const e = first ? 1 : 1 - Math.exp(-dt * 16);
    this.x += (tx - this.x) * e; this.y += (ty - this.y) * e;
    let da = ta - this.angle;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    this.angle += da * (first ? 1 : 1 - Math.exp(-dt * 14));
    // Close by and in view, the ground marking is enough.
    const m = metres ?? 0;
    this.fadeTo(onScreen ? Math.min(1, Math.max(0, (m - NEAR) / (FADE - NEAR))) : 1, dt);
    this.side = side;
    this.onScreen = onScreen;
    const up = tf !== floor ? (tf > floor ? 'Upstairs · ' : 'Downstairs · ') : '';
    const text = metres === null ? up.replace(' · ', '') : up + distanceText(m);
    if (this.dist.textContent !== text) this.dist.textContent = text;
    this.layout ??= new HudLayout(this.parent, this.dist, () => this.place());
    this.place();
  }

  remove(): void { this.layout?.remove(); }

  private place(): void {
    if (!this.layout || !this.alpha) return;
    const p = placeBadge(this.x, this.y, this.side, this.layout.label, innerWidth, innerHeight, this.layout.blocks, !this.onScreen);
    this.el.style.visibility = p ? 'visible' : 'hidden';
    if (!p) return;
    const displaced = this.onScreen && (p.x !== this.x || p.y !== this.y);
    const angle = displaced ? Math.atan2(this.y + LIFT - p.y, this.x - p.x) : this.angle;
    this.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${this.onScreen ? 0.9 : 1})`;
    this.dir.style.transform = `rotate(${angle.toFixed(3)}rad)`;
    if (this.el.dataset.side !== this.side) this.el.dataset.side = this.side;
  }

  private fadeTo(a: number, dt: number): void {
    this.alpha += (a - this.alpha) * (1 - Math.exp(-dt * 10));
    if (a === 0 && this.alpha < 0.01) this.alpha = 0;
    this.el.style.opacity = this.alpha.toFixed(3);
    this.el.style.visibility = this.alpha > 0 ? 'visible' : 'hidden';
  }
}
