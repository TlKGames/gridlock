// The time of year and the snow lying, as the city's materials see them: shared uniforms the game
// sets once a frame (update), and the shader pieces that use them.
//   Snow cover: while it snows (render/snowfall.ts falls) the snow builds up on whatever faces the
//   sky (ground, roofs, car tops, props, branches), patchily at first, and melts back once it stops,
//   faster the warmer the month. On the ground the lawns go white first and the roads last, and the
//   roads clear first. One blend in each material's shader, by its world normal; no new geometry.
//   The seasons: deciduous crowns bud in early spring, come out fresh and light (a little blossom),
//   deep green in summer, turn orange, red and brown in the fall as they thin, and are bare in winter; the pines
//   stay as they are. Lawns go from fresh green to deep to yellowing to a dry winter brown.
// How much the seasons show is the universe's (SkySpec.seasons): the desert hardly changes.
import * as THREE from 'three';
import { HARVEST, SOWING } from '../../shared/seasonalFields';
import { UNIVERSE } from '../../shared/packs';
import { roadSnowUniforms } from './roadSnowMap';
import { ROAD_SNOW_GLSL } from './roadSnowLook';
import { TRACK_GLSL } from './snowTrackLook';

/** How much snow is lying (0..1). */
export const snowCover = { value: 0 };
/** The lawns' tint: rgb a multiplier, w how far they've dried to winter straw. */
export const grassTint = { value: new THREE.Vector4(1, 1, 1, 0) };
/** Flower beds and planters: x how much is in bloom (0 none .. 1), y how far the blooms have faded
 *  (in the fall), z how much green is up in the beds (0 bare soil in winter). */
export const flowerSeason = { value: new THREE.Vector3(1, 0, 1) };
/** Deciduous leaves: x how full the crown is (0 bare .. 1), y the fall's turn (0..1), z spring's
 *  freshness (0..1), w blossom (0..1). */
export const leafSeason = { value: new THREE.Vector4(1, 0, 0, 0) };
/** Buds breaking on the bare twigs (0..1): March into early April (twigCards.ts). */
export const budSeason = { value: 0 };
/** Winter hoarfrost / rime-ice intensity on bare twigs & winter limbs (0..1). */
export const winterFrost = { value: 0 };
/** Fallen autumn leaf carpet intensity on lawns & parks (0..1, Oct-Nov, cleared by snow). */
export const autumnCarpet = { value: 0 };
/** Live wind state for canopy sway & drifting leaves/petals: x time(s), y strength(0..1), zw dir. */
export const windState = { value: new THREE.Vector4(0, 0.25, 0.85, 0.52) };
/** Farmland crops: x growth height (0 plowed winter .. 1 full autumn harvest), y ripen to harvest
 *  gold (0..1), z mature blooms/heads/tassels (0..1), w spring-sprout freshness (0..1). */
export const cropSeason = { value: new THREE.Vector4(0, 0, 0, 0) };

/** The deciduous trees' leaf materials (treeModels.ts): not drawn at all while the trees are bare. */
export const deciduousLeaves: THREE.Material[] = [];
/** The corn rows reuse their existing instances after harvest. */
export const stubbleHeight = { value: 0 };
export const farmCropMats: { mat: THREE.MeshLambertMaterial; growing: THREE.Texture; cut?: THREE.Texture }[] = [];

/** Snow builds to full cover in about this long (s) in a steady snow (a blizzard twice as fast)... */
const BUILD_S = 120;
/** ...and melts in about this long (s) at midwinter once it stops; much faster in a warm month. */
const MELT_S = 360;

let started = false;
/** The next updateSeason starts afresh: the front end's city handed to a game (front/backdrop.ts). */
export const restartSeason = (): void => { started = false; };

/** Snow lying this deep off the road (inches) covers everything: the cover follows the server's. */
const FULL_IN = 3;

/** Each frame: the time of year (`yearT` 0..1 from January 1; `cold` 1 at midwinter, 0 midsummer)
 *  and how hard it's snowing (`snow`, `storm`: sky, render/weather.ts). `lying`: how deep the snow
 *  is off the road (inches), as the server keeps it (shared/sim/snow.ts), when there's a server to
 *  say: the cover eases to it, so every client shows the same; without, it builds and melts here. */
