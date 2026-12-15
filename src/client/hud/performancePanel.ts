import { DrivingFrames } from './drivingFrames';
import type { Quality } from '../render/scene';
import type { ViewMode } from '../game/viewMode';
import { lengthText } from '../game/units';
import type { WebGLInfo } from 'three';
import { type PlayerNet, SNAP_EVERY, TICK_BUDGET_MS, TICK_HZ, type RoomPerformance } from '../../shared/protocol';

/** 'on' or 'off'; front/screens/settings.ts sets it too. */
export const PERFORMANCE_KEY = 'gridlock.performance';
const KEY = PERFORMANCE_KEY;

/** One player's connection: ping, how far behind they see the others, how far the server pulled
 *  them back (and how often), the longest their browser went quiet on inputs, the longest wait for a
 *  snapshot, and the ticks the server held them for a late input or ran them on a stale one. */
function netLine(n: PlayerNet): string {
  return `  ${n.name.padEnd(14).slice(0, 14)} ping ${n.rtt} · behind ${n.delay} ms · pulled ${lengthText(n.snap, 1)}`
    + `${n.snaps ? ` (${n.snaps}×)` : ''} · input gap ${n.stall} ms · snapshot gap ${n.gap} ms`
    + `${n.dropped ? ` · dropped ${n.dropped} inputs` : ''}`
    + `${n.held || n.stale ? ` · held ${n.held} · stale ${n.stale} ticks` : ''}`;
}

export class PerformancePanel {
  private panel = document.createElement('pre');
  private start = 0;
  private lastFrame = 0;
  private frames = 0;
  private worst = 0;
  private peakHeap = 0;
  private snapshots = 0;
  private lastSnapshot = 0;
  private room?: RoomPerformance;
  private roomAt = 0;
  private recent: { at: number; frame: number; gc: number; gap: number; queue: number; room?: RoomPerformance }[] = [];
  private worstRoom?: RoomPerformance;

  /** Full sample for the pause menu, including individual connections. */
  details = '';
  private reserve: ResizeObserver;

  constructor(parent: HTMLElement) {
    this.panel.className = 'performance-panel';
    this.panel.setAttribute('aria-label', 'Game performance');
    this.panel.hidden = true;
    try { this.panel.hidden = localStorage.getItem(KEY) !== 'on'; } catch { /* storage unavailable */ }
    parent.append(this.panel);
    // Keep the compass below the readout when it wraps or is toggled.
    this.reserve = new ResizeObserver(() => {
      const bottom = this.panel.offsetTop + this.panel.offsetHeight;
      parent.style.setProperty('--perf-bottom', (bottom + 4) + 'px');
    });
    this.reserve.observe(this.panel);
    this.reset();
    document.addEventListener('visibilitychange', this.reset);
  }

  get enabled(): boolean { return !this.panel.hidden; }

  toggle(): void {
    this.panel.hidden = this.enabled;
    try { localStorage.setItem(KEY, this.enabled ? 'on' : 'off'); } catch { /* storage unavailable */ }
    this.peakHeap = 0;
    this.reset();
  }

  private driving?: DrivingFrames;
  private preset?: Quality;
  private gc = 0;
  private gap = 0;
  private queue = 0;

  private reset = (): void => {
    this.driving = this.enabled ? new DrivingFrames() : undefined;
    this.start = this.lastFrame = this.frames = this.worst = this.snapshots = this.lastSnapshot = 0;
    this.room = undefined;
    this.recent.length = 0;
    this.gc = this.gap = this.queue = 0;
    this.worstRoom = undefined;
    this.details = this.panel.textContent = this.enabled ? 'Measuring performance…' : '';
  };

  snapshot(): void {
    if (!this.enabled || !this.start || document.hidden) return;
    this.snapshots++;
    this.lastSnapshot = performance.now();
  }

  server(sample: RoomPerformance): void {
    if (!this.enabled || document.hidden) return;
    this.gc = Math.max(this.gc, sample.gcMs ?? 0);
    this.gap = Math.max(this.gap, sample.gapMs ?? 0);
    this.queue = Math.max(this.queue, sample.queueMs ?? 0);
    this.room = sample;
    if (!this.worstRoom || sample.worstMs > this.worstRoom.worstMs) this.worstRoom = sample;
    this.roomAt = performance.now();
  }

