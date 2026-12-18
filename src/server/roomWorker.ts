// A room's own thread (started by workerRoom.ts): installs the room's universe first, then loads the
// game (whose modules read the packs as they load) and runs the room. Messages that arrive while
// it's loading wait in a queue. What the room keeps goes to the main thread, which holds the store:
// the save worker receives small chunks and transfers compressed bytes back for the store.
import { parentPort, workerData } from 'node:worker_threads';
import { installUniverse, RULES } from '../shared/packs';
import { loadUniverse } from '../universes';
import type { FromWorker, ToWorker, WorkerRoomInit } from './workerRoom';
import type { RoomStorage } from './db/roomStorage';
import { setRoomCatalog } from './roomCatalog';
import { SavePipeline } from './savePipeline';

const init = workerData as WorkerRoomInit;
const port = parentPort!;
const post = (m: FromWorker, transfer?: ArrayBuffer[]) => port.postMessage(m, transfer);

const queue: ToWorker[] = [];
let handle: ((m: ToWorker) => void) | null = null;
/** Saves handed to the main thread, waiting for it to say they're kept. */
const pages = new Map<number, (value?: import('../shared/ome').OMePage) => void>();
const lookups = new Map<number, (reply: Extract<ToWorker, { t: 'receipt' }>) => void>();
const waiting = new Map<number, { resolve(): void; reject(err: Error): void }>();
let nextRid = 1;
setRoomCatalog({});
port.on('message', (m: ToWorker) => {
  if (m.t === 'catalog') { setRoomCatalog(m.stations); return; }
  if (m.t === 'omePage') {
    pages.get(m.rid)?.(m.value);
    pages.delete(m.rid);
    return;
  }
  if (m.t === 'receipt') {
    lookups.get(m.rid)?.(m);
    lookups.delete(m.rid);
    return;
  }
  if (m.t === 'stored') {
    const w = waiting.get(m.rid);
    waiting.delete(m.rid);
    if (m.error) w?.reject(new Error(m.error)); else w?.resolve();
    return;
  }
  if (handle) handle(m); else queue.push(m);
});

/** The last save opened: each is sent in pieces to the compression worker but handed over after the one before it, so the main thread keeps them
 *  in the order they were made (a newer one is never written over). */
let handed: Promise<void> = Promise.resolve();
const pipeline = new SavePipeline(init.universe);
const storage: RoomStorage = {
  indexesSave: true,
  ome: (actor, _world, cmd) => new Promise((resolve, reject) => {
    const rid = nextRid++;
    pages.set(rid, value => value ? resolve(value) : reject(Error('O-Me unavailable')));
    post({ t: 'omeQuery', rid, actor, cmd });
  }),
  receipt: (sender, request) => new Promise((resolve, reject) => {
    const rid = nextRid++;
    lookups.set(rid, m => m.value === undefined ? reject(Error('Receipt lookup failed')) : resolve(m.value));
    post({ t: 'lookup', rid, sender, request });
  }),
  saveSink() {
    const z = pipeline.open();
    let release!: () => void;
    const before = handed;
    handed = new Promise<void>((done) => { release = done; });
    return {
      write: (part, piece) => z.write(part, piece),
      abort: () => { z.abort(); release(); },
      end: (extras) => before.then(() => z.end()).then(({ parts, raw, holdings, ownership }) => {
        const rid = nextRid++;
        const kept = new Promise<void>((resolve, reject) => waiting.set(rid, { resolve, reject }));
        try {
          post({ t: 'store', rid, parts, raw, extras: { ...extras, holdings, ownership } }, Object.values(parts).map((u) => u!.buffer as ArrayBuffer));
        } catch (err) { waiting.delete(rid); throw err; }
        finally { release(); }
        return kept;
      }, (err) => { release(); throw err; }),
    };
  },
  character: (write) => post({ t: 'keep', op: 'character', write }),
  fate: (id, fate) => post({ t: 'keep', op: 'fate', id, fate }),
  startedOver: (id, at) => post({ t: 'keep', op: 'startedOver', id, at }),
};

installUniverse(await loadUniverse(init.universe));
const { LocalRoom } = await import('./roomHost');
const host = new LocalRoom(init.code, RULES.citySeed, init.mode, init.month, init.days, init.requireSave,
  { initialSettings: init.initialSettings, region: init.region, landscape:init.landscape, saves: init.saves, startOvers: init.startOvers, storage });
const seats = new Map<number, unknown>();

const info = () => post({ t: 'info', size: host.size, names: host.names(), tickMs: host.tickMs, emptySince: host.emptySince, cheated: host.cheated });
setInterval(info, 1000).unref();

/** A socket on the main thread, as the room sees it. */
const crossings=new Map<number,(code?:string)=>void>();
const connOf = (cid: number) => ({
  cross:(request:import('./crossing').Request)=>new Promise<string|undefined>(resolve=>{
    const rid=nextRid++;
    crossings.set(rid,resolve);
    post({t:'depart',cid,rid,request});
  }),
  send: (data: string) => post({ t: 'send', cid, data, sentAt: performance.now() }), close: () => post({ t: 'drop', cid }) });

// One message that throws is logged and the room carries on (a thread that died would drop everyone
// in it). A join that threw is answered, so the player is told; a failed save keeps the room alive for retry.
handle = (m) => {
  try { run(m); } catch (e) {
    console.error(`[room ${init.code}] ${m.t}${m.t === 'msg' ? ` ${String(m.msg?.t).slice(0, 24)}` : ''} failed:`, e);
    if (m.t === 'join') post({ t: 'joined', cid: m.cid, error: 'The game could not seat you. Please try joining again.' });
  }
};
const run = (m: ToWorker) => {
  switch (m.t) {
    case 'crossed':crossings.get(m.rid)?.(m.code);crossings.delete(m.rid);break;
    case 'deliver':{
      const done=(ok:boolean)=>post({t:'delivered',rid:m.rid,ok});
      void host.deliver(m.arrival,m.seed).then(done,()=>done(false));break;
    }
    case 'watch': seats.set(m.cid, host.watch(connOf(m.cid))); break;
    case 'join': {
      const res = host.join(m.name, connOf(m.cid), m.char, m.pass);
      if ('error' in res) { post({ t: 'joined', cid: m.cid, error: res.error }); break; }
      seats.set(m.cid, res.seat);
      post({ t: 'joined', cid: m.cid });
      info();
      break;
    }
    case 'msg': {
      // Node workers share a monotonic time origin. This excludes the network
      // and browser, and includes time spent waiting behind a long room tick.
      host.room.noteQueueDelay(performance.now() - m.queuedAt);
      const s = seats.get(m.cid);
      try { if (s) host.onMessage(s, m.msg); }
      finally { if (m.acknowledge) post({ t: 'consumed', cid: m.cid }); }
      break;
    }
    case 'leave': {
      const s = seats.get(m.cid);
      seats.delete(m.cid);
      const committed = s && host.leave(s);
      info();
      void Promise.resolve(committed).then(() => post({ t: 'left', cid: m.cid }));
      break;
    }
    case 'close': host.close().then(() => post({ t: 'closed' }), (e) => {
      console.error(`[room ${init.code}] final save failed:`, e);
      post({ t: 'closeFailed', error: String(e) });
    }); break;
  }
};
// Release temporary city construction graphs before the first player starts
// driving. Only on hosts with --expose-gc, never from the simulation loop.
globalThis.gc?.();
// Release the lobby's startup slot even if the first join is invalid or has already disconnected.
post({ t: 'ready', sentAt: performance.now() });
for (const m of queue.splice(0)) handle(m);
