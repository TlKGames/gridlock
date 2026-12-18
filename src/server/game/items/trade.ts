// Handing things between players standing together: given outright, or offered for a price the
// other accepts (or not) within OFFER_SECONDS. Items and guns alike; nothing changes hands unless
// both are still there and the taker has room.
import { randomUUID } from 'node:crypto';
import { ITEMS, WEAPONS } from '../../../shared/packs';
import { type ItemOffer, Mode } from '../../../shared/protocol';
import type { Ped, Player } from '../entities';
import type { World } from '../world';
import { contents, find, type Gear, isBought, isGun, nameOf, type Thing, takeOff } from './gear';
import { arm, stowThing } from './gearGuns';

const setBought = (t: Thing, b: boolean) => {
  if (isGun(t)) { if (b) t.h.bought = true; else delete t.h.bought; } else if (b) t.bought = true; else delete t.bought;
};

/** Whether all `n` of a thing would fit on someone (tried on a copy of what they carry). */
function wouldTake(gear: Gear, t: Thing, n: number, bought: boolean): boolean {
  const copy = structuredClone(t);
  if (!isGun(copy)) copy.n = n;
  setBought(copy, bought); // paid items cannot stack onto found items
  return stowThing(structuredClone(gear), copy) === (isGun(copy) ? 1 : n);
}

/** How close (m) you must be to hand something over. */
const REACH = 4;
const OFFER_SECONDS = 30;

interface Offer { id: string; from: number; u: number; n: number; price: number; until: number; what: ItemOffer['item'] }

const standing = (w: World, pl: Player | undefined): Ped | undefined => {
  const p = pl && w.peds.get(pl.pid);
  return p && !p.dead && !p.vehicle && pl!.mode < Mode.Dead ? p : undefined;
};

/** Other players close enough to hand things to. */
export function nearPlayers(w: World, pl: Player): Player[] {
  const p = standing(w, pl);
  if (!p) return [];
  return [...w.players.values()].filter((o) => {
    const q = o !== pl && standing(w, o);
    return q && Math.hypot(q.body.x - p.body.x, q.body.y - p.body.y) < REACH;
  });
}

function taggedFish(t: Thing): boolean {
  if (isGun(t)) return false;
  if (t.catchId) return true;
  if (t.grids) for (const {t: item} of contents(t.grids)) if (!isGun(item) && item.catchId) return true;
  return false;
}

const label = (t: Thing, n: number) => `${nameOf(t)}${n > 1 ? ' ×' + n : ''}`;

export class Trades {
  /** Recipient player id -> what they're being offered. */
  private offers = new Map<number, Offer>();

  constructor(private w: World, private changed: (pl: Player) => void) {}

  /** What `pl` is being offered, as their inventory shows it. */
  offerTo(pl: Player): ItemOffer | null {
    const o = this.offers.get(pl.id), from = o && this.w.players.get(o.from);
    if (!o || !from) return null;
    return { id: o.id, from: from.id, name: from.name, item: o.what, price: o.price };
  }

  private partner(pl: Player, to: number): Player | string {
    const o = this.w.players.get(to);
    return o && nearPlayers(this.w, pl).includes(o) ? o : 'They need to be right here.';
  }

  /** Moves `n` of thing `u` from one player to another (`bought`: marked so, or not): how many went.
   *  What didn't fit goes back. */
  private hand(from: Player, to: Player, u: number, n: number, bought?: boolean): number {
    const found = find(from.gear, u);
    if (!found) return 0;
    const at = found.at, placed = 'grid' in at ? { ...at.grid.at[at.k] } : undefined;
    const moved = takeOff(from.gear, u, n);
    if (!moved) return 0;
    const wasBought = isBought(moved);
    if (bought !== undefined) setBought(moved, bought);
    const got = stowThing(to.gear, moved, this.w.peds.get(to.pid));
    const left = isGun(moved) ? 1 - got : moved.n - got;
    if (left > 0) {
      // Restore the exact source slot/stack on rejection, not another stow attempt that might
      // merge a duplicate gun or fail to put a full backpack back where it was.
      setBought(moved, wasBought);
      if (found.t !== moved && !isGun(found.t)) found.t.n += left;
      else {
        if (!isGun(moved)) moved.n = left;
        if ('slot' in at) from.gear.slots[at.slot] = moved;
        else at.grid.at.splice(at.k, 0, { ...placed!, t: moved });
      }
    }
    const p = this.w.peds.get(from.pid); if (p) arm(from.gear, p);
    return got;
  }

