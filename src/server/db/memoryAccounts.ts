// Accounts and characters in memory (memoryStore.ts): what the checks run on, mapped through the same
// rows as Postgres (characterRows.ts).
import type { CharacterSave } from '../../shared/packs';
import type { Fate } from '../../shared/hardcore';
import { MAX_CHARACTERS } from '../../shared/packs';
import { NAME_TAKEN, RECOVERY_LOCK_MS, RECOVERY_TRIES, type Account, type AccountStore, type CharacterEdit, type Claim, type RecoveryRecord } from './accountTypes';
import { fromRow, toRow, withProgress, type CharacterRow } from './characterRows';
import { hashOf, newAccountId, newKey, newLogin } from './keys';
import type { CharacterWrite } from './types';

interface Held { row: CharacterRow; account: string; deleted?: boolean }
interface Kept { id: string; login: string; hash: string | null; failures: number; lockedUntil: number }

export class MemoryAccounts implements AccountStore {
  private accounts = new Map<string, Kept>();
  private keys = new Map<string, string>();
  private rows = new Map<string, Held>();

  constructor(private fateOf: (id: string, universe: string) => Fate,
    private resetHoldings: (id: string, universe: string, at: number) => void) {}

  async createAccount(): Promise<{ id: string; key: string; login: string }> {
    const id = newAccountId(), key = newKey();
    let login = newLogin();
    while ([...this.accounts.values()].some((a) => a.login === login)) login = newLogin();
    this.accounts.set(id, { id, login, hash: null, failures: 0, lockedUntil: 0 });
    this.keys.set(hashOf(key).toString('hex'), id);
    return { id, key, login };
  }

  async accountFor(key: string): Promise<Account | null> {
    const a = this.accounts.get(this.keys.get(hashOf(key).toString('hex')) ?? '');
    return a ? { id: a.id, login: a.login, recovery: !!a.hash } : null;
  }

  async setRecovery(account: string, hash: string): Promise<void> {
    const a = this.accounts.get(account);
    if (a) Object.assign(a, { hash, failures: 0, lockedUntil: 0 });
  }

  async recoveryOf(login: string): Promise<RecoveryRecord | null> {
    const a = [...this.accounts.values()].find((x) => x.login === login);
    return a ? { account: a.id, hash: a.hash, lockedUntil: a.lockedUntil } : null;
  }

  async recoveryTried(account: string, right: boolean, expected: string | null): Promise<string | null> {
    const a = this.accounts.get(account);
    if (!a || a.hash !== expected || a.lockedUntil > Date.now() || (right && !expected)) return null;
    if (!right) {
      if (++a.failures >= RECOVERY_TRIES) { a.failures = 0; a.lockedUntil = Date.now() + RECOVERY_LOCK_MS; }
      return null;
    }
    a.failures = 0;
    const key = newKey();
    this.keys.set(hashOf(key).toString('hex'), account);
    return key;
  }

  async characters(account: string, universe: string): Promise<CharacterSave[]> {
    return [...this.rows.values()].filter((h) => h.account === account && !h.deleted && h.row.universe === universe)
      .map((h) => fromRow(h.row, this.fateOf(h.row.id, universe)));
  }

  displayName(id: string): string { return this.rows.get(id)?.row.name || 'Former player'; }

  async ownedCharacter(account: string, id: string): Promise<CharacterSave | null> {
    const h = this.rows.get(id);
    return h && h.account === account && !h.deleted ? fromRow(h.row, this.fateOf(id, h.row.universe)) : null;
  }

  private full(account: string, universe: string): boolean {
    let count = 0;
    for (const h of this.rows.values()) if (h.account === account && !h.deleted && h.row.universe === universe && ++count >= MAX_CHARACTERS) return true;
    return false;
  }

  private nameTaken(universe: string, name: string, self: string): boolean {
    const n = name.toLowerCase();
    return [...this.rows.values()].some((h) => !h.deleted && h.row.id !== self && h.row.universe === universe && h.row.name.toLowerCase() === n);
  }

  async createCharacter(account: string, c: CharacterSave): Promise<CharacterSave | string> {
    if (this.full(account, c.universe)) return 'Character limit reached.';
    if (this.rows.has(c.id)) return 'That character already exists.';
    if (this.nameTaken(c.universe, c.name, c.id)) return NAME_TAKEN;
    this.rows.set(c.id, { row: toRow(c), account });
    return fromRow(this.rows.get(c.id)!.row);
  }

  async claimCharacter(account: string, c: CharacterSave): Promise<Claim> {
    const h = this.rows.get(c.id);
    if (h) return h.account === account && !h.deleted ? 'mine' : 'taken';
    if (this.full(account, c.universe)) return 'full';
    if (this.nameTaken(c.universe, c.name, c.id)) return 'name';
    this.rows.set(c.id, { row: toRow(c), account });
    return 'claimed';
  }

  async editCharacter(account: string, id: string, edit: CharacterEdit): Promise<string | null> {
    const h = this.rows.get(id);
    if (!h || h.account !== account || h.deleted) return 'That character is no longer available.';
    if (edit.name && this.nameTaken(h.row.universe, edit.name, id)) return NAME_TAKEN;
    const c = fromRow(h.row);
    h.row = toRow({ ...c, ...edit }, h.row);
    return null;
  }

  goneSync(id: string): void { const h = this.rows.get(id); if (h) h.deleted = true; }

  async deleteCharacter(account: string, id: string): Promise<boolean> {
    const h = this.rows.get(id);
    if (!h || h.account !== account || h.deleted) return false;
    h.deleted = true;
    return true;
  }

  async resetCharacter(id: string, fresh: CharacterSave, at: number): Promise<void> {
    const h = this.rows.get(id);
    if (!h || h.deleted) throw new Error('Character disappeared during reset');
    const row = toRow(fresh);
    this.resetHoldings(id, fresh.universe, at);
    h.row = row;
  }

  async writeCharacter(w: CharacterWrite): Promise<void> { this.writeSync(w); }

  writeSync(w: CharacterWrite): void {
    this.prepare(w)?.();
  }

  /** Validate and build both new rows before publishing either side of a payment. */
  prepare(w: CharacterWrite): (() => void) | undefined {
    const h = this.rows.get(w.id);
    if (!h || h.deleted || h.row.universe !== w.universe || (w.at !== undefined && h.row.lastPlayed > w.at)) return;
    const row = toRow(withProgress(fromRow(h.row), w.progress, w.at ?? Date.now(), w.played), h.row);
    return () => { h.row = row; };
  }

  /** A deleted game's refund paid into the character's bank (a join: memoryStore joinPassSync). */
  creditSync(id: string, amount: number): void {
    const h = this.rows.get(id);
    if (h && !h.deleted && amount > 0) h.row = { ...h.row, bank: h.row.bank + amount };
  }

  /** A check's player, at once: the character in an account of its own (or the one it's in already),
   *  and that account's key. */
  playerSync(c: CharacterSave): string {
    const held = this.rows.get(c.id);
    const account = held?.account ?? newAccountId();
    if (!this.accounts.has(account)) this.accounts.set(account, { id: account, login: newLogin(), hash: null, failures: 0, lockedUntil: 0 });
    if (!held || held.deleted) this.rows.set(c.id, { row: toRow(c), account });
    const key = newKey();
    this.keys.set(hashOf(key).toString('hex'), account);
    return key;
  }

  /** The row as kept (the checks). */
  rowSync(id: string): CharacterRow | undefined { return this.rows.get(id)?.row; }
}
