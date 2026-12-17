import { fishPicture,tacklePicture } from './fieldArt';
// Your cell phone: slides up at the bottom right like a handset (P / LB). Home has Contacts (people
// and gangs whose number you have: call to ask for work), Messages (texts), Voicemail (messages
// left on missed calls, played as a call) and Bank. A gang calling pops it up
// with Answer / Decline. Arrows + Enter work it, Backspace goes back, P / Esc puts it away; WASD
// still walks you while it's out. The server decides everything (missions/cell.ts).
import { TOPICS, type Encounter, type SocialReply, type SocialRequest } from '../../shared/conversations';
import './conversations.css';
import { UNIVERSE, STORY, CHATTER, CALLERS, FACTIONS, GANG_CALLERS, GANGS, RESPECT, RULES, VEHICLES } from '../../shared/packs';
import type { CarCover } from '../../shared/packs/characters';
import { callable } from '../../shared/sim/kinds';
import { CoverApp, type CoverSend } from './phoneCover';
import { PHONE_BANK, type C2S, type S2C, type YouState } from '../../shared/protocol';
import type { NavCmd } from '../game/input';
import { CrewApp, type CrewSend, PLAYER } from './phoneCrew';
import { SellowApp, type SellowSend } from './phoneSellow';
import { OrdersApp, orderShop, type OrderSend } from './phoneOrders';
import { OMeApp } from './phoneOMe';
import { StreetApp } from './phoneStreet';
import { localLoops } from './raceRows';
import { BailApp } from './phoneBail';
import { Keypad } from './phoneKeypad';
import { gridStep } from './phoneNav';
import { faceOf } from '../render/faceThumbs';
import type { SnotifyApp } from './snotify';

const PERSONAL_TOPICS = [...TOPICS, 'Wellbeing'] as const;
import type { ReelDeal } from './phoneReel';
type Screen = 'reel' | 'grow' | 'chapters' | 'topics' | 'journal' | 'note' | 'resident' | 'home' | 'contacts' | 'messages' | 'read' | 'voicemail' | 'bank' | 'cars' | 'bag' | 'sellow' | 'keypad' | 'snotify' | 'ring' | 'talk' | 'player' | 'insure' | 'orders' | 'bail' | 'street' | 'ome';
export interface Text { from: string; body: string; read: boolean; at: string }
type Parts = [string, string, number][];
interface Voicemail { from: string; parts: Parts; heard: boolean; at: string }
/** The Bank app's deposits: everything on you, or a set amount. */
const DEPOSITS = ['all', '100', '500', '1000'];
/** Columns in the home screen's grid of apps (style.css .ph-apps). */
const COLS = 3;
/** On its side (in a vehicle): six across (style.css .phone.landscape .ph-apps). */
const COLS_WIDE = 6;

const APPS: { id: Screen; label: string; glyph: string }[] = [
  { id: 'contacts', label: 'Contacts', glyph: '☎' },
  { id: 'messages', label: 'Messages', glyph: '✉' },
  { id: 'chapters', label: 'Story', glyph: '★' },
  { id: 'grow', label: 'Grow', glyph: '♧' },
  { id: 'voicemail', label: 'Voicemail', glyph: '◉' },
  { id: 'bank', label: 'Bank', glyph: '$' },
  { id: 'ome', label: 'O-Me', glyph: '↗' },
  { id: 'cars', label: 'Cars', glyph: '⛟' },
  { id: 'insure', label: 'Insurance', glyph: '⛨' },
  { id: 'reel', label: 'Reel Deal', glyph: '🎣' },
  { id: 'bag', label: 'Bag', glyph: '▤' },
  { id: 'sellow', label: '', glyph: '⌂' },
  { id: 'orders', label: '', glyph: '▣' },
  { id: 'street', label: 'Races', glyph: '⚑' },
  { id: 'bail', label: 'Bail', glyph: '⚖' },
  { id: 'keypad', label: 'Keypad', glyph: '#' },
  { id: 'snotify', label: 'Snotify', glyph: '♫' },
];
/** A caller as the phone shows them: a gang, a person (packs/calls.ts), in their gang's color. */
/** The apps this universe has (no insurer, no Insurance app; no robot fleet, no delivery app), the
 *  property and delivery apps under their own names. */
const apps = () => APPS.filter((a) => (a.id !== 'street' || localLoops().length) && (a.id !== 'grow' || !!UNIVERSE.grow) && (a.id !== 'chapters' || STORY.length) && (a.id !== 'insure' || RULES.insurer) && (a.id !== 'orders' || orderShop()) && (a.id !== 'bail' || RULES.bail))
  .map((a) => (a.id === 'sellow' ? { ...a, label: RULES.listings.name } : a.id === 'orders' ? { ...a, label: orderShop()!.app } : a));
