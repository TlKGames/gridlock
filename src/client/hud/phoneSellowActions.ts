// What you can do with a listing in the property app (hud/phoneSellow.ts): buy it or sell yours to
// the market, list yours for other players at your price, make an offer on theirs, answer the
// offers on yours (server game/sellowDeals.ts), rent a home, let yours or move out of one you rent
// (server game/rentals.ts), save it, or be taken there (your waypoint, to its front door). A price or rent is set on its row with
// left / right, a step at a time.
import { RULES } from '../../shared/packs';
import type { SellowListing } from '../../shared/protocol';
import type { SellowSend } from './phoneSellow';

export type Act =
  | { a: 'deal' | 'ask' | 'withdraw' | 'offer' | 'unoffer' | 'rent' | 'letout' | 'unlet' | 'leave' | 'save' | 'go' }
  | { a: 'accept' | 'decline'; id: number; who: string; amount: number };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

/** The rows under a listing's details, in order. */
export function actionsOf(l: SellowListing): Act[] {
  const out: Act[] = [];
  if (l.sell !== undefined || (l.close === 'app' && !l.mine)) out.push({ a: 'deal' });
  if (l.renting) out.push({ a: 'leave' });
  else if (l.rent !== undefined && !l.mine) out.push({ a: 'rent' });
  if (l.mine) {
    out.push({ a: 'ask' });
    if (l.ask !== undefined) {
      out.push({ a: 'withdraw' });
      for (const o of l.offers ?? []) out.push({ a: 'accept', id: o.id, who: o.from, amount: o.amount }, { a: 'decline', id: o.id, who: o.from, amount: o.amount });
    }
    if (l.key.startsWith('home:') && l.tenant === undefined) {
      out.push({ a: 'letout' });
      if (l.rent !== undefined) out.push({ a: 'unlet' });
    }
  } else if (l.close === 'offer') {
    out.push({ a: 'offer' });
    if (l.myOffer !== undefined) out.push({ a: 'unoffer' });
  }
  out.push({ a: 'save' }, { a: 'go' });
  return out;
}

/** Rows whose price steps with left / right; `rent` the ones that set a day's rent. */
export const priced = (act: Act | undefined): boolean => act?.a === 'ask' || act?.a === 'offer' || act?.a === 'letout';
export const isRent = (act: Act | undefined): boolean => act?.a === 'letout';

/** Where a price starts when the listing's opened: yours at your price (or its estimate), theirs at
 *  your offer (or their price). */
export const startAmount = (l: SellowListing): number => (l.mine ? l.ask ?? l.estimate : l.myOffer ?? l.ask ?? l.estimate);
/** Where a rent starts: yours at your rent, else what the market would ask a day. */
export const startRent = (l: SellowListing): number => l.rent ?? Math.max(10, Math.round((l.estimate * RULES.listings.rent.rate) / 10) * 10);

/** A price step: about 2% of what it's worth, in $500s; a rent's about 5% of the market's, in $10s. */
export const stepOf = (l: SellowListing, act?: Act): number => (isRent(act)
  ? Math.max(10, Math.round((startRent({ ...l, rent: undefined }) * 0.05) / 10) * 10)
  : Math.max(500, Math.round((l.estimate * 0.02) / 500) * 500));

export function labelOf(act: Act, l: SellowListing, amount: number, saved: boolean): string {
  switch (act.a) {
    case 'deal': return l.mine ? `Sell now<em>${$(l.sell ?? l.price)}</em>` : `Buy<em>${$(l.price)}</em>`;
    case 'ask': return `<span>‹ ${l.ask !== undefined ? 'Reprice' : 'List'} at ${$(amount)} ›</span>`;
    case 'withdraw': return 'Take it off the market';
    case 'offer': return `<span>‹ Offer ${$(amount)} ›</span>`;
    case 'unoffer': return `Take back your offer<em>${$(l.myOffer ?? 0)}</em>`;
    case 'accept': return `Accept ${esc(act.who)}<em>${$(act.amount)}</em>`;
    case 'decline': return `Decline ${esc(act.who)}`;
    case 'rent': return `Rent it<em>${$(l.rent ?? 0)} a day</em>`;
    case 'letout': return `<span>‹ ${l.rent !== undefined ? 'Change rent to' : 'Rent out at'} ${$(amount)} a day ›</span>`;
    case 'unlet': return 'Stop renting it out';
    case 'leave': return 'Move out';
    case 'save': return saved ? 'Saved ★' : 'Save';
    case 'go': return 'Take me there';
  }
}

/** Sends what a row does to the server (save and map are the app's own). */
export function sendAct(send: SellowSend, act: Act, l: SellowListing, amount: number): void {
  const key = l.key;
  switch (act.a) {
    case 'deal': send({ t: 'sellow', op: l.mine ? 'sell' : 'buy', key }); break;
    case 'offer': send({ t: 'sellow', op: 'offer', key, amount, terms: l.terms }); break;
    case 'ask': case 'letout': send({ t: 'sellow', op: act.a, key, amount }); break;
    case 'rent': send({ t: 'sellow', op: 'rent', key, amount: l.rent, rentQuote: l.rentQuote }); break;
    case 'withdraw': case 'unoffer': case 'unlet': case 'leave': send({ t: 'sellow', op: act.a, key }); break;
    case 'accept': case 'decline': send({ t: 'sellow', op: act.a, key, id: act.id }); break;
  }
}
