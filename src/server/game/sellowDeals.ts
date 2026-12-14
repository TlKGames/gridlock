// Players selling to players in the property app (PLAN section O, Sellow slice 4). An owner lists
// anything of theirs (a home, a firm, a property, a ranch, a zoo: sellow.ts) at their own price;
// other players make offers. An offer's money is held from the buyer's bank (then pocket) the moment
// it's made, so the owner can accept it whether or not the buyer's about. The owner gets a text, and
// accepts or turns it down in the app: accepted, the place is the buyer's (each source's transfer)
// and the money the owner's; turned down, withdrawn, out of date (RULES.listings.offerHours) or the
// listing gone, it goes back. Money owed to a player who's away waits till they're back.
import { RULES } from '../../shared/packs';
import type { Player } from './entities';
import { textTo } from './missions/cell';
import { type Market, ownerOf, transfer } from './sellow';
import type { World } from './world';

/** An owner's price on a listing of theirs. */
export interface Ask { key: string; owner: string; price: number }
/** A player's offer on one: held money, until when (absolute game minute). */
export interface Offer { id: number; key: string; from: string; amount: number; until: number; terms?: string }
export interface SavedDeals { asks: Ask[]; offers: Offer[]; due: [string, number][]; next: number }

export type DealOp = 'ask' | 'withdraw' | 'offer' | 'unoffer' | 'accept' | 'decline';
export const DEAL_OPS: readonly string[] = ['ask', 'withdraw', 'offer', 'unoffer', 'accept', 'decline'];

const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');

export class SellowDeals {
  private asks = new Map<string, Ask>();
  private offers: Offer[] = [];
  /** Money going back to players who are away, paid when they're next in town. */
  private due = new Map<string, number>();
  private next = 1;
  /** These players' listings or offers changed: their app, money and save. */
  onChange: (keys: string[]) => void = () => {};

  constructor(private w: World, private market: () => Market, saved?: SavedDeals) {
    for (const a of saved?.asks ?? []) this.asks.set(a.key, a);
    this.offers = [...(saved?.offers ?? [])];
    for (const [k, v] of saved?.due ?? []) this.due.set(k, v);
    this.next = saved?.next ?? 1;
  }

  save(): SavedDeals { return { asks: [...this.asks.values()], offers: this.offers, due: [...this.due], next: this.next }; }

  private now(): number { return this.w.gameDay * 1440 + Math.floor(this.w.gameMinutes); }
  private online(key: string): Player | undefined { for (const pl of this.w.players.values()) if (pl.ownerKey === key) return pl; return undefined; }
  private name(key: string): string { return this.market().ownerName(key); }
  private text(key: string, body: string): void { const pl = this.online(key); if (pl) textTo(pl, RULES.listings.name, body); }

  /** Pays a player: into their bank now, or when they're next in town (rent too: rentals.ts). */
  credit(key: string, amount: number): void {
    const pl = this.online(key);
    if (pl) pl.bank += amount;
    else this.due.set(key, (this.due.get(key) ?? 0) + amount);
  }

  /** Claim only settled credits, before the returning player's first save and rent check.
   *  Still-held bids stay in escrow until the normal offer checks release them. */
  claimDue(pl: Player): boolean {
    const amount = this.due.get(pl.ownerKey);
    if (amount === undefined) return false;
    this.due.delete(pl.ownerKey);
    pl.bank += amount;
    this.w.notify('money', `+${$(amount)} from ${RULES.listings.name} while you were away`, pl);
    return true;
  }

  /** An offer's money goes back to who made it, and it's gone. */
  private refund(o: Offer, why: string): void {
    this.offers = this.offers.filter((x) => x !== o);
    this.credit(o.from, o.amount);
    this.text(o.from, `Your offer of ${$(o.amount)} ${why}. The money's back in your bank.`);
  }

  // Only a home bid requires terms. Older saves have no proof of consent.
  private stale(o: Offer, m: Market): boolean {
    return o.key.startsWith('home:') && (!o.terms || o.terms !== m.housing?.offerTerms(Number(o.key.slice(5)), o.from));
  }

  private refundChanged(m: Market, touched: Set<string>): void {
    for (const o of this.offers) {
      if (!this.stale(o, m)) continue;
      this.refund(o, 'was cancelled because the rental terms changed');
      touched.add(o.from);
      const ask = this.asks.get(o.key);
      if (ask) touched.add(ask.owner);
    }
  }

  /** Cancel immediately, even if the seller then restores the old price. */
  rentalChange(keys: string[]): void {
    const touched = new Set(keys);
    this.refundChanged(this.market(), touched);
    this.onChange([...touched]);
  }

  /** A character started over (server/startOver.ts): their listings come down (offers on them go
   *  back to who made them), their own offers and what they're owed are gone. */
  release(key: string): void {
    const touched = new Set<string>([key]);
    for (const a of [...this.asks.values()]) {
      if (a.owner !== key) continue;
      this.asks.delete(a.key);
      for (const o of this.offersOn(a.key)) { this.refund(o, "fell through: it's no longer for sale"); touched.add(o.from); }
    }
    this.offers = this.offers.filter((o) => o.from !== key);
    this.due.delete(key);
    this.onChange([...touched]);
  }

