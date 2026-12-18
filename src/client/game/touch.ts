// Touch play, the way phone action games do it: no gamepad drawn on screen. The left half of the
// screen is a floating stick that starts wherever your thumb lands: it points where to go, on foot
// or in a vehicle (game/pointDrive.ts turns that into gas, brake and steering), the way the camera
// looks in first person and the chase view. Top-down, the right half aims where you drag and fires
// while you hold (a quick tap fires once); out of your eyes and in the chase view it drags to look
// round, like a mouse, and a fire button shows (game/touchFire.ts). In a car a still hold on the
// right is the handbrake, except at the wheel in the chase view, where the thumbs split the work:
// the left is gas and brake (up and down only), the right a stick that steers (pulled down, the
// handbrake). Everything else is a tap on what's already there:
// the radar opens the map, the weapon readout switches weapons, and a single action chip appears
// only when there's something to do (get in, get out, a door, someone to talk to). A faint ring
// marks a thumb only while it's down. It feeds the controller path (Input.mergeTouch), so keyboard,
// mouse and controller play are untouched; a key, the mouse or a controller switches it off.

import './touch.css';
import { EK } from '../../shared/protocol';
import { FireButton } from './touchFire';
import type { EntityStore } from '../net/entities';

/** Is there a vehicle close enough on foot that the action would get you in? (The server decides
 *  for real, by the vehicle's size; this only chooses whether to show "Get in".) */
export function vehicleNear(store: EntityStore, x: number, y: number): boolean {
  for (const e of store.all.values()) if (e.kind === EK.Veh && Math.hypot(e.x - x, e.y - y) < 4.5) return true;
  return false;
}

/** When the screen was last touched. Browsers follow a tap with made-up mouse events; anything
 *  reading the mouse ignores those (`fromTouch`) so a tap never counts as a mouse being used. */
let touchedAt = -1e9;
window.addEventListener('touchstart', () => { touchedAt = performance.now(); }, { capture: true, passive: true });
window.addEventListener('touchend', () => { touchedAt = performance.now(); }, { capture: true, passive: true });
export const fromTouch = (): boolean => performance.now() - touchedAt < 1000;

/** How far (CSS px) a thumb travels for a full push. */
const R = 56;
const DEAD = 0.12;
/** A drag shorter than this (px) on the right is a tap or a hold, not an aim. */
const AIM_MIN = 14;
const TAP_MS = 300;

interface Thumb { id: number; ox: number; oy: number; x: number; y: number; t0: number; moved: boolean }

export interface TouchHooks {
  /** True while you're in a vehicle (driver or passenger). */
  inVehicle(): boolean;
  /** What the action chip should say right now, or null to hide it. */
  actionLabel(): string | null;
  /** A full-screen overlay (the city map) is up: the pause button closes it instead. */
  overlay(): boolean;
  action(): void;
  map(): void;
  menu(): void;
  nextWeapon(): void;
  /** A one-tick tap of fire (a punch or a single shot). */
  tapFire(): void;
  /** The phone button (takes the phone out, puts it away, answers a call); null: no phone here. */
  phone: (() => void) | null;
  /** Something new on the phone (a dot on its button). */
  phoneUnread(): boolean;
  /** Opens the chat box (T or Enter on a keyboard). */
  chat(): void;
  /** First person or the chase view (the right thumb looks, a fire button shows), not top-down. */
  looking(): boolean;
  /** Turns the view by a drag (CSS px across, down): Input.touchLook. */
  look(dx: number, dy: number): void;
  /** The next camera view (\ on a keyboard). */
  switchView(): void;
  /** At the wheel in the chase view: the left thumb is gas and brake, the right steers. */
  splitDrive(): boolean;
}

