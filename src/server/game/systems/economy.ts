// Money: pickups, shops, dealers, garages, properties, respray (paint and bodywork), mechanics,
// chop shop, business income.
import { VERBS } from '../../../shared/verbs';
import { counterClosed } from '../../../shared/shopHours';
import { dist } from '../../../shared/math';
import { newBody, emptyControls } from '../../../shared/sim/physics';
import { parkingFits } from '../ai/parking';
import type { Registration } from '../vehicleRegistry';
import { PAINT_SHOP, PROPERTIES, RULES, SERVICES, VEHICLES, WEAPONS, paletteFor, vehicleIndex, weaponIndex } from '../../../shared/packs';
import { type BuyKind, GIFT_FALL_MS, Mode, PK } from '../../../shared/protocol';
import { type Atm, atmsOf } from '../../../shared/world/atms';
import type { Place } from '../../../shared/world/cityTypes';
import { bankMove } from './banking';
import { canDeliver } from './carDelivery';
import { textTo } from '../missions/cell';
import { repairAt } from './mechanic';
import { fitPart, keepPaint } from './carMods';
import type { Business } from './business';
import type { OwnedServices } from '../ownedServices';
import { sellAnimal } from './knacker';
import { leftWhereDropped } from '../items/loot';
import { startingTack, tackCounter } from './tackStore';
import { ride, toRoof } from './lifts';

/** Pad ids for owned properties, kept apart from service ids. */
const PROP_PAD = 100000;

/** Cash `pl` picked up. In a vehicle it's everybody's: split evenly between the players riding in
 *  it (any odd dollars to whoever picked it up), each told their share. */
export function shareCash(w: World, pl: Player, vid: number, value: number): void {
  const v = vid ? w.vehicles.get(vid) : undefined;
  const crew = v ? v.seats.flatMap((id) => { const o = id ? w.peds.get(id)?.player : null; return o && o.mode < Mode.Dead ? [o] : []; }) : [];
  if (!crew.includes(pl)) crew.unshift(pl);
  const share = Math.floor(value / crew.length);
  for (const o of crew) {
    const got = share + (o === pl ? value - share * crew.length : 0);
    w.earn(o, got);
    w.notify('money', crew.length > 1 ? `+$${got} (your share of $${value})` : `+$${got}`, o);
  }
}
import type { Player } from '../entities';
import { giveWeapon, removeVehicle, spawnVehicle, unseatPed } from '../factory';
import { gunsIn, roomForGun } from '../items/gearGuns';
import type { World } from '../world';
import { clearHeat, lawCanSee } from './wanted';

/** When each player was last told there's no room for a gun they walked over. */
const noRoomT = new WeakMap<Player, number>();

/** Pays `price`: carried cash first, the bank covering the rest. False (nothing taken) if short. */
export function payCashFirst(pl: Player, price: number): boolean {
  if (pl.cash + pl.bank < price) return false;
  const fromCash = Math.min(pl.cash, price);
  pl.cash -= fromCash;
  pl.bank -= price - fromCash;
  return true;
}

export class Economy {
  /** property id -> room profile key. */
  readonly owners = new Map<number, string>();
  onChange: () => void = () => {};

  /** Every ATM in the city (shared/world/atms.ts: the clients work out the same list). */
  readonly atms: Atm[];
  /** Safes, trouble and perks of owned businesses (set by the room once missions exist). */
  business: Business | null = null;
  /** Services players can own (a ranch; set by the room). */
  owned: OwnedServices | null = null;

  constructor(private w: World) {
    this.atms = atmsOf(w.city);
  }

  /** Player id -> service place the player's car is currently sitting on (-1 none). */
  private onPad = new Map<number, number>();

