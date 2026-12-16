// The race panel (server systems/races.ts; the race as last sent: hud/raceRows.ts): shown while
// you're in a race. Your place and lap, this lap's time running, your last and best, the running
// order; the countdown big in the middle on the grid, and the results when it's over.
import { distanceText } from '../game/units';
import { lapClock, type RaceView } from '../../shared/race';
import './raceHud.css';

const el = (tag: string, cls: string, parent: HTMLElement, text = '') => {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = text;
  parent.appendChild(e);
  return e;
};

export class RaceHud {
  private panel: HTMLElement;
  private head: HTMLElement;
  private place: HTMLElement;
  private times: HTMLElement;
  private order: HTMLElement;
  private count: HTMLElement;
  /** The race as last sent, and when (performance.now ms): its clock runs on between messages. */
  private race: RaceView | null = null;
  private got = 0;

  constructor(root: HTMLElement, private me: () => number, private courseName: (r: RaceView) => string) {
    this.panel = el('div', 'race-hud', root);
    // Let the status block (including a wrapping Tag line) determine our top.
    root.querySelector('.hud-tr')?.after(this.panel);
    this.head = el('div', 'rh-head', this.panel);
    this.place = el('div', 'rh-place', this.panel);
    this.times = el('div', 'rh-times', this.panel);
    this.order = el('ol', 'rh-order', this.panel);
    this.count = el('div', 'race-count', root);
  }

  set(r: RaceView | null): void { this.race = r; this.got = performance.now(); }

  /** Once a frame. */
  update(own?: { x: number; y: number; angle: number } | null): void {
    const r = this.race, mine = r?.cars.find((c) => c.pid === this.me());
    const shown = !!r && !!mine && r.phase !== 'open';
    this.panel.style.display = shown ? '' : 'none';
    const since = (performance.now() - this.got) / 1000;
    const t = r ? (r.phase === 'racing' ? r.t + since : r.t - since) : 0;
    // On the grid: the seconds to the green; then GO for a moment.
    const count = r && mine ? (r.phase === 'grid' ? (t > 3 ? 'Get ready' : String(Math.max(1, Math.ceil(t)))) : r.phase === 'racing' && t < 1.5 ? 'GO' : '') : '';
    this.count.textContent = count;
    this.count.hidden = !count;
    if (!shown || !r || !mine) return;
    const i = r.cars.indexOf(mine), lap = Math.min(r.laps, mine.lap + 1);
    this.head.textContent = `${r.raceClass ? r.raceClass.name + ' · ' : ''}${r.street?.name ?? this.courseName(r)} · ${r.phase === 'done' ? 'Finished' : `Lap ${lap} of ${r.laps}`}`;
    this.place.textContent = mine.done < 0 ? 'Out' : `P${i + 1} of ${r.cars.length}`;
    const running = r.phase === 'racing' && !mine.done ? lapClock(Math.max(0, t - mine.at) * 1000) : '';
    this.times.textContent = [running && `Lap ${running}`, mine.last && `Last ${lapClock(mine.last)}`, mine.best && `Best ${lapClock(mine.best)}`].filter(Boolean).join(' · ');
    const gate = r.street?.gates[mine.gate ?? 0];
    if (gate && own && !mine.done && r.phase === 'racing') {
      const dx = gate.x - own.x, dy = gate.y - own.y;
      const bearing = Math.atan2(dy, dx) - own.angle;
      const arrow = '↑↗→↘↓↙←↖'[(Math.round(bearing * 4 / Math.PI) + 8) % 8];
      const direction = gate.dx > 0 ? 'E' : gate.dx < 0 ? 'W' : gate.dy > 0 ? 'S' : 'N';
      const n = (mine.gate ?? 0) + 1, total = r.street!.gates.length;
      this.place.textContent = arrow + ' ' + distanceText(Math.hypot(dx, dy)) + ' · ' + direction;
      const next = r.street!.gates[n];
      const turn = next && (gate.dx !== next.dx || gate.dy !== next.dy);
      this.times.textContent = (n === total ? 'Finish' : 'Gate ' + n + '/' + total) + (turn ? ' · Then right' : ' · ' + running);
    }
    this.order.replaceChildren(...r.cars.slice(0, 10).map((c, k) => {
      const li = document.createElement('li');
      li.className = c === mine ? 'me' : '';
      const end = c.done > 0 ? lapClock(c.done) : c.done < 0 ? 'out' : c.best ? lapClock(c.best) : '';
      li.innerHTML = `<b>${k + 1}</b><span>#${c.num} ${escape(c.name)}</span><i>${end}</i>`;
      return li;
    }));
  }
}

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
