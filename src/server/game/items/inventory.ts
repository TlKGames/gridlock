// The inventory (packs ITEMS, docs/INVENTORY.md): what players carry, guns and all, in equip slots
// and grids. Things are bought over counters, picked up off the street (walk over them), taken off
// bodies, out of tills, safes and vaults; moved about, used, dropped, handed over or sold to other
// players, stashed at your property or in a car's trunk (items/trunks.ts), fenced. Each player is sent their view
// whenever it or what's around them (a stash, a trunk, someone to trade with) changes.
import { ITEMS, RULES, vehicleIndex } from '../../../shared/packs';
import { type BuyKind, type C2S, type GearView, Mode, PK, type S2C } from '../../../shared/protocol';
import type { Ped, Pickup, Player } from '../entities';
import type { World } from '../world';
import { bagHeight, find, carried, gearWeight, newGrid, stowItem, takeOff } from './gear';
import { arm, armedFromGear } from './gearGuns';
import { equip, moveThing, quick, split } from './gearMove';
import { MAX_BAG_DEPTH } from '../../../shared/gearGrid';
import { MAX_THINGS, loadInto, viewGrid, viewSlots } from './gearSave';
import { atShopBench, fitPart, unfitPart } from './gunsmith';
import { useItem } from './itemUse';
import { lostOnBust, lostOnDeath } from './losses';
import { drop, dropThings, leftWhereDropped, roll } from './loot';
import { buyItem, fenceItem } from './shop';
import { Stashes } from './stashes';
import { nearPlayers, Trades } from './trade';
import { Trunks } from './trunks';

type ItemMsg = Extract<C2S, { t: 'item' }>;

/** Street finds are rare: at most RULES.streetItems near a player, a new one no sooner than every
 *  STREET_EVERY seconds, gone after STREET_LIFE (so driving about doesn't leave a trail of them). */
const LOOK_EVERY = 0.5, STREET_EVERY = 30, STREET_LIFE = 120;

export class Inventory {
  readonly stashes: Stashes;
  readonly trades: Trades;
  readonly trunks: Trunks;
  /** Gear changed: the room saves the character. */
  onChange: (pl: Player) => void = () => {};
  /** The last view each player was sent (JSON), so it's resent only when it changes. */
  private sent = new Map<number, string>();
  private selected = new WeakMap<Player, string>();
  private nextLook = 0;
  private nextStreet = 0;
  /** Each player's pickups underfoot they've been told there's no room for (told once while they
   *  stay on it). */
  private toldFull = new Map<number, Set<number>>();

  constructor(private w: World, saved?: ConstructorParameters<typeof Stashes>[1]) {
    this.stashes = new Stashes(w, saved);
    this.trunks = new Trunks(w, this.stashes);
    this.trades = new Trades(w, (pl) => this.changed(pl));
    w.onBody = (v, x, y, dropped) => this.body(v, x, y, dropped);
    w.onBusted = (pl) => this.busted(pl);
    w.onLoot = (source, x, y) => { drop(w, x, y, roll(w.rng, source)); };
  }

  private changed(pl: Player): void {
    this.sent.delete(pl.id);
    const p = this.w.peds.get(pl.pid);
    if (p) arm(pl.gear, p);
    this.onChange(pl);
  }

  private ped(pl: Player): Ped | undefined {
    const p = this.w.peds.get(pl.pid);
    return p && !p.dead && pl.mode < Mode.Dead ? p : undefined;
  }

  /** The grid beside your own on the screen: the open trunk you're at, else the stash of yours you're
   *  at, if any. */
  private stashAt(pl: Player, p: Ped) {
    const t = this.trunks.at(pl, p);
    if (t?.open) return { id: `t${t.v.id}`, name: `${t.v.spec.name} trunk`, grid: this.trunks.grid(t.v) };
    const spots = this.stashes.spotsAt(pl, p);
    const selected = this.selected.get(pl);
    const spot = spots.find(s => s.id === selected) ?? spots[0];
    if (!spot) { this.selected.delete(pl); return null; }
    this.selected.set(pl, spot.id);
    const choices = spots.length > 1 ? spots.map(({ id, name }) => ({ id, name })) : undefined;
    return { id: spot.id, name: spot.name, grid: this.stashes.get(spot.key), choices };
  }

