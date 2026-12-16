// The Postgres store (store.ts; docs/ACCOUNTS-DB.md): one pool on the main thread, the schema brought
// up to date at boot, and this server's leases kept alive while it runs. Boot waits for the database
// (retrying), so a server that can't reach it never starts listening and the deploy before it stays.
import { randomUUID } from 'node:crypto';
import type { CharacterSave } from '../../shared/packs';
import type { CharacterEdit } from './accountTypes';
import { postgresOMe } from './ome';
import { migrate } from './migrate';
import * as A from './pgAccounts';
import { writeCharactersIn } from './pgCharacterWrites';
import * as C from './pgCharacters';
import * as W from './pgWorlds';
import { Pool } from './pool';
import type { Store } from './store';
import type { CharacterFate, CharacterWrite, JoinPass, SaveSlot, Settle, WorldRecord, WorldSave } from './types';

const HEARTBEAT_MS = 10_000;

export class PgStore implements Store {
  readonly kind = 'postgres' as const;
  readonly instance = randomUUID();
  private beat?: NodeJS.Timeout;
  private sweep?: NodeJS.Timeout;

  readonly ome: Store['ome'];
  constructor(readonly db: Pool) { this.ome = postgresOMe(db.query); }

  /** Keeps this server's leases alive, and health current; hourly, frees codes unsaved games left. */
  start(): void {
    this.db.watch();
    this.beat = setInterval(() => { void W.heartbeat(this.db, this.instance).catch((err) => console.warn('[db] lease heartbeat failed:', err.message)); }, HEARTBEAT_MS);
    this.beat.unref();
    const free = () => { void W.freeUnsaved(this.db).then((n) => { if (n) console.log(`[db] ${n} unsaved games' codes freed`); }, (err) => console.warn('[db] freeing unsaved games failed:', err.message)); };
    free();
    this.sweep = setInterval(free, 3_600_000);
    this.sweep.unref();
  }

  healthy(): boolean { return this.db.healthy; }

  async close(): Promise<void> {
    if (this.beat) clearInterval(this.beat);
    if (this.sweep) clearInterval(this.sweep);
    await this.db.query('UPDATE worlds SET held_by = NULL, held_until = NULL WHERE held_by = $1', [this.instance]).catch(() => {});
    // (Every room's final save is in by now, with their characters: let them go too.)
    await this.db.query('UPDATE characters SET held_by = NULL, held_until = NULL WHERE held_by = $1', [this.instance]).catch(() => {});
    await this.db.close();
  }

  world(code: string): Promise<WorldRecord | null> { return W.world(this.db, code); }
  codeTaken(code: string): Promise<boolean> { return W.codeTaken(this.db, code); }
  createWorld(code: string, universe: string, host: string | null): Promise<boolean> { return W.createWorld(this.db, code, universe, host); }
  loadSaves(code: string): Promise<SaveSlot[]> { return W.loadSaves(this.db, code); }
  async receipt(sender: string, request: string) {
    const r = (await this.db.query('SELECT id, recipient, amount, note FROM payments WHERE sender = $1 AND request = $2', [sender, request])).rows[0];
    return r ? { sender, request, id: String(r.id), recipient: String(r.recipient), amount: Number(r.amount), ...(r.note ? { note: String(r.note) } : {}) } : null;
  }
  saveWorld(save: WorldSave): Promise<void> { return W.saveWorld(this.db, this.instance, save); }
  deleteWorld(code: string, name: string, settle: Settle): Promise<string | null> { return W.deleteWorld(this.db, this.instance, code, name, settle); }
  aboutGames(character: string, codes: string[]): Promise<{ hosted: string[]; gone: string[] }> { return W.aboutGames(this.db, character, codes); }
  startOversIn(code: string): Promise<Record<string, number>> { return W.startOversIn(this.db, code); }
  leaseWorld(code: string): Promise<boolean> { return W.leaseWorld(this.db, this.instance, code); }
  releaseWorld(code: string): Promise<void> { return W.releaseWorld(this.db, this.instance, code); }
  holdCharacter(id: string): Promise<boolean> { return C.holdCharacter(this.db, this.instance, id); }
  holdings(id: string) { return C.holdings(this.db, id); }
  releaseCharacter(id: string): Promise<void> { return C.releaseCharacter(this.db, this.instance, id); }

  createAccount() { return A.createAccount(this.db); }
  accountFor(key: string) { return A.accountFor(this.db, key); }
  setRecovery(account: string, hash: string) { return A.setRecovery(this.db, account, hash); }
  recoveryOf(login: string) { return A.recoveryOf(this.db, login); }
  recoveryTried(account: string, right: boolean, expected: string | null) { return A.recoveryTried(this.db, account, right, expected); }
  characters(account: string, universe: string) { return A.characters(this.db, account, universe); }
  ownedCharacter(account: string, id: string) { return A.ownedCharacter(this.db, account, id); }
  createCharacter(account: string, c: CharacterSave) { return A.createCharacter(this.db, account, c); }
  claimCharacter(account: string, c: CharacterSave) { return A.claimCharacter(this.db, account, c); }
  editCharacter(account: string, id: string, edit: CharacterEdit) { return A.editCharacter(this.db, account, id, edit); }
  deleteCharacter(account: string, id: string) { return A.deleteCharacter(this.db, account, id); }
  resetCharacter(id: string, fresh: CharacterSave, at: number) { return A.resetCharacter(this.db, id, fresh, at); }
  writeCharacter(w: CharacterWrite) { return this.db.tx((q) => writeCharactersIn(q, this.instance, [w])); }

  joinPass(character: string, universe: string, code: string): Promise<JoinPass> { return C.joinPass(this.db, character, universe, code); }
  fate(character: string): Promise<CharacterFate> { return C.fate(this.db, character); }
  setFate(character: string, universe: string, fate: CharacterFate): Promise<void> { return C.setFate(this.db, character, universe, fate); }
  markStartedOver(character: string, universe: string, at: number): Promise<void> { return C.markStartedOver(this.db, character, universe, at); }
}

/** Connects and migrates, retrying until the database answers (a few seconds apart, for as long as
 *  it takes: Railway's health check decides when to give up on this deploy). */
export async function openPostgres(url: string, opts: { tries?: number } = {}): Promise<PgStore> {
  const db = new Pool(url);
  for (let attempt = 1; ; attempt++) {
    try {
      const ran = await migrate(db);
      if (ran.length) console.log(`[db] migrated: ${ran.join(', ')}`);
      break;
    } catch (err) {
      if (opts.tries && attempt >= opts.tries) { await db.close().catch(() => {}); throw err; }
      const wait = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
      console.warn(`[db] can't reach the database yet (${(err as Error).message}); trying again in ${wait / 1000} s`);
      await new Promise((done) => setTimeout(done, wait));
    }
  }
  const store = new PgStore(db);
  store.start();
  console.log(`[db] Postgres ready (server ${store.instance.slice(0, 8)})`);
  return store;
}
