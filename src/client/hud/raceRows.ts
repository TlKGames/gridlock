// The race office counter (a circuit's service: server systems/races.ts): start a race (a course,
// laps and how many cars), enter the one taking entries, and the best laps on each course. The race
// as the server last sent it (S2C 'race') is kept here for the counter, the race HUD and the pylon.
import { distanceText } from '../game/units';
import { streetLoops } from '../../shared/world/streetLoop';
import { SERVICES, UNIVERSE } from '../../shared/packs';
import { type BestLaps, classLabel, lapClock, type RaceView } from '../../shared/race';
import type { City, Place } from '../../shared/world/cityTypes';
import type { MenuContent, MenuRow } from './menuModal';

let loops: ReturnType<typeof streetLoops> = [];
export const localLoops = () => loops;
export const streetRequest = (id: string) => send('street:' + id, 0);
let race: RaceView | null = null;
let board: BestLaps = {};
/** Your player id. */
let me: () => number = () => -1;
/** Sends the counter's business (a 'buy' of kind 'race'). */
let send: (id: string, place: number) => void = () => {};
let city: () => City | null = () => null;

/** How to send the counter's business, who you are and the city (game.ts). */
export const setRaceSend = (s: (id: string, place: number) => void, id: () => number, c: () => City): void => { send = s; me = id; city = c; loops = streetLoops(c(), UNIVERSE.id); };
export const setRace = (r: RaceView | null, b: BestLaps): void => { race = r; board = b; };
export const currentRace = (): RaceView | null => race;
export const myId = (): number => me();

// What's picked at the counter (kept while the game's up).
const pick = { course: 0, laps: 1, field: -1, classId: undefined as string | undefined };

/** The counter's menu at circuit `place` (a service place). */
export function raceCounter(place: Place): MenuContent {
  const spec = SERVICES[place.spec], racing = spec.circuit?.racing, circuits = city()?.circuits ?? [];
  const site = circuits.findIndex((c) => c.lot === place.lot), courses = circuits[site]?.courses ?? [];
  if (!racing || site < 0) return { title: place.name, rows: [] };
  const rows: MenuRow[] = [];
  const on = race?.site === site ? race : null;
  if (race?.street) rows.push({ name: 'Street race in progress', sub: 'Wait for results to clear.', disabled: true });
  else if (on) {
    const entered = on.cars.some((c) => c.pid === me());
    const what = (on.raceClass ? classLabel(on.raceClass) + ' · ' : '') + `${courses[on.course]?.name ?? 'A race'}, ${on.laps} laps`;
    if (on.phase === 'open') {
      rows.push({ name: what, sub: `${on.host}'s race · ${on.cars.length} entered`, group: 'Taking entries', tickingSub: () => `${on.host}'s race · ${on.cars.length} entered · starts in ${Math.max(0, Math.ceil(currentRace()?.t ?? 0))} s` });
      rows.push(entered
        ? { name: 'Withdraw', sub: 'Take your name off the entry list', group: 'Taking entries', onClick: () => send('leave', place.id) }
        : { name: 'Enter', sub: 'Your car is checked at grid time. Loaners are free.', group: 'Taking entries', onClick: () => send('join', place.id) });
    } else if (on.phase === 'done') {
      rows.push({ name: what, sub: 'The next race opens after results clear.', group: 'Finished', disabled: true });
    } else rows.push({ name: what, sub: on.phase === 'grid' ? 'On the grid' : 'Racing now', group: 'Race on', disabled: true });
  } else {
    const nLaps = racing.laps.length, maxField = racing.field;
    if (pick.field < 0 || pick.field > maxField) pick.field = maxField;
    pick.laps = Math.min(pick.laps, nLaps - 1);
    pick.course = Math.min(pick.course, courses.length - 1);
    const c = courses[pick.course];
    const classes = racing.classes ?? [];
    const selected = classes.find((group) => group.id === pick.classId) ?? classes.find((group) => group.maxRating === undefined) ?? classes[0];
    rows.push(
      { name: 'Course', group: 'Start a race', value: { kind: 'select', text: c.name, longLabel: true, step: (d) => { pick.course = (pick.course + d + courses.length) % courses.length; } } },
    );
    if (selected) rows.push({
      name: 'Class', group: 'Start a race', sub: selected.maxRating === undefined ? 'Any rating' : 'Max rating ' + selected.maxRating,
      value: { kind: 'select', text: selected.name, step: (d) => {
        pick.classId = classes[(classes.indexOf(selected) + d + classes.length) % classes.length].id;
      } },
    });
    rows.push(
      { name: 'Laps', group: 'Start a race', value: { kind: 'select', text: String(racing.laps[pick.laps]), step: (d) => { pick.laps = (pick.laps + d + nLaps) % nLaps; } } },
      { name: 'Cars', sub: 'AI fills vacancies', group: 'Start a race', value: { kind: 'select', text: String(pick.field), step: (d) => { pick.field = ((pick.field - 1 + d + maxField) % maxField) + 1; } } },
      { name: 'Start the race', sub: `About ${distanceText(c.length * racing.laps[pick.laps])} · winner's purse $${Math.round(racing.prize * racing.laps[pick.laps] * racing.purse[0]).toLocaleString('en-US')}`,
        group: 'Start a race', onClick: () => send(`start:${pick.course}:${racing.laps[pick.laps]}:${pick.field}${selected ? ':' + selected.id : ''}`, place.id) },
    );
  }
  for (const c of courses) {
    const rowsOf = board[c.name] ?? [];
    if (!rowsOf.length) { rows.push({ name: 'No laps set yet', group: `Best laps: ${c.name}`, disabled: true }); continue; }
    rowsOf.forEach(([name, ms], i) => rows.push({ name: `${i + 1}. ${name}`, fixed: lapClock(ms), group: `Best laps: ${c.name}` }));
  }
  return { title: place.name, subtitle: racing.classes?.length ? 'Rating checked at the grid · Free loaners' : 'Race office', rows };
}