// Icons are drawn, not typed: a symbol font may not have ❚❚ (Android shows a box).
const ICON = {
  pause: '<svg viewBox="0 0 16 16"><rect x="3" y="2" width="3.6" height="12" rx="1"/><rect x="9.4" y="2" width="3.6" height="12" rx="1"/></svg>',
  close: '<svg viewBox="0 0 16 16"><path d="M3.2 1.8 8 6.6l4.8-4.8 1.4 1.4L9.4 8l4.8 4.8-1.4 1.4L8 9.4l-4.8 4.8-1.4-1.4L6.6 8 1.8 3.2z"/></svg>',
  phone: '<svg viewBox="0 0 16 16"><path d="M4.5 0h7A1.5 1.5 0 0 1 13 1.5v13a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 14.5v-13A1.5 1.5 0 0 1 4.5 0zM5 2.5v10h6v-10zM8 13.4a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8z"/></svg>',
  chat: '<svg viewBox="0 0 16 16"><path d="M2.5 1.5h11A1.5 1.5 0 0 1 15 3v7.5a1.5 1.5 0 0 1-1.5 1.5H7l-3.6 3v-3H2.5A1.5 1.5 0 0 1 1 10.5V3a1.5 1.5 0 0 1 1.5-1.5z"/></svg>',
  view: '<svg viewBox="0 0 16 16"><path d="M5.4 2.5h5.2l1.1 1.8h2A1.3 1.3 0 0 1 15 5.6v7.1A1.3 1.3 0 0 1 13.7 14H2.3A1.3 1.3 0 0 1 1 12.7V5.6a1.3 1.3 0 0 1 1.3-1.3h2zM8 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg>',
};

const el = (tag: string, cls: string, parent: HTMLElement): HTMLElement => {
  const e = document.createElement(tag);
  e.className = cls;
  parent.append(e);
  return e;
};

export class TouchControls {
  /** Touch is what's being played with (cleared by a key, the mouse or a controller). */
  active = false;
  lx = 0; ly = 0; rx = 0; ry = 0;
  fire = false;
  handbrake = false;
  /** Split driving (hooks.splitDrive): the right thumb across, -1..1. */
  split = false;
  steer = 0;
  sprint = false;
  /** A finger on the action chip (held: getting a downed player up, systems/revive.ts). */
  action = false;
  private left: Thumb | null = null;
  private right: Thumb | null = null;
  private rings: { left: HTMLElement; right: HTMLElement };
  private chip: HTMLElement;
  private chipText = '';
  private pause: HTMLElement;
  private phone: HTMLElement;
  private chat: HTMLElement;
  private viewBtn: HTMLElement;
  private fireBtn: FireButton;
  private pauseClose = false;
  private layer: HTMLElement;

  readonly events=new AbortController();
  constructor(canvas: HTMLCanvasElement, root: HTMLElement, private hooks: TouchHooks) {
    const layer = this.layer = el('div', 'touch-layer', root);
    const ring = (side: string) => { const r = el('div', `touch-ring ${side}`, layer); el('div', 'touch-knob', r); r.hidden = true; return r; };
    this.rings = { left: ring('left'), right: ring('right') };
    this.chip = el('div', 'touch-chip', layer);
    this.chip.hidden = true;
    this.pause = el('div', 'touch-btn touch-pause', layer);
    this.pause.innerHTML = ICON.pause;
    // Chips answer on touchstart (and cancel it) so the browser never sends the mouse events a tap
    // would otherwise make, which the game would read as a mouse being used.
    const tap = (e: HTMLElement, go: () => void) => e.addEventListener('touchstart', (ev) => { ev.preventDefault(); ev.stopPropagation(); go(); }, { passive: false });
    tap(this.chip, () => { this.action = true; this.hooks.action(); });
    // Held as well as tapped: the finger's on it until it lifts.
    for (const t of ['touchend', 'touchcancel']) this.chip.addEventListener(t, (ev) => { ev.preventDefault(); this.action = false; }, { passive: false });
    tap(this.pause, () => this.hooks.menu());
    // The cell phone (P on a keyboard): a handset beside the pause button.
    this.phone = el('div', 'touch-btn touch-phone', layer);
    this.phone.innerHTML = ICON.phone;
    this.phone.hidden = !hooks.phone;
    tap(this.phone, () => this.hooks.phone?.());
    // Chat (T on a keyboard): next along, or in the phone's place where there's no phone.
    this.chat = el('div', 'touch-btn touch-chat', layer);
    this.chat.innerHTML = ICON.chat;
    tap(this.chat, () => this.hooks.chat());
    // The camera view (\ on a keyboard): top-down, out of your eyes, the chase view.
    this.viewBtn = el('div', 'touch-btn touch-view', layer);
    this.viewBtn.innerHTML = ICON.view;
    tap(this.viewBtn, () => this.hooks.switchView());
    this.fireBtn = new FireButton(layer, { tap: () => this.hooks.tapFire(), look: (dx, dy) => this.hooks.look(dx, dy) });
    const opts = { passive: false } as const;
    canvas.addEventListener('touchstart', (e) => this.start(e), opts);
    canvas.addEventListener('touchmove', (e) => this.move(e), opts);
    canvas.addEventListener('touchend', (e) => this.end(e), opts);
    canvas.addEventListener('touchcancel', (e) => this.end(e), opts);
    // Any other input takes over: touch hides until the next touch.
    window.addEventListener('keydown', () => this.setActive(false), {signal:this.events.signal});
    window.addEventListener('mousemove', (e) => { if ((e.movementX || e.movementY) && !fromTouch()) this.setActive(false); }, {signal:this.events.signal});
    // A phone or tablet starts in touch play; a mouse or a key switches it off.
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(hover: hover)').matches) this.setActive(true);
  }

