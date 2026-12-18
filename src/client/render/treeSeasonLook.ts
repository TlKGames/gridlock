// Tree foliage & bark seasonal look + GPU canopy wind sway (Phase 2 Batch 2B).
// Keeps true geometric normals for withSnow (fixing upside-down snow on undersides!), computes
// per-tree random seeds strictly in the vertex shader (preventing GPU interpolation noise from
// amplifying through fragment sin() hashes and causing surface shimmering!), locks leaf dapple &
// canopy snow to rest pose, and gives each species authentic 4-season Temperate Atlantic colors.
import * as THREE from 'three';
import { leafSeason, SEASON_GLSL, seasonUniforms, windState, withSnow } from './seasonLook';

/** Species seasonal profile passed per batch material (0..5, zero extra draw calls):
 *  0 = standard broadleaf (plane/hornbeam), 1 = sugar maple (fiery scarlet/orange),
 *  2 = elm/birch (pure sunlit gold), 3 = oak (late russet/copper holding into Nov),
 *  4 = weeping willow (golden-olive chartreuse), 5 = flowering cherry (full pink/blush spring bloom). */
export type LeafProfile = 0 | 1 | 2 | 3 | 4 | 5;

/** GLSL wind sway helper: roots stay bolted at y<=0.85m; upper canopy sways smoothly and cohesively
 *  in gentle breeze and bends dramatically in storms. */
export const WIND_SWAY_GLSL = /* glsl */ `
  uniform vec4 uWind;
  vec3 treeWindOffset(vec3 localPos, vec2 treePos) {
    float h = max(0.0, localPos.y - 0.85);
    float flex = h * h * 0.018;
    float phase = uWind.x * (1.15 + uWind.y * 1.15) + dot(treePos, vec2(0.17, 0.23));
    float gust = sin(phase) * 0.78 + sin(phase * 1.85 + dot(localPos.xz, vec2(0.45, 0.35))) * 0.22;
    float crossWave = cos(phase * 0.78 + localPos.z * 0.4) * 0.24;
    float amp = (0.24 + uWind.y * 1.35) * flex;
    vec2 sway = uWind.zw * (gust + 0.35 * uWind.y) + vec2(-uWind.w, uWind.z) * crossWave;
    return vec3(sway.x * amp, -abs(gust) * amp * 0.06, sway.y * amp);
  }`;

/** GLSL vertex block: computes exact per-tree seeds in the vertex shader (never hashed from an
 *  interpolated fragment varying!), rest-pose local position, seasonal leaf density, and sway. */
function leafVertex(profile: LeafProfile, evergreen: boolean): string {
  const lateHold = profile === 3 ? '0.16' : profile === 4 ? '0.10' : '0.0';
  return /* glsl */ `
    {
      vec2 tp = vec2(0.0);
      #ifdef USE_INSTANCING
        tp = instanceMatrix[3].xz;
      #endif
      vec2 qtp = floor(tp * 2.0 + 0.5);
      float s1 = fract(sin(dot(qtp, vec2(12.9898, 78.233))) * 43758.5453);
      float s2 = fract(sin(dot(qtp + vec2(37.0, 17.0), vec2(41.1, 289.7))) * 31415.9265);
      vTreeSeeds = vec2(s1, s2);
      vLocalN = normalize(normal);
      vLeafP = position;
      ${evergreen ? '' : `
      float fullT=clamp(uLeafSeason.x,0.0,1.0);
      float spread=4.0*fullT*(1.0-fullT);
      vFull=clamp(fullT+spread*(${lateHold}*uLeafSeason.y+(s1-0.5)*0.20),0.0,1.0);
      `}
      vec4 rw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        rw = instanceMatrix * rw;
      #endif
      vRestW = (modelMatrix * rw).xyz;
      transformed += treeWindOffset(transformed, tp);
      vLocalH = position.y;
    }`;
}

// Keep the full branch silhouette. Thin clusters in object space, with
// exactly the same holes in the colour and depth passes, even in wind.
const leafCover = `
  if (vFull < 0.999) {
    vec3 pCover=vLeafP*4.7+vTreeSeeds.xyx*19.0;
    float cluster=dot(sin(pCover+cos(pCover.yzx*1.73)),vec3(.19,.18,.13));
    if (vFull <= .5+cluster) discard;
  }`;

