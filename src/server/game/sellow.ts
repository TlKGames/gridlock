// The phone's property app (RULES.listings: Sellow in Bayhaven; docs/PLAN.md section O, slice 1).
// One feed of every property in town, whatever owns it underneath:
// - the housing market's homes (housing.ts), for sale, for rent (rentals.ts) or a player's;
// - the workplaces' firms (firmBook.ts): yours, and the nearest for sale;
// - the properties bought at their doors (systems/economy.ts `owners`): houses and apartments with a
//   garage, the bars, clubs and shops;
// - the grounds: a ranch (ownedServices.ts), a zoo (zoo/zooBook.ts).
// Everything for sale is bought in the app, through the same purchase its own door or counter makes
// (minus being there, and the counter's hours); homes and firms are sold back in it. Who owns what
// stays with each source (and is saved there). Each listing carries its Sellestimate (sellestimate.ts,
// slice 2), listed or not.
import { DISTRICTS, PROPERTIES, RULES, SERVICES } from '../../shared/packs';
import type { SellowKind, SellowListing } from '../../shared/protocol';
import type { Player } from './entities';
import { flatPlace } from './flats';
import type { FirmBook } from './firmBook';
import type { HousingMarket } from './housing';
import type { OwnedServices } from './ownedServices';
import type { Sellestimate } from './sellestimate';
import type { SellowDeals } from './sellowDeals';
import type { World } from './world';
import type { ZooBook } from './zoo/zooBook';

/** Where the listings come from (the room's books). */
export interface Market {
  housing?: HousingMarket;
  firms: FirmBook;
  /** Properties bought at their doors: City.properties id -> owner's profile key. */
  owners: Map<number, string>;
  owned: OwnedServices;
  zoos: ZooBook;
  ownerName: (key: string) => string;
  /** What places are worth (sellestimate.ts), and how many things are put down on a lot. */
  estimates: Sellestimate;
  items: (lot: number) => number;
  /** A property bought at its door changes hands (economy `owners`, players' `owned`). */
  moveProperty: (id: number, to: string) => void;
  /** Buys a property as its door does (economy.ts buyProperty). Error or null. */
  buyProperty: (pl: Player, id: number) => string | null;
  /** Players selling to players (sellowDeals.ts). */
  deals?: SellowDeals;
}

/** Which player owns a listing (their profile key), if one does. */
export function ownerOf(m: Market, key: string): string | undefined {
  const [from, raw] = key.split(':'), id = Number(raw);
  if (!Number.isInteger(id)) return undefined;
  if (from === 'home') return m.housing?.ownerOf(id);
  if (from === 'firm') return m.firms.playerOf(id);
  if (from === 'prop') return m.owners.get(id);
  if (from === 'owned') return m.owned.listings().find((o) => o.place === id)?.owner ?? undefined;
  if (from === 'zoo') return m.zoos.listings().find((z) => z.k === id)?.owner ?? undefined;
  return undefined;
}

/** Hands a player's listing to another player (sellowDeals.ts, once the price is paid). */
export function transfer(m: Market, key: string, to: string, paid: number): void {
  const [from, raw] = key.split(':'), id = Number(raw);
  if (from === 'home') m.housing?.transfer(id, to, paid);
  else if (from === 'firm') m.firms.transfer(id, to);
  else if (from === 'prop') m.moveProperty(id, to);
  else if (from === 'owned') m.owned.transfer(id, to);
  else if (from === 'zoo') m.zoos.transfer(id, to);
}

const homeKind = (w: World, lot: number): SellowKind => (w.city.lots[lot].building?.kind === 'house' ? 'house' : 'flat');
const roomsIn = (area: number) => Math.max(1, Math.round(area / RULES.listings.roomArea));
const homeName = (kind: SellowKind, area: number) => `${roomsIn(area)}-room ${kind === 'house' ? 'house' : 'apartment'}`;

