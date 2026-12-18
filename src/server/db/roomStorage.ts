// How a room keeps things: what it hands the store, wherever it runs. A room in its own thread posts
// them to the main thread (roomWorker.ts: its saves streamed through gzip there first, a piece per
// tick, never whole on one); a room in
// this thread (the checks) calls the store directly (directStorage). Rooms never wait on a store
// for simulation ticks. Receipts are looked up asynchronously. The lobby reads saves before rooms seat
// anyone (RoomEnv, JoinPass).
import { UNIVERSE } from '../../shared/packs';
import { memoryStore } from './memoryStore';
import type { Store } from './store';
import { joinParts } from './saveBody';
import type { CharacterFate, CharacterWrite, SavePart, SaveSlot, SaveTexts, WorldSave } from './types';
import { characterKey, queueTogether, queueWrite, worldKey } from './writeQueue';

/** What a world save carries besides the world: settled in the same transaction. */
export type SaveExtras = Pick<WorldSave, 'rotate' | 'payments' | 'characters' | 'handovers' | 'mode' | 'cheated' | 'version' | 'holdings' | 'ownership'>;

/** A world save handed over a piece at a time (roomSaver.ts), then ended with what it settles. */
export interface SaveSink<T = SaveExtras> {
  write(part: SavePart, piece: string): void;
  /** No more pieces: resolves once it's kept, rejects if it couldn't be. */
  end(extras: T): Promise<void>;
  /** Dropped (a save made now took its place): nothing of it is kept. */
  abort(): void;
}

/** A sink that keeps the pieces as text, handing over each part's whole text at the end (a room in
 *  this thread: the checks). */
export function textSink<T>(keep: (texts: SaveTexts, extras: T) => Promise<void>): SaveSink<T> {
  // Accumulate each part as it arrives. Joining thousands of row strings on
  // the last tick otherwise forces the whole census to be flattened at once.
  const texts: SaveTexts = { world: '' };
  return {
    write: (part, piece) => { texts[part] = (texts[part] ?? '') + piece; },
    end: (extras) => keep(texts, extras),
    abort: () => {},
  };
}

export interface RoomStorage {
  ome?: Store['ome'];
  receipt?: Store['receipt'];
  /** The live save worker derives ownership from the frozen parts. */
  indexesSave?: boolean;
  /** Opens the world's next save: its parts' text written into it a piece at a time, then ended with
   *  what it settles. Saves are kept in the order they're opened. */
  saveSink(): SaveSink;
  /** A character's progress (as they leave), kept in order with the rest of theirs. */
  character(write: CharacterWrite): void;
  fate(id: string, fate: CharacterFate): void;
  startedOver(id: string, at: number): void;
}

/** What a room opens with, read by the lobby from the store. */
export interface RoomEnv {
  initialSettings?: import('../../shared/roomSettings').RoomSettings; region?: import('../../shared/regions').Region; landscape?: import('../../shared/landscape').Landscape;
  saves: SaveSlot[];
  /** When each character who has played here last started over (only those who have). */
  startOvers: Record<string, number>;
  storage: RoomStorage;
}

/** A room in this thread keeping things in `store` itself (in order: writeQueue.ts). */
export function directStorage(store: Store, code: string): RoomStorage {
  const k = keeper(store, code, UNIVERSE.id, (texts: SaveTexts) => ({ body: { json: joinParts(texts) } }));
  return { ome: store.ome, receipt: store.receipt.bind(store), saveSink: () => textSink(k.saveWorld), character: k.character, fate: k.fate, startedOver: k.startedOver };
}

/** What keeps a room's things in the store, on the main thread: its saves in order, each character's
 *  writes in order (a join waits for them: writeQueue.ts). `body`: the save as the store takes it. */
export function keeper<B>(store: Store, code: string, universe: string, body: (b: B) => Pick<WorldSave, 'body' | 'raw'>): {
  saveWorld(b: B, extras: SaveExtras): Promise<void>; character(w: CharacterWrite): void; fate(id: string, f: CharacterFate): void; startedOver(id: string, at: number): void;
} {
  // The memory store keeps everything the moment it's called, so calls land in the order they're made
  // (and a check reads a save straight back, however many it made in a row); the database's are queued.
  const inOrder = (key: string, what: string, write: () => Promise<void>): Promise<void> => {
    if (store.kind !== 'memory') return queueWrite(key, what, write);
    const run = write();
    run.catch((err) => console.error(`[store] ${what} failed:`, err));
    return run;
  };
  const ofCharacter = (id: string, what: string, write: () => Promise<void>) => void inOrder(characterKey(universe, id), what, write).catch(() => {});
  return {
    saveWorld: (b, extras) => {
      const write = () => store.saveWorld({ code, universe, ...body(b), ...extras });
      if (store.kind === 'memory') return inOrder(worldKey(code), `saving ${code}`, write);
      return queueTogether([worldKey(code), ...extras.characters.map(c => characterKey(universe, c.id))], `saving ${code}`, write);
    },
    character: (w) => ofCharacter(w.id, 'keeping a character', () => store.writeCharacter(w)),
    fate: (id, f) => ofCharacter(id, 'keeping a fate', () => store.setFate(id, universe, f)),
    startedOver: (id, at) => ofCharacter(id, 'keeping a start-over', () => store.markStartedOver(id, universe, at)),
  };
}

/** A room made in this thread with no lobby (the checks): its saves and books from the process's
 *  memory store, read now. */
export function localEnv(code: string): RoomEnv {
  const store = memoryStore();
  return { saves: store.savesSync(code), startOvers: store.startOversSync(code), storage: directStorage(store, code) };
}
