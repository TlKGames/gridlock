// Writes kept in order, one line per key (a character, a world): a room's deaths, sentences and
// progress land in the order they happened, and a join waits for the character's to land first (a
// death is recorded before any rejoin). Main thread only: rooms' threads post theirs here.
const lines = new Map<string, Promise<void>>();

/** Runs `write` after everything queued for `key` before it; its own failure is logged, and never
 *  holds up the line. */
export function queueWrite(key: string, what: string, write: () => Promise<void>): Promise<void> {
  return queueTogether([key], what, write);
}

/** Claim all lines synchronously so later writes cannot slip between the wait and the commit. */
export function queueTogether(keys: string[], what: string, write: () => Promise<void>): Promise<void> {
  // Nothing ahead of it: started now, so a store that keeps things at once (memory) has by the time
  // this returns (a check saves a room and reads it straight back).
  const start = (): Promise<void> => { try { return write(); } catch (err) { return Promise.reject(err); } };
  const ahead = new Set(keys.map(key => lines.get(key)).filter(Boolean));
  const run = ahead.size ? Promise.all(ahead).then(start) : start();
  const settled = run.catch((err) => console.error(`[store] ${what} failed:`, err));
  for (const key of keys) lines.set(key, settled);
  void settled.then(() => { for (const key of keys) if (lines.get(key) === settled) lines.delete(key); });
  return run;
}

/** Resolves once everything queued for `key` so far has landed (or failed). */
export const writesDone = (key: string): Promise<void> => lines.get(key) ?? Promise.resolve();

export const characterKey = (universe: string, id: string) => `character:${universe}:${id}`;
export const worldKey = (code: string) => `world:${code}`;
