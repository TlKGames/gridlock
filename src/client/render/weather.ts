// The weather you see (shared/world/weather.ts; the server picks it): rain falling round the camera,
// slanting in the wind, and in a storm lightning lighting up the whole city for a moment. Cloud,
// fog and the light under them are the Stage's (render/scene.ts applyWeather).
import { RainCover, rainIndex } from './rainCover';
import * as THREE from 'three';
import { skyOf, type Sky } from '../../shared/world/weather';
import { Rng } from '../../shared/rng';
import { Snowfall } from './snowfall';
import { softLightning } from '../game/accessSettings';

/** Raindrops at the heaviest (a storm); lighter rain draws fewer of them. */
const DROPS = 24000;
/** The square of ground the drops are spread over (m): a power of two, wrapped round the camera.
 *  It only steps when the view outgrows it (or shrinks well inside it): a span that followed the
 *  zoom would slide every drop across the screen as the camera pulls back with speed. The full
 *  count fills FULL_TILE; smaller tiles draw fewer, so the rain is as thick whatever the tile. */
const MIN_TILE = 32, FULL_TILE = 128;
/** How fast a drop falls (m/s), and how long a streak it draws (m). */
const FALL = 30, STREAK = 2.8;
/** The wind a storm blows the rain along (m/s, on x and y); plain rain gets less of it. */
const GUST = [7, 3] as const;

const vertex = /* glsl */ `
  attribute vec3 seed;
  attribute float tip;
  uniform float uTime, uTop, uFloor, uSpeed, uLen, uSpan;
  uniform vec2 uFocus, uWind;
  uniform vec4 uRoom;
  varying float vA;
  varying vec3 vRain;
  void main() {
    // Fixed in the world, wrapped round the camera as it moves.
    vec2 base = uFocus + (fract(seed.xy - uFocus / uSpan) - 0.5) * uSpan;
    float fallT = uTop / uSpeed;
    float ph = fract(seed.z - uTime / fallT);
    float since = (1.0 - ph) * fallT;
    vec2 at = base + uWind * since;
    // The streak leans further than the drop drifts, so straight down the camera it still reads as rain.
    vec3 v = normalize(vec3(uWind.x * 2.5, -uSpeed, uWind.y * 2.5));
    vec3 p = vec3(at.x, uFloor + ph * uTop, at.y) - v * uLen * tip;
    // None inside the room you're in (its roof is off to show you inside).
    bool inRoom = at.x > uRoom.x && at.x < uRoom.z && at.y > uRoom.y && at.y < uRoom.w;
    vA = inRoom ? 0.0 : (1.0 - tip * 0.85);
    vRain = p;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }`;
