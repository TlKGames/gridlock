// Keep the opening artwork visible while the title and the real city camera warm up together.
import type { Menu } from './menu';
import { loadAt } from './loadBar';

/** The longest the artwork holds the menu back (ms), from the start or from coming back to the tab. */
const HOLD_MAX = 9000;
/** Once the city has drawn, the longest it may take to settle (ms). */
const SETTLE_MAX = 2000;
/** Frames at least this often (ms) count as settled: ten frames a second will do on a phone. */
const SETTLED_GAP = 100;
/** ...for this long (ms). */
const SETTLED_FOR = 300;

export class TitleOpening {
  private timer = 0;
  private previous: number | null = null;
  private steadySince = 0;
  private hasFrame = false;
  /** Called once the menu is in view and the city has drawn (or failed to): lobby.ts then warms
   *  the game behind them, which mustn't slow the city's own first frame. */
  onReveal: (() => void) | null = null;
  private cityDone = false;
  private clearCity = false;
  private waitingForCity = false;
  get needsPresentation(): boolean { return !this.finished || this.waitingForCity; }
  get finished(): boolean { return !this.front.inert; }

  constructor(private front: HTMLElement, private menu: Pick<Menu, 'paused'>) {
    menu.paused = true;
    front.classList.add('fr-warming');
    document.addEventListener('visibilitychange', this.visible);
    this.visible();
  }

  // A stalled download or a persistently slow renderer must still let the player reach Settings.
  private visible = (): void => {
    clearTimeout(this.timer);
    this.previous = null;
    if (!document.hidden) this.timer = window.setTimeout(() => this.reveal('timeout'), this.hasFrame ? SETTLE_MAX : HOLD_MAX);
  };

  /** Called when the previous city draw completed, including time spent on the GPU. */
  presented(now: number, clear = true): void {
    if (!this.needsPresentation || document.hidden) return;
    this.clearCity = clear;
    if (!this.hasFrame) {
      performance.mark('front:present');
      loadAt(1);
      this.hasFrame = true;
      this.front.classList.remove('fr-warming');
      // The city's up: a slow phone gets a short while to settle, not the whole hold.
      if (!this.finished) {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => this.reveal('timeout'), SETTLE_MAX);
      }
    }
    if (this.finished) {
      // The menu is usable already. Only replace its artwork once the dip to black is over.
      if (clear) {
        this.front.classList.remove('fr-fallback');
        this.waitingForCity = false;
      }
      return;
    }
    // Start the quiet interval over after a hitch.
    if (this.previous === null || now - this.previous > SETTLED_GAP) this.steadySince = now;
    this.previous = now;
    if (now - this.steadySince >= SETTLED_FOR) this.reveal('steady');
  }

  reveal(reason: 'steady' | 'timeout' | 'error' | 'join'): void {
    if (reason === 'error') {
      // The renderer can also fail after the menu has opened.
      this.front.classList.add('fr-fallback');
      this.waitingForCity = false;
    }
    if (this.finished) return;
    if (reason === 'timeout' && !this.clearCity) {
      this.front.classList.add('fr-fallback');
      this.waitingForCity = true;
    }
    clearTimeout(this.timer);
    document.removeEventListener('visibilitychange', this.visible);
    this.front.classList.remove('fr-warming');
    this.front.inert = false;
    loadAt(1);
    this.menu.paused = false;
    performance.mark('front:reveal', { detail: reason });
    if (reason === 'error') this.cityDone = true;
    this.settled();
  }

  /** The backdrop drew the city's first frame (front/backdrop.ts), before or after the reveal. */
  cityDrawn(): void {
    this.cityDone = true;
    this.settled();
  }

  /** The menu's in view and the city's drawn: the warm-up can start. */
  private settled(): void {
    if (!this.finished || !this.cityDone) return;
    this.onReveal?.();
    this.onReveal = null;
  }
}