  /** GTA2 garages: driving onto a chop-shop pad does the job, no menu. (Paint shops open a
   *  color menu on the client and buy through `buy('respray', colour)`.) */
  private garages(): void {
    const w = this.w;
    for (const pl of w.players.values()) {
      const p = w.peds.get(pl.pid);
      const v = p?.vehicle && p.seat === 0 ? w.vehicles.get(p.vehicle) : undefined;
      if (!v) { this.onPad.delete(pl.id); continue; }
      // Chop-shop pads (service ids), and the pads of your own car wash / warehouse (PROP_PAD + id).
      let on = -1;
      for (const s of w.city.services) {
        const verb = SERVICES[s.spec].verb;
        if (verb === 'chopshop' && s.pad && dist(v.body.x, v.body.y, s.pad.x, s.pad.y) < 6) on = s.id;
      }
      for (const id of pl.owned) {
        const pr = w.city.properties[id];
        if (PROPERTIES[pr.spec].perk && PROPERTIES[pr.spec].perk !== 'club' && pr.pad && dist(v.body.x, v.body.y, pr.pad.x, pr.pad.y) < 6) on = PROP_PAD + id;
      }
      const was = this.onPad.get(pl.id) ?? -1;
      // Too fast: don't count as arrived yet, so it triggers once the car slows down on the pad.
      this.onPad.set(pl.id, on >= 0 && Math.hypot(v.body.vx, v.body.vy) > 8 ? -1 : on);
      if (on < 0 || on === was || this.onPad.get(pl.id) !== on) continue;
      if (on >= PROP_PAD) { this.business?.onPad(pl, v, on - PROP_PAD); continue; }
      const err = this.buy(pl, 'chop', '', on);
      if (err) w.notify('warn', err, pl);
    }
  }

  update(): void {
    this.garages();
    this.pickups();
  }

  private pickups(): void {
    const w = this.w;
    for (const pk of w.pickups.values()) {
      pk.life -= 1 / 30;
      if (pk.life <= 0) { w.pickups.delete(pk.id); continue; }
    }
    for (const pl of w.players.values()) {
      const p = w.peds.get(pl.pid);
      if (!p || p.dead || pl.mode >= Mode.Dead) continue;
      const pos = w.pedPos(p);
      const reach = p.vehicle ? 3 : 1.4;
      for (const pk of w.pickups.values()) {
        if (pk.gift && (w.time * 1000 < pk.gift.start + GIFT_FALL_MS || (p.vehicle ? w.vehicles.get(p.vehicle)?.body.alt ?? 0 : p.body.alt) > 2)) continue;
        if (pk.type === PK.item || leftWhereDropped(pk, p.id, pos.x, pos.y, reach)) continue; // items: game/items
        if (Math.abs(pk.x - pos.x) > reach || Math.abs(pk.y - pos.y) > reach) continue;
        if (pk.type === PK.cash) shareCash(w, pl, p.vehicle, pk.value);
        else if (pk.type === PK.frenzy) {
          if (p.vehicle || pl.mission) continue;
          w.onCrate(pl, pk);
        } else if (pk.type === PK.weapon) {
          if (p.vehicle) continue;
          const spec = WEAPONS[pk.weapon];
          if (giveWeapon(p, pk.weapon, pk.exactAmmo ? pk.value : Math.max(pk.value, spec.clip), !!pk.bought) < 0) {
            // No slot for it and no room in your grids: it stays where it lies.
            if (w.time >= (noRoomT.get(pl) ?? 0)) { noRoomT.set(pl, w.time + 6); w.notify('warn', `No room for the ${spec.name}.`, pl); }
            continue;
          }
          w.notify('info', `Picked up ${spec.name}`, pl);
        } else if (pk.type === PK.health) p.hp = p.spec.hp;
        else if (pk.type === PK.armor) p.armor = 100;
        w.pickups.delete(pk.id);
      }
    }
  }

  ownerList(displayName: (key: string) => string): [number, string | null][] {
    return this.w.city.properties.map((p) => {
      const key = this.owners.get(p.id);
      return [p.id, key ? displayName(key) : null];
    });
  }

