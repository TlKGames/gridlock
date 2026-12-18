// What each bar's jukebox is playing and has queued, as the server last said (systems/jukebox.ts):
// read by the jukebox's screen (hud/jukeboxScreen.ts), the bar's speakers (audio/venueMusic.ts) and
// the lit screen on the cabinet (render/gameTables.ts), which listens for changes.
import { TABLES } from '../../shared/packs';
import type { JukeboxNow, JukeboxPick } from '../../shared/protocol';
import type { City } from '../../shared/world/cityTypes';

export interface JukeboxState { now: JukeboxNow | null; queue: JukeboxPick[] }

const EMPTY: JukeboxState = { now: null, queue: [] };
const boxes = new Map<number, JukeboxState>();
const listeners: ((table: number, s: JukeboxState) => void)[] = [];

export const jukeboxOf = (table: number): JukeboxState => boxes.get(table) ?? EMPTY;

export function setJukebox(table: number, s: JukeboxState): void {
  if (!s.now && !s.queue.length) boxes.delete(table);
  else boxes.set(table, s);
  for (const fn of listeners) fn(table, s);
}

export function onJukebox(fn: (table: number, s: JukeboxState) => void): void { listeners.push(fn); }

/** The jukebox in a walk-in place (by its index in city.interiors), if it has one. */
export function jukeboxIn(city: City, interior: number): number | null {
  const t = city.tables.find((s) => s.interior === interior && TABLES[s.spec].game === 'jukebox');
  return t ? t.id : null;
}

export function clearJukebox(){ boxes.clear(); }
