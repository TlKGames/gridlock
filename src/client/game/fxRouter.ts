// Routes server FX events to visual effects and sounds.
import { VEHICLES, WEAPONS } from '../../shared/packs';
import type { SwingTimes } from '../../shared/meleeSwing';
import { BOOM, FX } from '../../shared/protocol';
import type { Sound } from '../audio/sound';
import type { EntityStore } from '../net/entities';
import type { ChaseCamera } from '../render/camera';
import type { Effects } from '../render/effects';
import { eyeKick } from '../render/eyeKick';
import type { CombatFeel } from './combatFeel';
import { meleeHit } from './meleeHit';
import { moves as footMoves } from './moves';
import { righting } from './righting';
import { firstDischarge } from './shotFeedback';

/** Your own gun's jolt at eye level, per radian of its recoil's kick (render/eyeKick.ts strength). */
const EYE_JOLT = 8;

/** How peds' bodies answer melee (render/worldView.ts): an arm swinging, flinching from a blow
 *  landing from (x, y), a boot stamping. */
export interface MeleeMoves {
  swing(pid: number, times?: SwingTimes, side?: number, heavy?: boolean): void;
  flinch(pid: number, x: number, y: number, strength?: number, dur?: number): void; stomp(pid: number): void;
  /** A hit pause: the body holds its pose `s` seconds. */
  hold(pid: number, s: number): void;
}

type Muzzle = (pid: number) => { x: number; y: number; z: number } | null;

/** Each swinger's whoosh, waiting for the blow to come through (a heavy one puts its own back). */
const whooshes = new Map<number, ReturnType<typeof setTimeout>>();
function whoosh(pid: number, inMs: number, voice: string, store: EntityStore, sound: Sound): void {
  clearTimeout(whooshes.get(pid));
  whooshes.set(pid, setTimeout(() => {
    whooshes.delete(pid);
    const ent = store.all.get(pid);
    if (ent) sound.play(voice, ent.x, ent.y);
  }, inMs));
}

/** A shot's tracer and flash: from the shooter's gun as it's drawn, when we can see it; else from
 *  where the server fired it (its muzzle, at the height it gives). */
export function drawShot(e: number[], fx: Effects, muzzle: Muzzle): void {
  const [, x0, y0, x1, y1, wi, hit, by, end, start] = e;
  const m = by ? muzzle(by) : null;
  fx.shot(m?.x ?? x0, m?.y ?? y0, x1, y1, wi, hit, m?.z, end, start);
}

/** `moves`: the bodies' melee animations; `myPid`: your own ped, whose blows landing (and blows
 *  landing on you) shake the camera. `later`: someone else's shot, to draw when the world's drawn
 *  at the moment they fired it (game/shotLag.ts); without it, drawn now. */
