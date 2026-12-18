// Where a room runs, as the lobby sees it. The server runs each room in a worker thread of its own
// (workerRoom.ts), because each universe is installed per thread (packs/index.ts). Headless scripts
// run rooms in-process instead (LocalRoom, the installed universe only).
import { UNIVERSE } from '../shared/packs';
import type { C2S } from '../shared/protocol';
import { sanitizeCharacter } from './characters';
import type { Player } from './game/entities';
import { type Conn, Room, type Watcher } from './room';
import type { RoomEnv } from './db/roomStorage';
import type { JoinPass } from './db/types';

const isWatcher = (seat: Seat): seat is Watcher => !!seat && typeof seat === 'object' && (seat as Watcher).watcher === true;

/** A seated player: opaque to the lobby. */
export type Seat = unknown;
export type JoinResult = { seat: Seat } | { error: string };

export interface RoomHost {
  deliver?(a:import('./crossing').Arrival,seed:number):Promise<boolean>;
  readonly code: string;
  readonly universe: string;
  readonly size: number;
  readonly tickMs: number;
  readonly emptySince: number;
  /** Cheats have been used in it (World.cheated): the Multiplayer list says so. */
  readonly cheated: boolean;
  names(): string[];
  /** Seats a character (raw, as the browser sent it; checked where the room runs) with what the lobby
   *  read for them from the store. A worker answers later. */
  join(name: string, conn: Conn, character: unknown, pass?: JoinPass): JoinResult | Promise<JoinResult>;
  /** Lets a headless monitor watch (watchers.ts): a seat that's no player. */
  watch(conn: Conn): Seat;
  onMessage(seat: Seat, msg: C2S): void;
  /** Resolves (a room in its own thread) once what they left with is handed to the store. */
  leave(seat: Seat): void | Promise<void>;
  /** Saves the room and shuts it down; resolves once its save is kept (a room in its own thread:
   *  and its thread has gone). */
  close(): Promise<void>;
}

/** A room in this thread: the installed universe's. */
export class LocalRoom implements RoomHost {
  readonly room: Room;
  readonly universe = UNIVERSE.id;

  constructor(readonly code: string, seed: number, mode?: string, month?: number, days?: number, requireSave = false, env?: RoomEnv) {
    this.room = new Room(code, seed, mode, month, days, requireSave, env);
  }

  deliver(a:import('./crossing').Arrival,seed:number){return this.room.crossing.deliver(a,seed);}
  get size(): number { return this.room.size; }
  get tickMs(): number { return this.room.tickMs; }
  get emptySince(): number { return this.room.emptySince; }
  get cheated(): boolean { return this.room.world.cheated; }
  names(): string[] { return this.room.names(); }

  join(name: string, conn: Conn, character: unknown, pass?: JoinPass): JoinResult {
    let save;
    try {
      save = character === undefined ? undefined : sanitizeCharacter(character);
    } catch (err) {
      console.warn('Could not read character save', err);
      return { error: 'Your saved balance could not be read. Please try joining again.' };
    }
    if (save === null) return { error: 'That character could not be read.' };
    const res = this.room.join(name, conn, save, pass);
    return typeof res === 'string' ? { error: res } : { seat: res };
  }

  watch(conn: Conn): Seat { return this.room.watchers.add(conn); }

  onMessage(seat: Seat, msg: C2S): void {
    if (isWatcher(seat)) this.room.watchers.message(seat, msg, Math.round(this.room.world.time * 1000));
    else this.room.onMessage(seat as Player, msg);
  }

  leave(seat: Seat): void | Promise<void> {
    if (isWatcher(seat)) this.room.watchers.remove(seat);
    else return this.room.leave(seat as Player);
  }

  /** (A save that fails leaves it running: the lobby keeps it and tries again.) */
  async close(): Promise<void> {
    await this.room.persist();
    this.room.stop();
  }
}
