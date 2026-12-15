// Shop names printed on canvas, all in one texture: each name once per colorway, either on a plate
// (the awning's color with a thin rule round it, for the slope seen from above) or bare lettering
// (for the valance and cheeks, filling their height). Packed in shelves; every mesh that prints a
// name samples its patch, so all the names draw with one material.
import * as THREE from 'three';
import type { UvRect } from './quadBuilder';

const ROW = 128, PAD = 6, WIDTH = 2048;
const PLATE_FONT = '700 86px Bahnschrift, "Segoe UI", sans-serif';
const BARE_FONT = '700 108px Bahnschrift, "Segoe UI", sans-serif';

export interface NamePatch extends UvRect { /** Width over height. */ aspect: number }

interface Entry { text: string; plate: string | null; ink: string; rule: string; x: number; y: number; w: number; patch: NamePatch }

export class NameAtlas {
  private entries = new Map<string, Entry>();
  private measure = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  private x = 0;
  private y = 0;

  /** The name's patch (its uv is filled in by build()): on a plate of `plate`'s color ruled in
   *  `rule`, or bare lettering when `plate` is null. */
  add(text: string, plate: string | null, ink: string, rule: string): NamePatch {
    const key = `${text}|${plate}|${ink}|${rule}`;
    const hit = this.entries.get(key);
    if (hit) return hit.patch;
    this.measure.font = plate ? PLATE_FONT : BARE_FONT;
    const wide = Math.ceil(this.measure.measureText(text).width);
    const w = Math.min(WIDTH - 2 * PAD, plate ? Math.max(ROW * 2, wide + 72) : wide + 24);
    if (this.x + w + 2 * PAD > WIDTH) { this.x = 0; this.y += ROW + 2 * PAD; }
    const patch: NamePatch = { u0: 0, v0: 0, u1: 0, v1: 0, aspect: w / ROW };
    this.entries.set(key, { text, plate, ink, rule, x: this.x + PAD, y: this.y + PAD, w, patch });
    this.x += w + 2 * PAD;
    return patch;
  }

  build(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = WIDTH;
    c.height = THREE.MathUtils.ceilPowerOfTwo(this.y + ROW + 2 * PAD);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const e of this.entries.values()) {
      if (e.plate) {
        // The plate, a little rounded, and a rule inset from its edge.
        g.fillStyle = e.plate;
        g.beginPath();
        g.roundRect(e.x, e.y, e.w, ROW, 14);
        g.fill();
        g.strokeStyle = e.rule;
        g.globalAlpha = 0.85;
        g.lineWidth = 4;
        g.beginPath();
        g.roundRect(e.x + 9, e.y + 9, e.w - 18, ROW - 18, 9);
        g.stroke();
        g.globalAlpha = 1;
      }
      // The lettering, outlined so it holds on canvas near its own shade.
      g.font = e.plate ? PLATE_FONT : BARE_FONT;
      const room = e.plate ? e.w - 56 : e.w - 16;
      const fit = Math.min(1, room / Math.max(1, g.measureText(e.text).width));
      g.save();
      g.translate(e.x + e.w / 2, e.y + ROW / 2 + 5);
      g.scale(fit, 1);
      g.lineJoin = 'round';
      g.lineWidth = 7;
      g.strokeStyle = e.ink === '#ffffff' ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.35)';
      g.strokeText(e.text, 0, 0);
      g.fillStyle = e.ink;
      g.fillText(e.text, 0, 0);
      g.restore();
      // Canvas rows run down, uv's v runs up (the texture is flipped on upload).
      const p = e.patch;
      p.u0 = e.x / c.width; p.u1 = (e.x + e.w) / c.width;
      p.v1 = 1 - e.y / c.height; p.v0 = 1 - (e.y + ROW) / c.height;
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
}