export function updateSeason(dt: number, yearT: number, cold: number, snow: number, storm: number, lying: number | null = null, rain = 0, deciduous=1, green=1): void {
  // Joining in the middle of a snow, some is already lying.
  if (!started) { started = true; snowCover.value = lying !== null ? Math.min(1, lying / FULL_IN) : snow * cold * 0.8; }
  const c = snowCover.value;
  if (lying !== null) {
    const to = Math.min(1, lying / FULL_IN);
    snowCover.value = to > c ? Math.min(to, c + dt / 20) : Math.max(to, c - dt / 40);
  } else if (snow > 0.05) snowCover.value = Math.min(1, c + dt * snow * (1 + storm) / BUILD_S);
  else snowCover.value = Math.max(0, c - dt * (0.15 + 4 * (1 - cold) ** 2) / MELT_S);
  // Live breeze & storm wind clock for tree canopy sway and drifting petals/leaves.
  const targetWind = Math.min(1, 0.22 + storm * 0.65 + rain * 0.25 + snow * 0.22);
  windState.value.x += dt;
  windState.value.y += (targetWind - windState.value.y) * Math.min(1, dt * 1.5);
  const k = (UNIVERSE.sky.seasons ?? 1)*deciduous, y = ((yearT % 1) + 1) % 1, ss = THREE.MathUtils.smoothstep;
  // Month-by-month foliage progression:
  //   Dec-Feb bare winter | Mar buds | Apr-May blossoms & bright unfurl | Jun-Aug lush summer
  //   Sep early gold tips | Oct peak New England mosaic | Nov thinning drop -> Dec bare again.
  const full = ss(y, 0.24, 0.34) * (1 - ss(y, 0.81, 0.92));
  const autumn = ss(y, 0.65, 0.78);
  const fresh = ss(y, 0.24, 0.30) * (1 - ss(y, 0.40, 0.48));
  const blossom = ss(y, 0.24, 0.28) * (1 - ss(y, 0.35, 0.42));
  // Regional warmth shifts the length of the growing season. Deciduous
  // crowns still finish dropping their leaves, even in a mild winter.
  const shift=(1-Math.min(1,deciduous))*.035;
  const foliage=ss(y,.22-shift,.34-shift)*(1-ss(y,.79+shift,.88+shift));
  const cycle=UNIVERSE.sky.seasons??1;
  leafSeason.value.set(1-cycle*(1-foliage),k*autumn,k*fresh,k*blossom);
  budSeason.value = k * ss(y, 0.16, 0.21) * (1 - ss(y, 0.30, 0.36));
  // Winter hoarfrost on bare branches & twigs in cold winter months (strongest when snow lies).
  const isColdWinter = ss(cold, 0.68, 0.95) * (1 - full);
  winterFrost.value = k * Math.min(1, isColdWinter * 0.65 + snowCover.value * 0.75);
  // Golden-amber fallen leaf carpet on lawns & parks through Oct-Nov (fading as snow covers it).
  const carpet = ss(y, 0.69, 0.78) * (1 - ss(y, 0.91, 0.98));
  autumnCarpet.value = k * carpet * (1 - ss(snowCover.value, 0.08, 0.42));
  const leaves = leafSeason.value.x > 0.001;
  for (const m of deciduousLeaves) m.visible = leaves;
  // Farmland crops (Corn, Wheat, Sunflowers):
  //   Dec-Feb cut corn and plowed soil | Mar-May tiny spring sprouts -> growing green rows
  //   Jun-Aug nearly full summer height + glowing sunflower blooms | Sep-Oct peak golden harvest
  //   Late November harvest. Leave stalks until spring planting, including across New Year.
  const sprout = ss(y, SOWING, 0.27);
  const grow = sprout * (0.24 + 0.76 * ss(y, 0.25, 0.68)) * (1 - ss(y, 0.86, 0.92));
  const ripen = ss(y, 0.58, 0.78);
  const cropBloom = ss(y, 0.37, 0.48) * (1 - ss(y, 0.86, 0.92));
  const cropFresh = sprout * (1 - ss(y, 0.36, 0.48));
  cropSeason.value.set(k * grow + (1 - k) * 0.85, k * ripen, k * cropBloom + (1 - k) * 0.85, k * cropFresh);
  const showCrops = cropSeason.value.x > 0.03;
  const harvested = k === 1 && (y >= HARVEST || y < SOWING);
  // Ten inches buries the cut rows. Stop drawing them until the thaw uncovers the tips.
  stubbleHeight.value = harvested ? 0.135 * Math.max(0, 1 - (lying ?? 0) / 10) : 0;
  for (const { mat, growing, cut } of farmCropMats) {
    mat.visible = cut && harvested ? stubbleHeight.value > 0 : showCrops;
    mat.map = harvested && cut ? cut : growing;
  }
  // Lawns: dry and brown in winter cold, vibrant emerald in spring, warm golden-green in late summer/fall.
  const dry = ss(cold, 0.58, 0.95), late = ss(y, 0.62, 0.76) * (1 - ss(y, 0.88, 0.96));
  grassTint.value.set(
    1 + k * (-0.06 * fresh + 0.12 * late),
    green + k * (0.14 * fresh - 0.01 * late),
    1 + k * (-0.12 * fresh - 0.16 * late),
    k * dry * 0.72,
  );
  // Flowers: up in April, in bloom through the summer, fading from late September, gone by
  // November; the beds' green leaves come a little before and go a little after.
  const bloom = ss(y, 0.25, 0.32) * (1 - ss(y, 0.76, 0.86));
  const leafy = ss(y, 0.19, 0.28) * (1 - ss(y, 0.84, 0.94));
  flowerSeason.value.set(1 - k * (1 - bloom), k * ss(y, 0.66, 0.8), 1 - k * (1 - leafy));
}

