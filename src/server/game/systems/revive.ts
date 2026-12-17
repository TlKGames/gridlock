// Down, not out. A player killed (not drowned: combat/damage.ts killPed) lies down for
// RULES.revive.window seconds before WASTED. While down nothing can hurt them (they're dead to the
// world: damagePed, the AI and the police leave a body be) and nothing is lost yet. Another player,
// crewed or not, standing over them with the action key held for RULES.revive.hold seconds gets them
// up with RULES.revive.hp of their health and everything they had; the helper gets nothing for it.
// A medic already working a scene gets them up too (ai/tasks.ts), for the hospital fee. The window
// running out, giving up, or leaving the game is WASTED: the cash and found gear fall, the death is
// counted, the job is over, and the respawn countdown runs (systems/players.ts). Under One Life only
// WASTED ends the life (server/fate.ts).
// Anyone else killed lies where they fell until the body's taken away (systems/population.ts), and
// while nobody's got them up yet (needsMedic) a player can, the same way, or a medic (ai/tasks.ts):
// reviveNpc for both. A resident remembers who saved them (feelings.ts, through World.onRevived).
import { solidHit } from '../combat/shotObstacles';
import { RULES } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import { aPed, deathDrops, WASTED_S } from '../combat/damage';
import { needsMedic, reachable } from '../ai/medicalScene';
import { OUTCOME } from '../../../shared/combatEvents';
import { attackReport, reportOutcome, flushReport } from '../combat/reports';
import { setTask } from '../ai/tasks';
import type { Ped, Player } from '../entities';
import type { World } from '../world';

/** A hit this recent (s) breaks off getting someone up. */
const HIT_BREAKS = 0.25;

/** WASTED: what a death costs, then the respawn countdown. */
export function wasted(w: World, pl: Player, p: Ped): void {
  if (!p.dead || p.outcomeFinalized) return; // repeated finalization never awards feedback or credit twice
  p.outcomeFinalized = true;
  const by = pl.downBy ?? null;
  pl.down = 0;
  pl.downBy = undefined;
  reachable(p);
  deathDrops(w, p);
  pl.deaths++;
  pl.respawnT = WASTED_S;
  w.notify('kill', `${pl.name} got wasted`);
  w.onWasted(pl);
  // The kill goes to whoever put them down last (frags, the round's score, a job's target): once a life.
  w.onKill(by, p);
  // Credit follows the same player after an attacker respawned; do not address a vanished ped.
  const report = attackReport(w, by?.player?.pid ?? by?.id ?? 0); reportOutcome(report, p, OUTCOME.eliminated); flushReport(w, report);
}

/** Up again where they lay, with what they had (`fee`: a medic's doing, paid as at the hospital). */
export function getUp(w: World, pl: Player, p: Ped, fee: boolean): void {
  pl.down = 0;
  pl.downBy = undefined;
  reachable(p); // a medic who couldn't get to them before tries again next time
  pl.mode = Mode.Foot;
  pl.respawnT = 0;
  p.dead = false;
  p.deadT = 0;
  p.hp = p.spec.hp * RULES.revive.hp;
  p.lastHitT = w.time; // their health creeps back from now (systems/players.ts)
  if (fee) pl.cash = Math.max(0, pl.cash - RULES.hospitalFee);
}

/** Someone else lying dead who can still be got up (a player's down instead: Player.down). */
export const revivable = (p: Ped): boolean => !p.player && needsMedic(p);

/** Up again where they lay (`by`: the player or medic who got them up), half themselves, and back
 *  to their day. */
export function reviveNpc(w: World, body: Ped, by: Ped): void {
  body.dead = false;
  body.deadT = 0;
  if (body.resident) { delete body.resident.deceased; w.services?.pool?.refresh(body.resident); }
  body.hp = body.spec.hp * RULES.revive.hp;
  body.revived = true;
  body.lastHitT = w.time;
  if (body.ai) { body.ai.block = -1; setTask(body, body.ai.post ? 'stand' : 'wander'); }
  w.onRevived(body, by);
}

/** The nearest one down within reach of a ped, a player or anyone else (on its floor: floors are
 *  apart on the map). */
export function downedNear(w: World, p: Ped): Ped | null {
  let best: Ped | null = null, bd = RULES.revive.reach;
  const near = (q: Ped) => {
    if (q === p) return;
    const dx = q.body.x - p.body.x, dy = q.body.y - p.body.y;
    if (Math.hypot(dx, dy) > bd) return;
    const foot = w.statics.groundAt(p.body.x, p.body.y) + p.body.alt;
    const dz = w.statics.groundAt(q.body.x, q.body.y) + q.body.alt - foot;
    const d = Math.hypot(dx, dy, dz);
    // Reach from the helper's hands to the casualty's torso.
    if (d <= bd && solidHit(w, p.body.x, p.body.y, foot + 1, dx, dy, dz - 0.7) === null) {
      bd = d; best = q;
    }
  };
  for (const o of w.players.values()) {
    const q = o.down ? w.peds.get(o.pid) : undefined;
    if (q) near(q);
  }
  w.pedsNear(p.body.x, p.body.y, bd, (q) => { if (revivable(q)) near(q); });
  return best;
}

/** A downed player's clock (each tick, while they're down): true while they're still down. Holding
 *  the action key RULES.revive.giveUp seconds gives up (WASTED now); letting go starts it over, so a
 *  tap, or a key still being mashed from the fight, throws nothing away. */
export function downTick(w: World, pl: Player, p: Ped, dt: number): boolean {
  if (!pl.down) { pl.givingUp = undefined; return false; }
  pl.givingUp = pl.actHeld ? (pl.givingUp ?? 0) + dt : undefined;
  pl.down -= dt;
  if (pl.down <= 0 || (pl.givingUp ?? 0) >= RULES.revive.giveUp) { pl.givingUp = undefined; wasted(w, pl, p); }
  return true;
}

/** A player on their feet with the action key held over someone down: getting them up. Letting go,
 *  moving off, getting in a car or taking a hit starts it over. */
export function helpUp(w: World, pl: Player, p: Ped, dt: number): void {
  const t = pl.actHeld && !p.dead && !p.vehicle && w.time - p.lastHitT > HIT_BREAKS ? downedNear(w, p) : null;
  if (!t) { pl.reviving = undefined; return; }
  if (pl.reviving?.pid !== t.id) pl.reviving = { pid: t.id, t: 0 };
  pl.reviving.t += dt;
  if (pl.reviving.t < RULES.revive.hold) return;
  pl.reviving = undefined;
  const them = t.player;
  if (them) {
    getUp(w, them, t, false);
    w.notify('info', `${pl.name} got you up`, them);
    w.notify('info', `You got ${them.name} up`, pl);
    return;
  }
  reviveNpc(w, t, p);
  w.notify('info', `You got ${t.npcName ?? aPed(t.spec)} back on their feet`, pl);
}

/** Giving up (the downed player's choice): WASTED now. */
export function giveUp(w: World, pl: Player): void {
  const p = w.peds.get(pl.pid);
  if (pl.down && p) wasted(w, pl, p);
}
