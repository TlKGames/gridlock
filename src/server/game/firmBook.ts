// A player's firms (firms.ts): bought on the phone, they keep their staff, now the player's employees.
// Each game hour the owner's in town, the staff on shift bring in their takings and earn their wages;
// at midnight the day's books settle into the owner's bank, with a text from the payroll. Wages the
// owner can't cover go unpaid, and some of the staff walk out. Sold back, a firm goes to a holding
// company at once, paid into the bank. Gangs don't sell.
import { PROFESSIONS, RULES, ZONES } from '../../shared/packs';
import type { FirmListing } from '../../shared/protocol';
import type { Census, Resident } from './census';
import type { Player } from './entities';
import { type Firm, dailyNet, firmOwner, firmPrice, firmSpec, staffOf, wageOf } from './firms';
import { workplaceDoor } from './housing';
import { textTo } from './missions/cell';
import { settleProfession } from './professions';
import type { World } from './world';

const $ = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
/** How many firms for sale the phone lists, nearest first. */
const NEARBY = 25;

export class FirmBook {
  /** A player's firms changed (bought, sold, staff quit): resend their list and profile, save. */
  onChange: (pl: Player, ownership?: boolean) => void = () => {};
  private hour = -1;

  constructor(private w: World, private census: Census, private playerName: (key: string) => string) {}

  private get firms(): Firm[] { return this.census.firms ?? []; }
  private ownerOf(f: Firm): Player | undefined {
    if (!f.player) return undefined;
    for (const pl of this.w.players.values()) if (pl.ownerKey === f.player) return pl;
    return undefined;
  }

  /** Once a game hour: the books of the firms whose owners are in town; at midnight, payroll. */
  update(): void {
    const hour = Math.floor(this.w.gameMinutes / 60);
    if (hour === this.hour) return;
    const first = this.hour < 0;
    this.hour = hour;
    if (first || !this.firms.some(f => f.player)) return;
    const staff = staffOf(this.census), minutes = this.w.gameMinutes;
    for (const f of this.firms) {
      if (!this.ownerOf(f)) continue;
      const ledger = f.ledger ??= { revenue: 0, wages: 0 };
      for (const r of staff.get(f.id) ?? []) {
        if ((minutes - r.job!.start + 1440) % 1440 >= r.job!.duration) continue;
        ledger.revenue += firmSpec(f)?.revenue ?? 0;
        ledger.wages += wageOf(r);
      }
    }
    if (hour === 0) this.payroll(staff);
  }

  private payroll(staff: Map<number, Resident[]>): void {
    for (const f of this.firms) {
      const pl = this.ownerOf(f), ledger = f.ledger;
      if (!pl || !ledger) continue;
      delete f.ledger;
      const net = ledger.revenue - ledger.wages;
      if (net >= 0 || pl.bank + pl.cash >= -net) {
        const fromBank = net >= 0 ? -net : Math.min(pl.bank, -net);
        pl.bank -= fromBank; if (net < 0) pl.cash -= -net - fromBank;
        textTo(pl, 'Payroll', `${f.name}: takings ${$(ledger.revenue)}, wages ${$(ledger.wages)}. ${net >= 0 ? 'Cleared ' + $(net) + ' to your bank.' : 'A loss of ' + $(-net) + '.'}`);
      } else {
        // Can't make payroll: a share of the staff walk out.
        const people = staff.get(f.id) ?? [], quit = people.slice(0, Math.ceil(people.length * RULES.firmUnpaidQuit));
        const idle = PROFESSIONS.find(p => p.life === 'unemployed');
        for (const r of quit) { r.job = null; settleProfession(r, idle); if (r.household) this.w.services?.pool?.refresh(r); }
        textTo(pl, 'Payroll', `${f.name}: ${$(ledger.wages)} in wages you couldn't pay. ${quit.length} of your staff walked out.`);
      }
      this.onChange(pl);
    }
  }