  give(pl: Player, u: number, n: number, to: number): string | null {
    const o = this.partner(pl, to);
    if (typeof o === 'string') return o;
    const f = find(pl.gear, u);
    if (!f) return 'Nothing there.';
    const t = f.t, k = this.hand(pl, o, u, n); // a present's as kept as it was
    if (k < 1) return `${o.name} can't carry that.`;
    this.w.notify('info', `${pl.name} gave you ${label(t, k)}`, o);
    this.changed(pl); this.changed(o);
    return null;
  }

  offer(pl: Player, u: number, n: number, to: number, price: number): string | null {
    const o = this.partner(pl, to);
    if (typeof o === 'string') return o;
    const f = find(pl.gear, u);
    if (!f || !Number.isInteger(price) || price < 0 || price > 10_000_000) return 'Nothing there.';
    const t = f.t, k = isGun(t) ? 1 : Math.min(n, t.n);
    const what: ItemOffer['item'] = isGun(t) ? { id: WEAPONS[t.h.w].id, n: 1, gun: true as const } : { id: ITEMS[t.i].id, n: k };
    if (taggedFish(t)) what.taggedFish = true;
    this.offers.set(o.id, { id: randomUUID(), from: pl.id, u, n: k, price, until: this.w.time + OFFER_SECONDS, what });
    this.w.notify('info', `${pl.name} offers you ${label(t, k)} for $${price.toLocaleString('en-US')}: press I`, o);
    this.changed(o);
    return null;
  }

  answer(pl: Player, offerId: string | undefined, accept: boolean): string | null {
    const o = this.offers.get(pl.id);
    // A delayed click must never consume a replacement, even with identical terms.
    if (o && o.id !== offerId) return offerId === undefined
      ? 'Refresh the game to answer trade offers.'
      : 'The offer changed. Check the current offer in your inventory.';
    this.offers.delete(pl.id);
    this.changed(pl);
    const seller = o && this.w.players.get(o.from);
    if (!o || !seller || this.w.time >= o.until) return accept ? 'The offer\'s gone.' : null;
    if (!accept) { this.w.notify('info', `${pl.name} turned it down.`, seller); return null; }
    if (typeof this.partner(pl, seller.id) === 'string') return 'They need to be right here.';
    const f = find(seller.gear, o.u);
    if (!f || (!isGun(f.t) && f.t.n < o.n)) return 'They don\'t have it any more.';
    if (taggedFish(f.t) !== !!o.what.taggedFish) return 'The contents changed. Ask for a new offer.';
    if (pl.cash + pl.bank < o.price) return 'Not enough money.';
    const name = label(f.t, o.n);
    const bought = o.price > 0 || isBought(f.t), expected = isGun(f.t) ? 1 : o.n;
    if (!wouldTake(pl.gear, f.t, o.n, bought)) return 'No room on you.';
    if (this.hand(seller, pl, o.u, o.n, bought) !== expected) return 'No room on you.';
    const fromCash = Math.min(pl.cash, o.price);
    pl.cash -= fromCash;
    pl.bank -= o.price - fromCash;
    this.w.earn(seller, o.price);
    this.w.notify('money', `${pl.name} bought ${name}: +$${o.price.toLocaleString('en-US')}`, seller);
    this.changed(seller);
    return null;
  }

  /** Offers lapse; nobody's offered anything by someone who's gone. */
  update(): void {
    for (const [to, o] of this.offers) {
      if (this.w.time < o.until && this.w.players.has(o.from) && this.w.players.has(to)) continue;
      this.offers.delete(to);
      const pl = this.w.players.get(to);
      if (pl) this.changed(pl);
    }
  }
}
