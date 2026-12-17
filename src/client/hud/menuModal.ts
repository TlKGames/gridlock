// The in-game menus (the game's menu, every shop, property, ATM and elevator menu) in the box the
// bar games and shop counters use (hud/tableRoom.ts): the title and the way out along the top, tabs
// under it, then a list of rows (hud/menuRows.ts). A row does something on a click, holds slots
// that each do (key bindings), or holds a setting: a toggle, selector or slider. A controller drives
// it with nav(): up / down between rows, left / right to change a setting or move between slots
// and tabs, the bumpers the tab before or after, A to press, B to go back. The arrow keys, Enter and
// Backspace do the same. ask() puts a question in the box first (leaving, restoring defaults).
import { uiSound } from '../front/uiSound';
import type { NavCmd } from '../game/input';
import { type Built, buildRow, type MenuRow } from './menuRows';
import './menuModal.css';

export type { MenuRow, MenuSlot, MenuValue } from './menuRows';

export interface MenuTab { label: string; active: boolean; onClick: () => void }

export interface MenuContent {
  title: string;
  subtitle?: string;
  /** The button at the top right (default 'Close'); '✕' draws it as a close icon. */
  closeText?: string;
  tabs?: MenuTab[];
  rows: MenuRow[];
  leadingRows?: MenuRow[];
  /** Persistent controls keep their input targets while live state changes. */
  controls?: HTMLElement;
  html?: string;
  /** Controller B / back and the top-right button; defaults to closing. */
  back?: () => void;
}

export interface MenuHooks {
  /** A key is being rebound: the menu leaves the keyboard alone. */
  capturing: () => boolean;
  opened: () => void;
  closed: () => void;
}

interface Ask { text: string; yes: string; no: string; onYes: () => void; fr: number; fc: number }

const KEYS: Record<string, NavCmd> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };

export class MenuModal {
  readonly el = document.createElement('div');
  private box = document.createElement('div');
  private renderFn: (() => MenuContent) | null = null;
  private content: MenuContent | null = null;
  private sig = '';
  private view = '';
  /** Focusable elements by row, rebuilt on render (the tabs are row 0 when there are any). */
  private grid: HTMLElement[][] = [];
  /** What left / right does on a focused setting, and the sliders to keep up to date. */
  private steps = new Map<HTMLElement, (d: -1 | 1) => void>();
  private sliders: NonNullable<Built['slider']>[] = [];
  /** Rows' text that changes by itself (MenuRow.ticking), redrawn in place. */
  private ticking: (() => void)[] = [];
  private asking: Ask | null = null;
  private fr = 0;
  private fc = 0;
  private padFocus = false;
  private fresh = false;
  private keys = (e: KeyboardEvent) => this.onKey(e);
  onClose: () => void = () => {};

  constructor(private hooks: MenuHooks) {
    this.el.className = 'garage tableroom menu-modal';
    this.el.hidden = true;
    this.box.className = 'garage-box tr-box mm-box';
    this.el.appendChild(this.box);
    // (A click on the dimmed screen around the box does nothing: only back or the way-out button close it.)
    // The mouse moved or pressed: the controller's focus goes (the mouse's hover shows instead).
    for (const ev of ['mousemove', 'pointerdown'] as const) this.el.addEventListener(ev, () => { if (this.padFocus && !this.asking) { this.padFocus = false; this.showFocus(); } });
    document.body.appendChild(this.el);
  }

  get isOpen(): boolean { return !this.el.hidden; }

  /** Shows `render`'s content, focus on row `at` (the tabs being row 0 where there are any). */
  open(render: () => MenuContent, at = 0): void {
    const was = this.isOpen;
    this.renderFn = render;
    this.asking = null;
    this.sig = '';
    this.fr = at;
    this.fc = 0;
    this.fresh = true;
    this.refresh();
    this.fresh = false;
    if (was) return;
    this.el.hidden = false;
    window.addEventListener('keydown', this.keys, true);
    this.hooks.opened();
  }

  close(): void {
    if (!this.isOpen) return;
    this.el.hidden = true;
    window.removeEventListener('keydown', this.keys, true);
    this.renderFn = null;
    this.content = null;
    this.asking = null;
    this.padFocus = false;
    this.onClose();
    this.onClose = () => {};
    this.hooks.closed();
  }

