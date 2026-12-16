// A room's save, made off the tick (docs/PERF-BASELINE.md, finding 1). Encoding a whole save at once
// (JSON.stringify of a few MB, then writeFileSync) stalled the tick it ran on for 25 to 200 ms, and
// a slow disk for a second. So a save is taken in two steps:
// - Capture the world and vehicle records. Pin the census at this instant with
//   copy-on-write for tracked rows and eager copies for newly arrived residents.
// - Encode lists over subsequent ticks, then send small pieces to the sink.
//   Hosted rooms compress and index the snapshot in a separate worker.
// The save comes in parts (db/types.ts SAVE_PARTS): the world, its people, its vehicles, each its own
// text, kept apart by the store and read back as one.
// A save made now (`now`: a room closing, a script) is handed over at once. The store keeps a room's
// saves in the order they're handed over, so one begun later always lands last.
import { encodeResident } from './residentCodec';
import { snapshotCensus } from './censusSnapshot';
import { randomUUID } from 'node:crypto';
import type { Census, Household, Resident } from './game/census';
import type { Registration } from './game/vehicleRegistry';
import type { RoomSave } from './persist';
import type { SavePart } from './db/types';
import type { SaveSink } from './db/roomStorage';

type Mark = (phase: string) => void;

/** Elements encoded per check of the clock; characters in a piece written at a go (a fraction of a
 *  millisecond to turn into bytes). */
const BATCH = 16, CHUNK = 1 << 15;

// Aged records acquire and lose optional fields and become dictionary objects.
// Enumerating them with spread on the capture tick is expensive. Read each
// field directly into a stable shape. Requiring every key here also makes an
// added save field a compile error until its snapshot semantics are specified.
type Snapshot<T> = Record<keyof T, unknown>;
// Walks and outings are reconstructed on load. Avoid copying transient paths on the capture tick.
function residentNow(r: Resident): Resident {
  return {
    id: r.id, household: r.household, identity: r.identity && { ...r.identity }, age: r.age, role: r.role,
    nightPost: r.nightPost, nightDone: r.nightDone,
    conditions: r.conditions?.map(([id, severity]) => [id, severity] as [string, number]),
    surname: r.surname, profession: r.profession, commuteVin: r.commuteVin, pickupVin: r.pickupVin,
    occupiedLot: r.occupiedLot, ward: r.ward, walk: undefined, archetype: r.archetype,
    deceased: r.deceased, moved: r.moved, arrived: r.arrived, haunt: r.haunt && { ...r.haunt }, outings: undefined,
    feelings: r.feelings && { ...r.feelings }, met: r.met?.slice(), savedBy: r.savedBy?.slice(),
    killedBy: r.killedBy?.slice(), spent: r.spent && { ...r.spent }, history: r.history?.slice(),
    mourned: r.mourned, job: r.job && { ...r.job }, side: r.side && { ...r.side },
  } satisfies Snapshot<Resident>;
}

function householdNow(h: Household): Household {
  return {
    id: h.id, lot: h.lot, unit: h.unit, surname: h.surname, from: h.from, means: h.means,
    carless: h.carless, gone: h.gone, emptySince: h.emptySince, owner: h.owner,
    paid: h.paid, behind: h.behind, joblessSince: h.joblessSince, roughSince: h.roughSince, sale: h.sale && { ...h.sale },
    tenant: h.tenant && { ...h.tenant }, let: h.let && { ...h.let },
  } satisfies Snapshot<Household>;
}

// An absent theft flag is false on disk. Keep true flags explicit and leave
// ownership, VIN and both positions intact for older readers and the indexer.
function recordNow(v: Registration) {
  const at = { x: v.at.x, y: v.at.y };
  return {
    hangar: v.hangar && { ...v.hangar },
    vin: v.vin, lock: v.lock, model: v.model, color: v.color, hp: v.hp, angle: v.angle, at, owner: v.owner,
    parked: v.parked.x === at.x && v.parked.y === at.y ? at : { x: v.parked.x, y: v.parked.y },
    taken: v.taken || undefined, reported: v.reported || undefined, disguised: v.disguised || undefined, stored: v.stored,
    slot: v.slot, parkingSpaces: v.parkingSpaces?.slice(), parkedLot: v.parkedLot,
    towReservation: v.towReservation, impoundBay: v.impoundBay, freight: v.freight && { ...v.freight },
    trailerAngle: v.trailerAngle, trailerBay: v.trailerBay, recoveryMate: v.recoveryMate,
    fuel: v.fuel, holder: v.holder, lastDriver: v.lastDriver, parts: v.parts?.slice(), dents: v.dents?.slice(),
    tack: v.tack && structuredClone(v.tack), boxedIn: v.boxedIn, stable: v.stable && { ...v.stable },
    mods: v.mods && { ...v.mods, fit: { ...v.mods.fit }, own: v.mods.own.slice() }, car: v.car, yard: v.yard,
  } satisfies Snapshot<Registration>;
}

