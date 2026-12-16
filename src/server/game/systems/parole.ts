import { GAME_DAY_MS, type Sentence } from '../../../shared/hardcore';
import { ITEMS, RULES } from '../../../shared/packs';
import type { Appointment, Conduct, Parole } from '../../../shared/parole';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import { everything, isGun } from '../items/gear';
import type { World } from '../world';
import { courthouse } from './fines';
import { hearingDate } from './hearings';

export interface Supervision extends Parole {
  sentence: Sentence;
  arrested?: boolean;
}

export function supervisionView(p: Supervision | undefined, room: string): Parole | undefined {
  if (!p) return;
  const next = p.next && p.room !== room ? { ...p.next, open: false } : p.next;
  return { room: p.room, until: p.until, next, visits: p.visits };
}

// Draw once at sentencing. Reloading never repeats the review or shortens the term.
export function review(days: number, prior: number, held?: Conduct, roll = parseInt(uuid().slice(0, 8), 16) / 0x100000000): Conduct {
  const fraction = Math.min(0.9, 0.5 + prior * 0.1);
  const required = Math.ceil(days * GAME_DAY_MS / 1000 * fraction);
  const denied = held?.denied ?? (roll >= Math.max(0.2, 1 - prior * 0.15) ? 'Prior sentences' : undefined);
  return { served: held?.served ?? 0, required, denied };
}

export function contraband(pl: Player): boolean {
  // Only inspect what the prisoner carries. The intake desk holds their original gear.
  for (const { t } of everything(pl.gear)) if (isGun(t) || ITEMS[t.i]?.contraband) return true;
  return false;
}

// Give at least two in-game hours to reach the counter, and leave at least one
// hour of the original term after closing. After a visit, book at most one per day.
export function appointment(w: World, until: number, tomorrow = false, now = Date.now()): Appointment | undefined {
  const day = w.gameDay + Number(tomorrow || w.gameMinutes > 900);
  const toClose = (day - w.gameDay) * 1440 + 1020 - w.gameMinutes;
  if (until - now < (toClose + 60) * 1000 / RULES.gameMinutesPerSecond) return;
  const court = courthouse(w);
  if (!court) return;
  return { id: uuid(), place: court.id, court: court.name, day, date: hearingDate(w, day),
    open: day === w.gameDay && w.gameMinutes >= 540 };
}
