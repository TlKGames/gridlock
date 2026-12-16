import type { CharacterWrite, Payment } from './types';

// One in-flight payment per character. A second capture may include the same
// receipt while the first commit is still waiting for its acknowledgement.
export function participants(payments: Payment[], writes: CharacterWrite[]): Map<string, number> {
  const versions = new Map<string, number>();
  for (const p of payments) {
    if (!Number.isSafeInteger(p.amount) || p.amount <= 0 || p.amount > 1e9) throw Error('Invalid payment');
    for (const [id, version] of [[p.sender, p.debitVersion], [p.recipient, p.creditVersion]] as const) {
      const rows = writes.filter(w => w.id === id);
      if (versions.has(id) || rows.length !== 1 || rows[0].paymentVersion !== version ||
          !Number.isSafeInteger(version) || version < 1 || !Number.isSafeInteger(rows[0].progress.bank) ||
          rows[0].progress.bank < 0) throw Error('Incomplete payment snapshot');
      versions.set(id, version);
    }
  }
  return versions;
}

export function samePayment(p: Payment, other: Payment): boolean {
  return p.note === other.note && p.askId === other.askId && p.id === other.id && p.sender === other.sender && p.request === other.request &&
    p.recipient === other.recipient && p.amount === other.amount &&
    p.debitVersion === other.debitVersion && p.creditVersion === other.creditVersion;
}
