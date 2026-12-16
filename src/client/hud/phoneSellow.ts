// The phone's property app (RULES.listings: Sellow in Bayhaven; server game/sellow.ts): every house,
// apartment, business and ranch or zoo in town in one list, yours first, then what's for sale, cheapest
// first. Three filters head it (what, where, what price), stepped with left / right. Pick a listing
// for its details: buy it (or sell yours), save it, or be taken there. An apartment says its
// building, floor and number. Bought, its page opens on yours. Saved listings are kept on this device.
import { areaText } from '../game/units';
import { RULES } from '../../shared/packs';
import type { C2S, SellowKind, SellowListing } from '../../shared/protocol';
import type { NavCmd } from '../game/input';
import { type Act, actionsOf, isRent, labelOf, priced, sendAct, startAmount, startRent, stepOf } from './phoneSellowActions';

export type SellowSend = (m: Extract<C2S, { t: 'sellow' }>) => void;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
/** A price band's edge, short: $50k, $1.5M. */
const short = (n: number) => (n >= 1e6 ? `$${+(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1000)}k`);
const SAVED = 'gridlock.sellow.saved';
/** "1st floor", "2nd floor", ... ("11th", "12th", "13th"). */
const floorName = (n: number): string => {
  const t = n % 100, s = t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s} floor`;
};
/** While the app's open, the list is asked for again this often (s): homes sell while you look. */
const FRESH = 10;

type Show = 'buildable' | 'all' | SellowKind | 'sale' | 'rent' | 'saved' | 'mine';
type Filter = 'show' | 'where' | 'price';
const FILTERS: Filter[] = ['show', 'where', 'price'];

const shows = (): Show[] => ['all', ...(Object.keys(RULES.listings.kinds) as SellowKind[]), 'sale', 'rent', 'buildable', 'saved', 'mine'];
const showName = (s: Show): string =>
  s === 'buildable' ? 'Can place gear' : s === 'all' ? 'Everything' : s === 'sale' ? 'For sale' : s === 'rent' ? 'For rent' : s === 'saved' ? 'Saved' : s === 'mine' ? 'Yours' : RULES.listings.kinds[s];
/** The price filter's bands: any, then between each of RULES.listings.bands. */
const bands = (): [number, number][] => {
  const b = RULES.listings.bands;
  return [[0, Infinity], ...[0, ...b].map((lo, i): [number, number] => [lo, b[i] ?? Infinity])];
};
const bandName = ([lo, hi]: [number, number]) =>
  hi === Infinity ? (lo ? `Over ${short(lo)}` : 'Any price') : lo ? `${short(lo)}–${short(hi)}` : `Under ${short(hi)}`;

function loadSaved(): string[] {
  try { const v = JSON.parse(localStorage.getItem(SAVED) ?? '[]'); return Array.isArray(v) ? v.filter((k) => typeof k === 'string') : []; } catch { return []; }
}

export class SellowApp {
  private all: SellowListing[] = [];
  private sel = 0;
  /** The listing being looked at (its key), or the list; and the row to go back to. */
  private viewing: string | null = null;
  private from = 0;
  private f: Record<Filter, number> = { show: 0, where: 0, price: 0 };
  private saved = new Set(loadSaved());
  /** Puts a waypoint on the map (the game's). */
  mark: (x: number, y: number) => void = () => {};
  /** A listing's photo (render/listingPhotos.ts): its data URL, or '' till it's taken. */
  photo: (l: SellowListing) => string = () => '';

  constructor(private send: SellowSend) {}

  /** Opened: back to the list, and a fresh one asked for. */
  open(): void { this.viewing = null; this.sel = 0; this.age = 0; this.send({ t: 'sellow', op: 'list' }); }

  /** Seconds since the list was last asked for. */
  private age = 0;
  /** Each frame it's on screen: a fresh list now and then. */
  tick(dt: number): void {
    if ((this.age += dt) < FRESH) return;
    this.age = 0;
    this.send({ t: 'sellow', op: 'list' });
  }

  /** Each district's market over the days kept (listings' `di`), oldest first. */
  private trends: number[][] = [];

  /** A list from the server; `open`, a listing you've just bought: its page, on "Take me there". */
  setList(list: SellowListing[], trends: number[][], open?: string): void {
    const previous = this.current();
    this.all = list;
    // Don't replace an action or change the rent under a pending click or controller press.
    const current = this.current();
    if (previous && ((previous.terms && current?.terms !== previous.terms) ||
        (!previous.mine && (previous.rentQuote !== current?.rentQuote || previous.rent !== current?.rent)))) {
      this.viewing = null;
      this.sel = this.from;
    }
    this.trends = trends;
    if (open && list.some((l) => l.key === open)) {
      if (this.viewing === null) this.from = this.sel;
      this.viewing = open;
      this.sel = Math.max(0, actionsOf(this.current()!).findIndex((a) => a.a === 'go'));
    }
    if (this.viewing !== null && !this.current()) this.viewing = null;
    this.clamp();
  }

  private current(): SellowListing | undefined { return this.all.find((l) => l.key === this.viewing); }
  private wheres(): string[] { return ['', ...[...new Set(this.all.map((l) => l.district))].sort()]; }
  private options(k: Filter): number { return k === 'show' ? shows().length : k === 'where' ? this.wheres().length : bands().length; }
  private value(k: Filter): string {
    const i = this.f[k];
    return k === 'show' ? showName(shows()[i]) : k === 'where' ? this.wheres()[i] || 'All of town' : bandName(bands()[i]);
  }

  /** The listings the filters let through: yours, then for sale (cheapest first), then the rest. */
  private shown(): SellowListing[] {
    const show = shows()[this.f.show], where = this.wheres()[this.f.where] ?? '', [lo, hi] = bands()[this.f.price] ?? [0, Infinity];
    const rank = (l: SellowListing) => (l.mine || l.renting ? 0 : l.close || l.rent !== undefined ? 1 : 2);
    return this.all.filter((l) => (show === 'all' || l.kind === show || (show === 'sale' && !!l.close) || (show === 'rent' && l.rent !== undefined && !l.mine)
      || (show === 'buildable' && !!l.canPlace)
      || (show === 'saved' && this.saved.has(l.key)) || (show === 'mine' && (!!l.mine || !!l.renting)))
      && (!where || l.district === where) && l.price >= lo && l.price < hi)
      .sort((a, b) => rank(a) - rank(b) || a.price - b.price);
  }

  /** The price on a listing's price row (listing yours, an offer on theirs), and on its rent row. */
  private amount = 0;
  private rent = 0;
  private amountFor(act: Act | undefined): number { return isRent(act) ? this.rent : this.amount; }

  private rows(): number { const l = this.current(); return l ? actionsOf(l).length : FILTERS.length + this.shown().length; }
  private clamp(): void { this.sel = Math.min(this.sel, Math.max(0, this.rows() - 1)); }

  private step(k: Filter, d: number): void {
    const n = this.options(k);
    this.f[k] = (this.f[k] + d + n) % n;
    this.clamp();
  }

  /** The D-pad and A; false when 'back' leaves the app (the phone goes home). */
  nav(c: NavCmd): boolean {
    if (c === 'back') { if (this.viewing === null) return false; this.viewing = null; this.sel = this.from; this.clamp(); return true; }
    const n = this.rows(), l = this.current(), side = c === 'left' ? -1 : c === 'right' ? 1 : 0;
    if (!l && this.sel < FILTERS.length && side) this.step(FILTERS[this.sel], side);
    else if (l && side && priced(actionsOf(l)[this.sel])) {
      const act = actionsOf(l)[this.sel], step = stepOf(l, act), v = Math.max(step, this.amountFor(act) + side * step);
      if (isRent(act)) this.rent = v; else this.amount = v;
    }
    else if (c === 'ok') this.choose(this.sel);
    else if (n && (c === 'down' || c === 'right')) this.sel = (this.sel + 1) % n;
    else if (n && (c === 'up' || c === 'left')) this.sel = (this.sel - 1 + n) % n;
    return true;
  }

  private choose(i: number): void {
    const l = this.current();
    if (!l) {
      if (i < FILTERS.length) { this.step(FILTERS[i], 1); return; }
      const pick = this.shown()[i - FILTERS.length];
      if (pick) { this.viewing = pick.key; this.from = i; this.sel = 0; this.amount = startAmount(pick); this.rent = startRent(pick); }
      return;
    }
    const act: Act | undefined = actionsOf(l)[i];
    if (act?.a === 'go') this.mark(l.x, l.y);
    else if (act?.a === 'save') {
      if (!this.saved.delete(l.key)) this.saved.add(l.key);
      try { localStorage.setItem(SAVED, JSON.stringify([...this.saved])); } catch { /* private mode: kept for the session */ }
    } else if (act) sendAct(this.send, act, l, this.amountFor(act));
  }

  draw(box: HTMLElement, redraw: () => void): void {
    const row = (i: number, html: string) => {
      const el = document.createElement('button');
      el.className = `ph-row${i === this.sel ? ' on' : ''}`;
      el.innerHTML = html;
      el.tabIndex = -1;
      el.addEventListener('click', () => {
        // A detached button must not select the same row on a replacement listing.
        if (l?.rentQuote && this.current()?.rentQuote !== l.rentQuote) return;
        this.sel = i; this.choose(i); redraw();
      });
      return el;
    };
    const l = this.current();
    if (!l) {
      box.innerHTML = `<div class="ph-title">${esc(RULES.listings.name)}</div>`;
      FILTERS.forEach((k, i) => box.appendChild(row(i, `<span>‹ ${esc(this.value(k))} ›</span>`)));
      const list = this.shown();
      if (!list.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">Nothing matches.</p>');
      list.forEach((it, i) => {
        const button = row(FILTERS.length + i, this.line(it));
        button.classList.add('ph-property');
        box.appendChild(button);
      });
      const on = list[this.sel - FILTERS.length];
      if (on) this.photo(on); // ready by the time it's opened
      return;
    }
    box.innerHTML = this.head(l);
    actionsOf(l).forEach((act, i) => box.appendChild(row(i, labelOf(act, l, this.amountFor(act), this.saved.has(l.key)))));
  }

  /** A listing in the list: name, then whose / what / where, and its price. */
  private line(l: SellowListing): string {
    const tag = l.renting ? 'You rent it' : l.mine ? (l.ask !== undefined ? `Yours, listed · ${l.offers?.length ?? 0} offer${l.offers?.length === 1 ? '' : 's'}` : l.tenant ? `Yours, rented to ${l.tenant}` : 'Yours')
      : l.terms ? (l.tenantRent !== undefined ? `Occupied · ${$(l.tenantRent)}/day` : 'Vacant')
      : l.close === 'offer' ? `${l.owner ?? ''}'s` : l.close ? '' : l.rent !== undefined ? 'For rent' : 'Not for sale';
    // An apartment says where in its building: "Apt 3A · 3rd floor · The Marlowe".
    const sub = (l.apt ? [tag, `Apt ${l.apt}`, floorName(l.floor ?? 1), l.building, l.district] : [tag, RULES.listings.kinds[l.kind], l.district])
      .filter(Boolean).join(' · ');
    const rentOnly = !l.mine && !l.close && l.rent !== undefined;
    return `<span class="ph-from">${this.saved.has(l.key) ? '★ ' : ''}${esc(l.name)}<small>${esc(sub)}</small></span><em>${rentOnly ? `${$(l.rent!)} a day` : $(l.ask ?? l.price)}</em>`;
  }

  /** Its Sellestimate, and how it's moved over the days kept: its district's market scaled to it. */
  private history(l: SellowListing): string {
    const series = this.trends[l.di] ?? [], now = series.at(-1) ?? 1;
    const values = series.map((f) => (l.estimate * f) / now);
    let chart = '', change = '';
    if (values.length > 1) {
      const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
      const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(28 - ((v - lo) / span) * 26).toFixed(1)}`).join(' ');
      chart = `<svg class="ph-chart" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${points}"/></svg>`;
      const pct = ((values.at(-1)! - values[0]) / values[0]) * 100;
      change = ` <em>${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% in ${values.length - 1} days</em>`;
    }
    return `<div class="ph-balance"><small>${esc(RULES.listings.estimateName)}</small><b>${$(l.estimate)}${change}</b>${chart}</div>`;
  }

  /** A listing's details. */
  private head(l: SellowListing): string {
    const fact = (k: string, v: string) => `<div class="ph-balance"><small>${esc(k)}</small><b>${esc(v)}</b></div>`;
    const photo = this.photo(l);
    return `<div class="ph-title">${esc(l.name)}</div>` +
      (photo ? `<img class="ph-photo" src="${photo}" alt="">` : '<div class="ph-photo"></div>') +
      fact(l.what, l.district) +
      (l.ask !== undefined ? fact(l.mine ? 'Your price' : 'Asking', $(l.ask)) : fact(l.mine ? 'Worth' : 'Price', $(l.price))) +
      (l.myOffer !== undefined ? fact('Your offer', $(l.myOffer)) : '') +
      (l.renting ? fact('Your rent', `${$(l.tenantRent ?? 0)} a day`) + (l.owed ? fact('Rent owed', $(l.owed)) : '')
        : l.tenant ? fact('Rented to',`${l.tenant} · ${$(l.tenantRent ?? 0)} a day`)
        : l.rent !== undefined ? fact(l.mine ? 'Up for rent' : 'Rent', `${$(l.rent)} a day`) : '') +
      (l.terms ? l.renting ? fact('At sale', 'Your lease ends · Stay here')
        : l.tenantRent !== undefined ? fact('Occupied', `${$(l.tenantRent)} a day`) + fact('At sale', 'No move-in · Lease stays')
        : fact('Vacant', l.rent !== undefined ? 'Ad ends · Move in' : 'Move in at sale') : '') +
      (l.canPlace === undefined ? '' : fact('Equipment', l.canPlace ? 'Can place gear' : 'No walk-in room')) +
      this.history(l) +
      (l.apt ? fact('Apartment', `${l.apt} · ${floorName(l.floor ?? 1)}`) + fact('Building', l.building ?? '') : '') +
      (l.area ? fact('Size', `${areaText(l.area)}${l.rooms ? ` · ${l.rooms} room${l.rooms > 1 ? 's' : ''}` : ''}`) : '') +
      (l.garage ? fact('Garage', `${l.garage} car${l.garage > 1 ? 's' : ''}`) : '') +
      (l.takings !== undefined ? fact('Takings a day', $(l.takings)) : '') +
      (l.staff !== undefined ? fact('Staff', String(l.staff)) : '') +
      (l.mine ? fact('Owner', 'You') : l.owner ? fact('Owner', l.owner) : '');
  }
}
