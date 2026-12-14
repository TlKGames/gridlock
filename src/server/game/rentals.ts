// Renting homes in the property app (PLAN section O, Sellow slice 5). Homes only. A home's up for
// rent by its player owner, at their rent a day, or by the market (housing.ts lists a share of its
// empty homes for rent). A player rents it in the app: the first day's rent comes out of their
// bank, and the home's theirs to use (spawn there, its garage, stash and things put down:
// housing.ts homesOf) but not to sell; its owner can't use it while it's let. A day's rent falls due
// the first time the tenant's in town that day (none while they're away), taken from their bank and
// paid to the owner (sellowDeals.ts credit) or the market. Behind with it, they get a text;
// RULES.listings.rent.evictDays behind, they're evicted, the home's back up for rent, and what they
// kept there goes to their safe deposit box (housing.ts onVacate). Away RULES.listings.rent.awayRealDays
// of real time, the lease ends the same way. Kept on the census (saved).
import { RULES, ZONES } from '../../shared/packs';
import type { Census, Household } from './census';
import type { Player } from './entities';
import { closedCircuitLot } from './circuitAddresses';
import type { HousingMarket } from './housing';
import type { World } from './world';
import type { City } from '../../shared/world/cityTypes';

export type RentOp = 'rent' | 'letout' | 'unlet' | 'leave';
export const RENT_OPS: readonly string[] = ['rent', 'letout', 'unlet', 'leave'];

const $ = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
const DAY_MS = 86_400_000;

/** Where a home is, the way the map names it (room.ts placesOf): "in Riverside" ("in town" if the
 *  lot's unknown). The texts and notes about a home say it so (rentals, moving out). */
export const homeArea = (city: City, lot: number): string => {
  const z = ZONES[city.lots[lot]?.zone]?.name;
  return z ? 'in ' + z : 'in town';
};

export class Rentals {
  /** These players' homes or money changed: their app, money and save. */
  onChange: (keys: string[]) => void = () => {};
  /** The real time (ms): how long a tenant's been away is counted in real days (a test fakes it). */
  realNow: () => number = Date.now;
  private hour = -1;

  constructor(private w: World, private census: Census, private housing: HousingMarket,
    /** Pays a player now, or when they're next in town (sellowDeals.ts). */
    private credit: (key: string, amount: number) => void,
    /** Texts a player now, or when they next join (movingOut.ts). */
    private textTo: (key: string, body: string) => void) {}

  private now(): number { return this.w.gameDay * 1440 + Math.floor(this.w.gameMinutes); }
  private online(key: string): Player | undefined { for (const pl of this.w.players.values()) if (pl.ownerKey === key) return pl; return undefined; }
  private text(key: string, body: string): void { this.textTo(key, body); }
  private home(id: number): Household | undefined { const h = this.census.households[id - 1]; return h && !h.gone ? h : undefined; }
  private where(h: Household): string { return homeArea(this.w.city, h.lot); }

  /** A player rents a home, lets theirs, takes it off, or moves out. Error or null. */
  act(pl: Player, op: RentOp, id: number, amount?: number, rentQuote?: string): string | null {
    const h = this.home(id), me = pl.ownerKey;
    if (!h || closedCircuitLot(this.w.city, h.lot)) return 'No such home.';
    switch (op) {
      case 'rent': {
        if (!h.let || h.tenant) return 'It isn\'t up for rent.';
        if (h.owner === me) return 'It\'s your own.';
        const rent = h.let.rent;
        if (!rentQuote) return 'Refresh the game to review the current rental listing.';
        if (amount !== rent || rentQuote !== this.housing.rentQuote(id))
          return 'The rental listing changed. Review the daily rent before signing.';
        if (pl.bank < rent) return `You need ${$(rent)} in the bank for the first day.`;
        pl.bank -= rent;
        if (h.owner) { this.credit(h.owner, rent); this.text(h.owner, `${pl.name} is renting your home at ${$(rent)} a day.`); }
        h.tenant = { key: me, rent, owed: 0, in: this.w.gameDay, seen: this.realNow() };
        delete h.let; delete h.sale; delete h.emptySince;
        this.w.notify('money', `Renting a home at ${$(rent)} a day: -${$(rent)} for today`, pl);
        this.housing.onChange();
        this.onChange(h.owner ? [me, h.owner] : [me]);
        return null;
      }
      case 'letout': {
        if (h.owner !== me) return 'That isn\'t your home.';
        if (h.tenant) return 'It\'s rented out already.';
        const rent = Math.round(Number(amount));
        if (!(rent > 0)) return 'Name a rent.';
        h.let = { rent, since: this.now() };
        this.housing.onChange();
        this.onChange([me]);
        return null;
      }
      case 'unlet': {
        if (h.owner !== me || !h.let) return 'It isn\'t up for rent.';
        delete h.let;
        this.housing.onChange();
        this.onChange([me]);
        return null;
      }
      case 'leave': {
        if (h.tenant?.key !== me) return 'You don\'t rent it.';
        this.collect(h);
        this.end(h);
        this.w.notify('info', 'You\'ve moved out.', pl);
        if (h.owner) this.text(h.owner, `${pl.name} has moved out of your home. It's up for rent again.`);
        this.onChange(h.owner ? [me, h.owner] : [me]);
        return null;
      }
    }
  }

