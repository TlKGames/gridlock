import { randomUUID } from 'node:crypto';
import type { C2S, PaymentReceipt, S2C } from '../shared/protocol';
import type { Payment } from './db/types';
import type { RoomStorage } from './db/roomStorage';
import type { Player } from './game/entities';
import type { World } from './game/world';

type Send = Extract<C2S, { t: 'pay' }>;
interface Pending { receipt: Payment; from: Player; to: Player }
const matches = (p: PaymentReceipt, m: Send) => p.recipient === m.recipient && p.amount === m.amount;
function paid(pl: Player, p: PaymentReceipt): void {
  const { id, request, sender, recipient, amount } = p;
  pl.send({ t: 'payment', request, status: 'paid', receipt: { id, request, sender, recipient, amount } } satisfies S2C);
}

/** Reserve from available bank funds. Include the credit in frozen saves only
 * until the matching transaction commits. Never expose a spendable pending credit. */
export class Payments {
  private pending = new Map<string, Pending>();
  private versions = new WeakMap<Player, number>();
  private looking = new WeakMap<Player, Send>();
  private limits = new WeakMap<Player, { since: number; count: number }>();

  joined(pl: Player, version: number | undefined): void {
    if (version !== undefined) this.versions.set(pl, version);
  }
  version(pl: Player): number { return this.versions.get(pl) ?? 0; }
  busy(pl: Player): boolean { return !!pl.character && this.pending.has(pl.character.id); }
  savedBank(pl: Player): number {
    const p = pl.character && this.pending.get(pl.character.id);
    return pl.bank + (p && p.to === pl ? p.receipt.amount : 0);
  }
  snapshot(): Payment[] {
    return [...new Set(this.pending.values())].map(p => p.receipt);
  }

  async send(w: World, storage: RoomStorage, pl: Player, msg: Send, checkpoint: () => void): Promise<void> {
    const sender = pl.character?.id;
    const { request, amount, recipient } = msg;
    if (typeof request !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(request)) return;
    const reply = (reason: string, status: 'pending' | 'rejected' = 'rejected') =>
      pl.send({ t: 'payment', request, status, reason } satisfies S2C);
    if (!sender || !storage.receipt || !this.versions.has(pl) || w.players.get(pl.id) !== pl ||
        typeof recipient !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(recipient) || recipient === sender ||
        !Number.isSafeInteger(amount) || amount <= 0 || amount > 1e9) return reply('Invalid payment.');
    const active = this.pending.get(sender)?.receipt;
    if (active?.sender === sender && active.request === request) {
      return matches(active, msg) ? reply('Saving payment.', 'pending') : reply('Request already used.');
    }
    const now = Date.now();
    let rate = this.limits.get(pl);
    if (!rate || now - rate.since >= 1000) this.limits.set(pl, rate = { since: now, count: 0 });
    const other = this.looking.get(pl);
    if (other && (other.request !== request || other.amount !== amount || other.recipient !== recipient)) {
      return reply('Another payment is being checked.');
    }
    if (other || ++rate.count > 6) return reply('Retry with the same request.', 'pending');
    this.looking.set(pl, msg);
    let prior: PaymentReceipt | null;
    try { prior = await storage.receipt(sender, request); }
    catch { return reply('Cannot verify payment. Retry with the same request.', 'pending'); }
    finally { this.looking.delete(pl); }
    if (w.players.get(pl.id) !== pl || pl.gone) return;
    if (prior) return matches(prior, msg) ? paid(pl, prior) : reply('Request already used.');
    const to = [...w.players.values()].find(p => p.character?.id === recipient);
    if (!to || to.gone || !this.versions.has(to)) return reply('Recipient is not in this room.');
    if (this.busy(pl) || this.busy(to)) return reply('Another payment is being saved.');
    if (!Number.isSafeInteger(pl.bank) || pl.bank < amount || !Number.isSafeInteger(to.bank) ||
        to.bank < 0 || to.bank + amount > 1e9) return reply('Bank balance outside payment limits.');
    const debitVersion = this.version(pl) + 1, creditVersion = this.version(to) + 1;
    const receipt = { id: randomUUID(), sender, request, recipient, amount, debitVersion, creditVersion };
    const pending = { receipt, from: pl, to };
    this.pending.set(sender, pending);
    this.pending.set(recipient, pending);
    this.versions.set(pl, debitVersion);
    this.versions.set(to, creditVersion);
    pl.bank -= amount;
    checkpoint();
    reply('Saving payment.', 'pending');
  }

  committed(w: World, receipts: Payment[]): void {
    for (const p of receipts) {
      const pending = this.pending.get(p.sender);
      if (pending?.receipt.id !== p.id) continue;
      this.pending.delete(p.sender);
      this.pending.delete(p.recipient);
      const { from, to } = pending;
      to.bank += p.amount;
      // A disconnected socket must not turn a successful storage commit into a failed save.
      try {
        if (w.players.get(from.id) === from) paid(from, p);
        if (w.players.get(to.id) === to) w.notify('money', `Received $${p.amount} from ${from.name}.`, to);
      } catch (err) { console.warn('[payment] receipt delivery failed', err); }
    }
  }
}