  setActive(on: boolean): void {
    if (this.active === on) return;
    this.active = on;
    document.body.classList.toggle('touch', on);
    if (!on) this.release();
  }

  /** Lets go of both thumbs (a menu opened, the game lost focus). */
  release(): void {
    this.left = this.right = null;
    this.action = false;
    this.fireBtn.release();
    this.rings.left.hidden = this.rings.right.hidden = true;
    this.compute();
  }

  /** Once a frame: the action chip follows what there is to do. */
  update(): void {
    if (!this.active) return;
    const close = this.hooks.overlay();
    if (close !== this.pauseClose) {
      this.pauseClose = close;
      this.pause.innerHTML = close ? ICON.close : ICON.pause;
      this.phone.hidden = close || !this.hooks.phone;
      this.chat.hidden = close;
      this.viewBtn.hidden = close;
    }
    const looking = this.hooks.looking();
    document.body.classList.toggle('touch-look', looking);
    this.fireBtn.show(!close && looking);
    if (this.fireBtn.held !== this.fire && looking) this.compute();
    this.phone.classList.toggle('unread', this.hooks.phoneUnread());
    const label = this.hooks.actionLabel() ?? '';
    if (label === this.chipText) return;
    this.chipText = label;
    this.chip.hidden = !label;
    this.chip.textContent = label;
  }

