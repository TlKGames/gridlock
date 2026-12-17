// One December sortie per calendar evening. Only the room decides who is
// still flying. Save formation slots, never transient vehicle or pickup IDs.
import { dateOf } from '../../../shared/calendar';
import { RULES, UNIVERSE, vehicleIndex } from '../../../shared/packs';
import { PK, type FlyoverMark } from '../../../shared/protocol';
import type { City } from '../../../shared/world/cityTypes';
import type { Vehicle } from '../entities';
import { removeVehicle, spawnVehicle } from '../factory';
import type { World } from '../world';
import { crime } from './wanted';

const START = 20 * 60, DURATION = 180, WAVE = 45;
type Result = 'escaped' | 'down';
export interface FlightSave {
  day: number;
  hp: number[];
  result?: Result;
  nextDrop: number;
}

// Cross the middle twice per circuit. Offset the chase along the same
// curve so a turn never swaps the pursuers onto the leading edge.
export function flightPath(city: City, minute: number) {
  const x0 = city.xs[0].pos, y0 = city.ys[0].pos;
  const width = city.xs[city.xs.length - 1].pos - x0, height = city.ys[city.ys.length - 1].pos - y0;
  const rx = width * 0.39, ry = height * 0.34;
  const rate = 35 / Math.max(1, Math.hypot(rx, 2 * ry));
  const phase = minute * rate + city.seed % 17;
  const vx = rx * Math.cos(phase) * rate, vy = 2 * ry * Math.cos(2 * phase) * rate;
  return { x: x0 + width / 2 + rx * Math.sin(phase), y: y0 + height / 2 + ry * Math.sin(2 * phase),
    vx: vx * RULES.gameMinutesPerSecond, vy: vy * RULES.gameMinutesPerSecond, angle: Math.atan2(vy, vx) };
}

export class Flyover {
  private state?: FlightSave;
  private craft = new Map<number, Vehicle>();
  private gifts = new Set<number>();
  private closedDay?: number;

  save(): FlightSave | undefined {
    const s = this.state;
    return s && { ...s, hp: [...s.hp] };
  }

  restore(w: World, s?: FlightSave): void {
    if (!s || this.state || UNIVERSE.id !== 'bayhaven' || s.day !== w.calendarDay ||
      dateOf(s.day, 0, w.calendar).month !== 12 || !Array.isArray(s.hp) || s.hp.length < 2 || s.hp.length > 4 ||
      (!s.result && (!s.hp[0] || !s.hp.slice(1).some(Boolean))) ||
      !s.hp.every(h => Number.isFinite(h) && h >= 0 && h <= 300) ||
      !Number.isFinite(s.nextDrop) || (s.result && !['escaped', 'down'].includes(s.result))) return;
    this.state = { ...s, hp: [...s.hp] };
    this.update(w);
  }

  mark(): FlyoverMark | undefined {
    const lead = this.craft.get(0);
    if (!lead) return;
    return { x: Math.round(lead.body.x), y: Math.round(lead.body.y), count: this.craft.size - 1 };
  }

  private clear(w: World): void {
    for (const v of this.craft.values()) removeVehicle(w, v);
    this.craft.clear();
    for (const id of this.gifts) w.pickups.delete(id);
    this.gifts.clear();
  }

  private gift(w: World, v: Vehicle, value: number): void {
    // Find an open landing spot under the flight, never water or a roof.
    for (let i = 0; i < 40; i++) {
      const x = v.body.x + i * Math.cos(i * 2.4), y = v.body.y + i * Math.sin(i * 2.4);
      if (w.map.isWater(x, y) || w.statics.floorAt(x, y) > 0 || w.statics.resolveCircle({ x, y }, 0.6)) continue;
      const id = w.id();
      w.pickups.set(id, { id, kind: 'pickup', type: PK.cash, x, y, value, weapon: -1, life: 90, gift: {
        start: Math.round(w.time * 1000), x: v.body.x, y: v.body.y, z: v.body.alt + w.statics.groundAt(v.body.x, v.body.y),
      } });
      this.gifts.add(id);
      return;
    }
  }

  private finish(w: World, result: Result): void {
    const s = this.state!;
    if (s.result) return;
    s.result = result;
    const lead = this.craft.get(0)!;
    if (result === 'escaped') this.gift(w, lead, 250);
    for (const v of this.craft.values()) removeVehicle(w, v);
    this.craft.clear();
    w.notify('info', result === 'escaped' ? 'Nicky Claus escaped the pursuit!' : 'Nicky Claus is down. Swiftbox owns the skies again.');
  }

  damage(w: World, v: Vehicle, amount: number, attacker: number): void {
    const s = this.state, slot = v.flightSlot;
    if (!s || s.result || slot === undefined || this.craft.get(slot) !== v) return;
    const p = w.peds.get(attacker);
    if (slot && p?.player) crime(w, p, 'assaultLaw', v.body.x, v.body.y);
    s.hp[slot] = v.hp = Math.max(0, v.hp - amount * RULES.vehicleHpTake);
    if (v.hp) return;
    if (!slot) return this.finish(w, 'down');
    this.craft.delete(slot);
    removeVehicle(w, v);
    if (this.craft.size === 1) this.finish(w, 'escaped');
  }

  update(w: World): void {
    const elapsed = w.gameMinutes - START, day = w.calendarDay;
    if (this.state && (day !== this.state.day || elapsed < 0 || elapsed >= DURATION)) {
      this.clear(w);
      this.closedDay = this.state.day;
      this.state = undefined;
    }
    if (elapsed < 0 || elapsed >= DURATION || this.closedDay === day || UNIVERSE.id !== 'bayhaven') return;
    if (!this.state) {
      if (elapsed >= DURATION - 10 || dateOf(day, 0, w.calendar).month !== 12) return;
      this.state = { day, hp: [180], nextDrop: elapsed + 12 };
    }
    const s = this.state;
    if (s.result) return;
    const count = Math.min(3, 1 + Math.floor(elapsed / WAVE));
    while (s.hp.length <= count) s.hp.push(90);
    for (let i = 0; i < s.hp.length; i++) {
      if (!s.hp[i]) continue;
      const at = flightPath(w.city, elapsed - i * 1.45);
      let v = this.craft.get(i);
      if (!v) {
        v = spawnVehicle(w, vehicleIndex(i ? 'heli_police' : 'nicky_sleigh'), at.x, at.y, at.angle, -1, { publicService: true });
        v.flightSlot = i;
        v.persistent = true;
        v.siren = i > 0;
        v.hp = s.hp[i];
        this.craft.set(i, v);
      }
      Object.assign(v.body, at, { alt: Math.max(45, w.statics.floorAt(at.x, at.y) + 6) + i * 5 });
    }
    if (elapsed >= s.nextDrop) {
      this.gift(w, this.craft.get(0)!, 50);
      s.nextDrop = elapsed + 15;
    }
    if (elapsed >= DURATION - 10) this.finish(w, 'escaped');
  }
}
