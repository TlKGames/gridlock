import { isRegion } from '../shared/regions';
import {cleanLandscape} from '../shared/landscape';
// Lobby: creates/joins rooms by short code and routes socket messages. Each room belongs to one
// universe: the creator's, or its save's. The server hosts every room in a worker thread of its own
// with that universe installed (workerRoom.ts); headless scripts host them in-process (roomHost.ts).
import type { WebSocket } from 'ws';
import { watchRoom } from './lobbyWatch';
import { type CharacterSave, MODES, type Universe } from '../shared/packs';
import { characterFor, Departures } from './lobbyJoin';
import { type C2S, PROTOCOL_VERSION, type RoomListing, type S2C } from '../shared/protocol';
import { settleForDelete } from './deleteGame';
import type { Conn } from './room';
import type { RoomHost, Seat } from './roomHost';
import { RoomOpener } from './roomOpener';
import type { Store } from './db/store';
import { memoryStore } from './db/memoryStore';
import { SAVING_DOWN, type JoinPass } from './db/types';
import { characterKey, writesDone } from './db/writeQueue';
import { GameDirectory, type Member } from './gameDirectory';
import { cleanGameName } from '../shared/roomSettings';
import { cleanDays, cleanMonth, realMonth } from '../shared/calendar';
import type { RoomLimits } from './roomAdmission';
import { socketConnection } from './socketSafety';
import { newCode, NO_CODES } from './worldOpening';

const ROOM_IDLE_MS = 10 * 60 * 1000;

export interface LobbyOptions {
  /** Every universe the server offers; rooms then run in worker threads. Without it, rooms run
   *  in-process in the installed universe only (headless scripts). */
  universes?: Map<string, Universe>;
  /** Tests and embedded hosts may supply explicit bounds; production defaults come from the environment. */
  limits?: RoomLimits;
  /** Where games and characters are kept (db/store.ts); none: the process's memory store (checks). */
  store?: Store;
}

export class Lobby {
  private rooms = new Map<string, RoomHost>();
  /** Which games are public, their modes and slots, and their hosts. */
  private games = new GameDirectory();
  /** Character ids currently in (or joining) a game, one game at a time each, and how to drop that
   *  connection: joining again takes the character over (the old line went dead, or another tab). */
  private active = new Map<string, () => void>();
  /** Characters on their way out of a game, and letting other servers have them (lobbyJoin.ts). */
  private out: Departures;
  private shuttingDown = false;
  private closing = new Map<string, Promise<void>>();
  /** Games being deleted right now: nobody joins them. */
  private deleting = new Set<string>();
  /** Rooms being opened (roomOpener.ts). */
  private opener: RoomOpener;
  readonly store: Store;

  constructor(opts: LobbyOptions = {}) {
    this.store = opts.store ?? memoryStore();
    this.opener = new RoomOpener(this.rooms, this.store, opts.universes ?? null, opts.limits);
    this.out = new Departures(this.store, (id) => this.active.has(id));
    setInterval(() => this.reap(), 60 * 1000).unref();
  }

  /** Whether a character is in (or joining) a game right now. */
  playing(id: string): boolean { return this.active.has(id); }

  /** Public games (the Multiplayer screen); with `codes`, those games, public or not. */
  list(codes?: string[]): RoomListing[] {
    return this.games.listing(this.rooms.values(), codes ? new Set(codes.map((c) => c.toUpperCase())) : undefined);
  }

  /** Deletes a saved game for its host (server/deleteGame.ts), once everyone's left: a running empty
   *  game is closed (and saved) first. Null when it's done; or why not. */
  async deleteGame(code: string, id: string, name: string): Promise<string | null> {
    if (this.deleting.has(code)) return 'That game is being deleted.';
    if (this.closing.has(code) || this.opener.busy(code)) return 'That game is saving. Try again shortly.';
    const r = this.rooms.get(code);
    if (r && r.size > 0) return `${r.size === 1 ? 'Someone is' : `${r.size} players are`} in it right now. It can be deleted once everyone has left.`;
    this.deleting.add(code);
    try {
      const rec = await this.store.world(code);
      if (rec?.deleted) return null;
      if (!rec) return 'That game isn\'t saved on this server.';
      if (rec.host !== id) return 'Only its host can delete it. You can remove it from your games.';
      if (r) await this.closeRoom(code, r);
      return await this.store.deleteWorld(code, name, settleForDelete(name));
    } finally { this.deleting.delete(code); }
  }

