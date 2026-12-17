// Visual effects for server FX events and continuous effects (smoke, fire, skids, glows). Heights
// passed in are over the ground at that point (world/terrain.ts: the hills), except a shot's z0.
import * as THREE from 'three';
import { WEAPONS } from '../../shared/packs';
import { HIT, PEE_OFF } from '../../shared/protocol';
import { groundAt } from '../../shared/world/terrain';
import { beamTexture } from './carLights';
import { groundSpans } from './groundSpans';
import { ParticleLayer } from './particles';
import { blastExtras } from './blast';
import { TireSmoke } from './tireSmoke';

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class Effects {
  readonly add: ParticleLayer;     // fire, flashes, tracers, sparks, glows
  readonly alpha: ParticleLayer;   // smoke, dust
  readonly decals: ParticleLayer;  // blood, scorch, skids (long-lived, on the ground)
  readonly glow: ParticleLayer;    // night lights pooled on the ground, rebuilt each frame
  readonly beams: ParticleLayer;   // headlight beams on the road, rebuilt each frame
  readonly bills: ParticleLayer;   // banknotes thrown at a dancer, lying where they fall
  /** A blast's fire and its smoke and dust, turned to face you (render/blast.ts). */
  readonly blastFire: ParticleLayer;
  readonly blastSmoke: ParticleLayer;
  /** Burnout smoke: lit puffs that build into a cloud (render/tireSmoke.ts). */
  readonly puffs: TireSmoke;
  private flashes: { light: THREE.PointLight; t: number; max: number; i: number }[] = [];

  constructor(scene: THREE.Scene, private lights: THREE.PointLight[]) {
    this.decals = new ParticleLayer(scene, 2400, false, 1);
    this.glow = new ParticleLayer(scene, 900, true, 2);
    this.beams = new ParticleLayer(scene, 500, true, 2, beamTexture());
    this.alpha = new ParticleLayer(scene, 900, false, 3);
    this.add = new ParticleLayer(scene, 1400, true, 4);
    this.bills = new ParticleLayer(scene, 700, false, 2, billTexture());
    this.blastSmoke = new ParticleLayer(scene, 400, false, 3, undefined, true);
    this.blastFire = new ParticleLayer(scene, 200, true, 4, undefined, true);
    this.puffs = new TireSmoke(scene);
  }

  /** Seconds left of a big blast's slow beat: its fire and smoke (only the effects: the game, shared
   *  with everyone, keeps time) run slow, then catch up to speed. */
  private slowT = 0;
  slowBeat(s: number): void { this.slowT = Math.max(this.slowT, s); }

  update(dt: number): void {
    if (this.slowT > 0) { this.slowT -= dt; dt *= 0.3 + 0.7 * Math.max(0, 1 - this.slowT / 0.6) ** 2; }
    this.add.update(dt);
    this.bills.update(dt);
    this.alpha.update(dt);
    this.decals.update(dt);
    this.blastFire.update(dt);
    this.blastSmoke.update(dt);
    this.puffs.update(dt);
    for (const f of this.flashes) {
      f.t += dt;
      f.light.intensity = f.i * Math.max(0, 1 - f.t / f.max);
    }
    this.flashes = this.flashes.filter((f) => f.t < f.max);
  }

  private flash(x: number, y: number, z: number, intensity: number, dur: number, color = '#ffb060'): void {
    const light = this.lights.find((l) => !this.flashes.some((f) => f.light === l)) ?? this.lights[0];
    light.position.set(x, z, y);
    light.color.set(color);
    this.flashes = this.flashes.filter((f) => f.light !== light);
    this.flashes.push({ light, t: 0, max: dur, i: intensity });
  }

  /** `z0`: how high (in the scene) it leaves the gun; the tracer runs from there to the hit, `end` m
   *  over the ground there, else at body height. Without `z0`, `start` m (else body height) over the
   *  ground it left from. */
  shot(x0: number, y0: number, x1: number, y1: number, wi: number, hit: number, z0?: number, end?: number, start?: number): void {
    z0 ??= groundAt(x0, y0) + (start ?? 1.2);
    const spec = WEAPONS[wi];
    const z1 = groundAt(x1, y1) + (end ?? 1.2);
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy);
    const ang = Math.atan2(dy, dx);
    if (spec.kind === 'flame') {
      for (let k = 0; k < 3; k++) {
        const t = Math.random();
        this.add.spawn({ x: x0 + dx * t * 0.3, y: y0 + dy * t * 0.3, z: z0 - 0.2, vx: (dx / len) * rnd(9, 14) + rnd(-1.5, 1.5), vy: (dy / len) * rnd(9, 14) + rnd(-1.5, 1.5),
          size: 0.6, grow: 2.6, max: rnd(0.5, 0.8), r: 1, g: rnd(0.45, 0.7), b: 0.15, a: 0.9, drag: 1.5 });
      }
      return;
    }
    const tc = new THREE.Color(spec.tracer);
    // A streak flat along the ground; climbing or dropping, a run of short ones down the slope.
    const n = Math.min(24, Math.max(1, Math.ceil(Math.abs(z1 - z0) / 0.5)));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      this.add.spawn({ x: x0 + dx * t, y: y0 + dy * t, z: z0 + (z1 - z0) * t, size: 0.09, stretch: Math.max(1, len / n / 0.09), rot: ang, max: 0.06, r: tc.r, g: tc.g, b: tc.b, a: 0.9 });
    }
    // The muzzle flash, at the gun's mouth.
    this.add.spawn({ x: x0, y: y0, z: z0, size: 0.9, max: 0.05, r: 1, g: 0.8, b: 0.4, a: 1 });
    if (Math.random() < 0.35) this.flash(x0, y0, z0 + 0.8, 6, 0.06);
    if (hit === HIT.wall || hit === HIT.metal) {
      for (let k = 0; k < 3; k++) {
        this.add.spawn({ x: x1, y: y1, z: z1 - 0.2, vx: rnd(-5, 5), vy: rnd(-5, 5), size: 0.15, max: 0.2, r: 1, g: 0.85, b: 0.5, drag: 4 });
      }
      this.alpha.spawn({ x: x1, y: y1, z: z1 - 0.2, size: 0.5, grow: 1.5, max: 0.5, r: 0.7, g: 0.68, b: 0.62, a: 0.4 });
    }
  }

  blood(x: number, y: number): void {
    const g = groundAt(x, y);
    for (let k = 0; k < 4; k++) {
      this.alpha.spawn({ x, y, z: g + 0.9, vx: rnd(-3, 3), vy: rnd(-3, 3), size: 0.25, max: 0.35, r: 0.55, g: 0.02, b: 0.02, a: 0.9, drag: 5 });
    }
    this.decals.spawn({ x: x + rnd(-0.4, 0.4), y: y + rnd(-0.4, 0.4), z: g + 0.04, size: rnd(0.6, 1.3), max: 40, r: 0.35, g: 0.01, b: 0.01, a: 0.85, rot: rnd(0, 6) });
  }

  explosion(x: number, y: number, radius: number, height = 0): void {
    const g = groundAt(x, y) + height;
    const big = radius > 3;
    for (let k = 0; k < (big ? 26 : 8); k++) {
      const a = rnd(0, Math.PI * 2), s = rnd(2, big ? 14 : 5);
      this.add.spawn({ x, y, z: g + rnd(0.5, 2), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(0, 3), size: rnd(1.5, 3) * (big ? 1 : 0.6), grow: big ? 6 : 3,
        max: rnd(0.35, 0.7), r: 1, g: rnd(0.45, 0.75), b: 0.2, a: 1, drag: 3 });
    }
    for (let k = 0; k < (big ? 18 : 6); k++) {
      const a = rnd(0, Math.PI * 2), s = rnd(1, 6);
      this.alpha.spawn({ x, y, z: g + rnd(1, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 2, size: rnd(2, 4), grow: 4, max: rnd(1.8, 3.2), r: 0.13, g: 0.12, b: 0.11, a: 0.75, drag: 1.2 });
    }
    this.add.spawn({ x, y, z: g + 1, size: radius * 3.5, max: 0.18, r: 1, g: 0.9, b: 0.7, a: 1 });
    if (big && height < 0.1) this.decals.spawn({ x, y, z: g + 0.03, size: radius * 1.4, max: 60, r: 0.05, g: 0.05, b: 0.05, a: 0.75 });
    if (big && height < 0.1) blastExtras(this.blastFire, this.blastSmoke, x, y, g, radius);
    this.flash(x, y, g + 6, big ? 60 : 15, big ? 0.5 : 0.25);
  }

  snowHit(x: number, y: number, z: number): void {
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4, speed = rnd(.6, 3);
      this.blastSmoke.spawn({ x, y, z: z + .06, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        vz: rnd(.5, 2.8), fall: 9.8, size: rnd(.12, .32), grow: .3, max: .38, r: .88, g: .95, b: 1, a: .95 });
    }
  }

  splash(x: number, y: number): void {
    for (let k = 0; k < 10; k++) {
      const a = rnd(0, Math.PI * 2);
      this.alpha.spawn({ x, y, z: groundAt(x, y) + 0.3, vx: Math.cos(a) * 4, vy: Math.sin(a) * 4, size: 0.8, grow: 2, max: 0.8, r: 0.85, g: 0.92, b: 0.95, a: 0.7, drag: 2 });
    }
  }

  /** A burst hydrant, for `dt` s: a column of water up out of the stub that falls back as spray
   *  round it, mist off the top, and the street going dark and wet underneath. */
  gush(x: number, y: number, dt: number): void {
    const g = groundAt(x, y), many = (rate: number) => Math.floor(rate * dt + Math.random());
    // The column: a tight core going up, and droplets peeling off it to fall wide.
    for (let k = many(40); k > 0; k--) {
      const up = rnd(9, 11), a = rnd(0, Math.PI * 2), out = rnd(0, 0.25);
      this.alpha.spawn({ x: x + rnd(-0.05, 0.05), y: y + rnd(-0.05, 0.05), z: g + 0.5, vx: Math.cos(a) * out, vy: Math.sin(a) * out, vz: up, fall: 9.8,
        size: rnd(0.18, 0.28), grow: 0.3, max: up / 9.8 * 1.6, r: 0.8, g: 0.9, b: 0.98, a: 0.85, drag: 0.1 });
    }
    for (let k = many(30); k > 0; k--) {
      const up = rnd(5, 9), a = rnd(0, Math.PI * 2), out = rnd(0.8, 2.2);
      this.alpha.spawn({ x: x + rnd(-0.1, 0.1), y: y + rnd(-0.1, 0.1), z: g + 0.5, vx: Math.cos(a) * out, vy: Math.sin(a) * out, vz: up, fall: 9.8,
        size: rnd(0.07, 0.13), max: (2 * up) / 9.8 + 0.05, r: 0.88, g: 0.94, b: 1, a: 0.9, drag: 0.1 });
    }
    // Where it comes down: spray thrown off the sidewalk round it.
    for (let k = many(16); k > 0; k--) {
      const a = rnd(0, Math.PI * 2), r = rnd(0.8, 2.4), s = rnd(1, 2);
      this.alpha.spawn({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, z: g + 0.1, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(0.5, 1.2), fall: 9.8,
        size: rnd(0.2, 0.35), grow: 1, max: rnd(0.3, 0.5), r: 0.85, g: 0.92, b: 0.96, a: 0.45, drag: 2 });
    }
    for (let k = many(1.5); k > 0; k--) {
      this.alpha.spawn({ x: x + rnd(-0.3, 0.3), y: y + rnd(-0.3, 0.3), z: g + rnd(4, 5.5), vx: rnd(-0.4, 0.4), vy: rnd(-0.4, 0.4), vz: -0.3,
        size: rnd(0.8, 1.2), grow: 1, max: rnd(0.8, 1.2), r: 0.9, g: 0.95, b: 1, a: 0.12, drag: 0.8 });
    }
    for (let k = many(1.4); k > 0; k--) {
      this.decals.spawn({ x: x + rnd(-0.8, 0.8), y: y + rnd(-0.8, 0.8), z: g + 0.02, size: rnd(2, 3.6), max: 25, r: 0.06, g: 0.08, b: 0.1, a: 0.16, rot: rnd(0, 6) });
    }
  }

  /** A melee blow landing at height `z`: a quick pale flash where it connects and a few short
   *  streaks off it; low down (a stomp), a puff of dust off the sidewalk too. */
  impact(x: number, y: number, z: number): void {
    const g = groundAt(x, y);
    this.add.spawn({ x, y, z: g + z, size: 0.75, grow: 2, max: 0.07, r: 1, g: 0.95, b: 0.85, a: 0.7 });
    for (let k = 0; k < 4; k++) {
      const a = rnd(0, Math.PI * 2), s = rnd(4, 7);
      this.add.spawn({ x, y, z: g + z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: a, size: 0.07, stretch: 4, max: 0.09, r: 1, g: 0.92, b: 0.8, a: 0.8, drag: 6 });
    }
    if (z < 0.6) {
      for (let k = 0; k < 5; k++) {
        const a = rnd(0, Math.PI * 2), s = rnd(1, 2.2);
        this.alpha.spawn({ x, y, z: g + 0.15, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: 0.4, size: rnd(0.35, 0.55), grow: 1.4, max: rnd(0.4, 0.6), r: 0.55, g: 0.53, b: 0.5, a: 0.35, drag: 3 });
      }
    }
  }

  spark(x: number, y: number): void {
    for (let k = 0; k < 8; k++) {
      this.add.spawn({ x, y, z: groundAt(x, y) + 0.8, vx: rnd(-8, 8), vy: rnd(-8, 8), size: 0.18, max: 0.3, r: 1, g: 0.8, b: 0.4, drag: 3 });
    }
  }

  /** A bare rim grinding on the road: a spray of short white-hot sparks thrown back off the wheel,
   *  low over the asphalt. `vx, vy` the car's velocity, `k` (0..1) how fast it's going. */
  rimSparks(x: number, y: number, vx: number, vy: number, k: number): void {
    const z = groundAt(x, y) + 0.12;
    for (let n = 0; n < 3; n++) {
      // Each a short streak along the way it flies.
      const t = rnd(0.3, 0.7), sx = -vx * t + rnd(-3, 3), sy = -vy * t + rnd(-3, 3);
      this.add.spawn({ x: x + rnd(-0.1, 0.1), y: y + rnd(-0.1, 0.1), z, vx: sx, vy: sy, vz: rnd(0.5, 2.5), rot: Math.atan2(sy, sx),
        size: rnd(0.14, 0.22), stretch: rnd(2.5, 4.5) * (0.6 + k * 0.6), max: rnd(0.15, 0.35), r: 1, g: rnd(0.75, 0.95), b: rnd(0.4, 0.7), drag: 3 });
    }
  }

  smoke(x: number, y: number, z: number, dark: number): void {
    const c = 0.55 - dark * 0.45;
    this.alpha.spawn({ x: x + rnd(-0.5, 0.5), y: y + rnd(-0.5, 0.5), z: groundAt(x, y) + z, vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6), vz: 2, size: rnd(0.7, 1.3), grow: 2.2, max: rnd(1.2, 2), r: c, g: c, b: c, a: 0.55, drag: 0.6 });
  }

  /** A puff of white steam drifting off a stack top `z` m up (a works' stacks: render/worksSteam.ts). */
  steam(x: number, y: number, z: number): void {
    this.alpha.spawn({ x: x + rnd(-0.4, 0.4), y: y + rnd(-0.4, 0.4), z: groundAt(x, y) + z, vx: rnd(0.3, 1.1), vy: rnd(-0.4, 0.4), vz: rnd(1.2, 2), size: rnd(1, 1.6), grow: 1.6, max: rnd(3, 4.5), r: 0.86, g: 0.86, b: 0.84, a: 0.42, drag: 0.35 });
  }

  fire(x: number, y: number, r: number, height = 0): void {
    this.add.spawn({ x: x + rnd(-r, r) * 0.6, y: y + rnd(-r, r) * 0.6, z: groundAt(x, y) + height + rnd(0.4, 1.5), vz: 2.5, vx: rnd(-0.5, 0.5), vy: rnd(-0.5, 0.5), size: rnd(0.8, 1.6) * Math.max(0.6, r / 2), grow: -0.6, max: rnd(0.35, 0.6), r: 1, g: rnd(0.4, 0.65), b: 0.12, a: 0.95 });
    if (Math.random() < 0.2) this.smoke(x, y, height + 2.5, 1);
  }

  /** A stretch of tire mark from one wheel position to the next: laid end to end they make an
   *  unbroken black streak that fades after a while. `k` (0..1) is how hard it slid. On whatever the
   *  tire ran over, road or raised sidewalk: cut where it crosses the curb (groundSpans.ts). */
  skid(x0: number, y0: number, x1: number, y1: number, k: number): void {
    if (Math.hypot(x1 - x0, y1 - y0) < 0.02) return;
    const w = 0.3, rot = Math.atan2(y1 - y0, x1 - x0);
    for (const s of groundSpans(x0, y0, x1, y1)) {
      const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
      this.decals.spawn({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2, z: s.z + 0.025, size: w, stretch: (len + w * 0.6) / w, rot,
        max: 22, r: 0.04, g: 0.04, b: 0.04, a: 0.35 + 0.3 * k });
    }
  }

  /** Someone at (x, y) facing `a` peeing on the wall PEE_OFF m ahead, for `dt` s (PF.pee; `s` the
   *  figure's scale): a thin yellow arc from the fly to the wall, running down it, and a wet patch
   *  spreading at its foot that dries off over a minute. */
  pee(x: number, y: number, a: number, s: number, dt: number): void {
    const c = Math.cos(a), sn = Math.sin(a), g = groundAt(x, y), many = (rate: number) => Math.floor(rate * dt + Math.random());
    const fx = x + c * 0.2 * s, fy = y + sn * 0.2 * s, reach = PEE_OFF - 0.2 * s, speed = 2.2;
    const wx = x + c * PEE_OFF * 0.96, wy = y + sn * PEE_OFF * 0.96;
    for (let k = many(70); k > 0; k--) {
      const u = speed * rnd(0.94, 1.06);
      this.alpha.spawn({ x: fx, y: fy, z: g + 0.78 * s, vx: c * u, vy: sn * u, vz: rnd(0.7, 0.9), fall: 9.8,
        size: rnd(0.05, 0.08), max: reach / u, r: 0.97, g: 0.86, b: 0.3, a: 0.9 });
    }
    for (let k = many(25); k > 0; k--) {
      this.alpha.spawn({ x: wx + rnd(-0.05, 0.05), y: wy + rnd(-0.05, 0.05), z: g + 1.1, vz: -1.5, fall: 9.8, land: g + 0.03,
        size: rnd(0.06, 0.1), max: 0.6, r: 0.9, g: 0.78, b: 0.25, a: 0.55 });
    }
    for (let k = many(1.5); k > 0; k--) {
      const back = rnd(0.05, 0.4), side = rnd(-0.25, 0.25);
      this.decals.spawn({ x: wx - c * back - sn * side, y: wy - sn * back + c * side, z: g + 0.021, size: rnd(0.35, 0.7), max: 60,
        r: 0.3, g: 0.26, b: 0.08, a: 0.4, rot: rnd(0, 6) });
    }
  }

  /** White water churned up behind a boat's stern, spreading and fading on the surface; `k` (0..1)
   *  is how fast it's going, `w` the hull's width. */
  foam(x: number, y: number, k: number, w: number,level=0): void {
    for (let n = 0; n < 2; n++) {
      this.alpha.spawn({ x: x + rnd(-w, w) * 0.3, y: y + rnd(-w, w) * 0.3, z: level+0.06, vx: rnd(-0.6, 0.6), vy: rnd(-0.6, 0.6),
        size: rnd(0.5, 0.9) * w * 0.5, grow: 1.2 + k, max: rnd(1.4, 2.4), r: 0.88, g: 0.93, b: 0.95, a: 0.35 + 0.3 * k, drag: 1.2 });
    }
  }

  /** Pale tire smoke billowing off a sliding wheel; `k` (0..1) is how hard it slid, `heat` (0..1)
   *  how cooked the tires are in a long burnout: bigger, longer-lived, denser, grayer clouds. */
  tyreSmoke(x: number, y: number, k: number, heat = 0): void {
    const c = rnd(0.78, 0.88) - heat * 0.22;
    this.alpha.spawn({ x: x + rnd(-0.3, 0.3), y: y + rnd(-0.3, 0.3), z: groundAt(x, y) + 0.35, vx: rnd(-0.8, 0.8) * (1 + heat), vy: rnd(-0.8, 0.8) * (1 + heat), vz: rnd(0.4, 1.1),
      size: rnd(0.6, 1.0) * (1 + heat * 1.4), grow: 2.6 + heat * 2.4, max: rnd(0.9, 1.6) * (1 + heat * 1.8), r: c, g: c, b: c, a: 0.18 + 0.22 * k + 0.15 * heat, drag: 1.4 });
  }

  muzzle(x: number, y: number): void {
    this.add.spawn({ x, y, z: groundAt(x, y) + 1.3, size: 1.2, max: 0.06, r: 1, g: 0.75, b: 0.35, a: 1 });
  }

  /** Making it rain: `n` bills flung from the thrower's hand at (fx, fy) over the dancer at (x, y),
   *  fanning out, turning and fluttering down to lie on the stage (`land` m up) for a while. */
  rain(x: number, y: number, n: number, land: number, fx: number, fy: number): void {
    const g = groundAt(x, y), floor = g + land + 0.02;
    for (let k = 0; k < n; k++) {
      // Where each one comes down: round her, a bit short or long of her.
      const a = rnd(0, Math.PI * 2), r = Math.sqrt(Math.random()) * 1.1;
      const tx = x + Math.cos(a) * r, ty = y + Math.sin(a) * r;
      // Up out of the hand, then drifting down slowly (paper: the air holds it up).
      const up = rnd(1.2, 2.4), t = rnd(1.1, 1.8);
      const shade = rnd(0.85, 1);
      this.bills.spawn({ x: fx + rnd(-0.15, 0.15), y: fy + rnd(-0.15, 0.15), z: g + 1.5, vx: (tx - fx) / t, vy: (ty - fy) / t, vz: up, fall: 3.2, drag: 0.25,
        spin: rnd(-7, 7), rot: rnd(0, 6), land: floor + k * 0.0015, size: 0.13, stretch: 2.3, max: rnd(40, 55), keep: true,
        r: 0.78 * shade, g: 0.86 * shade, b: 0.7 * shade, a: 1 });
    }
  }
}

/** A banknote seen from above, as a shape (the layer tints it; the shader reads only alpha): the
 *  paper, with its portrait oval and corner panels a little see-through so the print shows. */
let billTex: THREE.Texture | null = null;
function billTexture(): THREE.Texture {
  if (billTex) return billTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 28;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff'; ctx.fillRect(1, 1, 62, 26);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(32, 14, 7, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(8, 9, 8, 10); ctx.fillRect(48, 9, 8, 10);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, 56, 20);
  billTex = new THREE.CanvasTexture(c);
  return billTex;
}
