// In-game HUD (DOM overlay): money, wanted stars, health/armor, weapon, radar, feeds, chat.
import { VEHICLES, WEAPONS } from '../../shared/packs';
import { nitroOf } from '../../shared/garage';
import { type GearView, Mode, type PlayerInfo, type YouState } from '../../shared/protocol';
import { Hotbar } from './hotbar';
import { LevelBadge } from './levelBadge';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  parent?.appendChild(e);
  return e;
};

const pumpLabels = { filling: 'Filling', busy: 'Busy', offline: 'Offline', full: 'Full' };

function fuelGauge(you: YouState): string {
  if (you.fuel === undefined) return '';
  const label = you.pump ? pumpLabels[you.pump] : you.fuel <= 10 ? 'Reserve' : 'Fuel';
  return `<div class="hud-fuel${you.fuel <= 20 ? ' low' : ''}"><span>${label}</span><div class="bar"><div style="width:${you.fuel}%"></div></div>${you.fuel}%</div>`;
}

export class Hud {
  readonly root: HTMLElement;
  readonly radar: HTMLCanvasElement;
  private clock: HTMLElement;
  private cash: HTMLElement;
  /** Your level and XP (hud/levelBadge.ts). */
  private level: LevelBadge;
  private bank: HTMLElement;
  private fine: HTMLElement;
  private stars: HTMLElement;
  private weapon: HTMLElement;
  private ammo: HTMLElement;
  private veh: HTMLElement;
  /** What's in your bag: how many things, how full (server game/items). */
  private bagEl: HTMLElement;
  private hp: HTMLElement;
  private ar: HTMLElement;
  private hurt!: HTMLElement;
  private feed: HTMLElement;
  private note: HTMLElement;
  private chat: HTMLElement;
  private chatInput: HTMLInputElement | null = null;
  private flight: HTMLElement;
  private prompt: HTMLElement;
  private big: HTMLElement;
  private score: HTMLElement;
  readonly bigmap: HTMLElement;
  readonly bigmapCanvas: HTMLCanvasElement;
  private shownCash = 0;
  /** The weapon slots along the foot of the screen (hud/hotbar.ts). */
  readonly hotbar: Hotbar;
  onChat: (text: string) => void = () => {};

  constructor() {
    this.root = document.getElementById('hud')!;
    this.root.innerHTML = '';
    // Badly hurt: blood-red edges round the screen, under everything else on the HUD.
    this.hurt = el('div', 'hud-hurt', this.root);
    // The right-hand column: clock, cash and stars at the top, the weapon at the foot on desktop;
    // in touch play the two sit side by side along the top (style.css body.touch .hud-right), out
    // of the right thumb's way.
    const right = el('div', 'hud-right', this.root);
    const tr = el('div', 'hud-tr', right);
    this.clock = el('div', 'hud-clock', tr);
    this.cash = el('div', 'hud-cash', tr);
    this.bank = el('div', 'hud-bank', tr);
    this.fine = el('div', 'hud-bank', tr);
    this.fine.style.color = '#ffbf73';
    this.fine.hidden = true;
    this.level = new LevelBadge(tr);
    this.stars = el('div', 'hud-stars', tr);
    for (let i = 0; i < 5; i++) el('i', '', this.stars).textContent = '★';
    this.feed = el('div', 'hud-feed', right);
    const br = el('div', 'hud-br', right);
    this.weapon = el('div', 'hud-weapon', br);
    this.ammo = el('div', 'hud-ammo', br);
    this.veh = el('div', 'hud-veh', br);
    this.bagEl = el('div', 'hud-bag', br);
    this.bagEl.hidden = true;
    const bl = el('div', 'hud-bl', this.root);
    const mapWrap = el('div', 'hud-map', bl);
    this.radar = el('canvas', '', mapWrap);
    this.radar.width = this.radar.height = 220;
    const bars = el('div', 'bars', bl);
    const hpBar = el('div', 'bar hp', bars); this.hp = el('div', '', hpBar);
    const arBar = el('div', 'bar ar', bars); this.ar = el('div', '', arBar);
    this.note = el('div', 'hud-note', this.root);
    this.chat = el('div', 'hud-chat', this.root);
    this.prompt = el('div', 'hud-prompt', this.root);
    this.prompt.hidden = true;
    this.flight = el('div','hud-flight',this.root);
    this.flight.hidden = true;
    const outcomes = el('div', 'hud-outcomes', this.root);
    this.big = el('div', 'hud-big', outcomes);
    this.big.hidden = true;
    this.score = el('div', 'hud-score', this.root);
    this.score.hidden = true;
    this.bigmap = el('div', 'hud-bigmap', this.root);
    this.bigmap.hidden = true;
    this.bigmapCanvas = el('canvas', '', this.bigmap);
    this.hotbar = new Hotbar(this.root);
    this.root.hidden = false;
  }

