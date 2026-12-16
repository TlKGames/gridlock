// Doing time (Jail Time: shared/hardcore.ts, server systems/jail.ts): a small booking slip under the
// wanted stars while you're inside (the sentence, and the time left counting down), and the full
// charge sheet in the game's menu box when you use your cell: each charge with its count, the
// stars you were caught at, the sentence and the time left. The sentence comes from the server's
// 'fate' message, which the browser also keeps with the character (lobby/characterStore.ts).
import type { Conduct } from '../../shared/parole';
import { chargeLines, GAME_DAY_MS, type Sentence } from '../../shared/hardcore';
import { SERVICES } from '../../shared/packs';
import type { Rect } from '../../shared/math';
import type { City, Place } from '../../shared/world/cityTypes';
import { bailRows, ownBail } from './bailRows';
import type { MenuContent, MenuRow } from './menuModal';
import './chargeSheet.css';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Time left in game time, as a sentence is counted: "2 days 16 hrs", "5 hrs", "40 min". */
export function timeLeft(until: number, now = Date.now()): string {
  const days = Math.max(0, until - now) / GAME_DAY_MS;
  const d = Math.floor(days), h = Math.floor((days - d) * 24), m = Math.floor((days * 24 * 60) % 60);
  if (d) return `${plural(d, 'day', 'days')}${h ? ` ${plural(h, 'hr', 'hrs')}` : ''}`;
  return h ? plural(h, 'hr', 'hrs') : `${Math.max(1, m)} min`;
}