  stats(): { rooms: number; players: number; tickMs: number[] } {
    const rooms = [...this.rooms.values()];
    return { rooms: rooms.length, players: rooms.reduce((a, r) => a + r.size, 0), tickMs: rooms.map((r) => Math.round(r.tickMs * 100) / 100) };
  }

  private newCode(): Promise<string | null> { return newCode(this.store, (c) => this.rooms.has(c) || this.opener.busy(c)); }

  /** What the room needs to seat this character, read (and its handovers claimed) before the join
   *  reaches it, once their last game's writes have landed. */
  private async passFor(id: string, universe: string, code: string): Promise<JoinPass> {
    await writesDone(characterKey(universe, id));
    return this.store.joinPass(id, universe, code);
  }

  attach(ws: WebSocket, peer = 'unknown'): void {
    const conn: Conn = socketConnection(ws);
    let room: RoomHost | null = null;
    let seat: Seat | null = null;
    let charId: string | null = null, charUniverse = '';
    let closed = false;
    /** This player in their game's list (games.ts: who's host), and that game's code. */
    let member: Member | null = null;
    let joined = '';
    // Only a simulation worker can issue a crossing. A socket can
    // accept its own offer but cannot supply a VIN, seed or room code.
    conn.cross=async ({arrival,route,mode,settings})=>{
      const {landscape,daysPerMonth:days}=settings;
      if(closed||!charId||arrival.key!=='character:'+charId||arrival.from.code!==joined||charUniverse!=='bayhaven')return;
      // Replace a link only on a confirmed tombstone. A sleeping, full or
      // temporarily unavailable destination retains its original identity.
      if(route && (await this.store.world(route.code))?.deleted){
        route=undefined;
        if(arrival.clock)arrival.clock.fresh=true;
      }
      const code=route?.code??await this.newCode();
      if(!code||closed||this.closing.has(code)||this.deleting.has(code))return;
      const target=await this.opener.get({code,universe:charUniverse,host:charId,create:!route,landscape,mode,days,peer,initialSettings:route ? undefined : settings});
      if(closed||'error' in target||!target.deliver||this.games.full(code,target.size))return;
      const ok=await target.deliver(arrival,route?.seed??landscape.generation!.seed);
      if(ok){
        if(!route)this.games.open(code,{public:false,mode,slots:this.opener.maxPlayers(charUniverse),name:'Town '+landscape.generation!.seed});
        return code;
      }
    };
    const unlist = () => { if (member) this.games.leave(joined, member); member = null; };
    const send = (m: S2C) => conn.send(JSON.stringify(m));
    /** Lets the character go (only if it's still this connection's: a takeover moved it on). */
    const release = () => {
      if (charId && this.active.get(charId) === drop) {
        this.active.delete(charId);
        // (After this turn: a leave started right after this (drop, close) is waited for too.)
        const id = charId, u = charUniverse;
        queueMicrotask(() => this.out.letGo(id, u));
      }
      charId = null;
    };
    const reject = (reason: string, universe?: string) => {
      send({ t: 'reject', reason, ...(universe ? { universe } : {}) });
      release();
      room = null;
    };
    /** Out of the game now and the socket cut: the same character joining from a new connection. */
    const drop = () => {
      send({ t: 'reject', reason: 'This character joined from another connection.' });
      closed = true;
      const id = charId;
      release();
      unlist();
      if (room && seat !== null) this.out.left(id, room.leave(seat));
      room = null;
      seat = null;
      ws.terminate();
    };
    const handshake = setTimeout(() => { if (seat === null) ws.terminate(); }, 60_000);
    handshake.unref();
    // A cold renderer can stall the browser's automatic pong. Only a seated player
    // promising a first-frame signal gets grace. Neither pongs nor traffic renew it.
    let startup: ReturnType<typeof setTimeout> | undefined;
    let pending: string | undefined;
    ws.on('pong', data => {
      if (pending !== undefined && data.toString() === pending) pending = undefined;
    });
    const heartbeat = setInterval(() => {
      if (ws.readyState !== ws.OPEN) return;
      if (pending !== undefined) {
        if (!startup) ws.terminate();
        return;
      }
      pending = String(performance.now());
      try { ws.ping(pending); } catch { ws.terminate(); }
    }, 15_000);
    // A message that isn't an object with a string `t` (`null`, a number) is dropped; one that
    // throws anyway is logged and dropped, and the server and the socket carry on.
    ws.on('message', (raw) => {
      if (closed || ws.readyState !== ws.OPEN) return;
      let msg: C2S;
      try { msg = JSON.parse(String(raw)) as C2S; } catch { return; }
      if (!msg || typeof msg !== 'object' || typeof (msg as { t?: unknown }).t !== 'string') return;
      try { receive(msg); } catch (e) { console.error(`[lobby] message ${String(msg.t).slice(0, 24)} failed:`, e); }
    });
    /** A hello being answered (the store's reads in between): nothing else is taken meanwhile. */
    let joining = false;
    const receive = (msg: C2S) => {
      if (seat === null) {
        if (room || joining || msg.t !== 'hello') return; // still joining, or not a hello
        if (this.shuttingDown) { reject('The server is saving its rooms. Try again shortly.'); return; }
        if (msg.v !== PROTOCOL_VERSION) { send({ t: 'reject', reason: 'Version mismatch: refresh the page.' }); return; }
        if (msg.watch !== undefined) {
          // A headless monitor (lobbyWatch.ts): into a running room only, with the server's key.
          const w = watchRoom(msg.watch, msg.room, this.rooms, conn, ws);
          if ('reason' in w) { send({ t: 'reject', reason: w.reason }); return; }
          room = w.host;
          seat = w.seat;
          send({ t: 'watching', room: w.code, universe: w.host.universe, players: w.host.names() });
          return;
        }
        const universe = String(msg.universe ?? '');
        joining = true;
        // The account's character from the store (lobbyJoin.ts), then into the game.
        void characterFor(this.store, msg, universe, (id) => {
          if (closed) return undefined;
          this.active.get(id)?.(); // in a game on another connection: out of it
          charId = id;
          charUniverse = universe;
          this.active.set(id, drop);
          return this.out.pending(id);
        }).then((who) => {
          // (Gone while the store answered: it may have taken the character for this server just now.)
          if (closed) { if (!('error' in who)) this.out.letGo(who.char.id, universe); return; }
          if ('error' in who) { reject(who.error); return; }
          return enter(msg, universe, who.char);
        }).catch((err) => {
          console.error('[lobby] join failed:', err);
          if (!closed) reject(this.store.healthy() ? 'The game could not seat you. Please try joining again.' : SAVING_DOWN);
        }).finally(() => { joining = false; });
        return;
      }
      if (msg.t === 'ready') {
        clearTimeout(startup);
        startup = undefined;
        return;
      }
      // The host making the game public or private: the lobby's business, not the room's.
      if (msg.t === 'privacy') { if (member) this.games.setPublic(joined, member, !!msg.public); return; }
      // Server settings: the host's only; anyone else's never reaches the room.
      if (msg.t === 'settings' && !(member && this.games.isHost(joined, member))) return;
      // A console line goes with whether its sender hosts (whatever the client claimed).
      if (msg.t === 'console') { room!.onMessage(seat, { ...msg, host: !!(member && this.games.isHost(joined, member)) }); return; }
      room!.onMessage(seat, msg);
    };
    /** Into a game: found, reopened or started (the store read first), then seated. */
    const enter = async (msg: Extract<C2S, { t: 'hello' }>, universe: string, char: CharacterSave): Promise<void> => {
      const name = char.name;
      const wanted = String(msg.room ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      // Continue: back into that room if it's running, or open it again under the same code.
      const resume = !!msg.resume && wanted.length === 4;
      // A new game under the code it asked for, unless a running or deleted game has it (one saved
      // under it opens as itself: it's never replaced).
      const asked = !resume && !!msg.create && wanted.length === 4 && !this.rooms.has(wanted) && !(await this.store.world(wanted))?.deleted;
      const code = resume ? wanted : msg.create ? (asked ? wanted : await this.newCode()) : wanted;
      if (closed) return;
      if (code === null) { reject(NO_CODES); return; }
      // A deleted game is never opened again (server/deleteGame.ts), nor joined while it's going.
      if (this.closing.has(code)) { reject('That game is saving. Try again shortly.'); return; }
      if (this.deleting.has(code)) { reject('That game was deleted by its host.'); return; }
      // A brand-new game's host is whoever started it.
      const fresh = !!msg.create && !resume && !this.rooms.has(code) && !this.opener.busy(code) && !await this.store.codeTaken(code);
      // Only a mode there is (every member keeps it with their list of games): anything else, none.
      const mode = MODES.some((m) => m.id === msg.mode) ? msg.mode as string : undefined;
      // A brand-new game starts on the 1st of a month of its host's choosing (systems/startingMonth.ts):
      // the real month unless they picked another (a browser sends the host's; none sent, the server's).
      // Only an explicitly new game gets that default. Continue must find a live room or a
      // recoverable save; older layouts retain their calendar through Room's recovery path.
      const got = await this.opener.get({ code, create: fresh, universe, host: charId, mode, month: fresh ? cleanMonth(msg.month) ?? realMonth() : undefined,
        region: fresh && isRegion(msg.settings?.region) ? msg.settings.region : undefined,
        landscape: fresh ? cleanLandscape(msg.settings?.landscape) : undefined,
        days: fresh ? cleanDays(msg.settings?.daysPerMonth) ?? cleanDays(msg.days) : undefined, peer });
      if (closed) return;
      if ('error' in got) { reject(got.error, got.universe); return; }
      const host = got;
      const max = this.opener.maxPlayers(universe);
        this.games.open(code, {
          // Started or continued, a game's listed unless its host said private (a Continue says what
          // it was last time); opened by someone joining with its code, it's theirs to share.
          public: (!!msg.create || resume) && msg.public !== false,
          mode: mode ?? 'free',
          slots: Math.max(2, Math.min(max, Math.floor(Number(msg.slots) || max))),
          // (No name: it goes by whoever hosts it, roomSettings.ts gameName.)
          name: cleanGameName(msg.gameName),
        });
      if (this.games.full(code, host.size)) { reject('That game is full.'); return; }
      const pass = charId ? await this.passFor(charId, universe, code) : undefined;
      if (closed) return;
      room = host;
      const res = await host.join(name, conn, char, pass);
      if ('error' in res) { reject(res.error); return; }
      // (Gone meanwhile: out again, and their next join waits for what they left with.)
      if (closed) { this.out.left(char.id, host.leave(res.seat)); return; }
      seat = res.seat;
      if (msg.frameReady === true) {
        startup = setTimeout(() => ws.terminate(), 90_000);
        startup.unref();
      }
      member = { name, send };
      joined = code;
      this.games.join(code, member);
      // A new game starts with its creator's settings (a reopened one keeps its saved ones).
      if (fresh && msg.settings && this.games.isHost(code, member)) host.onMessage(seat, { t: 'settings', settings: msg.settings });
    };
    ws.on('close', () => {
      clearTimeout(handshake);
      clearTimeout(startup);
      clearInterval(heartbeat);
      closed = true;
      const id = charId;
      release();
      unlist();
      if (room && seat !== null) this.out.left(id, room.leave(seat));
      room = null;
      seat = null;
    });
  }

  private async closeRoom(code: string, host: RoomHost): Promise<void> {
    const pending = this.closing.get(code);
    if (pending) return pending;
    const closing = host.close();
    this.closing.set(code, closing);
    try { await closing; } finally { this.closing.delete(code); }
    // Saved: another server may have it now (a deploy's new one).
    await this.store.releaseWorld(code).catch((err) => console.warn(`[server] releasing ${code}:`, err));
    this.rooms.delete(code);
    this.games.forget(code);
  }

  /** Finish every room, keeping any that could not be saved available for retry. */
  async closeAll(): Promise<void> {
    this.shuttingDown = true;
    const results = await Promise.allSettled([...this.rooms].map(([code, host]) => this.closeRoom(code, host)));
    const failed = results.filter((r) => r.status === 'rejected');
    if (failed.length) {
      this.shuttingDown = false;
      throw new AggregateError(failed.map((r) => (r as PromiseRejectedResult).reason), 'Could not save every room');
    }
  }

  private reap(): void {
    const now = Date.now();
    for (const [code, r] of this.rooms) {
      if (r.size === 0 && now - r.emptySince > ROOM_IDLE_MS) {
        void this.closeRoom(code, r).catch((err) => console.warn(`[server] saving idle room ${code}:`, err));
      }
    }
  }
}
