// The cabinet you're standing at, its screen filling the bar games' box (hud/arcadeScreen.ts). While
// nobody's playing it runs its attract mode; a coin (the server says yes and hands back the game's
// seed, game/arcadeState.ts) starts a game, stepped 60 times a second by the keys or the pad; at game
// over a score that makes the table asks for your initials, arcade style, and goes back to the server
// with them (systems/arcade.ts).
import type { RacerState } from '../../shared/arcade/racer';
import type { Sound } from '../audio/sound';
import { RaceAudio } from './racer/audio';
import { type ArcadeGame, type ArcadeRow, type PadIn, placeOf, STEP } from '../../shared/arcade/types';
import { type ArcadePlay, takeArcadePlay } from '../game/arcadeState';
import { focused } from '../game/gamepad';
import { readPad } from '../game/padGuard';
import { Demo, drawAttract } from './attract';
import { ARCADE_LOOKS } from './index';
import { Link } from './link';
import { scoreText, text } from './pixelFont';

export type CabMode = 'attract' | 'coin' | 'wait' | 'play' | 'initials' | 'over';

export interface CabinetCtx {
  audio?: Sound['out'];
  table: number;
  game: ArcadeGame;
  rows: () => ArcadeRow[];
  /** What a play costs, as the cabinet prints it ("$1"). */
  price: string;
  /** The score (and initials, when it makes the table) back to the server. */
  score: (play: number, score: number, initials: string) => void;
  /** The rest of what goes to the server: a two-player cabinet's start, inputs and leaving. */
  op: (m: { op: string; n?: number; s?: string }) => void;
  /** The box's side should redraw (the mode changed). */
  changed: () => void;
}

/** How long a two-player cabinet waits for a second player before starting with one (s). */
const JOIN_WAIT = 8;

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789. ';
const MOVE = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS']);
const BTN_A = new Set(['Space', 'Enter', 'KeyZ', 'KeyJ']);
const BTN_B = new Set(['KeyX', 'KeyK', 'ShiftLeft', 'ShiftRight']);

class Cabinet {
  private audio?: RaceAudio;
  private blur = () => {
    this.keys.clear();
    this.presses = [];
    this.silence();
  };

