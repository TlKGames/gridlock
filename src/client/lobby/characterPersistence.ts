// Storage transactions and progress merging, independent of the browser UI and installed universe.
import type { CharacterProgress, CharacterSave } from '../../shared/packs/characters';

export const CHARACTER_KEY = 'gridlock.characters.v3';
const OLD = 'gridlock.characters.v2';
const CARRIED = 'gridlock.characters.v2.carried';
type CharacterStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** v2 characters are added once; the source remains intact. Never mark a failed read/write as done.
 *  If the final marker write fails, the next attempt deduplicates against the successfully saved ids. */
export function carryOver(storage: CharacterStorage, clean: (c: CharacterSave) => CharacterSave): void {
  if (storage.getItem(CARRIED) !== null) return;
  const raw: unknown = JSON.parse(storage.getItem(OLD) ?? 'null');
  if (raw !== null && !Array.isArray(raw)) throw new Error('Old characters are not a list.');
  if (Array.isArray(raw)) {
    const now: unknown = JSON.parse(storage.getItem(CHARACTER_KEY) ?? '[]');
    if (!Array.isArray(now)) throw new Error('Current characters are not a list.');
    const have = new Set(now.map((c) => c?.id));
    const old = (raw as CharacterSave[]).filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string' && !have.has(c.id)).map(clean);
    if (old.length) storage.setItem(CHARACTER_KEY, JSON.stringify([...now, ...old]));
  }
  storage.setItem(CARRIED, '1');
}

/** Optional fields from older servers leave the saved value alone; empty arrays and false clear it.
 *  Room-list bookkeeping remains in characterStore.ts. */
export function mergeProgress(c: CharacterSave, p: CharacterProgress, now = Date.now()): void {
  Object.assign(c, { cash: p.cash, bank: p.bank, crapsReceipt: p.crapsReceipt, garage: p.garage, felonies: p.felonies, crimes: p.crimes ?? c.crimes, deaths: p.deaths, xp: p.xp ?? c.xp, skills: p.skills ?? c.skills, respect: p.respect, met: p.met ?? c.met, cover: p.cover ?? c.cover, gear: p.gear ?? c.gear, robots: p.robots ?? c.robots, mods: p.mods ?? c.mods, lastPlayed: now });
  if (p.courtNotice !== undefined) c.courtNotice = p.courtNotice;
  if (p.fineNotice !== undefined) c.fineNotice = p.fineNotice;
  if (p.tack !== undefined) c.tack = p.tack.map((t) => ({ ...t }));
  if (p.groom !== undefined) c.groom = p.groom;
  if (p.identity) {
    c.identity = { changes: Math.max(c.identity?.changes ?? 0, p.identity.changes),
      namesAt: { ...c.identity?.namesAt, ...p.identity.namesAt } };
  }
  // No spot while dead or busted: keep the last good one.
  if (p.last) c.last = p.last;
}
