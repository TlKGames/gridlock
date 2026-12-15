// The compass bar along the top of the screen in first and third person (PLAN.md section O): a strip
// centered on the way you're facing (the camera's on foot, the vehicle's in one), with degree ticks,
// the N/NE/E... letters and the heading under a center notch. Markers (hud/compassMarks.ts) sit at
// their bearing, the one nearest the middle with its distance; those behind you that matter wait at
// the ends as arrows. Drawn on one canvas; it fades out toward its ends.
import * as THREE from 'three';
import { compassPrefs } from '../game/compassSettings';
import type { CompassMark } from './compassMarks';
import { distanceText, unitSystem } from '../game/units';
import { drawGlyph } from './mapGlyphs';

const W = 560, H = 72;
/** Degrees either side of the middle the bar shows. */
const SPAN = 75;

/** The strip's band, where the ticks stand up from; the markers' row above it, a distance under one. */
const BASE = 52, ICON_Y = 10, ICON_R = 7.5, FAR_Y = 23;
const FONT = 'Bahnschrift, "Segoe UI", sans-serif';
const LETTERS: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
/** Within this many degrees of the middle a marker shows its distance. */
const NEAR_DEG = 9;
/** Beside the job card (px apart), narrowed down to no less than MIN_W; with less room than that,
 *  under it. */
const GAP = 12, MIN_W = 320;

export class Compass {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private shown = false;
  private width = W;
  private resize?: ResizeObserver;
  private readonly fitWindow: () => void;
  private band!: CanvasGradient;
  private fade!: CanvasGradient;
  private drawnDeg: number | undefined;
  private drawnX = 0;
  private drawnY = 0;
  private drawnUnits = '';
  /** Snapshot values, not marker references: the caller may mutate an existing marker. */
  private drawnMarks: CompassMark[] = [];

  /** The 2D drawing depends on every marker field, but not the array's identity. */
  private sameMarks(marks: readonly CompassMark[]): boolean {
    if (marks.length !== this.drawnMarks.length) return false;
    for (let i = 0; i < marks.length; i++) {
      const a = marks[i], b = this.drawnMarks[i];
      if (a.x !== b.x || a.y !== b.y || a.color !== b.color || a.glyph !== b.glyph ||
        a.kind !== b.kind || a.label !== b.label || a.far !== b.far || a.edge !== b.edge) return false;
    }
    return true;
  }

  constructor(parent: HTMLElement) {
    this.canvas.className = 'compass-bar';
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = W * dpr; this.canvas.height = H * dpr;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
    this.ctx.scale(dpr, dpr);
    this.gradients(W);
    this.canvas.style.display = 'none';
    parent.appendChild(this.canvas);
    // A narrow desktop strip needs fewer degree labels, not smaller type.
    const card = parent.querySelector<HTMLElement>('.hud-mission');
    this.fitWindow = () => this.fit(card);
    this.fitWindow();
    addEventListener('resize', this.fitWindow);
    if (card) {
      this.resize = new ResizeObserver(entries => {
        for (const { target, contentRect } of entries) {
          if (target === card) this.fitWindow();
          else if (contentRect.width && !document.body.classList.contains('touch')) {
            this.width = Math.round(contentRect.width);
            this.drawnDeg = undefined;
          }
        }
      });
      this.resize.observe(card);
      this.resize.observe(this.canvas);
    }
  }

  remove(): void {
    this.resize?.disconnect();
    removeEventListener('resize', this.fitWindow);
  }

  private gradients(width: number): void {
    // Reuse the same gradient stops instead of allocating them every frame.
    this.band = this.ctx.createLinearGradient(0, BASE - 22, 0, BASE + 4);
    this.band.addColorStop(0, 'rgba(0,0,0,0)'); this.band.addColorStop(0.5, 'rgba(0,0,0,0.32)'); this.band.addColorStop(1, 'rgba(0,0,0,0)');
    this.fade = this.ctx.createLinearGradient(0, 0, width, 0);
    this.fade.addColorStop(0, 'rgba(0,0,0,0)'); this.fade.addColorStop(0.16, '#000'); this.fade.addColorStop(0.84, '#000'); this.fade.addColorStop(1, 'rgba(0,0,0,0)');
  }

  /** On touch screens the compass can sit under the job card. Desktop keeps
   *  a fixed text height and fits the ticks to the center column. */
  private fit(card: HTMLElement | null): void {
    const vw = innerWidth, s = this.canvas.style, most = Math.min(W, vw * 0.92);
    // Desktop shares its center column with the compact performance readout.
    if (card && !document.body.classList.contains('touch')) {
      s.width = W + 'px';
      s.height = H + 'px';
      s.top = '';
      this.drawnDeg = undefined;
      return;
    }
    this.width = W;
    s.height = 'auto';
    const r = card && !card.hidden ? card.getBoundingClientRect() : null;
    const beside = r && r.width ? vw - 2 * (r.right + GAP) : Infinity;
    s.width = `${Math.round(beside >= MIN_W ? Math.min(most, beside) : most)}px`;
    s.top = beside >= MIN_W ? '' : `max(var(--perf-bottom, 4px), ${Math.round(r!.bottom + GAP)}px)`;
    this.drawnDeg = undefined; // layout/resize: redraw even if the heading has not moved
  }

