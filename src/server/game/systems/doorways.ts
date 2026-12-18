// Doors (world/doors.ts, world/doorState.ts): walkers push them open in the foot step; this shuts each
// again once nobody's been in its way for a moment, works the use key on a door in front of you
// (open it, or shut it behind you), and tells everyone when any door opens or shuts.
import type { Ped } from '../entities';
import type { World } from '../world';
import { DoorWorld } from '../../../shared/world/doorState';

/** How long a door stands open after the last person went through (s); a roof door, which nobody
 *  walks through on the strip, shuts a little sooner. */
const HOLD = 1.6, ROOF_HOLD = 1.1;

export class Doorways {
  /** Doors opened or shut: tell everyone (`open`: world/doorState.ts encode). */
  onChange: (open: number[]) => void = () => {};
  private sent = -1;

  constructor(private w: World) {}

  /** Every open door, for a client joining. */
  open(): number[] { return this.w.statics.doors.encode(); }

  update(): void {
    const doors = this.w.statics.doors;
    doors.clock = this.w.time;
    doors.rattled = -1;
    // Every door in the city, each tick: a plain loop (forEach over the 36,000 cost 0.4 ms a tick).
    const swing = doors.swing;
    for (let id = 0; id < swing.length; id++) {
      if (swing[id] && !doors.list[id].sliding && doors.clock - doors.held[id] > (doors.list[id].roof ? ROOF_HOLD : HOLD)) doors.shut(id);
    }
    if (doors.version !== this.sent) { this.sent = doors.version; this.onChange(doors.encode()); }
  }

  /** The use key, on foot: the door in front of you opens away from you, or shuts if it's open and
   *  nobody's in it. A locked one stays shut (the client rattles it). Whether there was a door. */
  use(p: Ped): boolean {
    const doors = this.w.statics.doors, b = p.body;
    const fx = Math.cos(b.angle), fy = Math.sin(b.angle);
    let best = -1, bd = 1.5;
    doors.near(b.x, b.y, 2.5, (d) => {
      if (d.roof) return;
      const { along, across } = DoorWorld.local(d, b.x, b.y);
      const dist = Math.hypot(Math.max(0, Math.abs(along) - d.half), across);
      const facing = (d.x - b.x) * fx + (d.y - b.y) * fy;
      if (dist < bd && facing > -0.2) { bd = dist; best = d.id; }
    });
    if (best < 0) return false;
    const d = doors.list[best];
    const { across } = DoorWorld.local(d, b.x, b.y);
    if (!doors.swing[best]) { if (!d.locked || !p.player) doors.open(best, across < 0 ? 1 : -1); return true; }
    // Shut it, unless someone's standing in the doorway.
    let blocked = false;
    this.w.pedsNear(d.x, d.y, d.half + 1, (q) => {
      const l = DoorWorld.local(d, q.body.x, q.body.y);
      if (!q.dead && Math.abs(l.along) < d.half + 0.3 && Math.abs(l.across) < 0.6) blocked = true;
    });
    if (!blocked) doors.shut(best);
    return true;
  }
}