  /** Asks first: `text`, with `no` focused and `yes` beside it. Back is no. */
  ask(text: string, yes: string, onYes: () => void, no = 'Cancel'): void {
    this.asking = { text, yes, no, onYes, fr: this.fr, fc: this.fc };
    this.fr = this.fc = 0;
    this.padFocus = true;
    this.sig = '';
    this.refresh();
  }

  private answer(yes: boolean): void {
    const a = this.asking;
    if (!a) return;
    this.asking = null;
    this.fr = a.fr;
    this.fc = a.fc;
    this.sig = '';
    if (yes) a.onYes();
    this.refresh();
  }

  /** Controller (and arrow key) navigation. */
  nav(c: NavCmd): void {
    if (c === 'back') {
      uiSound('back');
      if (this.asking) { this.answer(false); return; }
      const b = this.content?.back;
      if (b) b(); else this.close();
      return;
    }
    // LB / RB: the tab before or after.
    if (c === 'zoomIn' || c === 'zoomOut') {
      const tabs = this.content?.tabs;
      if (!tabs?.length || this.asking) return;
      const i = (tabs.findIndex((t) => t.active) + (c === 'zoomIn' ? 1 : -1) + tabs.length) % tabs.length;
      uiSound('move');
      tabs[i].onClick();
      this.fr = 0;
      this.fc = i;
      this.showFocus();
      return;
    }
    if (!this.grid.length) return;
    if (!this.padFocus) { this.padFocus = true; this.showFocus(); return; }
    // Left / right on the tabs: the tab before or after.
    if ((c === 'left' || c === 'right') && this.fr === 0 && this.content?.tabs?.length && !this.asking) { this.nav(c === 'left' ? 'zoomOut' : 'zoomIn'); return; }
    const at = this.grid[this.fr]?.[this.fc];
    if (c === 'ok') { at?.click(); return; }
    if (c === 'use' || c === 'turn') return;
    // Left / right on a setting changes it.
    const step = at && this.steps.get(at);
    if (step && (c === 'left' || c === 'right')) { step(c === 'left' ? -1 : 1); return; }
    uiSound('move');
    if (c === 'up' || c === 'down') {
      this.fr = (this.fr + (c === 'up' ? -1 : 1) + this.grid.length) % this.grid.length;
      this.fc = Math.min(this.fc, this.grid[this.fr].length - 1);
    } else {
      const n = this.grid[this.fr].length;
      this.fc = Math.max(0, Math.min(n - 1, this.fc + (c === 'left' ? -1 : 1)));
    }
    this.showFocus();
  }

  private onKey(e: KeyboardEvent): void {
    if (this.hooks.capturing()) return;
    const t = e.target as HTMLElement | null;
    if (t?.matches?.('input:not([type=range]), textarea, select')) return;
    const c = KEYS[e.code];
    if (!c) return;
    e.preventDefault();
    e.stopPropagation();
    // Held: up and down run through the list, left and right keep changing a setting.
    const stepping = (c === 'left' || c === 'right') && this.padFocus && this.steps.has(this.grid[this.fr]?.[this.fc]);
    if (!e.repeat || c === 'up' || c === 'down' || stepping) this.nav(c);
  }

  private showFocus(): void {
    for (const el of this.box.querySelectorAll('.focus')) el.classList.remove('focus');
    if (!this.padFocus) return;
    this.fr = Math.max(0, Math.min(this.fr, this.grid.length - 1));
    const row = this.grid[this.fr];
    if (!row) return;
    this.fc = Math.min(this.fc, row.length - 1);
    const el = row[this.fc];
    el.classList.add('focus');
    el.scrollIntoView({ block: 'nearest' });
  }

