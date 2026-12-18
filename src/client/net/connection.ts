// WebSocket connection to the game server.
import { type CharacterSave, UNIVERSE } from '../../shared/packs';
import { type C2S, type NetReport, PROTOCOL_VERSION, type S2C } from '../../shared/protocol';
import { addPlayTime, dropCharacter, noteGame, saveFate, saveProgress } from '../lobby/characterStore';
import { accountKey } from '../lobby/account';
import { lockedBy } from '../../shared/hardcore';
import { LastWorldRecorder } from '../front/lastWorld';

export class Connection {
  private ws: WebSocket;
  private preview = new LastWorldRecorder();
  // The renderer can submit a frame while the browser is still blocked on graphics
  // work. Wait for an existing game ping sent after that frame to make a round trip.
  private renderedAt?: number;
  firstFrame(): void { this.renderedAt = performance.now(); }

  private pingTimer?: ReturnType<typeof setInterval>;
  private handlers = new Set<(m: S2C) => void>();
  onTravel?: (code:string)=>void;
  onClose: (reason: string) => void = () => {};
  rtt = 0;
  /** The server's ended this character's game (server/fate.ts): closing is no error. */
  private ended = false;
  /** How the connection has been since the last ping (net/netStats.ts), sent with each one. */
  report?: () => NetReport;
  /** The game's code, once the server's let us in, and its name and mode as the lobby gave them. */
  private room = '';
  private about: { name?: string; mode?: string; private?: boolean } = {};

  /** `who` is the player's character (the server plays its own copy: the hello names it by id). */
  constructor(who: CharacterSave, room: string, create: boolean, mode?: string, resume = false, game: { public?: boolean; slots?: number; settings?: Partial<import('../../shared/roomSettings').RoomSettings>; gameName?: string; month?: number; days?: number } = {}) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.ws = new WebSocket(`${proto}//${location.host}/ws`);
    // Capture the most recent server clock before menu exit, refresh, tab suspension or disconnect.
    const flushPreview = () => this.preview.flush();
    window.addEventListener('pagehide', flushPreview);
    document.addEventListener('visibilitychange', flushPreview);
    this.ws.addEventListener('close', () => {
      flushPreview();
      window.removeEventListener('pagehide', flushPreview);
      document.removeEventListener('visibilitychange', flushPreview);
    });
    this.ws.onopen = () => {
      this.send({ t: 'hello', frameReady: true, v: PROTOCOL_VERSION, universe: UNIVERSE.id, room, create, mode, resume, ...game, key: accountKey(), charId: who.id });
      this.pingTimer = setInterval(() => this.send({ t: 'ping', ts: performance.now(), net: this.report?.() }), 2000);
      // Play time: every half minute in the game while it's on screen, onto the character.
      if (typeof who !== 'string') {
        let since = performance.now();
        // (Going out of sight counts the time up to then; coming back starts the clock again.)
        const tally = (on = !document.hidden) => { const now = performance.now(); if (on) addPlayTime(who.id, (now - since) / 1000); since = now; };
        const timer = setInterval(tally, 30000);
        const seen = () => { if (document.hidden) tally(true); else since = performance.now(); };
        const gone = () => tally();
        document.addEventListener('visibilitychange', seen);
        window.addEventListener('pagehide', gone);
        this.ws.addEventListener('close', () => {
          tally(); clearInterval(timer);
          document.removeEventListener('visibilitychange', seen); window.removeEventListener('pagehide', gone);
        });
      }
    };
    this.ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data as string) as S2C;
      if(m.t==='travel'){
        this.onClose=()=>{};
        try{sessionStorage.setItem('gridlock.crossing',JSON.stringify({code:m.code,id:who.id}));}catch{}
        history.replaceState(null,'','#'+m.code);
        this.close();
        this.onTravel?.(m.code);
        return;
      }
      this.preview.receive(m); // before buffering: even snapshots received during city loading count
      if (m.t === 'save') saveProgress(m.id, m.p);
      // Onto the character's list of games, with the name its host gave it and whether it's private
      // (the lobby may say it before the room's welcome arrives).
      if (m.t === 'welcome' || m.t === 'privacy') {
        if (m.t === 'welcome') this.room = m.room; else this.about = { name: m.name, mode: m.mode, private: !m.public };
        if (this.room) noteGame(who.id, this.room, this.about);
      }
      // Their story's over (One Life) or they're sent down: the connection closes without a fuss.
      // Checked out (server/checkOut.ts): the card's deleted, not kept.
      if (m.t === 'fate') { if (m.fate?.gone) dropCharacter(m.id); else saveFate(m.id, m.rules, m.fate); if (lockedBy(m.fate)) this.ended = true; }
      if (m.t === 'pong') {
        const elapsed = performance.now() - m.ts;
        this.rtt = this.rtt ? this.rtt * 0.7 + elapsed * 0.3 : elapsed;
        if (this.renderedAt !== undefined && m.ts > this.renderedAt) {
          this.renderedAt = undefined;
          this.send({ t: 'ready' });
        }
      }
      // Between the lobby letting go (on 'welcome') and the game listening, the joining messages wait
      // (and anything after them, so they're handled in order).
      if (!this.handlers.size || this.held.length) { this.held.push(m); return; }
      for (const h of this.handlers) h(m);
    };
    this.ws.onclose = () => {
      clearInterval(this.pingTimer);
      this.onClose(this.ended ? '' : 'Disconnected from server.');
    };
    this.ws.onerror = () => this.onClose('Could not reach the server.');
  }

  on(fn: (m: S2C) => void): () => void {
    this.handlers.add(fn);
    // Once the listener's done setting up (it may subscribe from its constructor).
    if (this.held.length) queueMicrotask(() => this.flush());
    return () => this.handlers.delete(fn);
  }

  private flush(): void {
    while (this.held.length && this.handlers.size) {
      const m = this.held.shift()!;
      for (const h of this.handlers) h(m);
    }
  }

  /** Messages that came while nothing was listening, for the next listener. */
  private held: S2C[] = [];

  send(m: C2S): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  close(): void {
    this.preview.flush();
    clearInterval(this.pingTimer);
    this.ws.onclose = null;
    this.ws.close();
  }
}
