import { RULES, vehicleIndex } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import { newBody } from '../../../shared/sim/physics';
import { callId, cruise, DEPART, port, RETURN, type Passage, type Pier } from '../../../shared/voyage';
import type { Player, Vehicle } from '../entities';
import { freeSeat, seatPed, spawnVehicle, unseatPed } from '../factory';
import type { World } from '../world';

export interface VoyageSave {
  active?: { id: number; location: Pier; destination: Pier; roster: string[] };
  ashore: string[];
}

/** One ship per room. Only owner keys cross a restart. Gear never leaves the player profile. */
export class Voyage {
  private ship?: Vehicle;
  private readonly dock;
  private id: number;
  private roster = new Set<string>();
  private ashore = new Set<string>();

  constructor(private w: World, saved: VoyageSave | undefined, private checkpoint: () => void) {
    this.dock = port(w.city);
    this.id = callId(w.gameDay, w.gameMinutes);
    if (Array.isArray(saved?.ashore)) for (const key of saved.ashore) if (typeof key === 'string') this.ashore.add(key);
    const trip = saved?.active, d = this.dock;
    if (d && this.available() && vehicleIndex('cruiser') >= 0) {
      const pose = cruise(d, w.gameMinutes, RULES.gameMinutesPerSecond);
      const v = this.ship = spawnVehicle(w, vehicleIndex('cruiser'), pose.x, pose.y, pose.angle, -1, { publicService: true });
      v.persistent = true;
      v.voyageDock = d;
      Object.assign(v.body, pose);
    }
    if (trip && Array.isArray(trip.roster)) {
      // Reconstruct hull and velocity from the saved room clock, never from client coordinates.
      const current = this.ship && d && trip.id === this.id && w.gameMinutes % 60 < RETURN &&
        trip.destination?.x === d.x && trip.destination?.y === d.y &&
        Math.hypot(trip.location?.x - this.ship.body.x, trip.location?.y - this.ship.body.y) < .1;
      for (const key of new Set(trip.roster)) if (typeof key === 'string') {
        if (current && this.roster.size < this.ship!.seats.length - 1) {
          this.roster.add(key);
          this.ashore.delete(key);
        } else this.ashore.add(key);
      }
    }
  }

  private available() {
    const d = this.dock;
    return d && this.w.map.onDock(d.x, d.y) && !this.w.map.isWater(d.x, d.y);
  }

  save(): VoyageSave | undefined {
    const v = this.ship;
    if (!this.roster.size && !this.ashore.size) return;
    const ashore = [...this.ashore];
    if (!v || !this.roster.size) return { ashore };
    return { ashore, active: {
      id: this.id, location: { x: v.body.x, y: v.body.y }, destination: { ...this.dock! }, roster: [...this.roster],
    } };
  }

  booked(key: string) { return this.roster.has(key) || this.ashore.has(key); }

  reset(key: string) { this.roster.delete(key); this.ashore.delete(key); }

  private land(pl: Player) {
    const p = this.w.peds.get(pl.pid), d = this.dock;
    this.reset(pl.ownerKey);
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
    this.checkpoint();
  }

  update() {
    const w = this.w, v = this.ship;
    if (!v) return;
    const id = callId(w.gameDay, w.gameMinutes);
    const arrive = this.id !== id || w.gameMinutes % 60 >= RETURN || w.vehicles.get(v.id) !== v ||
      (this.roster.size && !this.available());
    this.id = id;
    if (this.roster.size) {
      for (const pl of w.players.values()) {
        if (!this.roster.has(pl.ownerKey)) continue;
        if (w.vehicles.has(v.id) && w.peds.get(pl.pid)?.vehicle !== v.id) this.reset(pl.ownerKey);
        else if (arrive) {
          this.land(pl);
          w.notify('info', 'Bayhaven Loop · Back on the north shore.', pl);
        }
      }
      if (arrive) {
        for (const key of this.roster) this.ashore.add(key);
        this.roster.clear();
        this.checkpoint();
      }
    }
    if (!w.vehicles.has(v.id)) { this.ship = undefined; return; }
    Object.assign(v.body, cruise(this.dock!, w.gameMinutes, RULES.gameMinutesPerSecond));
  }
}
