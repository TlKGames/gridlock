import { dateOf } from '../../../shared/calendar';
import { bailFor, type Sentence } from '../../../shared/hardcore';
import type { Hearing } from '../../../shared/hearing';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import type { World } from '../world';
import { courthouse } from './fines';

// Only the room save holds the payer. Never send an owner key to a client.
export interface CourtCase extends Hearing { payer?: string; remandConduct?: import('../../../shared/parole').Conduct }
export function publicCase(c?: CourtCase): Hearing | undefined {
  if (!c) return;
  const { payer: _payer, remandConduct: _conduct, ...view } = c;
  return view;
}

export function hearingDate(w: World, day: number): string {
  const d = dateOf(w.calendarDay + day - w.gameDay, 0, w.calendar);
  return d.month + '/' + d.day;
}

export function book(w: World, pl: Player, jail: Sentence): CourtCase | undefined {
  const court = courthouse(w);
  if (!court) return;
  const day = w.gameDay + 1;
  const charges = jail.charges ?? {};
  const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, n) => a + n, 0);
  return { id: uuid(), court: court.name, place: court.id, day, date: hearingDate(w, day),
    status: 'remand', open: false, days: jail.days, charges, reports: pl.hard?.reports ?? 0,
    record: Math.max(0, total(pl.felonies) - total(charges)), bail: bailFor(jail) ?? 0 };
}

// A report is a witnessed incident, not a count of nearby NPCs. Freeze the evidence
// at booking. A clean record requires two reports, a prior record requires one.
export function convicted(c: Hearing): boolean {
  return c.reports >= (c.record ? 1 : 2);
}

export function windowAt(w: World, c: Pick<Hearing, 'day'>) {
  const time = (w.gameDay - c.day) * 1440 + w.gameMinutes;
  return time < 540 ? 'early' : time < 1020 ? 'open' : 'late';
}
