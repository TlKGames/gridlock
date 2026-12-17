// Player characters: how many a player may keep and what their look can be made of. Colors come
// from the installed universe; body types, cuts and clothes from the wardrobe (wardrobe.ts). A
// look stores indices into those lists, so changing a color there restyles everyone using it.
import { gaitKey, type GaitKey } from './gaits';
import type { LookPart, Universe } from './types';
import { BODY_TYPES, BOTTOMS, CHAINS, EYEWEAR, FACIAL_HAIR, HATS, HEIGHTS, SHOE_STYLES, TOPS, WATCHES } from './wardrobe';

export type { LookPart };

export const MAX_CHARACTERS = 5;

/** Everything a look is made of, in the order the builder offers them. */
export const LOOK_KEYS = ['body', 'height', 'skin', 'hairStyle', 'hair', 'beard', 'top', 'topColor', 'bottom', 'bottomColor',
  'shoes', 'shoesColor', 'hat', 'hatColor', 'eyewear', 'chain', 'watch'] as const;
export type LookKey = typeof LOOK_KEYS[number];
/** The parts that are a color (their choices are hex), not a style (a name). */
export const COLOUR_KEYS = new Set<LookKey>(['skin', 'hair', 'topColor', 'bottomColor', 'shoesColor', 'hatColor']);

/** Choices per look part (filled by installUniverse): colors as hex, styles by name. */
export const CHARACTER_LOOKS = {} as Record<LookKey, string[]>;

/** Indices into CHARACTER_LOOKS, one per part. */
export type CharLook = Record<LookKey, number> & { gait?: GaitKey };

export const DEFAULT_LOOK: CharLook = Object.fromEntries(LOOK_KEYS.map((k) => [k, 0])) as Record<LookKey, number>;

/** Parts the creator's random names are rolled from (kept short: names cap at 16 characters). */
export const NAME_PARTS: Universe['nameParts'] = { first: [], last: [], male: [], female: [] };

export type Gender = 'male' | 'female';

export function generateName(random: () => number, gender?: Gender): string {
  const first = gender ? NAME_PARTS[gender] : NAME_PARTS.first;
  const family = NAME_PARTS.last[Math.floor(random() * NAME_PARTS.last.length)];
  const choices = first.filter(given => given.length + 1 + family.length <= 16);
  return choices[Math.floor(random() * choices.length)] + ' ' + family;
}

export function installLooks(u: Universe): void {
  const names = (list: { name: string }[]) => list.map((x) => x.name);
  Object.assign(CHARACTER_LOOKS, {
    body: names(BODY_TYPES), height: names(HEIGHTS), skin: u.looks.skin, hairStyle: u.looks.hairStyle, hair: u.looks.hair,
    beard: names(FACIAL_HAIR), top: names(TOPS), topColor: u.looks.top, bottom: names(BOTTOMS), bottomColor: u.looks.bottom,
    shoes: names(SHOE_STYLES), shoesColor: u.pedColors.shoes, hat: names(HATS), hatColor: u.looks.hat.filter(Boolean),
    eyewear: names(EYEWEAR), chain: names(CHAINS), watch: names(WATCHES),
  } satisfies Record<LookKey, string[]>);
  const d = u.defaultLook;
  Object.assign(DEFAULT_LOOK, { body: 1, height: 1, skin: d.skin, hair: d.hair, hairStyle: d.hairStyle, topColor: d.top, bottomColor: d.bottom,
    hat: 0, hatColor: Math.max(0, d.hat - 1), top: 0, bottom: 0, shoes: 0 });
  Object.assign(NAME_PARTS, u.nameParts);
}

/** Clamps untrusted look data to valid palette indices. */
export function cleanLook(raw: unknown): CharLook {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_LOOK };
  for (const k of LOOK_KEYS) {
    const v = Number(src[k]);
    if (Number.isInteger(v) && v >= 0 && v < CHARACTER_LOOKS[k].length) out[k] = v;
  }
  // Missing on older saves. Keep the legacy palette shape until a style is selected.
  if (src.gait !== undefined) out.gait = gaitKey(src.gait);
  return out;
}