  handle(pl: Player, m: ItemMsg): void {
    const w = this.w, p = this.ped(pl);
    if (!p) return;
    const u = Math.floor(Number(m.u)), n = Math.max(1, Math.floor(Number(m.n) || 1));
    const current = this.stashAt(pl, p);
    if (m.op === 'selectStash') {
      if (current?.choices?.some(s => s.id === m.stashId)) this.selected.set(pl, m.stashId!);
      this.send(pl, true);
      return;
    }
    // A delayed drop must never land in a different unit, even after a move-out.
    // Older clients may omit the ID only at unambiguous destinations.
    if ((m.stashId !== undefined && m.stashId !== current?.id) ||
        (current?.choices && m.stashId === undefined && (m.op === 'quick' || m.op === 'move'))) {
      this.send(pl, true);
      return;
    }
    const stash = current?.grid ?? null;
    let said: string | null = null;
    switch (m.op) {
      case 'use': said = useItem(w, pl, p, u); break;
      case 'drop': {
        if (w.map.isWater(p.body.x, p.body.y)) { said = 'Move onto dry ground to drop items.'; break; }
        const source = find(pl.gear, u);
        if (source && bagHeight(source.t) > MAX_BAG_DEPTH) { said = 'Unpack the nested bags first.'; break; }
        const t = takeOff(pl.gear, u, n);
        if (t) for (const id of dropThings(w, p.body.x, p.body.y, [t])) w.pickups.get(id)!.droppedBy = p.id;
        break;
      }
      case 'give': said = this.trades.give(pl, u, n, Number(m.to)); break;
      case 'offer': said = this.trades.offer(pl, u, n, Number(m.to), Math.floor(Number(m.price))); break;
      case 'accept': case 'decline': said = this.trades.answer(pl, m.offerId, m.op === 'accept'); break;
      case 'move': if (m.dest && typeof m.dest === 'object') said = moveThing(pl.gear, stash, u, m.dest); break;
      case 'equip': said = equip(pl.gear, stash, u); break;
      case 'quick': said = stash ? quick(pl.gear, stash, u) : 'Not at a place of yours.'; break;
      case 'split': said = split(pl.gear, stash, u, Math.floor(Number(m.n))); break;
      case 'trunk': said = this.trunks.force(pl, p, Number(m.vid)); break;
      case 'fit': case 'unfit':
        if (!this.atBench(pl, p)) { said = 'Guns are worked on at a workbench: a gun shop\'s, or at a place of yours.'; break; }
        said = m.op === 'fit' ? fitPart(pl.gear, stash, Math.floor(Number(m.to)), u) : unfitPart(pl.gear, stash, u, Math.floor(Number(m.n)));
        break;
    }
    if (said) w.notify('info', said, pl);
    this.changed(pl);
    this.send(pl); // the screen shows the move now, not at the next look round
  }

  /** At a workbench: a gun shop's, or at a place of yours (where your stash is). */
  private atBench(pl: Player, p: Ped): boolean {
    return atShopBench(this.w, p) || !!this.stashes.at(pl, p);
  }

  /** Something was put in `pl`'s pockets from outside (World.onGear): rearm, save, resend. */
  gave(pl: Player): void { this.changed(pl); this.send(pl); }

  /** `item` / `goods` / `fence` over a counter (the 'buy' message). Error or null. */
  buy(pl: Player, kind: BuyKind, id: string, place: number): string | null {
    const err = kind === 'fence' ? fenceItem(this.w, pl, Math.floor(Number(id)), place) : buyItem(this.w, pl, id, kind === 'goods', place);
    if (!err) { this.changed(pl); this.send(pl); }
    return err;
  }