/** GLSL: the uniforms, value noise, and the snow's color. */
export const SEASON_GLSL = /* glsl */ `
  uniform float uSnowCover;
  uniform vec4 uGrassTint;
  uniform float uAutumnCarpet;
  float snHash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); }
  float snNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(snHash(i), snHash(i + vec2(1, 0)), f.x), mix(snHash(i + vec2(0, 1)), snHash(i + vec2(1, 1)), f.x), f.y);
  }
  const vec3 SNOW = vec3(0.74, 0.77, 0.82);
  // How much snow lies at p, once the cover's past 'start': patchy, some places sooner than others.
  // (Each octave turned against the last, so the drifts don't line up in squares.)
  float snowAt(vec2 p, float start) {
    float n = snNoise(p * 0.3) * 0.5 + snNoise(mat2(0.8, -0.6, 0.6, 0.8) * p * 1.1 + 5.3) * 0.3
            + snNoise(mat2(0.28, 0.96, -0.96, 0.28) * p * 3.7 + 1.7) * 0.2;
    float s = start + (n - 0.2) * 0.75;
    return smoothstep(s, s + 0.2, uSnowCover);
  }
  // A lawn's color for the time of year (1-arg overload for far ground/terrain; 2-arg adds Oct-Nov fallen leaf carpet).
  vec3 seasonGrass(vec3 c) {
    vec3 g = c * uGrassTint.rgb;
    float l = dot(g, vec3(0.3, 0.59, 0.11));
    return mix(g, vec3(l * 1.18, l * 1.02, l * 0.66), uGrassTint.w);
  }
  vec3 seasonGrass(vec3 c, vec2 p) {
    vec3 g = seasonGrass(c);
    if (uAutumnCarpet > 0.01) {
      float drift = snNoise(p * 0.24) * 0.55 + snNoise(mat2(0.8, -0.6, 0.6, 0.8) * p * 0.85 + 3.1) * 0.45;
      float speck = snNoise(p * 4.5 + 1.7) * 0.6 + snNoise(p * 11.0) * 0.4;
      float mask = smoothstep(0.32, 0.70, drift) * smoothstep(0.26, 0.66, speck) * uAutumnCarpet * 0.78;
      float hue = snNoise(p * 1.9 + 9.2);
      vec3 leafCol = hue < 0.45 ? vec3(0.56, 0.34, 0.035) : hue < 0.78 ? vec3(0.50, 0.16, 0.025) : vec3(0.34, 0.09, 0.02);
      g = mix(g, leafCol * (0.75 + 0.5 * speck), mask);
    }
    return g;
  }
  #ifdef SNOW_TRACKS
  ${TRACK_GLSL}
  #endif
  ${ROAD_SNOW_GLSL}
  // The ground at p: lawns (grass 0..1) whiten first, paving next, the dark of the road last
  // (traffic keeps it clear: at most a gray slush). With SNOW_TRACKS (snowTrackLook.ts), the
  // wheels' ruts and worn slush lanes on it. With the streets' own snow from the server
  // (roadSnowLook.ts), each street as deep as it is, its berms, and the drifts off it.
  vec3 snowGround(vec3 c, vec2 p, float grass) {
    if (uSnowCover <= 0.0) return c;
    // (Any green at all is lawn: the painted lawns' paler tufts would otherwise come out in squares.)
    float lawn = smoothstep(0.0, 0.3, grass);
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    float road = (1.0 - lawn) * (1.0 - smoothstep(0.26, 0.4, l));
    #ifdef ROAD_BED
      road=step(0.5,vRoadBed);
    #endif
    if (uRsInfo.w > 0.0) return deepSnowGround(c, p, lawn, road);
    #ifdef SNOW_TRACKS
      // Near you the road holds its snow and the traffic wears its own lanes in it.
      float k = trackWeight(p);
      road *= 1.0 - 0.85 * k;
      float s = snowAt(p, (1.0 - lawn) * 0.08 + road * 0.5) * (1.0 - 0.6 * road);
      return snowTracked(mix(c, SNOW, s), c, p, s, k);
    #else
      float s = snowAt(p, (1.0 - lawn) * 0.08 + road * 0.5) * (1.0 - 0.6 * road);
      return mix(c, SNOW, s);
    #endif
  }
  uniform vec3 uFlowers;
  // A flower's color as it fades: dull, browning.
  vec3 wilted(vec3 c) {
    float l = dot(c, vec3(0.3, 0.59, 0.11));
    return mix(c, vec3(l * 0.9, l * 0.6, l * 0.32), uFlowers.y * 0.85);
  }
  // A painted flower bed (groundsPaint.ts marks its pixels with alpha 0.8: a): the flowers (bright
  // on the dark soil) fade in the fall and are gone in winter, and the beds' leaves go too.
  const vec3 BED_SOIL = vec3(0.069, 0.042, 0.023);
  vec3 seasonBed(vec3 c, float a) {
    float bed = 1.0 - smoothstep(0.04, 0.08, abs(a - 0.82));
    if (bed <= 0.0) return c;
    float green = smoothstep(0.02, 0.05, c.g - max(c.r, c.b));
    // (Brighter than the soil, or redder: the deep reds are hardly brighter.)
    float flower = max(smoothstep(0.07, 0.13, dot(c, vec3(0.3, 0.59, 0.11))), smoothstep(0.06, 0.16, c.r - c.g)) * (1.0 - green);
    vec3 d = mix(c, wilted(c), flower);
    d = mix(d, BED_SOIL, flower * (1.0 - uFlowers.x));
    d = mix(d, BED_SOIL, green * (1.0 - uFlowers.z));
    return mix(c, d, bed);
  }`;

