import { RULES, vehicleIndex } from '../../../shared/packs';
import { Mode, type S2C } from '../../../shared/protocol';
import { newBody } from '../../../shared/sim/physics';
import { callId, containerKg, freight, type CrewCommand, cruise, DEPART, port, RETURN, type Passage, type Pier } from '../../../shared/voyage';
import type { Player, Vehicle } from '../entities';
import { freeSeat, removeVehicle, seatPed, spawnVehicle, unseatPed } from '../factory';
import type { World } from '../world';
import { ShipWork, type ShipLedger } from './shipWork';
import { weighBoat } from './boatLoad';

export interface VoyageSave {
  ledger?: ShipLedger;
  active?: { route?: 2; id: number; location: Pier; destination: Pier; roster: string[] };
  ashore: string[];
}

/** One ship per room. Only owner keys cross a restart. Gear never leaves the player profile. */
export class Voyage {
  private work: ShipWork;
  private ship?: Vehicle;
  private readonly dock;
  private id: number;
  private roster = new Set<string>();
  private ashore = new Set<string>();

  constructor(private w: World, saved: VoyageSave | undefined, private checkpoint: (pl?: Player) => void) {
    this.work = new ShipWork(saved?.ledger);
    this.dock = port(w.city);
    this.id = callId(w.gameDay, w.gameMinutes);
    if (Array.isArray(saved?.ashore)) for (const key of saved.ashore) if (typeof key === 'string') this.ashore.add(key);
    const trip = saved?.active, d = this.dock;
    this.spawn();
    if (trip && Array.isArray(trip.roster)) {
      // Reconstruct hull and velocity from the saved room clock, never from client coordinates.
      // Pre-liner saves used a berth 1.2 metres closer to the pier.
      const berthOffset = trip.route === undefined ? 1.2 : 0;
      const current = this.ship && d && trip.id === this.id && w.gameMinutes % 60 < RETURN &&
        trip.destination?.x === d.x && trip.destination?.y === d.y &&
        Math.hypot(trip.location?.x - this.ship.body.x, trip.location?.y - berthOffset - this.ship.body.y) < .1;
      for (const key of new Set(trip.roster)) if (typeof key === 'string') {
        if (current && this.roster.size < this.ship!.seats.length - 1) {
          this.roster.add(key);
          this.ashore.delete(key);
        } else this.ashore.add(key);
      }
    }
    this.work.finish(this.id, this.roster, false);
    this.loadDeck();
  }

  private spawn() {
    const d = this.dock;
    if (!d || !this.available()) return;
    const type = vehicleIndex(freight(this.id) ? 'bay_freighter' : 'bay_liner');
    if (type < 0) return;
    const pose = cruise(d, this.w.gameMinutes, RULES.gameMinutesPerSecond);
    const v = this.ship = spawnVehicle(this.w, type, pose.x, pose.y, pose.angle, -1, { publicService: true });
    v.persistent = true;
    v.voyageDock = d;
    Object.assign(v.body, pose);
  }

  private loadDeck() {
    const v = this.ship;
    if (!v || !freight(this.id)) return;
    const slots = this.work.view('', this.id, 0).taken;
    v.cargoMask = slots.reduce((mask,i) => mask | (1 << i), 0);
    v.holdKg = slots.reduce((kg,i) => kg + containerKg[i], 0);
    weighBoat(this.w, v);
  }

  sync(pl: Player) {
    if (this.ship) pl.send({ t: 'ship', view: { ...this.work.view(pl.ownerKey, this.id, this.roster.size), aboard: this.roster.has(pl.ownerKey) } } satisfies S2C);
  }

  private changed(pl?: Player) {
    this.loadDeck();
    for (const other of this.w.players.values()) this.sync(other);
    this.checkpoint(pl);
  }

  crew(pl: Player, msg: CrewCommand) {
    const w = this.w, d = this.dock, p = w.peds.get(pl.pid), v = this.ship;
    if (!v || !p || !d || w.vehicles.get(v.id) !== v || w.players.get(pl.id) !== pl || pl.gone ||
        pl.jailed || pl.down || p.dead || p.down || p.move || pl.mode !== Mode.Foot) return;
    const aboard = this.roster.has(pl.ownerKey) && p.vehicle === v.id;
    const atPier = !p.vehicle && p.body.alt <= .3 && this.available() && !w.map.isWater(p.body.x,p.body.y) &&
      Math.hypot(p.body.x-d.x, p.body.y-d.y) <= 3;
    if (msg.op === 'sign' && msg.call === this.id && w.gameMinutes % 60 < DEPART && aboard) {
      if (this.work.sign(pl.ownerKey, this.id, msg.slot)) return this.changed();
      w.notify('info', 'Shift unavailable. Check the roster.', pl);
    }
    if (msg.op === 'work' && this.work.work(w, pl, msg, aboard, !!atPier)) return this.changed(pl);
    this.sync(pl);
  }

