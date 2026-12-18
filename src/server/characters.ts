// Characters live in the players' browsers (local storage) and come along when they join. The
// server only checks what it's handed is sane before playing it, and sends progress back.
import { CALLERS, type CharacterLast, type CharacterProgress, type CharacterSave, CRIMES, cleanLook, cleanName, FRIENDS, GANGS, MENTOR_REMINDER_DISMISSED, PALETTE, RULES, STORY, UNIVERSE, VEHICLES } from '../shared/packs';
import { xpFor } from '../shared/levels';
import { CAR_SKILLS, MAX_PRACTICE } from './game/vehicleLocks';
import { BAR_SKILLS, SKILL_MAX, skillXpFor } from '../shared/games/barSkill';
import { MAP_H, MAP_W } from '../shared/world/cityTypes';
import { limit } from '../shared/world/frontier';
import { cleanRules, cleanSentence, hasRules } from '../shared/hardcore';
import type { Player } from './game/entities';
import { loadGear, saveGear } from './game/items/gearSave';
import { loadCover } from './game/systems/insurance';
import { MAX_GARAGE_CARS } from '../shared/cover';
import type { CarCover, RobotRecord } from '../shared/packs/characters';
import { tackSpec } from '../shared/tack';
import { cleanGarageMods } from '../shared/garage';

const MAX_CASH = 1_000_000_000;
const sentenceOf = (fate: unknown) => cleanSentence((fate as { jail?: unknown } | undefined)?.jail);
const MAX_CARS = MAX_GARAGE_CARS;

const int = (v: unknown, lo: number, hi: number, dflt = 0): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
};

/** Counts keyed by known ids only, each clamped. */
function tally(raw: unknown, keys: readonly string[], lo: number, hi: number): Record<string, number> {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Record<string, number> = {};
  for (const k of keys) if (src[k] !== undefined) out[k] = int(src[k], lo, hi);
  return out;
}

function cleanIdentity(raw: unknown): Pick<CharacterSave, 'identity'> {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as { changes?: unknown; namesAt?: Record<string, unknown> };
  const changes = int(input.changes, 0, Number.MAX_SAFE_INTEGER);
  const namesAt: Record<string, string> = {};
  for (const m of STORY) {
    if (!m.rememberName) continue;
    const rawName = input.namesAt?.[m.id];
    const name = typeof rawName === 'string' ? cleanName(rawName) : '';
    if (name) namesAt[m.id] = name;
  }
  return changes || Object.keys(namesAt).length ? { identity: { changes, namesAt } } : {};
}

/** A character from a browser, made safe to play; null if it isn't a character at all. */
export function sanitizeCharacter(raw: unknown): CharacterSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const c = raw as Record<string, unknown>;
  const name = cleanName(c.name);
  const id = String(c.id ?? '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!name || !id || c.universe !== UNIVERSE.id) return null; // another universe's character
  // Unknown vehicle types are dropped, not clamped (clamping would hand out a real car).
  const garage = (Array.isArray(c.garage) ? c.garage : []).map(Number)
    .filter((v) => Number.isInteger(v) && v >= 0 && v < VEHICLES.length && VEHICLES[v].movement !== 'plane').slice(0, MAX_CARS);
  return {
    ...cleanIdentity(c.identity),
    ...(typeof c.originalName === 'string' && cleanName(c.originalName) ? { originalName: cleanName(c.originalName) } : {}),
    id, universe: UNIVERSE.id, name, look: cleanLook(c.look),
    created: int(c.created, 0, 8.64e15), lastPlayed: int(c.lastPlayed, 0, 8.64e15),
    cash: int(c.cash, 0, MAX_CASH), bank: int(c.bank, 0, MAX_CASH), garage,
    // Saves from before stats were kept counted every crime as a felony: those were stats, and
    // the record starts clean (only busts go on it now).
    ...(c.crimes === undefined
      ? { felonies: {}, crimes: tally(c.felonies, Object.keys(CRIMES), 0, 1_000_000) }
      : { felonies: tally(c.felonies, Object.keys(CRIMES), 0, 1_000_000), crimes: tally(c.crimes, Object.keys(CRIMES), 0, 1_000_000) }),
    deaths: int(c.deaths, 0, 1_000_000),
    xp: int(c.xp, 0, xpFor(RULES.maxLevel)),
    skills: { ...tally(c.skills, BAR_SKILLS, 0, skillXpFor(SKILL_MAX)), ...tally(c.skills, CAR_SKILLS, 0, MAX_PRACTICE) },
    respect: tally(c.respect, GANGS, -100, 100),
    met: (Array.isArray(c.met) ? c.met : []).map(String).filter((id) => CALLERS.some((k) => k.id === id) || id === MENTOR_REMINDER_DISMISSED || cardContact(id)),
    // None saved (browsers didn't keep gear before 2026-12-03): the room's copy is used (room.ts join).
    ...(c.gear !== undefined ? { gear: saveGear(loadGear(c.gear)) } : {}),
    cover: loadCover(c.cover as CarCover | undefined, garage),
    // What the garage's done to the cars they still have (one entry a car).
    ...(c.mods !== undefined ? { mods: cleanGarageMods(c.mods, garage.map((vi) => VEHICLES[vi].id)) } : {}),
    ...(Array.isArray(c.tack) ? { tack: cleanTack(c.tack) } : {}),
    ...(c.groom === true ? { groom: true } : {}),
    ...(c.robots && typeof c.robots === 'object' ? { robots: cleanRobots(c.robots as Record<string, unknown>) } : {}),
    ...(cleanLast(c.last) ? { last: cleanLast(c.last)! } : {}),
    ...(hasRules(cleanRules(c.rules)) ? { rules: cleanRules(c.rules) } : {}),
    // A Jail Time sentence the browser kept: used only by a server that has lost its own (server/fate.ts).
    ...(sentenceOf(c.fate) ? { fate: { jail: sentenceOf(c.fate)! } } : {}),
    // Time played (seconds): how many days a One Life character lived (server/fate.ts).
    ...(c.played !== undefined ? { played: int(c.played, 0, 1e10) } : {}),
  };
}