/** The same, in real time: "about 64 min", "about 5 hr 36 min". */
export function realLeft(until: number, now = Date.now()): string {
  const m = Math.max(1, Math.ceil((until - now) / 60000));
  return m < 90 ? `about ${m} min` : `about ${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`;
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
const inRect = (r: Rect, x: number, y: number) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1;

export class JailCard {
  /** The sentence you're serving, or null (free). */
  sentence: Sentence | null = null;
  private root = document.createElement('div');
  private left: HTMLElement;
  private real: HTMLElement;
  private shown = '';
  /** Your cell as a place to use (game/interact.ts, verb 'cell'), while you're standing in it. */
  private spot: Place | null = null;
  /** The sheet's asking whether you're sure you'll check out (server/checkOut.ts). */
  private asking = false;
  private playing = false;
  onSheetChange: () => void = () => {};
  onBreakout: (tile: number, revision: number) => void = () => {};
  /** Checks out, for good (game.ts sends it). */
  onCheckOut: () => void = () => {};

  constructor(parent: HTMLElement, private city: City) {
    this.root.className = 'jail-slip';
    this.root.hidden = true;
    this.root.innerHTML = '<b></b><span class="js-days"></span><span class="js-left"><i>Out in</i> <em></em><small></small></span>';
    this.left = this.root.querySelector('em')!;
    this.real = this.root.querySelector('small')!;
    parent.appendChild(this.root);
  }

  /** The jail's name (the city's interior the sentence is served in). */
  private jailName(): string {
    const k = this.sentence?.jail;
    return (k !== undefined ? this.city.interiors[k]?.place.name : undefined) ?? 'Jail';
  }

  set(s: Sentence | null): void {
    this.sentence = s && s.until > Date.now() ? s : null;
    this.root.hidden = !this.sentence;
    this.shown = '';
    if (!this.sentence) return;
    this.root.querySelector('b')!.textContent = this.jailName();
    this.root.querySelector('.js-days')!.textContent = (this.sentence.remand ? 'Remand limit ' : 'Sentence ') + days(this.sentence.days);
  }

  /** Every frame: the time left (true when it's moved on a second). */
  update(): void {
    if (!this.sentence) return;
    const t = timeLeft(this.sentence.until), r = realLeft(this.sentence.until);
    if (t + r === this.shown) return;
    this.shown = t + r;
    this.left.textContent = t;
    this.real.textContent = r;
  }

  /** Your cell, while you're inside and standing in it (any locked cell: the server may have moved
   *  you to a free one). */
  cellAt(x: number, y: number): Place | null {
    if (!this.sentence) return null;
    for (const i of this.city.interiors) {
      const c = i.cells?.find((r) => inRect(r, x, y));
      if (!c) continue;
      const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2;
      if (this.spot?.x !== cx || this.spot.y !== cy) this.spot = { id: -1, lot: -1, verb: 'cell', spec: -1, x: cx, y: cy, name: 'Charge sheet' };
      return this.spot;
    }
    return null;
  }

  /** The charge sheet as it opens (not still asking). */
  opened(): void { this.asking = false; this.playing = false; }

  private puzzle(s: Sentence): MenuContent {
    const b = s.breakout, rows: MenuRow[] = [];
    const back = () => { this.playing = false; this.onSheetChange(); };
    if (b?.left) {
      for (let y = 0; y < 3; y++) rows.push({
        name: 'Row ' + (y + 1),
        slots: [0, 1, 2].map(x => {
          const tile = y * 3 + x, lit = !!(b.mask & (1 << tile));
          return { text: (tile + 1) + (lit ? ' ON' : ' OFF'), active: lit, onClick: () => this.onBreakout(tile, b.revision) };
        }),
      });
      return { title: 'Lights out', subtitle: this.jailName(),
        html: '<div class="breakout-instructions">Turn every tile off. Each tap flips the tile and its neighbors above, below, left and right.</div>' +
          '<div class="breakout-moves">' + b.left + (b.left === 1 ? ' move left' : ' moves left') + '</div>',
        rows, back, closeText: 'Back' };
    }
    const seconds = Math.max(0, Math.ceil(((b?.retry ?? 0) - Date.now()) / 1000));
    rows.push({ name: seconds ? 'Try again in ' + seconds + 's' : 'Start puzzle', disabled: !!seconds,
      sub: 'Five moves to turn all nine tiles off. Failure means a one-minute wait.',
      onClick: () => this.onBreakout(-1, b?.revision ?? 0) });
    rows.push({ name: 'Return to charge sheet', onClick: back });
    return { title: b ? 'Attempt failed' : 'Break out of prison', subtitle: this.jailName(),
      html: '<div class="breakout-instructions">Escape without paying bail. You get a permanent felony and three wanted stars for at least one minute.</div>',
      rows, back, closeText: 'Back' };
  }

  /** The charge sheet, in the menu box; your bail on it, paid from `bank` (hud/bailRows.ts), and
   *  checking out early, asked once. */
  sheet(bank: number, court: MenuRow[] = [], conduct?: Conduct): MenuContent {
    const s = this.sentence;
    if (!s) return { title: 'Charge sheet', subtitle: 'Time served', rows: [] };
    if (this.asking) return { title: 'Check out early?', subtitle: this.jailName(), closeText: '✕', rows: [
      { name: 'Check out', sub: 'This character\'s done for good. Everything they own stays behind.', onClick: () => { this.asking = false; this.onCheckOut(); } },
      { name: 'Not now', onClick: () => { this.asking = false; } },
    ] };
    const prison = s.jail === undefined ? undefined : this.city.interiors[s.jail];
    const canEscape = prison && SERVICES[prison.place.spec]?.jail?.breakout;
    if (canEscape && this.playing) return this.puzzle(s);
    const charges = chargeLines(s.charges);
    const rows: MenuRow[] = charges.length
      ? charges.map((c) => ({ name: c.label, fixed: `×${c.n}`, group: 'Charges' }))
      : [{ name: 'No felonies charged', group: 'Charges', disabled: true }];
    if (s.stars) rows.push({ name: 'Wanted when caught', fixed: '★'.repeat(s.stars), group: 'Charges' });
    rows.push(
      ...court,
      { name: court.length ? 'Remand limit' : 'Sentence', fixed: days(s.days), group: 'Time' },
      { name: 'Time left', ticking: () => timeLeft(s.until), tickingSub: () => realLeft(s.until), group: 'Time' },
    );
    if (conduct) {
      const remaining = Math.ceil((conduct.required - conduct.served) / 60);
      rows.push({ group: 'Good behavior', name: conduct.denied ? 'Early release unavailable' :
        s.remand ? 'Credit toward review' : remaining > 0 ? 'Review in about ' + remaining + ' min' : 'Review pending',
        sub: conduct.denied ?? (s.remand ? 'Stay in custody to keep credit at sentencing.' :
          'Stay connected. Fights, contraband or escape attempts disqualify you.') });
    }
    if (canEscape) rows.push({ name: s.breakout?.left ? 'Resume breakout' : 'Attempt breakout',
      group: 'Breakout', sub: 'Lights out · Five moves · Escape adds a felony and three stars', onClick: () => { this.playing = true; } });
    const own = ownBail();
    if (own) rows.push(...bailRows(own, bank, `Bail · ${bank.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} in the bank`));
    rows.push({ name: 'Check out early', gap: true, onClick: () => { this.asking = true; } });
    return { title: 'Charge sheet', subtitle: this.jailName(), closeText: '✕', rows };
  }
}