  /** A player buys a property (City.properties `id`): at its door (buy 'property'), or on the phone
   *  (game/sellow.ts). Error or null. */
  buyProperty(pl: Player, id: number): string | null {
    const place = this.w.city.properties[id];
    if (!place) return 'Nothing here.';
    if (this.owners.has(place.id)) return 'Already owned.';
    if (!payCashFirst(pl, PROPERTIES[place.spec].price)) return 'Not enough money.';
    this.owners.set(place.id, pl.ownerKey);
    pl.owned.push(place.id);
    this.w.notify('info', `${pl.name} bought ${place.name}`);
    this.onChange();
    return null;
  }

  /** Validates and performs a purchase. Returns an error message or null. */
  buy(pl: Player, kind: BuyKind, id: string, placeId: number): string | null {
    if (kind === 'deposit' || kind === 'withdraw') return bankMove(this.w, this.atms, pl, kind, id, placeId);
    if (kind === 'collect' || kind === 'payoff' || kind === 'meet') return this.business ? this.business.act(pl, kind, id, placeId) : 'Not now.';
    if (kind === 'floor') return id === 'roof' ? toRoof(this.w, pl, placeId) : ride(this.w, pl, placeId, Number(id));
    const w = this.w;
    const p = w.peds.get(pl.pid);
    if (!p || p.dead || pl.mode >= Mode.Dead) return 'Not now.';
    if (kind === 'livestock') return this.owned ? this.owned.livestock(pl, id, placeId) : 'No ranch here.';
    const isProperty = kind === 'property' || kind === 'garage';
    const place: Place | undefined = isProperty ? w.city.properties[placeId] : w.city.services[placeId];
    if (!place) return 'Nothing here.';
    // Pit service checks the car against the boxes in fitPart and stays open
    // after office hours. Other purchases still require the regular counter.
    const pay = (price: number) => payCashFirst(pl, price);
    if (kind === 'mod' && VERBS[SERVICES[place.spec].verb].tunes === 'pit') return fitPart(w, pl, p, place, id, pay);
    const pos = w.pedPos(p);
    const reach = Math.min(dist(pos.x, pos.y, place.x, place.y), place.pad ? dist(pos.x, pos.y, place.pad.x, place.pad.y) : Infinity,
      place.counter ? dist(pos.x, pos.y, place.counter.x, place.counter.y) : Infinity);
    if (reach > 12) return 'Too far away.';
    if (!isProperty) {
      const closed = counterClosed(SERVICES[place.spec].counterHours, w.gameMinutes);
      if (closed) return closed;
    }

    switch (kind) {
      case 'own': case 'till': return this.owned ? this.owned.act(pl, kind, place.id) : 'Not for sale.';
      case 'stable': {
        const error = w.stables.board(pl, place);
        if (!error) this.onChange();
        return error;
      }
      case 'knacker': return sellAnimal(w, pl, p, place);
      case 'tack': case 'fit': case 'unfit': case 'goods': {
        const error = tackCounter(w, pl, p, place, kind, id, pay);
        if (!error) this.onChange();
        return error;
      }
      case 'weapon': case 'ammo': {
        const spec = SERVICES[place.spec];
        if (spec.verb !== 'gunshop' || !spec.stock?.includes(id)) return 'Not sold here.';
        const wi = weaponIndex(id), ws = WEAPONS[wi];
        // One you picked up can be bought outright, to keep it when you die.
        const held = gunsIn(pl.gear).find((t) => t.h.w === wi)?.h, owned = !!held?.bought;
        if (kind === 'ammo' && !held) return 'Buy the weapon first.';
        if (kind === 'weapon' && owned) return 'You have one.';
        if (!roomForGun(pl.gear, wi)) return 'No room for it: free a slot or some space.';
        const price = kind === 'weapon' ? ws.price : ws.ammoPrice;
        if (!pay(price)) return 'Not enough money.';
        const slot = giveWeapon(p, wi, ws.clip === 0 ? 0 : ws.ammoBundle, kind === 'weapon');
        if (kind === 'weapon' && slot >= 0) p.wi = slot;
        return null;
      }
      case 'armor':
        if (SERVICES[place.spec].verb !== 'gunshop') return 'Not sold here.';
        if (!pay(RULES.armorPrice)) return 'Not enough money.';
        p.armor = 100;
        return null;
      case 'heal':
        if (SERVICES[place.spec].verb !== 'hospital') return 'No doctors here.';
        if (!pay(RULES.healPrice)) return 'Not enough money.';
        p.hp = p.spec.hp;
        return null;
      case 'vehicle': {
        const spec = SERVICES[place.spec];
        if ((spec.verb !== 'dealer' && spec.verb !== 'ranch') || !spec.stock?.includes(id)) return 'Not sold here.';
        const vi = vehicleIndex(id);
        const price = VEHICLES[vi].price;
        if (pl.cash + pl.bank < price) return 'Not enough money.';
        const error = this.deliver(pl, vi, place);
        if (error) return error;
        pay(price);
        this.owned?.sale(place.id, price); // an owned ranch's cut of the horse
        pl.garage.push(vi);
        // A horse (comesWhenCalled) answers its new owner's whistle from the start, and comes in
        // what's sold with it (a plain bridle: systems/tackStore.ts).
        const bought = w.vehicles.get(pl.garageCar);
        if (VEHICLES[vi].comesWhenCalled && bought) { pl.mount = pl.garageCar; startingTack(bought); }
        // GTA: a new car isn't insured till you buy cover (systems/insurance.ts). Not a horse.
        if (RULES.insurer && RULES.cellPhone && VEHICLES[vi].material !== 'flesh') textTo(pl, RULES.insurer.name, `Congratulations on your ${VEHICLES[vi].name}. It's insured with us: if it's ever destroyed, claim it back in the Insurance app.`);
        this.onChange();
        return null;
      }
      case 'garage': {
        if (!pl.owned.includes(place.id) || PROPERTIES[place.spec].kind !== 'home') return 'Not your garage.';
        const vi = Number(id);
        if (!pl.garage.includes(vi) || VEHICLES[vi]?.movement === 'plane') return 'You do not own that vehicle.';
        const owned = [...w.registry.owned('player:' + pl.ownerKey) ?? []].filter(r => r.model === VEHICLES[vi].id || (VEHICLES[vi].movement === 'wheels' && r.model === VEHICLES[vi].hitch?.team));
        const available = owned.find(r => this.canDeliver(r));
        if (!available && owned.length) return 'Your vehicle is occupied, missing, or being towed.';
        return this.deliver(pl, available ? vehicleIndex(available.model) : vi, place, available);
      }
      case 'property': return this.buyProperty(pl, place.id);
      case 'respray': {
        const spec = SERVICES[place.spec];
        const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
        if (spec.verb !== 'respray' || !v || p.seat !== 0) return 'Drive in first.';
        if (lawCanSee(w, pos.x, pos.y, 50)) return 'Lose the cops first.';
        // `id`: a palette index chosen in the paint shop, or '' for a surprise color.
        const chosen = id === '' ? -1 : Number(id);
        if (id !== '' && !PAINT_SHOP.includes(chosen)) return 'No such color.';
        const price = spec.price ?? 500;
        if (!pay(price)) return 'Not enough money.';
        const pal = paletteFor(v.spec.colors);
        v.color = chosen >= 0 ? chosen : pal[(pal.indexOf(v.color) + 1 + Math.floor(w.rng.next() * (pal.length - 1))) % pal.length];
        w.registry.respray(v);
        keepPaint(w, pl, v);
        v.dents = [0, 0, 0, 0]; // the bodywork's knocked out too (the engine and parts: a mechanic)
        const wanted = pl.wanted > 0;
        clearHeat(pl);
        w.notify('money', `${wanted ? 'Resprayed. Heat is off' : 'Resprayed'} · -$${price}`, pl);
        return null;
      }
      case 'repair': return repairAt(w, pl, p, place, id, pay);
      case 'mod': return fitPart(w, pl, p, place, id, pay);
      case 'chop': {
        const v = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
        if (SERVICES[place.spec].verb !== 'chopshop' || !v || p.seat !== 0) return 'Drive in first.';
        if (v.raceLoaner) return 'Return this car to the speedway.';
        if (v.owner === pl.id) return 'We do not take owned cars.';
        if (v.spec.price <= 0) return 'Too hot to handle.';
        const value = Math.round(v.spec.price * RULES.chopValue * Math.max(0.2, v.hp / v.spec.hp));
        unseatPed(w, p, true);
        removeVehicle(w, v);
        w.earn(pl, value);
        w.notify('money', `+$${value} for the ${v.spec.name}`, pl);
        return null;
      }
      default:
        return 'Unknown purchase.';
    }
  }