  private start(e: TouchEvent): void {
    e.preventDefault();
    this.setActive(true);
    for (const t of Array.from(e.changedTouches)) {
      if (this.hud(t.clientX, t.clientY)) continue;
      const th: Thumb = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY, t0: e.timeStamp, moved: false };
      if (t.clientX < window.innerWidth / 2) { if (!this.left) this.left = th; } else if (!this.right) this.right = th;
    }
    this.compute();
  }

  private move(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const th = this.left?.id === t.identifier ? this.left : this.right?.id === t.identifier ? this.right : null;
      if (!th) continue;
      // Out of your eyes or in the chase view the right thumb looks round, by how far it moved.
      if (th === this.right && this.hooks.looking() && !this.split) this.hooks.look(t.clientX - th.x, t.clientY - th.y);
      th.x = t.clientX; th.y = t.clientY;
      const d = Math.hypot(th.x - th.ox, th.y - th.oy);
      if (d > AIM_MIN) th.moved = true;
      // The left stick follows a thumb that slides past its edge, so it never runs out of room.
      if (th === this.left && d > R * 1.4) {
        const k = (d - R * 1.4) / d;
        th.ox += (th.x - th.ox) * k; th.oy += (th.y - th.oy) * k;
      }
    }
    this.compute();
  }

  private end(e: TouchEvent): void {
    e.preventDefault();
    if (e.type === 'touchend') this.hintPortrait();
    for (const t of Array.from(e.changedTouches)) {
      if (this.left?.id === t.identifier) this.left = null;
      else if (this.right?.id === t.identifier) {
        // A quick tap on the right fires once on foot, top-down (looking round, the fire button does).
        const r = this.right;
        if (!r.moved && e.timeStamp - r.t0 < TAP_MS && !this.hooks.inVehicle() && !this.hooks.looking()) this.hooks.tapFire();
        this.right = null;
      }
    }
    this.compute();
  }

  /** Taps on the HUD: the radar opens the map, the weapon readout switches weapon. */
  private hud(x: number, y: number): boolean {
    const hit = (sel: string) => {
      const n = document.querySelector(sel);
      if (!n || (n as HTMLElement).offsetParent === null) return false;
      const r = n.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    if (hit('.hud-map')) { this.hooks.map(); return true; }
    if (hit('.hud-br')) { this.hooks.nextWeapon(); return true; }
    return false;
  }

  private compute(): void {
    const car = this.hooks.inVehicle();
    const l = this.left, r = this.right;
    this.split = car && this.hooks.splitDrive();
    if (l) {
      // Split driving reads only up and down on the left, so a thumb drifting sideways keeps full gas.
      let dx = this.split ? 0 : (l.x - l.ox) / R, dy = (l.y - l.oy) / R;
      const m = Math.hypot(dx, dy);
      this.sprint = m > 1.15; // on foot a run; on a horse a gallop
      if (m < DEAD) dx = dy = 0;
      else if (m > 1) { dx /= m; dy /= m; }
      this.lx = dx; this.ly = dy;
    } else { this.lx = this.ly = 0; this.sprint = false; }
    // Top-down a drag on the right aims and fires; looking round, it only looks (and the fire
    // button fires).
    const looking = this.hooks.looking();
    const aiming = !looking && !!r && r.moved;
    if (aiming && r) {
      const m = Math.hypot(r.x - r.ox, r.y - r.oy);
      this.rx = (r.x - r.ox) / m; this.ry = (r.y - r.oy) / m;
    } else this.rx = this.ry = 0;
    this.fire = aiming || (looking && this.fireBtn.held);
    this.handbrake = car && !!r && !r.moved;
    // Split driving: the right thumb steers by how far across it is, and pulled well down is the
    // handbrake (a thumb resting on it only holds the wheel straight).
    this.steer = 0;
    if (this.split) {
      const sx = r ? Math.max(-1, Math.min(1, (r.x - r.ox) / R)) : 0;
      this.steer = Math.abs(sx) < DEAD ? 0 : sx;
      this.handbrake = !!r && (r.y - r.oy) / R > 0.6;
    }
    this.draw(this.rings.left, l);
    this.draw(this.rings.right, r);
  }

  private draw(ring: HTMLElement, th: Thumb | null): void {
    ring.hidden = !th;
    if (!th) return;
    ring.style.transform = `translate(${th.ox}px, ${th.oy}px)`;
    let dx = th.x - th.ox, dy = th.y - th.oy;
    const m = Math.hypot(dx, dy);
    if (m > R) { dx *= R / m; dy *= R / m; }
    (ring.firstChild as HTMLElement).style.transform = `translate(${dx}px, ${dy}px)`;
  }

  /** Once per visit, playing upright: a note that sideways shows more of the city. Portrait stays
   *  fully playable; the note goes on a tap or after a few seconds. */
  private hinted = false;
  private hintPortrait(): void {
    if (this.hinted || !matchMedia('(orientation: portrait)').matches) return;
    this.hinted = true;
    const n = el('div', 'touch-hint', this.layer);
    n.textContent = 'Turn your phone sideways to see more of the city';
    const go = () => n.remove();
    n.addEventListener('touchstart', (ev) => { ev.preventDefault(); go(); }, { passive: false });
    setTimeout(go, 6000);
  }
}
