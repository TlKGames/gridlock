// The store in memory (store.ts): what the checks run on (nothing outlives the process). Every call
// does its work before it returns, so a check can save a room and read it straight back (the sync
// helpers at the end).
import { MemoryOMe } from './ome';
import { participants, samePayment } from './paymentBatch';
import type { Payment } from './types';
import { randomUUID } from 'node:crypto';
import type { CharacterSave } from '../../shared/packs';
import type { Handover } from '../handovers';
import { parseSave } from '../persist';
import type { CharacterEdit } from './accountTypes';
import { MemoryAccounts } from './memoryAccounts';
import { saveText } from './saveBody';
import type { Store } from './store';
import type { CharacterFate, CharacterWrite, GameHoldings, JoinPass, Parcel, SaveSlot, Settle, WorldRecord, WorldSave } from './types';
import type { Holding } from '../holdings';

interface World { record: WorldRecord; saves: SaveSlot[]; lease?: string; generation: number; members: Set<string> }
interface Side { fate: CharacterFate; startOverAt: number }
interface Staged { parcel: Parcel; character: string; universe: string; claimedBy?: string; applied: boolean; refundPaid: boolean }

const sideKey = (universe: string, id: string) => `${universe}\u0000${id}`;

export class MemoryStore implements Store {
  readonly kind = 'memory' as const;
  readonly instance = randomUUID();
  private worlds = new Map<string, World>();
  private sides = new Map<string, Side>();
  private staged: Staged[] = [];

  /** Accounts and their characters (memoryAccounts.ts), with the fates kept here. */
  readonly accounts = new MemoryAccounts((id, universe) => this.side(universe, id).fate, (id, universe, at) => {
    const side = this.side(universe, id);
    side.startOverAt = Math.max(side.startOverAt, at);
    this.dropHoldings(id);
  });

  healthy(): boolean { return true; }
  async close(): Promise<void> {}

  // ---- Accounts and characters ----
  createAccount() { return this.accounts.createAccount(); }
  accountFor(key: string) { return this.accounts.accountFor(key); }
  setRecovery(account: string, hash: string) { return this.accounts.setRecovery(account, hash); }
  recoveryOf(login: string) { return this.accounts.recoveryOf(login); }
  recoveryTried(account: string, right: boolean, expected: string | null) { return this.accounts.recoveryTried(account, right, expected); }
  characters(account: string, universe: string) { return this.accounts.characters(account, universe); }
  ownedCharacter(account: string, id: string) { return this.accounts.ownedCharacter(account, id); }
  createCharacter(account: string, c: CharacterSave) { return this.accounts.createCharacter(account, c); }
  claimCharacter(account: string, c: CharacterSave) { return this.accounts.claimCharacter(account, c); }
  editCharacter(account: string, id: string, edit: CharacterEdit) { return this.accounts.editCharacter(account, id, edit); }
  deleteCharacter(account: string, id: string) { this.dropHoldings(id); return this.accounts.deleteCharacter(account, id); }
  resetCharacter(id: string, fresh: CharacterSave, at: number) { return this.accounts.resetCharacter(id, fresh, at); }

  // ---- What characters hold in each world (server/holdings.ts) ----
  private kept = new Map<string, Holding[]>();
  private dropHoldings(id: string): void { for (const [code, h] of this.kept) this.kept.set(code, h.filter((x) => x.character !== id)); }
  async holdings(id: string): Promise<GameHoldings> {
    const out: GameHoldings = {};
    for (const [code, h] of this.kept) {
      if (this.worlds.get(code)?.record.deleted) continue;
      const mine = h.filter((x) => x.character === id).sort((a, b) => b.value - a.value);
      if (mine.length) out[code] = mine.map(({ kind, name, value }) => ({ kind, name, value }));
    }
    return out;
  }
  private versions = new Map<string, number>();
  private receipts = new Map<string, Payment>();
  private book = new MemoryOMe(this.receipts, id => this.accounts.displayName(id));
  readonly ome = this.book.query;
  async receipt(sender: string, request: string) {
    const p = this.receipts.get(sideKey(sender, request));
    return p ? { id: p.id, sender, request, recipient: p.recipient, amount: p.amount, ...(p.note ? { note: p.note } : {}) } : null;
  }
  async writeCharacter(w: CharacterWrite): Promise<void> {
    if (this.mine(w.id) && (w.paymentVersion ?? 0) === (this.versions.get(w.id) ?? 0)) this.accounts.writeSync(w);
  }
  /** Whether this server may write the character: nobody's, or this server's (as Postgres checks). */
  private mine(id: string): boolean { const by = this.held.get(id); return !by || by === this.instance; }

