// The instrument cluster in the car you're driving (render/cabinView.ts), drawn from its dash kind's
// face (the universe's dashFaces, ASSETS.dashFaces): dials (speed scaled to the car's top speed,
// revs climbing through the gears, engine heat, a truck's brake air), a digital readout, the
// tell-tales (lights, brake, reverse, siren, engine), and a line along the bottom (the radio station
// on air, or a fixed legend). Backlit, so it reads by day and glows at night. One canvas, redrawn a
// few times a second while you're in the seat. Revs and air are cosmetic (the sim has neither).
import * as THREE from 'three';
import type { VehicleSpec } from '../../shared/packs';
import { VF } from '../../shared/protocol';
import type { DashFaceSpec } from '../../universes/clientTypes';
import { ASSETS } from '../assets';
import { displaySpeed, speedUnit } from '../game/units';
import { dial, signalArrow, telltales } from './dashDials';

const W = 512, H = 184, HZ = 15;
const FALLBACK: DashFaceSpec = { dials: ['speed', 'revs'], revMax: 8, redline: 6.5, readout: true, face: '#0b0f13', ink: '#e9eef2', dim: '#7d8790',
  needle: '#ff5a1f', accent: '#d8352a', screen: 'radio' };

/** What the cluster shows: speed (m/s), the car, its flags (protocol VF), the station on air, the
 *  turn signal (-1 left, 1 right, 0 off) and the high beams. */
export interface DashInput { fuel?: number; speed: number; spec: VehicleSpec; flags: number; radio: string | null; signal?: number; high?: boolean }

export class DashFace {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private texture: THREE.CanvasTexture;
  readonly material: THREE.MeshBasicMaterial;
  private since = 1;
  /** Time (s), for the signal's blink. */
  private clock = 0;
  private revs = 0.1;
  private air = 0.6;

  constructor() {
    this.canvas.width = W; this.canvas.height = H;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.material = new THREE.MeshBasicMaterial({ map: this.texture, toneMapped: false });
  }

  draw(d: DashInput, dt: number): void {
    const { speed, spec, flags } = d;
    this.since += dt;
    this.clock += dt;
    // Revs through five gears up to the top speed, dropping at each change; air topping back up.
    const top = Math.max(10, spec.maxSpeed), gear = Math.min(4, Math.floor((speed / top) * 5));
    const inGear = speed < 0.5 ? 0 : (speed / top) * 5 - gear;
    this.revs += ((speed < 0.5 ? 0.11 : 0.28 + 0.55 * inGear + (gear === 4 ? 0.12 * inGear : 0)) - this.revs) * Math.min(1, dt * 6);
    this.air += ((flags & VF.brake ? 0.62 : 0.85) - this.air) * Math.min(1, dt * (flags & VF.brake ? 3 : 0.4));
    if (this.since < 1 / HZ) return;
    this.since = 0;
    const f = ASSETS.dashFaces[spec.dash ?? ''] ?? ASSETS.dashFaces.standard ?? FALLBACK;
    const c = this.ctx, reading = displaySpeed(speed), max = Math.ceil((displaySpeed(top) + 20) / 20) * 20;
    const bg = c.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, shade(f.face, 1.25)); bg.addColorStop(1, f.face);
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    const font = f.font ?? 'sans-serif';
    const values = {
      speed: { frac: reading / max, max, major: max > 200 ? 40 : 20, minor: max > 200 ? 20 : 10, red: null },
      revs: { frac: this.revs, max: f.revMax ?? 8, major: 1, minor: 0.5, red: (f.redline ?? 6.5) / (f.revMax ?? 8) },
      temp: { frac: flags & VF.steam ? 0.95 : flags & VF.smoke ? 0.75 : 0.48, max: 1, major: 0.5, minor: 0.25, red: 0.8, label: ['C', 'H'] },
      air: { frac: this.air, max: 150, major: 50, minor: 25, red: null },
    } as const;
    const n = f.dials.length, readout = f.readout || f.digital;
    const xs = n === 0 ? [] : n === 1 ? [W / 2] : n === 2 ? [108, W - 108] : [88, W / 2, W - 88];
    const r = n === 3 ? 66 : 78;
    f.dials.forEach((k, i) => dial(c, f, xs[i], H / 2 + 2, r, values[k], font));
    // The readout: between two dials, or the whole face when it's digital.
    if (readout && n !== 3) {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      // The hood's visor shades the top of the face and the wheel's rim hides its bottom from the
      // seat, so everything that must read sits in the middle band.
      c.fillStyle = f.ink; c.font = `bold ${f.digital ? 60 : 36}px ${font}`;
      c.fillText(`${Math.round(reading)}`, W / 2, f.digital ? H / 2 - 8 : 58);
      c.fillStyle = f.dim; c.font = `14px ${font}`; c.fillText(speedUnit(), W / 2, f.digital ? H / 2 + 28 : 82);
      const g = flags & VF.reverse ? 'R' : speed < 0.5 ? 'P' : `D${gear + 1}`;
      c.fillStyle = f.ink; c.font = `bold 20px ${font}`; c.fillText(g, f.digital ? W - 60 : W / 2, f.digital ? H / 2 : 106);
      if (f.digital) {
        // A rev bar across the top, into the red.
        const red = (f.redline ?? 8) / (f.revMax ?? 10), seg = 30;
        for (let k = 0; k < seg; k++) {
          c.fillStyle = k / seg >= red ? f.accent : k / seg < this.revs ? f.needle : shade(f.face, 2.2);
          c.fillRect(40 + k * 14.5, 12, 11, 12);
        }
      }
    }
    const legend = f.screen === 'radio' ? d.radio : f.screen;
    if (legend) {
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = f.dim; c.font = `13px ${font}`;
      const limit = d.fuel !== undefined && n === 2 ? 90 : W;
      c.fillText(legend.toUpperCase(), W / 2, f.digital ? H / 2 + 50 : n === 3 ? 136 : 128, limit);
    }
    // Tell-tales in the gap at the foot of each dial (or under the readout, when it's digital).
    const slots = (xs.length ? xs : [W / 2]).flatMap((x) => [[x - 13, H / 2 + 44], [x + 13, H / 2 + 44]] as [number, number][]);
    telltales(c, flags, xs.length ? slots : [[W / 2 - 60, H / 2 + 50], [W / 2 + 60, H / 2 + 50]], d.high);
    // The turn signal's arrow, blinking about 85 times a minute.
    if (d.signal && this.clock % 0.7 < 0.38) signalArrow(c, d.signal, W, H);
    if (d.fuel !== undefined) {
      // Keep the gauge above the steering wheel, beside the speed readout.
      const low = d.fuel <= 20, x = n === 3 ? 172 : n === 2 ? 202 : 104;
      c.textBaseline = 'middle'; c.textAlign = 'center'; c.font = 'bold 15px sans-serif';
      c.fillStyle = f.ink;
      c.fillText('F', x, 43); c.fillText('E', x, 144);
      c.fillStyle = low ? f.needle : f.ink;
      for (let i = 0; i < 20; i++) {
        c.globalAlpha = i * 5 < d.fuel ? 1 : 0.18;
        c.fillRect(x - 6, 131 - i * 4, 12, 3);
      }
      c.globalAlpha = 1;
    }
    this.texture.needsUpdate = true;
  }
}

/** A hex color lightened (k > 1) or darkened. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16), ch = (s: number) => Math.min(255, Math.round(((n >> s) & 255) * k + (k > 1 ? 6 : 0)));
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}
