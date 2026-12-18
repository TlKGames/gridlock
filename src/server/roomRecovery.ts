// Select one complete save, never a world's objects from one checkpoint and its clock from another.
// The saves come from the store (the current one and the one before it), read before the room opens.
import { validGeneration } from '../shared/landscape';
import { UNIVERSE } from '../shared/packs';
import { parseSave, type RoomSave, SAVE_VERSION } from './persist';
import { savedCalendar, type SavedCalendar } from './savedCalendar';
import { saveText } from './db/saveBody';
import type { SaveSlot } from './db/types';

/** Safe to show at the lobby boundary. Store errors themselves are logged, not sent to a browser. */
export class RoomRecoveryError extends Error {}

export interface RecoveredRoom {
  save: RoomSave | null;
  stale: Partial<RoomSave> | null;
  calendar?: SavedCalendar;
  notice?: string;
  /** The current save read back whole: the room's first save keeps it as the previous one. (A damaged
   *  one is written over, so the good previous save stays the fallback.) */
  rotate: boolean;
}

export const missingRoomMessage = (code: string): string =>
  `No readable save for ${code}. Continue has not created a new world.`;

/** The saves, current first, each read back (null: damaged) only when it's asked for: the one before
 *  is unpacked only if the current one can't be used (each is a few MB of JSON). */
function candidates(code: string, slots: SaveSlot[]): { read(): Partial<RoomSave> | null; backup: boolean }[] {
  return (['current', 'previous'] as const).flatMap((slot) => {
    const s = slots.find((x) => x.slot === slot);
    if (!s) return [];
    let data: Partial<RoomSave> | null | undefined;
    const read = (): Partial<RoomSave> | null => {
      if (data !== undefined) return data;
      try { data = parseSave(saveText(s.body)); } catch { data = null; }
      if (!data) console.error(`[persist] DAMAGED SAVE: ${code} (${slot}). It is kept until a good save replaces it.`);
      return data;
    };
    return [{ read, backup: slot === 'previous' }];
  });
}

/** A compatible current save wins; then a compatible previous one; then an older layout's complete
 *  checkpoint for settlement and calendar recovery. A new game is allowed only when explicitly
 *  requested and there's no save at all. */
export function recoverRoomSave(code: string, seed: number, slots: SaveSlot[], requireSave = false): RecoveredRoom {
  const read = candidates(code, slots);
  const rotate = read.length === 0 || (!read[0].backup && !!read[0].read());
  let stale: { data: Partial<RoomSave>; calendar: SavedCalendar; backup: boolean } | undefined;
  let readAny = false;
  for (const c of read) {
    const data = c.read(), backup = c.backup;
    if (!data) continue;
    readAny = true;
    if (data.universe !== undefined && data.universe !== UNIVERSE.id) {
      if (!backup) throw new RoomRecoveryError(`${code} belongs to another universe. Its save has not been replaced.`);
      continue;
    }
    // Never downgrade a newer build's world using an old backup or a settlement reset.
    if (data.version !== undefined && (!Number.isSafeInteger(data.version) || data.version < 1 || data.version > SAVE_VERSION)) {
      if (!backup) throw new RoomRecoveryError(`${code} needs a compatible server version. Its save has not been replaced.`);
      continue;
    }
    const generation = UNIVERSE.id === 'bayhaven' ? data.settings?.landscape?.generation : undefined;
    if (generation !== undefined && (!validGeneration(generation) || generation.seed !== data.seed)) {
      if (!backup) throw new RoomRecoveryError(`${code} has an incompatible city layout. Its save has not been replaced.`);
      continue;
    }
    const calendar = savedCalendar(data);
    if (!calendar) continue;
    if (data.version === SAVE_VERSION && data.universe === UNIVERSE.id && data.seed === (generation?.seed ?? seed)) {
      if (!backup) return { save: data as RoomSave, stale: null, calendar, rotate };
      console.warn(`[persist] ${code}: recovered the previous save.`);
      return { save: data as RoomSave, stale: null, calendar, rotate,
        notice: 'Recovered this game from its backup, including its saved date and clock. Progress may be from that earlier checkpoint.' };
    }
    stale ??= { data, calendar, backup };
  }
  if (stale) {
    const reason = stale.data.version !== SAVE_VERSION ? 'save version' : 'city seed';
    console.warn(`[persist] ${code}: rebuilding for ${reason}; retaining the saved calendar${stale.backup ? ' from the previous save' : ''}.`);
    return { save: null, stale: stale.data, calendar: stale.calendar, rotate,
      notice: 'The city was rebuilt for this update. Its saved date, clock and month length were kept; purchased belongings were settled.' };
  }
  if (readAny) throw new RoomRecoveryError(`${code}'s saved calendar is invalid. The world has not been replaced.`);
  if (requireSave || read.length) throw new RoomRecoveryError(missingRoomMessage(code));
  return { save: null, stale: null, rotate };
}