  // ---- Worlds ----
  async world(code: string): Promise<WorldRecord | null> { return this.worldSync(code); }
  async codeTaken(code: string): Promise<boolean> { return this.worlds.has(code); }

  async createWorld(code: string, universe: string, host: string | null): Promise<boolean> {
    if (this.worlds.has(code)) return false;
    this.worlds.set(code, { record: { code, universe, host, saved: false }, saves: [], generation: 0, members: new Set() });
    return true;
  }

  async loadSaves(code: string): Promise<SaveSlot[]> { return this.savesSync(code); }

  async saveWorld(s: WorldSave): Promise<void> { this.saveSync(s); }

  async deleteWorld(code: string, name: string, settle: Settle): Promise<string | null> {
    const w = this.worlds.get(code);
    if (w?.record.deleted) { w.saves = []; return null; }
    if (!w || !w.saves.length) return 'That game isn\'t saved on this server.';
    const settled = await settle(w.saves);
    if ('error' in settled) return settled.error as string;
    if (w.record.deleted) return null; // (deleted meanwhile)
    const now = Date.now();
    for (const [id, h] of settled) this.stage(code, id, w.record.universe, h, now);
    w.record = { ...w.record, deleted: now, name, saved: false };
    w.saves = [];
    // Goods a crash left claimed by this game but never recorded in it: free for the next game.
    for (const s of this.staged) if (s.claimedBy === code && !s.applied) s.claimedBy = undefined;
    return null;
  }

  async aboutGames(character: string, codes: string[]): Promise<{ hosted: string[]; gone: string[] }> {
    const hosted: string[] = [], gone: string[] = [];
    for (const code of codes) {
      const r = this.worlds.get(code)?.record;
      if (r?.deleted) gone.push(code);
      else if (r?.host === character) hosted.push(code);
    }
    return { hosted, gone };
  }

  async startOversIn(code: string): Promise<Record<string, number>> { return this.startOversSync(code); }

  // ---- Leases ----
  async leaseWorld(code: string): Promise<boolean> {
    const w = this.worlds.get(code);
    if (!w) return true;
    if (w.lease && w.lease !== this.instance) return false;
    w.lease = this.instance;
    return true;
  }
  async releaseWorld(code: string): Promise<void> {
    const w = this.worlds.get(code);
    if (w?.lease === this.instance) w.lease = undefined;
  }
  /** Which server has each character in a game (the checks play two servers on one store). */
  readonly held = new Map<string, string>();
  async holdCharacter(id: string): Promise<boolean> {
    const by = this.held.get(id);
    if (by && by !== this.instance) return false;
    this.held.set(id, this.instance);
    return true;
  }
  async releaseCharacter(id: string): Promise<void> { if (this.held.get(id) === this.instance) this.held.delete(id); }

  // ---- Characters' fate and start-over ----
  async joinPass(character: string, universe: string, code: string): Promise<JoinPass> { return this.joinPassSync(character, universe, code); }
  async fate(character: string, universe: string): Promise<CharacterFate> { return this.side(universe, character).fate; }
  async setFate(character: string, universe: string, fate: CharacterFate): Promise<void> {
    this.side(universe, character).fate = fate;
    if (fate.gone) this.accounts.goneSync(character); // checked out: done for good, its name freed
  }
  async markStartedOver(character: string, universe: string, at: number): Promise<void> {
    const side = this.side(universe, character);
    side.startOverAt = Math.max(side.startOverAt, at);
  }

  // ---- In this thread, at once (rooms made in-process, and the checks) ----
  worldSync(code: string): WorldRecord | null { const r = this.worlds.get(code)?.record; return r ? { ...r } : null; }
  savesSync(code: string): SaveSlot[] { return [...this.worlds.get(code)?.saves ?? []]; }