/** One part of the save (db/types.ts SAVE_PARTS): its text around its lists still to fill in,
 *  pieces[0], list 0, pieces[1], list 1, ...; its lists are the job's `from` to `from + n`. */
interface Doc { part: SavePart; pieces: string[]; from: number; n: number }

interface Job<T> {
  frame?: ReturnType<typeof snapshotCensus>;
  docs: Doc[];
  lists: unknown[][];
  out: string[][];
  /** Which list, and how far into it. */
  at: number; i: number;
  extras: T;
  /** Once it's all encoded: where it's being written, and the pieces still to write. */
  sink?: SaveSink<T>;
  pieces?: Generator<[SavePart, string]>;
}

export class RoomSaver<T> {
  private job: Job<T> | null = null;
  private writes = 0;
  /** When the last save was kept, and since when saves have been failing (0: they aren't). */
  lastSaved = Date.now();
  failingSince = 0;

  /** `open`: the store's next save, written into a piece at a time (db/roomStorage.ts SaveSink);
   *  `kept`: told once a save is kept, with what it settled. */
  constructor(private code: string, private open: () => SaveSink<T>, private kept: (extras: T) => void = () => {}) {}

  /** A save is being encoded or written. */
  get busy(): boolean { return !!this.job || this.writes > 0; }

  /** Starts a save of `save` (its big lists encoded over the next ticks). */
  begin(save: RoomSave, extras: T, mark?: Mark): void {
    this.job?.frame?.close();
    this.job?.sink?.abort();
    this.job = null;
    this.job = this.capture(save, extras);
    mark?.('Save capture');
  }

  /** Encodes for up to `ms` milliseconds; once the save's all encoded, writes it to the store a piece
   *  at a time, the same few milliseconds a tick (never the whole save on one tick: joining it into
   *  one text there took 130 ms and more a tick on the test server), then ends it (not waiting for
   *  the store). */
  step(ms: number, mark?: Mark): void {
    const job = this.job;
    if (!job) return;
    try { this.advance(job, ms, mark); }
    catch (err) {
      this.job = null;
      job.frame?.close();
      this.failingSince ||= Date.now();
      job.sink?.abort();
      throw err;
    }
  }

  private advance(job: Job<T>, ms: number, mark?: Mark): void {
    const until = performance.now() + ms;
    while (job.at < job.lists.length && performance.now() < until) this.encode(job, BATCH);
    mark?.('Save encoding');
    if (job.at < job.lists.length) return;
    job.frame?.close();
    job.frame = undefined;
    job.sink ??= this.open();
    job.pieces ??= this.pieces(job);
    while (performance.now() < until) {
      const next = job.pieces.next();
      if (next.done) {
        this.job = null;
        void this.finish(job.extras, job.sink).catch((err) => console.warn(`[persist] could not save ${this.code}:`, err));
        break;
      }
      job.sink.write(next.value[0], next.value[1]);
    }
    mark?.('Save write');
  }

  /** Saves `save` now, on this tick: what a room does as it closes. A save under way is dropped.
   *  Resolves once it's kept; rejects if it couldn't be. */
  now(save: RoomSave, extras: T, mark?: Mark): Promise<void> {
    this.job?.frame?.close();
    this.job?.sink?.abort();
    this.job = null;
    const job = this.capture(save, extras);
    try {
      while (job.at < job.lists.length) this.encode(job, Infinity);
    } finally { job.frame?.close(); }
    mark?.('Save encoding');
    const sink = this.open();
    for (const [part, piece] of this.pieces(job)) sink.write(part, piece);
    const done = this.finish(job.extras, sink);
    mark?.('Save write');
    return done;
  }

