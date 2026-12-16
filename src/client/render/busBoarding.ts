// The server has already seated these passengers. Keep their last street models
// for the walk to the door and suppress the corresponding seats until handoff.
import type { ViewEntity } from '../net/entities';
import type { PedView } from './pedMesh';

interface Approach {
  bus: number; busX: number; busY: number;
  x: number; y: number; z: number;
  door: number; start: number; arrive: number;
}

// Midpoints of the right-side seams in art/specs/vehicles.json, in model space.
const FRONT = .41 * 11.5, MIDDLE = -.07 * 11.5, SIDE = 1.3;
const STEP = .32, GAP = .42;

export class BusBoarding {
  private paths = new Map<number, Approach>();
  readonly walking = new Set<number>();

  begin(): void { this.walking.clear(); }

  // Called only for visible, nearby feeders. Positions are in the same street
  // coordinates as the models. Never create a walker from a seat on a late join.
  update(bus: ViewEntity, floor: number, now: number, peds: ReadonlyMap<number, PedView>,
    live: ReadonlyMap<number, unknown>, players: ReadonlyMap<number, unknown>,
    walk: (v: PedView, speed: number) => void): void {
    const seats = bus.occ;
    // Boarding starts below 2 m/s on the server. During braking the delayed
    // renderer can still show the faster approach. Allow that short roll only.
    if (!seats || seats.length <= 3 || Math.hypot(bus.vx, bus.vy) > 4) return;
    const c = Math.cos(bus.angle), s = Math.sin(bus.angle);
    for (let i = 3; i < seats.length; i += 3) {
      const id = seats[i], v = peds.get(id);
      if (!id || !v || live.has(id) || players.has(id) || v.lookKey || !v.root.visible || this.walking.has(id)) continue;
      const p = v.root.position;
      let path = this.paths.get(id);
      if (!path) {
        const dx = p.x - bus.x, dz = p.z - bus.y;
        const along = dx * c + dz * s, across = dz * c - dx * s;
        if (across < SIDE || across > 9 || Math.abs(along) > 9 || Math.abs(p.y - floor) > .6) continue;
        const door = Math.abs(along - FRONT) < Math.abs(along - MIDDLE) ? FRONT : MIDDLE;
        const distance = Math.hypot(along - door, across - SIDE - .55);
        const duration = Math.max(.2, Math.min(2.4, distance / 2.2));
        let arrive = now + duration;
        // Slot arrivals independently per door, even across successive snapshots.
        for (const other of this.paths.values()) {
          if (other.bus === bus.id && other.door === door) arrive = Math.max(arrive, other.arrive + GAP);
        }
        path = { bus: bus.id, busX: bus.x, busY: bus.y, x: p.x, y: p.y, z: p.z, door, start: arrive - duration, arrive };
        this.paths.set(id, path);
      }
      if (path.bus !== bus.id || now >= path.arrive + STEP || Math.hypot(bus.x - path.busX, bus.y - path.busY) > 1.5) continue;
      this.walking.add(id);
      const t = Math.max(0, Math.min(1, (now - path.start) / (path.arrive - path.start)));
      const step = Math.max(0, (now - path.arrive) / STEP);
      const side = SIDE + .55 - step * .55;
      const x = bus.x + c * path.door - s * side, z = bus.y + s * path.door + c * side;
      p.set(path.x + (x - path.x) * t, path.y + (floor - path.y) * t + .42 * step, path.z + (z - path.z) * t);
      v.root.rotation.y = step > 0 ? Math.PI / 2 - bus.angle : -Math.atan2(z - path.z, x - path.x);
      walk(v, now < path.start ? 0 : 2);
    }
  }

  // A seat cleared, a passenger reappeared, or the bus left view or pulled away.
  // WorldView's normal prune owns disposal, including on the last step.
  end(): void {
    for (const id of this.paths.keys()) if (!this.walking.has(id)) this.paths.delete(id);
  }
}