  saveSync(s: WorldSave): void {
    const payments = s.payments ?? [];
    const required = participants(payments, s.characters);
    const applyReceipts: (() => void)[] = [];
    for (const p of payments) {
      const previous = this.receipts.get(sideKey(p.sender, p.request));
      if (!previous) applyReceipts.push(this.book.prepare(s.code, p));
      if (previous && !samePayment(p, previous)) throw Error('Payment request already used');
      for (const id of [p.sender, p.recipient]) {
        if (this.held.get(id) !== this.instance || (this.versions.get(id) ?? 0) !== required.get(id)! - (previous ? 0 : 1)) {
          throw Error('Payment participant unavailable or stale');
        }
      }
    }
    const changes = s.characters.map(c => {
      const version = required.get(c.id) ?? this.versions.get(c.id) ?? 0;
      const apply = this.mine(c.id) && (c.paymentVersion ?? 0) === version && this.accounts.prepare(c);
      if (required.has(c.id) && !apply) throw Error('Incomplete payment snapshot');
      return apply;
    });
    let w = this.worlds.get(s.code);
    if (!w) this.worlds.set(s.code, w = { record: { code: s.code, universe: s.universe, host: null, saved: false }, saves: [], generation: 0, members: new Set() });
    if (w.lease && w.lease !== this.instance) throw new Error(`${s.code} is held by another server`);
    const current = w.saves.find((x) => x.slot === 'current');
    w.saves = [{ slot: 'current', body: s.body }, ...(s.rotate && current ? [{ slot: 'previous' as const, body: current.body }] : w.saves.filter((x) => x.slot === 'previous'))];
    if (s.holdings) this.kept.set(s.code, s.holdings);
    w.record = { ...w.record, saved: true, saveVersion: s.version };
    w.generation++;
    for (const c of s.characters) w.members.add(sideKey(c.universe, c.id));
    for (const apply of changes) if (apply) apply();
    for (const [id, version] of required) this.versions.set(id, version);
    for (const apply of applyReceipts) apply();
    for (const p of payments) this.receipts.set(sideKey(p.sender, p.request), { ...p });
    const applied = new Set(s.handovers);
    for (const h of this.staged) if (h.claimedBy === s.code && applied.has(h.parcel.id)) h.applied = true;
  }

  joinPassSync(character: string, universe: string, code: string): JoinPass {
    const side = this.side(universe, character);
    this.worlds.get(code)?.members.add(sideKey(universe, character));
    const handovers: Parcel[] = [];
    let refund = 0;
    for (const h of this.staged) {
      if (h.character !== character || h.universe !== universe || h.parcel.created <= side.startOverAt) continue;
      if (h.claimedBy !== undefined && (h.claimedBy !== code || h.applied)) continue;
      h.claimedBy = code;
      if (!h.refundPaid) { refund += h.parcel.refund; h.refundPaid = true; }
      handovers.push(h.parcel);
    }
    this.accounts.creditSync(character, refund); // (paid as it's marked paid, as Postgres does)
    return { paymentVersion: this.versions.get(character) ?? 0, fate: { ...side.fate }, startOverAt: side.startOverAt, handovers, refund };
  }

  startOversSync(code: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const key of this.worlds.get(code)?.members ?? []) {
      const at = this.sides.get(key)?.startOverAt;
      if (at) out[key.split('\u0000')[1]] = at;
    }
    return out;
  }

  /** A character's fate and start-over time as kept (the checks). */
  fateSync(character: string, universe: string): CharacterFate { return { ...this.side(universe, character).fate }; }
  startOverSync(character: string, universe: string): number { return this.side(universe, character).startOverAt; }

  /** The world's latest readable save (the checks; deleting a game). */
  parsedSync(code: string): Record<string, unknown> | null { const w = this.worlds.get(code); return w ? this.latest(w) : null; }

  /** Puts a save in as it is (a check staging an old or another universe's save). */
  putSync(code: string, universe: string, json: string, version?: number): void {
    this.saveSync({ code, universe, version: version ?? 0, body: { json }, rotate: true, characters: [], handovers: [] });
  }

  /** Stages a deleted game's goods for a character (deleteWorld; the checks). */
  stage(from: string, character: string, universe: string, h: Handover, created = Date.now()): void {
    this.staged.push({ parcel: { ...h, id: randomUUID(), from, created }, character, universe, applied: false, refundPaid: false });
  }

  /** Staged goods for a character not yet recorded in a world (the checks). */
  unrecorded(character: string): Parcel[] { return this.staged.filter((s) => s.character === character && !s.applied).map((s) => s.parcel); }

  private latest(w: World): Record<string, unknown> | null {
    for (const slot of ['current', 'previous'] as const) {
      const s = w.saves.find((x) => x.slot === slot);
      const data = s && parseSave(saveText(s.body));
      if (data) return data;
    }
    return null;
  }

  private side(universe: string, id: string): Side {
    const key = sideKey(universe, id);
    return this.sides.get(key) ?? this.sides.set(key, { fate: {}, startOverAt: 0 }).get(key)!;
  }
}

/** The process's own memory store: what a room or lobby made without one uses (the checks). */
let shared: MemoryStore | null = null;
export const memoryStore = (): MemoryStore => (shared ??= new MemoryStore());
