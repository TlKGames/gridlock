// Inputs can spend only the simulation time the server grants to their player.
import { TICK_HZ } from '../shared/protocol';
import type { Player } from './game/entities';

/** Keep a short jitter allowance, never an unlimited idle-time bank. */
export const INPUT_HOLD_TICKS = 8;
const MAX_CREDIT = INPUT_HOLD_TICKS / TICK_HZ;
const MAX_STEPS = 2;
const credits = new WeakMap<Player, number>();

/** The socket decoder bounds and sanitizes the queue. At the RoomHost boundary discard replayed,
 *  out-of-order and invalid sequence numbers, including duplicates within one queued batch.
 *  Unconsumed valid inputs remain queued; only the last processed acknowledgment is final. */
export function orderInputs(pl: Player): void {
  let last = pl.ack;
  pl.queue = pl.queue.filter((input) => {
    const seq = input[0];
    if (!Number.isSafeInteger(seq) || seq <= last) return false;
    last = seq;
    return true;
  });
}

/** Called once per server tick, not per packet. Each full input step spends a full server step.
 *  Delayed inputs may catch up two at a time using only time already held for this player. */
export function inputCount(pl: Player, dt: number): number {
  const credit = Math.min(MAX_CREDIT, (credits.get(pl) ?? 0) + dt);
  const count = Math.min(pl.queue.length, MAX_STEPS, Math.floor((credit + 1e-9) / dt));
  credits.set(pl, Math.max(0, credit - count * dt));
  return count;
}

/** Dead/busted time and a stale-input fallback must not be banked and simulated again later. */
export function discardInputTime(pl: Player): void { credits.set(pl, 0); }
