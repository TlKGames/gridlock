// Bail on a Jail Time sentence (RULES.bail, shared/hardcore.ts bailFor; the host can turn it off:
// roomSettings `bail`). The prisoner posts their own from the charge sheet, out of the bank (there's
// nothing on them inside). Anyone else posts it at a bail bonds counter (VERBS `bail`: cash first,
// then the bank) or by phone (the bank). Full bail is refunded on appearance, or at the
// original release time for legacy sentences (`Refunds`, kept with the room's save); through a bondsman it costs
// RULES.bail.bond of it, kept. Either way the prisoner walks out as at the end of their time
// (room.ts release), told who paid.
import { bondFor } from '../../../shared/hardcore';
import { RULES, SERVICES } from '../../../shared/packs';
import type { Inmate } from '../../../shared/protocol';
import { verbOf } from '../../../shared/verbs';
import type { Player } from '../entities';
import type { World } from '../world';

/** Bail paid in full, owed back: [payer's owner key, dollars, when (epoch ms), the prisoner's name]. */
export type Refund = [key: string, amount: number, due: number, name: string];

/** How near a counter (m) you have to be to do business at it. */
const AT_COUNTER = 6;

/** Who in the game is doing time with bail on it (none when the game has bail off). */
export const inmates = (w: World): Inmate[] => (RULES.bail && w.settings.bail
  ? [...w.players.values()].flatMap((pl) => (pl.jailed?.bail ? [[pl.id, pl.name, pl.jailed.bail, pl.jailed.until, pl.hearing?.status === 'remand'] as Inmate] : []))
  : []);

/** `pl` is at the counter of bail bonds office `place`. */
function atCounter(w: World, pl: Player, place: number): boolean {
  const s = w.city.services.find((x) => x.id === place);
  const p = w.peds.get(pl.pid);
  if (!s || !p || !verbOf(SERVICES[s.spec]?.verb ?? '')?.bail) return false;
  const pos = w.pedPos(p), at = s.counter ?? s;
  return Math.hypot(at.x - pos.x, at.y - pos.y) < AT_COUNTER;
}

const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

/** `payer` posts bail for player `who`: what was paid, or why not. The money's taken here. */
export function postBail(w: World, payer: Player, who: number, bond: boolean, place?: number): { who: Player; paid: number; full: boolean } | string {
  if (!RULES.bail || !w.settings.bail) return 'There\'s no bail in this game.';
  const pl = w.players.get(who);
  const bail = pl?.jailed?.bail;
  if (!pl || !bail) return 'They\'re not doing time.';
  const self = pl === payer;
  if (!self) {
    if (payer.jailed) return 'You can\'t post anyone\'s bail from a cell.';
    if (place !== undefined ? !atCounter(w, payer, place) : !RULES.cellPhone) return 'Bail is posted at a bail bonds office.';
  }
  const cost = bond ? bondFor(bail) : bail;
  const cash = !self && place !== undefined ? payer.cash : 0;
  if (cash + payer.bank < cost) return `${bond ? 'The bondsman wants' : 'Bail is'} ${$(cost)}. You don't have it${cash ? '' : ' in the bank'}.`;
  const fromCash = Math.min(cash, cost);
  payer.cash -= fromCash;
  payer.bank -= cost - fromCash;
  return { who: pl, paid: cost, full: !bond };
}

/** What each side is told. */
export function bailLines(payer: Player, who: Player, paid: number, full: boolean): { them: string; payer?: string } {
  const out = 'You\'re out: your things are back with you.';
  const terms = !full ? ' to the bondsman' : who.hearing?.status === 'released'
    ? ', refunded on appearance' : ', refunded at the original release time';
  if (payer === who) return { them: `You posted your bail, ${$(paid)}${terms}. ${out}` };
  return {
    them: `${payer.name} posted your bail. ${out}`,
    payer: `You posted bail for ${who.name}: ${$(paid)}${terms}.`,
  };
}

/** Bail owed back now: taken off `refunds`. */
export function dueRefunds(refunds: Refund[], now = Date.now()): Refund[] {
  const due = refunds.filter((r) => r[2] <= now);
  if (due.length) refunds.splice(0, refunds.length, ...refunds.filter((r) => r[2] > now));
  return due;
}

/** Refunds from a save, made safe. */
export const loadRefunds = (raw: unknown): Refund[] => (Array.isArray(raw) ? raw : []).flatMap((r) =>
  Array.isArray(r) && typeof r[0] === 'string' && Number.isFinite(r[1]) && r[1] > 0 && Number.isFinite(r[2])
    ? [[r[0], Math.floor(r[1]), r[2], String(r[3] ?? '')] as Refund] : []);