/** Depth material for deciduous canopies matching seasonal cover and wind. */
export function speciesLeafDepth(profile: LeafProfile): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uLeafSeason;\n${WIND_SWAY_GLSL}\nvarying vec2 vTreeSeeds;\nvarying float vFull;\nvarying float vLocalH;\nvarying vec3 vLocalN;\nvarying vec3 vLeafP;\nvarying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${leafVertex(profile, false)}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vFull; varying vec3 vLeafP; varying vec2 vTreeSeeds;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${leafCover}`);
  };
  mat.customProgramCacheKey = () => `species-leaf-depth-${profile}v3`;
  return mat;
}

/** Species-specific deciduous foliage material: sunlit-top & soft sky-fill underside shading,
 *  authentic spring cherry blossoms / fresh shoots, lush summer dapple, New England autumn colors,
 *  true top-surface-only snow (rest-pose locked — zero shimmer!), and live canopy wind sway. */
export function withSpeciesLeaves<M extends THREE.Material>(mat: M, profile: LeafProfile): M {
  withSnow(mat, 0, 0.42);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uLeafSeason;\n${WIND_SWAY_GLSL}\nvarying vec2 vTreeSeeds;\nvarying float vFull;\nvarying float vLocalH;\nvarying vec3 vLocalN;\nvarying vec3 vLeafP;\nvarying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${leafVertex(profile, false)}`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTreeSeeds;\nvarying float vFull;\nvarying float vLocalH;\nvarying vec3 vLocalN;\nvarying vec3 vLeafP;\nuniform vec4 uLeafSeason;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          ${leafCover}
          float seed = vTreeSeeds.x;
          float seed2 = vTreeSeeds.y;
          // Rest-pose local coords + vertex-computed tree seed: 100% rock-solid, zero shimmer!
          vec2 lp = vLeafP.xz * 2.2 + vec2(0.71, -0.53) * vLeafP.y * 2.2 + seed * 11.0;
          float dapple = snNoise(lp * 1.4) * 0.58 + snNoise(lp * 3.4 + 7.1) * 0.42;
          float sunTop = smoothstep(-0.35, 0.85, vLocalN.y);
          float heightGrad = smoothstep(1.2, 3.3, vLocalH);
          vec3 c = diffuseColor.rgb;
          vec3 sunTint = mix(vec3(0.76, 0.86, 0.84), vec3(1.18, 1.15, 0.86), sunTop * 0.65 + heightGrad * 0.35);
          c *= sunTint * (0.86 + 0.28 * dapple);

          // Spring freshness: bright young chartreuse shoots (Apr-May).
          c = mix(c, c * vec3(1.14, 1.32, 0.72), uLeafSeason.z * (0.65 + 0.35 * dapple));

          // Autumn species palette (linear RGB, matched to New England park reference photo!).
          float l = max(0.06, dot(c, vec3(0.3, 0.59, 0.11)));
          vec3 fallCol;
          ${profile === 1 ? `
            fallCol = seed < 0.42 ? vec3(0.72, 0.055, 0.012) : seed < 0.78 ? vec3(0.84, 0.20, 0.015) : vec3(0.82, 0.40, 0.02);
          ` : profile === 2 ? `
            fallCol = seed < 0.65 ? vec3(0.85, 0.54, 0.03) : vec3(0.76, 0.34, 0.02);
          ` : profile === 3 ? `
            fallCol = seed < 0.5 ? vec3(0.46, 0.14, 0.02) : vec3(0.62, 0.26, 0.025);
          ` : profile === 4 ? `
            fallCol = vec3(0.60, 0.46, 0.06);
          ` : profile === 5 ? `
            fallCol = seed < 0.5 ? vec3(0.78, 0.24, 0.06) : vec3(0.54, 0.07, 0.04);
          ` : `
            fallCol = seed < 0.55 ? vec3(0.76, 0.42, 0.03) : vec3(0.58, 0.24, 0.02);
          `}
          float turnDelay = ${profile === 3 ? '0.20' : profile === 4 ? '0.14' : '0.0'} + seed * 0.32;
          float turn = smoothstep(turnDelay, turnDelay + 0.48, uLeafSeason.y);
          turn = clamp(turn + (dapple - 0.42) * 0.35 * smoothstep(0.05, 0.4, uLeafSeason.y), 0.0, 1.0);
          c = mix(c, fallCol * (0.68 + 2.2 * l) * (0.85 + 0.30 * dapple), turn);

          // Spring Blossoms: Flowering Cherry erupts into FULL lush pastel pink/blush/white clouds!
          ${profile === 5 ? `
            vec3 petal = seed2 > 0.72 ? vec3(0.95, 0.88, 0.90) : seed2 > 0.32 ? vec3(0.92, 0.58, 0.68) : vec3(0.86, 0.42, 0.56);
            petal *= mix(vec3(0.84, 0.80, 0.86), vec3(1.06, 1.04, 1.02), sunTop * 0.6 + dapple * 0.4);
            c = mix(c, petal, smoothstep(0.08, 0.65, uLeafSeason.w) * (0.86 + 0.14 * dapple));
          ` : `
            float hint = uLeafSeason.w * step(0.88, seed) * smoothstep(0.55, 0.78, dapple) * 0.45;
            c = mix(c, vec3(0.94, 0.88, 0.86), hint);
          `}
          diffuseColor.rgb = c;
        }`)
      .replace('#include <opaque_fragment>', `
        float under = max(0.0, -vLocalN.y);
        outgoingLight += diffuseColor.rgb * vec3(0.14, 0.17, 0.18) * under;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|sleaf${profile}v3`;
  return mat;
}

/** Evergreen conifer material (pine & spruce): rest-pose needle dapple, crisp snow locked to
 *  top-facing boughs (never swimming or on undersides!), and gentle wind sway. */
export function withEvergreenNeedles<M extends THREE.Material>(mat: M): M {
  withSnow(mat, 0.04, 0.46);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_SWAY_GLSL}\nvarying vec2 vTreeSeeds;\nvarying float vLocalH;\nvarying vec3 vLocalN;\nvarying vec3 vLeafP;\nvarying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${leafVertex(0, true)}`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vTreeSeeds;\nvarying float vLocalH;\nvarying vec3 vLocalN;\nvarying vec3 vLeafP;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float seed = vTreeSeeds.x;
          vec2 lp = vLeafP.xz * 2.4 + vec2(0.6, -0.5) * vLeafP.y * 2.4 + seed * 9.0;
          float dapple = snNoise(lp * 1.8) * 0.6 + snNoise(lp * 4.2) * 0.4;
          float sunTop = smoothstep(-0.3, 0.85, vLocalN.y);
          diffuseColor.rgb *= mix(0.78, 1.14, sunTop * 0.7 + dapple * 0.3);
        }`)
      .replace('#include <opaque_fragment>', `
        float under = max(0.0, -vLocalN.y);
        outgoingLight += diffuseColor.rgb * vec3(0.10, 0.13, 0.14) * under;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|evergreenv2`;
  return mat;
}

export const _treeSeasonLinked = Boolean(SEASON_GLSL && seasonUniforms);
