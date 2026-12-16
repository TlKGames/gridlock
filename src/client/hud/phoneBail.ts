// The phone's Bail app (hud/phone.ts; server systems/bail.ts): everyone else in the game doing
// time, their bail and when they're out. Post it from your bank, in full (refunded on appearance or
// legacy release) or through a bondsman (a cut, kept). The one bailed is told who paid.
import { bondFor } from '../../shared/hardcore';
import type { NavCmd } from '../game/input';
import { others, postBail } from './bailRows';
import { realLeft, timeLeft } from './chargeSheet';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

export class BailApp {
  private sel = 0;

  /** Your bank balance (the phone pays from the bank), set by the game. */
  constructor(private bank: () => number) {}

  reset(): void { this.sel = 0; }

  /** Two rows a prisoner: in full, through a bondsman. */
  private rows(): { who: number; bond: boolean; name: string; sub: string; price: number }[] {
    return others().flatMap(([who, name, bail, until, court]) => [
      { who, bond: false, name: `${name}`, sub: court ? 'Refunded on appearance only' : `Out in ${timeLeft(until)} (${realLeft(until)}) · bail, back to you later`, price: bail },
      { who, bond: true, name: `${name}`, sub: 'Through a bondsman, not refunded', price: bondFor(bail) },
    ]);
  }

  /** The time left counts down. */
  tick(): boolean { return others().length > 0; }

  nav(c: NavCmd): boolean {
    if (c === 'back') return false;
    const rows = this.rows(), n = rows.length;
    if (c === 'ok' && rows[this.sel]) postBail(rows[this.sel].who, rows[this.sel].bond);
    else if (n && (c === 'down' || c === 'right')) this.sel = (this.sel + 1) % n;
    else if (n && (c === 'up' || c === 'left')) this.sel = (this.sel - 1 + n) % n;
    return true;
  }

  draw(box: HTMLElement, redraw: () => void): void {
    const rows = this.rows(), bank = this.bank();
    this.sel = Math.min(this.sel, Math.max(0, rows.length - 1));
    box.innerHTML = `<div class="ph-title">Bail</div>`
      + (rows.length ? `<div class="ph-empty">Bank ${$(bank)}</div>` : '<div class="ph-empty">Nobody in this game is doing time.</div>');
    rows.forEach((r, i) => {
      const el = document.createElement('button');
      el.className = `ph-row${i === this.sel ? ' on' : ''}${bank < r.price ? ' off' : ''}`;
      el.innerHTML = `<span>${esc(r.name)}</span><div class="ph-preview">${esc(r.sub)}</div><em>${$(r.price)}</em>`;
      el.tabIndex = -1;
      el.addEventListener('click', () => { this.sel = i; postBail(r.who, r.bond); redraw(); });
      box.appendChild(el);
    });
  }
}
