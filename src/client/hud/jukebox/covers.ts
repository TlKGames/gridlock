// Album sleeves for the jukebox. None of the radio's songs come with art, so each album gets a cover
// drawn here once, from its name: one of a handful of print layouts (a sunset, big type, bands with a
// label, out-of-focus lights, Swiss shapes, a halftone), in its station's color and typeface (packs
// RADIO), with grain over it like a printed sleeve. Drawn a few at a time off the frame and kept as
// blob URLs, so the screen's HTML stays small.
import { RADIO } from '../../../shared/packs';

const SIZE = 320;
const urls = new Map<string, string>();
const wanted: { key: string; artist: string; album: string; st: string }[] = [];
let busy = false;

/** A cover's URL: '' until it's drawn (asked for again on the next redraw). */
export function coverUrl(artist: string, album: string, st: string): string {
  const key = `${st}|${artist}|${album}`;
  const u = urls.get(key);
  if (u !== undefined) return u;
  urls.set(key, '');
  wanted.push({ key, artist, album, st });
  void pump();
  return '';
}

async function pump(): Promise<void> {
  if (busy) return;
  busy = true;
  while (wanted.length) {
    const w = wanted.shift()!;
    const station = RADIO.find((s) => s.id === w.st);
    const face = station?.font ?? 'Bebas Neue';
    try { await Promise.all([document.fonts.load(`64px "${face}"`), document.fonts.load('64px "Bebas Neue"')]); } catch { /* the fallback face */ }
    const cv = draw(w.artist, w.album, station?.color ?? '#d9a441', face, hash(w.key));
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, 'image/jpeg', 0.9));
    if (blob) urls.set(w.key, URL.createObjectURL(blob));
    await new Promise((r) => setTimeout(r, 0));
  }
  busy = false;
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rngOf(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hueOf(hex: string): number {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 30;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;

let grain: HTMLCanvasElement | null = null;
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement('canvas');
  grain.width = grain.height = 128;
  const g = grain.getContext('2d', { willReadFrequently: true })!, img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0);
  return grain;
}

