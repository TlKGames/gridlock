// The parks' skating rinks at work (world/rinks.ts lays them out; packs RINK): at the hut's window,
// skates rented for the visit or bought to keep (the item, with you for good like anything bought);
// in skates on a rink's surface, on foot, you skate (sim/skate.ts through movement.ts), on ice in
// the rink's ice months and on a roller court the rest of the year. Each tick everyone's `skating`
// is set: players' here, the rink's own skaters' in rinkSkaters.ts. A rented pair's given back once
// you've left its rink well behind.
import { dateOf } from '../../../shared/calendar';
import { dist } from '../../../shared/math';
import { itemIndex, RINK } from '../../../shared/packs';
import { ROOF_MIN } from '../../../shared/sim/roofWalk';
import { rinkAt, rinks } from '../../../shared/world/rinks';
import type { Player } from '../entities';
import { carried, everything, isGun, stowItem } from '../items/gear';
import type { World } from '../world';
import { RinkHockey } from './hockey';
import { RinkSkaters } from './rinkSkaters';

/** At the hut's window: this near it (m). A rented pair goes back once you're this far from its rink. */
const AT_WINDOW = 3, KEEP = 60;

/** This month the rinks are ice (else roller courts). */
export const rinkIced = (w: World): boolean => RINK.ice.includes(dateOf(w.calendarDay, w.gameMinutes, w.calendar).month);

/** A pair of your own in what you carry. */
export function ownsSkates(pl: Player): boolean {
  const i = itemIndex(RINK.skates);
  // (A player made up by a headless check may carry no gear at all.)
  if (i < 0 || !pl.gear) return false;
  for (const { t } of everything(pl.gear)) if (!isGun(t) && t.i === i) return true;
  return false;
}

/** Skates on: a pair rented, or your own. */
export const skatesOn = (w: World, pl: Player): boolean => RINK.on && ((!!pl.hockey && pl.hockey.phase !== 'queue') || pl.rinkRental !== undefined || ownsSkates(pl));

export type RinkOp = { op: string; rink: number; aim?: number };

export class Rinks {
  readonly hockey: RinkHockey;
  readonly skaters: RinkSkaters;

  constructor(private w: World) { this.hockey = new RinkHockey(w); this.skaters = new RinkSkaters(w); }

  /** Each tick, before anyone moves. */
  update(): void {
    const w = this.w;
    if (!RINK.on || !rinks(w.city).length) return;
    const ice = rinkIced(w) ? 1 : 2;
    this.hockey.update(ice === 1);
    for (const pl of w.players.values()) {
      const p = w.peds.get(pl.pid);
      // A rented pair, given back once you've left its rink behind (or died).
      if (pl.rinkRental !== undefined) {
        const r = rinks(w.city)[pl.rinkRental];
        if (!p || p.dead || !r || dist(p.body.x, p.body.y, r.x, r.y) > KEEP) {
          pl.rinkRental = undefined;
          if (p && !p.dead) w.notify('info', 'You handed the rented skates back.', pl);
        }
      }
      if (!p) continue;
      const on = !p.vehicle && !p.dead && !p.sitAt && p.body.alt <= ROOF_MIN && skatesOn(w, pl) && !!rinkAt(w.city, p.body.x, p.body.y);
      p.skating = on ? ice : 0;
    }
    this.skaters.update(ice, this.hockey);
  }

  /** At a hut's window: rent a pair, buy one to keep, or give a rented pair back. */
  handle(pl: Player, msg: RinkOp): void {
    const w = this.w, say = (t: string, kind: 'warn' | 'money' | 'info' = 'warn') => w.notify(kind, t, pl);
    if (!Number.isInteger(msg.rink)) return;
    if (msg.op === 'leave' && pl.hockey?.rink === msg.rink) { this.hockey.leave(pl); return; }
    if (msg.op === 'pass' || msg.op === 'shoot') {
      if (typeof msg.aim === 'number') this.hockey.play(pl, msg.rink, msg.op === 'shoot', msg.aim);
      return;
    }
    const r = rinks(w.city)[Number(msg.rink)], p = w.peds.get(pl.pid);
    if (!RINK.on || !r || !p || p.dead || p.vehicle) return;
    if (dist(p.body.x, p.body.y, r.window.x, r.window.y) > AT_WINDOW) { say('Walk up to the skate hut first.'); return; }
    if (msg.op === 'join') {
      if (!rinkIced(w) || p.body.alt > ROOF_MIN || p.sitAt) return;
      this.hockey.join(pl, r);
      return;
    }
    if (msg.op === 'return') {
      if (pl.rinkRental === undefined) return;
      pl.rinkRental = undefined;
      say('You handed the rented skates back.', 'info');
      return;
    }
    if (msg.op === 'rent') {
      if (skatesOn(w, pl)) { say(ownsSkates(pl) ? 'You have your own skates.' : 'You already have skates on.'); return; }
      if (!this.pay(pl, RINK.rent)) { say('Not enough money.'); return; }
      pl.rinkRental = r.id;
      say(`Skates rented · -$${RINK.rent}`, 'money');
      return;
    }
    if (msg.op === 'buy') {
      const i = itemIndex(RINK.skates);
      if (i < 0) return;
      if (ownsSkates(pl)) { say('You have your own skates.'); return; }
      if (pl.cash + pl.bank < RINK.buy) { say('Not enough money.'); return; }
      if (!stowItem(carried(pl.gear), i, 1, { bought: true, gear: pl.gear })) { say('No room on you.'); return; }
      this.pay(pl, RINK.buy);
      // Your own pair on: the rented one goes back.
      pl.rinkRental = undefined;
      say(`Skates of your own · -$${RINK.buy}`, 'money');
    }
  }

  /** Out of your cash, then the bank. False: not enough. */
  private pay(pl: Player, price: number): boolean {
    if (pl.cash + pl.bank < price) return false;
    const fromCash = Math.min(pl.cash, price);
    pl.cash -= fromCash;
    pl.bank -= price - fromCash;
    return true;
  }
}
