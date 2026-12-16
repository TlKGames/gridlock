// The body shop's garage (GTA-style): stopping on the pad fades the screen, your car goes in (it
// vanishes from the street), and the garage opens with your car on a turntable to spin (drag, or the
// zoom controls). A list of what can be done to this car (hud/garageMenu.ts: Paint, then whatever
// parts it takes); under a heading its parts, each shown on the car as you go through them, bought
// once and swapped back for nothing after. Paint's Color is a new coat (the color chips): the booth
// fills with mist and the car comes out of it in the new paint.
import { rating, ratingClass } from '../../shared/race';
import { type CarMods, type RaceClass, type GarageHeading, PAINT_SHOP, PALETTE, PALETTE_NAMES, VEHICLES } from '../../shared/packs';
import { lookCode, withPart } from '../../shared/garage';
import type { NavCmd } from '../game/input';
import { GarageScene } from '../render/garageScene';
import { headingRows, money, type Row, topRows } from './garageMenu';

export interface GarageVisit {
  shop: string;
  pit?: boolean;
  classes?: RaceClass[];
  stillHere?: () => boolean;
  type: number;            // vehicle type
  /** A new coat's price. */
  price: number;
  wanted: boolean;
  /** As the server has them now: its paint (palette index), your money, what's been done to it. */
  color: () => number;
  cash: () => number;
  mods: () => CarMods | undefined;
  /** A new coat ('respray': a palette index, '' a surprise the server picks) or a part ('mod': its id). */
  buy: (kind: 'respray' | 'mod', id: string) => void;
  close: () => void;
}

type Level = 'top' | 'list' | 'colors';
const COLS = 6;
const FADE_MS = 220;
const SPRAY_MS = 2300;

export class PaintGarage {
  private root: HTMLElement;
  private fade: HTMLElement;
  private scene: GarageScene | null = null;
  private visit: GarageVisit | null = null;
  private level: Level = 'top';
  private heading: GarageHeading | null = null;
  private row = 0;
  private topRow = 0;
  private chip = 0;
  private busy = false;
  private raf = 0;
  private last = 0;
  private seen = '';
  private keys = (e: KeyboardEvent) => this.onKey(e);

  constructor() {
    this.fade = document.createElement('div');
    this.fade.className = 'screen-fade';
    document.body.appendChild(this.fade);
    this.root = document.createElement('div');
    this.root.className = 'garage';
    this.root.hidden = true;
    document.body.appendChild(this.root);
  }

  get isOpen(): boolean { return !!this.visit; }

  /** Fades to black, opens the garage, fades back in. */
  open(v: GarageVisit): void {
    if (this.visit) return;
    this.visit = v;
    Object.assign(this, { level: 'top', heading: null, row: 0, topRow: 0, busy: false, seen: '' });
    void this.blackout(() => {
      this.root.innerHTML = '<div class="garage-box"><canvas class="garage-view"></canvas><div class="garage-side"></div></div>';
      this.root.hidden = false;
      this.scene = new GarageScene(this.root.querySelector('canvas')!);
      this.refresh();
      window.addEventListener('keydown', this.keys, true);
      this.last = performance.now();
      let check = 0;
      const loop = () => {
        const now = performance.now();
        this.scene?.render(Math.min(0.1, (now - this.last) / 1000));
        // What the server says changed (a part bought, the money, a coat): shown as it lands.
        if (now - check > 250) { check = now; this.refresh(); }
        this.last = now;
        this.raf = requestAnimationFrame(loop);
      };
      loop();
    });
  }

  /** Drives out: fade, close, fade back to the street. */
  leave(): void {
    if (!this.visit || this.busy) return;
    const v = this.visit;
    this.busy = true;
    void this.blackout(() => {
      cancelAnimationFrame(this.raf);
      window.removeEventListener('keydown', this.keys, true);
      this.scene?.dispose();
      this.scene = null;
      this.root.hidden = true;
      this.root.innerHTML = '';
      this.visit = null;
      this.busy = false;
      v.close();
    });
  }

  /** Black for a beat while `during` swaps what's on screen. */
  private async blackout(during: () => void): Promise<void> {
    this.fade.classList.add('on');
    await new Promise((r) => setTimeout(r, FADE_MS));
    during();
    await new Promise((r) => setTimeout(r, 60));
    this.fade.classList.remove('on');
  }