/** A property's floor (m²): a house's footprint; an apartment in a building, one floor of it, as big as an
 *  apartment gets (housing.ts homeArea). */
function floorOf(w: World, lot: number): number | undefined {
  const b = w.city.lots[lot].building;
  if (!b) return undefined;
  const foot = Math.round((b.rect.x1 - b.rect.x0) * (b.rect.y1 - b.rect.y0));
  return b.kind === 'house' ? foot : Math.min(220, foot);
}

/** Everything the app lists, as `pl` sees it (which are theirs). */
export function sellowList(w: World, m: Market, pl: Player): SellowListing[] {
  const out: SellowListing[] = [], seen = new Set<number>();
  const owner = (key: string | null | undefined) => (key ? { owner: m.ownerName(key), ...(key === pl.ownerKey ? { mine: true } : {}) } : {});
  const est = m.estimates;
  /** Where a lot is, and its Sellestimate: `base` in its district today plus what's been done to it. */
  const worth = (lot: number, base: number, takings = 0, priced = false) => {
    const di = est.districtOf(lot), extra = est.extra(m.items(lot), takings);
    return { district: (w.city.geography?.districts ?? DISTRICTS)[di]?.name ?? '', di, estimate: priced ? base + extra : est.value(base, di, extra) };
  };
  const homes = new Set(w.city.interiors.filter(i => i.generic).map(i => i.place.lot));
  const properties = new Set(w.city.interiors.filter(i => i.property).map(i => i.place.id));
  // The housing market: homes for sale or rent, players' (yours to sell back or let), and rented.
  for (const h of m.housing?.homes() ?? []) {
    const kind = homeKind(w, h.lot), mine = h.key === pl.ownerKey, t = h.tenant, renting = t?.key === pl.ownerKey;
    const flat = kind === 'flat' ? flatPlace(w.city, h.lot, h.unit) : null;
    out.push({ key: 'home:' + h.id, canPlace: homes.has(h.lot), kind, name: homeName(kind, h.area), what: h.zone, lot: h.lot, x: h.x, y: h.y, ...worth(h.lot, m.housing!.worth(h.id), 0, true),
      ...(flat ? { building: flat.building, floor: flat.floor, apt: flat.apt } : {}),
      price: h.price, area: h.area, rooms: roomsIn(h.area), ...owner(h.key), close: !h.key && h.forSale ? 'app' : '',
      ...(mine ? { sell: Math.round(h.price * RULES.homeSellBack) } : {}),
      ...(h.rent !== undefined ? { rent: h.rent, rentQuote: m.housing!.rentQuote(h.id) } : {}),
      ...(t && mine ? { tenant: m.ownerName(t.key) } : {}),
      ...(t && (mine || renting || m.deals?.askOf('home:' + h.id)) ? { tenantRent: t.rent } : {}),
      ...(renting ? { renting: true, ...(t.owed > 0 ? { owed: t.owed } : {}) } : {}) });
  }
  // Firms: yours (what selling pays), then the nearest for sale. Their price counts their staff and takings.
  const listedFirms = m.deals?.listed('firm:') ?? [];
  for (const f of m.firms.list(pl, RULES.listings.nearby, listedFirms)) {
    const full = f.mine ? Math.round(f.price / RULES.firmSellBack) : f.price;
    out.push({ key: 'firm:' + f.id, kind: 'business', name: f.name, what: f.trade, lot: f.lot, x: f.x, y: f.y, ...worth(f.lot, full),
      price: f.price, takings: f.net, staff: f.staff, owner: f.mine ? m.ownerName(pl.ownerKey) : f.owner, ...(f.mine ? { mine: true, sell: f.price } : {}),
      close: f.mine ? '' : f.buy ? 'app' : '' });
  }
  // Properties bought at the door.
  for (const p of w.city.properties) {
    const spec = PROPERTIES[p.spec], home = spec.kind === 'home', kind = home ? homeKind(w, p.lot) : 'business';
    const area = home ? floorOf(w, p.lot) : undefined, key = m.owners.get(p.id), takings = !home && spec.income ? spec.income * 24 : 0;
    out.push({ key: 'prop:' + p.id, canPlace: properties.has(p.id), kind, name: p.name || spec.name, what: spec.name, lot: p.lot, x: p.x, y: p.y, price: spec.price, ...worth(p.lot, spec.price, takings),
      ...(area ? { area, rooms: roomsIn(area) } : {}), ...(home && spec.garage ? { garage: spec.garage } : {}),
      ...(takings ? { takings } : {}), ...owner(key), close: key ? '' : 'app' });
  }
  // The grounds: zoos, and the services bought at their counters (a ranch).
  for (const z of m.zoos.listings()) {
    const p = w.city.services[z.place];
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ key: 'zoo:' + z.k, kind: 'grounds', name: p.name, what: SERVICES[p.spec].name, lot: p.lot, x: p.x, y: p.y, price: z.price, ...worth(p.lot, z.price, z.takings),
      ...(z.takings ? { takings: z.takings } : {}), ...owner(z.owner), close: z.owner ? '' : 'app' });
  }
  for (const o of m.owned.listings()) {
    const p = w.city.services[o.place];
    if (!p || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ key: 'owned:' + o.place, kind: 'grounds', name: p.name, what: SERVICES[p.spec].name, lot: p.lot, x: p.x, y: p.y, price: o.price,
      ...worth(p.lot, o.price, o.owner ? o.income * 24 : 0), takings: o.income * 24, staff: o.staff, ...owner(o.owner), close: o.owner ? '' : 'app' });
  }
  // Players' own listings: their price, and the offers (the owner's to see, or your own).
  for (const l of m.deals ? out : []) {
    const ask = m.deals!.askOf(l.key);
    if (!ask) continue;
    l.ask = ask.price;
    const offers = m.deals!.offersOn(l.key);
    if (l.mine) l.offers = offers.map((o) => ({ id: o.id, from: m.ownerName(o.from), amount: o.amount }));
    else {
      l.close = 'offer';
      if (l.key.startsWith('home:')) l.terms = m.housing?.offerTerms(Number(l.key.slice(5)), pl.ownerKey);
      const mineOffer = offers.find((o) => o.from === pl.ownerKey);
      if (mineOffer) l.myOffer = mineOffer.amount;
    }
  }
  return out;
}