export function routeFx(events: number[][], fx: Effects, sound: Sound, store: EntityStore, cam: ChaseCamera, moves: MeleeMoves | null = null, myPid = 0,
  muzzle: Muzzle = () => null, feel: CombatFeel | null = null, later: ((e: number[]) => void) | null = null): void {
  feel?.events(events);
  const discharged = new Set<number>();
  for (const e of events) {
    switch (e[0]) {
      case FX.Shot: {
        const [, x0, y0, x1, y1, wi, , by] = e;
        if (later && by && by !== myPid) later(e);
        else drawShot(e, fx, muzzle);
        const first = firstDischarge(e, discharged);
        if (first && WEAPONS[wi]) sound.play(WEAPONS[wi].sound, x0, y0);
        // Your own shot kicks the view back against it, harder the heavier the gun (a rocket most).
        // At eye level a gun's climb is your view's own (game/ownRecoil.ts): this is only the jolt
        // over it, by the gun's kick (shared/sim/recoil.ts); a launcher's the old shove.
        const w = WEAPONS[wi];
        if (first && by && by === myPid && w) {
          const k = Math.min(0.9, 0.12 + (w.projectile ? 40 : w.damage * (w.pellets ?? 1)) / 110);
          cam.kick(x1 - x0, y1 - y0, k);
          eyeKick.kick(w.recoil ? Math.min(1, w.recoil.kick * EYE_JOLT) : k / 0.45); // render/eyeKick.ts
        }
        break;
      }
      case FX.Boom: {
        const [, x, y, r, kind] = e;
        fx.explosion(x, y, r, e[5] ?? 0);
        // Shake by blast size and distance from the camera: point-blank rockets hit hard,
        // a car going up across the block is a rumble, molotovs barely register.
        const d = Math.hypot(x - cam.x, y - cam.y);
        cam.addShake(Math.min(1, r / 8) * Math.max(0, 1 - d / 140) * 0.9);
        eyeKick.blast(x, y, r);
        // A big one close by: its fireball hangs a moment.
        if (r > 3 && d < 45) fx.slowBeat(0.6);
        // How it sounds goes by its kind (protocol BOOM), never its size: water's only FX.Splash.
        sound.blast(kind ?? BOOM.blast, x, y);
        // Right by you, your ears ring: everything dull a moment, longer the closer.
        const near = Math.hypot(x - sound.listenerX, y - sound.listenerY);
        if (r > 3 && near < r * 1.5) sound.stun(1 + 2 * (1 - near / (r * 1.5)));
        break;
      }
      case FX.Blowout: {
        // A tire going: a burst of rubber smoke and the bang, felt if you're right there.
        const [, x, y, , cooked] = e;
        fx.puffs.burst(x, y, !!cooked);
        cam.addShake(0.25 * Math.max(0, 1 - Math.hypot(x - cam.x, y - cam.y) / 30));
        sound.blowout(x, y);
        break;
      }
      case FX.Blood: fx.blood(e[1], e[2]); break;
      case FX.SnowThrow: moves?.swing(e[3]); sound.play('throw', e[1], e[2]); break;
      case FX.SnowHit: fx.snowHit(e[1], e[2], e[3]); sound.play('snowHit', e[1], e[2]); break;
      case FX.Splash: fx.splash(e[1], e[2]); sound.play('splash', e[1], e[2]); break;
      case FX.Spark: fx.spark(e[1], e[2]); sound.play('crash', e[1], e[2]); break;
      case FX.Rain: fx.rain(e[1], e[2], e[3], e[4] / 100, e[5], e[6]); break;
      // Someone heaving a knocked-over robot back onto its wheels (game/righting.ts).
      case FX.Lift: righting.start(e[1], e[2], e[3] / 1000); break;
      // A jump, climb, vault, hood slide or drop (game/moves.ts; your own's predicted already).
      case FX.Move: footMoves.start(e[1], e.slice(2)); break;
      case FX.Hit: {
        // A blow landing (game/meleeHit.ts): a thud, a flash, a flinch, a hit pause.
        const [, by, on, wi, finisher, react = 0, heavy = 0] = e;
        const victim = store.all.get(on);
        if (!victim) break;
        meleeHit(victim, store.all.get(by), by, on, wi, !!finisher, react, !!heavy, fx, sound, cam, moves, myPid);
        break;
      }
      case FX.Stomp: {
        // The boot coming down: its thud, a puff off the ground, and a jolt for you if it's yours.
        const [, by, on] = e;
        const victim = store.all.get(on);
        if (!victim) break;
        sound.play('stomp', victim.x, victim.y);
        fx.impact(victim.x, victim.y, 0.35);
        moves?.stomp(by);
        if (on === myPid) cam.addShake(0.45);
        else if (by === myPid) { cam.addShake(0.28); eyeKick.shake(0.3); }
        break;
      }
      case FX.Swing: {
        // A melee swing (server combat/melee.ts): wound up, through, recovered from, by the server's
        // timeline; its whoosh as it comes through (a heavy one's, when it grows into one, then).
        const [, pid, wi, heavy, windUp, active, recovery, side] = e;
        if (!store.all.get(pid)) break;
        moves?.swing(pid, { windUp: windUp / 1000, active: active / 1000, recovery: recovery / 1000 }, side, !!heavy);
        whoosh(pid, windUp, WEAPONS[wi]?.sound === 'slash' ? 'slash' : 'swing', store, sound);
        break;
      }
      case FX.Throw: {
        const ent = store.all.get(e[1]), weapon = WEAPONS[e[2]];
        if (!weapon || !ent && e.length < 7) break;
        const x = e[3] ?? ent!.x, y = e[4] ?? ent!.y;
        if (weapon.kind === 'projectile') {
          sound.play(weapon.sound, x, y);
          if (e[1] === myPid) { cam.kick(Math.cos(e[6] ?? 0), Math.sin(e[6] ?? 0), .5); eyeKick.kick(.8); }
        } else { moves?.swing(e[1]); sound.play('throw', x, y); }
        break;
      }
      case FX.Horn: {
        const ent = store.all.get(e[1]);
        if (ent) { const voice = VEHICLES[ent.data[2]]?.horn; if (voice) sound.play(voice, ent.x, ent.y); }
        break;
      }
    }
  }
}
