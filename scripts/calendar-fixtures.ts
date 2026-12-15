// Shared fixtures for calendar recovery checks. Every caller points GRIDLOCK_DATA at a temp folder.
import { EventEmitter } from 'node:events';
import { calendarDayOf, calendarFor } from '../src/shared/calendar';
import { RULES, UNIVERSE } from '../src/shared/packs';
import { PROTOCOL_VERSION, type S2C } from '../src/shared/protocol';
import { defaultSettings } from '../src/shared/roomSettings';
import { SAVE_VERSION, type RoomSave } from '../src/server/persist';
import { hi } from './players';
import type { MemoryStore } from '../src/server/db/memoryStore';

export const fixture = (days = 0): RoomSave => ({
  version: SAVE_VERSION, universe: UNIVERSE.id, seed: RULES.citySeed, gameDay: 37,
  calendarShift: calendarDayOf(2027, 5, days ? 11 : 17, calendarFor(days)) - 37,
  gameMinutes: 875, settings: { ...defaultSettings(), daysPerMonth: days }, owners: [], profiles: {},
});
// Each hello its own character (one character is in one game at a time: a second hello takes it over).
let hellos = 0;
/** `char`: the character (else one of its own); `store`: the lobby's, if not the process's. */
export const hello = (room: string, extra: { char?: { name?: string; [k: string]: unknown }; [k: string]: unknown } = {}, store?: MemoryStore) => {
  const { char, ...rest } = extra;
  return { t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, room, resume: true, ...hi(char ?? `Calendar ${++hellos}`, store), ...rest };
};
export const limits = { maxRooms: 8, maxStartingRooms: 2, opensPerMinute: 100, opensPerPeerPerMinute: 100 };
export class CalendarSocket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  readonly got: S2C[] = [];
  send(data: string, cb?: (error?: Error) => void): void {
    const m = JSON.parse(data) as S2C; this.got.push(m); this.emit('sent', m); cb?.();
  }
  ping(data: string): void { this.emit('pong', Buffer.from(data)); }
  close(): void { if (this.readyState === 3) return; this.readyState = 3; this.emit('close'); }
  terminate(): void { this.close(); }
  say(m: object): void { this.emit('message', Buffer.from(JSON.stringify(m))); }
  /** Wait for lobby seat installation, not just the worker's earlier welcome. */
  joined(): Promise<Extract<S2C, { t: 'welcome' }>> {
    return new Promise((resolve, reject) => {
      let welcome: Extract<S2C, { t: 'welcome' }> | undefined, seated = false;
      const finish = (m: S2C) => {
        if (m.t === 'welcome') welcome = m;
        if (m.t === 'privacy') seated = true;
        if (m.t === 'reject' || (welcome && seated)) {
          clearTimeout(timer); this.off('sent', finish);
          if (m.t === 'reject') reject(new Error(m.reason)); else resolve(welcome!);
        }
      };
      const timer = setTimeout(() => { this.off('sent', finish); reject(new Error('Calendar worker join timed out')); }, 60_000);
      this.on('sent', finish);
    });
  }
}
