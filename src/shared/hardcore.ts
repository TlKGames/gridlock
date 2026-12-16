// Hardcore rules (docs/PLAN.md, Game modes): One Life (a death is the end; the card stays as a
// memorial) and Jail Time (a bust is a sentence in game days, the character locked until it's
// served). A character picks them when they're made and keeps them; a game's host can make either
// one the rule for everyone in it (roomSettings.ts). The server keeps each character's fate
// (server/fate.ts), so clearing a browser's storage doesn't bring the dead back or open the cell.
import { CHARACTER_LOOKS, type CharLook, COLOUR_KEYS, CRIMES, FELONIES, type LookKey, RULES, SERVICES } from './packs';

export interface HardRules {
  oneLife?: boolean;
  jailTime?: boolean;
}

/** How a One Life character's story ended: what their card shows from then on. */
export interface Memorial {
  /** When they died (epoch ms) and how. */
  at: number;
  cause: string;
  /** Days they lived (game days played on), cash on hand at the end, and their record. */
  days: number;
  cash: number;
  felonies: Record<string, number>;
}

/** What has happened to a character that a game can't undo: dead, or serving time until `until`. */
export interface Fate {
  dead?: Memorial;
  /** Inside until `until` (epoch ms), `days` game days: in cell `cell` of the jail that's the city's
   *  interior `jail` (server game/systems/jail.ts), walking out of its gate at `at` when it's served.
   *  `charges`: the felonies this bust put on their record (crime kind: count), and `stars` the wanted
   *  level they were caught at: their charge sheet (client hud/chargeSheet.ts). */
  jail?: Sentence;
  /** Checked out early from a sentence (server/checkOut.ts), at `at` (epoch ms): the character's done
   *  for good and leaves nothing behind (its card's deleted, not kept as a memorial). */
  gone?: { at: number };
}

// Saved by the server only. cleanSentence intentionally ignores client-supplied puzzles.
export interface Breakout { mask: number; left: number; revision: number; retry?: number }

export interface Sentence {
  conduct?: import('./parole').Conduct;
  final?: boolean;
  remand?: string;
  breakout?: Breakout;
  until: number; days: number; at?: [number, number]; jail?: number; cell?: number;
  charges?: Record<string, number>; stars?: number;
}

/** The longest sentence (game days): sentenceDays' cap. */
export const MAX_SENTENCE = 14;

/** A sentence as a browser kept it (its saved character), made safe to act on: the server keeps its
 *  own copy (server/fate.ts) and uses this one only when it has lost that (a new deploy wipes the
 *  server's files). No longer than the longest sentence from now; null if it isn't one. */
export function cleanSentence(raw: unknown, now = Date.now()): Sentence | null {
  const j = (raw && typeof raw === 'object' ? raw : null) as Record<string, unknown> | null;
  const num = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
  const days = num(j?.days, 1, MAX_SENTENCE), until = num(j?.until, 0, now + MAX_SENTENCE * GAME_DAY_MS);
  if (!j || days === null || until === null) return null;
  const at = Array.isArray(j.at) && j.at.length === 2 ? j.at.map((v) => num(v, -1e5, 1e5)) : null;
  const jail = num(j.jail, 0, 1e5), cell = num(j.cell, 0, 1e3), stars = num(j.stars, 0, 10);
  const charges: Record<string, number> = {};
  const raw2 = (j.charges && typeof j.charges === 'object' ? j.charges : {}) as Record<string, unknown>;
  for (const { kind } of FELONIES) { const n = num(raw2[kind], 0, 1000); if (n) charges[kind] = Math.floor(n); }
  return {
    until, days: Math.floor(days),
    ...(at && at[0] !== null && at[1] !== null ? { at: [at[0], at[1]] as [number, number] } : {}),
    ...(jail !== null ? { jail: Math.floor(jail) } : {}), ...(cell !== null ? { cell: Math.floor(cell) } : {}),
    charges, ...(stars !== null ? { stars: Math.floor(stars) } : {}),
  };
}

/** Bail on a sentence (RULES.bail), to the nearest $50; null where there's no bail. */
export function bailFor(s: Sentence): number | null {
  const b = RULES.bail;
  if (!b || s.final) return null;
  let sum = b.base + b.perDay * s.days;
  for (const [k, n] of Object.entries(s.charges ?? {})) {
    const c = CRIMES[k as keyof typeof CRIMES];
    if (c) sum += n * (c.bail ?? c.heat * b.perHeat);
  }
  return Math.round(sum / 50) * 50;
}

