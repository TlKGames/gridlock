// A visual bookmark, never a world save or a source of server settings. Written only after welcome,
// then refreshed from server snapshots/settings. Shared by boot, the splash and the title city.
import {cleanLandscape,type Landscape} from '../../shared/landscape';
import { calendarFor, dateOf, realMonth, SEASONS, shiftToMonth, type Season } from '../../shared/calendar';
import { RULES, UNIVERSE } from '../../shared/packs';
import type { S2C } from '../../shared/protocol';
import { UNIVERSE_INFO } from '../../universes';

export const LAST_WORLD_KEY = 'gridlock.lastWorld.v1';
const WRITE_EVERY_MS = 5000, AFTERNOON = 16 * 60 + 40;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export interface LastWorld {
  v: 1;
  universe: string;
  room: string;
  seed: number;
  landscape?: Landscape;
  cd: number;
  dpm: number;
  /** Welcome has no clock; the first snapshot fills it in. */
  minutes?: number;
  /** Cached for index.html's pre-paint script, before universe/calendar code has downloaded. */
  season: Season;
}
export type TitleWorld = LastWorld & { minutes: number };
const store = (): Store | null => { try { return localStorage; } catch { return null; } };
const knownUniverse = (id: unknown): id is string => UNIVERSE_INFO.some((u) => u.id === id);
const dayOK = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && Math.abs(n) <= 10_000_000;
const daysOK = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 31;
const clockOK = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n < 1440;

/** Keep the small pre-paint validator in index.html in step with this shape (tested together). */
export function readLastWorld(storage = store()): LastWorld | null {
  try {
    const x = JSON.parse(storage?.getItem(LAST_WORLD_KEY) ?? 'null') as Partial<LastWorld> | null;
    if (!x || x.v !== 1 || !knownUniverse(x.universe) || typeof x.room !== 'string' || !/^[A-Z]{4}$/.test(x.room)
      || !Number.isSafeInteger(x.seed) || !dayOK(x.cd) || !daysOK(x.dpm)
      || (x.minutes !== undefined && !clockOK(x.minutes)) || !SEASONS.includes(x.season as Season)) return null;
    return { v: 1, universe: x.universe, room: x.room, seed: x.seed!, cd: x.cd, dpm: x.dpm,
       ...(x.landscape ? {landscape:cleanLandscape(x.landscape)} : {}), minutes: x.minutes, season: x.season! };
  } catch { return null; }
}

/** An explicit universe URL wins; otherwise reopen the last played universe, not always Bayhaven. */
export function titleUniverse(search: string, last = readLastWorld()): string {
  const asked = new URLSearchParams(search).get('u');
  return knownUniverse(asked) ? asked : last?.universe ?? UNIVERSE_INFO[0].id;
}

/** Call after installing the universe, before importing/rendering the menu. No stored data means
 *  the original real-month/afternoon opening. Never interpret another universe's calendar offset. */
export function titleWorld(last = readLastWorld(), now = new Date()): TitleWorld {
  if (last?.universe === UNIVERSE.id) return { ...last, minutes: last.minutes ?? AFTERNOON,
    season: dateOf(last.cd, last.minutes ?? 0, calendarFor(last.dpm)).season };
  const spec = calendarFor(), cd = shiftToMonth(0, realMonth(now), spec);
  return { v: 1, universe: UNIVERSE.id, room: '', seed: RULES.citySeed, cd, dpm: spec.daysPerMonth,
    minutes: AFTERNOON, season: dateOf(cd, AFTERNOON, spec).season };
}

/** One recorder per connection, including guests. A failed join cannot change the last world.
 *  Clock-only changes are batched; date/length changes and lifecycle exits flush immediately. */
export class LastWorldRecorder {
  private joined?: { room: string; seed: number; landscape?:Landscape; dpm: number };
  private current: LastWorld | null = null;
  private dirty = false;
  private attempted = -Infinity;
  constructor(private storage = store(), private now = () => performance.now()) {}

  receive(m: S2C): void {
    if (m.t === 'welcome') {
      if (!/^[A-Z]{4}$/.test(m.room) || !Number.isSafeInteger(m.seed) || !daysOK(m.dpm)) return;
      this.joined = { room: m.room, seed: m.seed, ...(m.landscape ? {landscape:m.landscape} : {}), dpm: m.dpm };
      this.current = null;
      if (dayOK(m.cd)) this.capture(m.cd, undefined, true);
    } else if (this.joined && m.t === 's') {
      const cd = m.cd ?? m.gd;
      if (dayOK(cd) && clockOK(m.gt)) this.capture(cd, m.gt);
    } else if (this.joined && m.t === 'settings' && daysOK(m.settings.daysPerMonth)) {
      this.joined.dpm = m.settings.daysPerMonth;
      const cd = m.cd ?? this.current?.cd;
      if (dayOK(cd)) this.capture(cd, this.current?.minutes, true);
    }
  }

  private capture(cd: number, minutes?: number, force = false): void {
    const j = this.joined!, prev = this.current, spec = calendarFor(j.dpm);
    const season = dateOf(cd, minutes ?? 0, spec).season;
    force ||= !prev || prev.cd !== cd || prev.dpm !== j.dpm || (prev.minutes === undefined && minutes !== undefined);
    this.current = { v: 1, universe: UNIVERSE.id, ...j, cd, minutes, season };
    this.dirty = true;
    if (force || this.now() - this.attempted >= WRITE_EVERY_MS) this.flush();
  }

  /** Called on pagehide, visibilitychange, explicit exit and socket close; safe with blocked storage. */
  flush(): void {
    if (!this.dirty || !this.current) return;
    this.attempted = this.now();
    try {
      this.storage?.setItem(LAST_WORLD_KEY, JSON.stringify(this.current));
      if (this.storage) this.dirty = false;
    } catch { /* A visual bookmark must never interrupt play; retry at the next flush. */ }
  }
}