/** Buys a listing, or sells one of yours (homes and firms; the rest are listed for other players).
 *  Error or null. */
export function sellowAct(m: Market, pl: Player, op: 'buy' | 'sell', key: string): string | null {
  const [from, raw] = key.split(':'), id = Number(raw);
  if (!Number.isInteger(id)) return 'No such listing.';
  if (from === 'home') return !m.housing ? 'No homes here.' : op === 'sell' ? m.housing.sell(pl, id) : m.housing.buy(pl, id);
  if (from === 'firm') return op === 'sell' ? m.firms.sell(pl, id) : m.firms.buy(pl, id);
  if (op === 'sell') return 'List it for other players instead.';
  if (from === 'prop') return m.buyProperty(pl, id);
  if (from === 'owned') return m.owned.act(pl, 'own', id);
  if (from === 'zoo') return m.zoos.buy(pl, id);
  return 'No such listing.';
}

/** The listing a buy ends on, to open after it: a home bought is a new household (housing.ts
 *  takeOver), the newest of yours; the rest keep their key. */
export function boughtKey(m: Market, pl: Player, key: string): string {
  if (!key.startsWith('home:')) return key;
  const newest = (m.housing?.owned(pl.ownerKey) ?? []).reduce<{ id: number } | null>((a, h) => (!a || h.id > a.id ? h : a), null);
  return newest ? 'home:' + newest.id : key;
}