  private available() {
    const d = this.dock;
    return d && this.w.map.onDock(d.x, d.y) && !this.w.map.isWater(d.x, d.y);
  }

  save(): VoyageSave | undefined {
    const v = this.ship;
    const ledger = this.work.save();
    if (!this.roster.size && !this.ashore.size && !ledger) return;
    const ashore = [...this.ashore];
    const save: VoyageSave = ledger ? { ashore, ledger } : { ashore };
    if (!v || !this.roster.size) return save;
    return { ...save, active: {
      route: 2, id: this.id, location: { x: v.body.x, y: v.body.y }, destination: { ...this.dock! }, roster: [...this.roster],
    } };
  }

  booked(key: string) { return this.roster.has(key) || this.ashore.has(key); }

  drop(key: string) {
    this.work.cancel(key);
    this.ashore.delete(key);
    if (this.roster.delete(key)) this.loadDeck();
  }

  reset(key: string) { this.drop(key); this.work.reset(key); }

  private land(pl: Player) {
    const p = this.w.peds.get(pl.pid), d = this.dock;
    this.drop(pl.ownerKey);
    if (!p || pl.jailed || p.dead || pl.mode !== Mode.Foot) return;
    if (p.vehicle) unseatPed(this.w, p, false);
    // The sidewalk behind the original landing stays dry if the deck is missing.
    if (d) Object.assign(p.body, newBody(d.x, this.available() ? d.y : this.w.map.shore.lo + 1.5));
  }

  resume(pl: Player) {
    const key = pl.ownerKey, p = this.w.peds.get(pl.pid), v = this.ship;
    if (this.ashore.has(key)) this.land(pl);
    else if (this.roster.has(key)) {
      const seat = v ? freeSeat(v, 1) : -1;
      if (v && p && seat > 0 && this.available()) seatPed(this.w, p, v, seat);
      else this.land(pl);
    } else return;
    this.checkpoint();
  }

  handle(pl: Player, msg: Passage) {
    const w = this.w, p = w.peds.get(pl.pid), v = this.ship, d = this.dock;
    if (!v || w.vehicles.get(v.id) !== v || !d || !p || w.players.get(pl.id) !== pl || pl.gone || pl.jailed || pl.down || p.dead ||
        p.down || p.move || pl.mode !== Mode.Foot || msg.id !== this.id || w.gameMinutes % 60 >= DEPART) return;
    if (msg.op === 'cancel') {
      if (!this.roster.has(pl.ownerKey) || p.vehicle !== v.id) return;
      this.land(pl);
      w.notify('info', 'Boarding cancelled. You’re back on the pier.', pl);
    } else if (msg.op === 'board') {
      if (p.vehicle || p.body.alt > .3 || this.roster.has(pl.ownerKey) || !this.available() ||
          Math.hypot(p.body.x-d.x, p.body.y-d.y) > 3 || w.map.isWater(p.body.x, p.body.y)) return;
      const seat = freeSeat(v, 1);
      if (seat < 0 || this.roster.size >= v.seats.length - 1) {
        w.notify('info', 'This sailing is full. Boarding reopens on the hour.', pl);
        return;
      }
      this.roster.add(pl.ownerKey);
      seatPed(w, p, v, seat);
      w.notify('info', 'Welcome aboard the Bayhaven Loop. You can cancel until departure.', pl);
    } else return;
    this.changed();
  }

  update() {
    const w = this.w, v = this.ship;
    if (!v) return;
    const id = callId(w.gameDay, w.gameMinutes);
    const arrive = this.id !== id || w.gameMinutes % 60 >= RETURN || w.vehicles.get(v.id) !== v ||
      (this.roster.size && !this.available());
    const swap = id !== this.id;
    const docked = !!arrive && this.roster.size > 0;
    if (docked) {
      const completed = this.available() && w.vehicles.has(v.id) &&
        (w.gameMinutes % 60 >= RETURN || id > this.id);
      this.work.finish(this.id, completed ? this.roster : new Set(), true);
    }
    if (this.roster.size) {
      for (const pl of w.players.values()) {
        if (!this.roster.has(pl.ownerKey)) continue;
        if (w.vehicles.has(v.id) && w.peds.get(pl.pid)?.vehicle !== v.id) this.drop(pl.ownerKey);
        else if (arrive) {
          this.land(pl);
          w.notify('info', 'Bayhaven Loop · Back on the north shore.', pl);
        }
      }
      if (arrive) {
        for (const key of this.roster) this.ashore.add(key);
        this.roster.clear();
      }
    }
    if (swap) {
      if (w.vehicles.has(v.id)) removeVehicle(w, v);
      this.id = id;
      this.ship = undefined;
      this.spawn();
      this.changed();
      return;
    }
    if (docked) this.changed();
    if (!w.vehicles.has(v.id)) { this.ship = undefined; return; }
    Object.assign(v.body, cruise(this.dock!, w.gameMinutes, RULES.gameMinutesPerSecond));
  }
}