const gangOf = (id: string) => Object.entries(GANG_CALLERS).find(([, crew]) => crew.includes(id))?.[0] ?? id;
const FRIEND_NAMES = new Map<string, string>();
const gangName = (g: string) => FRIEND_NAMES.get(g) ?? CALLERS.find((c) => c.id === g)?.name ?? FACTIONS.find((f) => f.id === g)?.name ?? g;
const gangColor = (g: string) => (g.startsWith('dancer:') ? '#e04e8c' : FACTIONS.find((f) => f.id === gangOf(g))?.color ?? '#ccc');
/** The caller's face, big, on the ringing and in-call screens (not for a number dialed on the keypad). */
const callFace = (g: string) => {
  const known = CALLERS.some((c) => c.id === g) || FACTIONS.some((f) => f.id === g) || FRIEND_NAMES.has(g);
  const face = known ? faceOf(g) : '';
  return face ? `<img class="ph-face" src="${face}" alt="" style="border-color:${gangColor(g)}">` : '';
};
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const $ = (n: number) => `$${n.toLocaleString('en-US')}`;

export class Phone {
  private root = document.createElement('div');
  private screenEl: HTMLElement;
  private clockEl: HTMLElement;
  reel?:ReelDeal;
  refreshReel(){if(this.isOpen && this.screen==='reel'){this.sel=0;this.screenEl.scrollTop=0;this.draw();}}
  private screen: Screen = 'home';
  private sel = 0;
  private texts: Text[] = [];
  private voicemails: Voicemail[] = [];
  /** People whose number you have (the server's list). */
  private people: string[] = [];
  private get questions() { return this.topics?.wellbeing ? PERSONAL_TOPICS : TOPICS; }
  private topics?: Extract<SocialReply, { t: 'topics' }>;
  private until = 0;
  private grow?: import('../../shared/grow').GrowReply;
  private chapters: Extract<S2C, { t: 'chapters' }>['entries'] = [];
  private book?: Extract<SocialReply, { t: 'journal' }>;
  private note?: Encounter;
  private resident?: [number, string];
  private called = '';
  inReach: (ped: number) => boolean = () => true;
  private reading = 0;
  private ringing = '';
  private talk = { gang: '', text: '', until: 0 };
  private you: YouState | null = null;
  private clock = '';
  private keys = (e: KeyboardEvent) => this.onKey(e);
  /** Sends answer / decline / dial to the server; `ring` plays the ringtone. */
  send: (m: Extract<C2S, { t: 'ome' | 'pay' }> | import('../../shared/grow').GrowRequest | Extract<C2S, { t: 'chapters' }> | SocialRequest | { t: 'call'; accept: boolean } | { t: 'dial'; gang: string } | { t: 'cheat'; number: string } | Parameters<SellowSend>[0]
    | { t: 'buy'; kind: 'deposit'; id: string; place: number }
    | { t: 'callcar'; model: number } | CoverSend | OrderSend | Parameters<CrewSend>[0]) => void = () => {};
  /** The vehicle types you own (your profile's garage), for the Cars app. */
  garage: () => number[] = () => [];
  /** Your car insurance (the profile's), for the Insurance app. */
  coverOf: () => CarCover | undefined = () => undefined;
  readonly cover = new CoverApp((m) => this.send(m), () => this.garage(), () => this.coverOf());
  /** The delivery app (hud/phoneOrders.ts). */
  readonly orders = new OrdersApp((m) => this.send(m));
  private readonly ome = new OMeApp(m => this.send(m), () => this.you?.bank ?? 0);
  private readonly street = new StreetApp();
  /** The Bail app (hud/phoneBail.ts): pays from your bank. */
  private readonly bail = new BailApp(() => this.you?.bank ?? 0);
  /** What you own that can be brought to you (shared/sim/kinds.ts callable: rigs and wagons too),
   *  and your horses, which come on their own (server systems/mounts.ts callHorse). */
  private cars(): number[] { return [...new Set(this.garage())].filter((i) => VEHICLES[i] && (callable(VEHICLES[i]) || !!VEHICLES[i].comesWhenCalled)); }
  private keypad = new Keypad();
  /** The property app (hud/phoneSellow.ts); its `mark` is set by the game. */
  readonly sellow = new SellowApp((m) => this.send(m));
  /** The other players in the room, in your contacts (hud/phoneCrew.ts). */
  readonly crew = new CrewApp((m) => this.send(m));
  /** The Bag app puts the phone away and opens your inventory (hud/inventory), set by the game. */
  openBag: () => void = () => {};
  /** The app on screen that runs itself (nav and draw). */
  private market() {
    const s = this.screen;
    return s === 'ome' ? this.ome : s === 'street' ? this.street : s === 'sellow' ? this.sellow : s === 'player' ? this.crew : s === 'insure' ? this.cover : s === 'orders' ? this.orders : s === 'bail' ? this.bail : null;
  }
  /** The music app (hud/snotify.ts), set by the game. */
  snotify: SnotifyApp | null = null;
  ring: () => void = () => {};
  /** Whether a key is bound to a game action: those always reach the game, so the keyboard keeps
   *  driving and walking with the phone out (it's clicked with the mouse, or browsed on a pad). */
  gameKey: (code: string) => boolean = () => false;
  /** A text arrived while the phone was away. */
  onText: (from: string) => void = () => {};
  /** Any text arriving: the chirp. */
  textTone: () => void = () => {};
  /** Plays a voicemail (hud/talk.ts, down a cell line). */
  playVoicemail: (parts: Parts) => void = () => {};
  /** Cuts the call on the line short (hud/talk.ts), set by the game. */
  hangUp: () => void = () => {};