  /** `heading`: the way you face (map radians, 0 along +x); null hides the bar (top-down, dead). */
  update(heading: number | null, me: { x: number; y: number }, marks: CompassMark[]): void {
    const show = heading !== null && compassPrefs().on;
    if (show !== this.shown) {
      this.shown = show;
      this.canvas.style.display = show ? '' : 'none';
      this.drawnDeg = undefined; // returning from top-down or restoring the HUD
    }
    if (!show) return;
    const g = this.ctx, deg = bearing(Math.cos(heading!), Math.sin(heading!));
    const units = unitSystem();
    // No quantization: even subpixel turns and moving players must keep the same
    // responsiveness as before. Only skip a frame when its drawing inputs match.
    if (this.drawnDeg === deg && this.drawnUnits === units &&
        (marks.length === 0 || (this.drawnX === me.x && this.drawnY === me.y)) &&
        this.sameMarks(marks)) return;
    const width = this.width, px = width / 2 / SPAN;
    const scale = this.canvas.height / H;
    if (this.canvas.width !== Math.round(width * scale)) {
      this.canvas.width = Math.round(width * scale);
      g.scale(scale, scale);
      this.gradients(width);
    }
    g.clearRect(0, 0, width, H);
    // A soft dark band behind the ticks, so they read over sky and street alike.
    g.fillStyle = this.band; g.fillRect(0, BASE - 22, width, 26);
    g.lineCap = 'round';
    for (let d = Math.ceil((deg - SPAN) / 5) * 5; d <= deg + SPAN; d += 5) {
      const x = width / 2 + (d - deg) * px, n = ((d % 360) + 360) % 360, letter = LETTERS[n];
      const major = n % 15 === 0;
      line(g, x, BASE, x, BASE - (letter ? 7 : major ? 6 : 3), letter ? 2 : 1.3, '#f2f2ee');
      if (letter) text(g, letter, x, BASE - 15, n === 0 ? 15 : n % 90 === 0 ? 14 : 12, n === 0 ? '#ff5a4a' : '#ffffff');
      else if (major && width >= 320) text(g, String(n), x, BASE - 14, 9.5, 'rgba(255,255,255,0.78)');
    }
    // Markers: places first, so yours and the players draw over them; the nearest the middle on top.
    const placed = marks.map((m) => ({ m, off: wrap(bearing(m.x - me.x, m.y - me.y) - deg), d: Math.hypot(m.x - me.x, m.y - me.y) }))
      .sort((a, b) => Number(a.m.edge) - Number(b.m.edge) || Math.abs(b.off) - Math.abs(a.off));
    const ends: typeof placed = [];
    for (const p of placed) {
      if (Math.abs(p.off) > SPAN - 2) { if (p.m.edge) ends.push(p); continue; }
      icon(g, width / 2 + p.off * px, ICON_Y, p.m);
    }
    // The ends fade out (the arrows waiting there are drawn after, at full strength).
    g.save();
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = this.fade; g.fillRect(0, 0, width, H);
    g.restore();
    for (const [side, list] of [[-1, ends.filter((p) => p.off < 0)], [1, ends.filter((p) => p.off > 0)]] as const) {
      list.forEach((p, i) => arrow(g, side < 0 ? 12 + i * 4 : width - 12 - i * 4, ICON_Y, side, p.m.color));
    }
    // The center notch and the heading under it.
    g.fillStyle = '#ffffff';
    g.beginPath(); g.moveTo(width / 2, BASE + 1); g.lineTo(width / 2 - 5, BASE + 7); g.lineTo(width / 2 + 5, BASE + 7); g.closePath(); g.fill();
    text(g, String(Math.round(deg) % 360).padStart(3, '0'), width / 2, BASE + 15, 11, '#ffffff');
    // The marker nearest the middle says how far (and a player who).
    const mid = placed.filter((p) => Math.abs(p.off) < NEAR_DEG).sort((a, b) => Math.abs(a.off) - Math.abs(b.off))[0];
    if (mid) {
      const x = width / 2 + mid.off * px, far = distanceText(mid.m.far ?? mid.d);
      text(g, mid.m.kind === 'players' && mid.m.label ? `${mid.m.label} · ${far}` : far, x, FAR_Y, 10.5, '#ffffff');
    }
    this.drawnDeg = deg;
    this.drawnX = me.x; this.drawnY = me.y;
    this.drawnUnits = units;
    this.drawnMarks = marks.map((m) => ({ ...m }));
  }
}

const dir = new THREE.Vector3();
/** The way a camera looks, over the map (radians, 0 along +x; the world's z is the map's y). */
export function cameraFacing(camera: THREE.Camera): number {
  camera.getWorldDirection(dir);
  return Math.atan2(dir.z, dir.x);
}

/** Compass degrees (0 north, up the map; 90 east) of a map direction. */
function bearing(dx: number, dy: number): number {
  return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}
const wrap = (d: number) => ((d + 540) % 360) - 180;

function line(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, w: number, color: string): void {
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = w + 2;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  g.strokeStyle = color; g.lineWidth = w;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string): void {
  g.font = `700 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineJoin = 'round';
  g.strokeText(s, x, y);
  g.fillStyle = color; g.fillText(s, x, y);
}

/** A marker: the map's round icon (its glyph on its color); a player, a ringed dot in theirs. */
function icon(g: CanvasRenderingContext2D, x: number, y: number, m: CompassMark): void {
  const r = m.kind === 'players' ? 5 : ICON_R;
  g.fillStyle = m.color; g.strokeStyle = m.kind === 'players' ? '#ffffff' : '#000000'; g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
  if (m.glyph) drawGlyph(g, m.glyph, x, y, r, FONT);
}

/** A marker behind you, waiting at the bar's end: an arrow pointing round that way. */
function arrow(g: CanvasRenderingContext2D, x: number, y: number, side: -1 | 1, color: string): void {
  g.fillStyle = color; g.strokeStyle = '#000000'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(x + side * 6, y); g.lineTo(x - side * 4, y - 6); g.lineTo(x - side * 4, y + 6); g.closePath();
  g.fill(); g.stroke();
}