const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  uniform sampler2D uCover;
  uniform vec3 uCoverFrame;
  varying vec3 vRain;
  varying float vA;
  void main() {
    if (vA <= 0.0) discard;
    vec2 uv = (vRain.xz - uCoverFrame.xy) / uCoverFrame.z;
    float roof = texture2D(uCover, uv).r;
    float above = vRain.y - roof;
    if (above < 0.0) discard;
    // A short bright contact at the surface, using the same streak and draw call.
    float hit = roof > 0.0 ? 1.0 - smoothstep(0.0, 0.14, above) : 0.0;
    gl_FragColor = vec4(uColor, uAlpha * mix(vA, 1.0, hit));
  }`;

const NOWHERE = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);

export class WeatherView {
  /** What the sky's doing now. */
  readonly sky: Sky = { cloud: 0, rain: 0, storm: 0, fog: 0, snow: 0 };
  /** A freezing season (set by the game: shared/world/weather.ts freezes): rain falls as snow. */
  freezing = false;
  /** Lightning strikes so far (audio/weatherSound.ts plays each one's thunder). */
  strikes = 0;
  /** A lightning flash (0..1), as it lights the city. */
  flash = 0;
  private wire: [number, number, number] = [0, 0, 1];
  private shown: [number, number, number] = [0, 0, 1];
  private mesh: THREE.LineSegments;
  private cover: RainCover;
  private mat: THREE.ShaderMaterial;
  /** Snow, when it falls instead (snowfall.ts), on the same square of ground. */
  readonly snowfall: Snowfall;
  private clock = 0;
  private tile = FULL_TILE;
  /** Several snapshots can carry the same strike. Animate and sound it only once. */
  private lastBolt = -1;
  private pending?: [number, number, number, number];
  distance = 0;
  private arc = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({
    color: 0xddeaff, transparent: true, fog: false, depthWrite: false, toneMapped: false,
  }));

  private previous?:Sky;
  private elapsed=0;
  arrive(sky:Sky){
    this.previous=sky;
    this.elapsed=0;
    Object.assign(this.sky,sky);
  }
  bolt(b?: [number, number, number, number]) {
    if (b && b[0] !== this.lastBolt) { this.pending = b; this.lastBolt = b[0]; }
  }
  private strike = -1;

  constructor(scene: THREE.Scene) {
    this.cover = new RainCover(rainIndex(scene));
    this.arc.visible = false; scene.add(this.arc);
    const seed = new Float32Array(DROPS * 6), tip = new Float32Array(DROPS * 2);
    for (let i = 0; i < DROPS; i++) {
      const sx = Math.random(), sy = Math.random(), sz = Math.random();
      seed.set([sx, sy, sz, sx, sy, sz], i * 6);
      tip[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    geo.setAttribute('tip', new THREE.BufferAttribute(tip, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: {
        uCover: { value: this.cover.texture }, uCoverFrame: { value: this.cover.frame },
        uTime: { value: 0 }, uFloor: { value: 0 }, uTop: { value: 40 }, uSpeed: { value: FALL }, uLen: { value: STREAK },
        uFocus: { value: new THREE.Vector2() }, uSpan: { value: FULL_TILE }, uWind: { value: new THREE.Vector2() },
        uRoom: { value: NOWHERE.clone() }, uColor: { value: new THREE.Color('#c8d4e0') }, uAlpha: { value: 0.5 },
      },
    });
    this.mesh = new THREE.LineSegments(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.snowfall = new Snowfall(scene);
  }

  /** The weather from the server's snapshot (`wx`): spell from, spell to, how far between. */
  set(wx: [number, number, number] | undefined): void { if (wx) this.wire = wx; }

  /** Each frame: the rain over the ground in view (`vr`), from just under the camera (`camH` up),
   *  kept out of the open `room`. */
  update(dt: number, vr: { x0: number; y0: number; x1: number; y1: number }, camH: number, night: number,
    room: { x0: number; y0: number; x1: number; y1: number } | null, floor = 0): void {
    this.clock += dt;
    // Ease toward the server's word, so a snapshot's step isn't seen.
    const [f, t, k] = this.wire, s = this.shown;
    if (s[0] !== f || s[1] !== t) { s[0] = f; s[1] = t; s[2] = k; }
    s[2] += Math.max(-dt / 2, Math.min(dt / 2, k - s[2]));
    skyOf(s[0], s[1], s[2], this.sky, this.freezing);
    // Blend only the arriving player's sky. Residents, flood simulation
    // and the destination's weather clock keep running uninterrupted.
    if(this.previous){
      this.elapsed+=Math.min(dt,.1);
      const t=Math.min(1,this.elapsed/18),weight=1-t*t*(3-2*t);
      for(const key of ['cloud','rain','fog','storm','snow'] as const)
        this.sky[key]+=(this.previous[key]-this.sky[key])*weight;
      if(this.sky.storm<.15)this.pending=undefined;
      if(t===1)this.previous=undefined;
    }
    if (this.pending) {
      const [time, x, z, h] = this.pending;
      this.pending = undefined;
      this.distance = Math.hypot(x - (vr.x0 + vr.x1) / 2, z - (vr.y0 + vr.y1) / 2);
      const points: THREE.Vector3[] = [];
      const rng = new Rng(Math.round(time * 1000));
      let a = new THREE.Vector3(x, h, z);
      for (let i = 1; i <= 24; i++) {
        const b = a.clone().add(new THREE.Vector3(rng.range(-3, 3), 5, rng.range(-3, 3)));
        points.push(a, b);
        if (i % 5 === 0) {
          const c = b.clone().add(new THREE.Vector3(rng.range(-7, 7), -3, rng.range(-7, 7)));
          points.push(b, c, c, c.clone().add(new THREE.Vector3(3, -8, -3)));
        }
        a = b;
      }
      this.arc.geometry.setFromPoints(points);
      this.arc.geometry.computeBoundingSphere();
      this.strike = 0; this.strikes++;
    }
    this.lightning(dt);
    this.arc.visible = this.flash > 0 && !room;
    this.arc.material.opacity = this.flash;
    const rain = this.sky.rain, snow = this.sky.snow, u = this.mat.uniforms;
    this.mesh.visible = rain > 0.01;
    if (!this.mesh.visible && snow <= 0.01) { this.snowfall.update(this.clock, 0, 0, night, 0, this.tile, 0, u.uFocus.value, 0, null); return; }
    const need = Math.max(vr.x1 - vr.x0, vr.y1 - vr.y0) + 12;
    while (this.tile < need) this.tile *= 2;
    while (this.tile > MIN_TILE && need < this.tile * 0.4) this.tile /= 2;
    const share = Math.min(1, (this.tile / FULL_TILE) ** 2), top = Math.max(8, Math.min(60, camH * 0.8));
    u.uFocus.value.set((vr.x0 + vr.x1) / 2, (vr.y0 + vr.y1) / 2);
    if (room) u.uRoom.value.set(room.x0, room.y0, room.x1, room.y1); else u.uRoom.value.copy(NOWHERE);
    this.snowfall.update(this.clock, snow, this.sky.storm, night, this.flash, this.tile, share, u.uFocus.value, top, room ? u.uRoom.value : null);
    if (!this.mesh.visible) return;
    this.cover.update(u.uFocus.value.x, u.uFocus.value.y, this.tile);
    this.mesh.geometry.setDrawRange(0, 2 * Math.floor(DROPS * rain * share));
    u.uTime.value = this.clock;
    // Street and rooftop views need rain above the eye, even on an elevated platform.
    // Keep the fall period stable over small grade changes and wave motion.
    const band = Math.max(0, Math.floor(floor / 4) * 4);
    u.uFloor.value = Math.max(0, band - 24);
    u.uTop.value = Math.max(top, band + 8 - u.uFloor.value);
    u.uSpan.value = this.tile;
    const gust = 0.35 + 0.65 * this.sky.storm;
    u.uWind.value.set(GUST[0] * gust, GUST[1] * gust);
    u.uAlpha.value = (0.45 + 0.3 * rain) * (1 - 0.4 * night) + this.flash * 0.4;
  }

  dispose() { this.cover.texture.dispose(); }

  /** One strike drives the city, bolt and precipitation together. */
  private lightning(dt: number): void {
    if (this.strike < 0) return;
    this.strike += dt;
    const s = this.strike;
    if (s >= 0.6) {
      this.strike = -1;
      this.flash = 0;
    } else if (softLightning()) {
      // One glow with a flat tangent at the peak and at both ends.
      const glow = s < 0.16 ? THREE.MathUtils.smoothstep(s, 0, 0.16) : 1 - THREE.MathUtils.smoothstep(s, 0.16, 0.6);
      this.flash = 0.25 * glow;
    } else {
      this.flash = s < 0.07 ? 1 : s < 0.14 ? 0.15 : s < 0.22 ? 0.75 : 0.75 * (1 - (s - 0.22) / 0.38);
    }
  }
}
