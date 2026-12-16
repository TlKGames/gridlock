// Server-owned fuel. The reserve is protected until there is a way to recover a dry car.
import { gasLayout } from '../../../shared/world/gas';
import type { City } from '../../../shared/world/cityTypes';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { explode, spawnFire } from '../combat/damage';

const RESERVE = 10, METRES_PER_PERCENT = 200, FILL_PER_SECOND = 12;
const REPAIR_SECONDS = 30;
interface Pump {
  x: number; y: number;
  damagedUntil: number; offlineUntil: number;
  owner: number; lease: number;
}

export function fuelLevel(raw?: number): number {
  return raw !== undefined && Number.isFinite(raw) ? Math.max(RESERVE, Math.min(100, raw)) : 100;
}

export class FuelStations {
  private readonly pumps: Pump[] = [];
  private readonly pending: { pump: Pump; by: number }[] = [];

  constructor(city: Pick<City, 'services' | 'lots'>) {
    for (const place of city.services) {
      if (place.verb !== 'gas') continue;
      const lot = city.lots[place.lot];
      if (!lot?.building) continue;
      for (const p of gasLayout(lot).pumps) {
        this.pumps.push({ ...p, damagedUntil: 0, offlineUntil: 0, owner: 0, lease: 0 });
      }
    }
  }

  eligible(v: Vehicle): boolean {
    const s = v.spec;
    return this.pumps.length > 0 && (s.movement === 'wheels' || s.movement === 'bike') &&
      !s.gaits && s.seats > 0 && s.accel > 0;
  }

  private nearest(x: number, y: number, reach: number): Pump | undefined {
    let best: Pump | undefined, limit = reach * reach;
    for (const p of this.pumps) {
      const dx = x - p.x, dy = y - p.y, d = dx * dx + dy * dy;
      if (d < limit) { best = p; limit = d; }
    }
    return best;
  }

  // Queue the reaction once. Never mutate the scene in the middle of resolving an impact.
  impact(time: number, x: number, y: number, by: number, hard = false): void {
    const p = this.nearest(x, y, hard ? 1.55 : 1.15);
    if (!p || time < p.offlineUntil) return;
    if (!hard && time >= p.damagedUntil) { p.damagedUntil = time + 5; return; }
    p.offlineUntil = time + REPAIR_SECONDS;
    p.damagedUntil = p.owner = p.lease = 0;
    this.pending.push({ pump: p, by });
  }

  tick(w: World, dt: number): void {
    if (!this.pumps.length) return;
    for (const { pump: p, by } of this.pending) {
      explode(w, p.x, p.y, 5, 45, by);
      spawnFire(w, p.x, p.y, 2, 12, by);
    }
    this.pending.length = 0;
    // One pass per room tick, regardless of input batching or the number of passengers.
    for (const pl of w.players.values()) {
      const ped = w.peds.get(pl.pid);
      if (!ped?.vehicle || ped.seat !== 0 || ped.dead) continue;
      const v = w.vehicles.get(ped.vehicle);
      if (!v || v.seats[0] !== ped.id || !this.eligible(v)) continue;
      v.pump = undefined;
      if (v.wrecked || v.burning >= 0 || v.towedBy || v.body.alt > 0.5) continue;
      const b = v.body, speed = Math.hypot(b.vx, b.vy);
      if (speed > 0.35) {
        v.fuel = Math.max(RESERVE, fuelLevel(v.fuel) - speed * dt / METRES_PER_PERCENT);
        continue;
      }
      const p = this.nearest(b.x, b.y, 4.6);
      if (!p) continue;
      if (w.time < p.offlineUntil) { v.pump = 'offline'; continue; }
      const level = fuelLevel(v.fuel);
      if (level >= 100) { v.pump = 'full'; continue; }
      if (p.owner !== v.id && w.time < p.lease) { v.pump = 'busy'; continue; }
      p.owner = v.id;
      p.lease = w.time + dt * 1.5;
      v.fuel = Math.min(100, level + FILL_PER_SECOND * dt);
      v.pump = v.fuel === 100 ? 'full' : 'filling';
    }
  }
}
