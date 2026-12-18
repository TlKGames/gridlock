// A room running in its own worker thread (roomWorker.ts) with its universe installed there. The
// lobby talks to it through this proxy: sockets stay on the main thread, their messages go over as
// they arrive, and what the room sends comes back already serialized.
import { Worker } from 'node:worker_threads';
import { assetIndex } from './assetIndex';
import type { Universe } from '../shared/packs';
import type { RadioListing } from '../shared/radioSchedule';
import type { C2S, PaymentReceipt } from '../shared/protocol';
import type { Conn } from './room';
import type { JoinResult, RoomHost, Seat } from './roomHost';
import { keeper, type SaveExtras } from './db/roomStorage';
import type { Store } from './db/store';
import type { CharacterFate, CharacterWrite, JoinPass, SavePart, SaveSlot, WorldSave } from './db/types';
import { copied } from './db/saveBody';

/** Main thread → worker. */
export type ToWorker =
  | {t:'crossed';rid:number;code?:string}
  | {t:'deliver';rid:number;arrival:import('./crossing').Arrival;seed:number}
  | { t: 'omePage'; rid: number; value?: import('../shared/ome').OMePage }
  | { t: 'receipt'; rid: number; value?: PaymentReceipt | null }
  | { t: 'catalog'; stations: RadioListing['stations'] }
  | { t: 'join'; cid: number; name: string; char: unknown; pass?: JoinPass }
  | { t: 'watch'; cid: number }
  | { t: 'msg'; cid: number; msg: C2S; queuedAt: number; acknowledge: boolean }
  | { t: 'leave'; cid: number }
  | { t: 'close' }
  | { t: 'stored'; rid: number; error?: string };
/** Worker → main thread. */
export type FromWorker =
  | {t:'depart';rid:number;cid:number;request:import('./crossing').Request}
  | {t:'delivered';rid:number;ok:boolean}
  | { t: 'omeQuery'; rid: number; actor: string; cmd: import('../shared/ome').OMeQuery }
  | { t: 'lookup'; rid: number; sender: string; request: string }
  | { t: 'ready'; sentAt: number }
  | { t: 'consumed'; cid: number }
  | { t: 'joined'; cid: number; error?: string }
  | { t: 'send'; cid: number; data: string; sentAt: number }
  | { t: 'drop'; cid: number }
  /** A player's gone (what they left with posted before this). */
  | { t: 'left'; cid: number }
  | { t: 'info'; size: number; names: string[]; tickMs: number; emptySince: number; cheated: boolean }
  | { t: 'closeFailed'; error: string }
  | { t: 'closed' }
  /** A save to keep (gzip bytes, transferred), answered with 'stored'. */
  | { t: 'store'; rid: number; parts: Partial<Record<SavePart, Uint8Array>>; raw: Partial<Record<SavePart, number>>; extras: SaveExtras }
  /** Something to keep, in order, unanswered. */
  | { t: 'keep'; op: 'character'; write: CharacterWrite }
  | { t: 'keep'; op: 'fate'; id: string; fate: CharacterFate }
  | { t: 'keep'; op: 'startedOver'; id: string; at: number };

export interface WorkerRoomInit {
  code: string; universe: string; mode?: string; month?: number; days?: number; initialSettings?: import('../shared/roomSettings').RoomSettings; region?: import('../shared/regions').Region; landscape?: import('../shared/landscape').Landscape;
  /** Recheck inside the worker: a save may have disappeared since the lobby inspected it. */
  requireSave?: boolean;
  /** Its saves (as stored: parts' gzip bytes, transferred) and who has started over, read by the
   *  lobby from the store. */
  saves: SaveSlot[];
  startOvers: Record<string, number>;
}

export class WorkerRoom implements RoomHost {
  readonly code: string;
  readonly universe: string;
  private occupied = 0;
  get size(): number { return this.occupied + this.pending.size; }
  private ready = false;
  private readonly startedAt = performance.now();
  /** World initialization, not the first player's join, consumes a startup slot in the lobby. */
  get starting(): boolean { return !this.ready && !this.failed && !this.exited; }
  tickMs = 0;
  emptySince = Date.now();
  cheated = false;
  private list: string[] = [];
  private worker: Worker;
  private conns = new Map<number, Conn>();
  private pending = new Map<number, (r: JoinResult) => void>();
  private nextCid = 1;
  private deliveries=new Map<number,(ok:boolean)=>void>();
  deliver(arrival:import('./crossing').Arrival,seed:number):Promise<boolean>{
    if(this.failed||this.exited)return Promise.resolve(false);
    const rid=this.nextCid++;
    return new Promise(resolve=>{
      this.deliveries.set(rid,resolve);
      this.post({t:'deliver',rid,arrival,seed});
    });
  }

