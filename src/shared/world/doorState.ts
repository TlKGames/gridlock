// Which doors (world/doors.ts) stand open, and which way. A walker opens a door by walking into it
// (sim/physics.ts stepFoot), the leaf swinging away from them; the server shuts it again once nobody's
// been in its way for a moment (server/game/systems/doorways.ts) and tells everyone. A client opens
// the doors its own player walks into straight away (prediction) and keeps them open until the server
// has caught up. Shut, a door is solid and stops sight and bullets (world/collision.ts).
import type { Box2 } from './shapes';
import { type Door, shutRect } from './doors';

/** How far ahead (s at walking pace) a door opens: the leaf is out of the way as you reach it. */
const LEAD = 0.22;
/** How long a door this client opened itself stays open waiting for the server's word (s). */
const GRACE = 0.8;
const CELL = 8, APPROACH = 2.5;
const SIDE = 512; // Direct lookup in the first 4096 m square, sparse elsewhere.

export class DoorWorld {
  /** Each open door's swing: +1 toward +n, -1 toward -n; 0 shut. */
  readonly swing: Int8Array;
  private readonly opened = new Set<number>();
  get openIds(): ReadonlySet<number> { return this.opened; }
  /** When each was opened, or last had someone in its way (clock seconds). */
  readonly held: Float64Array;
  /** Seconds: the world's time on the server, the frame clock on a client. */
  clock = 0;
  /** Counts every change, so a listener can tell something opened or shut. */
  version = 0;
  /** A locked door someone without a key just walked into (the client rattles it); -1 none. */
  rattled = -1;
  // Most foot steps have no nearby door. Mark every street cell from
  // which ahead() could reach one, including doors across the grid boundary.
  private readonly approaches = new Uint8Array(SIDE * SIDE);
  private rows: (number[][] | undefined)[] = [];
  private cells = new Map<number, number[]>();

  constructor(readonly list: Door[]) {
    this.swing = new Int8Array(list.length);
    this.held = new Float64Array(list.length);
    for (const d of list) {
      const i = Math.floor(d.x / CELL), j = Math.floor(d.y / CELL);
      for (let y = Math.max(0, Math.floor((d.y - APPROACH) / CELL)); y <= Math.min(SIDE - 1, Math.floor((d.y + APPROACH) / CELL)); y++)
        for (let x = Math.max(0, Math.floor((d.x - APPROACH) / CELL)); x <= Math.min(SIDE - 1, Math.floor((d.x + APPROACH) / CELL)); x++)
          this.approaches[y * SIDE + x] = 1;
      if (i >= 0 && i < SIDE && j >= 0 && j < SIDE) {
        const row = this.rows[j] ??= [];
        (row[i] ??= []).push(d.id);
        continue;
      }
      const key = j * 100000 + i;
      const c = this.cells.get(key);
      if (c) c.push(d.id); else this.cells.set(key, [d.id]);
    }
  }

  /** Each door whose middle is within r of (x, y). */
  near(x: number, y: number, r: number, fn: (d: Door) => void): void {
    const left = Math.floor((x - r) / CELL), right = Math.floor((x + r) / CELL);
    const bottom = Math.floor((y + r) / CELL);
    const local = left >= 0 && right < SIDE;
    for (let j = Math.floor((y - r) / CELL); j <= bottom; j++) {
      const inside = j >= 0 && j < SIDE;
      const row = inside ? this.rows[j] : undefined;
      if (local && inside && !row) continue;
      for (let i = left; i <= right; i++) {
        const cell = inside && i >= 0 && i < SIDE ? row?.[i] : this.cells.get(j * 100000 + i);
        if (!cell) continue;
        for (const id of cell) {
          const d = this.list[id];
          if (Math.abs(d.x - x) <= r && Math.abs(d.y - y) <= r) fn(d);
        }
      }
    }
  }

  /** The solids of the doors standing in wall gaps (shut ones block: world/collision.ts). */
  boxes(): Box2[] {
    return this.list.filter((d) => !d.roof).map((d) => ({ ...shutRect(d), h: d.h, door: d.id }));
  }

  /** Where a point is against a door: along its wall from the middle, and out across it. */
  static local(d: Door, x: number, y: number): { along: number; across: number } {
    const px = x - d.x, py = y - d.y;
    return { along: px * d.ux + py * d.uy, across: -px * d.uy + py * d.ux };
  }

  /** A walker (radius r, moving at vx, vy) opens the doors it's about to walk into; one with a key
   *  (anyone but a player) opens locked ones too. Keeps open the doors it's standing in. */
  ahead(b: { x: number; y: number; vx: number; vy: number }, r: number, key: boolean): void {
    const i = Math.floor(b.x / CELL), j = Math.floor(b.y / CELL);
    if (i >= 0 && i < SIDE && j >= 0 && j < SIDE && !this.approaches[j * SIDE + i]) return;
    this.near(b.x, b.y, APPROACH, (d) => {
      if (d.roof || (d.sliding && !key)) return;
      const { along, across } = DoorWorld.local(d, b.x, b.y);
      if (Math.abs(along) > d.half + r * 0.5) return;
      const vn = -b.vx * d.uy + b.vy * d.ux;
      const inIt = Math.abs(across) < r + d.thick / 2;
      if (this.swing[d.id]) { if (Math.abs(across) < r + 1) this.held[d.id] = this.clock; return; }
      const reach = r + 0.12 + Math.abs(vn) * LEAD;
      if (Math.abs(across) > reach || (!inIt && across * vn >= 0) || Math.abs(vn) < 0.1 && !inIt) return;
      if (d.locked && !key) { this.rattled = d.id; return; }
      this.open(d.id, (Math.abs(vn) > .1 ? vn > 0 : across < 0) ? 1 : -1);
    });
  }

  open(id: number, swing: 1 | -1): void {
    if (id < 0 || id >= this.list.length || !Number.isInteger(id)) return;
    this.held[id] = this.clock;
    if (this.swing[id] === swing) return;
    this.swing[id] = swing;
    this.opened.add(id);
    this.version++;
  }

  shut(id: number): void {
    if (!this.swing[id]) return;
    this.swing[id] = 0;
    this.opened.delete(id);
    this.version++;
  }

  /** Every open door, as id * 2 + (1 if it swung toward +n). */
  encode(): number[] {
    const out: number[] = [];
    for (const id of this.opened) out.push(id * 2 + (this.swing[id] > 0 ? 1 : 0));
    // Preserve the wire order even when doors opened in a different order.
    return out.sort((a, b) => a - b);
  }

  /** The server's word (a client): these are open. Doors this client opened itself in the last
   *  moment stay open until the server has heard about them. */
  mirror(open: number[]): void {
    const now = new Int8Array(this.swing.length);
    for (const e of open) now[e >> 1] = e & 1 ? 1 : -1;
    for (let id = 0; id < now.length; id++) {
      if (!now[id] && this.swing[id] && this.clock - this.held[id] < GRACE) continue;
      if (now[id] === this.swing[id]) continue;
      if (now[id]) this.opened.add(id); else this.opened.delete(id);
      this.swing[id] = now[id];
      this.version++;
    }
  }
}