/** Character names: letters, digits, space, - . _ ; 2–16 characters. Empty string if invalid. */
export function cleanName(raw: unknown): string {
  const n = String(raw ?? '').replace(/[^\w \-.]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return n.length >= 2 ? n : '';
}

/** Where a character was when they last played: they pick up there, in that vehicle. */
export interface CharacterLast {
  room: string;              // room code, for "Continue"
  x: number; y: number; angle: number;
  vehicle?: { type: number; color: number; vin?: string };
}

/** What playing changes on a character; the server sends it back for the browser to save. */
export interface CharacterProgress {
  /** Display only. Only the issuing room can assess or settle cases. */
  courtNotice?: string | null;
  fineNotice?: { room: string; due: number } | null;
  /** Name history belongs to this character across rooms. A story keeps the name it knew
   *  when completed, if the character subsequently changes it. */
  identity?: { changes: number; namesAt: Record<string, string> };
  /** Reference to the server-side wallet at the current craps table. */
  crapsReceipt?: string;
  cash: number;
  /** Money in the bank: safe from death and arrest; shops draw on it once cash runs out. */
  bank: number;
  garage: number[];          // vehicle type indexes
  /** The record: crime kind → times charged (only crimes you were busted for). */
  felonies: Record<string, number>;
  /** Stats: crime kind → times committed, caught or not (people killed, cars stolen...). */
  crimes?: Record<string, number>;
  deaths: number;
  /** Experience: the level it makes is shared/levels.ts levelOf. */
  xp?: number;
  /** Practice earned at bar games and vehicle skills. */
  skills?: Record<string, number>;
  respect: Record<string, number>;
  /** Callers (packs/calls.ts) who've introduced themselves: their first call isn't repeated. */
  met?: string[];
  /** What they carry: equip slots and grids (server game/items/gear.ts, docs/INVENTORY.md). */
  gear?: SavedGear;
  /** Car insurance (server systems/insurance.ts): the insured cars, and open claims. */
  cover?: CarCover;
  /** What the tuning garage's done to their cars (packs/garageTypes.ts), one entry a car. */
  mods?: import('./garageTypes').CarModsOf[];
  /** Spare horse tack, owned for good (shared/tack.ts Fitted: TACK id and color), and whether
   *  they've a grooming kit (server systems/tack.ts). */
  tack?: { id: string; colour: number }[];
  groom?: boolean;
  /** What they've done to the sidewalk robots (server systems/roverTrouble.ts). */
  robots?: RobotRecord;
  last?: CharacterLast;
}

/** A character's record with the sidewalk robots: how many they've wrecked (their kill count),
 *  robbed and knocked over, and what they did when they found the awake one stuck (helped it up,
 *  or hurt it). */
export interface RobotRecord { wrecked: number; robbed: number; tipped: number; unit?: 'helped' | 'hurt' }

/** A thing in an inventory as saved: an item (`i`, its pack id; how many, a key's car, a worn
 *  container's grids) or a gun (`g`; its ammo and clip). `b`: it was bought (kept through death). */
/** `p`: a gun's fitted parts, by item id. */
export interface SavedThing { catchId?: string; catchLb?: number; i?: string; g?: string; n?: number; vin?: string; b?: 1; ammo?: number; clip?: number; p?: string[]; in?: SavedPlaced[][] }
/** A thing where it lies in a grid: [column, row, 1 turned on its side, the thing]. */
export type SavedPlaced = [number, number, 0 | 1, SavedThing];
/** Equip slots by name, and the pockets' grids. */
export interface SavedGear { slots?: Record<string, SavedThing>; pockets?: SavedPlaced[][] }

/** Car insurance: vehicle type indexes insured (one per insured car), and claims for destroyed ones:
 *  [vehicle type, excess still to pay, when the replacement is ready (epoch ms; 0: not claimed yet)]. */
export interface CarCover { insured: number[]; claims: [number, number, number][] }

/** A character as the player's browser keeps it (local storage); brought along to every game. */
export interface CharacterSave extends CharacterProgress {
  id: string;
  /** The universe (pack set and city) the character lives in: UNIVERSE.id. Characters from another
   *  universe aren't listed or let into this one's rooms. */
  universe: string;
  name: string;
  /** Name used to migrate holdings in rooms saved before ownership had character IDs. */
  originalName?: string;
  look: CharLook;
  /** Their voice on the phone (packs/calls.ts PLAYER_VOICES); older characters have none yet. */
  voice?: string;
  created: number;
  lastPlayed: number;
  /** Time spent in games (seconds, while the game's on screen), the days they've played on, and the
   *  last of those (a local YYYY-MM-DD): lobby/characterStore.ts addPlayTime. */
  played?: number;
  days?: number;
  lastDay?: string;
  /** Hardcore rules picked when they were made, and what's come of them (shared/hardcore.ts). */
  rules?: import('../hardcore').HardRules;
  fate?: import('../hardcore').Fate;
  /** The games they've played in, last played first (lobby/characterStore.ts noteGame); kept in the
   *  browser, not sent to the server. */
  games?: PlayedGame[];
  /** Browser only: a character from before accounts whose name someone else claimed first; it waits
   *  in the browser until the player picks a new name (client lobby/serverCharacters.ts). */
  claim?: 'name';
}

/** A game a character has played in: its code, the name its host gave it, its mode, and when they
 *  first and last played in it (epoch ms). `private`: it was private when they were last in it, so
 *  Continue reopens it private (otherwise it comes back public). */
export interface PlayedGame { code: string; name: string; mode: string; first: number; at: number; private?: boolean }
