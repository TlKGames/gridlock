// How residents feel about the players (PLAN M1): hurt someone and they remember you; kill someone
// and their family does. Anyone who hates you reacts when they next see you: the bold come at you,
// the rest run. It's kept on the census with what happened (Resident.history), so it's the same
// person with the same grudge every time you meet them, and inspection says why.
// Life and death go deeper: whoever got someone up off the ground (systems/revive.ts) they owe their
// life, and whoever killed them (if they were got up again) they never forgive (Resident.savedBy,
// killedBy). They say so when they see you, and on their card.
import type { Ped, Player, TaskName } from './entities';
import type { Census, Resident } from './census';
import { relation, relatives } from './kinship';
import { setTask } from './ai/tasks';
import type { World } from './world';
import { dist } from '../../shared/math';

/** At or below this they hate you. */
export const HATE = -50;
/** How far they spot you (m), and how long before the same person reacts again (s). */
const SEE = 22, RECALL_S = 45;
/** What someone can be doing and still drop it when they see you. */
const IDLE = new Set<TaskName>(['wander', 'stand', 'chat', 'none']);
/** How many things a resident remembers. */
const MEMORY = 6;
/** Someone who owes you their life comes over to say so this close (m), at most this often (s). */
const GREET = 10, GREET_S = 150;
/** How much their family warms to whoever saved them. */
const KIN_THANKS = 30;

/** What someone says to a player, by why: just got up by them, or seeing again the one who saved
 *  them or the one who killed them (the room puts it to systems/meet.ts). */
export type Bond = 'thanks' | 'saved' | 'killer';

const add = (list: string[] | undefined, key: string): string[] => (list?.includes(key) ? list : [...(list ?? []), key]);
export const savedBy = (r: Resident, key: string): boolean => !!r.savedBy?.includes(key);
export const killedBy = (r: Resident, key: string): boolean => !!r.killedBy?.includes(key);

const hash = (n: number) => (Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d) >>> 0) % 1000 / 1000;

export function feel(r: Resident, key: string, delta: number): number {
  const f = (r.feelings ??= {});
  return (f[key] = Math.max(-100, Math.min(100, (f[key] ?? 0) + delta)));
}

export function remember(r: Resident, note: string, day: number): void {
  (r.history ??= []).push(`Day ${day + 1}: ${note}`);
  if (r.history.length > MEMORY) r.history.shift();
}

/** How they feel about a player, in words (inspection, their card), or undefined if they don't know
 *  them; and whether they owe you their life, or you took it. */
export function feelingWords(r: Resident, key: string | undefined): string | undefined {
  const f = key ? r.feelings?.[key] : undefined;
  const words = !f ? [] : [f <= HATE ? 'Hates you' : f < 0 ? 'Wary of you' : f >= 50 ? 'Likes you' : 'Friendly'];
  if (key && savedBy(r, key)) words.push('You saved their life');
  if (key && killedBy(r, key)) words.push('You killed them once');
  return words.length ? words.join(' · ') : undefined;
}

export class Feelings {
  private reacted = new Map<number, number>();
  /** When each one who owes a player their life may next come over to them ("ped/profile key"). */
  private greeted = new Map<string, number>();
  private next = 0;
  /** Has them say their piece to the player (wired by the room: systems/meet.ts bondLine). */
  speak: (pl: Player, o: Ped, why: Bond) => void = () => {};

  constructor(private w: World, private census: Census) {}

  /** A player hurt a resident (a fresh hit). */
  hurt(victim: Ped, attacker: Ped): void {
    const r = victim.resident, pl = attacker.player;
    if (!r || !pl || r.deceased) return;
    if (victim.duty === 'nightCorner') this.w.nightWork?.hurt(victim, attacker);
    const before = r.feelings?.[pl.ownerKey] ?? 0;
    if (feel(r, pl.ownerKey, -35) <= HATE && before > HATE) remember(r, `attacked by ${pl.name}`, this.w.gameDay);
  }

