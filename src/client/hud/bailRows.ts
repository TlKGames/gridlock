// Bail (server systems/bail.ts): who in the game is doing time with bail on it (S2C 'inside'), and
// the rows that post it: at a bail bonds counter (cash first, then the bank), in the phone's Bail
// app (the bank) and on your own charge sheet (the bank). Full bail returns on appearance or legacy release; through a bondsman, a cut that's kept.
import { RULES } from '../../shared/packs';
import { bondFor } from '../../shared/hardcore';
import type { Inmate, YouState } from '../../shared/protocol';
import type { Place } from '../../shared/world/cityTypes';
import { realLeft, timeLeft } from './chargeSheet';
import type { MenuContent, MenuRow } from './menuModal';

export type BailSend = (who: number, bond: boolean, place?: number) => void;

let list: Inmate[] = [];
let send: BailSend = () => {};
/** Your player id. */
let me: () => number = () => -1;

export const setInside = (l: Inmate[]): void => { list = l; };
/** Everyone else doing time with bail on it. */
export const others = (): Inmate[] => list.filter((i) => i[0] !== me());
/** How to post bail, and who you are (game.ts). */
export const setBailSend = (s: BailSend, id: () => number): void => { send = s; me = id; };
/** Posts bail by phone (no counter). */
export const postBail = (who: number, bond: boolean): void => send(who, bond);
/** Your own bail (null: none, or no bail in this game). */
export const ownBail = (): Inmate | null => list.find((i) => i[0] === me()) ?? null;

const $ = (n: number) => `$${n.toLocaleString('en-US')}`;
const pct = () => `${Math.round((RULES.bail?.bond ?? 0.1) * 100)}%`;

/** Two rows to post `i`'s bail: in full, or through a bondsman. `money` what you can pay with. */
export function bailRows(i: Inmate, money: number, group: string, place?: number): MenuRow[] {
  const [who, , bail] = i, bond = bondFor(bail);
  return [
    { name: 'Post bail', sub: i[4] ? 'Refunded on appearance. Forfeited if skipped or rearrested.' : 'Back to you when the sentence would have ended', price: $(bail), affordable: money >= bail, group, onClick: () => send(who, false, place) },
    { name: 'Through a bondsman', sub: `${pct()} of the bail, not refunded`, price: $(bond), affordable: money >= bond, group, onClick: () => send(who, true, place) },
  ];
}

/** A bail bonds office's counter: everyone in the game doing time, and their bail. */
export function bailCounter(place: Place, you: YouState): MenuContent {
  const them = others();
  const rows: MenuRow[] = them.length
    ? them.flatMap((i) => [{ name: 'Out in', ticking: () => timeLeft(i[3]), tickingSub: () => realLeft(i[3]), group: i[1] }, ...bailRows(i, you.cash + you.bank, i[1], place.id)])
    : [{ name: 'Nobody in this game is doing time', disabled: true }];
  return { title: place.name, subtitle: `Cash ${$(you.cash)} · Bank ${$(you.bank)}`, rows };
}