/** What a bondsman takes to post `bail` (kept: it doesn't come back). */
export const bondFor = (bail: number): number => Math.ceil(bail * (RULES.bail?.bond ?? 0.1));

/** A charge sheet's lines, in record order: "Assault ×2". */
export const chargeLines = (charges: Record<string, number> | undefined): { label: string; n: number }[] =>
  FELONIES.filter((f) => (charges?.[f.kind] ?? 0) > 0).map((f) => ({ label: f.label, n: charges![f.kind] }));

/** A Jail Time sentence in game days: a day, a day more for each wanted star they were caught at,
 *  and one for every three felonies on their record (this bust's included); two weeks at most. */
export const sentenceDays = (wanted: number, felonies: number): number =>
  Math.min(MAX_SENTENCE, 1 + Math.max(0, Math.floor(wanted)) + Math.floor(Math.max(0, felonies) / 3));

export const HARD_RULES: { key: keyof HardRules; label: string; about: string }[] = [
  { key: 'oneLife', label: 'One Life',
    about: 'A death is the end. The character can\'t be played again; their card stays as a memorial.' },
  { key: 'jailTime', label: 'Jail Time',
    about: 'After arrest, play from your cell. Where there is a courthouse, answer your charges the next game day from jail or at the clerk after bail.' },
];

export const cleanRules = (raw: unknown): HardRules => {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return { ...(r.oneLife === true ? { oneLife: true } : {}), ...(r.jailTime === true ? { jailTime: true } : {}) };
};

/** The rules a character plays under in a game: their own, and any the host made everyone's. */
export const rulesIn = (own: HardRules | undefined, room: HardRules): HardRules => cleanRules({
  oneLife: own?.oneLife || room.oneLife, jailTime: own?.jailTime || room.jailTime,
});

export const hasRules = (r: HardRules | undefined): boolean => !!(r?.oneLife || r?.jailTime);
export const rulesLabel = (r: HardRules | undefined): string =>
  HARD_RULES.filter((h) => r?.[h.key]).map((h) => h.label).join(' · ');

/** Real time in a game day. */
export const GAME_DAY_MS = (24 * 60 / RULES.gameMinutesPerSecond) * 1000;

/** Why a character can't be played (dead for good, or checked out), or null: they can (a prisoner
 *  plays their time out in their cell). */
export const lockedBy = (fate: Fate | undefined): 'dead' | 'gone' | null => (fate?.dead ? 'dead' : fate?.gone ? 'gone' : null);

/** Still serving a sentence. */
export const inside = (fate: Fate | undefined, now = Date.now()): boolean => !!fate?.jail && fate.jail.until > now;

/** "Out Fri 11:54". */
export const outLine = (until: number): string =>
  `Out ${new Date(until).toLocaleString('en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}`;

/** A look in a jail's uniform (ServiceSpec.jail): its parts by name, its colors the palette's
 *  nearest; the body, face and hair their own. */
export function uniformLook(look: CharLook, uniform: Partial<Record<LookKey, string>> | undefined): CharLook {
  const out = { ...look };
  for (const [k, v] of Object.entries(uniform ?? {}) as [LookKey, string][]) {
    const list = CHARACTER_LOOKS[k];
    if (!list?.length || !v) continue;
    if (!COLOUR_KEYS.has(k)) { const i = list.indexOf(v); if (i >= 0) out[k] = i; continue; }
    let best = 0, bd = Infinity;
    list.forEach((c, i) => { const d = hexDist(c, v); if (d < bd) { bd = d; best = i; } });
    out[k] = best;
  }
  return out;
}

const rgb = (h: string) => { const n = parseInt(h.replace('#', ''), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hexDist = (a: string, b: string) => { const p = rgb(a), q = rgb(b); return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2; };

/** The uniform this universe's prisoners wear (its first place that keeps them). */
export const jailUniform = (): Partial<Record<LookKey, string>> | undefined => SERVICES.find((s) => s.jail)?.jail?.uniform;

/** "Died 4 Dec: killed by a cop". */
export const diedLine = (m: Memorial): string =>
  `Died ${new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}: ${m.cause.charAt(0).toLowerCase()}${m.cause.slice(1)}`;

/** What a One Life character leaves the next one made after them: nothing. No cash, no cars, no bought
 *  gear; the user's decision on 2026-12-04 ("Nothing carries over"), the one exception to bought gear
 *  being owned for good. Don't add an inheritance here. */
export const inheritance = (_fallen: Memorial): { cash?: number } => ({});