  /** Writes to the DOM only when a value actually changed (avoids per-frame style/layout work). */
  private last = new Map<string, string>();
  private put(key: string, value: string, apply: (v: string) => void): void {
    if (this.last.get(key) === value) return;
    this.last.set(key, value);
    apply(value);
  }

  setFines(due: number, court = ''): void {
    this.fine.hidden = !due && !court;
    this.fine.textContent = [court, due ? `Fines due $${due.toLocaleString('en-US')}` : ''].filter(Boolean).join(' · ');
  }

  /** A trade offer waiting for you in the inventory (hud/inventory). */
  setBag(b: GearView): void {
    this.hotbar.setBag(b);
    this.put('bag', b.offer ? `Offer from ${b.offer.name}` : '', (v) => { this.bagEl.textContent = v; this.bagEl.hidden = !v; });
    this.bagEl.classList.toggle('full', !!b.offer);
  }

  update(you: YouState, clock: string, seen: boolean): void {
    this.put('clock', clock, (v) => { this.clock.textContent = v; });
    this.hotbar.update(you);
    this.shownCash += (you.cash - this.shownCash) * 0.2;
    if (Math.abs(you.cash - this.shownCash) < 1) this.shownCash = you.cash;
    this.put('cash', `$${Math.round(this.shownCash).toLocaleString('en-US')}`, (v) => { this.cash.textContent = v; });
    this.level.update(you.xp ?? 0, (lv) => this.notify(`Level ${lv}`, 'level'));
    this.put('bank', you.bank > 0 ?`Bank $${you.bank.toLocaleString('en-US')}` : '', (v) => { this.bank.textContent = v; this.bank.hidden = !v; });
    this.put('stars', `${you.wl}:${you.wl > 0 && seen}`, () => {
      [...this.stars.children].forEach((s, i) => s.classList.toggle('on', i < you.wl));
      this.stars.classList.toggle('flash', you.wl > 0 && seen);
    });
    this.put('hp', `${Math.max(0, Math.min(100, you.hp))}%`, (v) => { this.hp.style.width = v; });
    // Under HURT_FROM health the edges go red, deeper the closer to dying (not once you're down).
    const hurt = you.mode === Mode.Dead || you.hp <= 0 ? 0 : Math.max(0, Math.min(1, (HURT_FROM - you.hp) / HURT_FROM));
    // It throbs with a heartbeat, quicker the nearer to death (BEAT_SLOW s a beat at HURT_FROM, BEAT_FAST at 0).
    this.put('hurt', hurt > 0 ? (0.45 + 0.55 * hurt).toFixed(2) : '0', (v) => {
      this.hurt.style.setProperty('--hurt', v);
      this.hurt.style.setProperty('--beat', `${(BEAT_SLOW - (BEAT_SLOW - BEAT_FAST) * hurt).toFixed(2)}s`);
      this.hurt.classList.toggle('on', v !== '0');
    });
    this.put('ar', `${Math.max(0, Math.min(100, you.ar))}%`, (v) => {
      this.ar.style.width = v;
      (this.ar.parentElement as HTMLElement).style.visibility = you.ar > 0 ? 'visible' : 'hidden';
    });
    const held = you.w[you.wi];
    const vt = you.vt >= 0 ? VEHICLES[you.vt] : null;
    const mounted = vt?.weapons?.length && you.mode === Mode.Driver;
    let name = '', ammo = '';
    if (mounted) name = vt!.name;
    else if (held) {
      const spec = WEAPONS[held[0]];
      name = spec.name;
      // What's in the magazine, then what's carried besides; reloading while a fresh one goes in.
      // Thrown things are counted, one in hand and the rest (no magazine, no reload).
      ammo = spec.clip === 0 ? '' : spec.kind === 'thrown' ? `× ${held[2] + held[1]}` : you.rl > 0 ? `<span class="reloading">Reloading</span><small> / ${held[1]}</small>` : `${held[2]}<small> / ${held[1]}</small>`;
    }
    this.put('weapon', name, (v) => { this.weapon.textContent = v; });
    this.put('ammo', ammo, (v) => { this.ammo.innerHTML = v; });
    // A mount also shows its wind (gallop left), in 5% steps so the bar isn't rewritten every frame.
    const wind = vt && you.st >= 0 ? `<div class="bar veh"><div style="width:${Math.round(you.st * 20) * 5}%;background:#e8c46a"></div></div>` : '';
    // A nitrous kit (shared/garage.ts): what's left in the bottle, in 5% steps.
    const nos = vt ? nitroOf(vt, you.vmods) : undefined;
    const bottle = nos ? `<div class="bar veh"><div style="width:${Math.round(((you.vmods?.nitro ?? 0) / nos.seconds) * 20) * 5}%;background:#4fb3ff"></div></div>` : '';
    const count = you.fellowPassengers;
    const riders = count === undefined ? '' : ` · ${count} other passenger${count === 1 ? '' : 's'}`;
    this.put('veh', vt ? `${vt.name}${riders}<div class="bar veh"><div style="width:${Math.round(you.vhp * 100)}%"></div></div>${wind}${bottle}${fuelGauge(you)}` : '', (v) => { this.veh.innerHTML = v; });
    // Down (systems/revive.ts): the time left for someone (or a paramedic) to get you up, and the way
    // out: the action held to respawn, its ring filling while it's held.
    const down = you.mode === Mode.Dead ? you.down ?? 0 : 0, gu = down ? you.gu ?? 0 : 0;
    this.put('big', down ? `down ${down} ${gu}` : String(you.mode), () => {
      if (down) {
        this.big.hidden = false;
        this.big.className = 'hud-big down';
        const line = el('div', 'hud-big-line');
        line.append(`${Math.floor(down / 60)}:${String(down % 60).padStart(2, '0')}`);
        const hold = el('div', 'hud-hold');
        hold.innerHTML = `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="track"/><circle cx="18" cy="18" r="15" class="fill" pathLength="100" stroke-dasharray="${Math.round(gu * 100)} 100"/></svg>`;
        hold.append(gu > 0 ? 'Respawning…' : 'Hold to respawn');
        const word = el('div', '');
        word.textContent = 'DOWN';
        this.big.replaceChildren(el('div', 'hud-big-stack'));
        this.big.firstElementChild!.append(word, line, hold);
      } else if (you.mode === Mode.Dead) { this.big.hidden = false; this.big.className = 'hud-big wasted'; this.big.textContent = 'WASTED'; }
      else if (you.mode === Mode.Busted) { this.big.hidden = false; this.big.className = 'hud-big busted'; this.big.textContent = 'BUSTED'; }
      else this.big.hidden = true;
    });
  }

