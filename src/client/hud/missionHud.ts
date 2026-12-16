// Job panel (giver, objective, timer, progress), job result banner, gang respect bars, and the
// room's mode / round results.
import { FACTIONS, GANGS, type GameMode, MODES } from '../../shared/packs';
import type { MissionInfo, PlayerInfo, YouState } from '../../shared/protocol';

const el = (tag: string, cls: string, parent: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent.appendChild(e);
  return e;
};
const gang = (id: string) => FACTIONS.find((f) => f.id === id);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Round the total first so 59.96 seconds carries to 1:00.0.
function tagTime(seconds: number, digits: number): string {
  const scale = 10 ** digits, units = Math.round(seconds * scale);
  return `${clock(units / scale)}.${String(units % scale).padStart(digits, '0')} it`;
}

export class MissionHud {
  private panel: HTMLElement;
  private rampKey = '';
  private title: HTMLElement;
  private objective: HTMLElement;
  private meta: HTMLElement;
  /** A story mission's need (MissionInfo.meter): its name and a bar. */
  private need: HTMLElement;
  private needName: HTMLElement;
  private needFill: HTMLElement;
  private banner: HTMLElement;
  private failed: MissionInfo | null = null;
  private bannerTimer?: number;
  private respect: HTMLElement;
  private bars: HTMLElement[] = [];
  private modeLine: HTMLElement;
  private results: HTMLElement;
  private nextRound: HTMLElement;
  private resultTimer?: number;
  private mission: MissionInfo | null = null;
  mode: GameMode = MODES[0];
  round = 1;

  constructor(root: HTMLElement) {
    this.panel = el('div', 'hud-mission', root);
    this.title = el('div', 'hm-title', this.panel);
    this.objective = el('div', 'hm-obj', this.panel);
    this.meta = el('div', 'hm-meta', this.panel);
    this.need = el('div', 'hm-need', this.panel);
    this.needName = el('span', '', this.need);
    this.needFill = el('i', '', el('b', '', this.need));
    this.need.hidden = true;
    this.panel.hidden = true;
    // Objective text wraps as the mission or viewport changes. Reserve its actual
    // bottom edge without polling layout in the frame loop.
    const reserve = new ResizeObserver(() => {
      const bottom = this.panel.offsetTop + this.panel.offsetHeight;
      root.style.setProperty('--mission-bottom', bottom ? (bottom + 8) + 'px' : '0px');
    });
    reserve.observe(this.panel);
    reserve.observe(root);
    const outcomes = root.querySelector<HTMLElement>('.hud-outcomes') ?? root;
    this.banner = el('div', 'hud-banner', outcomes);
    this.banner.hidden = true;
    const tr = root.querySelector('.hud-tr') as HTMLElement;
    this.respect = el('div', 'hud-respect', tr);
    for (const g of GANGS) {
      const row = el('div', 'hr-row', this.respect);
      const sw = el('i', '', row);
      sw.style.background = gang(g)?.color ?? '#888';
      const bar = el('div', 'hr-bar', row);
      this.bars.push(el('div', '', bar));
      row.title = gang(g)?.name ?? g;
    }
    this.modeLine = el('div', 'hud-mode', tr);
    this.results = el('div', 'hud-results', outcomes);
    this.results.hidden = true;
    this.nextRound = el('div', 'hres-next', this.results);
  }

  setMission(m: MissionInfo | null, result?: 'passed' | 'failed'): void {
    // Retry pins a marker. Wait for the server to start the failed mission again.
    if (m && !m.guide && this.failed && m.title === this.failed.title && m.who === this.failed.who && m.giver === this.failed.giver) {
      this.clearBanner();
    }
    this.rampKey = '';
    const previous = this.mission;
    const started = m && !previous;
    // A story mission (server game/story) names who it's for; a pass or fail of one says "mission".
    const story = !!(m ?? this.mission)?.who;
    this.mission = m;
    // A story mission between objectives (a scene playing) shows nothing.
    this.panel.hidden = !m || (!!m.who && !m.objective);
    if (m) {
      const g = gang(m.giver);
      this.title.textContent = `${m.who ?? (g ? g.name : 'Kill Frenzy')} · ${m.title}`;
      this.title.style.color = m.color ?? g?.color ?? '#ff5a4f';
      this.objective.textContent = m.objective;
      this.need.hidden = !m.meter;
      if (m.meter) {
        this.needName.textContent = m.meter[0];
        this.needFill.style.width = `${Math.round(m.meter[1] * 100)}%`;
        this.need.classList.toggle('urgent', m.meter[1] >= 0.8);
      }
      // Gang work is briefed by its caller on the phone (hud/talk.ts); a kill-frenzy crate has no
      // one to say it, so its brief shows here.
      if (started && !g && m.brief) this.flash(m.brief, 'brief', 6000);
    }
    if (result) {
      this.flash(story ? (result === 'passed' ? 'MISSION PASSED' : 'MISSION FAILED') : result === 'passed' ? 'JOB DONE!' : 'JOB FAILED', result, 3000);
      if (result === 'failed') this.failed = previous;
    }
  }

  private clearBanner(): void {
    window.clearTimeout(this.bannerTimer);
    this.banner.hidden = true;
    this.failed = null;
  }

  private flash(text: string, kind: string, ms: number): void {
    this.clearBanner();
    this.banner.hidden = false;
    this.banner.className = `hud-banner ${kind}`;
    this.banner.textContent = text;
    this.bannerTimer = window.setTimeout(() => this.clearBanner(), ms);
  }

