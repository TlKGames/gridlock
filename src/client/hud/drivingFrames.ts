import type { ViewMode } from '../game/viewMode';

const views: ViewMode[] = ['top', 'first', 'chase'];
const windowSize = 256;

/** Frame intervals from the same timestamps as the FPS display. A switch belongs to
 * the interval following the first draw in the new view. Keep it out of steady p95. */
export class DrivingFrames {
  private samples: Record<ViewMode, number[]> = { top: [], first: [], chase: [] };
  private count = { top: 0, first: 0, chase: 0 };
  private last?: ViewMode;
  private from?: ViewMode;
  private at = 0;
  private moving = false;
  private switches = 0;
  private worst = 0;
  private latest = '';

  frame(now: number, view?: ViewMode, moving = true): void {
    if (view && this.last) {
      const ms = now - this.at;
      if (this.from) {
        this.switches++;
        this.worst = Math.max(this.worst, ms);
        this.latest = `${this.from} → ${this.last} ${ms.toFixed(1)} ms`;
      } else if (this.moving) {
        this.samples[this.last][this.count[this.last]++ % windowSize] = ms;
      }
    }
    this.from = view && this.last !== view ? this.last : undefined;
    this.last = view;
    this.moving = moving;
    this.at = now;
  }

  lines(): string[] {
    const times: string[] = [], tails: string[] = [];
    for (const view of views) {
      const a = this.samples[view];
      if (!a.length) continue;
      const sorted = a.slice().sort((x, y) => x - y);
      const p95 = sorted[Math.ceil(a.length * 0.95) - 1];
      if (a.length >= 100) {
        const tail = sorted.slice(-Math.ceil(a.length / 100));
        const mean = tail.reduce((sum, ms) => sum + ms, 0) / tail.length;
        tails.push(`${view} ${mean.toFixed(1)} ms`);
      }
      times.push(`${view} ${p95.toFixed(1)} ms (${a.length})`);
    }
    const lines = times.length ? ['Driving p95  ' + times.join(' · ')] : [];
    if (tails.length) lines.push('Slowest 1% mean  ' + tails.join(' · '));
    if (this.switches) lines.push(`Last switch  ${this.latest} · worst ${this.worst.toFixed(1)} ms in ${this.switches}`);
    return lines;
  }
}
