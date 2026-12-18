// The sky you see at eye level (eyeLevel.ts): from the fog's color at the horizon up to a deeper
// zenith, grayer under cloud, near black at night with the stars (starMap.ts) when it's clear and
// the city's sodium glow on the haze low over the rooftops (stronger under cloud). From above the
// camera only ever sees the ground, so the dome is drawn at eye level only.
// Dusk and dawn follow the sun: the warm glow sits on the horizon toward it, gold where it sets or
// rises and orange to red off to each side, gone a quarter of the way around; opposite it the sky stays cool,
// Earth's shadow a dark blue band low down under the pink Belt of Venus. Once the sun's down the
// glow sinks and narrows toward where it set, then fades before the stars come out.
import * as THREE from 'three';
import { atEyeLevel } from './eyeLevel';
import type { NightSky } from '../../shared/nightSky';
import { NightBodies } from './nightBodies';
import { StarMap } from './starMap';

/** Inside the camera's far plane (scene.ts: 900 m). */
const R = 820;

/** Where the stars are seen from: how far through the year (shared/calendar.ts; the stage's daylight
 *  follows it too: scene.ts), and the faintest magnitude its lights let through (starMap.ts starLimit). */
export interface StarSight { yearT: number; limit: number; day?: number; bodies?: NightSky; aperture?: number }

/** Where the sun is: the direction the scene's light comes from (scene.ts sunDir; only its bearing
 *  is read) and how high it is on its arc (-1 midnight, 0 on the horizon, 1 noon). */
export interface SunSight { dir: THREE.Vector3; height: number }

/** Overhead at dusk and dawn, clear: a deep blue. */
const ZENITH_DUSK = new THREE.Color('#1f3a78');
const smooth = THREE.MathUtils.smoothstep;

