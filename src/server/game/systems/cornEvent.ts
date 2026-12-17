import { dateOf } from '../../../shared/calendar';
import { cornField, HARVEST, type FieldPose } from '../../../shared/seasonalFields';
import type { City } from '../../../shared/world/cityTypes';
import type { World } from '../world';

const RANGE = 90;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo + 3, Math.min(hi - 3, v));

/** One transient pose per room. Only the simulation moves it, never snapshot order. */
export class CornEvent {
  private readonly field;
  private pose?: FieldPose;
  private next = 0;

  constructor(city: City) { this.field = cornField(city); }

  near(x: number, y: number) {
    const p = this.pose;
    return p && Math.hypot(p[0] - x, p[1] - y) <= RANGE ? p : undefined;
  }

  update(w: World) {
    const field = this.field;
    if (!field) return;
    const { yearT } = dateOf(w.calendarDay, Math.round(w.gameMinutes * 10) / 10, w.calendar);
    // Wait for tall summer rows. Clear before the first snapshot of cut stubble.
    if (yearT < .5 || yearT >= HARVEST) {
      this.pose = undefined;
      return;
    }
    const r = field.rect;
    if (!this.pose) {
      this.pose = [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, field.rowsX ? 0 : Math.PI / 2];
      this.next = w.time + 1;
    }
    if (w.time < this.next) return;
    this.next = w.time + .75;
    const [x, y] = this.pose;
    let distance = Infinity, dx = 0, dy = 0;
    for (const pl of w.players.values()) {
      const p = w.peds.get(pl.pid);
      if (!p || p.dead || pl.gone || pl.jailed) continue;
      const pos = w.pedPos(p);
      const a = pos.x - x, b = pos.y - y, d = Math.hypot(a, b);
      if (d > RANGE + 2) continue;
      if (!pl.ack) return; // The initial zero yaw is a placeholder until the first input.
      // A two-metre margin protects the destination as well as the current position.
      const yaw = pl.last[5];
      if (a * Math.cos(yaw) + b * Math.sin(yaw) <= 2) return;
      if (!p.vehicle && d < distance && pos.x >= r.x0 && pos.x <= r.x1 && pos.y >= r.y0 && pos.y <= r.y1) {
        distance = d;
        dx = a; dy = b;
      }
    }
    if (!Number.isFinite(distance) || distance <= 3) return;
    const step = Math.min(2, distance - 3) / distance;
    this.pose = [clamp(x + dx * step, r.x0, r.x1), clamp(y + dy * step, r.y0, r.y1), Math.atan2(dy, dx)];
  }
}
