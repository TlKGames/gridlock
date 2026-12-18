import { cutValley } from './valleyMask';
// Fine detail on the ground close to the eye (street audit G3). The ground chunks are painted at 8
// pixels a meter (groundPaint.ts): from 44 m up that's crisp, but at your feet the sidewalk is a
// blurred slab and the lawn a flat green. Near the camera the ground's own color gets broken up in
// the shader, by world position: grass in tufts and blades, a lighter and darker
// mottle, the grit in asphalt and concrete. Texture footprint suppresses unresolved detail at grazing angles.
//
// Wet (street audit W2): rain soaks the paving (ground.ts setWet), and at a low angle it mirrors the
// sky, most of all in the puddles lying in the dips; lawns stay matt. Looking straight down (the
// top-down view) there's no sheen to see, as on a real wet road.
import type { CityMap } from '../../shared/world/city';
import { bedField,bedGLSL } from './bedField';
import * as THREE from 'three';
import { KERB_H } from '../../shared/world/pavement';
import { SEASON_GLSL, seasonUniforms } from './seasonLook';
import { trackUniforms } from './snowTrackLook';

/** Where the detail is full strength, and where it's gone (m from the camera). */
const NEAR = 18, FAR = 100;

/** World-to-texture transform and shared clock for a flat city's ground underneath the near meshes. */
export interface GroundOverview {
  tex: THREE.Texture;
  bounds: THREE.Vector4;
  time: { value: number };
}

/** How wet the ground is (0..1), and the sky it reflects: set by ground.ts setWet. */
export const groundWet = { value: 0 };
export const groundSheen = { value: new THREE.Color() };

