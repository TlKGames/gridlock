// three.js scene, lights and the day/night cycle. World (x, y) maps to three (x, height, y).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Sky } from '../../shared/world/weather';
import { xray } from './xray';
import { mirrors } from './mirrorView';
import { atEyeLevel, watchEyeLevel } from './eyeLevel';
import { haloFogDepth } from './lightHalo';
import { cullDetail } from './detailReach';
import { SkyDome, type StarSight, type SunSight } from './skyDome';
import { UNIVERSE } from '../../shared/packs';
import { moonFill, nightSky } from '../../shared/nightSky';
import { daylight, EQUINOX, sunHour } from '../../shared/daylight';
import { SHADOW_ONLY } from './shadowLayer';

export type Quality = 'high' | 'medium' | 'low';

export interface Lighting {
  night: number;          // 0 day .. 1 full night
  /** How dark it is for lights to come on: night, or a dark sky by day (applyWeather). */
  gloom: number;
  hour: number;
}

const SKY_DAY = new THREE.Color('#9fb4c4');
const SKY_NIGHT = new THREE.Color('#0d1220');
const UP = new THREE.Vector3(0, 1, 0);

const SUN_DAY = new THREE.Color('#fff2dc');
const SUN_TWILIGHT = new THREE.Color('#ff9a5a');
const MOON = new THREE.Color('#7f9cff');
const AMBIENT_DAY = new THREE.Color('#cfe0ff');
const AMBIENT_NIGHT = new THREE.Color('#7d90c8');
const GROUND_DAY = new THREE.Color('#4a4438');
const GROUND_NIGHT = new THREE.Color('#2a2c3a');
const OVERCAST_DAY = new THREE.Color('#8f979e');
const NIGHT_HAZE = new THREE.Color('#584534');
const OVERCAST_NIGHT = new THREE.Color('#0b0e14');
const FLASH = new THREE.Color('#dfe6ff');
/** The camera height fog's thickness is set from never goes under (m): about the lowest top-down view. */
const FOG_MIN_H = 26;
/** Clear-air haze at eye level: where it starts and where it's whole (m; the camera sees 900). */
const EYE_HAZE = [220, 890];

/** The lens (vertical field of view, degrees) on a screen wider than tall. */
const FOV = 50;
/** On an upright screen (a phone held in portrait), how much of a landscape screen's height its
 *  width shows: the full 50° fitted to the long side would leave barely one street across. */