  private canDeliver(r: Registration): boolean { return canDeliver(this.w, r); }

  /** Swap the previous delivery into storage only after the new footprint is clear. */
  private deliver(pl: Player, vi: number, place: Place, requested?: Registration): string | null {
    const w = this.w, registry = w.registry, spec = VEHICLES[vi];
    const owner = 'player:' + pl.ownerKey;
    const pad = place.pad ?? { x: place.x, y: place.y, angle: 0 };
    const pose = newBody(pad.x, pad.y, pad.angle);
    w.statics.resolveObb(pose, spec.length / 2, spec.width / 2);

    // After reconnecting the player has no garageCar entity ID. The VIN on the pad
    // still identifies the previous delivery even before it streams back in.
    const onPad = [...registry.owned(owner) ?? []].find(r => {
      if (r === requested || r.stored || r.impoundBay !== undefined || !this.canDeliver(r)) return false;
      const at = registry.location(r);
      return Math.hypot(at.x - pose.x, at.y - pose.y) < 1;
    });
    const previous = w.vehicles.get(pl.garageCar);
    const oldRecord = previous && registry.get(previous);
    const replaceable = oldRecord && oldRecord.owner === owner && oldRecord.impoundBay === undefined && this.canDeliver(oldRecord);
    const legacy = previous && !oldRecord && !previous.seats.some(Boolean) ? previous : undefined;
    const swap = onPad ?? (replaceable ? oldRecord : legacy);

    if (!parkingFits(w, spec, pose, requested, swap, true)) {
      // A dealer pad faces the showroom. The cab may fit while the trailer
      // overlaps a street fixture. Try nearby positions along the same curb.
      if (requested || !spec.trailer || place.verb !== 'dealer') return 'The delivery space is blocked.';
      const dx = -Math.sin(pad.angle), dy = Math.cos(pad.angle);
      const offset = [1, -1, 2, -2, 3, -3].find(n => parkingFits(w, spec,
        { x: pad.x + n * dx, y: pad.y + n * dy, angle: pad.angle }, undefined, swap, true));
      if (offset === undefined) return 'The delivery space is blocked.';
      pose.x = pad.x + offset * dx;
      pose.y = pad.y + offset * dy;
    }
    if (swap && swap.vin !== requested?.vin) {
      const record = registry.find(swap.vin);
      if (record) {
        const live = registry.liveVehicle(record.vin);
        registry.clearParking(record);
        record.stored = true;
        if (live) removeVehicle(w, live, true);
      } else if (legacy) removeVehicle(w, legacy);
    }

    const car = requested ? registry.show(requested) : spawnVehicle(w, vi, pose.x, pose.y, pose.angle, -1, { owner });
    const record = registry.get(car)!;
    registry.clearParking(record);
    Object.assign(car.body, pose);
    car.trailer = car.turret = pose.angle;
    car.ctl = emptyControls();
    car.spot = -1;
    car.owner = pl.id;
    car.persistent = true;
    record.at = { x: pose.x, y: pose.y };
    record.parked = { ...record.at };
    record.angle = pose.angle;
    pl.garageCar = car.id;
    return null;
  }
}