  /** On a call (it rang and you answered, or you rang them): hang up, any time. */
  endCall(): void {
    if (this.screen !== 'talk') return;
    this.hangUp();
    this.talk.until = 0;
    if (this.isOpen) this.close();
  }

  constructor(parent: HTMLElement) {
    this.root.className = 'phone';
    this.root.innerHTML = '<div class="ph-bar"><span class="ph-clock"></span><span class="ph-signal"><i></i><i></i><i></i><i></i></span></div><div class="ph-screen"></div><div class="ph-home-bar"></div>';
    this.screenEl = this.root.querySelector('.ph-screen')!;
    this.clockEl = this.root.querySelector('.ph-clock')!;
    this.root.addEventListener('mousedown', (e) => e.stopPropagation());
    // The home bar goes back a screen (home: puts the phone away), for touch, where there's no Backspace.
    this.root.querySelector('.ph-home-bar')!.addEventListener('click', () => this.back());
    this.keypad.call = (number) => { this.send({ t: 'cheat', number }); this.talk = { gang: number, text: 'Calling…', until: performance.now() + 8000 }; this.go('talk'); };
    parent.appendChild(this.root);
  }

  get isOpen(): boolean { return this.root.classList.contains('open'); }

  /** A wheel turn over the game (px) while the phone's open scrolls it (one over the phone itself
   *  scrolls it already); true if it was open. */
  wheel(dy: number): boolean {
    if (!this.isOpen) return false;
    this.screenEl.scrollTop += dy;
    return true;
  }

  /** Texts not read or voicemails not heard yet (the touch phone button shows a dot). */
  get unread(): boolean { return this.texts.some((t) => !t.read) || this.voicemails.some((v) => !v.heard); }

  /** Whether the phone has the controls: browsing it does. A call ringing or on the line doesn't
   *  (the handset just shows who it is), so you keep driving or walking. */
  get capturing(): boolean { return this.isOpen && this.screen !== 'ring' && this.screen !== 'talk'; }

  /** A call ringing on screen: the controller's D-pad, A and B pick Answer / Decline (game/input.ts);
   *  on the keyboard Enter answers and Backspace declines. */
  get ringingNow(): boolean { return this.isOpen && this.screen === 'ring'; }

  /** The phone button: answers a ringing call, otherwise takes the phone out or puts it away. */
  button(): void {
    if (this.ringing && this.screen === 'ring' && this.isOpen) this.answer();
    else if (this.isOpen && this.screen === 'talk') this.endCall();
    else this.toggle();
  }

  /** In a vehicle with a dash mount: the phone sits on the dash, turned on its side (wider, its apps
   *  in two rows), and turns as you get in and out. */
  get landscape(): boolean { return this.root.classList.contains('landscape'); }
  set landscape(on: boolean) {
    if (on === this.landscape) return;
    this.root.classList.toggle('landscape', on);
    this.root.classList.remove('turning');
    void this.root.offsetWidth; // restart the turn
    this.root.classList.add('turning');
  }

  toggle(): void { if (this.isOpen) this.close(); else this.open('home'); }

  open(s: Screen = 'home'): void {
    if (!this.isOpen) window.addEventListener('keydown', this.keys, true);
    this.root.classList.add('open');
    this.go(s);
  }

  close(): void {
    if (this.ringing) { this.send({ t: 'call', accept: false }); this.ringing = ''; }
    this.root.classList.remove('open', 'asking');
    window.removeEventListener('keydown', this.keys, true);
  }