  /** A player killed a resident: their family won't forget, nor will they, if they're got up again. */
  killed(victim: Ped, killer: Ped | null): void {
    const r = victim.resident, pl = killer?.player;
    if (!r || !pl || killer === victim) return;
    const day = this.w.gameDay, name = r.identity?.name ?? 'a resident';
    remember(r, `killed by ${pl.name}`, day);
    r.killedBy = add(r.killedBy, pl.ownerKey);
    feel(r, pl.ownerKey, -100);
    for (const { r: kin } of relatives(this.census, r)) {
      if (kin.deceased) continue;
      feel(kin, pl.ownerKey, -100);
      remember(kin, `${relation(this.census, kin, r) ?? 'relative'} ${name} was killed by ${pl.name}`, day);
    }
  }

  /** Someone got up off the ground (systems/revive.ts reviveNpc). By a player, a resident owes them
   *  their life, whatever came before (even if it was that player who killed them), and their family
   *  warms to them; they say thank you there and then. */
  revived(body: Ped, by: Ped): void {
    const r = body.resident, pl = by.player;
    if (!r || !pl) return;
    const day = this.w.gameDay, name = r.identity?.name ?? 'a resident', key = pl.ownerKey;
    (r.feelings ??= {})[key] = 100;
    r.savedBy = add(r.savedBy, key);
    remember(r, `saved by ${pl.name}`, day);
    for (const { r: kin } of relatives(this.census, r)) {
      if (kin.deceased) continue;
      feel(kin, key, KIN_THANKS);
      remember(kin, `${relation(this.census, kin, r) ?? 'relative'} ${name} was saved by ${pl.name}`, day);
    }
    this.greeted.set(`${body.id}/${key}`, this.w.time + GREET_S);
    this.speak(pl, body, 'thanks');
  }

  /** About once a second: anyone near a player they hate, who can see them, reacts; anyone who owes
   *  them their life and is close comes over to say so. */
  update(): void {
    const w = this.w;
    if (w.time < this.next) return;
    this.next = w.time + 1;
    if (this.reacted.size > 400) for (const [id, t] of this.reacted) if (t < w.time || !w.peds.has(id)) this.reacted.delete(id);
    if (this.greeted.size > 400) for (const [k, t] of this.greeted) if (t < w.time) this.greeted.delete(k);
    for (const pl of w.players.values()) {
      const me = w.peds.get(pl.pid);
      if (!me || me.dead) continue;
      const pos = w.pedPos(me);
      w.pedsNear(pos.x, pos.y, SEE, (p) => {
        const r = p.resident, f = r?.feelings?.[pl.ownerKey] ?? 0;
        if (!r || p.dead || p.player || !p.ai || !IDLE.has(p.ai.task) || (this.reacted.get(p.id) ?? -1) > w.time) return;
        const grateful = f > HATE && savedBy(r, pl.ownerKey), seen = `${p.id}/${pl.ownerKey}`;
        if (grateful ? dist(p.body.x, p.body.y, pos.x, pos.y) > GREET || (this.greeted.get(seen) ?? -1) > w.time : f > HATE) return;
        if (w.statics.raycast(p.body.x, p.body.y, pos.x, pos.y, 1.2)) return;
        if (grateful) {
          this.greeted.set(seen, w.time + GREET_S);
          setTask(p, 'chat', me.id, 6);
          this.speak(pl, p, 'saved');
          return;
        }
        this.reacted.set(p.id, w.time + RECALL_S);
        // The bold come at you; the rest get away from you.
        if (p.spec.courage + hash(r.id) * 0.6 >= 0.6) setTask(p, 'attack', me.id);
        else setTask(p, 'flee', 0, pos.x, pos.y);
        const killer = killedBy(r, pl.ownerKey);
        if (killer) this.speak(pl, p, 'killer');
        const why = killer ? 'you killed them' : [...(r.history ?? [])].reverse().find(n => n.includes(pl.name))?.replace(/^Day \d+: /, '');
        w.notify('warn', `${r.identity?.name ?? 'Someone'} recognizes you${why ? ': ' + why : ''}`, pl);
      });
    }
  }
}
