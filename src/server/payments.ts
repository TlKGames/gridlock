import { cleanNote, type OMeCommand } from '../shared/ome';
import { randomUUID } from 'node:crypto';
import type { C2S, PaymentReceipt, S2C } from '../shared/protocol';
import type { Payment } from './db/types';
import type { RoomStorage } from './db/roomStorage';
import type { Player } from './game/entities';
import type { World } from './game/world';

type Send = Extract<C2S, { t: 'pay' }>;
interface Pending { receipt: Payment; from: Player; to: Player }
const matches = (p: Pick<PaymentReceipt, 'recipient' | 'amount' | 'note'>, m: Send) => p.recipient === m.recipient && p.amount === m.amount && (p.note ?? '') === (m.note ?? '');
function paid(pl: Player, p: PaymentReceipt): void {
  const { id, request, sender, recipient, amount } = p;
  pl.send({ t: 'payment', request, status: 'paid', receipt: { id, request, sender, recipient, amount, ...(p.note ? { note: p.note } : {}) } } satisfies S2C);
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

  private resolving = new Set<string>();
  private queries = new WeakSet<Player>();
  private appLimits = new WeakMap<Player, { since: number; count: number }>();

  async app(w: World, code: string, storage: RoomStorage, pl: Player, m: OMeCommand, checkpoint: () => void): Promise<void> {
    const actor = pl.character?.id;
    const reply = (text: string, error = true) => pl.send({ t: 'ome', op: 'result', text, error } satisfies S2C);
    if (!actor || !storage.ome || pl.gone || !this.versions.has(pl) || w.players.get(pl.id) !== pl) return reply('Sign in with a character to use O-Me.');
    const now = Date.now();
    let rate = this.appLimits.get(pl);
    if (!rate || now - rate.since >= 1000) this.appLimits.set(pl, rate = { since: now, count: 0 });
    if (++rate.count > 10) return reply('Please wait a moment.');
    if (m.op === 'people') {
      const people = [...w.players.values()].flatMap(p => p !== pl && p.character && !p.gone && this.versions.has(p)
        ? [{ id: p.character.id, name: p.name }] : []);
      pl.send({ t: 'ome', op: 'people', people } satisfies S2C);
      return;
    }
    if (this.queries.has(pl)) return;
    this.queries.add(pl);
    try {
      if (m.op === 'history' || m.op === 'requests') {
        if (m.before !== undefined && (!Number.isSafeInteger(m.before) || m.before < 1)) return reply('Invalid page.');
        const result = await storage.ome(actor, code, { op: m.op, before: m.before });
        pl.send({ t: 'ome', op: m.op, ...result } satisfies S2C);
        return;
      }
      if (!('id' in m) || typeof m.id !== 'string' || !/^[a-zA-Z0-9_-]{1,55}$/.test(m.id)) return reply('Invalid request.');
      if (m.op === 'ask') {
        const note = cleanNote(m.note);
        const target = [...w.players.values()].find(p => p.character?.id === m.payer && p !== pl && !p.gone && this.versions.has(p));
        if (!target || !target.character) return reply('Choose another player in this room.');
        if (!Number.isSafeInteger(m.amount) || m.amount < 1 || m.amount > 1e9 || note === null) return reply('Invalid amount or note.');
        await storage.ome(actor, code, { op: 'ask', id: m.id, payer: target.character.id, amount: m.amount, note });
        reply('Request sent.', false);
        if (w.players.get(target.id) === target) w.notify('info', `O-Me · ${pl.name} requested $${m.amount}. Open Requests to review.`, target);
        return;
      }
      if (m.op !== 'accept' && m.op !== 'decline') return reply('Unknown action.');
      if (this.pending.get(actor)?.receipt.askId === m.id && m.op === 'accept') {
        pl.send({ t: 'payment', request: 'ask_' + m.id, status: 'pending', reason: 'Saving payment.' } satisfies S2C);
        return;
      }
      if (this.resolving.has(m.id) || this.pending.get(actor)?.receipt.askId === m.id) return reply('Payment is saving.', false);
      this.resolving.add(m.id);
      try {
        const [ask] = (await storage.ome(actor, code, { op: 'accept', id: m.id })).entries;
        if (!ask || !ask.incoming) return reply('Request unavailable.');
        if (ask.status !== 'pending') return reply(ask.status === 'paid' ? 'Already paid.' : 'Already declined.', false);
        if (w.players.get(pl.id) !== pl || pl.gone) return;
        if (m.op === 'decline') {
          await storage.ome(actor, code, { op: 'decline', id: ask.id });
          return reply('Request declined.', false);
        }
        await this.send(w, storage, pl, { t: 'pay', request: 'ask_' + ask.id, recipient: ask.peer.id,
          amount: ask.amount, note: ask.note }, checkpoint, ask.id);
      } finally { this.resolving.delete(m.id); }
    } catch { reply('Unable to verify. Refresh O-Me before retrying.'); }
    finally { this.queries.delete(pl); }
  }

  async send(w: World, storage: RoomStorage, pl: Player, msg: Send, checkpoint: () => void, askId?: string): Promise<void> {
    const sender = pl.character?.id;
    const { request, amount, recipient } = msg;
    if (typeof request !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(request)) return;
    const reply = (reason: string, status: 'pending' | 'rejected' = 'rejected') =>
      pl.send({ t: 'payment', request, status, reason } satisfies S2C);
    const note = cleanNote(msg.note);
    if (note === null || (!askId && request.startsWith('ask_'))) return reply('Invalid note or request.');
    msg = { ...msg, note };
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
    if (other && (other.request !== request || !matches(other, msg))) {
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
    const receipt = { id: randomUUID(), sender, request, recipient, amount, debitVersion, creditVersion, ...(note ? { note } : {}), ...(askId ? { askId } : {}) };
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