  /** Controller (and the game's back button) while the garage is open. */
  nav(c: NavCmd): void {
    if (c === 'zoomIn') this.scene?.spinBy(0.35);
    else if (c === 'zoomOut') this.scene?.spinBy(-0.35);
    else if (this.busy) return;
    else if (c === 'back') this.back();
    else if (this.level === 'colors') {
      if (c === 'ok') this.spray(String(this.chip));
      else this.pickChip(PAINT_SHOP[PAINT_SHOP.indexOf(this.chip) + (c === 'up' ? -COLS : c === 'down' ? COLS : c === 'left' ? -1 : c === 'right' ? 1 : 0)] ?? -1);
    }
    else if (c === 'ok') this.choose(this.row);
    else if (c === 'up' || c === 'down') this.select(this.row + (c === 'up' ? -1 : 1));
  }

  private onKey(e: KeyboardEvent): void {
    const map: Record<string, NavCmd> = {
      ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
      Enter: 'ok', KeyE: 'ok', Space: 'ok', Backspace: 'back', KeyZ: 'zoomOut', KeyX: 'zoomIn',
    };
    const c = map[e.code];
    if (!c) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat || c === 'zoomIn' || c === 'zoomOut' || c === 'up' || c === 'down') this.nav(c);
  }

  /** Up a level; from the headings, out of the garage. */
  private back(): void {
    if (this.level === 'colors') { this.level = 'list'; this.row = 0; }
    else if (this.level === 'list') { this.level = 'top'; this.heading = null; this.row = this.topRow; }
    else { this.leave(); return; }
    this.draw();
  }

  private rows(): Row[] {
    const v = this.visit!, spec = VEHICLES[v.type];
    if (this.level === 'top') return topRows(spec, v.pit);
    if (this.level === 'list' && this.heading) return headingRows(spec, this.heading, v.mods(), v.cash(), v.price);
    return [];
  }

  private select(i: number): void {
    const n = this.rows().length;
    if (!n) return;
    this.row = Math.max(0, Math.min(n - 1, i));
    this.draw();
  }

  /** Opens a heading or the chips, or fits a part (paying if the car hasn't had it). */
  private choose(i: number): void {
    const r = this.rows()[i];
    if (!r) return;
    this.row = i;
    if (r.heading) { this.topRow = i; this.heading = r.heading; this.level = 'list'; this.row = 0; }
    else if (r.colors) { this.level = 'colors'; this.chip = Math.max(0, this.visit!.color()); }
    else if (r.part && !r.fitted) {
      if (r.short) { this.flash(); return; }
      this.visit!.buy('mod', r.part.id);
    }
    this.draw();
  }

  private pickChip(i: number): void {
    if (!PAINT_SHOP.includes(i)) return;
    this.chip = i;
    this.draw();
  }

  private spray(id: string): void {
    const v = this.visit;
    if (!v || this.busy) return;
    if (v.cash() < v.price) { this.flash(); return; }
    this.busy = true;
    const before = v.color();
    v.buy('respray', id);
    this.scene?.spray(() => {
      // A chosen color is known now; a surprise shows once the server has applied it.
      if (id !== '') this.showCar(Number(id));
      else this.waitForPaint(before);
    });
    setTimeout(() => { this.busy = false; if (this.visit === v) { this.level = 'list'; this.row = 0; this.draw(); } }, SPRAY_MS);
  }

  private waitForPaint(before: number, tries = 12): void {
    const v = this.visit;
    if (!v) return;
    if (v.color() !== before) { this.showCar(v.color()); return; }
    if (tries > 0) setTimeout(() => this.waitForPaint(before, tries - 1), 80);
  }

  /** Not enough money: the price flashes. */
  private flash(): void {
    const el = this.root.querySelector<HTMLElement>('.gm-row.on .gm-right, .garage-price');
    if (!el) return;
    el.classList.remove('short');
    void el.offsetWidth;
    el.classList.add('short');
  }

  /** Redraws when what the server has changed. */
  private refresh(): void {
    const v = this.visit;
    if (!v || this.busy) return;
    if (v.stillHere && !v.stillHere()) { this.leave(); return; }
    const now = JSON.stringify([v.color(), v.cash(), v.mods()]);
    if (now !== this.seen) { this.seen = now; this.draw(); }
  }

  /** The car as it would be: the chip you're on, or the part you're on fitted. */
  private showCar(color?: number): void {
    const v = this.visit!, spec = VEHICLES[v.type], mods = v.mods();
    const part = this.level === 'list' ? this.rows()[this.row]?.part : undefined;
    const paint = color ?? (this.level === 'colors' ? this.chip : v.color());
    this.scene?.setCar(v.type, paint, lookCode(spec, part ? withPart(mods, part) : mods));
  }

  private draw(): void {
    const v = this.visit, side = this.root.querySelector<HTMLElement>('.garage-side');
    if (!v || !side) return;
    if (!this.busy) this.showCar();
    const rows = this.rows(), cash = v.cash();
    const sub = v.pit ? (this.heading?.name ?? 'Parts only · Stop in a marked bay')
      : this.level === 'top' ? (v.wanted ? 'Paint, parts and bodywork. A new coat and the cops lose you.' : 'Paint, parts and bodywork.')
      : this.level === 'colors' ? 'Paint · Color' : this.heading?.name ?? '';
    const note = this.level === 'colors' ? `${PALETTE_NAMES[this.chip] ?? ''}${this.chip === v.color() ? ' · current' : ''}` : rows[this.row]?.blurb ?? '';
    side.innerHTML = `<h2></h2><p class="garage-sub"></p>
      ${this.level === 'colors' ? '<div class="garage-chips"></div>' : '<div class="gm-list"></div>'}
      <div class="garage-name"></div><div class="gs-cash">${v.pit ? '<div class="pit-rating"></div>' : ''}${money(cash)}</div>
      <div class="garage-actions">${this.level === 'colors'
        ? `<button class="primary spray">Spray <span class="garage-price">${money(v.price)}</span></button><button class="surprise">Surprise me</button>` : ''}
        <button class="out">${this.level === 'top' ? 'Drive out' : 'Back'}</button></div>`;
    if (v.pit) {
      const spec = VEHICLES[v.type], mods = v.mods(), part = rows[this.row]?.part;
      const current = rating(spec, mods);
      const preview = part ? rating(spec, withPart(mods, part)) : current;
      const label = (n: number) => (ratingClass(n, v.classes)?.name ?? 'Rating') + ' ' + n;
      side.querySelector('.pit-rating')!.textContent = label(current) + (current === preview ? '' : ' → ' + label(preview));
    }
    side.querySelector('h2')!.textContent = v.shop;
    side.querySelector('.garage-sub')!.textContent = sub;
    side.querySelector('.garage-name')!.textContent = note;
    side.querySelector('.out')!.addEventListener('click', () => !this.busy && this.back());
    if (this.level === 'colors') {
      const chips = side.querySelector('.garage-chips')!;
      for (const i of PAINT_SHOP) {
        const b = document.createElement('button');
        b.className = 'chip' + (i === this.chip ? ' on' : '');
        b.style.background = PALETTE[i];
        b.title = PALETTE_NAMES[i] ?? PALETTE[i];
        b.addEventListener('click', () => !this.busy && this.pickChip(i));
        b.addEventListener('dblclick', () => this.spray(String(i)));
        chips.appendChild(b);
      }
      const spray = side.querySelector<HTMLButtonElement>('.spray')!;
      spray.disabled = cash < v.price;
      spray.addEventListener('click', () => this.spray(String(this.chip)));
      side.querySelector('.surprise')!.addEventListener('click', () => this.spray(''));
      return;
    }
    const list = side.querySelector('.gm-list')!;
    rows.forEach((row, i) => {
      const b = document.createElement('button');
      b.className = 'gm-row' + (i === this.row ? ' on' : '') + (row.fitted ? ' fitted' : row.owned && row.part ? ' owned' : '');
      b.innerHTML = '<span class="gm-label"></span><span class="gm-right"></span>';
      b.querySelector('.gm-label')!.textContent = row.label;
      const right = b.querySelector('.gm-right')!;
      right.textContent = row.right;
      if (row.short) right.classList.add('short');
      b.addEventListener('mouseenter', () => { if (this.row !== i && !this.busy) this.select(i); });
      b.addEventListener('click', () => !this.busy && this.choose(i));
      list.appendChild(b);
    });
  }
}
