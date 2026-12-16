// A character between the game's shape (CharacterSave) and the store's row: identity and money in
// columns, the rest in documents (characterDoc.ts: garage by model id, gear with unknown things kept
// aside). Both stores use these, so the checks on the memory store check the mapping too.
import type { CharacterProgress, CharacterSave } from '../../shared/packs';
import type { Fate } from '../../shared/hardcore';
import { garageDoc, readGarage, splitGear, type GarageDoc, type GearDoc } from './characterDoc';

export interface CharacterRow {
  id: string;
  universe: string;
  name: string;
  look: CharacterSave['look'];
  voice?: string;
  created: number;
  lastPlayed: number;
  played: number;
  days: number;
  cash: number;
  bank: number;
  xp: number;
  deaths: number;
  rules?: CharacterSave['rules'];
  /** Everything else the game keeps on a character (record, respect, story, where they last stood). */
  progress: Record<string, unknown>;
  garage: GarageDoc;
  gear: GearDoc;
}

const COLUMN_KEYS = new Set(['id', 'universe', 'name', 'look', 'voice', 'created', 'lastPlayed', 'played', 'days', 'cash', 'bank', 'xp', 'deaths',
  'rules', 'fate', 'garage', 'cover', 'mods', 'gear', 'games', 'crapsReceipt',
  'handoverReceipts']); // (a browser's from before the store: never kept)
const money = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));

/** The game's character as a row; `prev`'s documents give what's carried through (unknown ids). */
export function toRow(c: CharacterSave, prev?: Pick<CharacterRow, 'garage' | 'gear'> | null): CharacterRow {
  const progress: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(c)) if (!COLUMN_KEYS.has(k) && v !== undefined) progress[k] = v;
  const gear = splitGear(c.gear, c.id);
  // Set aside: what was before, anything the game no longer knows still in the last kept gear (the
  // game never got it, so it isn't in `c`), and any in `c` itself (a browser's claim).
  const held = [...(prev?.gear.held ?? []), ...(splitGear(prev?.gear.gear, c.id).held ?? []), ...(gear.held ?? [])];
  return {
    id: c.id, universe: c.universe, name: c.name, look: c.look, ...(c.voice ? { voice: c.voice } : {}),
    created: c.created, lastPlayed: c.lastPlayed, played: c.played ?? 0, days: c.days ?? 0,
    cash: money(c.cash), bank: money(c.bank), xp: Math.max(0, Number(c.xp) || 0), deaths: Math.max(0, Number(c.deaths) || 0),
    ...(c.rules ? { rules: c.rules } : {}),
    progress, garage: garageDoc(c, prev?.garage, c.id), gear: { ...(gear.gear ? { gear: gear.gear } : {}), ...(held.length ? { held } : {}) },
  };
}

/** A row as the game's character: only cars and things the game knows (the rest stay in the row's
 *  documents, carried through by toRow). */
export function fromRow(r: CharacterRow, fate?: Fate): CharacterSave {
  // (Not logged here: reading isn't keeping. toRow logs what it sets aside.)
  const g = readGarage(r.garage, '');
  const gear = splitGear(r.gear.gear, '').gear;
  return {
    ...(r.progress as Partial<CharacterSave>),
    id: r.id, universe: r.universe, name: r.name, look: r.look, ...(r.voice ? { voice: r.voice } : {}),
    created: r.created, lastPlayed: r.lastPlayed, played: r.played, days: r.days,
    cash: r.cash, bank: r.bank, xp: r.xp, deaths: r.deaths, ...(r.rules ? { rules: r.rules } : {}),
    garage: g.garage, cover: g.cover, mods: g.mods, ...(gear ? { gear } : {}),
    felonies: (r.progress.felonies as Record<string, number>) ?? {}, respect: (r.progress.respect as Record<string, number>) ?? {},
    ...(fate?.dead || fate?.jail || fate?.gone ? { fate } : {}),
  };
}

/** A room's progress onto the character it has (the server's copy): what a browser's mergeProgress
 *  does, without the browser's bookkeeping. */
export function withProgress(c: CharacterSave, p: CharacterProgress, now = Date.now(), played?: number): CharacterSave {
  const out: CharacterSave = { ...c, cash: p.cash, bank: p.bank, garage: p.garage, felonies: p.felonies, crimes: p.crimes ?? c.crimes, deaths: p.deaths,
    xp: p.xp ?? c.xp, skills: p.skills ?? c.skills, respect: p.respect, met: p.met ?? c.met, cover: p.cover ?? c.cover, gear: p.gear ?? c.gear,
    robots: p.robots ?? c.robots, mods: p.mods ?? c.mods, lastPlayed: now };
  if (p.courtNotice !== undefined) out.courtNotice = p.courtNotice;
  if (p.fineNotice !== undefined) out.fineNotice = p.fineNotice;
  if (p.tack !== undefined) out.tack = p.tack.map((t) => ({ ...t }));
  if (p.groom !== undefined) out.groom = p.groom;
  if (p.identity) out.identity = { changes: Math.max(c.identity?.changes ?? 0, p.identity.changes), namesAt: { ...c.identity?.namesAt, ...p.identity.namesAt } };
  if (p.last) out.last = p.last;
  // Play time only grows; a day it grows on counts among the days they've played (the server's date).
  if (played !== undefined && played > (c.played ?? 0)) {
    out.played = Math.round(played);
    const day = new Date(now).toISOString().slice(0, 10);
    if (c.lastDay !== day) { out.lastDay = day; out.days = (c.days ?? 0) + 1; }
  }
  return out;
}
