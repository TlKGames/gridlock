// 4-season shaders for Bayhaven's coastal ornamental shrubs & fountain grasses (Phase 2 Batch 2C):
// evergreen boxwood, deciduous hydrangea/azalea foliage, seasonal coastal blossoms, and golden-wheat
// autumn/winter ornamental dune grasses. All per-shrub seeds are computed strictly in the vertex
// shader (zero shimmer!), and snow rests exclusively on rest-pose top-facing surfaces.
import * as THREE from 'three';
import { flowerSeason, grassTint, leafSeason, windState, winterFrost, withSnow } from './seasonLook';

const SHRUB_SEED_VTX = /* glsl */ `
  vec2 sp = vec2(0.0);
  #ifdef USE_INSTANCING
    sp = instanceMatrix[3].xz;
  #endif
  vec2 qsp = floor(sp * 2.0 + 0.5);
  float s1 = fract(sin(dot(qsp, vec2(12.9898, 78.233))) * 43758.5453);
  float s2 = fract(sin(dot(qsp + vec2(29.0, 11.0), vec2(41.1, 289.7))) * 31415.9265);
  vShrubSeeds = vec2(s1, s2);
  vShrubP = position;
  vShrubN = normalize(normal);
`;

/** 4-season shrub foliage material (`evergreen` boxwood vs `deciduous` hydrangea/azalea). */
export function withShrubFoliage<M extends THREE.Material>(mat: M, kind: 'evergreen' | 'deciduous'): M {
  withSnow(mat, 0, 0.42);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  // The style stays constant across a batch. Reuse one program for both kinds.
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uDeciduous = { value: kind === 'deciduous' };
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uWinterFrost = winterFrost;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uWind;
        varying vec2 vShrubSeeds;
        varying vec3 vShrubP;
        varying vec3 vShrubN;
        varying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          ${SHRUB_SEED_VTX}
          vec4 rw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rw = instanceMatrix * rw;
          #endif
          vRestW = (modelMatrix * rw).xyz;
          float tip = max(0.0, position.y - 0.14);
          float phase = uWind.x * (1.8 + uWind.y * 1.4) + dot(qsp, vec2(0.27, 0.35));
          float sway = sin(phase) * (0.012 + uWind.y * 0.042) * tip;
          transformed.xz += uWind.zw * sway;
        }`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform bool uDeciduous;
        uniform vec4 uLeafSeason;
        uniform float uWinterFrost;
        varying vec2 vShrubSeeds;
        varying vec3 vShrubP;
        varying vec3 vShrubN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float s1 = vShrubSeeds.x, s2 = vShrubSeeds.y;
          vec2 lp = vShrubP.xz * 4.5 + vec2(0.65, -0.55) * vShrubP.y * 4.5 + s1 * 11.0;
          float dapple = snNoise(lp * 1.6) * 0.6 + snNoise(lp * 3.8 + 5.1) * 0.4;
          float sunTop = smoothstep(-0.25, 0.85, vShrubN.y);
          vec3 c = diffuseColor.rgb * mix(vec3(0.82, 0.86, 0.84), vec3(1.15, 1.13, 0.88), sunTop * 0.65 + dapple * 0.35);
          c *= 0.88 + 0.24 * dapple;
          // Spring bright chartreuse shoots
          c = mix(c, c * vec3(1.12, 1.28, 0.72), uLeafSeason.z * (0.45 + 0.55 * sunTop));
          if (uDeciduous) {
            // Hydrangea/azalea autumn burgundy-copper bronzing + dormant winter twigs/olive
            float turn = smoothstep(0.12 + s1 * 0.28, 0.72 + s1 * 0.24, uLeafSeason.y);
            vec3 fallCol = s2 < 0.5 ? vec3(0.46, 0.16, 0.08) : vec3(0.54, 0.28, 0.05);
            c = mix(c, fallCol * (0.76 + 0.48 * dapple), turn * 0.68);
            float dorm = (1.0 - uLeafSeason.x) * 0.58;
            c = mix(c, vec3(0.22, 0.19, 0.14) * (0.8 + 0.4 * dapple), dorm);
          } else {
            // Boxwood subtle semi-evergreen autumn bronze & deep winter evergreen
            float turn = smoothstep(0.22 + s1 * 0.25, 0.84, uLeafSeason.y);
            c = mix(c, vec3(0.32, 0.27, 0.09) * (0.8 + 0.4 * dapple), turn * 0.32);
            c = mix(c, c * vec3(0.76, 0.80, 0.70), (1.0 - uLeafSeason.x) * 0.30);
          }
          float frost = uWinterFrost * smoothstep(0.25, 0.82, sunTop * 0.7 + dapple * 0.3) * 0.34;
          c = mix(c, vec3(0.76, 0.80, 0.85), frost);
          diffuseColor.rgb = c;
        }`)
      .replace('#include <opaque_fragment>', `
        float under = max(0.0, -vShrubN.y);
        outgoingLight += diffuseColor.rgb * vec3(0.10, 0.13, 0.12) * under;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|shrubLeaf-v2`;
  return mat;
}

