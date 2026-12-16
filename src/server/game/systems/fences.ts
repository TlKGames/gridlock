import type { S2C } from '../../../shared/protocol';
import { FenceStrike, type FenceRun } from '../../../shared/world/fenceRuns';
import { damageVehicle } from '../combat/damage';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { npcObserved } from './streamIn';

const REPAIR = 150;
const middle = (f: FenceRun) => ({ x: (f.x0 + f.x1) / 2, y: (f.y0 + f.y1) / 2 });

/** Sparse room state. Only a real vehicle step can commit a contact. */
export class Fences {
  revision = 0;
  readonly strike = new FenceStrike();
  private due = new Map<FenceRun, number>();
  private next = 0;
  private dirty = false;

  constructor(private w: World) {}

  commit(v: Vehicle): void {
    const hits = this.strike.runs;
    if (!hits.length) return;
    for (const f of hits) {
      f.down = this.strike.direction(f);
      this.due.set(f, this.w.time + REPAIR);
    }
    this.revision++;
    this.dirty = true;
    const at = middle(hits[0]);
    hits.length = 0;
    damageVehicle(this.w, v, 12, 0, at);
  }

  private occupied(f: FenceRun): boolean {
    const w = this.w, { x, y } = middle(f);
    if (npcObserved(w, x, y)) return true;
    // Include stationary bodies and trailer overhang even between spatial index updates.
    for (const p of w.peds.values()) {
      if (Math.abs(p.body.x - x) < 6 && Math.abs(p.body.y - y) < 6) return true;
    }
    for (const v of w.vehicles.values()) {
      const reach = 5 + v.spec.length / 2 + (v.spec.trailer?.length ?? 0);
      if (Math.abs(v.body.x - x) < reach && Math.abs(v.body.y - y) < reach) return true;
    }
    return false;
  }

  update(): void {
    if (this.due.size && this.w.time >= this.next) {
      this.next = this.w.time + 5;
      for (const [f, at] of this.due) {
        if (at > this.w.time || this.occupied(f)) continue;
        f.down = 0;
        this.due.delete(f);
        this.revision++;
        this.dirty = true;
      }
    }
    if (this.dirty) {
      this.dirty = false;
      this.w.broadcast(this.message());
    }
  }

  message(): S2C {
    return { t: 'fences', down: Array.from(this.due.keys(), f => [f.id, f.down]) };
  }

  save(): [string, number, number][] | undefined {
    if (this.due.size) return Array.from(this.due, ([f, at]) => [f.id, f.down, Math.max(0, at - this.w.time)]);
  }

  restore(saved?: [string, number, number][]): void {
    if (!Array.isArray(saved)) return;
    for (const entry of saved) {
      if (!Array.isArray(entry)) continue;
      const [id, sign, left] = entry, f = this.w.statics.fences.get(id);
      if (!f || (sign !== 1 && sign !== -1) || !Number.isFinite(left)) continue;
      f.down = sign;
      this.due.set(f, this.w.time + Math.min(REPAIR, Math.max(0, left)));
    }
  }
}
