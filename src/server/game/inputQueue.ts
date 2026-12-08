// Network input admission and server-earned simulation time. Sequence numbers never grant time.
import { type InputMsg, TICK_HZ } from '../../shared/protocol';
import { AIM_PITCH } from '../../shared/sim/aimRay';
import type { Player } from './entities';

/** Brief packet gaps can catch up; a hidden tab cannot bank an unlimited burst of movement. */
export const HOLD_TICKS = 8;
const MAX_CREDIT = (HOLD_TICKS + 1) / TICK_HZ;
const MAX_STEPS = 2, QUEUE_LIMIT = 30;
interface Clock { credit: number; sequence: number }
const clocks = new WeakMap<Player, Clock>();
const clock = (pl: Player): Clock => {
  let c = clocks.get(pl);
  if (!c) { c = { credit: 0, sequence: pl.ack }; clocks.set(pl, c); }
  return c;
};

/** Called at the room host's untrusted-message boundary. Remember accepted sequence numbers even if
 *  their queued inputs are later discarded (overload, death or arrest). */
export function queueInputs(pl: Player, raw: unknown): void {
  if (!Array.isArray(raw)) return;
  const c = clock(pl), clamp = (n: number) => Math.max(-1, Math.min(1, n));
  for (const i of raw.slice(-QUEUE_LIMIT)) {
    if (!Array.isArray(i) || (i.length !== 8 && i.length !== 9)
      || !i.every((n) => typeof n === 'number' && Number.isFinite(n))
      || !Number.isSafeInteger(i[0]) || i[0] <= Math.max(c.sequence, pl.ack)) continue;
    c.sequence = i[0];
    pl.queue.push([i[0], clamp(i[1]), clamp(i[2]), clamp(i[3]), clamp(i[4]), i[5], i[6] | 0, i[7] | 0,
      Math.max(-AIM_PITCH, Math.min(AIM_PITCH, i[8] ?? 0))] as InputMsg);
  }
  if (pl.queue.length > QUEUE_LIMIT) pl.queue.splice(0, pl.queue.length - QUEUE_LIMIT);
}

/** Each server tick earns dt, not dt per message. At most two already-earned steps catch up per
 *  tick. Direct headless simulations may still inject trusted inputs into the queue themselves. */
export function inputCount(pl: Player, dt: number): number {
  const c = clock(pl);
  c.credit = Math.min(MAX_CREDIT, c.credit + dt);
  const wanted = pl.queue.length > 2 ? MAX_STEPS : Math.min(1, pl.queue.length);
  const count = Math.min(wanted, Math.floor((c.credit + 1e-9) / dt));
  c.credit = Math.max(0, c.credit - count * dt);
  return count;
}

/** Dead/busted players cannot bank time. A stale-input simulation already advances this tick,
 *  so discard held credit before it: late packets cannot replay that elapsed time a second time. */
export function discardInputTime(pl: Player): void { clock(pl).credit = 0; }
