import type { RaceCar, RaceView } from '../../../shared/race';
import { crossed, type StreetLoop } from '../../../shared/world/streetLoop';
import { vehicleBoxes } from '../ai/parking';
import { boxesOverlap } from '../../../shared/sim/dynamic';
import type { Player, Vehicle } from '../entities';
import type { World } from '../world';
import { park } from './raceGrid';

type Pose = StreetLoop['slots'][number];
type Driver = { origin?: Pose; car: RaceCar; vehicle: number; ped: number; x: number; y: number };
const requirement = 'Drive alone in a road car and stay behind the wheel until the start.';

function vehicle(w: World, pl: Player) {
  const p = w.peds.get(pl.pid), v = p && w.vehicles.get(p.vehicle);
  if (!p || p.dead || pl.jailed || !v || v.seats[0] !== p.id || p.seat !== 0 || v.seats.slice(1).some(Boolean)
    || v.wrecked || v.burning >= 0 || v.towedBy || v.wheelLoad || v.raceLoaner || v.raceReserved
    || v.spec.movement !== 'wheels' || v.spec.trailer || v.spec.hitch || v.spec.gaits
    || v.spec.length > 6 || v.spec.width > 2.6 || v.body.alt > 0.5) return;
  return v;
}

export class StreetRace {
  readonly view: RaceView;
  private drivers: Driver[] = [];
  private first = 0;
  gateChanged = false;

  constructor(private w: World, private loop: StreetLoop, host: Player, id: number) {
    this.view = { id, site: -1, course: 0, host: host.name, laps: 1, phase: 'open', t: 30, cars: [],
      street: { name: loop.name, gates: loop.gates, hostId: host.id } };
  }

  respond(pl: Player, action: string): string | null {
    const r = this.view;
    if (r.phase !== 'open' || (pl.id !== r.street!.hostId && !this.drivers.some(d => d.car.pid === r.street!.hostId))) return 'Entries closed.';
    const entered = this.drivers.some(d => d.car.pid === pl.id);
    if (action === 'decline') {
      this.drivers = this.drivers.filter(d => d.car.pid !== pl.id);
      r.cars = this.drivers.map(d => d.car);
      pl.send({ t: 'msg', kind: 'info', text: entered ? 'Entry withdrawn.' : 'Invitation declined.' });
      return null;
    }
    if (action !== 'join' || entered) return 'Invalid street entry.';
    if (this.drivers.length >= this.loop.slots.length) return 'The grid is full.';
    const v = vehicle(this.w, pl);
    if (!v) return requirement;
    const car = { pid: pl.id, name: pl.name, num: 0, gate: 0, lap: 0, best: 0, last: 0, done: 0, at: 0 };
    this.drivers.push({ car, vehicle: v.id, ped: pl.pid, x: 0, y: 0 });
    r.cars.push(car);
    return null;
  }

  private current(d: Driver) {
    const pl = this.w.players.get(d.car.pid);
    const v = pl && pl.pid === d.ped && vehicle(this.w, pl);
    return v && v.id === d.vehicle ? v : undefined;
  }

  private tell(text: string) {
    for (const pl of this.w.players.values()) pl.send({ t: 'msg', kind: 'info', text });
  }

  // Live poses include late arrivals that have not reached the spatial index yet.
  private occupied(at: Pose, car: Vehicle, staging: boolean) {
    const hl = car.spec.length / 2 + (staging ? 1 : 0), hw = car.spec.width / 2 + (staging ? 0.4 : 0);
    const box = { ...at, hl, hw };
    if (this.w.statics.resolveObb({ ...at }, hl, hw)) return true;
    for (const other of this.w.vehicles.values()) {
      const b = other.body;
      const reach = hl + hw + other.spec.length + (other.spec.trailer?.length ?? 0);
      if (other === car || b.alt > 2 || Math.abs(b.x - at.x) > reach || Math.abs(b.y - at.y) > reach) continue;
      if (staging && this.drivers.some(d => d.vehicle === other.id)) continue;
      for (const obstacle of vehicleBoxes(other.spec, b, other.trailer)) {
        if (boxesOverlap(box, obstacle)) return true;
      }
    }
    for (const p of this.w.peds.values()) {
      if (p.vehicle || Math.abs(p.body.x - at.x) > 6 || Math.abs(p.body.y - at.y) > 6) continue;
      if (boxesOverlap(box, { x: p.body.x, y: p.body.y, angle: 0, hl: 0.6, hw: 0.6 })) return true;
    }
    return false;
  }

