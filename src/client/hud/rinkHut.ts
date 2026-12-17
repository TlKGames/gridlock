// A rink's skate hut, at its window (game/interact.ts; server systems/rinks.ts): skates rented for the
// visit, a pair bought to keep (yours for good, like anything bought), or the rented pair given back.
import { RINK } from '../../shared/packs';
import type { YouState } from '../../shared/protocol';
import type { MenuContent } from './menuModal';
import type { MenuRow } from './menuRows';

export type RinkOp = 'rent' | 'buy' | 'return' | 'join' | 'leave';

const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

/** The hut's menu: `send` asks the server for one of its ops. */
export function rinkHut(name: string, you: YouState, iced: boolean, send: (op: RinkOp) => void): MenuContent {
  const cash = you.cash + you.bank, renting = !!you.sk && !!you.skr, own = !!you.sk && !you.skr;
  const rows: MenuRow[] = [];
  if (iced) rows.push(you.hockey
    ? { name: 'Leave hockey', sub: 'Withdraw from this rink', onClick: () => send('leave') }
    : { name: 'Join 3v3 hockey', sub: 'Six players · 3 minutes · free loaner skates', onClick: () => send('join') });
  if (renting) rows.push({ name: 'Return skates', sub: 'Hand the rented pair back', onClick: () => send('return') });
  else rows.push({ name: 'Rent skates', sub: own ? 'You have your own' : 'For this visit', price: $(RINK.rent), affordable: cash >= RINK.rent, disabled: own,
    onClick: () => send('rent') });
  rows.push(own
    ? { name: 'Buy skates', sub: 'Yours', disabled: true }
    : { name: 'Buy skates', sub: 'Your own pair, for any rink', price: $(RINK.buy), affordable: cash >= RINK.buy, onClick: () => send('buy') });
  return { title: name, subtitle: iced ? 'The rink is ice this month.' : 'The rink is a roller court this month.', rows };
}
