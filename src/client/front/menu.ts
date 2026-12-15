// The front end's menu (docs/FRONTEND.md): one column of rows on the left, screens stacked as you go
// in (each slides in from the left; back slides it away), and beside the column a panel on whatever
// row has focus. Mouse, keyboard and a pad all drive it: up / down between rows, left / right to
// change an option, Enter / A to choose, Esc / B to go back. A row that destroys something is held.
// A long list pages: PageUp / PageDown and LB / RB a page of rows, Home / End to either end; the
// right stick scrolls a long panel.
import { Pad, PAD } from '../game/gamepad';

export interface Row {
  label: string;
  /** A second line under the label (a game's mode and players, say); a function where it follows
   *  something typed in another row (Menu.resub). */
  sub?: string | (() => string);
  /** An option's choice, on the right; ◂ ▸ change it. */
  value?: () => string;
  /** A color shown beside the choice (a color option's). */
  swatch?: () => string;
  step?: (dir: -1 | 1) => void;
  /** Called when the row takes focus (the builder turns its camera to the part). */
  onFocus?: () => void;
  act?: () => void;
  /** Hold to choose (deleting). */
  hold?: boolean;
  /** Grayed and passed over: nothing to do here right now. */
  off?: boolean;
  /** A text box in the row (a game's code); Enter hands it over. */
  input?: { placeholder: string; max: number; value?: string; enter: (text: string) => void; change?: (text: string) => void; wide?: boolean };
  /** A small heading above this row, starting a group. */
  group?: string;
  /** What A on a controller does on a text row, where there's no keyboard (pick a code letter by letter). */
  padAct?: () => void;
  /** What the panel beside the menu shows while this row has focus. */
  detail?: () => HTMLElement | null;
  /** The Back row the menu adds at the foot of every screen but the first. */
  back?: boolean;
  /** A line to read (an update's), not a choice: plain type, as long as it runs. */
  text?: boolean;
  /** A small tag on the right (a roadmap item's state); `hot` lights it in the accent color. */
  badge?: { text: string; hot?: boolean };
}

export interface Screen {
  title: string;
  rows(): Row[];
  /** Called a few times a second: true redraws (lists that change on their own). */
  tick?(): boolean;
  /** When it comes to the top (pushed, or back to it), and when it's taken off the stack. */
  enter?(): void;
  leave?(): void;
  /** Another screen pushed on top of it (enter is called again when it's back on top). */
  cover?(): void;
  /** Going back from it: true when the screen has dealt with it (asked first), so it stays. */
  back?(): boolean;
  /** It shows the character itself (the builder's stage): the one beside the menus steps aside. */
  ownFigure?: boolean;
}

const HOLD_S = 0.9;
/** Rows a page (PageUp / PageDown, LB / RB) moves. */
const PAGE = 8;
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };

export class Menu {
  private stack: { s: Screen; sel: number }[] = [];
  private rows: Row[] = [];
  private els: HTMLElement[] = [];
  private head: HTMLElement;
  private list: HTMLElement;
  private col: HTMLElement;
  private pad = new Pad();
  private repeat = 0;
  private heldDir = '';
  /** When a held row was taken hold of (the frame's clock, ms; 0: none is), and by what. */
  private holding = 0;
  private holdBy: 'key' | 'pad' | 'pointer' | '' = '';
  /** The last frame's time (ms): steps go by real time, however fast the frames come. */
  private last = 0;
  private ticker = 0;
  private raf = 0;
  /** The text box of the focused row, when it has one. */
  private box: HTMLInputElement | null = null;
  /** Which row (depth:index) the panel was last shown for. */
  private detailFor = '';
  active = true;
  /** Set while something else takes the input (waiting for a key to bind): the menu ignores it. */
  paused = false;
  /** Plays the menu's sounds (front/uiSound.ts). */
  sound: (s: 'move' | 'choose' | 'back') => void = () => {};
  /** Another screen came to the top (the character beside the menus follows: front/portrait.ts). */
  onScreen: () => void = () => {};