const UPRIGHT_ACROSS = 0.8;
/** The vertical field of view for a screen of this shape. */
function fovFor(aspect: number): number {
  if (aspect >= 1) return FOV;
  const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * Math.max(UPRIGHT_ACROSS, aspect) / aspect;
  return THREE.MathUtils.radToDeg(Math.atan(half)) * 2;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly haloDepth = haloFogDepth(this.scene);
  readonly camera: THREE.PerspectiveCamera;
  readonly sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  readonly hemi = new THREE.HemisphereLight('#cfe0ff', '#4a4438', 1.1);
  readonly flash: THREE.PointLight[] = [];
  readonly lighting: Lighting = { night: 0, hour: 12, gloom: 0 };
  private overcast = new THREE.Color();
  /** The sky overhead at eye level (skyDome.ts). */
  private sky: SkyDome;
  private skyDay = NaN;
  private skyMinute = NaN;
  private skyYearT = NaN;
  /** How far through the year (the sun's hours follow it: setTime) and how faint a star shows where
   *  you are (the game sets them each frame; without a game, the equinox). */
  readonly stars: StarSight = { yearT: EQUINOX, limit: UNIVERSE.sky.stars };

  constructor(canvas: HTMLCanvasElement) {
    // A stencil for the x-ray of you through what covers you (xray.ts).
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    // Wide lens close to the ground: buildings lean out from the center like GTA2's.
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1.5, 900);
    this.camera.up.set(0, 0, -1);
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -140; sc.right = 140; sc.top = 140; sc.bottom = -140; sc.near = 10; sc.far = 500;
    sc.layers.enable(SHADOW_ONLY);
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    // A small pool of point lights for explosions and muzzle flashes (fixed count: no shader recompiles).
    for (let i = 0; i < 4; i++) {
      const l = new THREE.PointLight('#ffb060', 0, 40, 1.6);
      this.flash.push(l);
      this.scene.add(l);
    }
    this.scene.fog = new THREE.Fog(SKY_DAY, 500, 900);
    this.sky = new SkyDome(this.scene);
    // Soft studio environment so car paint, glass and chrome pick up reflections.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.resize();
    window.addEventListener('resize', this.resized);
  }

  private resized = (): void => this.resize();

  /** Lets the renderer's graphics go and stops following the window: a city that failed to build
   *  (front/backdrop.ts). The canvas keeps its context for whatever renders on it next. */
  dispose(): void {
    window.removeEventListener('resize', this.resized);
    this.renderer.dispose();
  }

  /** The live title camera can reuse the static city's shadow map. */
  setBackdrop(on: boolean, q: Quality): void {
    this.sun.shadow.autoUpdate = !on;
    this.sun.shadow.needsUpdate = true;
    this.setQuality(q);
  }

  quality: Quality = 'high';
  // Only installed after gameplay startup has warmed the initial preset.
  preparePreset?: (samples: THREE.Group) => void;
  private shadowHalf = 140;
  /** The light's view axes (across and up the shadow map), reused each frame. */
  private lightX = new THREE.Vector3();
  private lightY = new THREE.Vector3();
  private sunDir = new THREE.Vector3();
  /** Where the sun is, for the sky's dusk and dawn (skyDome.ts): the light's direction, and its
   *  height on its arc (setTime). */
  private sunSight: SunSight = { dir: this.sunDir, height: 1 };

  /** Fits the sun's shadow frustum to the visible area (fewer casters, sharper shadows). */
  fitShadow(viewHalf: number): void {
    // Margin so tall buildings just off-screen still cast into view.
    const want = Math.min(180, Math.max(70, Math.ceil((viewHalf + 45) / 10) * 10));
    if (want === this.shadowHalf) return;
    this.shadowHalf = want;
    const sc = this.sun.shadow.camera;
    sc.left = -want; sc.right = want; sc.top = want; sc.bottom = -want;
    sc.updateProjectionMatrix();
  }

  /** Trades resolution and shadow quality for speed. */
  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    const r = this.renderer;
    const size = q === 'high' ? 2048 : 1024;
    r.shadowMap.enabled = q !== 'low';
    r.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    // Both the shadow type and its enabled flag affect program selection,
    // including Medium -> High where both presets have shadows enabled.
    const materials = new Set<THREE.Material>();
    const samples = this.preparePreset && new THREE.Group();
    const seen = new Set<object>();
    const variants = new Map<THREE.Material, number>();
    this.scene.traverse(o => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      if (Array.isArray(m)) {
        for (const part of m) materials.add(part);
      } else {
        materials.add(m);
        if (samples) {
          // A single known program changes uniformly with the shadow preset.
          // Keep new and ambiguous variants, including shared instanced materials.
          const state = r.properties.get(m) as { currentProgram?: object; programs?: Map<string, object> };
          if (state.currentProgram && state.programs?.size === 1) {
            if (seen.has(state.currentProgram)) return;
            seen.add(state.currentProgram);
          } else {
            // After two presets, even ordinary materials own multiple programs.
            // Repeated static meshes still need just one sample per layout.
            const mesh = o as THREE.InstancedMesh;
            const geo = mesh.geometry;
            if ((o.constructor === THREE.Mesh || o.constructor === THREE.InstancedMesh) &&
                !geo.attributes.tangent && geo.attributes.color?.itemSize !== 4 &&
                !geo.morphAttributes.position && !geo.morphAttributes.normal && !geo.morphAttributes.color &&
                !mesh.morphTexture) {
              const bit = !mesh.isInstancedMesh ? 1 : mesh.instanceColor ? 2 : 4;
              const mask = variants.get(m) ?? 0;
              if (mask & bit) return;
              variants.set(m, mask | bit);
            }
          }
        }
      }
      // Borrow leaves without reparenting; don't compile children twice.
      if (samples) samples.children.push(o.children.length ? Object.assign(Object.create(o), { children: [] }) : o);
    });
    for (const material of materials) material.needsUpdate = true;
    this.resize();
    if (samples) this.preparePreset?.(samples);
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    const cap = this.quality === 'high' ? 1.75 : this.quality === 'medium' ? 1.25 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = fovFor(w / h);
    this.camera.updateProjectionMatrix();
  }

  /** Sun arc, colors and ambient from the in-game clock (minutes since midnight), on the day of the
   *  year `stars.yearT`: the sun rises later and sets earlier in winter (shared/daylight.ts). */
  setTime(gameMinutes: number, focusX: number, focusY: number): void {
    // Sample once per changed clock reading, including restores and month changes.
    const { day: date, yearT } = this.stars;
    if (date !== undefined && UNIVERSE.id === 'bayhaven' &&
        (date !== this.skyDay || gameMinutes !== this.skyMinute || yearT !== this.skyYearT)) {
      this.stars.bodies = nightSky(date, gameMinutes, UNIVERSE.sky.latitude);
      this.skyDay = date;
      this.skyMinute = gameMinutes;
      this.skyYearT = yearT;
    }
    this.lighting.hour = gameMinutes / 60; // the clock's (the stars turn by it)
    const { rise, set } = daylight(this.stars.yearT, UNIVERSE.sky.latitude);
    // The rest by the sun's own hours: 6 at sunrise, 18 at sunset.
    const hour = sunHour(gameMinutes / 60, rise, set);
    const s = Math.sin(((hour - 6) / 12) * Math.PI);                       // -1 midnight .. 1 noon
    const day = Math.max(0, s);
    const twilight = Math.max(0, 1 - Math.abs(hour - 18.3) / 1.2) + Math.max(0, 1 - Math.abs(hour - 6) / 1.2);
    // Night falls quickly around 18:00-19:00 and lifts around 5:30-6:30.
    const night = 1 - THREE.MathUtils.smoothstep(s, -0.16, 0.12);
    this.lighting.night = night;
    this.sunSight.height = s;
    const az = ((hour - 6) / 12) * Math.PI;
    const elev = 0.35 + day * 0.9;
    const dir = this.sunDir.set(Math.cos(az) * 0.8, elev, 0.45 + Math.sin(az) * 0.2).normalize();
    // The shadow map follows the camera in whole shadow texels (across the light's view), so a
    // shadow's edge lands on the same texels frame after frame. Slid smoothly instead, every edge
    // re-rasterizes a little differently each frame and crawls while you drive, worst zoomed out
    // at speed, when each texel covers the most ground.
    const texel = (2 * this.shadowHalf) / this.sun.shadow.mapSize.x;
    const lx = this.lightX.crossVectors(UP, dir).normalize(), ly = this.lightY.crossVectors(dir, lx);
    const u = focusX * lx.x + focusY * lx.z, v = focusX * ly.x + focusY * ly.z;
    const du = Math.round(u / texel) * texel - u, dv = Math.round(v / texel) * texel - v;
    const fx = focusX + du * lx.x + dv * ly.x, fy = du * lx.y + dv * ly.y, fz = focusY + du * lx.z + dv * ly.z;
    this.sun.position.set(fx + dir.x * 220, fy + dir.y * 220, fz + dir.z * 220);
    this.sun.target.position.set(fx, fy, fz);
    // Keep the warm horizon light into twilight, then blend it into moonlight.
    const moonlight = THREE.MathUtils.smoothstep(night, 0.25, 1);
    // Golden hours: a low sun all through morning and evening runs warm, not only at dusk.
    const golden = (1 - THREE.MathUtils.smoothstep(day, 0.15, 0.6)) * (1 - night) * 0.6;
    this.sun.color.lerpColors(SUN_DAY, SUN_TWILIGHT, Math.min(1, Math.max(twilight, golden))).lerp(MOON, moonlight);
    // By day the sun does the work and the sky only fills: lit faces against shaded ones.
    this.sun.intensity = 1 + day * 2;
    this.hemi.intensity = 0.95 - day * 0.12 - night * 0.05;
    this.hemi.color.lerpColors(AMBIENT_DAY, AMBIENT_NIGHT, night);
    this.hemi.groundColor.lerpColors(GROUND_DAY, GROUND_NIGHT, night);
    const sky = (this.scene.fog as THREE.Fog).color.lerpColors(SKY_DAY, SKY_NIGHT, night);
    this.renderer.setClearColor(sky);
    this.renderer.toneMappingExposure = 1.05 + night * 0.25;
    this.scene.environmentIntensity = 0.15 + day * 0.65;
  }

  /** After setTime: the weather over it (shared/world/weather.ts). Cloud hides the sun and grays
   *  the sky; fog closes in round the camera (`dust`: its color, a desert's); a lightning `flash`
   *  lights everything blue-white for a moment. Sets `lighting.gloom`. */
  applyWeather(s: Sky, flash: number, dust: THREE.Color | null): void {
    const n = this.lighting.night, grey = Math.max(s.cloud, s.fog);
    watchEyeLevel(this.camera);
    this.sun.intensity *= 1 - 0.88 * s.cloud;
    if (this.stars.bodies) this.hemi.intensity += moonFill(this.stars.bodies, n, grey);
    this.hemi.intensity += (0.3 * s.cloud - 0.15 * s.rain) * (1 - n);
    this.scene.environmentIntensity *= 1 - 0.5 * s.cloud;
    const fog = this.scene.fog as THREE.Fog;
    this.overcast.lerpColors(OVERCAST_DAY, OVERCAST_NIGHT, n);
    if (dust) this.overcast.lerp(dust, s.fog * (1 - n));
    fog.color.lerp(this.overcast, grey);
    // Fog as how thick it is: the camera's height sets how near it closes in (the ground under you
    // shows through it, the streets round the edge of the screen fade into it). Never closer than at
    // the lowest top-down height: sat down, the camera's at your eyes (render/seatView.ts), and the
    // room round you stays clear.
    // At eye level clear air still hazes the far end of a street (from above there's no far end).
    const [n0, n1] = atEyeLevel() ? [EYE_HAZE[0] - 80 * grey, EYE_HAZE[1]] : [500, 900];
    const h = Math.max(FOG_MIN_H, this.camera.position.y), d0 = 1 / n0 + (1 / (h * 0.35) - 1 / n0) * s.fog, d1 = 1 / n1 + (1 / (h * 2) - 1 / n1) * s.fog;
    fog.near = 1 / d0; fog.far = 1 / d1;
    // A luminous point carries up to 2.5 times as far in dense fog at street level. Ease back to
    // the ordinary fog curve as the camera tips overhead (its local +Z axis points behind it).
    const down = this.camera.matrixWorld.elements[9];
    const street = 1 - THREE.MathUtils.smoothstep(down, 0.75, 0.97);
    this.haloDepth.value = 1 / (1 + 1.5 * s.fog * street);
    // Street-level haze picks up the same city light as the sky behind a distant silhouette.
    fog.color.lerp(NIGHT_HAZE, street * THREE.MathUtils.smoothstep(n, 0.5, 1) * (0.55 + 0.45 * grey));
    if (flash > 0) {
      this.hemi.intensity += flash * 2.6;
      this.hemi.color.lerp(FLASH, flash);
      fog.color.lerp(FLASH, flash * 0.5);
    }
    this.renderer.setClearColor(fog.color);
    this.sky.update(this.camera, fog.color, n, grey, this.lighting.hour, this.stars, this.renderer.getPixelRatio(), this.sunSight, s.fog);
    this.lighting.gloom = Math.max(n, Math.min(0.7, 0.35 * s.cloud + 0.3 * s.storm + 0.35 * s.fog));
  }

  /** One frame from another camera at another hour under a clear sky (hud listing photos), drawn to
   *  the canvas, to be copied off it before the frame's own render; that frame's setTime and
   *  applyWeather put the lights, fog, sky and eye level back. The windows' light is the caller's
   *  (the buildings' uNight uniform). */
  snapshot(camera: THREE.PerspectiveCamera, minutes: number, focusX: number, focusY: number): void {
    this.fitShadow(60);
    this.setTime(minutes, focusX, focusY);
    watchEyeLevel(camera); // down in the street: signs stand up, cutaways shut, the sky shows
    cullDetail(camera.position); // its own street's small detail (the next frame's cullDetail puts yours back)
    const fog = this.scene.fog as THREE.Fog;
    fog.near = EYE_HAZE[0]; fog.far = EYE_HAZE[1];
    this.haloDepth.value = 1;
    this.renderer.setClearColor(fog.color);
    this.sky.update(camera, fog.color, this.lighting.night, 0, this.lighting.hour, this.stars, this.renderer.getPixelRatio(), this.sunSight);
    this.renderer.render(this.scene, camera);
    watchEyeLevel(this.camera);
  }

  horizonFade(k:number){this.sky.horizonFade(k);}

  render(): void {
    mirrors.draw(this.renderer, this.scene, this.quality === 'high');
    this.renderer.render(this.scene, this.camera);
    xray.draw(this.renderer, this.camera);
  }
}
