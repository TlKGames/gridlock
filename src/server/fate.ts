// What hardcore rules (shared/hardcore.ts) have made of a character, as the store keeps it, the same
// for every room: the rules it was made with (once recorded, they can't be dropped), the memorial once
// One Life has ended it, and a jail sentence (served in a cell: game/systems/jail.ts). The lobby reads
// it before a join (db/types.ts JoinPass) and the room holds it on the player (`hard.kept`); every
// change here comes back as the record to keep, which the room hands to the store (Room.keepFate).
import { onRelease } from '../shared/hearing';
import { type Fate, GAME_DAY_MS, type HardRules, inside, lockedBy, type Memorial, rulesIn, type Sentence, sentenceDays } from '../shared/hardcore';
import { gateOf, nearestJail, pickCell } from './game/systems/jail';
import type { CharacterSave } from '../shared/packs';
import type { Player } from './game/entities';
import type { World } from './game/world';
import type { CharacterFate } from './db/types';

/** At the door: the character's rules (theirs as recorded, and any new ones they've brought, which
 *  are recorded now), what's become of them, and why they can't come in (dead). A prisoner comes in
 *  to their cell (`jail`); a sentence served while away is struck off, and they start at the gate
 *  of the jail they were held at (`release`). `keep`: the record as it now is, when it changed. */
export function admit(c: CharacterSave, stored: CharacterFate, now = Date.now()): { rules: HardRules; fate: Fate; kept: CharacterFate; keep?: CharacterFate; refuse?: string; release?: { x: number; y: number }; jail?: NonNullable<Fate['jail']> } {
  // Nothing kept for them yet (a character the store hasn't seen): the sentence on their card comes in
  // with them, cleaned by sanitizeCharacter, and is kept from now on.
  const fromCard = !stored.rules && !stored.jail && !stored.dead && !stored.gone && !!c.fate?.jail;
  const s: CharacterFate = fromCard ? { rules: c.rules, jail: c.fate!.jail } : stored;
  const rules = rulesIn(s.rules, c.rules ?? {});
  const changed = newRules(rules, s) || fromCard;
  if (lockedBy(s) === 'dead') return { rules, fate: { dead: s.dead }, kept: s, refuse: `${c.name} is dead. ${s.dead!.cause}.` };
  if (lockedBy(s) === 'gone') return { rules, fate: { gone: s.gone }, kept: s, refuse: `${c.name} checked out. They're done for good.` };
  if (s.jail && inside(s, now)) {
    const kept = changed ? { ...s, rules } : s;
    return { rules, fate: { jail: s.jail }, kept, jail: s.jail, ...(changed ? { keep: kept } : {}) };
  }
  const served = s.jail;
  const kept: CharacterFate = served || changed ? { ...s, jail: undefined, rules } : s;
  return { rules, fate: {}, kept, ...(served || changed ? { keep: kept } : {}), ...(served?.at ? { release: { x: served.at[0], y: served.at[1] } } : {}) };
}

const newRules = (rules: HardRules, s: CharacterFate) => !!rules.oneLife !== !!s.rules?.oneLife || !!rules.jailTime !== !!s.rules?.jailTime;

/** The record the room holds for a player (none for an unsaved one). */
const keptOf = (pl: Player): CharacterFate => pl.hard?.kept ?? {};

/** Sent down (Jail Time): the sentence, in a cell of the jail nearest where they were caught
 *  (game/systems/jail.ts), and the record to keep. Null if a bust here isn't time (no Jail Time, an
 *  unsaved player, or a town with nowhere to keep them). */
export function sendDown(w: World, pl: Player, now = Date.now()): { jail: NonNullable<Fate['jail']>; keep: CharacterFate } | null {
  if (!pl.character || (!rulesOf(w, pl).jailTime && !onRelease(pl.hearing))) return null;
  const p = w.peds.get(pl.pid), pos = p ? w.pedPos(p) : { x: 0, y: 0 };
  const stars = pl.hard?.caught ?? pl.wanted;
  const days = sentenceDays(stars, Object.values(pl.felonies).reduce((a, n) => a + n, 0));
  // A long sentence goes to the state prison; a short one to the nearest jail.
  const k = nearestJail(w, pos.x, pos.y, days);
  if (k < 0) return null;
  const jail: Sentence = { until: now + days * GAME_DAY_MS, days, at: gateOf(w.city.interiors[k]), jail: k, cell: pickCell(w, k, pl),
    charges: { ...(pl.hard?.charged ?? {}) }, stars: Math.floor(stars) };
  const s = keptOf(pl);
  return { jail, keep: { ...s, pursuitUntil: undefined, rules: rulesIn(s.rules, pl.hard?.rules ?? {}), jail } };
}

/** Checked out early (server/checkOut.ts): the sentence goes, and they're done for good. */
export const goneFor = (s: CharacterFate, now: number): CharacterFate => ({ ...s, jail: undefined, gone: { at: now } });

/** Time served (while they're in the game): struck off. Null when there was nothing to strike. */
export const strikeOff = (s: CharacterFate): CharacterFate | null => (s.jail ? { ...s, jail: undefined } : null);

/** The rules a player is under in this game: their character's and the host's. */
export const rulesOf = (w: World, pl: Player): HardRules => (pl.character ? rulesIn(pl.hard?.rules, w.settings) : {});

/** A One Life character's death, made final: their memorial, and the record to keep. Null if this
 *  death isn't the end of them (no One Life here, or an unsaved player), or it's already recorded. */
export function endLife(w: World, pl: Player, now = Date.now()): { memorial: Memorial; keep: CharacterFate } | null {
  if (!pl.character || !rulesOf(w, pl).oneLife || keptOf(pl).dead) return null;
  const h = pl.hard;
  const lived = (h?.played ?? 0) * 1000 + (now - (h?.joined ?? now));
  const m: Memorial = {
    at: now, cause: h?.diedOf?.cause ?? 'Wasted',
    days: Math.max(1, Math.ceil(lived / GAME_DAY_MS)),
    cash: h?.diedOf?.cash ?? pl.cash, felonies: { ...pl.felonies },
  };
  const s = keptOf(pl);
  return { memorial: m, keep: { ...s, rules: rulesIn(s.rules, h?.rules ?? {}), dead: m } };
}