  constructor(root: HTMLElement, private detail: HTMLElement) {
    this.col = root;
    this.head = root.appendChild(el('h2', 'fr-head'));
    // The screen's title is a way back too (on a phone it carries the back arrow: front/phone.css).
    this.head.addEventListener('click', () => { if (!this.paused) this.back(); });
    this.list = root.appendChild(el('div', 'fr-rows'));
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => { if (e.key === 'Enter' && this.holdBy === 'key') this.letGo(); });
    // A mouse button or a finger: let go anywhere, or the browser takes the touch over (a scroll).
    for (const ev of ['pointerup', 'pointercancel'] as const) window.addEventListener(ev, () => { if (this.holdBy === 'pointer') this.letGo(); });
    this.raf = requestAnimationFrame(this.frame);
  }

  get screen(): Screen | undefined { return this.stack[this.stack.length - 1]?.s; }
  /** Every screen on the stack, the first one first. */
  get screens(): Screen[] { return this.stack.map((x) => x.s); }

  push(s: Screen): void { this.screen?.cover?.(); this.stack.push({ s, sel: 0 }); s.enter?.(); this.draw(true); }
  /** Back a screen (unless the screen keeps you: it asks first). */
  back(): void { if (this.stack.length > 1) { this.sound('back'); if (!this.screen?.back?.()) this.pop(); } }
  /** Off the stack whatever it says (it already asked). */
  pop(): void {
    if (this.stack.length < 2) return;
    this.stack.pop()!.s.leave?.();
    this.screen?.enter?.();
    this.draw(true);
  }
  /** Back to the first screen. */
  home(): void {
    while (this.stack.length > 1) this.stack.pop()!.s.leave?.();
    this.screen?.enter?.();
    this.draw(true);
  }
  refresh(): void { this.draw(false); }
  /** Moves the highlight to row `i` of this screen (its rows having moved about: an update closed above it). */
  select(i: number): void {
    const top = this.top;
    if (!top || !this.rows.length) return;
    top.sel = this.usable(Math.max(0, Math.min(this.rows.length - 1, i)), 1);
    this.focus();
  }
  /** Rewrites the second lines that follow something being typed, leaving the rows (and the text
   *  box with the caret) as they are. */
  resub(): void {
    this.rows.forEach((r, i) => {
      if (typeof r.sub !== 'function') return;
      const small = this.els[i]?.querySelector('.fr-label small');
      if (small) small.textContent = r.sub();
    });
  }

  /** The menu's done (off into a game): every screen leaves. */
  stop(): void {
    cancelAnimationFrame(this.raf);
    this.active = false;
    while (this.stack.length) this.stack.pop()!.s.leave?.();
  }

  private get top() { return this.stack[this.stack.length - 1]; }

  private draw(slide: boolean): void {
    const top = this.top;
    if (!top) return;
    const typing = this.box && document.activeElement === this.box ? this.box.value : null;
    // Every screen past the first ends with a Back row: the mouse and a pad's A reach it as well as
    // Esc and B (up from the first row wraps round to it).
    this.rows = this.stack.length > 1 ? [...top.s.rows(), { label: '‹ Back', back: true, act: () => this.back() }] : top.s.rows();
    top.sel = this.usable(Math.min(top.sel, this.rows.length - 1), 1);
    this.head.textContent = top.s.title;
    // Past the first screen the rows are a list (smaller type), not the title screen's big menu.
    this.col.classList.toggle('sub', this.stack.length > 1);
    if (this.stack.length === 1) this.list.style.setProperty('--title-rows', String(Math.max(1, this.rows.length)));
    this.list.innerHTML = '';
    this.els = [];
    this.box = null;
    this.rows.forEach((r, i) => {
      if (r.group) this.list.appendChild(el('div', 'fr-group', r.group));
      const b = el('div', `fr-row${r.off ? ' off' : ''}${r.input ? ' entry' : ''}${r.back ? ' back' : ''}${r.text ? ' text' : ''}${r.hold ? ' hold' : ''}`);
      b.style.setProperty('--i', String(Math.min(i, 14))); // (a long list's rows past the first screenful come in together)
      const text = b.appendChild(el('div', 'fr-label'));
      // (Beside the label, so the line under it keeps the column's whole width.)
      if (r.badge) text.appendChild(el('em', `fr-badge${r.badge.hot ? ' hot' : ''}`, r.badge.text));
      text.appendChild(el(r.text ? 'p' : 'span', '', r.label));
      if (r.label.length > 36) b.classList.add('long-label');
      const sub = typeof r.sub === 'function' ? r.sub() : r.sub;
      if (sub) text.appendChild(el('small', '', sub));
      if (r.value) {
        if (r.label.length > 18) b.classList.add('binding');
        const v = b.appendChild(el('div', 'fr-value'));
        // ‹ › only where there's a choice to step through.
        const left = el('button', 'fr-step', '‹'), right = el('button', 'fr-step', '›');
        if (r.step) v.appendChild(left);
        const val = v.appendChild(el('span', '', r.value()));
        if (r.swatch) { const chip = el('i', 'fr-chip'); chip.style.background = r.swatch(); val.prepend(chip); }
        if (r.step) v.appendChild(right);
        left.addEventListener('click', (e) => { e.stopPropagation(); this.step(i, -1); });
        right.addEventListener('click', (e) => { e.stopPropagation(); this.step(i, 1); });
      }
      if (r.input) {
        const box = b.appendChild(document.createElement('input'));
        box.className = `fr-box${r.input.wide ? ' wide' : ''}`; box.maxLength = r.input.max; box.placeholder = r.input.placeholder;
        box.addEventListener('input', () => r.input!.change?.(box.value));
        box.autocomplete = 'off'; box.spellcheck = false;
        box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); r.input!.enter(box.value); } });
        box.value = r.input.value ?? '';
        if (i === top.sel) { this.box = box; if (typing !== null) box.value = typing; }
      }
      if (r.hold) b.appendChild(el('i', 'fr-fill'));
      b.addEventListener('mouseenter', () => { if (!this.paused && !r.off && top.sel !== i) { top.sel = i; this.focus(); this.sound('move'); } });
      b.addEventListener('pointerdown', (e) => { if (!this.paused && r.hold && !r.off && e.button === 0) { top.sel = i; this.focus(); this.grab('pointer'); } });
      // A long press on a phone would open the browser's menu over a held row instead.
      if (r.hold) b.addEventListener('contextmenu', (e) => e.preventDefault());
      b.addEventListener('click', () => { if (!this.paused && !r.hold && !r.off) { top.sel = i; this.choose(); } });
      this.list.appendChild(b);
      this.els.push(b);
    });
    // Rows slide in with a new screen; a redraw in place (a setting changed) just shows the new values.
    if (slide) { this.col.classList.remove('in'); void this.col.offsetWidth; this.col.classList.add('in'); this.detailFor = ''; }
    else this.col.classList.remove('in');
    this.focus();
    if (slide) this.onScreen();
  }

  /** The nearest row from `i` (going `dir`) that can be chosen. */
  private usable(i: number, dir: 1 | -1): number {
    const n = this.rows.length;
    for (let k = 0; k < n; k++) { const j = (((i + dir * k) % n) + n) % n; if (!this.rows[j].off) return j; }
    return Math.max(0, i);
  }

  private focus(): void {
    const top = this.top!;
    this.els.forEach((c, i) => c.classList.toggle('on', i === top.sel));
    this.els[top.sel]?.scrollIntoView({ block: 'nearest' });
    const row = this.rows[top.sel];
    row?.onFocus?.();
    this.detail.innerHTML = '';
    const d = row?.detail?.();
    // The panel rises in for a new row, not when the same row's panel is redrawn.
    const k = `${this.stack.length}:${top.sel}`;
    if (d) {
      this.detail.appendChild(d);
      if (k !== this.detailFor) { this.detail.classList.remove('in'); void this.detail.offsetWidth; this.detail.classList.add('in'); }
    }
    this.detailFor = k;
    const box = this.els[top.sel]?.querySelector('input') ?? null;
    this.box = box;
    if (box) box.focus(); else if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  }

  private move(dir: 1 | -1): void {
    const top = this.top;
    if (!top || !this.rows.length) return;
    const was = top.sel;
    top.sel = this.usable(top.sel + dir, dir);
    this.focus();
    if (top.sel !== was) this.sound('move');
  }

  /** A page of rows up or down (to the first or last, `by` past either end), never wrapping round. */
  private jump(by: number): void {
    const top = this.top, dir = by < 0 ? -1 : 1;
    if (!top || !this.rows.length) return;
    const was = top.sel, to = Math.max(0, Math.min(this.rows.length - 1, top.sel + by));
    let j = to;
    while (this.rows[j]?.off) j += dir;
    if (!this.rows[j]) for (j = to; this.rows[j]?.off; j -= dir);
    if (!this.rows[j]) return;
    top.sel = j;
    this.focus();
    if (top.sel !== was) this.sound('move');
  }

  private step(i: number, dir: -1 | 1): void {
    const r = this.rows[i];
    if (!r?.step || r.off) return;
    r.step(dir);
    this.sound('move');
    this.draw(false);
  }

  private choose(pad = false): void {
    const r = this.rows[this.top?.sel ?? -1];
    if (!r || r.off) return;
    // Out of the text box first: a redraw keeps what's typed in a focused box, which would undo the action.
    if (pad && r.padAct) { this.box?.blur(); this.sound('choose'); r.padAct(); return; }
    if (r.input && this.box) { r.input.enter(this.box.value); return; }
    if (r.act) { if (!r.back) this.sound('choose'); r.act(); } else if (r.step) this.step(this.top!.sel, 1);
  }

  private grab(by: 'key' | 'pad' | 'pointer'): void { this.holding = performance.now(); this.holdBy = by; }
  private letGo(): void { this.holding = 0; this.holdBy = ''; this.fill(0); }
  private fill(k: number): void {
    const f = this.els[this.top?.sel ?? -1]?.querySelector<HTMLElement>('.fr-fill');
    if (f) f.style.transform = `scaleX(${k})`;
  }

  private key(e: KeyboardEvent): void {
    if (!this.active || this.paused || e.repeat && e.key === 'Enter') return;
    const typing = e.target instanceof HTMLInputElement;
    const r = this.rows[this.top?.sel ?? -1];
    switch (e.key) {
      case 'ArrowUp': this.move(-1); break;
      case 'ArrowDown': this.move(1); break;
      case 'ArrowLeft': if (typing) return; this.step(this.top?.sel ?? -1, -1); break;
      case 'ArrowRight': if (typing) return; this.step(this.top?.sel ?? -1, 1); break;
      case 'PageUp': this.jump(-PAGE); break;
      case 'PageDown': this.jump(PAGE); break;
      case 'Home': if (typing) return; this.jump(-Infinity); break;
      case 'End': if (typing) return; this.jump(Infinity); break;
      case 'Enter': if (r?.hold) this.grab('key'); else this.choose(); break;
      case 'Escape': this.back(); break;
      case 'Backspace': if (typing) return; this.back(); break;
      default: return;
    }
    e.preventDefault();
  }

  private frame = (now: number): void => {
    const dt = this.last ? Math.min(0.25, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    this.pad.poll();
    const p = this.pad;
    if (p.connected && !this.paused) {
      const dir = p.rawHeld(PAD.up) || p.ly < -0.5 ? 'up' : p.rawHeld(PAD.down) || p.ly > 0.5 ? 'down'
        : p.rawHeld(PAD.left) || p.lx < -0.5 ? 'left' : p.rawHeld(PAD.right) || p.lx > 0.5 ? 'right' : '';
      if (dir !== this.heldDir) { this.heldDir = dir; this.repeat = 0.38; if (dir) this.dir(dir); }
      else if (dir && (this.repeat -= dt) <= 0) { this.repeat = 0.11; this.dir(dir); }
      if (p.rawPressed(PAD.a)) { if (this.rows[this.top?.sel ?? -1]?.hold) this.grab('pad'); else this.choose(true); }
      if (p.rawReleased(PAD.a) && this.holdBy === 'pad') this.letGo();
      if (p.rawPressed(PAD.b)) this.back();
      if (p.rawPressed(PAD.lb)) this.jump(-PAGE);
      if (p.rawPressed(PAD.rb)) this.jump(PAGE);
      const panel = this.detail.querySelector<HTMLElement>('.fr-card');
      if (panel && Math.abs(p.ry) > 0.25) panel.scrollTop += p.ry * 16;
    }
    if (this.holding > 0) {
      const held = (now - this.holding) / 1000;
      this.fill(Math.min(1, held / HOLD_S));
      if (held >= HOLD_S) { this.letGo(); this.sound('choose'); this.rows[this.top!.sel]?.act?.(); }
    }
    if (now - this.ticker > 500) { this.ticker = now; if (this.screen?.tick?.()) this.draw(false); }
    if (this.active) this.raf = requestAnimationFrame(this.frame);
  };

  private dir(d: string): void {
    // No screen up (?play= goes straight in): a pad's stick has nothing to move.
    if (!this.top) return;
    if (d === 'up') this.move(-1); else if (d === 'down') this.move(1);
    else this.step(this.top!.sel, d === 'left' ? -1 : 1);
  }
}