  frame(now: number, info: WebGLInfo, ping: number, preset: Quality, moving: boolean, drivingView?: ViewMode): void {
    if (!this.enabled || document.hidden) return;
    if (this.preset !== preset) {
      this.preset = preset;
      this.driving = new DrivingFrames();
    }
    this.driving?.frame(now, drivingView, moving);
    if (!this.start) { this.start = this.lastFrame = now; return; }
    this.frames++;
    this.worst = Math.max(this.worst, now - this.lastFrame);
    this.lastFrame = now;
    const elapsed = now - this.start;
    if (elapsed < 1000) return;
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    const heap = memory && Math.round(memory.usedJSHeapSize / 1048576);
    this.peakHeap = Math.max(this.peakHeap, heap ?? 0);
    const room = now - this.roomAt < 3000 ? this.room : undefined;
    while (this.recent.length && this.recent[0].at <= now - 60000) this.recent.shift();
    this.recent.push({ at: now, frame: this.worst, room: this.worstRoom, gc: this.gc, gap: this.gap, queue: this.queue });
    let worstFrame = 0, peakGc = 0, peakGap = 0, peakQueue = 0;
    let slowest: RoomPerformance | undefined;
    for (const sample of this.recent) {
      worstFrame = Math.max(worstFrame, sample.frame);
      peakGc = Math.max(peakGc, sample.gc);
      peakGap = Math.max(peakGap, sample.gap);
      peakQueue = Math.max(peakQueue, sample.queue);
      if (sample.room && (!slowest || sample.room.worstMs > slowest.worstMs)) slowest = sample.room;
    }
    const age = this.lastSnapshot ? Math.round(Math.max(0, now - this.lastSnapshot)) + ' ms ago' : 'waiting';
    const fps = this.frames * 1000 / elapsed;
    const population = Object.entries(slowest?.budget?.population ?? {}).sort((a, b) => b[1][1] - a[1][1])[0];
    const rate = fps.toFixed(fps < 10 ? 1 : 0);
    const pingMs = ping ? Math.round(ping) + ' ms' : '…';
    this.panel.textContent = `${rate} FPS · Ping ${pingMs}
Tick ${room ? room.meanMs.toFixed(1) + ' ms' : '…'} · Heap ${heap === undefined ? '—' : heap + ' MiB'}`;
    this.details = [
      `${fps.toFixed(fps < 10 ? 1 : 0)} FPS · ${(elapsed / this.frames).toFixed(1)} ms/frame · 1m worst ${Math.round(worstFrame)} ms`,
      ...(this.driving?.lines() ?? []),
      `Browser JS heap  ${heap === undefined ? 'unavailable' : heap + ' MiB · peak ' + this.peakHeap + ' MiB'}`,
      `Renderer  ${info.render.calls} draws · ${info.render.triangles.toLocaleString()} triangles · ${info.memory.geometries} geometries · ${info.memory.textures} textures`,
      `Network  ${Math.round(this.snapshots * 1000 / elapsed)}/${TICK_HZ / SNAP_EVERY} snapshots/s · last ${age} · ping ${ping ? Math.round(ping) + ' ms' : '…'}`,
      room ? `Room  ${room.tickHz}/${TICK_HZ} ticks/s · ${room.meanMs.toFixed(1)} ms/tick · 1m worst ${slowest?.worstMs ?? 0} ms` : 'Room  waiting for sample',
      ...(room?.budget ? [`Room ticks over ${TICK_BUDGET_MS} ms  ${room.budget.late} / ${room.budget.ticks} in last sample`] : []),
      ...(room?.budget?.extraSnapshots ? [`Overdue updates sent between regular ticks  ${room.budget.extraSnapshots}`] : []),
      ...(population && slowest?.worstPhase?.name === 'Population'
        ? [`Population peak in that sample  ${population[0]} · ${population[1][1]} ms`] : []),
      ...(room && slowest?.worstPhase && slowest.worstMs > TICK_BUDGET_MS
        ? [`Slowest tick  ${slowest.worstPhase.name} took ${slowest.worstPhase.ms} ms of ${slowest.worstMs} ms${slowest.cpuMs === undefined ? '' : ` · CPU ${slowest.cpuMs} ms`}`] : []),
      ...(room ? [`Room JS heap  ${room.heapMiB} MiB · ${room.peds} people · ${room.vehicles} vehicles${room.backlogMs === undefined ? '' : ` · backlog ${room.backlogMs} ms`}`] : []),
      ...(room?.transport ? [`Socket RTT ${room.transport.heartbeatMs ?? '…'} ms · outbound wait ${room.transport.workerWaitMs} ms · queued ${Math.ceil(room.transport.queuedBytes / 1024)} KiB · send compressed/plain ${room.transport.deflateSendMs}/${room.transport.plainSendMs} ms`] : []),
      ...(room?.gcMs !== undefined ? [`Room 1m peaks  GC ${peakGc} ms · timer gap ${peakGap} ms${room.queueMs === undefined ? '' : ` · message wait ${peakQueue} ms`}`] : []),
      ...(room?.net?.length ? ['Players (last 2 s)', ...room.net.map(netLine)] : []),
    ].join('\n');
    this.start = now;
    this.frames = this.worst = this.snapshots = 0;
    this.gc = this.gap = this.queue = 0;
    this.worstRoom = undefined;
  }

  remove(): void {
    document.removeEventListener('visibilitychange', this.reset);
    this.reserve.disconnect();
    this.panel.parentElement?.style.removeProperty('--perf-bottom');
    this.panel.remove();
  }
}
