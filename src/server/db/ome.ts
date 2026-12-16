import { PAGE_SIZE, type Entry, type OMePage, type OMeQuery } from '../../shared/ome';
import type { Payment } from './types';
import type { Query } from './pool';

export type OMeStore = (actor: string, world: string, cmd: OMeQuery) => Promise<OMePage>;
export const page = (entries: Entry[]): OMePage => entries.length <= PAGE_SIZE ? { entries } :
  { entries: entries.slice(0, PAGE_SIZE), next: entries[PAGE_SIZE - 1].cursor };

export function postgresOMe(q: Query): OMeStore {
  return async (actor, world, cmd) => {
    if (cmd.op === 'ask') {
      const result = await q(`INSERT INTO payment_requests(id,world_code,requester,payer,amount,note) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (id) DO NOTHING`, [cmd.id, world, actor, cmd.payer, cmd.amount, cmd.note]);
      if (!result.rowCount && !(await q(`SELECT 1 FROM payment_requests WHERE id=$1 AND world_code=$2 AND requester=$3
        AND payer=$4 AND amount=$5 AND note=$6`, [cmd.id, world, actor, cmd.payer, cmd.amount, cmd.note])).rowCount) throw Error('Request conflict');
      return page([]);
    }
    if (cmd.op === 'decline') {
      const result = await q(`UPDATE payment_requests SET declined=true WHERE world_code=$1 AND payer=$2 AND id=$3
        AND payment IS NULL`, [world, actor, cmd.id]);
      if (!result.rowCount) throw Error('Request unavailable');
      return page([]);
    }
    const before = ('before' in cmd && cmd.before) || Number.MAX_SAFE_INTEGER;
    const rows = cmd.op === 'history'
      ? await q(`SELECT p.id, p.amount, p.note, p.created_at, p.recipient=$1 AS incoming,
          CASE WHEN p.sender=$1 THEN p.debit_version ELSE p.credit_version END AS cursor,
          'paid' AS status, c.id AS peer, c.name FROM payments p
          JOIN characters c ON c.id=CASE WHEN p.sender=$1 THEN p.recipient ELSE p.sender END
          WHERE (p.sender=$1 AND p.debit_version<$2) OR (p.recipient=$1 AND p.credit_version<$2)
          ORDER BY cursor DESC LIMIT $3`, [actor, before, PAGE_SIZE + 1])
      : await q(`SELECT r.id, r.amount, r.note, r.created_at, r.payer=$1 AS incoming, r.seq AS cursor,
          CASE WHEN r.declined THEN 'declined' WHEN r.payment IS NULL THEN 'pending' ELSE 'paid' END AS status,
          c.id AS peer, c.name FROM payment_requests r
          JOIN characters c ON c.id=CASE WHEN r.requester=$1 THEN r.payer ELSE r.requester END
          WHERE r.world_code=$2 AND r.seq<$3 AND
          (($4::text IS NULL AND (r.payer=$1 OR r.requester=$1)) OR (r.id=$4 AND r.payer=$1))
          ORDER BY r.seq DESC LIMIT $5`, [actor, world, before, cmd.op === 'accept' ? cmd.id : null, PAGE_SIZE + 1]);
    return page(rows.rows.map(r => ({ id: r.id, amount: r.amount, note: r.note, status: r.status, incoming: r.incoming,
      cursor: r.cursor, at: r.created_at.getTime(), peer: { id: r.peer, name: r.name || 'Former player' } })));
  };
}

type Ask = Extract<OMeQuery, { op: 'ask' }> & { requester: string; world: string; cursor: number; at: number; status: Entry['status'] };
export class MemoryOMe {
  private asks = new Map<string, Ask>();
  private dates = new Map<string, number>();
  constructor(private receipts: Map<string, Payment>, private name: (id: string) => string) {}

  query: OMeStore = async (actor, world, cmd) => {
    if (cmd.op === 'ask') {
      const old = this.asks.get(cmd.id);
      if (old && (old.requester !== actor || old.world !== world || old.payer !== cmd.payer ||
          old.amount !== cmd.amount || old.note !== cmd.note)) throw Error('Request conflict');
      if (!old) this.asks.set(cmd.id, { ...cmd, requester: actor, world, cursor: this.asks.size + 1, at: Date.now(), status: 'pending' });
      return page([]);
    }
    if (cmd.op === 'decline') {
      const a = this.asks.get(cmd.id);
      if (!a || a.world !== world || a.payer !== actor || a.status === 'paid') throw Error('Request unavailable');
      a.status = 'declined';
      return page([]);
    }
    const entries: Entry[] = [];
    const peer = (id: string) => ({ id, name: this.name(id) });
    const before = ('before' in cmd && cmd.before) || Number.MAX_SAFE_INTEGER;
    if (cmd.op === 'history') {
      for (const p of this.receipts.values()) {
        const incoming = p.recipient === actor;
        if (!incoming && p.sender !== actor) continue;
        const cursor = incoming ? p.creditVersion : p.debitVersion;
        if (cursor < before) entries.push({ id: p.id, cursor, status: 'paid', amount: p.amount, note: p.note ?? '',
          incoming, peer: peer(incoming ? p.sender : p.recipient), at: this.dates.get(p.id)! });
      }
    } else {
      for (const a of this.asks.values()) {
        const incoming = a.payer === actor;
        if (a.world !== world || a.cursor >= before || (!incoming && a.requester !== actor) ||
            (cmd.op === 'accept' && (!incoming || a.id !== cmd.id))) continue;
        entries.push({ id: a.id, amount: a.amount, note: a.note, incoming, cursor: a.cursor, at: a.at,
          peer: peer(incoming ? a.requester : a.payer), status: a.status });
      }
    }
    return page(entries.sort((a,b) => b.cursor - a.cursor));
  };

  prepare(world: string, p: Payment): () => void {
    const ask = p.askId ? this.asks.get(p.askId) : undefined;
    if (p.askId && (!ask || ask.world !== world || ask.payer !== p.sender || ask.requester !== p.recipient ||
        ask.status !== 'pending' || ask.amount !== p.amount || ask.note !== (p.note ?? ''))) throw Error('Request unavailable');
    return () => {
      this.dates.set(p.id, Date.now());
      if (ask) ask.status = 'paid';
    };
  }
}
