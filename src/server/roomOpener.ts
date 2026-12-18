// The lobby's rooms being opened (lobby.ts): one opening at a time per code, a room whose thread died
// opened afresh, and the server's room limits checked (roomAdmission.ts) before a world is read and
// started (worldOpening.ts).
import { RULES, UNIVERSE, type Universe } from '../shared/packs';
import { DEFAULT_RULES } from '../shared/packs/defaults';
import type { Store } from './db/store';
import { RoomAdmission, type RoomLimits } from './roomAdmission';
import type { RoomHost } from './roomHost';
import { missingRoomMessage } from './roomRecovery';
import { WorkerRoom } from './workerRoom';
import { openWorld } from './worldOpening';

export type Opened = RoomHost | { error: string; universe?: string };
export interface RoomWanted { code: string; create: boolean; universe: string; host: string | null; mode?: string; month?: number; days?: number; initialSettings?: import('../shared/roomSettings').RoomSettings; region?: import('../shared/regions').Region; landscape?: import('../shared/landscape').Landscape; peer?: string }

export class RoomOpener {
  /** Games being opened right now (their saves read, their thread starting): one opening each. */
  private opening = new Map<string, Promise<Opened>>();
  /** Openings let through admission and not yet running: they hold a room's place meanwhile. */
  private admitted = new Set<string>();
  private admission: RoomAdmission;

  constructor(private rooms: Map<string, RoomHost>, private store: Store, private universes: Map<string, Universe> | null, limits?: RoomLimits) {
    this.admission = new RoomAdmission(limits);
  }

  /** Whether `code` is being opened right now. */
  busy(code: string): boolean { return this.opening.has(code); }

  /** The universe's name, for a message. */
  nameOf = (universe: string): string => this.universes?.get(universe)?.name ?? (universe === UNIVERSE.id ? UNIVERSE.name : universe);

  /** Players a room of `universe` takes. */
  maxPlayers(universe: string): number {
    const u = this.universes?.get(universe);
    return u ? u.rules.maxPlayers ?? DEFAULT_RULES.maxPlayers : RULES.maxPlayers;
  }

  /** The room under `code` for a page running `universe`: running, reopened from its save, or new
   *  (`host`: who starts it). */
  get(w: RoomWanted): Promise<Opened> {
    const { code, universe } = w;
    const existing = this.rooms.get(code);
    // A room whose thread died isn't kept: this join opens it afresh (from its save, if it has one).
    if (existing && 'failed' in existing && existing.failed) this.rooms.delete(code);
    else if (existing) return Promise.resolve(existing.universe === universe ? existing : { error: `${code} is a game in ${this.nameOf(existing.universe)}.`, universe: existing.universe });
    const pending = this.opening.get(code);
    if (pending) return pending;
    const opening = this.open(w).finally(() => this.opening.delete(code));
    this.opening.set(code, opening);
    return opening;
  }

  private async open(w: RoomWanted): Promise<Opened> {
    const { code, create, universe } = w;
    const rec = await this.store.world(code);
    if (rec?.deleted) return { error: 'That game was deleted by its host.' };
    const where = rec?.universe ?? (create ? universe : null);
    if (!where) return { error: missingRoomMessage(code) };
    if (where !== universe) return { error: `${code} is a game in ${this.nameOf(where)}.`, universe: where };
    if (this.universes ? !this.universes.has(universe) : universe !== UNIVERSE.id) return { error: 'This server has no such universe.' };
    // Check before allocating a world. Idle and closing rooms still consume capacity; joining
    // an existing room above does not spend a new-room allowance, even when the server is full.
    // Others admitted and still opening (waiting on the store) count as rooms, and as starting ones.
    const admitted = this.admitted.size;
    const starting = [...this.rooms.values()].filter((r) => r instanceof WorkerRoom && r.starting).length + admitted;
    const denied = this.admission.admit(w.peer ?? 'unknown', this.rooms.size + admitted, starting);
    if (denied) return { error: denied };
    this.admitted.add(code);
    try {
      const room = await openWorld(this.store, this.universes, { code, rec, universe, host: w.host, mode: w.mode, month: w.month, days: w.days, initialSettings: w.initialSettings, region: w.region, landscape: w.landscape });
      if (!('error' in room)) this.rooms.set(code, room);
      return room;
    } finally { this.admitted.delete(code); }
  }
}