  private blocked() {
    return this.drivers.some((d, i) => {
      const car = this.current(d);
      return !car || this.occupied(this.loop.slots[i], car, true);
    });
  }

  // Roll back a canceled countdown only. Never move a bystander or put a car
  // on top of traffic that has since filled its old spot.
  private cancelGrid(): false {
    delete this.w.streetGrid;
    for (const d of this.drivers) {
      const car = this.w.vehicles.get(d.vehicle);
      if (!car || !d.origin || car.seats.some(pid => pid && pid !== d.ped)) continue;
      if (!car.wrecked && !car.towedBy && !car.wheelLoad && !this.occupied(d.origin, car, false)) {
        park(car, d.origin);
      } else {
        this.w.players.get(d.car.pid)?.send({ t: 'msg', kind: 'warn', text: 'Your old spot is unsafe. Your car stayed at the start.' });
      }
      car.ctl.handbrake = false;
    }
    this.tell('Street race canceled before the green. The grid is no longer clear or a driver left.');
    return false;
  }

  step(dt: number): boolean {
    const r = this.view;
    this.gateChanged = false;
    if (r.phase === 'done') return (r.t -= dt) > 0;
    if (r.phase === 'open') {
      if (this.drivers.some(d => !this.w.players.has(d.car.pid))) {
        this.drivers = this.drivers.filter(d => this.w.players.has(d.car.pid));
        r.cars = this.drivers.map(d => d.car);
      }
      if (!this.drivers.some(d => d.car.pid === r.street!.hostId)) {
        this.tell('Street race canceled. The host left.');
        return false;
      }
      if ((r.t -= dt) > 0) return true;
      this.drivers = this.drivers.filter(d => {
        if (this.current(d)) return true;
        this.w.players.get(d.car.pid)?.send({ t: 'msg', kind: 'warn', text: requirement });
        return false;
      });
      if (this.drivers.length < 2 || !this.drivers.some(d => d.car.pid === r.street!.hostId) || this.blocked()) {
        this.tell('Street race canceled. The host, a rival and a clear grid are required.');
        return false;
      }
      this.drivers.forEach((d, i) => {
        d.car.num = i + 1;
        const slot = this.loop.slots[i];
        const car = this.current(d)!;
        const { x, y, angle } = car.body;
        d.origin = { x, y, angle };
        park(car, slot);
        d.x = slot.x; d.y = slot.y;
      });
      r.cars = this.drivers.map(d => d.car);
      const rear = this.loop.slots[this.drivers.length > 2 ? 2 : 0];
      this.w.streetGrid = { x: rear.x - 3, y: this.loop.gates[0].y };
      r.phase = 'grid'; r.t = 3;
      return true;
    }
    if (r.phase === 'grid') {
      if (this.blocked()) return this.cancelGrid();
      r.t -= dt;
      for (const d of this.drivers) {
        const v = this.current(d)!;
        park(v, this.loop.slots[d.car.num - 1]);
        if (r.t <= 0) v.ctl.handbrake = false;
      }
      if (r.t <= 0) { delete this.w.streetGrid; r.phase = 'racing'; r.t = 0; }
      return true;
    }
    r.t += dt;
    for (const d of this.drivers) {
      const c = d.car;
      if (c.done) continue;
      const v = this.current(d);
      if (!v || r.t > 240 || (this.first && r.t - this.first > 45)) { c.done = -1; continue; }
      const b = v.body;
      if (Math.hypot(b.x - d.x, b.y - d.y) > 8) { c.done = -1; continue; }
      if (crossed(this.loop.gates[c.gate!], d, b)) {
        c.gate = c.gate! + 1;
        this.gateChanged = true;
        if (c.gate === this.loop.gates.length) {
          c.done = c.last = Math.max(1, Math.round(r.t * 1000));
          c.lap = 1;
          // Settle before a finisher can disconnect during the grace period.
          if (!this.first) {
            this.first = r.t;
            const pl = this.w.players.get(c.pid)!;
            pl.cash += this.loop.prize;
            pl.send({ t: 'msg', kind: 'money', text: '$' + this.loop.prize + ' street race prize.' });
          }
        }
      }
      d.x = b.x; d.y = b.y;
    }
    r.cars.sort((a, b) => Number(a.done < 0) - Number(b.done < 0) || b.gate! - a.gate! || a.done - b.done || a.num - b.num);
    if (r.cars.every(c => c.done)) {
      r.phase = 'done'; r.t = 12;
      const winner = r.cars[0];
      if (winner.done > 0) {
        this.tell(winner.name + ' won ' + this.loop.name + '.');
      } else this.tell('Street race over. No finishers.');
    }
    return true;
  }
}
