// Keep the opening artwork visible while the title and the real city camera warm up together.
import type { Menu } from './menu';

export class TitleOpening {
  private timer = 0;
  private previous: number | null = null;
  private steadySince = 0;
  private hasFrame = false;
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
    if (!document.hidden) this.timer = window.setTimeout(() => this.reveal('timeout'), 12000);
  };

  /** Called when the previous city draw completed, including time spent on the GPU. */
  presented(now: number, clear = true): void {
    if (!this.needsPresentation || document.hidden) return;
    this.clearCity = clear;
    if (!this.hasFrame) {
      performance.mark('front:present');
      this.hasFrame = true;
      this.front.classList.remove('fr-warming');
    }
    if (this.finished) {
      // The menu is usable already. Only replace its artwork once the dip to black is over.
      if (clear) {
        this.front.classList.remove('fr-fallback');
        this.waitingForCity = false;
      }
      return;
    }
    // At a 30 Hz target, tolerate a missed refresh but start the quiet interval over after a hitch.
    if (this.previous === null || now - this.previous > 70) this.steadySince = now;
    this.previous = now;
    if (now - this.steadySince >= 450) this.reveal('steady');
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
    this.menu.paused = false;
    performance.mark('front:reveal', { detail: reason });
  }
}