  /** What `pl`'s inventory screen shows. */
  view(pl: Player): GearView {
    const w = this.w, p = this.ped(pl), g = pl.gear;
    const carOf = (vin: string) => { const r = w.registry.find(vin); return r ? vehicleIndex(r.model) : undefined; };
    const worn = (s: 'rig' | 'backpack') => { const t = g.slots[s]; return t && 'grids' in t ? (t.grids ?? []).map((x) => viewGrid(x, carOf)) : []; };
    const stash = p ? this.stashAt(pl, p) : null;
    const shut = p ? this.trunks.at(pl, p) : null;
    const trunk = shut && !shut.open ? shut.v : null;
    return {
      slots: viewSlots(g, carOf), pockets: g.pockets.map((x) => viewGrid(x, carOf)), rig: worn('rig'), backpack: worn('backpack'),
      kg: Math.round(gearWeight(g) * 10) / 10,
      stash: stash ? { id: stash.id, choices: stash.choices, name: stash.name, grid: viewGrid(stash.grid, carOf) } : null,
      trunk: trunk ? { vid: trunk.id, name: trunk.spec.name } : null,
      near: nearPlayers(w, pl).map((o) => [o.id, o.name]),
      offer: this.trades.offerTo(pl),
      grave: this.grave(pl),
      bench: !!p && this.atBench(pl, p),
    };
  }

  /** Where the latest of `pl`'s things that fell off them when they died lies, if any's left. */
  private grave(pl: Player): [number, number] | null {
    let last: Pickup | undefined;
    for (const pk of this.w.pickups.values()) if (pk.grave === pl.ownerKey && (!last || pk.id > last.id)) last = pk;
    return last ? [Math.round(last.x * 10) / 10, Math.round(last.y * 10) / 10] : null;
  }

  /** Sends the view if it changed since last time (`force`: anyway). */
  send(pl: Player, force = false): void {
    const json = JSON.stringify({ t: 'bag', ...this.view(pl) } satisfies S2C);
    if (!force && this.sent.get(pl.id) === json) return;
    this.sent.set(pl.id, json);
    pl.sendRaw(json);
  }

  forget(pl: Player): void { this.selected.delete(pl); this.sent.delete(pl.id); this.toldFull.delete(pl.id); }

  update(): void {
    const w = this.w;
    // A ped's weapons are its gear's gun slots: a new ped (respawned) or a list replaced elsewhere is made again.
    for (const pl of w.players.values()) { const p = w.peds.get(pl.pid); if (p && !armedFromGear(p)) arm(pl.gear, p); }
    this.pickups();
    this.trades.update();
    if (w.time >= this.nextLook) {
      this.nextLook = w.time + LOOK_EVERY;
      this.trunks.update();
      for (const pl of w.players.values()) this.send(pl);
    }
    if (w.time >= this.nextStreet) { this.nextStreet = w.time + STREET_EVERY; this.street(); }
  }

