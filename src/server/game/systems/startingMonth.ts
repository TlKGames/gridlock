// A new game started in a month of the host's choosing (the create screen's Starting month): the
// calendar runs from that month (World.calendarShift, saved with the room like the `month` cheat's),
// so the season, the daylight and the weather's odds are that month's from the first minute. The
// sky starts with a spell of that month's weather, not the usual fair start, and in a winter month
// (the universe's calendar) that has snow in its odds the city starts under a light cover, as if
// it had been snowing.
import { REGIONS } from '../../../shared/regions';
import { dateOf, shiftToMonth } from '../../../shared/calendar';
import type { World } from '../world';
import { setSnow } from './roadSnow';
import { startSpell } from './weather';
import { snowLiesIn, START_COVER_IN } from '../../../shared/world/weather';

/** Starts a brand-new world's calendar on the 1st of `month` (1-12). */
export function startInMonth(w: World, month: number): void {
  const spec = w.calendar;
  // (A new world's game day 0 is the 1st already; were it not, back to the 1st of the month.)
  w.calendarShift -= dateOf(w.calendarDay, 0, spec).day - 1;
  if (dateOf(w.calendarDay, 0, spec).month === month) return; // the usual start already
  w.calendarShift += shiftToMonth(w.calendarDay, month, spec);
  startCalendarWeather(w);
}

/** Initialize weather for a restored calendar without changing its day, month or clock. */
export function startCalendarWeather(w: World): void {
  startSpell(w);
  const d = dateOf(w.calendarDay, 0, w.calendar);
  if (REGIONS[w.settings.region].cold && snowLiesIn(d.month, d.season)) setSnow(w, START_COVER_IN);
}