  /** A character started over (server/startOver.ts): a home they rent is up for rent again. */
  release(key: string): void {
    for (const h of this.census.households) if (!h.gone && h.tenant?.key === key) this.end(h);
  }

  /** The tenancy's over: the home's up for rent again, at its owner's rent or the market's (a market
   *  rental stays a rental, so the market's homes for rent don't dwindle away to sales). Rent still
   *  owed goes unpaid. What the tenant kept there goes to their safe deposit box. */
  private end(h: Household): void {
    const { rent, key } = h.tenant!;
    delete h.tenant; delete h.emptySince;
    h.let = { rent: h.owner ? rent : this.housing.rentOf(h), since: this.now() };
    this.housing.onVacate(key, h);
    this.housing.onChange();
  }

  /** Takes what the tenant owes from their bank if they're in town, as much as is there. */
  private collect(h: Household): boolean {
    const t = h.tenant!, pl = this.online(t.key);
    if (!pl || t.owed <= 0) return false;
    const paid = Math.min(t.owed, Math.max(0, pl.bank));
    if (paid <= 0) return false;
    pl.bank -= paid;
    t.owed -= paid;
    if (h.owner) this.credit(h.owner, paid);
    this.w.notify('money', `Rent: -${$(paid)} from the bank`, pl);
    return true;
  }

  /** Every game hour, for each tenant in town: the day's rent falls due if it hasn't today, what's
   *  owed is taken from their bank, and whoever's too far behind is evicted. A tenant away owes
   *  nothing for the days they're away, so nobody's evicted while they can't see it coming; away
   *  RULES.listings.rent.awayRealDays of real time, though (counted from when they were last in
   *  town: `seen`), and the lease ends, owing nothing (their things to their deposit box), so the
   *  home isn't held for good by someone who's stopped coming. */
  update(): void {
    const now = this.now(), hour = Math.floor(now / 60);
    if (hour === this.hour) return;
    this.hour = hour;
    const day = this.w.gameDay, real = this.realNow(), touched = new Set<string>();
    const kept = '. Anything you kept there is in your safe deposit box, at any bank.';
    for (const h of this.census.households) {
      const t = h.tenant;
      if (!t || h.gone) continue;
      if (!this.online(t.key)) {
        t.seen ??= real; // a lease from before `seen` was kept: counted from now
        if (real - t.seen < RULES.listings.rent.awayRealDays * DAY_MS) continue;
        const away = Math.floor((real - t.seen) / DAY_MS);
        this.text(t.key, `You were away ${away} days, so your lease on your rented home ${this.where(h)} ended${kept}`);
        if (h.owner) this.text(h.owner, `Your tenant at your home ${this.where(h)} has been away ${away} days, so their lease ended. It's up for rent again.`);
        touched.add(t.key);
        if (h.owner) touched.add(h.owner);
        this.end(h);
        continue;
      }
      t.seen = real;
      const due = t.in !== day;
      if (due) { t.in = day; t.owed += t.rent; }
      if (this.collect(h)) touched.add(t.key);
      if (!due || t.owed <= 0) continue;
      const behind = Math.ceil(t.owed / t.rent - 1e-9);
      touched.add(t.key);
      if (h.owner) touched.add(h.owner);
      if (behind >= RULES.listings.rent.evictDays) {
        this.text(t.key, `You're ${behind} days behind with the rent (${$(t.owed)}) and you've been evicted from your rented home ${this.where(h)}${kept}`);
        if (h.owner) this.text(h.owner, `Your tenant at your home ${this.where(h)} was ${behind} days behind with the rent and has been evicted. It's up for rent again.`);
        this.end(h);
      } else {
        this.text(t.key, `Your rent is ${$(t.owed)} behind. Put money in the bank: ${RULES.listings.rent.evictDays} days behind and you're evicted.`);
      }
    }
    if (touched.size) this.onChange([...touched]);
  }
}
