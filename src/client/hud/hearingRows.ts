import { courtNotice, type Hearing, pendingHearing, pleaDays } from '../../shared/hearing';
import { chargeLines } from '../../shared/hardcore';
import type { MenuModal, MenuRow } from './menuModal';
import type { Buy } from './places';

export function hearingRows(c: Hearing, place: number, menu: MenuModal, buy: Buy): MenuRow[] {
  const group = 'Hearing #' + c.id.slice(0, 8).toUpperCase();
  if (!pendingHearing(c)) {
    const outcomes: Record<string, string> = { pleaded: 'Guilty plea accepted', convicted: 'Convicted', acquitted: 'Acquitted',
      missed: 'Warrant served', served: 'Time served', escaped: 'Escaped custody', revoked: 'Bail revoked' };
    return [{ group, name: outcomes[c.status] ?? courtNotice(c), sub: c.court }];
  }
  const plea = pleaDays(c.days);
  const rows: MenuRow[] = [
    { group, name: courtNotice(c), sub: c.status === 'remand' ? 'Automatic trial at closing if still in custody' :
      c.court + ' · Miss court and face a warrant and loss of bail' },
    { group, name: 'Evidence', sub: c.reports + ' witnessed incidents · ' + c.record + ' prior charges' },
  ];
  if (c.paid) rows.push({ group, name: c.full ? 'Full bail posted' : 'Bond fee paid', fixed: '$' + c.paid.toLocaleString('en-US') });
  if (place !== -1) for (const charge of chargeLines(c.charges))
    rows.push({ group, name: charge.label, fixed: '×' + charge.n });
  if (!c.open) return rows;
  const term = (n: number) => n + (n === 1 ? ' day' : ' days');
  rows.push(
    { group, name: 'Plead guilty', sub: term(plea) + ' with credit for time served',
      onClick: () => menu.ask('Accept a sentence of ' + term(plea) + '?', 'Accept plea', () => buy('plead', c.id, place)) },
    { group, name: 'Plead not guilty', sub: 'Acquittal or ' + term(c.days) + ' if convicted',
      onClick: () => menu.ask('Go to trial? A conviction carries ' + term(c.days) + '.', 'Start trial', () => buy('trial', c.id, place)) },
  );
  return rows;
}