  /** Server messages for the phone. */
  onMessage(m: S2C): boolean {
    if (m.t === 'ome' || m.t === 'payment') {
      this.ome.receive(m);
      if (this.isOpen && this.screen === 'ome') { this.draw(); this.screenEl.scrollTop = 0; }
      return true;
    }
    if (m.t === 'grow') {
      if (this.isOpen && this.screen === 'grow') {
        const action = this.grow?.page === m.page ? this.grow.rows[this.sel]?.action : undefined;
        this.grow = m;
        this.sel = Math.max(0, m.rows.findIndex(r => r.action === action));
        this.draw();
        if (this.sel) this.showSel('ok', true); else this.screenEl.scrollTop = 0;
      }
      return true;
    }
    if (m.t === 'chapters') {
      this.chapters = m.entries;
      if (this.isOpen && this.screen === 'chapters') { this.sel = 0; this.draw(); }
      return true;
    }
    if (m.t === 'topics') {
      if (!this.ringing && (!this.isOpen || this.screen === 'topics')) {
        this.topics = m;
        this.until = performance.now() + 9000;
        this.open('topics');
      }
      return true;
    }
    if (m.t === 'meet' && this.screen === 'topics' && this.isOpen) {
      if (m.ped !== this.topics?.ped) this.close();
      else this.until = performance.now() + 9000;
    }
    if (m.t === 'journal') {
      this.book = m;
      if (this.isOpen && (this.screen === 'journal' || this.screen === 'contacts')) this.draw();
      return true;
    }
    if (m.t === 'callback') {
      if (this.isOpen && this.screen === 'talk' && this.called === m.name) {
        this.talk.text = m.says;
        this.talk.until = performance.now() + 7000;
        this.draw();
      }
      return true;
    }
    if (m.t === 'text') {
      this.texts.unshift({ from: m.from, body: m.body, read: false, at: this.clock });
      if (this.texts.length > 40) this.texts.pop();
      this.textTone();
      if (this.isOpen && this.screen === 'messages') this.draw(); else this.onText(m.from);
      return true;
    }
    if (m.t === 'sellow') {
      this.sellow.setList(m.list, m.trends, m.open);
      // Just bought: its page, with the row that takes you there in sight.
      if (this.isOpen && this.screen === 'sellow') { this.draw(); if (m.open) this.showSel('ok', true); }
      return true;
    }
    if (m.t === 'orderOut' || m.t === 'orderHomes' || m.t === 'orderError') { this.orders.receive(m); if (this.isOpen && this.screen === 'orders') this.draw(); return true; }
    if (m.t === 'people') { this.people = m.ids; if (this.isOpen && this.screen === 'contacts') this.draw(); return true; }
    if (m.t === 'crew') { this.crew.set(m.list); if (this.isOpen && (this.screen === 'contacts' || this.screen === 'player')) this.draw(); return true; }
    if (m.t === 'crewAsk') {
      // Asked to join a crew: the phone comes out on them, unless it's busy.
      this.textTone();
      if (!this.capturing && !this.ringing) { this.crew.open(PLAYER + m.from); this.open('player'); }
      else this.onText(`${m.name} wants you in their crew`);
      return true;
    }
    if (m.t === 'voicemail') {
      this.voicemails.unshift({ from: m.from, parts: m.parts, heard: false, at: this.clock });
      if (this.voicemails.length > 20) this.voicemails.pop();
      this.textTone();
      if (this.isOpen && this.screen === 'voicemail') this.draw(); else this.onText(`${gangName(m.from)} (voicemail)`);
      return true;
    }
    if (m.t !== 'call') return false;
    if (m.state === 'ring') {
      // A player ringing (a crewmate asking you along): their name, and what they want.
      if (m.name) FRIEND_NAMES.set(m.gang, m.name);
      this.ringSub = m.sub ?? '';
      this.ringing = m.gang; this.ringT = 0; this.open('ring');
    }
    else if (m.state === 'missed') { this.ringing = ''; if (this.screen === 'ring') this.close(); }
    else {
      this.ringing = '';
      if (m.text) { this.talk = { gang: m.gang, text: m.text, until: performance.now() + 3500 }; this.open('talk'); }
      else if (this.screen === 'ring') this.close();
    }
    return true;
  }

  private ringT = 0;
  /** What a player ringing wants, under "Incoming call". */
  private ringSub = '';

  /** A voiced call on the line (hud/talk.ts): the handset shows who it is while they talk, and goes
   *  away when they're done. */
  line(who: string | null): void {
    if (who) {
      this.ringing = '';
      this.talk = { gang: who, text: 'On the line', until: Infinity };
      this.open('talk');
    } else if (this.isOpen && this.screen === 'talk') this.close();
  }

  /** Every frame: live balances, the clock, the ringtone, and calls winding up. */
  update(dt: number, you: YouState | null, clock: string): void {
    this.you = you;
    if (this.screen === 'topics' && this.isOpen && (performance.now() > this.until || !this.inReach(this.topics!.ped))) this.close();
    if (clock !== this.clock) { this.clock = clock; this.clockEl.textContent = clock; }
    if (this.ringing && (this.ringT -= dt) <= 0) { this.ringT = 3; this.ring(); }
    if (this.screen === 'talk' && this.isOpen && performance.now() > this.talk.until) this.close();
    if (this.isOpen && this.screen === 'ome' && this.ome.tick()) this.draw();
    if (this.isOpen && this.screen === 'bank') this.draw();
    if (this.isOpen && this.screen === 'snotify' && this.snotify?.tick()) this.draw();
    if (this.isOpen && this.screen === 'insure' && this.cover.tick()) this.draw();
    if (this.isOpen && this.screen === 'bail' && this.bail.tick()) this.draw();
    if (this.isOpen && this.screen === 'sellow') this.sellow.tick(dt);
  }

  refreshStreet(): void { if (this.isOpen && this.screen === 'street') this.draw(); }
  /** Snotify's music changed (a new song, play/pause), a listing photo's come, or who's doing time
   *  (hud/bailRows.ts): redraw it if it's on screen. */
  refresh(): void { if (this.isOpen && (this.screen === 'snotify' || this.screen === 'sellow' || this.screen === 'bail')) this.draw(); }

  call(g: string): void { this.send({ t: 'dial', gang: g }); this.talk = { gang: g, text: 'Calling…', until: performance.now() + 8000 }; this.open('talk'); }

  private contacts(): string[] {
    const rs = this.you?.rs ?? [];
    const social = CHATTER.topics ? ['journal', ...(this.book?.contacts.map(([id]) => 'local:' + id) ?? [])] : [];
    return [...social, ...this.crew.ids(), ...this.people, ...GANGS.filter((_, i) => (rs[i] ?? 0) >= RESPECT.cellAt), ...this.friendList.map(([id]) => id)];
  }

  /** Friends with a card game whose number you have ([id 'friend:…', name]); dialing one asks
   *  whether there's a game on. */
  private friendList: [string, string][] = [];
  setFriends(list: [string, string][]): void {
    this.friendList = list;
    for (const [id, name] of list) FRIEND_NAMES.set(id, name);
    if (this.isOpen && this.screen === 'contacts') this.draw();
  }