/** Puts the shared uniforms on a shader (in an onBeforeCompile). */
export function seasonUniforms(sh: THREE.WebGLProgramParametersWithUniforms): void {
  sh.uniforms.uSnowCover = snowCover;
  sh.uniforms.uGrassTint = grassTint;
  sh.uniforms.uFlowers = flowerSeason;
  sh.uniforms.uAutumnCarpet = autumnCarpet;
  roadSnowUniforms(sh);
}

/** A planter's flowers (propBatches.ts): they come up out of the soil in spring (sunk below it
 *  when not in bloom, each planter a little ahead of or behind the next), fade in the fall, and
 *  take the snow like everything else. */
export function withFlowers<M extends THREE.Material>(mat: M): M {
  withSnow(mat);
  const prev = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uFlowers;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float lag = 0.0;
          #ifdef USE_INSTANCING
            lag = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453) * 0.3;
          #endif
          transformed.y -= 0.3 * (1.0 - smoothstep(lag, lag + 0.7, uFlowers.x));
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = wilted(diffuseColor.rgb);');
  };
  mat.customProgramCacheKey = () => 'flowers|snow';
  return mat;
}

/** Snow on whatever of `mat` faces the sky: its own onBeforeCompile (if any) runs first. `start`:
 *  how far the cover's got before it settles here (0 at once; a car's warm hood, later). `edge`: how
 *  far up a face must turn before snow lies on it (lower, it wraps further around: a thin limb). */
export function withSnow<M extends THREE.Material>(mat: M, start = 0, edge = 0.45): M {
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    seasonUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSnowW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 sw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            sw = instanceMatrix * sw;
          #endif
          vSnowW = (modelMatrix * sw).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSnowW;\n${SEASON_GLSL}`)
      .replace('#include <emissivemap_fragment>', `
        if (uSnowCover > 0.0) {
          float up = (vec4(normal, 0.0) * viewMatrix).y;
          float s = snowAt(vSnowW.xz + vSnowW.y * 0.37, ${start.toFixed(2)}) * smoothstep(${edge.toFixed(2)}, ${(edge + 0.35).toFixed(2)}, up);
          // Standing in deep snow: white up to the drift (roadSnowLook.ts).
          s = max(s, snowBanked(vSnowW));
          diffuseColor.rgb = mix(diffuseColor.rgb, SNOW, s);
        }
        #include <emissivemap_fragment>`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|snow${start}|${edge}`;
  return mat;
}
