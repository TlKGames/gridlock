// The real night sky over the city at eye level (skyDome.ts shows it): the stars of the catalog
// (starCatalog.ts, to magnitude 4.5), each where it is in the sky for the universe's latitude at the
// hour of the game's clock and its day, so they rise in the east and set in the west like the sun,
// a full turn a game day. A soft point each, sized and lit by its magnitude, tinted by its color
// (B-V). Where you are sets how faint a star still shows (ZoneSpec.stars): only the brightest over
// downtown's lights, the whole catalog at the dark edge of town.
import * as THREE from 'three';
import { UNIVERSE, ZONES } from '../../shared/packs';
import { sidereal } from '../../shared/nightSky';
import type { CityMap } from '../../shared/world/city';
import { STAR_COUNT, STAR_DATA } from './starCatalog';

/** Inside the sky dome (skyDome.ts: 820 m) and the camera's far plane (scene.ts: 900 m). */
const R = 790;
/** How bright a magnitude 0 star is (Vega; Sirius, at -1.5, a little more): most are far fainter. */
const PEAK = 0.7;
const DEG = Math.PI / 180;

/** The faintest magnitude seen from (x, y): its zone's, or the universe's. */
export function starLimit(map: CityMap, x: number, y: number): number {
  const z = map.zoneAt(x, y);
  return (z >= 0 ? ZONES[z]?.stars : undefined) ?? UNIVERSE.sky.stars;
}

/** A star's color from its B-V index: blue-white hot stars to orange cool ones, kept pale (a
 *  star's color barely shows to the eye). */
const BV: [number, number, number, number][] = [
  [-0.4, 0.72, 0.8, 1], [0, 0.84, 0.89, 1], [0.4, 0.97, 0.97, 1], [0.8, 1, 0.94, 0.85], [1.4, 1, 0.84, 0.68], [2, 1, 0.78, 0.6],
];
function bvColor(bv: number, out: Float32Array, i: number): void {
  const x = Math.min(2, Math.max(-0.4, bv));
  let k = 0;
  while (k < BV.length - 2 && x > BV[k + 1][0]) k++;
  const [a, ...ca] = BV[k], [b, ...cb] = BV[k + 1], t = (x - a) / (b - a);
  for (let c = 0; c < 3; c++) out[i * 3 + c] = ca[c] + (cb[c] - ca[c]) * t;
}

/** A direction in the sky (+y up, east +x, north -z: the city's own frame) for right ascension and
 *  declination (radians), local sidereal time (radians) and latitude (degrees). */
function skyDir(ra: number, dec: number, lst: number, lat: number, out: THREE.Vector3): THREE.Vector3 {
  const h = lst - ra, phi = lat * DEG, xh = Math.cos(dec) * Math.cos(h), yh = Math.cos(dec) * Math.sin(h), zh = Math.sin(dec);
  return out.set(-yh, Math.cos(phi) * xh + Math.sin(phi) * zh, Math.sin(phi) * xh - Math.cos(phi) * zh);
}

export class StarMap {
  private uniforms = { uStrength: { value: 0 }, uLimit: { value: UNIVERSE.sky.stars }, uPx: { value: 1 }, uTime: { value: 0 } };
  private points: THREE.Points;
  private limit = UNIVERSE.sky.stars;
  private last = 0;
  private ex = new THREE.Vector3();
  private ey = new THREE.Vector3();
  private ez = new THREE.Vector3();
  private m = new THREE.Matrix4();

  constructor(scene: THREE.Scene) {
    const bytes = Uint8Array.from(atob(STAR_DATA), (c) => c.charCodeAt(0)), view = new DataView(bytes.buffer);
    const pos = new Float32Array(STAR_COUNT * 3), mag = new Float32Array(STAR_COUNT), col = new Float32Array(STAR_COUNT * 3);
    for (let i = 0; i < STAR_COUNT; i++) {
      // Each star where it is on the celestial sphere (x toward right ascension 0, z the north pole);
      // the whole sphere's turned into the city's sky each frame (update).
      const ra = view.getUint16(i * 6, true) / 65536 * 2 * Math.PI, dec = view.getInt16(i * 6 + 2, true) / 32767 * Math.PI / 2;
      pos[i * 3] = Math.cos(dec) * Math.cos(ra) * R;
      pos[i * 3 + 1] = Math.cos(dec) * Math.sin(ra) * R;
      pos[i * 3 + 2] = Math.sin(dec) * R;
      mag[i] = bytes[i * 6 + 4] / 30 - 2;
      bvColor(bytes[i * 6 + 5] / 80 - 0.5, col, i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aMag', new THREE.BufferAttribute(mag, 1));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      defines: { PEAK: PEAK.toFixed(2) },
      vertexShader: `attribute float aMag; attribute vec3 aColor;
        uniform float uStrength; uniform float uLimit; uniform float uPx; uniform float uTime;
        varying vec3 vColor;
        void main() {
          vec3 d = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
          // A magnitude's 2.5 times fainter than the last; to the eye, and on a screen, far less than that.
          float b = min(PEAK * 1.25, PEAK * pow(10.0, -0.2 * aMag));
          // Fainter than the lights here let through: gone. Low in the sky: lost in the haze.
          b *= smoothstep(uLimit + 0.25, uLimit - 0.5, aMag) * smoothstep(0.08, 0.45, d.y) * uStrength;
          // A slight twinkle, each star its own.
          b *= 0.88 + 0.12 * sin(uTime * (2.0 + fract(aMag * 7.3) * 3.0) + position.x * 0.37);
          vColor = aColor * b;
          // The bright ones a little bigger too: the eye reads a star's brightness as much by its size.
          gl_PointSize = b > 0.004 ? (2.2 + 3.0 * pow(min(1.2, b / PEAK), 1.5)) * uPx : 0.0;
          gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `varying vec3 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          // Flat enough that the pixels of a point two or three across all get most of its light.
          gl_FragColor = vec4(vColor * exp(-r * r * 1.6) * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = -9; // after the dome; buildings in front hide them (depth test)
    this.points.visible = false;
    scene.add(this.points);
  }

  /** At eye level: `strength` 0..1 (dark and clear enough: skyDome.ts), how far through the year
   *  (`yearT`: shared/calendar.ts) and the clock's `hour`, and `limit` the faintest magnitude seen
   *  from where the camera is (starLimit). */
  update(camera: THREE.Camera, strength: number, yearT: number, hour: number, limit: number, px: number): void {
    const now = performance.now() / 1000, dt = this.last ? Math.min(0.5, now - this.last) : 1;
    this.last = now;
    // Walking into a darker part of town, the faint stars come out over a few seconds.
    this.limit += (limit - this.limit) * Math.min(1, dt * 0.6);
    this.points.visible = strength > 0;
    if (!this.points.visible) return;
    const u = this.uniforms;
    u.uStrength.value = strength; u.uLimit.value = this.limit; u.uPx.value = px; u.uTime.value = now % 1000;
    this.points.position.copy(camera.position);
    // Local sidereal time: the sun's right ascension (around the sky once a game year, with the
    // calendar's seasons: shared/daylight.ts) and the hour angle the clock gives it; turns the
    // celestial sphere into the city's sky.
    const lst = sidereal(yearT, hour);
    const lat = UNIVERSE.sky.latitude;
    skyDir(0, 0, lst, lat, this.ex); skyDir(Math.PI / 2, 0, lst, lat, this.ey); skyDir(0, Math.PI / 2, lst, lat, this.ez);
    this.points.quaternion.setFromRotationMatrix(this.m.makeBasis(this.ex, this.ey, this.ez));
  }
}
