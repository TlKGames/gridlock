import { hearingRows } from './hearingRows';
import { caseLabel, fineBalance, finesDue } from '../../shared/fines';
import { SERVICES } from '../../shared/packs';
import type { Profile, YouState } from '../../shared/protocol';
import { counterClosed } from '../../shared/shopHours';
import type { Place } from '../../shared/world/cityTypes';
import type { MenuContent, MenuRow, MenuModal } from './menuModal';
import type { Buy } from './places';

const money = (n: number) => '$' + n.toLocaleString('en-US');

export function fineClerk(place: Place, you: YouState, profile: Profile, minute: number, menu: MenuModal, buy: Buy): MenuContent {
  const title = 'Court clerk';
  const closed = counterClosed(SERVICES[place.spec].counterHours, minute);
  if (closed) return { title, subtitle: closed, rows: [] };
  const cases = profile.fines ?? [], total = finesDue(cases), available = you.cash + you.bank;
  const rows: MenuRow[] = profile.hearing ? hearingRows(profile.hearing, place.id, menu, buy) : [];
  for (const f of cases) {
    const due = fineBalance(f);
    if (!due) continue;
    const cash = Math.min(you.cash, due);
    rows.push({
      group: 'Outstanding fines', name: `Pay case #${caseLabel(f)}`, price: money(due),
      sub: `${money(f.amount)} fine · ${money(f.collected)} collected at arrest` +
        (available < due ? ` · Need ${money(due - available)} more` : ''),
      affordable: available >= due, disabled: available < due,
      onClick: () => menu.ask(`Pay case #${caseLabel(f)} with ${money(cash)} cash and ${money(due - cash)} from the bank?`,
        'Pay ' + money(due), () => buy('fine', f.id, place.id)),
    });
  }
  for (const f of cases) if (f.status !== 'due') {
    rows.push({ group: 'Recent cases', name: `Case #${caseLabel(f)}`, sub: f.jurisdiction,
      fixed: f.status === 'waived' ? 'Balance waived' : `Paid ${money(f.amount)}` });
  }
  return { title, subtitle: total ? `${money(total)} due · ${money(available)} available` : 'No outstanding fines', rows };
}