export function withGroundDetail<M extends THREE.Material>(mat: M, overview?: GroundOverview, immediate = false, ramp = false, river?:{y0:number;y1:number}|null, map?:CityMap,bedMask=false, bent=false): M {
  const survey = overview && bent;
  const start = immediate ? -1 : overview?.time.value ?? 0;
  mat.onBeforeCompile = (sh) => {
    if (overview) {
      sh.uniforms.uGroundOverview = { value: overview.tex };
      sh.uniforms.uGroundBounds = { value: overview.bounds };
      sh.uniforms.uGroundTime = overview.time;
      sh.uniforms.uGroundStart = { value: start };
      // A bridge approach is already raised in the atlas. Only blend the new paint there.
      sh.uniforms.uHeightStart = { value: ramp ? -1 : start };
    }
    if(map)Object.assign(sh.uniforms,bedField(map));
    if(river)sh.uniforms.uChannel={value:new THREE.Vector2(river.y0,river.y1)};
    sh.uniforms.uWet = groundWet;
    sh.uniforms.uSheen = groundSheen;
    seasonUniforms(sh);
    trackUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGroundW; varying float vCurb, vBank;
        ${survey ? 'attribute vec2 surveyOffset; varying vec2 vGroundSurvey;' : ''}
        ${bedMask?'attribute float roadBed; varying float vRoadBed;':''}
        ${overview ? 'uniform float uGroundTime, uHeightStart;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${overview ? `transformed.y = mix(-${KERB_H.toFixed(3)}, transformed.y, smoothstep(0.0, 0.35, uGroundTime - uHeightStart));` : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        ${bedMask?'vRoadBed=roadBed;':''}
        vBank = 1. - abs(normal.y);
        vCurb = 1.0 - smoothstep(0.05,0.5,abs(normal.y));
        vGroundW = (modelMatrix * vec4(transformed, 1.0)).xyz;
        ${survey ? 'vGroundSurvey = vGroundW.xz - surveyOffset;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGroundW; varying float vCurb, vBank;
        ${survey ? 'varying vec2 vGroundSurvey;' : ''}
        ${overview ? 'uniform sampler2D uGroundOverview; uniform vec4 uGroundBounds; uniform float uGroundTime, uGroundStart;' : ''}
        ${river?'uniform vec2 uChannel;':''}
        ${map?bedGLSL:''}
        uniform float uWet; uniform vec3 uSheen;
        ${bedMask?'varying float vRoadBed;\n#define ROAD_BED':''}
        #define SNOW_TRACKS
        ${SEASON_GLSL}
        float gdHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gdNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(gdHash(i), gdHash(i + vec2(1, 0)), f.x), mix(gdHash(i + vec2(0, 1)), gdHash(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        ${map?'vec3 basin=localBed(vGroundW.xz);if(basin.y>.95&&basin.z>.01)discard;':''}
        ${river?'if(vGroundW.z>uChannel.x&&vGroundW.z<uChannel.y)discard;':''}
        ${overview ? `
          float local = smoothstep(0.0, 0.35, uGroundTime - uGroundStart)
                        * (1.0 - smoothstep(85.0, 180.0, distance(cameraPosition.xz, vGroundW.xz)));
          vec2 uvCity = (${survey ? 'vGroundSurvey' : 'vGroundW.xz'} - uGroundBounds.xy) * uGroundBounds.zw;
          uvCity.y = 1.0 - uvCity.y;
          vec2 dxCity = dFdx(uvCity), dyCity = dFdy(uvCity);
          if (local < 1.0) {
            vec3 cityColor = textureGrad(uGroundOverview, uvCity, dxCity, dyCity).rgb * diffuse;
            diffuseColor.rgb = mix(cityColor, diffuseColor.rgb, local);
          }` : ''}
        // How much of a lawn this is: green well over red and blue.
        // A flower bed, by the time of year (seasonLook.ts).
        diffuseColor.rgb = seasonBed(diffuseColor.rgb, diffuseColor.a);
        // A vertical curb cannot use the top-down street texture. It stretches
        // a single fluctuating asphalt/sidewalk texel down the entire riser.
        vec3 concrete = vec3(.39,.37,.34) * (.93+.1*gdNoise(vGroundW.xz*5.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, concrete, vCurb);
        float gdGrass = smoothstep(0.02, 0.08, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
        // The time of year on the lawns, including autumn leaf carpet in Oct-Nov (seasonLook.ts).
        diffuseColor.rgb = mix(diffuseColor.rgb, seasonGrass(diffuseColor.rgb, vGroundW.xz), gdGrass);
        {
          float fade = 1.0 - smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, distance(cameraPosition, vGroundW));
          vec2 footprint = fwidth(vGroundW.xz);
          fade *= 1.0 - smoothstep(0.3, 1.0, max(footprint.x, footprint.y));
          if (fade > 0.0) {
            vec2 p = vGroundW.xz;
            vec3 c = diffuseColor.rgb;
            float grass = gdGrass;
            // Everywhere: grit (fine) and a mottle (broad), a few per cent either way.
            float cell = 22.0 * max(footprint.x, footprint.y);
            float grit = (gdHash(floor(p * 22.0)) - 0.5) * (1.0 - smoothstep(0.35, 1.0, cell));
            float mottle = gdNoise(p * 0.9) * 0.6 + gdNoise(p * 3.1) * 0.4 - 0.5;
            float k = 1.0 + (grit * 0.09 + mottle * 0.1) * (1.0 - grass);
            vec3 detail = c * k;
            if (grass > 0.0) {
              // A lawn: blades (streaks one way, crossed), clumps darker and lighter, a few dry ones.
              vec2 q = p * vec2(26.0, 7.0);
              float blades = gdNoise(q) * 0.55 + gdNoise(q.yx * 1.3 + 7.0) * 0.45;
              blades = mix(blades, 0.5, smoothstep(0.35, 1.0, max(footprint.x * 26.0, footprint.y * 7.0)));
              float clump = gdNoise(p * 1.4);
              float dry = smoothstep(0.78, 0.9, gdNoise(p * 0.6 + 31.0));
              vec3 lawn = c * (0.78 + 0.42 * blades) * (0.88 + 0.24 * clump);
              lawn = mix(lawn, lawn * vec3(1.18, 1.05, 0.7), dry * 0.6);
              detail = mix(detail, lawn, grass);
            }
            diffuseColor.rgb = mix(c, detail, fade);
          }
        }
        // Soil on cut slopes gives way to weathered rock. Both sides of
        // the streaming boundary use the same world-space strata.
        if (vBank > .032 && vCurb < .1) {
          float grain = gdNoise(vGroundW.xz*.34);
          float stone = smoothstep(.06,.245,vBank+.045*(grain-.5));
          float layer = gdNoise(vec2(vGroundW.y*.84+grain*.52,dot(vGroundW.xz,vec2(.08,.11))));
          vec3 cut = mix(vec3(.235,.182,.116),vec3(.195,.188,.166),stone);
          cut *= .75+.31*layer+.18*grain;
          diffuseColor.rgb = mix(diffuseColor.rgb, cut, .87*smoothstep(.032,.185,vBank));
        }
        // Snow lying: lawns first, the road last (seasonLook.ts).
        diffuseColor.rgb = snowGround(diffuseColor.rgb, vGroundW.xz, gdGrass);`)
      .replace('#include <opaque_fragment>', `
        if (uWet > 0.01) {
          vec2 p = vGroundW.xz;
          // Puddles where the paving dips: broad patches, ragged at the edge.
          float puddle = smoothstep(0.72, 0.78, gdNoise(p * 0.3) * 0.75 + gdNoise(p * 1.3) * 0.25) * smoothstep(0.4, 0.9, uWet);
          // Lawns stay matt, and so does lying snow.
          float wet = uWet * (1.0 - gdGrass) * (1.0 - smoothstep(0.1, 0.5, uSnowCover));
          vec3 V = normalize(cameraPosition - vGroundW);
          float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
          outgoingLight *= 1.0 - 0.12 * wet * puddle;
          outgoingLight = mix(outgoingLight, uSheen, wet * fres * (0.2 + 0.4 * puddle));
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => (overview ? 'ground-detail-city-blend' : 'ground-detail-wet-tracks')+(river?'|cut-channel':'')+(map?'|basin':'')+(bedMask?'|road-bed':'')+(survey?'|bent':'');
  if(map)cutValley(mat,map.city);
  return mat;
}