  // A pending database acknowledgement only needs the settlement metadata.
  // Let the row copies and encoded fragments go as soon as the last piece is sent.
  private async finish(extras: T, sink: SaveSink<T>): Promise<void> {
    this.writes++;
    try {
      await sink.end(extras);
      this.lastSaved = Date.now();
      this.failingSince = 0;
      this.kept(extras);
    } catch (err) {
      this.failingSince ||= Date.now();
      throw err;
    } finally {
      this.writes--;
    }
  }

  /** The save in its parts, their big lists set aside (copied as they are now) and the rest encoded:
   *  the world (without its people and vehicles), the census (NPCs), the vehicle registry. */
  private capture(save: RoomSave, extras: T): Job<T> {
    const census: Census | undefined = save.census, docs: Doc[] = [], lists: unknown[][] = [];
    /** One part: encoded with holes where its lists go, then cut there, in the order they come. */
    const part = (name: SavePart, make: (aside: (list: unknown[]) => string) => unknown) => {
      const mine: unknown[][] = [], holes: string[] = [];
      const head = JSON.stringify(make((list) => { mine.push(list); holes.push('\u0001' + randomUUID()); return holes[holes.length - 1]; }));
      const at = holes.map((h, k) => ({ k, s: JSON.stringify(h), p: head.indexOf(JSON.stringify(h)) })).sort((a, b) => a.p - b.p);
      const pieces: string[] = [];
      let from = 0;
      for (const { s, p } of at) { pieces.push(head.slice(from, p)); from = p + s.length; }
      pieces.push(head.slice(from));
      docs.push({ part: name, pieces, from: lists.length, n: at.length });
      for (const { k } of at) lists.push(mine[k]);
    };
    part('world', () => ({ ...save, census: undefined, vehicles: undefined }));
    const frame = census ? snapshotCensus(census) : undefined;
    try {
      if (census) part('npcs', (aside) => ({
        // Fix the list order independently of the source object's key order.
        ...Object.fromEntries(Object.entries(census).filter(([k]) => k !== 'residents' && k !== 'households')),
        residents: aside(frame?.rows(census.residents, residentNow) ?? census.residents.map(residentNow)),
        households: aside(frame?.rows(census.households, householdNow) ?? census.households.map(householdNow)),
      }));
      if (save.vehicles) part('vehicles', (aside) => aside(save.vehicles!.map(recordNow)));
      return { frame, docs, lists, out: lists.map(() => []), at: 0, i: 0, extras };
    } catch (error) {
      frame?.close();
      throw error;
    }
  }

  /** Encodes up to `n` more elements. */
  private encode(job: Job<T>, n: number): void {
    const list = job.lists[job.at], out = job.out[job.at];
    const end = Math.min(list.length, job.i + n);
    const npcs = job.docs.find(d => d.part === 'npcs');
    const resident = npcs?.from === job.at;
    for (; job.i < end; job.i++) {
      const row = list[job.i] as object;
      out.push(npcs && job.at >= npcs.from && job.at < npcs.from + npcs.n && job.frame
        ? job.frame.encode(row, resident) : resident ? encodeResident(row) : JSON.stringify(row) ?? 'null');
    }
    if (job.i >= list.length) { job.at++; job.i = 0; }
  }

  /** Every part, a piece at a time, in order. */
  private *pieces(job: Job<T>): Generator<[SavePart, string]> {
    for (const d of job.docs) for (const piece of this.chunks(job, d)) yield [d.part, piece];
  }

  /** One part encoded, a piece of about CHUNK characters at a time. */
  private *chunks(job: Job<T>, d: Doc): Generator<string> {
    let s = d.pieces[0];
    for (let k = 0; k < d.n; k++) {
      s += '[';
      const out = job.out[d.from + k];
      for (let i = 0; i < out.length;) {
        const first = i;
        let length = s.length;
        do {
          length += out[i].length + (i ? 1 : 0);
          i++;
        } while (i < out.length && length < CHUNK);
        if (first) s += ',';
        s += out.slice(first, i).join(',');
        if (length >= CHUNK) { yield s; s = ''; }
      }
      s += ']' + d.pieces[k + 1];
    }
    yield s;
  }
}