  private go(s: Screen): void {
    if (s === 'bag') { this.close(); this.openBag(); return; }
    this.screen = s;
    if(s==='reel')this.reel?.open();
    if (s === 'grow') { this.grow = undefined; this.send({ t: 'grow', page: 'home' }); }
    this.root.classList.toggle('asking', s === 'topics');
    if (s === 'chapters') { this.chapters = []; this.send({ t: 'chapters', op: 'list' }); }
    if (s === 'contacts' && CHATTER.topics) this.send({ t: 'journal', page: 0 });
    if (s !== 'talk') this.called = '';
    this.sel = 0;
    if (s === 'read') this.texts[this.reading].read = true;
    if (s === 'snotify') this.snotify?.reset();
    if (s === 'insure') this.cover.reset();
    if (s === 'orders') this.orders.reset();
    if (s === 'ome') this.ome.reset();
    if (s === 'street') this.street.reset();
    if (s === 'bail') this.bail.reset();
    if (s === 'sellow') this.sellow.open();
    this.draw();
    // A screen opens at its top, not wherever the last long list was left.
    this.screenEl.scrollTop = 0;
  }

  private count(): number {
    switch (this.screen) {
      case 'reel': return this.reel?.rows().length??0;
      case 'grow': return this.grow?.rows.length ?? 0;
      case 'chapters': return this.chapters.length;
      case 'topics': return this.questions.length + this.topics!.firms.length + 1;
      case 'journal': return (this.book?.entries.length ?? 0) + Number(!!this.book?.page) + Number(!!this.book?.more);
      case 'resident': return 2;
      case 'home': return apps().length;
      case 'contacts': return this.contacts().length;
      case 'messages': return this.texts.length;
      case 'voicemail': return this.voicemails.length;
      case 'ring': return 2;
      case 'bank': return DEPOSITS.length;
      case 'cars': return this.cars().length;
      default: return 0;
    }
  }

  /** A pad button or a key (arrows, Enter, Backspace) works the phone; a long list scrolls to keep
   *  the chosen row in sight, and a screen without rows (a long message) scrolls up and down. */
  nav(c: NavCmd): void {
    const was = this.screen, rows = this.screenEl.querySelectorAll('.ph-row').length;
    this.step(c);
    if (!this.isOpen) return;
    // Choosing something that opens a page in the same app (a Sellow listing) starts at its top.
    if (c === 'ok' && this.screen === was) { if (this.screenEl.querySelectorAll('.ph-row').length !== rows) this.screenEl.scrollTop = 0; return; }
    this.showSel(c, this.screen === was);
  }

  private showSel(c: NavCmd, same: boolean): void {
    const box = this.screenEl, on = box.querySelector<HTMLElement>('.ph-row.on');
    if (!on) { if (same && (c === 'up' || c === 'down')) box.scrollTop += c === 'down' ? 60 : -60; return; }
    const b = box.getBoundingClientRect(), r = on.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop -= b.top - r.top + 8;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + 8;
  }

  private step(c: NavCmd): void {
    const n = this.count();
    if (c === 'zoomOut') { this.close(); return; } // LB: the phone button puts it away
    if (this.screen === 'keypad' && this.keypad.nav(c)) { this.draw(); return; }
    if (this.screen === 'snotify' && this.snotify) { if (this.snotify.nav(c)) this.draw(); else this.go('home'); return; }
    const market = this.market();
    if (market) { if (market.nav(c)) this.draw(); else this.go(this.screen === 'player' ? 'contacts' : 'home'); return; }
    if (c === 'back') this.back();
    else if (c === 'ok') this.choose();
    else if (n && this.screen === 'topics') {
      const end = this.questions.length + 1;
      if (c !== 'up' && c !== 'down' && c !== 'right' && c !== 'left') return;
      if (n > end && (this.sel >= end || c === 'down' && this.sel >= end - 2 || c === 'up' && this.sel < 2)) {
        const forward = c === 'down' || c === 'right';
        this.sel = this.sel < end ? (forward ? end : n - 1) : (this.sel + (forward ? 1 : -1) + n) % n;
      } else this.sel = gridStep(this.sel, c, end, 2);
      this.draw();
    }
    else if (n && this.screen === 'home') { this.sel = gridStep(this.sel, c, n, this.landscape && innerWidth >= 484 ? COLS_WIDE : COLS); this.draw(); }
    else if (n && (c === 'down' || c === 'right')) { this.sel = (this.sel + 1) % n; this.draw(); }
    else if (n && (c === 'up' || c === 'left')) { this.sel = (this.sel - 1 + n) % n; this.draw(); }
  }

  private back(): void {
    if(this.screen==='reel' && this.reel?.log.back()){this.refreshReel();return;}
    if (this.screen === 'grow' && this.grow?.page !== 'home') { this.go('grow'); return; }
    if (this.screen === 'ring') { this.decline(); return; }
    if (this.screen === 'topics') this.close();
    else if (this.screen === 'note') this.go('journal');
    else if (this.screen === 'journal' || this.screen === 'resident') this.go('contacts');
    else if (this.screen === 'read') this.go('messages');
    else if (this.screen === 'player') this.go('contacts');
    else if (this.screen === 'snotify' && this.snotify?.back()) this.draw();
    else if (this.market()?.nav('back')) this.draw();
    else if (this.screen === 'talk') this.endCall();
    else if (this.screen === 'home') this.close();
    else this.go('home');
  }