  /** Re-renders only when the content actually changed (keeps clicks, hover and scroll stable);
   *  sliders are brought up to date in place. */
  refresh(): void {
    if (!this.renderFn) return;
    const c = this.renderFn();
    this.content = c;
    const sig = JSON.stringify([c, this.asking?.text], (_k, v) => (typeof v === 'function' ? undefined : v));
    if (sig === this.sig) {
      for (const s of this.sliders) { const v = s.get(); if (Number(s.input.value) !== v) s.input.value = String(v); s.out.textContent = s.format(v); }
      for (const t of this.ticking) t();
      return;
    }
    // The same screen redrawn (a setting switched, a key rebound) keeps its place in the list.
    const view = `${c.title}/${c.tabs?.find((t) => t.active)?.label ?? ''}`;
    const scroll = this.sig && view === this.view ? this.box.querySelector('.mm-body')?.scrollTop ?? 0 : 0;
    this.view = view;
    this.sig = sig;
    this.grid = [];
    this.steps.clear();
    this.sliders = [];
    this.ticking = [];
    this.box.innerHTML = '';
    this.box.appendChild(this.top(c));
    if (c.tabs && !this.asking) this.box.appendChild(this.tabs(c.tabs));
    const body = document.createElement('div');
    body.className = 'mm-body';
    if (this.asking) this.askBox(body, this.asking);
    else {
      if (c.leadingRows) this.appendRows(body, c.leadingRows);
      if (c.html) body.insertAdjacentHTML('beforeend', c.html);
      if (c.controls) {
        body.append(c.controls);
        for (const row of c.controls.querySelectorAll('[data-menu-row]')) {
          const buttons = Array.from(row.querySelectorAll<HTMLButtonElement>('button:enabled'));
          if (buttons.length) this.grid.push(buttons);
        }
      }
      this.appendRows(body, c.rows);
    }
    this.box.appendChild(body);
    body.scrollTop = scroll;
    this.showFocus();
  }

  private top(c: MenuContent): HTMLElement {
    const top = document.createElement('div');
    top.className = 'tr-top';
    top.innerHTML = '<div class="tr-title"><h2></h2><span></span></div><button class="tr-leave" type="button"></button>';
    top.querySelector('h2')!.textContent = c.title;
    top.querySelector('span')!.textContent = c.subtitle ?? '';
    const out = top.querySelector<HTMLButtonElement>('.tr-leave')!;
    out.textContent = c.closeText ?? 'Close';
    if (out.textContent === '✕') { out.classList.add('mm-x'); out.setAttribute('aria-label', 'Close'); }
    out.addEventListener('click', () => this.nav('back'));
    return top;
  }

  private appendRows(body: HTMLElement, rows: MenuRow[]): void {
    let group = '';
    for (const r of rows) {
      if (r.group && r.group !== group) {
        group = r.group;
        const g = document.createElement('div');
        g.className = 'mm-group';
        g.textContent = group;
        body.appendChild(g);
      }
      const { row, built } = buildRow(r, () => this.refresh());
      body.appendChild(row);
      const live = (get: (() => string) | undefined, at: HTMLElement | null) => {
        if (get && at) this.ticking.push(() => { const t = get(); if (at.textContent !== t) at.textContent = t; });
      };
      live(r.ticking, row.querySelector<HTMLElement>('.mm-val'));
      live(r.sub ? undefined : r.tickingSub, row.querySelector<HTMLElement>('.mm-nm small'));
      if (!built) continue;
      // A click puts the focus where it was (a redraw then keeps it there).
      const fr = this.grid.length;
      built.focus.forEach((f, fc) => f.addEventListener('pointerdown', () => { this.fr = fr; this.fc = fc; }));
      this.grid.push(built.focus);
      if (built.step) for (const f of built.focus) this.steps.set(f, built.step);
      if (built.slider) this.sliders.push(built.slider);
    }
  }

  private askBox(body: HTMLElement, a: Ask): void {
    const box = document.createElement('div');
    box.className = 'mm-ask';
    const p = box.appendChild(document.createElement('p'));
    p.textContent = a.text;
    const buttons = box.appendChild(document.createElement('div'));
    const focus = [a.no, a.yes].map((text, i) => {
      const b = buttons.appendChild(document.createElement('button'));
      b.type = 'button';
      b.className = `mm-slot${i ? ' yes' : ''}`;
      b.textContent = text;
      b.addEventListener('click', () => { uiSound(i ? 'choose' : 'back'); this.answer(i === 1); });
      return b;
    });
    body.appendChild(box);
    this.grid.push(focus);
  }

  private tabs(tabs: MenuTab[]): HTMLElement {
    const bar = document.createElement('nav');
    bar.className = 'mm-tabs';
    const focusables: HTMLElement[] = [];
    for (const t of tabs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `mm-tab${t.active ? ' on' : ''}`;
      b.textContent = t.label;
      b.addEventListener('click', () => { if (!t.active) uiSound('move'); t.onClick(); });
      bar.appendChild(b);
      focusables.push(b);
    }
    this.grid.push(focusables);
    if (this.fresh) this.fc = Math.max(0, tabs.findIndex((t) => t.active));
    return bar;
  }
}
