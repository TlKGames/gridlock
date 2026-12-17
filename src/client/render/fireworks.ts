import * as THREE from 'three';
import { calendarSpec, dateOf } from '../../shared/calendar';
import { RULES } from '../../shared/packs';
import type { Pier } from '../../shared/voyage';
import type { Sound } from '../audio/sound';
import { damageFlashes, softLightning } from '../game/accessSettings';

const FINALE = 47, LIFE = 3, ASCENT = 1.5;
const volleys = [2, 6, 10, 14, 18, 21, 24, 27, 30, 33, 36, 38, 40, 42, FINALE];
const gold = new THREE.Color(0xffcb64);
const winter = [gold, new THREE.Color(0x66ffdf), new THREE.Color(0xff6fb5), new THREE.Color(0xb896ff)];
const summer = [new THREE.Color(0xff4141), new THREE.Color(0xfff4db), new THREE.Color(0x508aff)];

export function showStart(day: number, spec = calendarSpec()) {
  const d = dateOf(day, 0, spec);
  if (d.month === 1 && d.day === 1) return 0;
  if (d.month === 7 && d.day === Math.min(4, spec.daysPerMonth || 4)) return 22 * 60;
  return -1;
}

// One draw for the entire fan. The five-shell finale never overlaps a previous shell.
class Sparks {
  private position = new THREE.BufferAttribute(new Float32Array(5 * 80 * 5 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private tint = new THREE.BufferAttribute(new Float32Array(5 * 80 * 5 * 4), 4).setUsage(THREE.DynamicDrawUsage);
  count = 0;
  points = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', this.position).setAttribute('tint', this.tint),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec4 tint;
        varying vec4 glow;
        void main(){
          glow = tint;
          vec4 p = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(1860. / max(1., -p.z), 2., 12.);
        }`,
      fragmentShader: `
        varying vec4 glow;
        void main(){
          vec2 d = gl_PointCoord * 2. - 1.;
          float k = max(0., 1. - dot(d,d));
          gl_FragColor = vec4(glow.rgb, glow.a * k * k);
          #include <colorspace_fragment>
        }`,
    }));

  add(x: number, h: number, z: number, c: THREE.Color, a: number) {
    this.position.setXYZ(this.count, x, h, z);
    this.tint.setXYZW(this.count++, c.r, c.g, c.b, a);
  }

  flush() {
    this.points.geometry.setDrawRange(0, this.count);
    this.points.visible = this.count > 0;
    if (this.count) {
      for (const attr of [this.position, this.tint]) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, this.count * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  shell(i: number, lane: number, age: number, color: THREE.Color, low: boolean, soft: boolean, gain: number) {
    const x = lane * 31, h = 157 - 7 * Math.abs(lane) + 6 * Math.sin(i);
    const z = 12 * Math.cos(i * 4);
    if (age < 0) {
      for (let j = 0; j < 14; j++) {
        const u = 1 + (age - j * .018) / ASCENT;
        if (u > 0) this.add(x * (.65 + .35 * u), h * u * (2 - u), z, gold, gain * (1 - j / 14));
      }
      return;
    }
    // Fibonacci sphere. Vary the orientation and mix long, falling gold trails into the stars.
    const n = low ? 36 : 80, steps = low ? 3 : 5;
    const fade = gain * Math.min(1, (LIFE - age) / 1.4);
    for (let j = 0; j < n; j++) {
      const y = (2 * j + 1) / n - 1, angle = j * 2.399963 + i;
      const r = Math.sqrt(1 - y * y), dx = r * Math.cos(angle), dz = r * Math.sin(angle);
      const speed = 26 + 6 * Math.sin(37 * j + i);
      for (let k = 0; k < steps; k++) {
        const t = age - k * .066;
        if (t <= 0) break;
        const radius = speed * (1 - Math.exp(-1.5 * t));
        const alpha = fade * (1 - k / steps) * Math.min(1, t * (soft ? 1.6 : 9));
        this.add(x + dx * radius, h + y * radius - 3.8 * t * t, z + dz * radius, j % 7 ? color : gold, alpha);
      }
    }
  }
}

/** Snapshots select the show. Reconstruct trajectories directly, even after a skipped frame or a late join. */
export class Fireworks {
  private sparks?: Sparks;
  private start = -1;
  private elapsed = -1;
  private stamp = 0;
  private key = '';
  private heard = -1;

  constructor(private scene: THREE.Scene, private pier: Pier | undefined, private room: string) {}

  sync(day: number, minutes: number, stamp: number) {
    this.start = showStart(day);
    this.elapsed = this.start < 0 ? -1 : minutes - this.start;
    this.stamp = stamp;
    if (this.elapsed < 0) return;
    if (this.elapsed >= FINALE + LIFE) {
      if (this.key && this.heard < FINALE + LIFE && this.key === this.room + '/' + day) {
        this.heard = FINALE + LIFE;
        this.remember();
      }
      return;
    }
    const key = this.room + '/' + day;
    if (key === this.key) return;
    this.key = key;
    this.heard = this.elapsed;
    // Keep just the last local show across a refresh. Storage may be disabled.
    try {
      const last = JSON.parse(sessionStorage.getItem('gridlock.fireworks') || 'null');
      if (last?.key === key && Number.isFinite(last.heard)) this.heard = Math.max(last.heard, this.heard);
    } catch {}
  }

  update(now: number, x: number, y: number, low: boolean, eyes: boolean, outside: boolean, sound: Pick<Sound, 'play'>) {
    if (this.sparks) this.sparks.points.visible = false;
    if (!this.pier || this.heard >= FINALE + LIFE || this.elapsed < 0 || this.elapsed >= FINALE + LIFE) return;
    const px = this.pier.x, py = this.pier.y - 160;
    const distance = Math.hypot(px - x, py - y);
    const local = outside && distance < 700;
    const flash = damageFlashes(), soft = flash === 'reduced' || softLightning();
    const draw = local && eyes && flash !== 'off';
    if (draw && !this.sparks) {
      this.sparks = new Sparks();
      const p = this.sparks.points;
      p.position.set(px, 0, py);
      p.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 94, 0), 146);
      this.scene.add(p);
    }
    const batch = draw ? this.sparks : undefined;
    if (batch) batch.count = 0;
    const t = this.elapsed + Math.max(0, Math.min(200, now - this.stamp)) * RULES.gameMinutesPerSecond / 1000;
    const colors = this.start ? summer : winter;
    const gain = Math.min(1, (700 - distance) / 150) * (soft ? .24 : 1);
    for (let i = 0; i < volleys.length; i++) {
      const at = volleys[i], age = t - at, finale = at === FINALE;
      if (age < -ASCENT || age >= LIFE) continue;
      const lane = ((i * 3 + 2) % 5) - 2;
      if (batch) {
        for (let j = 0; j < (finale ? 5 : 1); j++) {
          batch.shell(i + j, finale ? j - 2 : lane, age, colors[(i + j) % colors.length], low, soft, gain);
        }
      }
      // Only play a fresh crossing. Never queue missed sounds after a seek, hidden tab or reconnect.
      const crackle = this.elapsed >= at + .7;
      const cue = at + (crackle ? .7 : .2);
      if (cue <= this.heard || cue > this.elapsed || this.elapsed - cue > .35) continue;
      this.heard = cue;
      if (local) {
        sound.play(crackle ? 'fireworkCrackle' : finale ? 'fireworkFinale' : 'firework', px + (finale ? 0 : lane * 31), py);
        this.remember();
      }
    }
    batch?.flush();
  }

  private remember() {
    try { sessionStorage.setItem('gridlock.fireworks', JSON.stringify({ key: this.key, heard: this.heard })); } catch {}
  }

  dispose() {
    const p = this.sparks?.points;
    if (p) { p.removeFromParent(); p.geometry.dispose(); p.material.dispose(); }
  }
}