  private choose(): void {
    switch (this.screen) {
      case 'reel': {
        const before=this.reel?.log.page;
        this.reel?.rows()[this.sel]?.run?.();
        if(before!==this.reel?.log.page)this.refreshReel();else this.draw();
        return;
      }
      case 'grow': {
        const panel = this.grow, r = panel?.rows[this.sel];
        if (!panel || !r) return;
        if (r.pin) { this.sellow.mark(...r.pin); this.close(); return; }
        if (/^(clear|fire|raid|tip|intercept|poach)/.test(r.action) && !window.confirm(r.title + '?')) return;
        const name = r.rename ? window.prompt('Name this batch (22 characters)') : undefined;
        if (name === null) return;
        const go = r.action.startsWith('go:');
        this.send({ t: 'grow', page: go ? r.action.slice(3) : panel.page, token: panel.token,
          action: go || r.action === 'refresh' ? undefined : r.action, name });
        return;
      }
      case 'chapters': {
        const entry = this.chapters[this.sel];
        if (entry) { this.send({ t: 'chapters', op: entry.op, id: entry.id }); this.close(); }
        break;
      }
      case 'topics': {
        const { ped, firms } = this.topics!, topic = this.questions[this.sel], firm = firms[this.sel - this.questions.length - 1];
        if (topic) this.send({ t: 'ask', ped, topic });
        else if (firm) { this.send({ t: 'ask', ped, topic: 'Offer', firm: firm[0] }); this.close(); }
        else this.close();
        break;
      }
      case 'journal': {
        if (!this.book) break;
        const { entries, page } = this.book;
        if (entries[this.sel]) { this.note = entries[this.sel]; this.go('note'); }
        else if (this.count()) {
          this.send({ t: 'journal', page: page + (page && this.sel === entries.length ? -1 : 1) });
          this.sel = 0;
          this.screenEl.scrollTop = 0;
        }
        break;
      }
      case 'resident': {
        const [id, name] = this.resident!;
        if (this.sel) { this.send({ t: 'reach', via: 'text', id }); this.go('messages'); }
        else {
          this.called = name;
          this.talk = { gang: '', text: 'Calling…', until: performance.now() + 7000 };
          this.go('talk');
          this.send({ t: 'reach', via: 'call', id });
        }
        break;
      }
      case 'home': this.go(apps()[this.sel].id); break;
      case 'bank': this.send({ t: 'buy', kind: 'deposit', id: DEPOSITS[this.sel], place: PHONE_BANK }); break;
      case 'cars': { const m = this.cars()[this.sel]; if (m !== undefined) this.send({ t: 'callcar', model: m }); break; }
      case 'contacts': {
        const g = this.contacts()[this.sel];
        if (g === 'journal') { this.go('journal'); break; }
        if (g?.startsWith('local:')) {
          this.resident = this.book?.contacts.find(([id]) => g === 'local:' + id);
          if (this.resident) this.go('resident');
          break;
        }
        if (g?.startsWith(PLAYER)) { this.crew.open(g); this.go('player'); } else if (g) this.call(g);
        break;
      }
      case 'messages': if (this.texts.length) { this.reading = this.sel; this.go('read'); } break;
      case 'voicemail': {
        const v = this.voicemails[this.sel];
        if (v) { v.heard = true; this.playVoicemail(v.parts); this.draw(); }
        break;
      }
      case 'ring': if (this.sel === 0) this.answer(); else this.decline(); break;
      default: this.back();
    }
  }

  answer(): void {
    this.send({ t: 'call', accept: true });
    this.talk = { gang: this.ringing, text: 'Connecting…', until: performance.now() + 8000 };
    this.ringing = '';
    this.go('talk');
  }

  decline(): void {
    this.send({ t: 'call', accept: false });
    this.ringing = '';
    this.close();
  }

