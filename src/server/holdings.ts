// What each character holds in a world (docs/ACCOUNTS-DB.md "What you own in each game"): places,
// homes, firms, zoos, businesses, cars and bought things, found the way settling a world finds them
// (reset.ts settle) and kept beside the world's save as a summary, rewritten with each save. The
// world save stays the one source of truth; this is only for showing (Games: what's yours there).
import { settle } from './reset';
import type { RoomSave } from './persist';

const CHARACTER = 'character:';

export interface Holding {
  character: string;
  kind: 'property' | 'home' | 'firm' | 'zoo' | 'business' | 'car' | 'boat' | 'things';
  name: string;
  /** What it would refund (0 for cars and things: they're carried over, not refunded). */
  value: number;
}

/** Most kept per character per world (a fleet of cars is summed up past this). */
const MAX_EACH = 40;

/** Every character's holdings in the save. */
export interface Ownership extends Holding { ref: string }

export function holdingsOf(save: Partial<RoomSave>, ownership?: Ownership[]): Holding[] {
  const out: Holding[] = [], count = new Map<string, number>();
  settle(save, '', (key, kind, name, value, ref) => {
    if (!key.startsWith(CHARACTER)) return; // (a guest's, in the checks: nobody to show it to)
    const character = key.slice(CHARACTER.length), n = (count.get(character) ?? 0) + 1;
    count.set(character, n);
    const holding = { character, kind, name: name.slice(0, 80), value: Math.max(0, Math.round(value)) };
    if (ref !== undefined) ownership?.push({ ...holding, ref: String(ref) });
    if (n <= MAX_EACH) out.push(holding);
  }, 'delete');
  return out;
}
