// A nightclub's light show (render/interiors.ts): the dance floor laid in lit glass tiles that change
// with the beat (a checkerboard flashing, waves rolling out from the middle, sweeps, sparkle, a new
// pattern every eight bars), colored spots roaming the room, and the DJ's booth facing the floor
// from its far side, its front strip pulsing. The tiles are one instanced mesh per floor, recolored
// each frame while the room is open. Looks only; the beat is the house clock's, not the music's.
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import type { Interior, Prop } from '../../shared/world/interiors';
import { type Add, frameOf, sideToward } from './fixtureFrame';
import { UNIT } from './instancing';
import type { ParticleLayer } from './particles';

const BPM = 124, TILE = 1.0, BAR_BEATS = 4, PHRASE = 8 * BAR_BEATS;
interface Floor { rect: Rect; cols: number; rows: number; mesh: THREE.InstancedMesh; booth?: Rect }

const hash = (a: number, b: number) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export class ClubLights {
  private floors = new Map<number, Floor[]>();
  private c = new THREE.Color();
  private material = new THREE.MeshBasicMaterial({ color: '#ffffff' });

  /** Lays the tiles over each of `dances` (drawn dark beneath) and sets up the DJ's booth. */
  build(i: Interior, dances: Prop[], group: THREE.Group, add: Add): void {
    const out: Floor[] = [];
    for (const d of dances) {
      const r = d.rect, w = r.x1 - r.x0, h = r.y1 - r.y0;
      const cols = Math.max(1, Math.round(w / TILE)), rows = Math.max(1, Math.round(h / TILE));
      const tw = w / cols, th = h / rows, mesh = new THREE.InstancedMesh(UNIT.box(), this.material, cols * rows);
      const m = new THREE.Matrix4();
      for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) {
        m.makeScale(tw - 0.07, 0.012, th - 0.07).setPosition(r.x0 + (a + 0.5) * tw, 0.1, r.y0 + (b + 0.5) * th);
        mesh.setMatrixAt(a * rows + b, m);
        mesh.setColorAt(a * rows + b, this.c.set('#202028'));
      }
      mesh.matrixAutoUpdate = false;
      mesh.computeBoundingSphere();
      group.add(mesh);
      out.push({ rect: r, cols, rows, mesh, booth: booth(i, d, add) });
    }
    this.floors.set(i.building, out);
  }

  /** The show for the room that's open, this frame. */
  glow(i: Interior, layer: ParticleLayer, night: number, base = 0): void {
    const floors = this.floors.get(i.building);
    if (!floors) return;
    const beat = (performance.now() / 1000) * (BPM / 60), k = Math.floor(beat), f = beat - k;
    const mode = Math.floor(beat / PHRASE) % 4, hue0 = (Math.floor(beat / PHRASE) * 0.21) % 1;
    const punch = 0.45 + 0.55 * Math.exp(-f * 5);
    for (const fl of floors) {
      const cx = (fl.cols - 1) / 2, cy = (fl.rows - 1) / 2;
      for (let a = 0; a < fl.cols; a++) for (let b = 0; b < fl.rows; b++) {
        let hue = hue0, light = 0.4 * punch;
        if (mode === 0) { const on = (a + b + k) % 2 === 0; hue = on ? hue0 : hue0 + 0.5; light = on ? 0.42 * punch : 0.04; }
        else if (mode === 1) { const d = Math.hypot(a - cx, b - cy); const wave = 0.5 + 0.5 * Math.cos(d * 1.3 - beat * Math.PI); hue = hue0 + d * 0.04; light = 0.04 + 0.4 * wave * wave * punch; }
        else if (mode === 2) { const s = ((a + b * 0.5 - beat * 2) % fl.cols + fl.cols) % fl.cols; light = s < 1.5 ? 0.5 : 0.04 + 0.08 * punch; hue = hue0 + (a / fl.cols) * 0.3; }
        else { const r = hash(a + fl.cols * b, k); hue = hue0 + r * 0.6; light = r < 0.3 ? 0.45 * punch : 0.04; }
        this.c.setHSL(((hue % 1) + 1) % 1, 0.9, light);
        fl.mesh.setColorAt(a * fl.rows + b, this.c);
      }
      fl.mesh.instanceColor!.needsUpdate = true;
      // Spots sweeping round the floor and the room, in the phrase's colors.
      const r = fl.rect, w = r.x1 - r.x0, h = r.y1 - r.y0, t = beat * 0.25;
      for (let s = 0; s < 4; s++) {
        const x = (r.x0 + r.x1) / 2 + Math.sin(t * (0.7 + s * 0.23) + s * 1.7) * w * 0.65;
        const y = (r.y0 + r.y1) / 2 + Math.cos(t * (0.9 + s * 0.17) + s * 2.3) * h * 0.65;
        this.c.setHSL((hue0 + s * 0.25) % 1, 1, 0.5);
        layer.put(x, y, base + 0.12, 3.4, 1, 0, this.c.r, this.c.g, this.c.b, 0.28 + 0.12 * night);
      }
      layer.put((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, base + 0.11, Math.max(w, h) * 1.1, 1, 0, 0.6, 0.2, 1, 0.12 * punch);
      // The booth's front strip, on the beat.
      if (fl.booth) {
        const b = fl.booth;
        this.c.setHSL(hue0, 1, 0.55);
        layer.put((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, base + 1.1, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 1.6, 1, 0, this.c.r, this.c.g, this.c.b, 0.25 + 0.3 * punch);
      }
    }
  }
}

/** The DJ's booth (the plan's 'dj' piece nearest the floor), dressed facing the floor: a top rim,
 *  two decks either side of the mixer, the laptop on the DJ's side, the lit strip down its front. */
function booth(i: Interior, d: Prop, add: Add): Rect | undefined {
  const m = { x: (d.rect.x0 + d.rect.x1) / 2, y: (d.rect.y0 + d.rect.y1) / 2 };
  const dist = (q: Prop) => Math.hypot((q.rect.x0 + q.rect.x1) / 2 - m.x, (q.rect.y0 + q.rect.y1) / 2 - m.y);
  const dj = i.props.filter((q) => q.kind === 'dj').sort((a, b) => dist(a) - dist(b))[0];
  if (!dj) return undefined;
  const f = frameOf(dj, i.room, sideToward(dj, m.x, m.y)), W = f.L, D = f.D, top = dj.h;
  add(f.at(-0.05, W + 0.05, 0.05, D + 0.05), top, 0.04, '#4a4a56');
  for (const u of [0.25, W - 0.65]) {
    add(f.at(u, u + 0.4, 0.3, 0.7), top + 0.04, 0.03, '#8a8f96');
    add(f.at(u + 0.06, u + 0.34, 0.36, 0.64), top + 0.07, 0.01, '#141416');
    add(f.at(u + 0.18, u + 0.22, 0.48, 0.52), top + 0.08, 0.01, '#d9dde0');
  }
  add(f.at(W / 2 - 0.22, W / 2 + 0.22, 0.3, 0.72), top + 0.04, 0.05, '#1f1f24');
  ['#e8352b', '#f7c62f', '#3cae4a', '#1d5fc4'].forEach((c, k) => add(f.at(W / 2 - 0.16 + k * 0.09, W / 2 - 0.12 + k * 0.09, 0.38, 0.42), top + 0.09, 0.02, c));
  add(f.at(W / 2 - 0.2, W / 2 + 0.2, 0.75, 0.88), top + 0.04, 0.24, '#9aa0a6');
  add(f.at(0, W, -0.02, 0.02), 0.3, 0.5, '#7a3aa0');
  return dj.rect;
}