  private onKey(e: KeyboardEvent): void {
    // A call ringing or on the line leaves the keys to the game (the arrows steer), except Enter to
    // answer and Backspace to decline; typing in a box (chat) keeps them all: it rings on.
    if (!this.capturing) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.repeat || this.screen !== 'ring' || (e.code !== 'Enter' && e.code !== 'Backspace')) return;
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Enter') this.answer(); else this.decline();
      return;
    }
    if (this.screen === 'ome' && e.target instanceof HTMLInputElement && this.root.contains(e.target)) {
      e.stopPropagation();
      if (e.code === 'Enter' || e.code === 'Escape') { e.preventDefault(); e.target.blur(); }
      return;
    }
    if (this.screen === 'keypad' && !e.repeat && this.keypad.key(e)) { e.preventDefault(); e.stopPropagation(); this.draw(); return; }
    // Naming a playlist: the keys type (Snotify takes them).
    if (this.screen === 'snotify' && this.snotify?.key(e)) { if (e.code === 'Enter' || e.code === 'Escape') this.draw(); return; }
    const map: Record<string, NavCmd> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Backspace: 'back' };
    const c = map[e.code];
    if (!c || this.gameKey(e.code)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) this.nav(c);
  }

  private draw(): void {
    const s = this.screen, sel = this.sel;
    const row = (i: number, html: string, onClick: () => void) => {
      const el = document.createElement('button');
      el.className = `ph-row${i === sel ? ' on' : ''}`;
      el.innerHTML = html;
      el.tabIndex = -1;
      el.addEventListener('click', () => { this.sel = i; onClick(); });
      return el;
    };
    const head = (title: string) => `<div class="ph-title">${esc(title)}</div>`;
    const box = this.screenEl;
    box.innerHTML = '';
    if (s === 'home') {
      const badge: Partial<Record<Screen, number>> = {
        messages: this.texts.filter((t) => !t.read).length, voicemail: this.voicemails.filter((v) => !v.heard).length,
      };
      box.innerHTML = `<div class="ph-brand">Bayhaven Mobile</div><div class="ph-apps"></div>`;
      const grid = box.querySelector('.ph-apps')!;
      apps().forEach((a, i) => {
        const n = badge[a.id] ?? 0;
        const b = row(i, `<span class="ph-icon">${a.glyph}${n ? `<b class="ph-badge">${n}</b>` : ''}</span><span>${a.label}</span>`, () => this.choose());
        b.classList.add('ph-app');
        if (a.id === 'ome') b.classList.add('ome-icon');
        grid.appendChild(b);
      });
    } else if (s === 'reel') {
      box.innerHTML=head(this.reel?.log.title??'Reel Deal')+'<div class="grow-summary">'+esc(this.reel?.summary??'')+'</div>';
      if(this.reel && this.reel.log.page!=='home'){
        const back=document.createElement('button');
        back.className='reel-back';
        back.textContent='‹ Back';
        back.onclick=()=>this.back();
        box.querySelector('.ph-title')!.prepend(back);
      }
      this.reel?.rows().forEach(({title,detail,run,item,fish,large,state},i)=>{
        const button=row(i,'<span class="ph-from">'+esc(title)+'</span><span class="ph-preview">'+esc(detail)+'</span>',()=>this.choose());
        button.classList.add(run?'reel-link':'reel-stat','reel-row');
        if(item||fish!==undefined){
          const img=new Image();img.src=fish!==undefined?fishPicture(fish):tacklePicture(item!);
          img.alt='';button.prepend(img);button.classList.add(large?'reel-plate':'reel-thumb');
        }
        if(state){
          const badge=document.createElement('strong');
          badge.textContent=state;badge.className='reel-'+state.split(' ')[0];button.appendChild(badge);
        }
        box.appendChild(button);
      });
    } else if (s === 'grow') {
      const panel = this.grow;
      box.innerHTML = head(panel?.heading ?? 'Grow') + '<div class="grow-summary">' + esc(panel?.note || (panel ? 'Select an action below' : 'Connecting…')) + '</div>';
      panel?.rows.forEach(({ title, detail, pin }, i) => {
        box.appendChild(row(i, `<span class="ph-from">${pin ? '◎ ' : ''}${esc(title)}</span><span class="ph-preview">${esc(detail)}</span>`, () => this.choose()));
      });
    } else if (s === 'chapters') {
      box.innerHTML = head('Story') + '<p class="ph-empty">Choose a mission, then enter its marker. Your crew can join by phone.</p>';
      if (!this.chapters.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">Finish a mission to unlock replay.</p>');
      this.chapters.forEach(({ op, title, detail }, i) => {
        const label = op === 'retry' ? 'Retry' : op === 'cancel' ? 'Unpin' : 'Replay';
        box.appendChild(row(i, `<span class="ph-from">${label} · ${esc(title)}</span><span class="ph-preview">${esc(detail)}</span>`, () => this.choose()));
      });
    } else if (s === 'topics') {
      const { name, firms } = this.topics!;
      box.innerHTML = head(name) + '<div class="ask-grid"></div>';
      const grid = box.lastElementChild!;
      [...this.questions, 'Goodbye'].forEach((label, i) => grid.appendChild(row(i, esc(label), () => this.choose())));
      firms.forEach(([, f], i) => box.appendChild(row(this.questions.length + 1 + i,
        `<span>${esc(f)}</span><em>Offer job</em>`, () => this.choose())));
    } else if (s === 'journal') {
      box.innerHTML = head('Conversation log');
      if (!this.book?.entries.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">Greet someone on the street to start your log.</p>');
      const entries = this.book?.entries ?? [];
      entries.forEach((e, i) => box.appendChild(row(i, `<span class="ph-from">${esc(e.name)}</span><span class="ph-preview">${esc(e.where)} · ${esc(e.when)}</span>`, () => this.choose())));
      if (this.book?.page) box.appendChild(row(entries.length, 'Newer', () => this.choose()));
      if (this.book?.more) box.appendChild(row(entries.length + Number(!!this.book.page), 'Older', () => this.choose()));
    } else if (s === 'note') {
      const e = this.note!;
      box.innerHTML = head(e.name) + `<div class="log-place">${esc(e.when)}<br>${esc(e.where)} · ${esc(e.feeling)}</div>` +
        Object.entries(e.notes).map(([k, v]) => `<div class="log-line"><b>${esc(k)}</b>${esc(v)}</div>`).join('');
    } else if (s === 'resident') {
      box.innerHTML = head(this.resident![1]);
      box.append(row(0, 'Call about work', () => this.choose()), row(1, 'Text for shift details', () => this.choose()));
    } else if (s === 'contacts') {
      box.innerHTML = head('Contacts');
      const list = this.contacts();
      if (!list.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">No numbers yet. Work the payphones for a gang until they trust you with theirs.</p>');
      list.forEach((g, i) => {
        if (g === 'journal') {
          box.appendChild(row(i, '<span>Conversation log</span><em>Read</em>', () => this.choose()));
          return;
        }
        const local = this.book?.contacts.find(([id]) => g === 'local:' + id);
        if (local) {
          box.appendChild(row(i, `<span>${esc(local[1])}</span><em>Call / text</em>`, () => this.choose()));
          return;
        }
        const p = g.startsWith(PLAYER);
        const name = p ? this.crew.name(g) ?? '' : gangName(g), color = p ? this.crew.color(g) ?? '#ccc' : gangColor(g);
        const face = faceOf(g);
        const pic = face ? `<img class="ph-face" src="${face}" alt="" style="border-color:${color}">` : `<i class="ph-dot" style="background:${color}"></i>`;
        box.appendChild(row(i, `${pic}<span>${esc(name)}</span><em>${p ? this.crew.tag(g) : 'Call'}</em>`, () => this.choose()));
      });
    } else if (s === 'messages') {
      box.innerHTML = head('Messages');
      if (!this.texts.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">No messages.</p>');
      this.texts.forEach((t, i) => box.appendChild(row(i, `<span class="ph-from${t.read ? '' : ' new'}">${esc(t.from)}<small>${esc(t.at)}</small></span><span class="ph-preview">${esc(t.body)}</span>`, () => this.choose())));
    } else if (s === 'voicemail') {
      box.innerHTML = head('Voicemail');
      if (!this.voicemails.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">No voicemail.</p>');
      this.voicemails.forEach((v, i) => box.appendChild(row(i, `<span class="ph-from${v.heard ? '' : ' new'}">${esc(gangName(v.from))}<small>${esc(v.at)}</small></span><em>Play</em>`, () => this.choose())));
    } else if (s === 'read') {
      const t = this.texts[this.reading];
      box.innerHTML = `${head(t.from)}<div class="ph-bubble">${esc(t.body)}</div><div class="ph-hint-time">${esc(t.at)}</div>`;
    } else if (s === 'bank') {
      const y = this.you;
      box.innerHTML = `${head('Harbor Trust')}<div class="ph-balance"><small>Bank balance</small><b>${$(y?.bank ?? 0)}</b></div><div class="ph-balance"><small>Cash on you</small><b>${$(y?.cash ?? 0)}</b></div>`;
      const cash = y?.cash ?? 0;
      DEPOSITS.forEach((d, i) => {
        const b = row(i, d === 'all' ? `<span>Deposit all cash</span><em>${$(cash)}</em>` : `<span>Deposit ${$(Number(d))}</span>`, () => this.choose());
        if (d === 'all' ? cash <= 0 : cash < Number(d)) b.classList.add('off');
        box.appendChild(b);
      });
    } else if (s === 'cars') {
      box.innerHTML = head('Cars');
      const cars = this.cars();
      if (!cars.length) box.insertAdjacentHTML('beforeend', '<p class="ph-empty">You don\'t own a car. Buy one from a car dealer\'s salesman.</p>');
      cars.forEach((m, i) => box.appendChild(row(i, `<span>${esc(VEHICLES[m].name)}</span><em>Bring it</em>`, () => this.choose())));
    } else if (s === 'sellow' || s === 'player' || s === 'insure' || s === 'orders' || s === 'bail' || s === 'street' || s === 'ome') {
      this.market()!.draw(box, () => this.draw());
    } else if (s === 'keypad') {
      this.keypad.draw(box, () => this.draw());
    } else if (s === 'snotify') {
      this.snotify?.draw(box, () => this.draw());
    } else if (s === 'ring') {
      const g = this.ringing;
      box.innerHTML = `<div class="ph-call">${callFace(g)}<small>Incoming call</small><b style="color:${gangColor(g)}">${esc(gangName(g))}</b>${this.ringSub ? `<small>${esc(this.ringSub)}</small>` : ''}</div><div class="ph-call-btns"></div>`;
      const btns = box.querySelector('.ph-call-btns')!;
      btns.append(row(0, 'Answer', () => this.answer()), row(1, 'Decline', () => this.decline()));
      btns.children[0].classList.add('ph-answer');
      btns.children[1].classList.add('ph-decline');
    } else if (s === 'talk') {
      // What's said shows as speech bubbles beside you (hud/talk.ts); the handset shows who.
      const g = this.talk.gang;
      box.innerHTML = `<div class="ph-call">${callFace(g)}<small>${esc(this.talk.text)}</small><b style="color:${gangColor(g)}">${esc(this.called || gangName(g))}</b></div><div class="ph-call-btns"></div>`;
      const end = row(0, 'Hang up', () => this.endCall());
      end.classList.add('ph-decline');
      box.querySelector('.ph-call-btns')!.append(end);
    }
  }
}