/** Card-game contacts kept with `met` (systems/cardInvites.ts): friends met (and fallen out with),
 *  gangs' games you're invited to or known at. */
function cardContact(id: string): boolean {
  const [kind, who] = id.split(':');
  if (kind === 'friend' || kind === 'sore') return FRIENDS.some((f) => f.id === who);
  if (kind === 'game' || kind === 'invite') return GANGS.includes(who);
  if (kind === 'story') return STORY.some((m) => m.id === who); // story missions passed (game/story)
  // When one was passed, in game minutes (a later one's `gap` counts from it).
  if (kind === 'storyAt') return STORY.some((m) => m.id === who) && /^\d{1,9}$/.test(id.split(':')[2] ?? '');
  return isDancerContact(id);
}

/** A dancer's number (game/systems/dancerNumbers.ts): `dancer:<resident id>:<her first name>`. */
export const isDancerContact = (id: string): boolean => /^dancer:\d+:[^:]{1,40}$/.test(id);

/** A saved robot record (systems/roverTrouble.ts): counts, no more. */
const cleanRobots = (r: Record<string, unknown>): RobotRecord =>
  ({ wrecked: int(r.wrecked, 0, 1_000_000), robbed: int(r.robbed, 0, 1_000_000), tipped: int(r.tipped, 0, 1_000_000),
    ...(r.unit === 'helped' || r.unit === 'hurt' ? { unit: r.unit } : {}) });

/** A saved last spot: a real room code, a point in the city, a real vehicle type and paint. */
function cleanLast(raw: unknown): CharacterLast | null {
  if (!raw || typeof raw !== 'object') return null;
  const l = raw as Record<string, unknown>;
  const room = String(l.room ?? '');
  const x = Number(l.x), y = Number(l.y), angle = Number(l.angle);
  if (!/^[A-Z]{4}$/.test(room) || ![x, y, angle].every(Number.isFinite)) return null;
  // The room validates the actual highway against its own map in resumeSpot.
  if (x < -limit || y < -limit || x > MAP_W + limit || y > MAP_H + limit) return null;
  const v = l.vehicle as { type?: unknown; color?: unknown; vin?: unknown } | undefined;
  const type = Number(v?.type), color = Number(v?.color);
  const vehicle = v && Number.isInteger(type) && type >= 0 && type < VEHICLES.length
    ? { type, ...(typeof v.vin === 'string' && /^[a-f0-9-]{36}$/.test(v.vin) ? { vin: v.vin } : {}), color: Number.isInteger(color) && color >= 0 && color < PALETTE.length ? color : 0 } : undefined;
  return { room, x, y, angle, ...(vehicle ? { vehicle } : {}) };
}

/** A character's new name, with what it changes (the player's own edit: accountRoutes.ts): story
 *  missions that knew the old name keep it, and the first name they had is remembered. A case-only
 *  change is just the name. Null when it isn't a name. */
export function nameChange(c: Pick<CharacterSave, 'name' | 'originalName' | 'identity' | 'met'>, raw: unknown): Pick<CharacterSave, 'name' | 'identity' | 'originalName'> | null {
  const name = cleanName(raw);
  if (!name) return null;
  if (name.toLowerCase() === c.name.toLowerCase()) return { name };
  const identity = { changes: (c.identity?.changes ?? 0) + 1, namesAt: { ...c.identity?.namesAt } };
  for (const m of STORY) if (m.rememberName && c.met?.includes(`story:${m.id}`)) identity.namesAt[m.id] ??= c.name;
  return { name, identity, originalName: c.originalName ?? c.name };
}

/** What the player's browser should save now. */
export const progressOf = (pl: Player): CharacterProgress =>
  ({ ...(pl.character?.identity ? { identity: pl.character.identity } : {}), cash: pl.cash, bank: pl.bank, garage: [...pl.garage], felonies: { ...pl.felonies }, crimes: { ...pl.crimes }, deaths: pl.deaths, xp: pl.xp, skills: { ...pl.skills }, respect: { ...pl.respect }, met: [...pl.met], gear: saveGear(pl.jailed?.custody ?? pl.gear), cover: pl.cover, // (a prisoner's, held at the desk)
    tack: [...(pl.tackRoom ?? [])], ...(pl.groomKit ? { groom: true } : {}), ...(pl.robots ? { robots: { ...pl.robots } } : {}),
    ...(pl.mods ? { mods: pl.mods.map((e) => ({ ...e })) } : {}) });

/** Saved spare tack: known pieces in colors they come in, no more than a tack room holds. */
function cleanTack(raw: unknown[]): { id: string; colour: number }[] {
  return raw.map((t) => t as { id?: unknown; colour?: unknown })
    .map((t) => ({ id: String(t?.id ?? ''), colour: int(t?.colour, 0, 15) }))
    .filter((t) => { const spec = tackSpec(t.id); return !!spec && t.colour < Math.max(1, spec.colours?.length ?? 0); })
    .slice(0, 40);
}
