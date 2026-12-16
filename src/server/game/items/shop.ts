// Buying items over a counter (packs ITEMS `sold`: a service's verb or a property's id) and selling
// goods to a fence (RULES.fenceAt). Cash first, then the bank, like every shop.
import type { OrderCounter } from '../../../shared/delivery';
import { roomAt } from '../ai/doors';
import { counterClosed } from '../../../shared/shopHours';
import { ITEMS, itemIndex, PROPERTIES, RULES, SERVICES } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import type { Place } from '../../../shared/world/cityTypes';
import type { Player } from '../entities';
import type { World } from '../world';
import { carried, find, isGun, stowItem, takeOff } from './gear';

/** The counter `pl` is at, as a workplace tag, or an error. */
function counterTag(w: World, pl: Player, property: boolean, placeId: number): { tag: string; place: Place } | string {
  const p = w.peds.get(pl.pid);
  if (!p || p.dead || pl.mode >= Mode.Dead || p.vehicle) return 'Not now.';
  const place = property ? w.city.properties[placeId] : w.city.services[placeId];
  if (!place) return 'Nothing here.';
  const spot = place.counter ?? place;
  if (Math.min(Math.hypot(place.x - p.body.x, place.y - p.body.y), Math.hypot(spot.x - p.body.x, spot.y - p.body.y)) > 12) return 'Too far away.';
  const spec = property ? PROPERTIES[place.spec] : SERVICES[place.spec];
  const closed = counterClosed(spec.counterHours, w.gameMinutes);
  if (closed) return closed;
  return { tag: property ? `property:${PROPERTIES[place.spec].id}` : `verb:${SERVICES[place.spec].verb}`, place };
}

// Recheck the live counter at confirmation. A nearby entrance or business desk is insufficient.
export function deliveryCounter(w: World, pl: Player, counter: OrderCounter): { tag: string } | string {
  if (!counter || typeof counter.property !== 'boolean' || !Number.isSafeInteger(counter.place) || counter.place < 0) return 'Invalid counter.';
  const at = counterTag(w, pl, counter.property, counter.place);
  if (typeof at === 'string') return at;
  const p = w.peds.get(pl.pid)!, spot = at.place.counter;
  const spec = (counter.property ? PROPERTIES : SERVICES)[at.place.spec];
  if (!spot || !spec?.counterHours || p.down > 0 || pl.mode !== Mode.Foot ||
      Math.hypot(spot.x - p.body.x, spot.y - p.body.y) >= 3.2 ||
      roomAt(w, p.body.x, p.body.y)?.place !== at.place) return 'Stand at the shop counter to order.';
  return at;
}

/** Buys one of item `id` at a service (`property` false) or a property's counter. Error or null. */
export function buyItem(w: World, pl: Player, id: string, property: boolean, placeId: number): string | null {
  const at = counterTag(w, pl, property, placeId);
  if (typeof at === 'string') return at;
  return buyStock(w, pl, id, at.tag);
}

/** Only after the server has identified a usable counter and its stock tag. */
export function buyStock(w: World, pl: Player, id: string, tag: string): string | null {
  const i = itemIndex(id), spec = ITEMS[i];
  if (!spec?.price || !spec.sold?.includes(tag)) return 'Not sold here.';
  if (pl.cash + pl.bank < spec.price) return 'Not enough money.';
  if (!stowItem(carried(pl.gear), i, 1, { bought: true, gear: pl.gear })) return 'No room on you.';
  const fromCash = Math.min(pl.cash, spec.price);
  pl.cash -= fromCash;
  pl.bank -= spec.price - fromCash;
  w.notify('money', `${spec.name} · -$${spec.price}`, pl);
  return null;
}

/** Sells the item `u` (all of it) to the fence you're at. Error or null. */
export function fenceItem(w: World, pl: Player, u: number, placeId: number): string | null {
  const at = counterTag(w, pl, false, placeId);
  if (typeof at === 'string') return at;
  if (!RULES.fenceAt.includes(at.tag)) return 'They don\'t buy goods here.';
  const f = find(pl.gear, u), s = f && !isGun(f.t) ? f.t : null, spec = s && ITEMS[s.i];
  if (!s || !spec?.value) return 'Nobody wants that.';
  if (s.grids?.some((g) => g.at.length)) return 'Empty it first.';
  const sold = takeOff(pl.gear, u) as typeof s;
  const pay = spec.value * sold.n;
  w.earn(pl, pay);
  w.notify('money', `Sold ${spec.name}${sold.n > 1 ? ' ×' + sold.n : ''} · +$${pay}`, pl);
  return null;
}
