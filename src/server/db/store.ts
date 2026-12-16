// The one interface the game calls to keep anything (docs/ACCOUNTS-DB.md). Two backends: Postgres
// (the live servers: pgStore.ts) and memory (the checks, and local play without a database:
// memoryStore.ts). Only the main thread holds a store; rooms' threads ask through it (roomStorage.ts).
import type { AccountStore } from './accountTypes';
import type { CharacterFate, GameHoldings, JoinPass, SaveSlot, Settle, WorldRecord, WorldSave } from './types';

/** Accounts and their characters: accountTypes.ts. */
export interface Store extends AccountStore {
  readonly kind: 'memory' | 'postgres';
  /** This server process (leases name it). */
  readonly instance: string;
  /** Whether the database answered lately (the health check, the lobby's refusals). */
  healthy(): boolean;
  close(): Promise<void>;

  // ---- Worlds ----
  world(code: string): Promise<WorldRecord | null>;
  /** Whether a game uses this code (saved, recorded or deleted): a new game never takes it. */
  codeTaken(code: string): Promise<boolean>;
  /** Records a brand-new game and who started it; false if the code was taken meanwhile. */
  createWorld(code: string, universe: string, host: string | null): Promise<boolean>;
  loadSaves(code: string): Promise<SaveSlot[]>;
  /** Lookup is scoped to the authenticated sender. */
  ome: import('./ome').OMeStore;
  receipt(sender: string, request: string): Promise<import('../../shared/protocol').PaymentReceipt | null>;
  /** One transaction: the save in (the current one kept as the previous, unless it's damaged), the
   *  characters that changed, the handovers it took in marked recorded. */
  saveWorld(save: WorldSave): Promise<void>;
  /** Deletes a saved game: its latest save settled into handovers for its players (settle), the world
   *  marked deleted and its saves dropped, all at once. Null when done; or why not. */
  deleteWorld(code: string, name: string, settle: Settle): Promise<string | null>;
  /** Which of these games the character hosts, and which were deleted (the Games screen). */
  aboutGames(character: string, codes: string[]): Promise<{ hosted: string[]; gone: string[] }>;
  /** When each character who has played in this game last started over (only those who have). */
  startOversIn(code: string): Promise<Record<string, number>>;

  // ---- Leases (deploy overlap: one server at a time holds a world or a character) ----
  /** Takes the world for this server; false while another server holds it. */
  leaseWorld(code: string): Promise<boolean>;
  releaseWorld(code: string): Promise<void>;
  /** Takes the character for this server while it's in a game here; false while another server has
   *  it (a deploy's old one still saving it). Let go once what it left with is written. */
  holdCharacter(id: string): Promise<boolean>;
  /** What the character holds in each of its games still going, as of each one's last save. */
  holdings(id: string): Promise<GameHoldings>;
  releaseCharacter(id: string): Promise<void>;

  // ---- Characters' fate and start-over ----
  /** Everything a room needs to seat the character in this world, read and claimed in one go:
   *  their fate, start-over time and the handovers this world now takes in. */
  joinPass(character: string, universe: string, code: string): Promise<JoinPass>;
  fate(character: string, universe: string): Promise<CharacterFate>;
  setFate(character: string, universe: string, fate: CharacterFate): Promise<void>;
  /** Records that everything the character held, in every game, goes from `at` (a start over, or
   *  checking out). */
  markStartedOver(character: string, universe: string, at: number): Promise<void>;
}
