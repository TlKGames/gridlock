import {cleanLandscape,defaultLandscape,type Landscape} from './landscape';
// A game's rules: chosen by whoever starts it (front/screens/games.ts) and changed by its host from
// the menu's Online page (hud/menuOnline.ts); the lobby lets only the host's through (server
// lobby.ts) and the room keeps them with its save. One entry per setting: add one here and the
// menus list it; the rule it governs reads `world.settings`.

import { DEFAULT_REGION, isRegion, type Region } from './regions';
import { calendarFor, cleanDays } from './calendar';

export interface RoomSettings {
  /** Zero uses the actual number of days in each calendar month. */
  daysPerMonth: number;
  region: Region;
  landscape: Landscape;
  /** Players can hurt each other (shots, blows, blasts, fire, running them down). */
  friendlyFire: boolean;
  /** The camera views players may use (at least one is always on; client game/viewChoice.ts). */
  viewTop: boolean;
  viewFirst: boolean;
  viewChase: boolean;
  /** Hardcore rules for everyone in the game, on top of each character's own (shared/hardcore.ts). */
  oneLife: boolean;
  jailTime: boolean;
  /** Permit release on bail while awaiting a hearing or serving a legacy sentence. */
  bail: boolean;
  /** Other players show on the compass bar (off for hide-and-seek; client hud/compassMarks.ts). */
  compassPlayers: boolean;
}

export interface SettingSpec { key: Exclude<keyof RoomSettings, 'daysPerMonth' | 'region' | 'landscape'>; label: string; on: string; off: string; about: string; default: boolean }

const views = ['viewTop', 'viewFirst', 'viewChase'] as const;
export function lastView(settings: RoomSettings, key: SettingSpec['key']): boolean {
  return views.some(view => key === view && settings[view]) && views.every(view => view === key || !settings[view]);
}

export const SETTINGS: SettingSpec[] = [
  { key: 'friendlyFire', label: 'Friendly fire', on: 'On', off: 'Off', default: true,
    about: 'On: players can hurt and kill each other. Off: nothing a player does harms another player.' },
  { key: 'viewTop', label: 'Top-down view', on: 'On', off: 'Off', default: true,
    about: 'Players may use the top-down camera.' },
  { key: 'viewFirst', label: 'First-person view', on: 'On', off: 'Off', default: true,
    about: 'Players may look out of their own eyes.' },
  { key: 'viewChase', label: 'Third-person view', on: 'On', off: 'Off', default: true,
    about: 'Players may use the camera behind them (the default view). At least one view stays allowed.' },
  { key: 'oneLife', label: 'One Life', on: 'Everyone', off: 'Their choice', default: false,
    about: 'Everyone: a death in this game is the end of that character, whatever rules they were made with. Their choice: only characters made with One Life.' },
  { key: 'jailTime', label: 'Jail Time', on: 'Everyone', off: 'Their choice', default: false,
    about: 'Everyone sends all arrested characters to jail. Their choice limits jail to characters created with Jail Time.' },
  { key: 'bail', label: 'Bail', on: 'Allowed', off: 'No bail', default: true,
    about: 'Prisoners can post bail from the bank. Other players can pay by phone or at a bail bonds office. With bail off, use the charge sheet to attend court in custody.' },
  { key: 'compassPlayers', label: 'Players on the compass', on: 'Shown', off: 'Hidden', default: true,
    about: 'Shown: everyone sees the other players on their compass. Hidden: nobody does, for hide-and-seek.' },
];

export const defaultSettings = (): RoomSettings =>
  ({ ...Object.fromEntries(SETTINGS.map((s) => [s.key, s.default])), landscape:defaultLandscape(), region: DEFAULT_REGION, daysPerMonth: calendarFor().daysPerMonth } as RoomSettings);

/** `raw`'s valid values over `base` (anything else, from a save or a client, is ignored). */
export function cleanSettings(raw: unknown, base: RoomSettings = defaultSettings()): RoomSettings {
  const out = { ...base };
  if (!raw || typeof raw !== 'object') return out;
  out.landscape=cleanLandscape((raw as Partial<RoomSettings>).landscape,base.landscape);
  const region=(raw as Partial<RoomSettings>).region;
  if(isRegion(region)) out.region=region;
  out.daysPerMonth = cleanDays((raw as Partial<RoomSettings>).daysPerMonth) ?? base.daysPerMonth;
  for (const s of SETTINGS) {
    const v = (raw as Record<string, unknown>)[s.key];
    if (typeof v === 'boolean') out[s.key] = v;
  }
  // Some view must be left: switching off the last one leaves third person on.
  if (!out.viewTop && !out.viewFirst && !out.viewChase) out.viewChase = true;
  return out;
}

/** The longest name a game can have. */
export const GAME_NAME_MAX = 24;

/** A game's name as its host typed it: plain letters and digits (a character name's: packs
 *  characters.ts cleanName, so no look-alike letters in the public list), spaces and plain
 *  punctuation, trimmed; '' for none (it's then named for its host: gameName). Accented letters
 *  lose their accents ("Café" is "Cafe"); letters from other alphabets are dropped. */
export function cleanGameName(raw: unknown): string {
  return typeof raw === 'string'
    ? raw.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9 '&!?.,:#-]/g, '').replace(/\s+/g, ' ').trim().slice(0, GAME_NAME_MAX).trim()
    : '';
}

/** The name a game goes by: its own, or its host's. */
export const gameName = (name: string, host: string): string => name || (host ? `${host}'s game` : 'A game');