  private silence(): void {
    this.audio?.stop();
    this.audio = undefined;
  }
  mode: CabMode = 'attract';
  private demo: Demo;
  private state: unknown = null;
  private play = 0;
  private acc = 0;
  private t = 0;
  private last = 0;
  private overFor = 0;
  private final = 0;
  private place = -1;
  private letters = [0, 0, 0];
  private pos = 0;
  private releaseStart = false;
  private keys = new Set<string>();
  private presses: string[] = [];
  private padWas = { up: false, down: false, left: false, right: false, a: false, b: false };
  private raf = 0;
  private seen = false;
  /** A game for several: the link to the other machines, and the steps run. */
  private link: Link | null = null;
  private k = 0;
  /** Waiting for others: when the window shuts (this.t), how many are in, whether you can start it. */
  private waitEnd = 0;
  private seated = 1;
  /** You put the first coin in: you can start it without waiting for more. */
  host = false;
  private goSent = false;
  private down = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (this.mode !== 'play' && this.mode !== 'initials' && this.mode !== 'wait') return;
    if (MOVE.has(e.code) || BTN_A.has(e.code) || BTN_B.has(e.code)) e.preventDefault();
    if (!e.repeat && this.mode !== 'play') this.presses.push(e.code);
  };
  private up = (e: KeyboardEvent) => { this.keys.delete(e.code); };

  constructor(public ctx: CabinetCtx) {
    this.demo = new Demo(ctx.game, ctx.table * 7919 + 1);
    window.addEventListener('keydown', this.down, true);
    window.addEventListener('keyup', this.up, true);
    window.addEventListener('blur', this.blur);
    this.raf = requestAnimationFrame((ms) => this.frame(ms));
  }

  stop(): void {
    // Walking away from a game for several: the others play on (or stop waiting for you).
    this.blur();
    window.removeEventListener('blur', this.blur);
    takeArcadePlay(this.ctx.table);
    if (this.mode !== 'attract' && this.mode !== 'over') this.ctx.op({ op: 'arcLeave' });
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.down, true);
    window.removeEventListener('keyup', this.up, true);
  }

  /** Coin in (or joining someone's game): wait for the server's seed. */
  coin(): void { if (this.mode === 'attract' || this.mode === 'over') { takeArcadePlay(this.ctx.table); this.coinT = this.t; this.set('coin'); } }
  private coinT = 0;

  /** Don't wait for more players (only the first coin's player can). */
  go(): void { if (this.mode === 'wait' && this.host && !this.goSent) { this.goSent = true; this.ctx.op({ op: 'arcGo' }); } }

  /** Waiting for others: the server's count of who's in and how long's left. */
  private waiting(p: ArcadePlay): void {
    this.play = p.play; this.seated = p.seated ?? 1; this.host = !!p.host;
    this.waitEnd = this.t + (p.left ?? JOIN_WAIT);
    if (this.mode !== 'wait') { this.goSent = false; this.presses = []; this.set('wait'); } else this.ctx.changed();
  }

  private begin(p: ArcadePlay): void {
    const { game, table } = this.ctx, seats = p.seats ?? 1;
    this.play = p.play;
    this.state = game.start(p.seed, seats);
    this.link = seats > 1 ? new Link(table, p.seat ?? 0, seats, (n, s) => this.ctx.op({ op: 'arcIn', n, s })) : null;
    this.k = 0; this.acc = 0; this.presses = [];
    // Starting a linked race and confirming the vehicle share a button.
    this.releaseStart = game.id === 'racer' && ([...BTN_A].some(c => this.keys.has(c)) || padState().a);
    this.set('play');
  }

  /** A shared game's steps: as many as real time's due and every seat's inputs are in for. */
  private stepLinked(dt: number, link: Link): void {
    const { game } = this.ctx, inp = this.input();
    let moved = false;
    while (this.acc >= STEP && !game.over(this.state)) {
      link.feed(this.k, inp);
      const io = link.take(this.k);
      if (!io) break;
      for (const seat of link.justGone) game.leave?.(this.state, seat);
      game.step(this.state, io[0], io.slice(1));
      this.k++; this.acc -= STEP; moved = true;
    }
    link.waited(dt, moved);
    link.flush(!moved);
  }

  private set(m: CabMode): void { this.mode = m; this.ctx.changed(); }

  private frame(ms: number): void {
    const cv = document.querySelector<HTMLCanvasElement>(`canvas.arc-cv[data-t="${this.ctx.table}"]`);
    if (!cv) { if (this.seen) { stopCabinet(); return; } this.raf = requestAnimationFrame((m) => this.frame(m)); return; }
    this.seen = true;
    const dt = this.last ? Math.min(0.1, (ms - this.last) / 1000) : 0;
    this.last = ms;
    this.update(dt);
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    this.draw(g);
    this.raf = requestAnimationFrame((m) => this.frame(m));
  }

  private input(): PadIn {
    const k = this.keys, pad = padState();
    const action = [...BTN_A].some(c => k.has(c)) || pad.a;
    if (!action) this.releaseStart = false;
    const jump = this.ctx.game.id === 'route' && k.has('KeyC');
    const x = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0) + pad.x;
    const y = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) + pad.y;
    return {
      x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)),
      a: jump || (action && !this.releaseStart), b: jump || [...BTN_B].some((c) => k.has(c)) || pad.b,
    };
  }

  /** The pad's presses since last frame, as key codes (for the initials). */
  private padPresses(): void {
    const p = padState();
    const now = { up: p.y < -0.5, down: p.y > 0.5, left: p.x < -0.5, right: p.x > 0.5, a: p.a, b: p.b };
    const code = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', a: 'Space', b: 'KeyX' } as const;
    for (const k of Object.keys(now) as (keyof typeof now)[]) if (this.mode !== 'play' && now[k] && !this.padWas[k]) this.presses.push(code[k]);
    this.padWas = now;
  }

  private update(dt: number): void {
    const { game } = this.ctx;
    this.t += dt;
    this.padPresses();
    if (this.mode === 'attract' || this.mode === 'coin') {
      this.demo.advance(dt);
      if (this.mode === 'coin') {
        const p = takeArcadePlay(this.ctx.table);
        if (p?.wait) this.waiting(p);
        else if (p) this.begin(p);
        // (The machine didn't take it: no money, or too far away. The server's said why.)
        else if (this.t - this.coinT > 4) this.set('attract');
      }
    } else if (this.mode === 'wait') {
      // Others can join; the first player's button (or the time running out) starts it with who's in.
      const p = takeArcadePlay(this.ctx.table);
      if (p && !p.wait) { this.begin(p); return; }
      if (p) this.waiting(p);
      if (this.presses.splice(0).some((c) => BTN_A.has(c)) || this.t > this.waitEnd) this.go();
      if (this.t > this.waitEnd + 6) { this.t = 0; this.set('attract'); }
    } else if (this.mode === 'play') {
      this.acc = Math.min(this.acc + dt, 0.25);
      if (this.link) this.stepLinked(dt, this.link);
      else {
        const inp = this.input();
        while (this.acc >= STEP && !game.over(this.state)) { this.acc -= STEP; game.step(this.state, inp); }
      }
      if (game.id === 'racer' && this.ctx.audio && focused()) {
        this.audio ??= new RaceAudio(this.ctx.audio);
        this.audio.update(this.state as RacerState, this.link?.seat ?? 0);
      }
      if (game.over(this.state)) {
        this.silence();
        this.final = game.score(this.state, this.link?.seat ?? 0);
        this.link = null;
        this.place = placeOf(this.ctx.rows(), this.final);
        this.presses = [];
        if (this.place >= 0) { this.letters = [0, 0, 0]; this.pos = 0; this.set('initials'); }
        else this.finish('');
      }
    } else if (this.mode === 'initials') {
      for (const c of this.presses.splice(0)) {
        const n = LETTERS.length;
        if (c === 'ArrowUp' || c === 'KeyW') this.letters[this.pos] = (this.letters[this.pos] + 1) % n;
        else if (c === 'ArrowDown' || c === 'KeyS') this.letters[this.pos] = (this.letters[this.pos] + n - 1) % n;
        else if ((c === 'ArrowLeft' || c === 'KeyA' || BTN_B.has(c)) && this.pos > 0) this.pos--;
        else if (c === 'ArrowRight' || c === 'KeyD' || BTN_A.has(c)) {
          if (this.pos < 2) { this.pos++; this.letters[this.pos] = this.letters[this.pos - 1]; }
          else { this.finish(this.letters.map((i) => LETTERS[i]).join('')); return; }
        }
      }
    } else if (this.mode === 'over') {
      this.demo.advance(dt);
      this.overFor -= dt;
      if (this.overFor <= 0) { this.t = 0; this.set('attract'); }
    }
  }

  private finish(initials: string): void {
    this.ctx.score(this.play, this.final, initials);
    this.overFor = 4;
    this.set('over');
  }

  private draw(g: CanvasRenderingContext2D): void {
    const { game, price } = this.ctx, { w, h } = game, rows = this.ctx.rows(), hi = rows[0]?.s ?? 0;
    const blink = Math.floor(this.t * 3) % 2 === 0;
    if (this.mode === 'attract') { drawAttract(g, game, this.demo, rows, this.t, price); return; }
    if (this.mode === 'coin') {
      g.fillStyle = '#05060c'; g.fillRect(0, 0, w, h);
      text(g, 'CREDIT 1', w / 2, h / 2 - 20, '#ffffff', 2, 'center');
      if (blink) text(g, 'GET READY', w / 2, h / 2 + 10, game.colors.accent, 1, 'center');
      return;
    }
    if (this.mode === 'wait') {
      g.fillStyle = '#05060c'; g.fillRect(0, 0, w, h);
      const max = game.players ?? 1;
      text(g, `${this.seated} OF ${max} PLAYERS IN`, w / 2, h / 2 - 44, '#ffffff', 2, 'center');
      text(g, 'MORE CAN JOIN IN', w / 2, h / 2 - 12, game.colors.main, 1, 'center');
      text(g, `${Math.max(0, Math.ceil(this.waitEnd - this.t))}`, w / 2, h / 2 + 4, '#ffffff', 3, 'center');
      if (blink && this.host) text(g, 'BUTTON A STARTS NOW', w / 2, h / 2 + 36, game.colors.accent, 1, 'center');
      return;
    }
    if (this.state) ARCADE_LOOKS[game.id]?.draw(g, this.state, hi, this.link?.seat ?? 0);
    g.fillStyle = 'rgba(5,6,12,0.72)';
    if (this.mode === 'play') return;
    g.fillRect(0, 0, w, h);
    if (this.mode === 'initials') {
      text(g, this.place === 0 ? 'NEW TOP SCORE!' : 'GREAT SCORE!', w / 2, 60, game.colors.accent, 2, 'center');
      text(g, scoreText(this.final), w / 2, 92, '#ffffff', 2, 'center');
      text(g, 'ENTER YOUR INITIALS', w / 2, 140, '#c8d0ec', 1, 'center');
      for (let i = 0; i < 3; i++) {
        const x = w / 2 - 45 + i * 36;
        const on = i === this.pos;
        if (i <= this.pos) text(g, LETTERS[this.letters[i]], x, 166, on && !blink ? '#05060c' : on ? game.colors.main : '#ffffff', 4);
        g.fillStyle = on ? game.colors.main : '#41485a';
        g.fillRect(x, 198, 20, 3);
      }
      return;
    }
    text(g, 'GAME OVER', w / 2, h / 2 - 24, game.colors.main, 3, 'center');
    text(g, scoreText(this.final), w / 2, h / 2 + 12, '#ffffff', 2, 'center');
  }
}

/** The pad in use's stick (or d-pad) and its A and X buttons, through the guard against stray
 *  devices (game/padGuard.ts); untouched while another window has the focus (game/gamepad.ts). */
function padState(): PadIn {
  const pad = focused() ? readPad() : null;
  if (!pad) return { x: 0, y: 0, a: false, b: false };
  const dz = (v: number) => (Math.abs(v) < 0.25 ? 0 : v);
  const btn = (i: number) => !!pad.buttons[i];
  const x = dz(pad.axes[0] ?? 0) + (btn(15) ? 1 : 0) - (btn(14) ? 1 : 0);
  const y = dz(pad.axes[1] ?? 0) + (btn(13) ? 1 : 0) - (btn(12) ? 1 : 0);
  return { x, y, a: btn(0), b: btn(2) };
}

let cur: Cabinet | null = null;

/** The cabinet open in the box (started the first time its screen's asked for). */
export function cabinet(ctx: CabinetCtx): Cabinet {
  if (cur && cur.ctx.table === ctx.table) { cur.ctx = ctx; return cur; }
  cur?.stop();
  return (cur = new Cabinet(ctx));
}

/** The box shut: the cabinet's loop and keys stop. */
export function stopCabinet(): void { cur?.stop(); cur = null; }
