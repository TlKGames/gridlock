// Walk up to anyone and talk (PLAN O "walk up and talk to anyone"): someone with no lines of their
// own (systems/faceTalk.ts handles those) still stops, faces you and answers your hello, and you see
// who they are: a small card over them with their name and title, how they feel about you and what
// they're up to. What they say is the universe's (packs/chatter.ts); which line is picked here, from
// how they feel about you and what they're doing.
import { CHATTER, type Mood, YOU } from '../../../shared/packs';
import type { Behaviour } from '../../../shared/packs/types';
import type { MeetCard, S2C } from '../../../shared/protocol';
import { activeJob, onShift } from '../census';
import type { Ped, Player, TaskName } from '../entities';
import { type Bond, feel, feelingWords, HATE, killedBy, savedBy } from '../feelings';
import { idleLife, residentTitle } from '../professions';
import { setTask } from '../ai/tasks';
import { talk } from '../missions/talk';
import type { World } from '../world';

/** How long someone stands talking with you (s), unless you walk off. */
const CHAT_S = 9;
/** Free to stop and talk: they turn to you and stay a while. */
const FREE = new Set<TaskName>(['wander', 'stand', 'chat', 'none']);
/** Frightened or fighting: they don't stop for a chat. */
const PANIC = new Set<TaskName>(['flee', 'cower', 'surrender', 'attack', 'pursue']);
/** How much walking up on someone wanted, or with a gun out, sets them against you (wary, not hate). */
const SCARE = 15;

/** What someone who's nobody's resident is doing all day, when their behavior says it (engine
 *  verbs, not pack nouns). */
const BEHAVIOUR_STATE: Partial<Record<Behaviour, string>> = {
  police: 'On duty', military: 'On duty', medic: 'On duty', firefighter: 'On duty', guard: 'On duty',
  vagrant: 'Homeless', dealer: 'Working the street', streetwalker: 'Working the street',
};

const IDLE_LIFE = { child: 'Too young to work', retired: 'Retired', unemployed: 'Out of work' } as const;

/** Who they've talked with: a resident remembers it on the census, anyone else while they're about. */
const metList = (o: Ped): string[] => (o.resident ? (o.resident.met ??= []) : (o.metBy ??= []));
export const hasMet = (o: Ped, key: string): boolean => (o.resident?.met ?? o.metBy ?? []).includes(key);

/** A player has talked with them: from now on they're someone they know. Frightened by it (you're
 *  wanted, or have a gun out), a resident's wary of you too. */
export function know(o: Ped, key: string, scared = false): void {
  const met = metList(o);
  if (!met.includes(key)) met.push(key);
  if (scared && o.resident && (o.resident.feelings?.[key] ?? 0) > -SCARE) feel(o.resident, key, -SCARE);
}

/** How someone feels about a player, in the steps lines are picked by. */
export function moodOf(o: Ped, key: string): Mood {
  const r = o.resident, f = r?.feelings?.[key];
  if (r && (f ?? 0) <= HATE && killedBy(r, key)) return 'killer';
  if (r && (f ?? 0) > HATE && savedBy(r, key)) return 'saved';
  if (!f) return hasMet(o, key) ? 'known' : 'stranger';
  return f <= HATE ? 'hates' : f < 0 ? 'wary' : f >= 50 ? 'likes' : 'friendly';
}

/** What they're up to, in a word or two: on duty, on shift, off work, out of work, homeless. */
export function stateOf(w: World, o: Ped): string {
  // A resident's census life says it (a postal worker's 'guard' behavior just keeps them at a post).
  const r = o.resident;
  if (o.duty === 'nightCorner') return o.vehicle ? 'Out on a call' : 'Working the night shift';
  if (o.outside) return (o.commute?.lot ?? 0) < 0 ? 'Heading home' : o.arrivedAt !== undefined ? 'On shift' : 'Heading to work';
  if (!r) return BEHAVIOUR_STATE[o.spec.behaviour] ?? '';
  const job = activeJob(r, w.gameMinutes);
  if (job) return onShift(job, w.gameMinutes, false) ? 'On shift' : 'Off work';
  return IDLE_LIFE[idleLife(r)];
}

export function cardOf(w: World, o: Ped, key: string): MeetCard {
  const name = o.npcName ?? o.spec.name;
  // Nobody's resident: what kind of person they are, unless that's just a passer-by or a bum.
  const plain = o.spec.behaviour === 'civilian' || o.spec.behaviour === 'vagrant';
  const title = o.outside ? residentTitle(o.outside) + ' · from ' + o.outside.origin : o.resident ? residentTitle(o.resident) ?? '' : o.npcName && !plain ? o.spec.name : '';
  const feeling = (o.resident && feelingWords(o.resident, key)) ?? (hasMet(o, key) ? 'Knows you' : "Doesn't know you");
  return [name, title, feeling, stateOf(w, o)];
}

/** A line with their first name and yours put in. */
const fill = (line: string, o: Ped, pl: Player) =>
  line.replaceAll('{first}', (o.npcName ?? o.spec.name).split(' ')[0]).replaceAll('{you}', pl.name);

/** Someone speaks up to a player unasked (game/feelings.ts): thanks for getting them up, or seeing
 *  again whoever saved them or killed them. Their card and the line, as if you'd said hello. */
export function bondLine(w: World, pl: Player, o: Ped, why: Bond): void {
  const lines = why === 'thanks' ? CHATTER.thanks : CHATTER.greet[why];
  const says = lines.length ? fill(w.rng.pick(lines), o, pl) : '';
  pl.send({ t: 'meet', ped: o.id, card: cardOf(w, o, pl.ownerKey), says } satisfies S2C);
  know(o, pl.ownerKey);
}

/** The player talks to someone with nothing scripted to say. `scared`: they're wanted or have a gun
 *  out. Sends the card and the answer. */
export function meet(w: World, pl: Player, p: Ped, o: Ped, scared: boolean): string {
  const task = o.ai!.task;
  let lines: string[];
  if (scared || PANIC.has(task)) {
    lines = CHATTER.scared;
    if (scared && FREE.has(task)) setTask(o, 'flee', 0, p.body.x, p.body.y);
  } else if (!FREE.has(task)) {
    lines = CHATTER.busy;
  } else {
    const mood = moodOf(o, pl.ownerKey);
    // (A universe with nothing for someone you know but feel nothing about: their friendly lines.)
    lines = mood === 'known' && !CHATTER.greet.known.length ? CHATTER.greet.friendly : CHATTER.greet[mood];
    // Someone kept at a spot (a clerk, a guard) turns to you for the chat but doesn't leave it.
    if (o.ai!.post) { o.aim = Math.atan2(p.body.y - o.body.y, p.body.x - o.body.x); o.ai!.heed = { id: p.id, until: w.time + CHAT_S }; }
    else setTask(o, 'chat', p.id, CHAT_S);
    talk(w, pl, 'face', [[YOU, 'greet']], o.id);
  }
  const intro = !scared && o.ai!.task === 'chat' && o.resident?.arrived && moodOf(o, pl.ownerKey) === 'stranger';
  const says = intro ? `Hi, I'm ${(o.npcName ?? o.spec.name).split(' ')[0]}. I moved here on ${o.resident!.arrived}.`
    : lines.length ? fill(w.rng.pick(lines), o, pl) : '';
  pl.send({ t: 'meet', ped: o.id, card: cardOf(w, o, pl.ownerKey), says } satisfies S2C);
  know(o, pl.ownerKey, scared);
  return says;
}
