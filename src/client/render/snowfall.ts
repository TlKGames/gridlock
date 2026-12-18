// Snow falling around the camera (render/weather.ts drives it, like its rain): soft flakes drifting
// down far slower than rain, each swirling on its own little loop and carried along by the wind;
// a blizzard's are thicker, faster and blown almost sideways. Fixed in the world and wrapped around
// the camera on the rain's square of ground, so moving through it the flakes stay put.
import * as THREE from 'three';

/** Flakes at the thickest (a blizzard); a lighter snow draws fewer of them. */
const FLAKES = 48000;
/** How fast a flake falls (m/s) in a calm snow and in a blizzard; how big one is (m). */
const FALL = [1.1, 3.2] as const, SIZE = 0.06;
/** The wind (m/s, on x and y) a blizzard blows the snow along; a calm snow gets a breath of it. */
const GUST = [9, 4] as const;

const vertex = /* glsl */ `
  attribute vec3 seed;
  uniform float uTime, uTop, uSpeed, uSpan, uSwirl, uHalfH, uSize;
  uniform vec2 uFocus, uWind;
  uniform vec4 uRoom;
  varying float vA;
  void main() {
    vec2 base = uFocus + (fract(seed.xy - uFocus / uSpan) - 0.5) * uSpan;
    float fallT = uTop / uSpeed;
    float ph = fract(seed.z - uTime / fallT);
    float since = (1.0 - ph) * fallT;
    // Each flake loops on its own as it falls, the loop's size and pace its own too.
    float k = fract(seed.x * 13.7 + seed.y * 7.1);
    vec2 swirl = vec2(sin(uTime * (0.7 + k) + seed.z * 40.0), cos(uTime * (0.5 + k * 0.8) + seed.x * 40.0)) * uSwirl * (0.5 + k);
    vec2 at = base + uWind * since + swirl;
    vec4 mv = modelViewMatrix * vec4(at.x, ph * uTop, at.y, 1.0);
    bool inRoom = at.x > uRoom.x && at.x < uRoom.z && at.y > uRoom.y && at.y < uRoom.w;
    // Fade in at the top of the column and out at the ground, so none pops in or out.
    vA = inRoom ? 0.0 : smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.85, 1.0, ph));
    // A flake's size on screen, as it would be in the world (at least a pixel or so: far ones dim instead).
    float px = uSize * (0.7 + 0.6 * k) * projectionMatrix[1][1] * uHalfH / max(0.1, -mv.z);
    vA *= min(1.0, px / 1.5);
    gl_PointSize = max(1.5, min(px, 14.0));
    gl_Position = projectionMatrix * mv;
  }`;
const fragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAlpha;
  varying float vA;
  void main() {
    if (vA <= 0.0) discard;
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float a = (1.0 - smoothstep(0.35, 1.0, r)) * vA * uAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(uColor, a);
  }`;

const NOWHERE = new THREE.Vector4(1e9, 1e9, -1e9, -1e9);
const SIZE_V = new THREE.Vector2();

export class Snowfall {
  /** Each flake this many times its size: 1 in a game; bigger for a camera far above it (the front
   *  end's city, front/backdropSnow.ts), where real-sized flakes are too small to see. */
  size = 1;
  private points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const seed = new Float32Array(FLAKES * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLAKES * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false,
      uniforms: {
        uTime: { value: 0 }, uTop: { value: 30 }, uSpeed: { value: FALL[0] }, uSpan: { value: 128 },
        uSwirl: { value: 0.5 }, uHalfH: { value: 400 }, uSize: { value: SIZE },
        uFocus: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector2() },
        uRoom: { value: NOWHERE.clone() }, uColor: { value: new THREE.Color('#f4f7fb') }, uAlpha: { value: 0.85 },
      },
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.points.visible = false;
    // Flake sizes are in meters: the drawing buffer's height turns them into pixels.
    this.points.onBeforeRender = (renderer) => { this.mat.uniforms.uHalfH.value = renderer.getDrawingBufferSize(SIZE_V).y / 2; };
    scene.add(this.points);
  }

  /** Each frame, from the rain's (render/weather.ts): `snow` how hard it's snowing (0..1), `storm`
   *  how hard the wind blows, over the rain's square of ground (`tile` across, around `focus`), from
   *  `top` up, kept out of the open `room`. */
  update(time: number, snow: number, storm: number, night: number, flash: number, tile: number, tileShare: number,
    focus: THREE.Vector2, top: number, room: THREE.Vector4 | null): void {
    this.points.visible = snow > 0.01;
    if (!this.points.visible) return;
    const u = this.mat.uniforms, blizzard = Math.min(1, storm);
    // A steady snow draws half the flakes; a blizzard all of them, bigger (clumped, driven).
    this.points.geometry.setDrawRange(0, Math.floor(FLAKES * snow * tileShare * (0.5 + 0.5 * blizzard)));
    u.uSize.value = SIZE * this.size * (1 + 0.5 * blizzard);
    u.uTime.value = time;
    u.uTop.value = Math.min(top, 40);
    u.uSpan.value = tile;
    u.uFocus.value.copy(focus);
    u.uSpeed.value = FALL[0] + (FALL[1] - FALL[0]) * blizzard;
    u.uSwirl.value = 0.5 + 0.6 * blizzard;
    const gust = 0.12 + 0.88 * blizzard;
    u.uWind.value.set(GUST[0] * gust, GUST[1] * gust);
    // White by day, a dim blue-gray in the dark (lit only where the street lamps are: not yet).
    u.uAlpha.value = (0.75 + 0.2 * snow) * (1 - 0.55 * night) + flash * 0.3;
    if (room) u.uRoom.value.copy(room); else u.uRoom.value.copy(NOWHERE);
  }
}
