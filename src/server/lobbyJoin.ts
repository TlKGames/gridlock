// Who a hello is (docs/ACCOUNTS-DB.md): the account its key opens, and one of that account's
// characters, read from the store (the server's copy: what the browser holds is only a cache, so
// editing it changes nothing). No guests: a join needs a character.
import type { CharacterSave } from '../shared/packs';
import { cleanKey } from './db/keys';
import type { Store } from './db/store';
import { SAVING_DOWN } from './db/types';
import { characterKey, writesDone } from './db/writeQueue';

export type Hello = { key?: unknown; charId?: unknown };

/** Characters on their way out of a game here, and letting other servers have them once they're out
 *  of every game here and what they left with is written (store.holdCharacter). */
export class Departures {
  /** Settled (what they left with handed to the store) when it resolves: their next join waits. */
  private leaving = new Map<string, Promise<void>>();
  /** `playing`: whether the character's in (or joining) a game here right now. */
  constructor(private store: Store, private playing: (id: string) => boolean) {}

  pending(id: string): Promise<void> | undefined { return this.leaving.get(id); }

  /** The character's leaving a game (`done`: the room's handed over what they left with). */
  left(id: string | null, done: void | Promise<void>): void {
    if (!id || !done) return;
    const p = done.catch(() => {});
    this.leaving.set(id, p);
    void p.then(() => { if (this.leaving.get(id) === p) this.leaving.delete(id); });
  }

  /** Lets other servers have the character, once its writes are in: not if it's joined again here. */
  letGo(id: string, universe: string): void {
    void (this.leaving.get(id) ?? Promise.resolve()).then(() => writesDone(characterKey(universe, id)))
      .then(() => (this.playing(id) ? undefined : this.store.releaseCharacter(id)))
      .catch((err) => console.warn(`[lobby] letting ${id} go:`, err));
  }
}

/** A change to a character outside any game (start-over, edit, delete), made while the character is
 *  held for this server: no server has them in a game meanwhile (this one, or the one before it in a
 *  deploy's overlap), so none can save older progress back over the change. `busy`: in a game. */
export async function whileHeld<T>(store: Store, id: string, playing: (id: string) => boolean, change: () => Promise<T>): Promise<{ busy: true } | { done: T }> {
  if (playing(id) || !await store.holdCharacter(id)) return { busy: true };
  try {
    return { done: await change() };
  } finally {
    if (!playing(id)) await store.releaseCharacter(id).catch((err) => console.warn(`[lobby] letting ${id} go:`, err));
  }
}

/** The character the hello plays as, or why it can't join. `claim(id)`, once it's theirs: the lobby
 *  takes the character for this connection (a game it's still in lets it go) and gives back the
 *  game it's leaving, if any, settling what it left with. Then it's held for this server and read
 *  again, as that left it (so a character never carries an older copy into the next game, from this
 *  server or the one before it). */
export async function characterFor(store: Store, msg: Hello, universe: string,
  claim: (id: string) => Promise<void> | undefined): Promise<{ char: CharacterSave } | { error: string }> {
  const key = cleanKey(msg.key);
  const id = String(msg.charId ?? '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!key) return { error: 'This browser has no account yet. Reload the page.' };
  if (!id) return { error: 'Pick a character first.' };
  try {
    const account = await store.accountFor(key);
    if (!account) return { error: 'This browser\'s account isn\'t known here. Reload the page, or recover your account.' };
    let char = await store.ownedCharacter(account.id, id);
    if (!char) return { error: 'That character isn\'t one of yours (or was deleted). Reload the page.' };
    if (char.universe !== universe) return { error: 'That character lives in another universe.' };
    const leaving = claim(id);
    if (leaving) {
      await leaving;
      await writesDone(characterKey(universe, id));
    }
    // One server at a time (a deploy's overlap): the one before may still be saving them. The copy
    // they play with is read only once they're held here: read before, it could miss what the
    // server before wrote as it let them go (the read above only says whose they are).
    if (!await store.holdCharacter(id)) return { error: 'That character is still being saved by the server before this one. Try again in a few seconds.' };
    await writesDone(characterKey(universe, id));
    char = await store.ownedCharacter(account.id, id);
    if (!char) return { error: 'That character is no longer available.' };
    return { char };
  } catch (err) {
    console.error('[lobby] reading a joining character failed:', err);
    return { error: SAVING_DOWN };
  }
}
