import { onRelease } from '../../../shared/hearing';
import { type FineCase, caseLabel, fineBalance } from '../../../shared/fines';
import { RULES, SERVICES, UNIVERSE } from '../../../shared/packs';
import { Mode } from '../../../shared/protocol';
import { counterClosed } from '../../../shared/shopHours';
import type { Place } from '../../../shared/world/cityTypes';
import { roomAt } from '../ai/doors';
import { uuid } from '../determinism';
import type { Player } from '../entities';
import type { World } from '../world';

function clerk(w: World, s: Place): boolean {
  return s.verb === 'court' && !!s.counter && roomAt(w, s.counter.x, s.counter.y)?.place === s;
}

export function courthouse(w: World): Place | undefined {
  return w.city.services.find(s => clerk(w, s));
}

// Never evict unpaid cases. Old receipts that age out cannot be charged again.
function retain(cases: FineCase[]): FineCase[] {
  let receipts = 0;
  return cases.filter(f => f.status === 'due' || ++receipts <= 16);
}

export function restoreFines(w: World, saved?: FineCase[]): FineCase[] | undefined {
  if (!Array.isArray(saved) || !saved.length) return;
  const court = courthouse(w), seen = new Set<string>(), cases: FineCase[] = [];
  for (const f of saved) {
    if (!f || typeof f.id !== 'string' || !f.id || seen.has(f.id) || typeof f.jurisdiction !== 'string' ||
        !Number.isSafeInteger(f.amount) || !Number.isSafeInteger(f.collected) || f.amount < 0 ||
        f.collected < 0 || f.collected > f.amount || !['due', 'paid', 'waived'].includes(f.status)) continue;
    seen.add(f.id);
    cases.push(f.status === 'due' && !court ? { ...f, status: 'waived' } : f);
  }
  return retain(cases);
}

export function issueFine(w: World, pl: Player): string {
  const cashFine = Math.floor(pl.cash * RULES.bustedFine);
  // Jail Time keeps its existing cash penalty, including host-enforced sentences.
  if (pl.character && (pl.hard?.rules.jailTime || w.settings.jailTime || onRelease(pl.hearing) || (pl.hard?.kept?.parole?.until ?? 0) > Date.now())) {
    pl.cash -= cashFine;
    return `Fine $${cashFine}`;
  }
  const court = courthouse(w);
  // Without a working clerk keep the original cash-only rule.
  const amount = court ? Math.max(RULES.minimumFine, cashFine) : cashFine;
  const collected = Math.min(amount, pl.cash);
  const f: FineCase = { id: uuid(), jurisdiction: court?.name ?? UNIVERSE.id, amount, collected,
    status: amount > collected ? 'due' : 'paid' };
  pl.cash -= collected;
  pl.fines = retain([f, ...(pl.fines ?? [])]);
  return `Fine $${amount} · #${caseLabel(f)} · ` + (f.status === 'paid' ? 'Paid' :
    `$${collected} collected, $${fineBalance(f)} due at ${f.jurisdiction}`);
}

export function clerkError(w: World, pl: Player, place: number): string | undefined {
  const p = w.peds.get(pl.pid);
  const s = Number.isSafeInteger(place) && place >= 0 ? w.city.services[place] : undefined;
  if (!p || p.dead || p.down > 0 || p.vehicle || pl.jailed || pl.mode !== Mode.Foot ||
      !s?.counter || !clerk(w, s) || roomAt(w, p.body.x, p.body.y)?.place !== s ||
      Math.hypot(s.counter.x - p.body.x, s.counter.y - p.body.y) >= 3.2)
    return 'Visit the courthouse clerk on foot.';
  return counterClosed(SERVICES[s.spec].counterHours, w.gameMinutes);
}

export function payFine(w: World, pl: Player, id: string, place: number): { error: string } | { receipt: string; changed: boolean } {
  const error = clerkError(w, pl, place);
  if (error) return { error };
  const f = pl.fines?.find(row => row.id === id);
  if (!f) return { error: 'No such fine on your record.' };
  const label = `Case #${caseLabel(f)}`;
  if (f.status !== 'due') return { receipt: `${label} already ${f.status}.`, changed: false };
  const due = fineBalance(f);
  if (pl.cash + pl.bank < due) return { error: `${label} needs $${due}. No money taken.` };
  // Validate and settle synchronously. Replace the row so an in-flight save stays consistent.
  const cash = Math.min(pl.cash, due);
  pl.cash -= cash;
  pl.bank -= due - cash;
  pl.fines = retain(pl.fines!.map(row => row === f ? { ...f, status: 'paid' } : row));
  return { receipt: `${label} paid · $${cash} cash · $${due - cash} bank.`, changed: true };
}
