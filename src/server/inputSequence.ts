// Network input admission shared by local and worker-hosted rooms (LocalRoom.onMessage).
import type { InputMsg } from '../shared/protocol';
import type { Player } from './game/entities';

const received = new WeakMap<Player, number>();

/** Inputs arrive in order over WebSocket. A sequence gap is allowed (a client may drop old
 *  inputs), but a duplicate, backwards, fractional or unsafe sequence never reaches simulation.
 *  Validate the entire row before advancing the high-water mark. No client timestamp earns time. */
export function freshInputs(pl: Player, raw: unknown): InputMsg[] {
  if (!Array.isArray(raw)) return [];
  let last = received.get(pl) ?? pl.ack;
  const out: InputMsg[] = [];
  for (const row of raw.slice(-30)) {
    if (!Array.isArray(row) || (row.length !== 8 && row.length !== 9)
      || !row.every((n) => typeof n === 'number' && Number.isFinite(n))
      || !Number.isSafeInteger(row[0]) || row[0] <= last || row[0] < 1) continue;
    last = row[0];
    out.push(row as InputMsg);
  }
  received.set(pl, last);
  return out;
}