  private keep: ReturnType<typeof keeper<Pick<WorldSave, 'body' | 'raw'>>>;

  constructor(init: WorkerRoomInit, private store: Store, universe?: Universe) {
    this.code = init.code;
    this.universe = init.universe;
    this.keep = keeper(store, init.code, init.universe, (b: Pick<WorldSave, 'body' | 'raw'>) => b);
    // The saves go over as copies (the store's own stay whole), their bytes moved, not cloned.
    const saves = init.saves.map((s) => ({ slot: s.slot, ...copied(s.body) }));
    // A plain .mjs entry with no inherited flags: it loads TypeScript itself (roomWorker.mjs).
    this.worker = new Worker(new URL('./roomWorker.mjs', import.meta.url), { workerData: { ...init, saves: saves.map((s) => ({ slot: s.slot, body: s.body })) },
      execArgv: [], transferList: saves.flatMap((s) => s.buffers) });
    // Hosted rooms use the lobby's existing metadata worker. A cold lookup
    // from population or an interaction must never block the simulation.
    if (universe) {
      const refresh = async () => {
        try {
          const stations = await assetIndex('stations', universe);
          if (!this.exited) this.post({ t: 'catalog', stations });
        } catch (error) { console.error('[room] metadata refresh failed', error); }
      };
      void refresh();
      const timer = setInterval(refresh, 60_000).unref();
      this.worker.once('exit', () => clearInterval(timer));
    }
    this.worker.on('message', (m: FromWorker) => this.receive(m));
    this.worker.on('error', (err) => this.fail(err));
    this.worker.on('exit', (code) => {
      this.exited = true;
      for(const done of this.deliveries.values())done(false);
      this.deliveries.clear();
      for (const done of this.leaving.values()) done();
      this.leaving.clear();
      if (this.saved) {
        for (const conn of this.conns.values()) conn.close();
        this.conns.clear();
        this.closeWaiter?.resolve();
      } else {
        const err = new Error(`room thread exited before confirming its save (${code})`);
        this.closeWaiter?.reject(err);
        if (!this.failed) this.fail(err);
      }
    });
  }

  /** Its thread has ended. */
  private exited = false;

  /** Set when the room's thread died: the lobby drops the room and opens a fresh one next time. */
  failed: string | null = null;

  /** The thread died: whoever is waiting to join is told why (the lobby sends it as the reject
   *  reason, so it reaches the player rather than a bare "Disconnected"); players already in are
   *  dropped. */
  private fail(err: unknown): void {
    const why = err instanceof Error ? err.message : String(err);
    console.error(`[room ${this.code}] worker failed:`, err);
    this.failed = why;
    for (const [cid, done] of this.pending) {
      this.conns.delete(cid);
      done({ error: `The game could not start (${why.slice(0, 160)}).` });
    }
    this.pending.clear();
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
    this.occupied = 0;
  }

  names(): string[] { return this.list; }

  join(name: string, conn: Conn, character: unknown, pass?: JoinPass): Promise<JoinResult> {
    const cid = this.nextCid++;
    this.conns.set(cid, conn);
    this.post({ t: 'join', cid, name, char: character, pass });
    return new Promise((done) => this.pending.set(cid, done));
  }

  watch(conn: Conn): Seat {
    const cid = this.nextCid++;
    this.conns.set(cid, conn);
    this.post({ t: 'watch', cid });
    return cid;
  }

  // A stalled worker must not accumulate an unbounded input queue. Credit
  // each connection separately, in batches to avoid a round trip per input.
  private backlog = new Map<number, number>();
  onMessage(seat: Seat, msg: C2S): void {
    const cid = seat as number, conn = this.conns.get(cid);
    if (!conn) return;
    const n = (this.backlog.get(cid) ?? 0) + 1;
    if (n > 256) { conn.close(); return; }
    this.backlog.set(cid, n);
    this.post({ t: 'msg', cid, msg, queuedAt: performance.now(), acknowledge: n % 16 === 0 });
  }

