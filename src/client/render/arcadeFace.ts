// The lit faces of an arcade's machines (art/arcade.py): each cabinet's monitor running its game's
// attract mode (client/arcade/attract.ts: title, the game playing itself, the high scores), its
// marquee with the game's name, and the board by the door with every game's best in the room. The
// monitors only run while they're being drawn (the arcade you're in), a few times a second.
import * as THREE from 'three';
import { arcadeGame } from '../../shared/arcade';
import type { ArcadeGame } from '../../shared/arcade/types';
import { TABLES } from '../../shared/packs';
import type { City } from '../../shared/world/cityTypes';
import { Demo, drawAttract } from '../arcade/attract';
import { scoreText, text } from '../arcade/pixelFont';
import { arcadeBoard, bestOf, cabinetsIn, onArcadeBoard } from '../game/arcadeState';

/** `src`: the game's own screen, when it's wider than tall and drawn letterboxed onto the upright glass (`cv`). */
interface Face { cv: HTMLCanvasElement; src?: HTMLCanvasElement; tex: THREE.CanvasTexture; seen: number; game: ArcadeGame; demo: Demo; t: number }
const screens = new Map<number, Face>();
const boards = new Map<number, { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; interior: number }>();
const marquees = new Map<string, THREE.CanvasTexture>();
let ticking = 0, last = 0, cityRef: City | null = null;

const canvas = (w: number, h: number) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; };
const texture = (cv: HTMLCanvasElement, pixel = true) => {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (pixel) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; }
  return t;
};

/** A cabinet's monitor (by its table spot id). */
export function arcadeScreenTexture(city: City, table: number): THREE.CanvasTexture | null {
  const had = screens.get(table);
  if (had) return had.tex;
  const game = arcadeGame(TABLES[city.tables[table].spec].cabinet);
  if (!game) return null;
  cityRef = city;
  const wide = game.w > game.h;
  const cv = wide ? canvas(game.w, Math.round((game.w * 4) / 3)) : canvas(game.w, game.h);
  // Each cabinet a different way through its loop, so a row of them doesn't move as one.
  const f: Face = { cv, src: wide ? canvas(game.w, game.h) : undefined, tex: texture(cv), seen: 0, game, demo: new Demo(game, table * 977 + 3), t: (table * 5.3) % 29 };
  screens.set(table, f);
  draw(table, f);
  start();
  return f.tex;
}

/** Its mesh was drawn this frame: keep it running. */
export function arcadeSeen(table: number): void {
  const f = screens.get(table);
  if (f) f.seen = performance.now();
}

/** A game's marquee: its name lit in its colors. */
export function marqueeTexture(id: string): THREE.CanvasTexture | null {
  const game = arcadeGame(id);
  if (!game) return null;
  const had = marquees.get(id);
  if (had) return had;
  const cv = canvas(256, 88), g = cv.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 88);
  grad.addColorStop(0, game.colors.main); grad.addColorStop(1, '#100814');
  g.fillStyle = grad; g.fillRect(0, 0, 256, 88);
  g.fillStyle = game.colors.accent; g.fillRect(0, 80, 256, 4);
  const scale = game.name.length > 9 ? 3 : 4;
  text(g, game.name, 130, 44 - 3.5 * scale + 3, '#000000', scale, 'center');
  text(g, game.name, 128, 44 - 3.5 * scale, '#ffffff', scale, 'center');
  const tex = texture(cv);
  marquees.set(id, tex);
  return tex;
}

/** A screen's light on the floor in front of its cabinet: a soft pool in its game's color, added to
 *  what's under it (the room's dark, the cabinets are the light). */
const glows = new Map<string, THREE.Material>();
let pool: THREE.CanvasTexture | null = null;
export function glowMaterial(color: string): THREE.Material {
  const had = glows.get(color);
  if (had) return had;
  if (!pool) {
    const cv = canvas(64, 64), g = cv.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    // (An alpha map reads its gray, so the pool's drawn gray on black.)
    r.addColorStop(0, '#e6e6e6'); r.addColorStop(0.5, '#5a5a5a'); r.addColorStop(1, '#000000');
    g.fillStyle = '#000000'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    pool = new THREE.CanvasTexture(cv);
  }
  const m = new THREE.MeshBasicMaterial({ color, alphaMap: pool, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  glows.set(color, m);
  return m;
}

/** The board by an arcade's door (by its table spot id). */
export function arcadeBoardTexture(city: City, table: number): THREE.CanvasTexture | null {
  const spot = city.tables[table];
  if (spot.interior === undefined) return null;
  cityRef = city;
  let b = boards.get(table);
  if (!b) {
    const cv = canvas(448, 272);
    boards.set(table, b = { cv, tex: texture(cv), interior: spot.interior });
    drawBoard(city, b);
    start();
  }
  return b.tex;
}

function start(): void {
  if (ticking) return;
  onArcadeBoard(() => { if (cityRef) for (const b of boards.values()) drawBoard(cityRef, b); });
  ticking = window.setInterval(() => {
    const now = performance.now(), dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    for (const [table, f] of screens) {
      if (now - f.seen > 2500) continue;
      f.t += dt;
      draw(table, f, dt);
    }
  }, 100);
}

function draw(table: number, f: Face, dt = 0): void {
  if (!cityRef) return;
  const g = (f.src ?? f.cv).getContext('2d')!;
  f.demo.advance(dt);
  drawAttract(g, f.game, f.demo, arcadeBoard(cityRef, table), f.t, `$${TABLES[cityRef.tables[table].spec].stakes[0]}`);
  if (f.src) {
    const o = f.cv.getContext('2d')!;
    o.fillStyle = '#000000'; o.fillRect(0, 0, f.cv.width, f.cv.height);
    o.drawImage(f.src, 0, Math.round((f.cv.height - f.src.height) / 2));
  }
  f.tex.needsUpdate = true;
}

/** Each game in the room, its best three, in its colors. */
function drawBoard(city: City, b: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; interior: number }): void {
  const g = b.cv.getContext('2d')!, W = b.cv.width, H = b.cv.height;
  g.fillStyle = '#04050a'; g.fillRect(0, 0, W, H);
  text(g, 'HIGH SCORES', W / 2, 10, '#ffffff', 3, 'center');
  const games = new Map<string, number[]>();
  for (const t of cabinetsIn(city, b.interior)) {
    const id = TABLES[t.spec].cabinet!;
    games.set(id, [...(games.get(id) ?? []), t.id]);
  }
  const list = [...games].slice(0, 4), colW = W / Math.max(1, Math.min(2, list.length));
  list.forEach(([id, tables], i) => {
    const game = arcadeGame(id)!, x = (i % 2) * colW + colW / 2, y = 52 + Math.floor(i / 2) * 110;
    const rows = bestOf(city, tables, 3);
    text(g, game.name, x, y, game.colors.main, 2, 'center');
    rows.forEach((r, k) => {
      const c = k === 0 ? game.colors.accent : '#c8d0ec';
      text(g, `${k + 1} ${r.n}`, x - 86, y + 24 + k * 20, c, 2);
      text(g, scoreText(r.s), x + 90, y + 24 + k * 20, c, 2, 'right');
    });
  });
  b.tex.needsUpdate = true;
}

export function clearCabinets(){ screens.clear(); boards.clear(); cityRef=null; }
