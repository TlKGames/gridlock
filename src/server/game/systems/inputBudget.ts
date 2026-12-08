// Simulation time belongs to the server tick, never to the number of messages a client sends.
import type { Player } from '../entities';

/** Bank only the short input hold window, and spread its recovery over several server ticks. */
export const INPUT_HOLD_TICKS = 8;
export const MAX_INPUT_STEPS = 4;
const credit = new WeakMap<Player, number>();

/** Called once per server tick. Every real or stale step spends the same time allowance.
 *  No initial burst: a new player starts with just this tick's time. */
export function inputSteps(pl: Player, dt: number): number {
  let seconds = Math.min(INPUT_HOLD_TICKS * dt, (credit.get(pl) ?? 0) + dt);
  const n = pl.queue.length;
  const wanted = n > 8 ? MAX_INPUT_STEPS : n > 2 ? 2 : Math.min(1, n);
  const count = Math.min(wanted, Math.floor((seconds + 1e-9) / dt));
  if (count) seconds -= count * dt;
  // With no input, processPlayers holds briefly, then simulates a stale/coasting step.
  // That step also spends time: quiet clients cannot bank time while still being simulated.
  else if ((pl.starved ?? 0) >= INPUT_HOLD_TICKS) seconds -= dt;
  credit.set(pl, Math.max(0, seconds));
  return count;
}

/** Death/custody is not a source of catch-up time for the next life. */
export function resetInputBudget(pl: Player): void { credit.delete(pl); }