  askOf(key: string): Ask | undefined { return this.asks.get(key); }
  /** The ids of the listed ones from one source (`prefix` 'firm:'...). */
  listed(prefix: string): number[] { return [...this.asks.keys()].filter((k) => k.startsWith(prefix)).map((k) => Number(k.slice(prefix.length))); }
  offersOn(key: string): Offer[] { return this.offers.filter((o) => o.key === key); }

  /** A player lists, withdraws, offers, takes back an offer, accepts or turns one down. Error or null. */
  act(pl: Player, op: DealOp, key: string, amount?: number, id?: number, terms?: string): string | null {
    const me = pl.ownerKey, m = this.market(), mine = ownerOf(m, key) === me, ask = this.asks.get(key);
    const money = Math.round(Number(amount));
    switch (op) {
      case 'ask': {
        if (!mine) return 'That isn\'t yours.';
        if (!(money > 0)) return 'Name a price.';
        this.asks.set(key, { key, owner: me, price: money });
        this.onChange([me]);
        return null;
      }
      case 'withdraw': {
        if (!mine || !ask) return 'You haven\'t listed it.';
        this.asks.delete(key);
        const gone = this.offersOn(key);
        for (const o of gone) this.refund(o, 'fell through: the listing was taken down');
        this.onChange([me, ...gone.map((o) => o.from)]);
        return null;
      }
      case 'offer': {
        if (!ask || mine) return 'It isn\'t listed for sale.';
        if (!(money > 0)) return 'Name an amount.';
        const current = key.startsWith('home:') ? m.housing?.offerTerms(Number(key.slice(5)), me) : undefined;
        if (key.startsWith('home:') && (!current || current !== terms)) return 'Review the current rental terms before offering.';
        const old = this.offers.find((o) => o.key === key && o.from === me), back = old?.amount ?? 0;
        if (pl.bank + pl.cash + back < money) return `You need ${$(money)} to hand.`;
        if (old) { this.offers = this.offers.filter((o) => o !== old); pl.bank += back; }
        const fromBank = Math.min(pl.bank, money);
        pl.bank -= fromBank; pl.cash -= money - fromBank;
        this.offers.push({ id: this.next++, key, from: me, amount: money, terms: current, until: this.now() + RULES.listings.offerHours * 60 });
        this.text(ask.owner, `${pl.name} offers ${$(money)} for your listing (asking ${$(ask.price)}). Accept or decline it in ${RULES.listings.name}.`);
        this.onChange([me, ask.owner]);
        return null;
      }
      case 'unoffer': {
        const o = this.offers.find((x) => x.key === key && x.from === me);
        if (!o) return 'You have no offer on it.';
        this.offers = this.offers.filter((x) => x !== o);
        pl.bank += o.amount;
        this.onChange([me, ...(ask ? [ask.owner] : [])]);
        return null;
      }
      case 'accept':
      case 'decline': {
        const o = this.offers.find((x) => x.id === Number(id));
        if (!o || ownerOf(m, o.key) !== me) return 'No such offer.';
        if (op === 'decline') { this.refund(o, 'was turned down'); this.onChange([me, o.from]); return null; }
        if (this.stale(o, m)) {
          this.refund(o, 'was cancelled because the rental terms changed');
          this.onChange([me, o.from]);
          return 'Rental terms changed. The offer was refunded.';
        }
        this.offers = this.offers.filter((x) => x !== o);
        this.asks.delete(o.key);
        transfer(m, o.key, o.from, o.amount);
        pl.bank += o.amount;
        this.w.notify('money', `Sold to ${this.name(o.from)}: +${$(o.amount)} to the bank`, pl);
        this.text(o.from, `${pl.name} accepted your offer of ${$(o.amount)}. It's yours.`);
        const rest = this.offersOn(o.key);
        for (const x of rest) this.refund(x, 'fell through: it sold to someone else');
        this.onChange([me, o.from, ...rest.map((x) => x.from)]);
        return null;
      }
    }
  }

  /** Every so often: offers out of date go back, listings whose owner sold up some other way come
   *  down. */
  update(): void {
    const now = this.now(), m = this.market(), touched = new Set<string>();
    this.refundChanged(m, touched);
    for (const o of this.offers) if (now >= o.until) { this.refund(o, 'ran out'); touched.add(o.from); }
    for (const a of [...this.asks.values()]) {
      if (ownerOf(m, a.key) === a.owner) continue;
      this.asks.delete(a.key);
      touched.add(a.owner);
      for (const o of this.offersOn(a.key)) { this.refund(o, 'fell through: it\'s no longer for sale'); touched.add(o.from); }
    }
    if (touched.size) this.onChange([...touched]);
  }
}