  /** The player's firms, then the `nearby` nearest for sale, then any of `also` (other players'
   *  firms they've listed for sale in the property app). */
  list(pl: Player, nearby = NEARBY, also: readonly number[] = []): FirmListing[] {
    const staff = staffOf(this.census), me = this.w.peds.get(pl.pid);
    const at = me ? this.w.pedPos(me) : { x: 0, y: 0 };
    const row = (f: Firm): FirmListing => {
      const door = workplaceDoor(this.w, f), people = staff.get(f.id) ?? [], mine = f.player === pl.ownerKey;
      const price = firmPrice(f, people);
      return { id: f.id, lot: f.lot, suite: f.suite, x: door.x, y: door.y, name: f.name, trade: firmSpec(f)?.trade ?? 'Business',
        zone: ZONES[this.w.city.lots[f.lot].zone]?.name ?? '', staff: people.length, net: dailyNet(f, people),
        price: mine ? Math.round(price * RULES.firmSellBack) : price, owner: firmOwner(this.census, f, this.playerName),
        ...(mine ? { mine } : {}), ...(this.buyable(f) ? { buy: true } : {}) };
    };
    const forSale = this.firms.filter(f => this.buyable(f)).map(f => { const r = this.w.city.lots[f.lot].rect; return { f, d: Math.hypot((r.x0 + r.x1) / 2 - at.x, (r.y0 + r.y1) / 2 - at.y) }; })
      .sort((a, b) => a.d - b.d).slice(0, nearby).map(({ f }) => f);
    const others = this.firms.filter(f => also.includes(f.id) && f.player && f.player !== pl.ownerKey);
    return [...this.firms.filter(f => f.player === pl.ownerKey), ...forSale, ...others].map(row);
  }

  /** The player's firms on the maps: [door x, door y, name]. */
  doors(pl: Player): [number, number, string][] {
    return this.firms.filter(f => f.player === pl.ownerKey).map(f => { const d = workplaceDoor(this.w, f); return [Math.round(d.x), Math.round(d.y), f.name]; });
  }

  /** Who owns a firm among the players (their profile key), if anyone. */
  playerOf(id: number): string | undefined { return this.firms[id - 1]?.player; }

  /** A player's firm changes hands (sold to another player in the property app, game/sellowDeals.ts):
   *  the day's books start afresh with the new owner. */
  transfer(id: number, to: string): void {
    const f = this.firms[id - 1];
    if (!f) return;
    const from = this.ownerOf(f);
    f.player = to; delete f.ledger;
    if (from) this.onChange(from, true);
    const now = this.ownerOf(f);
    if (now) this.onChange(now, true);
  }

  private buyable(f: Firm): boolean { return !f.player && !f.owner.startsWith('gang:'); }

  /** Buys a firm: from the bank first, then cash. Error or null. */
  buy(pl: Player, id: number): string | null {
    const f = this.firms[id - 1];
    if (!f) return 'No such business.';
    if (f.player) return f.player === pl.ownerKey ? 'It\'s already yours.' : 'It isn\'t for sale.';
    if (f.owner.startsWith('gang:')) return `${firmOwner(this.census, f, this.playerName)} won't sell.`;
    const staff = staffOf(this.census).get(f.id) ?? [], price = firmPrice(f, staff);
    if (pl.bank + pl.cash < price) return `You need ${$(price)}.`;
    const fromBank = Math.min(pl.bank, price);
    pl.bank -= fromBank; pl.cash -= price - fromBank;
    f.player = pl.ownerKey;
    textTo(pl, 'Payroll', `${f.name} is yours: ${staff.length} staff on the books. Wages are paid and takings banked at midnight while you're in town.`);
    this.onChange(pl, true);
    return null;
  }

  /** A character started over (server/startOver.ts): their firms go back to holding companies, unpaid. */
  release(key: string): void {
    for (const f of this.firms) if (f.player === key) { delete f.player; delete f.ledger; f.owner = 'company'; }
  }

  /** Sells a firm back to a holding company, paid into the bank. */
  sell(pl: Player, id: number): string | null {
    const f = this.firms[id - 1];
    if (!f || f.player !== pl.ownerKey) return 'That isn\'t yours.';
    const paid = Math.round(firmPrice(f, staffOf(this.census).get(f.id) ?? []) * RULES.firmSellBack);
    delete f.player; delete f.ledger;
    f.owner = 'company';
    pl.bank += paid;
    this.w.notify('money', `Sold ${f.name}: +${$(paid)} to the bank`, pl);
    this.onChange(pl, true);
    return null;
  }
}