/** Coastal ornamental fountain grass shader: breezy swaying plumes turning golden-wheat in fall/winter. */
export function withOrnamentalGrass<M extends THREE.Material>(mat: M): M {
  withSnow(mat, 0.04, 0.45);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uGrassTint = grassTint;
    sh.uniforms.uWinterFrost = winterFrost;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uWind;
        varying vec2 vShrubSeeds;
        varying vec3 vShrubP;
        varying vec3 vShrubN;
        varying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          ${SHRUB_SEED_VTX}
          vec4 rw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rw = instanceMatrix * rw;
          #endif
          vRestW = (modelMatrix * rw).xyz;
          float h = max(0.0, position.y);
          float flex = h * h;
          float phase = uWind.x * (2.2 + uWind.y * 1.8) + dot(qsp, vec2(0.23, 0.31)) + dot(position.xz, vec2(2.6, 2.2));
          float sway = (sin(phase) * 0.8 + sin(phase * 1.9) * 0.2) * (0.04 + uWind.y * 0.14) * flex;
          transformed.xz += uWind.zw * sway;
        }`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec4 uLeafSeason;
        uniform float uWinterFrost;
        varying vec2 vShrubSeeds;
        varying vec3 vShrubP;
        varying vec3 vShrubN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float s1 = vShrubSeeds.x;
          float tip = smoothstep(0.10, 0.92, vShrubP.y);
          vec3 c = diffuseColor.rgb * mix(vec3(0.62, 0.68, 0.56), vec3(1.16, 1.18, 0.92), tip);
          // Spring emerald tips
          c = mix(c, c * vec3(1.06, 1.24, 0.78), uLeafSeason.z * tip);
          // Autumn & winter: ornamental grasses dry into luminous coastal golden-wheat & tan plumes!
          float golden = clamp(uLeafSeason.y * 0.92 + uGrassTint.w * 1.05, 0.0, 1.0);
          vec3 wheat = mix(vec3(0.50, 0.39, 0.16), vec3(0.74, 0.61, 0.30), tip * 0.75 + s1 * 0.25);
          c = mix(c, wheat, golden * 0.88);
          // Silvery winter frost on dry wheat plumes
          c = mix(c, vec3(0.78, 0.82, 0.86), uWinterFrost * tip * 0.42);
          diffuseColor.rgb = c;
        }`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|ornGrassV1`;
  return mat;
}

/** Seasonal coastal shrub blossoms (`hydrangea`: Cape Cod blue/pink/lavender/cream; `azalea`: spring rose/coral/white). */
export function withShrubBlooms<M extends THREE.Material>(mat: M, style: 'hydrangea' | 'azalea'): M {
  withSnow(mat, 0.02, 0.42);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);

  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uAzalea = { value: style === 'azalea' };
    sh.uniforms.uFlowers = flowerSeason;
    sh.uniforms.uLeafSeason = leafSeason;
    sh.uniforms.uWind = windState;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform bool uAzalea;
        uniform vec3 uFlowers;
        uniform vec4 uLeafSeason;
        uniform vec4 uWind;
        varying vec2 vShrubSeeds;
        varying float vBloomShow;
        varying vec3 vShrubN;
        varying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 sp = vec2(0.0);
          #ifdef USE_INSTANCING
            sp = instanceMatrix[3].xz;
          #endif
          vec2 qsp = floor(sp * 2.0 + 0.5);
          float s1 = fract(sin(dot(qsp, vec2(12.9898, 78.233))) * 43758.5453);
          float s2 = fract(sin(dot(qsp + vec2(29.0, 11.0), vec2(41.1, 289.7))) * 31415.9265);
          vShrubSeeds = vec2(s1, s2);
          vShrubN = normalize(normal);
          float lag = s1 * 0.22;
          float show;
          if (uAzalea) {
            // Azaleas flush early in April-June alongside cherry blossoms & early summer.
            show = clamp(smoothstep(0.05, 0.55, uLeafSeason.w) * 1.1 + smoothstep(lag, lag + 0.55, uFlowers.x) * (1.0 - smoothstep(0.25, 0.65, uFlowers.y)), 0.0, 1.0);
          } else {
            // Coastal hydrangeas peak May-Sep and hold antique heads into Oct.
            show = smoothstep(lag, lag + 0.55, uFlowers.x);
          }
          vBloomShow = show;
          // Sink cleanly inside the foliage cushion when out of bloom (zero floating blooms in winter!).
          transformed.y -= 0.42 * (1.0 - show);
          vec4 rw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rw = instanceMatrix * rw;
          #endif
          vRestW = (modelMatrix * rw).xyz;
          float tip = max(0.0, position.y - 0.14);
          float phase = uWind.x * (1.8 + uWind.y * 1.4) + dot(qsp, vec2(0.27, 0.35));
          transformed.xz += uWind.zw * sin(phase) * (0.012 + uWind.y * 0.042) * tip;
        }`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vShrubSeeds;
        varying float vBloomShow;
        varying vec3 vShrubN;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          if (vBloomShow < 0.05) discard;
          float sunTop = smoothstep(-0.2, 0.85, vShrubN.y);
          vec3 c = diffuseColor.rgb * mix(0.84, 1.08, sunTop);
          // Natural antique fade in autumn (hydrangeas turn dusty papery bronze-mauve!)
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          c = mix(c, vec3(l * 0.92, l * 0.66, l * 0.42), uFlowers.y * 0.78);
          diffuseColor.rgb = c;
        }`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|shrubBloom-v2`;
  return mat;
}