  /** Walking over an item puts it on you, as much as fits (a rig or backpack is worn if you've none). */
  private pickups(): void {
    const w = this.w;
    for (const pl of w.players.values()) {
      const p = this.ped(pl);
      if (!p || p.vehicle) { this.toldFull.delete(pl.id); continue; }
      const told = this.toldFull.get(pl.id), still = new Set<number>();
      for (const pk of w.pickups.values()) {
        if (pk.type !== PK.item || leftWhereDropped(pk, p.id, p.body.x, p.body.y, 1.4)) continue;
        if (Math.abs(pk.x - p.body.x) > 1.4 || Math.abs(pk.y - p.body.y) > 1.4) continue;
        const inside = pk.inside && ITEMS[pk.weapon].container ? this.unpack(pk) : undefined;
        const got = stowItem(carried(pl.gear), pk.weapon, pk.value, { catchId: pk.catchId, catchLb: pk.catchLb, vin: pk.vin, bought: !!pk.bought, gear: pl.gear, inside });
        if (!got) {
          // Said once while you stand on it, not over and over.
          if (!told?.has(pk.id)) w.notify('warn', `No room for the ${ITEMS[pk.weapon].name.toLowerCase()}.`, pl);
          still.add(pk.id);
          continue;
        }
        w.notify('info', `Picked up ${ITEMS[pk.weapon].name}${got > 1 ? ' ×' + got : ''}`, pl);
        pk.value -= got;
        if (pk.value <= 0) w.pickups.delete(pk.id);
        this.changed(pl);
      }
      if (still.size) this.toldFull.set(pl.id, still); else this.toldFull.delete(pl.id);
    }
  }

  /** A dropped rig's or backpack's grids, with what was in them. */
  private unpack(pk: Pickup) {
    const grids = ITEMS[pk.weapon].container!.grids.map((c) => newGrid(c));
    const budget = { left: MAX_THINGS };
    grids.forEach((g, k) => loadInto(g, pk.inside?.[k], budget));
    return grids;
  }

  /** A few things lying about near each player: on the sidewalk somewhere down the street. */
  private street(): void {
    const w = this.w;
    if (!ITEMS.some((it) => it.found?.street)) return;
    for (const pl of w.players.values()) {
      const p = this.ped(pl);
      if (!p) continue;
      const at = w.pedPos(p);
      let near = 0;
      for (const pk of w.pickups.values()) if (pk.street && Math.hypot(pk.x - at.x, pk.y - at.y) < 140) near++;
      if (near >= RULES.streetItems) continue;
      const a = w.rng.next() * Math.PI * 2, d = 35 + w.rng.next() * 75;
      const { seg, t } = w.map.nearestSegment(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d);
      const off = (seg.width / 2 + 1.6) * (w.rng.next() < 0.5 ? -1 : 1);
      const spot = seg.axis === 'h' ? { x: seg.x0 + t, y: seg.y0 + off } : { x: seg.x0 + off, y: seg.y0 + t };
      if (seg.bridge || w.map.isWater(spot.x, spot.y) || w.statics.resolveCircle({ ...spot }, 0.4)) continue;
      for (const id of drop(w, spot.x, spot.y, roll(w.rng, 'street'), STREET_LIFE)) w.pickups.get(id)!.street = true;
    }
  }

  /** What falls out of someone who dies: a player's found things (losses.ts), marked on their map; a
   *  stranger's pockets (and, if they drive, sometimes their car's key). */
  private body(v: Ped, x: number, y: number, dropped: number[]): void {
    const w = this.w, pl = v.player;
    if (pl) {
      const ids = [...dropped, ...dropThings(w, x, y, lostOnDeath(pl.gear), RULES.graveLife)];
      for (const id of ids) { const pk = w.pickups.get(id); if (pk) Object.assign(pk, { grave: pl.ownerKey, life: RULES.graveLife }); }
      arm(pl.gear, v);
      this.changed(pl);
      return;
    }
    const finds = roll(w.rng, 'body');
    const key = ITEMS.findIndex((it) => it.key);
    const car = key >= 0 && v.resident ? [...w.registry.owned('house:' + v.resident.household) ?? []][0] : undefined;
    if (car && w.rng.next() < RULES.carKeyChance) finds.push({ i: key, n: 1, vin: car.vin });
    if (finds.length) drop(w, x, y, finds);
  }

  /** Busted: the police keep your guns (but a blade) and what you shouldn't have had. */
  private busted(pl: Player): void {
    const taken = lostOnBust(pl.gear);
    if (!taken.length) return;
    this.w.notify('warn', `Confiscated: ${taken.join(', ')}.`, pl);
    this.changed(pl);
  }
}