  /** Use the job panel without changing the phone or story mission state. */
  private ramp(r: YouState['ramp']): void {
    if (this.mission && !this.mission.guide) return;
    if (!r) {
      if (this.rampKey) this.setMission(this.mission);
      return;
    }
    const key = [r.kind, r.stand, r.active, r.seconds, r.hold, r.pay].join('/');
    if (this.rampKey === key) return;
    this.rampKey = key;
    const bags = r.kind === 'bags';
    this.panel.hidden = false;
    this.title.textContent = 'Stand ' + r.stand + ' · ' + (bags ? 'Baggage' : 'Fuel');
    this.title.style.color = '#ffd21f';
    this.objective.textContent = !r.active ? (bags ? 'Enter the marked tractor' : 'Enter the marked fuel truck')
      : r.hold ? (bags ? 'Loading' : 'Refueling') + ' · Stay stopped'
      : bags ? 'Stop at the rear hold' : 'Stop by the wing';
    this.meta.textContent = '$' + r.pay + ' · ' + (r.hold ? r.hold + 's left' : clock(Math.max(0, r.seconds)) + (r.active ? ' to deliver' : ' to claim'));
    this.meta.classList.toggle('urgent', r.seconds <= 10);
    this.need.hidden = true;
  }

  /** Per-frame: timer, progress, respect, mode score. */
  update(serverNow: number, respect: number[], me: PlayerInfo | undefined, players: PlayerInfo[] = [], ramp?: YouState['ramp']): void {
    this.ramp(ramp);
    if (this.mission && !this.rampKey) {
      const m = this.mission, rest = m.ends ? (m.ends - serverNow) / 1000 : NaN;
      // A story clock runs on past 0: how late you are.
      const late = !!m.who && rest < 0;
      const left = late ? Math.floor(-rest) : Number.isNaN(rest) ? -1 : Math.max(0, Math.ceil(rest));
      const time = late ? `LATE +${clock(left)}` : left >= 0 ? clock(left) : '';
      const text = [time, m.progress ?? ''].filter(Boolean).join(' · ');
      if (this.meta.textContent !== text) this.meta.textContent = text;
      this.meta.classList.toggle('urgent', late || (left >= 0 && left <= 10));
    }
    respect.forEach((r, i) => {
      const bar = this.bars[i];
      if (!bar) return;
      const w = `${Math.abs(r) / 2}%`, left = r >= 0 ? '50%' : `${50 - Math.abs(r) / 2}%`;
      if (bar.style.width !== w) { bar.style.width = w; bar.style.left = left; bar.className = r < -40 ? 'bad' : r > 40 ? 'good' : ''; }
    });
    const line = this.mode.score === 'none' ? ''
      : this.mode.score === 'tag' ? this.tagLine(serverNow, me, players)
      : `${this.mode.name} · ${this.mode.score === 'frags' ? me?.frags ?? 0 : `$${(me?.earned ?? 0).toLocaleString('en-US')}`} / ${this.mode.score === 'frags' ? this.mode.target : `$${this.mode.target.toLocaleString('en-US')}`}`;
    if (this.modeLine.textContent !== line) this.modeLine.textContent = line;
    this.modeLine.classList.toggle('it', this.mode.score === 'tag' && !!me && me.id === this.it);
  }

  /** Tag: who's it, the clock, and your own time as it. */
  private tagLine(serverNow: number, me: PlayerInfo | undefined, players: PlayerInfo[]): string {
    if (!this.it) return 'Tag · waiting for another player';
    const left = Math.max(0, Math.ceil((this.ends - serverNow) / 1000));
    const who = me && me.id === this.it ? "YOU'RE IT" : `${players.find((p) => p.id === this.it)?.name ?? '?'} is it`;
    return `Tag · ${clock(left)} left · ${who} · your time ${clock(me?.itS ?? 0)}`;
  }

  /** Tag: who's it (player id) and when the round ends (server ms). */
  it = 0;
  private ends = 0;

  setMode(id: string, round: number, ends = 0, it = 0, meId = 0): void {
    // The round result arrives before the new mode state. Only the server
    // knows which round starts next. Same-round Tag updates also arrive here.
    if (!this.results.hidden) {
      if (this.mode.id !== id) this.results.hidden = true;
      else if (round > this.round) this.nextRound.textContent = `Round ${round} starting…`;
    }
    this.mode = MODES.find((m) => m.id === id) ?? MODES[0];
    this.round = round;
    this.ends = ends;
    if (it && it !== this.it && it === meId) this.flash("YOU'RE IT!", 'it', 3000);
    this.it = it;
  }

  showRound(winner: string, standings: [string, number][]): void {
    const money = this.mode.score === 'earned', tag = this.mode.score === 'tag';
    this.results.hidden = false;
    this.results.innerHTML = '';
    el('div', 'hres-title', this.results).textContent = tag ? `${winner} wins tag! Least time it.` : `${winner} wins the ${this.mode.name.toLowerCase()}!`;
    // A single tick can separate two players within the same tenth.
    const close = tag && standings.some(([, score], i) => {
      const previous = standings[i - 1]?.[1];
      return i > 0 && previous !== score && Math.round(previous * 10) === Math.round(score * 10);
    });
    for (const [name, score] of standings) {
      const row = el('div', 'hres-row', this.results);
      el('span', '', row).textContent = name;
      el('b', '', row).textContent = money ? `$${score.toLocaleString('en-US')}` : tag ? tagTime(score, close ? 2 : 1) : String(score);
    }
    this.nextRound.textContent = 'Next round starting…';
    this.results.appendChild(this.nextRound);
    window.clearTimeout(this.resultTimer);
    this.resultTimer = window.setTimeout(() => { this.results.hidden = true; }, 8000);
  }
}