  feedLine(text: string, kind: string): void {
    const d = el('div', kind, this.feed);
    d.textContent = text;
    setTimeout(() => d.remove(), 7000);
    while (this.feed.children.length > 6) this.feed.firstElementChild?.remove();
  }

  notify(text: string, kind: string): void {
    const d = el('div', kind, this.note);
    d.textContent = text;
    setTimeout(() => d.remove(), 3500);
    while (this.note.children.length > 3) this.note.firstElementChild?.remove();
  }

  chatLine(text: string): void {
    const d = el('div', 'line', this.chat);
    d.textContent = text;
    if (this.chatInput) this.chat.insertBefore(d, this.chatInput); // Moving the focused input would fire blur.
    setTimeout(() => d.remove(), 12000);
    while (this.chat.querySelectorAll('.line').length > 8) this.chat.querySelector('.line')?.remove();
  }

  /** Opens the chat input; `onDone` runs when it closes. A key opens it a moment later (so the T
   *  isn't typed into it); a tap focuses it at once, inside the touch, or a phone won't show its keyboard. */
  openChat(onDone: () => void, now = false): void {
    if (this.chatInput) return;
    const input = el('input', '', this.chat);
    input.maxLength = 160;
    input.placeholder = 'Say something…';
    input.enterKeyHint = 'send';
    this.chatInput = input;
    if (now) input.focus(); else setTimeout(() => input.focus(), 0);
    const close = (send: boolean) => {
      this.chatInput = null; // Removing a focused input can synchronously fire blur.
      input.remove();
      if (send && input.value.trim()) this.onChat(input.value.trim());
      onDone();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') close(true);
      if (e.key === 'Escape') close(false);
    });
    input.addEventListener('blur', () => { if (this.chatInput === input) close(false); });
  }

  /** What the action key is called on the device in use (game.ts: a controller's button, or the
   *  first key it's bound to). */
  actionKey: () => string = () => 'E';

  /** The action prompt ("Talk · Name"), led by the action key; null hides it. */
  setFlight(text: string): void {
    this.put('flight',text,v => {
      this.flight.hidden = !v;
      this.flight.textContent = v;
    });
  }

  setPrompt(text: string | null, binding?: string): void {
    const key = text ? binding ?? this.actionKey() : '';
    // (Redrawn when the key changes too: picking up a controller, or rebinding.)
    this.put('prompt', text ? `${key}\n${text}` : '', (v) => {
      this.prompt.hidden = !v;
      if (v) { const kbd = document.createElement('kbd'); kbd.textContent = key; this.prompt.replaceChildren(kbd, text!); }
    });
  }

  showScore(on: boolean, players: PlayerInfo[], code: string): void {
    this.score.hidden = !on;
    if (!on) return;
    const labels = ['Player', 'Level', 'Cash', 'Frags', 'Earned', 'Felonies', 'Deaths', 'Wanted', 'Ping'];
    const rows = [...players].sort((a, b) => b.cash - a.cash).map((p) => {
      const cells = [`<span class="sw" style="background:${p.color}"></span>${esc(p.name)}`, p.lv ?? 1,
        '$' + p.cash.toLocaleString('en-US'), p.frags, '$' + p.earned.toLocaleString('en-US'),
        p.felonies, p.deaths, '★'.repeat(p.wl) || '–', p.ping + 'ms'];
      return '<tr>' + cells.map((value, i) => `<td data-stat="${labels[i]}">${value}</td>`).join('') + '</tr>';
    }).join('');
    const headers = labels.map(label => `<th>${label}</th>`).join('');
    this.score.innerHTML = `<table><thead><tr>${headers}</tr></thead><tbody>${rows}</tbody></table><div class="code">Room code <b>${esc(code)}</b> · Esc for invite links</div>`;
  }
}

/** Health (of 100) below which the screen's edges start to go red. */
const HURT_FROM = 30;
/** Seconds a heartbeat of the red edges lasts: just under HURT_FROM, and at death's door. */
const BEAT_SLOW = 1.3, BEAT_FAST = 0.42;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