export class SkyDome {
  private uniforms = {
    uHorizon: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uGlow: { value: 0 },
    uHaze: { value: 0 }, uHazeHeight: { value: 0.08 },
    /** The sun's bearing across the ground (three x, z), a unit vector. */
    uSun: { value: new THREE.Vector2(1, 0) },
    /** How strong the warm glow is, how fast it fades off to the sides and up the sky. */
    uTwi: { value: 0 }, uSpread: { value: 1.5 }, uLow: { value: 6 },
    /** Opposite the sun: how strong the shadow and the belt are, and how high the shadow's top is. */
    uAnti: { value: 0 }, uShadowTop: { value: 0.03 },
    uGold: { value: new THREE.Color('#ffc478') }, uOrange: { value: new THREE.Color('#ff7f3a') },
    uRose: { value: new THREE.Color('#c45a6e') },
    uShade: { value: new THREE.Color('#2a3558') }, uBelt: { value: new THREE.Color('#c99aa6') },
  };
  private mesh: THREE.Mesh;
  private bodies: NightBodies;
  private stars: StarMap;
  private zenithDay = new THREE.Color('#3f74c4');
  private zenithGrey = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `uniform vec3 uHorizon; uniform vec3 uZenith; uniform float uGlow, uHaze, uHazeHeight; varying vec3 vDir;
        uniform vec2 uSun; uniform float uTwi, uSpread, uLow, uAnti, uShadowTop;
        uniform vec3 uGold, uOrange, uRose, uShade, uBelt;
        void main() {
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          float t = pow(h, 0.55);
          vec3 c = mix(uHorizon, uZenith, t);
          // Uniform branches keep one prewarmed program. Skip the azimuth,
          // powers and exponentials outside the short twilight window.
          if (uTwi > 0.0 || uAnti > 0.0) {
            // Toward the sun (1) or away from it (-1), around the horizon.
            float ca = dot(d.xz / max(length(d.xz), 1e-4), uSun);
            // The glow toward the sun: wide and low, gold right where it sets, orange to the sides and
            // rosier up its top edge; nothing a quarter of the way around.
            float toward = max(ca, 0.0), core = pow(toward, 10.0);
            vec3 warm = mix(mix(uOrange, uRose, smoothstep(0.06, 0.35, h)), uGold, core * exp(-h * 6.0));
            c = mix(c, warm, clamp(uTwi * pow(toward, uSpread) * exp(-h * uLow) * (0.7 + 0.5 * core), 0.0, 0.92));
            // Opposite it: Earth's shadow low down, the pink belt above it.
            float away = sqrt(max(-ca, 0.0)) * uAnti;
            float shadow = 1.0 - smoothstep(uShadowTop * 0.5, uShadowTop, h);
            float belt = smoothstep(uShadowTop, uShadowTop + 0.05, h) * (1.0 - smoothstep(uShadowTop + 0.07, uShadowTop + 0.24, h));
            c = mix(c, uShade, away * shadow * 0.75);
            c = mix(c, uBelt, away * belt * 0.5);
          }
          // The city's own light on the haze at night: sodium orange low down, fading up the sky.
          if (uGlow > 0.0) c += vec3(0.08, 0.044, 0.019) * uGlow * (exp(-h * 11.0) * 0.9 + exp(-h * 4.0) * 0.08);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          // Scene fog is applied after tone mapping. Match its displayed color at the horizon,
          // including when the city glow or twilight colors the sky higher up.
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizon, uHaze * (1.0 - smoothstep(0.38*uHazeHeight, uHazeHeight, h)));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 16), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.mesh.visible = false;
    scene.add(this.mesh);
    this.bodies = new NightBodies(scene);
    this.stars = new StarMap(scene);
  }

  // Fully fogged geometry still silhouettes against a gradient sky.
  // Continue the exact fog color above the skyline on long crossings.
  horizonFade(k:number){
    const u=this.uniforms;
    u.uHaze.value=Math.max(k,u.uHaze.value);
    u.uHazeHeight.value=Math.max(.5*k,u.uHazeHeight.value);
  }

  /** After the weather's set the fog: `horizon` its color, `night` 0..1, `grey` cloud/fog 0..1, the
   *  game's `hour`, where the stars are seen from (`sight`), the renderer's pixel ratio, and where
   *  the sun is (`sun`). */
  update(camera: THREE.Camera, horizon: THREE.Color, night: number, grey: number, hour: number, sight: StarSight, px: number, sun: SunSight, fog = 0): void {
    this.mesh.visible = atEyeLevel();
    // Stars come out only once the dusk's gone (and go before the dawn shows), and any cloud, fog or
    // haze soon hides them.
    const dark = smooth(night, 0.6, 1), clear = 1 - smooth(grey, 0, 0.3);
    this.stars.update(camera, this.mesh.visible ? dark * dark * clear : 0, sight.yearT, hour, sight.limit + (sight.aperture ?? 0) / 120, px);
    this.bodies.update(camera, this.mesh.visible ? sight.bodies : undefined, night, grey, px, sight.aperture);
    if (!this.mesh.visible) return;
    this.mesh.position.copy(camera.position);
    const u = this.uniforms;
    u.uHorizon.value.copy(horizon);
    u.uHaze.value = Math.max(smooth(night, 0.5, 1), fog);
    u.uHazeHeight.value = 0.08 + 0.42 * fog;
    // Clear day: a deeper blue overhead; cloud: a little darker than the horizon; night: darker still.
    this.zenithGrey.copy(horizon).multiplyScalar(0.82);
    u.uZenith.value.copy(this.zenithDay).lerp(this.zenithGrey, Math.max(grey, night));
    if (night > 0) u.uZenith.value.multiplyScalar(1 - 0.6 * night);
    // Dusk and dawn, clear: overhead stays a deep blue as the sun goes down, not gray.
    const open = 1 - smooth(grey, 0.05, 0.6);
    u.uZenith.value.lerp(ZENITH_DUSK, Math.sin(Math.PI * night) * 0.75 * open);
    // The city's glow on the haze once it's dark (not a ring of orange round the dusk).
    u.uGlow.value = smooth(night, 0.5, 1) * (0.55 + 0.45 * grey);
    // The glow toward the sun: it grows as the sun nears the horizon, and once the sun's down sinks
    // and narrows toward where it set, gone before the stars come out. Cloud, fog and haze mute it.
    const sh = sun.height, sunk = THREE.MathUtils.clamp(-sh / 0.12, 0, 1);
    const flat = Math.hypot(sun.dir.x, sun.dir.z) || 1;
    u.uSun.value.set(sun.dir.x / flat, sun.dir.z / flat);
    u.uTwi.value = (1 - smooth(sh, 0.02, 0.3)) * smooth(sh, -0.12, -0.015) * open;
    u.uSpread.value = 1.5 + 3 * sunk;
    u.uLow.value = 5 + 10 * sunk;
    // Opposite: Earth's shadow rises up the sky as the sun sinks, the belt above it, both gone by dark.
    u.uAnti.value = (1 - smooth(sh, 0, 0.08)) * smooth(sh, -0.12, -0.04) * open;
    u.uShadowTop.value = 0.02 + 0.12 * sunk;
  }
}
