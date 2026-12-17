// Dragging a thing with the mouse (or a finger): pointer events, not the browser's drag and drop. The
// thing follows the pointer, R turns it, and where it would land shows green (fits) or red.
import type { GearItem, GearView } from '../../../shared/gearView';
import { type Held, type Spot, spotFor, type Target } from './place';
import { thingEl } from './render';
import { specOf } from './view';

export interface DragHost {
  root: HTMLElement;
  view: () => GearView | null;
  icon: (t: GearItem) => string;
  cell: () => number;
  drop: (held: Held, spot: Spot) => void;
}

/** What's under a screen point: a slot, or a grid cell (`off`: the pointer's offset in the thing). */
export function targetAt(host: DragHost, x: number, y: number, off: [number, number]): { target: Target; el: HTMLElement } | null {
  const hit = document.elementFromPoint(x, y) as HTMLElement | null;
  const slot = hit?.closest<HTMLElement>('[data-slot]');
  if (slot) return { target: { slot: slot.dataset.slot as 'primary' }, el: slot };
  const grid = hit?.closest<HTMLElement>('.inv-grid');
  if (!grid) return null;
  const r = grid.getBoundingClientRect(), c = host.cell();
  return {
    target: { box: grid.dataset.box!, g: Number(grid.dataset.g), x: Math.round((x - off[0] - r.left) / c), y: Math.round((y - off[1] - r.top) / c), px: Math.floor((x - r.left) / c), py: Math.floor((y - r.top) / c) },
    el: grid,
  };
}

/** Shows where it would land: cells in a grid, or the slot lit. */
export function showSpot(el: HTMLElement | null, spot: Spot | null): void {
  document.querySelectorAll('.inv-spot').forEach((s) => s.remove());
  document.querySelectorAll('.inv-slot.ok, .inv-slot.bad').forEach((s) => s.classList.remove('ok', 'bad'));
  if (!el || !spot) return;
  if (el.dataset.slot) { el.classList.add(spot.ok ? 'ok' : 'bad'); return; }
  if (!spot.rect) return;
  const s = document.createElement('div');
  s.className = `inv-spot ${spot.ok ? 'ok' : 'bad'}`;
  const px = (n: number) => `calc(var(--cell) * ${n})`;
  Object.assign(s.style, { left: px(spot.rect.x), top: px(spot.rect.y), width: px(spot.rect.w), height: px(spot.rect.h) });
  el.appendChild(s);
}

export class Drag {
  held: Held | null = null;
  private ghost: HTMLElement | null = null;
  private from: [number, number] = [0, 0];
  private off: [number, number] = [0, 0];
  private last: [number, number] = [0, 0];
  private started = false;
  private move = (e: PointerEvent) => this.onMove(e);
  private up = (e: PointerEvent) => this.onUp(e);

  constructor(private host: DragHost) {}

  get active(): boolean { return this.started; }

  /** Pressed on a thing: it's picked up once the pointer moves a little. */
  down(e: PointerEvent, el: HTMLElement, t: GearItem): void {
    if (e.button !== 0) return;
    const r = el.getBoundingClientRect(), inGrid = !!el.closest('.inv-grid');
    const turned = inGrid && !!el.querySelector('img.r');
    // From a slot the thing's picked up by its middle (the box is bigger than it).
    const [cw, ch] = specOf(t).cells, c = this.host.cell();
    this.off = inGrid ? [e.clientX - r.left, e.clientY - r.top] : [(cw * c) / 2, (ch * c) / 2];
    this.held = { u: t.u, t, r: turned };
    this.from = this.last = [e.clientX, e.clientY];
    this.started = false;
    window.addEventListener('pointermove', this.move);
    window.addEventListener('pointerup', this.up);
  }

  /** R while dragging: turned on its side, still under the pointer. */
  turn(): void {
    if (!this.held || !this.started) return;
    this.held.r = !this.held.r;
    this.off = [this.off[1], this.off[0]];
    this.drawGhost();
    this.track(this.last[0], this.last[1]);
  }

  cancel(): void {
    window.removeEventListener('pointermove', this.move);
    window.removeEventListener('pointerup', this.up);
    this.ghost?.remove();
    this.ghost = null;
    if (this.held) this.host.root.querySelector(`.inv-it[data-u="${this.held.u}"]`)?.classList.remove('held');
    this.held = null;
    this.started = false;
    showSpot(null, null);
  }

  private onMove(e: PointerEvent): void {
    this.last = [e.clientX, e.clientY];
    if (!this.started) {
      if (Math.hypot(e.clientX - this.from[0], e.clientY - this.from[1]) < 5) return;
      this.started = true;
      this.drawGhost();
      this.host.root.querySelector(`.inv-it[data-u="${this.held!.u}"]`)?.classList.add('held');
    }
    this.track(e.clientX, e.clientY);
  }

  private drawGhost(): void {
    const h = this.held!;
    this.ghost?.remove();
    const g = this.ghost = document.createElement('div');
    g.className = 'inv-ghost';
    const [w, hh] = h.r ? [specOf(h.t).cells[1], specOf(h.t).cells[0]] : specOf(h.t).cells, c = this.host.cell();
    Object.assign(g.style, { width: `${w * c}px`, height: `${hh * c}px` });
    g.appendChild(thingEl({...h.t,legacy:undefined}, h.r, this.host.icon, [0, 0]));
    this.host.root.appendChild(g);
  }

  private spot: { el: HTMLElement; spot: Spot } | null = null;

  private track(x: number, y: number): void {
    if (this.ghost) Object.assign(this.ghost.style, { left: `${x - this.off[0]}px`, top: `${y - this.off[1]}px` });
    const v = this.host.view(), at = targetAt(this.host, x, y, this.off);
    this.spot = v && at && this.held ? { el: at.el, spot: spotFor(v, this.held, at.target) } : null;
    showSpot(this.spot?.el ?? null, this.spot?.spot ?? null);
  }

  private onUp(e: PointerEvent): void {
    const held = this.held, started = this.started;
    if (started) this.track(e.clientX, e.clientY);
    const spot = this.spot;
    this.cancel();
    this.spot = null;
    if (held && started && spot?.spot.ok) this.host.drop(held, spot.spot);
  }
}