  /** Players leaving, until the room's handed over what they leave with (the 'left' after it). */
  private leaving = new Map<number, () => void>();
  /** A hosted character may rejoin once the departure checkpoint commits. */
  leave(seat: Seat): Promise<void> {
    this.backlog.delete(seat as number);
    this.conns.delete(seat as number);
    if (this.exited) return Promise.resolve();
    const done = new Promise<void>((resolve) => this.leaving.set(seat as number, resolve));
    this.post({ t: 'leave', cid: seat as number });
    return done;
  }

  private saved = false;
  private closeResult?: Promise<void>;
  private closeWaiter?: { resolve(): void; reject(err: Error): void };

  close(): Promise<void> {
    if (this.exited) return this.saved ? Promise.resolve() : Promise.reject(new Error('Room exited without confirming its save'));
    if (!this.closeResult) {
      this.closeResult = new Promise<void>((resolve, reject) => {
        this.closeWaiter = { resolve, reject };
        this.post({ t: 'close' });
      }).finally(() => { this.closeResult = undefined; this.closeWaiter = undefined; });
    }
    return this.closeResult;
  }

  private post(m: ToWorker): void { this.worker.postMessage(m); }

  private receive(m: FromWorker): void {
    switch (m.t) {
      case 'ready':
        this.ready = true;
        if (process.env.GRIDLOCK_STARTUP_TRACE === '1') console.log('[startup] worker ms', JSON.stringify({
          handoff: performance.now() - m.sentAt, total: performance.now() - this.startedAt,
        }));
        break;
      case 'consumed':
        if (this.backlog.has(m.cid)) this.backlog.set(m.cid, this.backlog.get(m.cid)! - 16);
        break;
      case 'joined': {
        const done = this.pending.get(m.cid);
        this.pending.delete(m.cid);
        if (m.error) this.conns.delete(m.cid);
        else this.occupied++;
        done?.(m.error ? { error: m.error } : { seat: m.cid });
        break;
      }
      case 'depart':{
        const done=(code?:string)=>{if(!this.exited)this.post({t:'crossed',rid:m.rid,code});};
        const cross=this.conns.get(m.cid)?.cross;
        if(cross)void cross(m.request).then(done,()=>done());else done();
        break;
      }
      case 'delivered':this.deliveries.get(m.rid)?.(m.ok);this.deliveries.delete(m.rid);break;
      case 'send': this.conns.get(m.cid)?.send(m.data, performance.now() - m.sentAt); break;
      case 'drop': this.conns.get(m.cid)?.close(); break;
      // (After their 'keep' writes, which this thread has queued by now: messages come in order.)
      case 'left': this.leaving.get(m.cid)?.(); this.leaving.delete(m.cid); break;
      case 'info': this.occupied = m.size; this.list = m.names; this.tickMs = m.tickMs; this.emptySince = m.emptySince; this.cheated = m.cheated; break;
      case 'closeFailed': this.closeWaiter?.reject(new Error(m.error)); break;
      case 'closed': this.saved = true; void this.worker.terminate(); break;
      case 'omeQuery':
        void this.store.ome(m.actor, this.code, m.cmd).then(
          value => this.post({ t: 'omePage', rid: m.rid, value }),
          () => this.post({ t: 'omePage', rid: m.rid }));
        break;
      case 'lookup':
        void this.store.receipt(m.sender, m.request).then(
          value => this.post({ t: 'receipt', rid: m.rid, value }),
          () => this.post({ t: 'receipt', rid: m.rid }));
        break;
      case 'store': this.keep.saveWorld({ body: { parts: m.parts }, raw: m.raw }, m.extras).then(() => this.post({ t: 'stored', rid: m.rid }),
        (err) => this.post({ t: 'stored', rid: m.rid, error: String((err as Error)?.message ?? err) })); break;
      case 'keep':
        if (m.op === 'character') this.keep.character(m.write);
        else if (m.op === 'fate') this.keep.fate(m.id, m.fate);
        else this.keep.startedOver(m.id, m.at);
        break;
    }
  }
}