/** The biggest size (to `max`) the text fits `w` at, in `face`. */
function fit(g: CanvasRenderingContext2D, text: string, face: string, w: number, max: number): number {
  let px = max;
  for (; px > 10; px -= 2) { g.font = `${px}px "${face}"`; if (g.measureText(text).width <= w) break; }
  return px;
}
/** A title over one or two lines, as big as fits. */
function title(g: CanvasRenderingContext2D, text: string, face: string, x: number, y: number, w: number, max: number, align: CanvasTextAlign = 'left'): number {
  const words = text.split(' ');
  const one = fit(g, text, face, w, max);
  let lines = [text], px = one;
  if (one < max * 0.55 && words.length > 1) {
    const mid = Math.ceil(words.length / 2), two = [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    const p2 = Math.min(fit(g, two[0], face, w, max), fit(g, two[1], face, w, max));
    if (p2 > one * 1.25) { lines = two; px = p2; }
  }
  g.font = `${px}px "${face}"`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  lines.forEach((l, i) => g.fillText(l, x, y - (lines.length - 1 - i) * px * 0.95));
  return px * lines.length * 0.95;
}
function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, px: number, align: CanvasTextAlign = 'left'): void {
  g.font = `${px}px "Bebas Neue"`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px * 0.12}px`;
  g.fillText(text.toUpperCase(), x, y);
  (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';
}

function draw(artist: string, album: string, color: string, face: string, seed: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SIZE;
  // Exporting each sleeve to JPEG can synchronously wait for the whole GPU queue.
  // Prefer CPU backing for the sleeve and its grain source, not the live cabinet.
  const g = cv.getContext('2d', { willReadFrequently: true })!, r = rngOf(seed), S = SIZE;
  const h = hueOf(color) + (r() - 0.5) * 50, h2 = h + 25 + r() * 50, ha = h + 160 + r() * 40;
  const layout = (seed >>> 11) % 6;
  if (layout === 0) {
    // A sunset: a banded sun over a dark horizon.
    const sky = g.createLinearGradient(0, 0, 0, S);
    sky.addColorStop(0, hsl(h2 + 200, 45, 8)); sky.addColorStop(0.62, hsl(h, 60, 26)); sky.addColorStop(1, hsl(h2 + 200, 40, 6));
    g.fillStyle = sky; g.fillRect(0, 0, S, S);
    const cx = S * (0.35 + r() * 0.3), cy = S * 0.5, rad = S * (0.2 + r() * 0.1);
    const sun = g.createLinearGradient(0, cy - rad, 0, cy + rad);
    sun.addColorStop(0, hsl(ha + 180, 95, 70)); sun.addColorStop(1, hsl(h, 90, 50));
    g.fillStyle = sun; g.beginPath(); g.arc(cx, cy, rad, 0, Math.PI * 2); g.fill();
    g.fillStyle = hsl(h2 + 200, 40, 8);
    for (let i = 0; i < 6; i++) g.fillRect(0, cy + i * rad * 0.18, S, 2 + i * 1.6);
    g.fillRect(0, S * 0.66, S, S);
    g.strokeStyle = hsl(h, 80, 55, 0.5); g.lineWidth = 1;
    for (let i = 1; i < 9; i++) { const y = S * 0.66 + i * i * 2.2; g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
    g.fillStyle = '#fff4e0'; title(g, album, face, 20, S - 26, S - 40, 54);
    g.fillStyle = hsl(h, 70, 72); label(g, artist, 20, 34, 20);
  } else if (layout === 1) {
    // Big type: the album's name filling the sleeve, the artist's along the foot.
    g.fillStyle = hsl(h, 70, 52); g.fillRect(0, 0, S, S);
    g.fillStyle = hsl(ha, 75, 18, 0.9);
    g.font = `${S * 0.9}px "${face}"`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(album[0]?.toUpperCase() ?? '♪', -S * 0.06, S * 0.42);
    g.fillStyle = '#fff'; title(g, album, face, S - 18, S - 44, S - 36, 60, 'right');
    g.fillStyle = hsl(ha, 70, 14); label(g, artist, S - 18, S - 16, 18, 'right');
  } else if (layout === 2) {
    // Bands with a label: diagonal stripes, a white panel for the names.
    g.fillStyle = hsl(h, 50, 14); g.fillRect(0, 0, S, S);
    g.save(); g.translate(S / 2, S / 2); g.rotate(-Math.PI / 4 + (r() - 0.5) * 0.4);
    const cols = [hsl(h, 80, 50), hsl(h2, 85, 60), hsl(ha, 70, 55), hsl(h, 40, 85)];
    for (let i = -6; i < 6; i++) { g.fillStyle = cols[(i + 12) % cols.length]; g.fillRect(i * 34, -S, 22, S * 2); }
    g.restore();
    g.fillStyle = '#f4efe4'; g.fillRect(28, S * 0.6, S - 56, S * 0.3);
    g.fillStyle = hsl(h, 60, 16); title(g, album, face, S / 2, S * 0.6 + S * 0.19, S - 80, 40, 'center');
    g.fillStyle = hsl(h, 50, 38); label(g, artist, S / 2, S * 0.6 + S * 0.26, 15, 'center');
  } else if (layout === 3) {
    // Out-of-focus lights, like a photo taken at night.
    g.fillStyle = hsl(h, 40, 6); g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 34; i++) {
      const x = r() * S, y = r() * S * 0.8, rad = 10 + r() * 46, c = r() < 0.5 ? h : r() < 0.5 ? h2 : ha;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, hsl(c, 90, 60, 0.5)); gr.addColorStop(0.7, hsl(c, 90, 50, 0.22)); gr.addColorStop(1, hsl(c, 90, 40, 0));
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
    g.globalCompositeOperation = 'source-over';
    const fade = g.createLinearGradient(0, S * 0.5, 0, S);
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,0.85)');
    g.fillStyle = fade; g.fillRect(0, 0, S, S);
    g.shadowColor = hsl(h, 90, 50, 0.8); g.shadowBlur = 18;
    g.fillStyle = '#fff'; title(g, album, face, S / 2, S - 40, S - 40, 52, 'center');
    g.shadowBlur = 0;
    g.fillStyle = hsl(h2, 60, 75); label(g, artist, S / 2, S - 16, 17, 'center');
  } else if (layout === 4) {
    // Swiss: shapes on a grid on cream paper.
    g.fillStyle = '#efe8d8'; g.fillRect(0, 0, S, S);
    const cell = S / 3, cols = [hsl(h, 75, 48), hsl(ha, 60, 30), hsl(h2, 80, 58), '#1b1a19'];
    for (let i = 0; i < 6; i++) {
      const cx = (i % 3) * cell, cy = Math.floor(i / 3) * cell;
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      const k = Math.floor(r() * 4);
      g.beginPath();
      if (k === 0) g.arc(cx + cell / 2, cy + cell / 2, cell * 0.42, 0, Math.PI * 2);
      else if (k === 1) { g.moveTo(cx, cy); g.arc(cx, cy, cell, 0, Math.PI / 2); }
      else if (k === 2) g.rect(cx + cell * 0.1, cy + cell * 0.1, cell * 0.8, cell * 0.8);
      else { g.moveTo(cx, cy + cell); g.lineTo(cx + cell, cy + cell); g.lineTo(cx + cell / 2, cy); }
      g.fill();
    }
    g.fillStyle = '#1b1a19'; title(g, album, face, 18, S - 36, S - 36, 46);
    g.fillStyle = hsl(h, 70, 40); label(g, artist, 18, S - 12, 17);
  } else {
    // Halftone: a field of dots swelling toward one corner.
    g.fillStyle = hsl(ha, 55, 12); g.fillRect(0, 0, S, S);
    const fx = r() * S, fy = r() * S * 0.6, step = 16;
    g.fillStyle = hsl(h, 85, 58);
    for (let y = step / 2; y < S; y += step) for (let x = step / 2; x < S; x += step) {
      const d = Math.hypot(x - fx, y - fy) / S, rad = Math.max(0, (1 - d * 1.3)) * step * 0.55;
      if (rad > 0.6) { g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); }
    }
    g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 10;
    g.fillStyle = '#fff'; title(g, album, face, 20, S - 40, S - 40, 52);
    g.fillStyle = hsl(h2, 80, 70); label(g, artist, 20, S - 16, 17);
    g.shadowBlur = 0;
  }
  // The print: grain, and a little wear round the edge.
  g.globalAlpha = 0.07; g.globalCompositeOperation = 'overlay';
  g.fillStyle = g.createPattern(grainTile(), 'repeat')!; g.fillRect(0, 0, S, S);
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  const vig = g.createRadialGradient(S / 2, S / 2, S * 0.45, S / 2, S / 2, S * 0.75);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = vig; g.fillRect(0, 0, S, S);
  return cv;
}
