// What the store keeps and hands over, shared by the store's backends (memoryStore.ts, the Postgres
// one), the lobby and the rooms. docs/ACCOUNTS-DB.md.
import type { PaymentReceipt } from '../../shared/protocol';
import type { CharacterProgress } from '../../shared/packs';
import type { Fate, HardRules } from '../../shared/hardcore';
import type { Handover } from '../handovers';
import type { Holding, Ownership } from '../holdings';

/** A world save's parts, kept apart (docs/ACCOUNTS-DB.md "World saves in parts"): the world itself
 *  (economy, places, players' profiles), its people (the census: residents, households, firms: the
 *  bulk of it) and its vehicles. One save is one moment: its parts are written together. */
export const SAVE_PARTS = ['world', 'npcs', 'vehicles'] as const;
export type SavePart = (typeof SAVE_PARTS)[number];
/** A save's parts as text (the world's always there; the others when the world has them). */
export type SaveTexts = { world: string } & Partial<Record<SavePart, string>>;

/** A world save as stored: its parts as gzip bytes (a room's thread compresses its own), a whole
 *  save's gzip bytes (from before parts), or JSON text (a room in this thread, the checks: nothing
 *  to gain from compressing in memory). */
export type SaveBody = { gz: Uint8Array } | { json: string } | { parts: Partial<Record<SavePart, Uint8Array>> };

/** The current save and the one before it (kept as the last good one, today's `.bak`). */
export interface SaveSlot { slot: 'current' | 'previous'; body: SaveBody }

/** A game's own record: its universe, who started it, and once deleted when and what it was called
 *  (its code is never opened again). */
export interface WorldRecord {
  code: string;
  universe: string;
  host: string | null;
  name?: string;
  deleted?: number;
  /** Whether it has a save, and that save's version. */
  saved: boolean;
  saveVersion?: number;
}

/** What hardcore rules have made of a character (server/fate.ts), as the store keeps it. */
export interface CharacterFate extends Fate {
  rules?: HardRules;
  /** Server record survives reconnects with an older character card. */
  escapes?: number;
  pursuitUntil?: number;
  terms?: number;
  parole?: import('../game/systems/parole').Supervision;
}

/** A deleted game's goods for one character (server/handovers.ts), as staged in the store. */
export interface Parcel extends Handover {
  id: string;
  /** The deleted game's code, and when it went. */
  from: string;
  created: number;
}

/** What a room needs from the store to seat a character, read before the join reaches the room (so
 *  `Room.join` does no I/O). */
export interface JoinPass {
  paymentVersion?: number;
  fate: CharacterFate;
  /** When the character last started over (0: never): what they held here from before goes. */
  startOverAt: number;
  /** Deleted games' goods this world is to take in (new claims, and claims a crash left unrecorded). */
  handovers: Parcel[];
  /** Refunds the room pays into their bank as they come in (0 once the store pays them itself). */
  refund: number;
}

/** Revisions after applying this receipt to the two character snapshots. */
export interface Payment extends PaymentReceipt {
  askId?: string;
  debitVersion: number; creditVersion: number;
}
/** A character's progress from a room. */
export interface CharacterWrite {
  paymentVersion?: number;
  id: string; universe: string; progress: CharacterProgress;
  /** Their play time in all (seconds): what they had as they joined, and their time in this game. */
  played?: number;
  /** When the room took this down (epoch ms): a write older than what's kept is skipped (a world save
   *  in flight while they left and joined another game mustn't write over the newer). */
  at?: number;
}

/** One world save, with what it settles at the same moment: the characters in it that changed, and
 *  the handovers it now holds. */
export interface WorldSave {
  code: string;
  universe: string;
  version: number;
  body: SaveBody;
  /** Each part's text size (for the store's books: what the NPCs cost, say). */
  raw?: Partial<Record<SavePart, number>>;
  /** The current save was read back whole (or written by this room): keep it as the previous one. A
   *  damaged current save is written over, never kept as the fallback. */
  rotate: boolean;
  characters: CharacterWrite[];
  payments?: Payment[];
  handovers: string[];
  /** What each character holds in this world (server/holdings.ts), kept beside the save to show. */
  holdings?: Holding[];
  ownership?: Ownership[];
  mode?: string;
  cheated?: boolean;
}

/** A character's holdings by game code (server/holdings.ts), as shown in Games. */
export type GameHoldings = Record<string, Pick<Holding, 'kind' | 'name' | 'value'>[]>;

/** A deleted game's goods for each of its players' characters, or why it can't be deleted. */
export type Settled = { error: string } | Map<string, Handover>;
/** How deleting a game settles its latest readable save into handovers (server/deleteGame.ts): off
 *  the caller's thread (server/settleSaves.ts), since a save is a few MB to unpack and read. */
export type Settle = (slots: SaveSlot[]) => Promise<Settled>;

/** The store's answer when the database can't be reached: shown to the player as it is. */
export const SAVING_DOWN = 'Saving is down. Try again shortly.';

/** An error whose message is meant for the player. */
export class StoreRefusal extends Error {}
