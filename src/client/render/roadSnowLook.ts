// The deep-snow look, as the city's shaders draw it from each street's snow (roadSnowMap.ts hands
// over the textures). Inside SEASON_GLSL (seasonLook.ts), after snNoise, SNOW and snowAt.
//   On a street: loose snow up to 6 inches, whitest in the parking lanes and gutters; in the
//   driving lanes the traffic wears two wheel paths a lane to gray slush; a plowed street is a
//   smooth pale packed skin with the blade's streaks along it.
//   Along the curbs: a berm, the snow the traffic and the plows push aside, up to 3 feet, lumpy.
//   Off the streets: patchy at first, then lawns, paving and curbs all buried, the wind shaping the
//   drifts into lit and shaded faces.
//   Walls, fences, props and wheels standing in it: white up to the drift's height (snowBanked).

import { MAX_CUTS, STRIP } from '../../shared/sim/snow';
import { CUT_TEXELS } from './roadSnowMap';

/** GLSL: the textures' uniforms and the functions. */
export const ROAD_SNOW_GLSL = /* glsl */ `
  uniform sampler2D uRsIndex;
  uniform sampler2D uRsSegs;
  uniform sampler2D uRsState;
  uniform sampler2D uRsCuts;
  uniform vec4 uRsInfo;
  uniform vec3 uRsSun;
  uniform float uRsFresh;
  // Linear colors: slush, wet and gray-brown.
  const vec3 RS_SLUSH = vec3(0.16, 0.14, 0.11);
  // The snow on the street at p (all 0 off every street): on how much this is the street's surface
  // (0 out on its sidewalk), the depth here (inches; the driving lanes worn to three quarters),
  // packed (a plow's been along), in its driving lanes, the curb berm's height here (m), where
  // along and across the street p is (m), the berm's slope in the sun (1 as lit as flat ground),
  // and in a blade's cut.
  struct RsHere { float on; float depth; float compacted; float lane; float berm; float along; float across; float sun; float cut; };
  RsHere roadSnowAt(vec2 p) {
    RsHere r = RsHere(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0);
    if (uRsInfo.w <= 0.0) return r;
    ivec2 size = textureSize(uRsIndex, 0), t = ivec2(floor(p / uRsInfo.x));
    if (t.x < 0 || t.y < 0 || t.x >= size.x || t.y >= size.y) return r;
    vec2 ix = floor(texelFetch(uRsIndex, t, 0).rg * 255.0 + 0.5);
    int id = int(ix.x + ix.y * 256.0) - 1;
    if (id < 0) return r;
    int cols = int(uRsInfo.y);
    ivec2 st = ivec2(id - (id / cols) * cols, id / cols);
    vec4 g0 = texelFetch(uRsSegs, ivec2(st.x * 2, st.y), 0), g1 = texelFetch(uRsSegs, ivec2(st.x * 2 + 1, st.y), 0);
    vec4 s = texelFetch(uRsState, st, 0);
    vec2 d = p - g0.xy, side = vec2(g0.w, -g0.z);
    float along = dot(d, g0.zw), sd = dot(d, side), across = abs(sd);
    // Extend through straight joins only. Keep plow distances local, but
    // anchor track and berm noise in world space across segment boundaries.
    int joins = int(g1.w);
    float junction = ((along < -0.01 && (joins & 1) == 0) ||
                      (along > g1.z + 0.01 && (joins & 2) == 0)) ? 1.0 : 0.0;
    r.along = dot(p, g0.zw); r.across = across; r.compacted = s.g;
    float endDist=max(0.0,max(-along,along-g1.z));
    float edgeDist=mix(across,length(vec2(across,endDist)),junction);
    r.on = 1.0 - smoothstep(g1.x - 0.05, g1.x + 0.05, edgeDist);
    r.lane = max(junction, 1.0 - smoothstep(g1.y - 0.5, g1.y + 0.3, across));
    float inches = s.r * 6.0;
    // In a cut (a plow's strip, shared/sim/snow.ts): its own snow, packed.
    int cuts = int(s.a * 255.0 + 0.5), k = int(floor((sd + g1.x) / ${STRIP.toFixed(2)}));
    if (cuts > 0 && junction < 0.5 && k >= 0 && k < 32) {
      int cx = st.x * ${CUT_TEXELS};
      for (int c = 1; c <= ${MAX_CUTS}; c++) {
        if (c > cuts) break;
        vec4 q = texelFetch(uRsCuts, ivec2(cx + c, st.y), 0);
        int m = int(k < 16 ? q.x : q.y), b = k < 16 ? k : k - 16;
        if (((m >> b) & 1) == 1 && along >= q.z && along <= q.w) {
          vec4 h = texelFetch(uRsCuts, ivec2(cx, st.y), 0);
          inches = h.x; r.compacted = h.y; r.cut = 1.0;
          break;
        }
      }
    }
    // A packed segment may round down to zero before its flag clears.
    if (inches <= 0.0) r.compacted = 0.0;
    r.depth = inches * mix(1.0, 0.75, r.lane);
    // The berm: what the street held (loose, it's pushed aside as it builds), the snow around it
    // drifting in, and what the plows threw there; a rounded ridge along the curb line.
    float h = min(0.9, s.r * 0.15 * (1.0 - s.g) * 0.8 + uRsInfo.z * 0.91 * 0.45 + s.b * 1.2);
    float w = 0.45 + h * 1.5;
    float x = (across - (g1.x - 0.15)) / w;
    float lump = (1.0 - junction) * h * (0.75 + 0.5 * snNoise(vec2(r.along * 0.45, across * 0.6)));
    r.berm = lump * max(0.0, 1.0 - x * x);
    // Its slope across the street, lit by the sun (or shaded) like a heap, not the flat ground.
    vec2 grad = (abs(x) < 1.0 ? -2.0 * x / w * lump : 0.0) * sign(sd) * side;
    vec3 n = normalize(vec3(-grad.x, 1.0, -grad.y));
    r.sun = clamp(dot(n, uRsSun) / max(0.2, uRsSun.y), 0.45, 1.35);
    return r;
  }
  // How deep the snow lies at p (m): the street's, its curb berm, or the ground's off it (in drifts
  // against whatever stands there: a little more here, less there).
  float snowDepthM(vec2 p) {
    if (uRsInfo.w <= 0.0) return 0.0;
    RsHere r = roadSnowAt(p);
    float ground = uRsInfo.z * 0.91 * (0.7 + 0.6 * snNoise(p * 0.35));
    return max(mix(ground, r.depth * 0.0254, r.on), r.berm);
  }
  // Wind-shaped drifts: a lit face and a shaded one (a slope's light, from noise stretched along
  // the wind), more of it the deeper the snow.
  vec3 rsDrifts(vec2 p, float deep) {
    vec2 q = mat2(0.9, 0.44, -0.44, 0.9) * p * vec2(0.16, 0.45);
    float a = snNoise(q + vec2(0.3, 0.0)) - snNoise(q - vec2(0.3, 0.0));
    float lit = clamp(0.5 + a * 1.6, 0.0, 1.0);
    return SNOW * mix(vec3(1.0), mix(vec3(0.84, 0.88, 0.98), vec3(1.05), lit), deep);
  }
  // The ground at p in the deep-snow look (snowGround with the street state): c the ground bare,
  // lawn and road as snowGround reckons them.
  vec3 deepSnowGround(vec3 c, vec2 p, float lawn, float road) {
    RsHere r = roadSnowAt(p);
    #ifdef ROAD_BED
      // A nearest-segment texel chooses the snow state, never the kerb.
      r.on=road;
      r.lane*=road;
    #endif
    float gIn = uRsInfo.z * 36.0;
    float deep = smoothstep(1.0, 12.0, gIn);
    // Off the street: patchy, then buried (dark paving the last of it, until it's deep).
    float off = max(snowAt(p, (1.0 - lawn) * 0.08 + road * 0.5) * (1.0 - 0.6 * road * (1.0 - deep)), deep);
    vec3 col = mix(c, rsDrifts(p, deep), off);
    float lying = off;
    if (r.on > 0.0) {
      // Loose snow, thin in patches; whiter where nobody drives.
      // Vary existing snow only. Off-road drifts and curb berms have their own coverage.
      float fresh = r.depth > 0.0 ? smoothstep(0.0, 1.5, r.depth + (snNoise(p * 0.6) - 0.5) * 1.2) : 0.0;
      vec3 loose = mix(c, SNOW * mix(0.92, 1.0, 1.0 - r.lane), fresh);
      // Two wheel paths a lane worn to slush (wandering, broken, some lanes busier), and a gray
      // mottle where the tires spread it.
      float lp = fract((r.across + (snNoise(vec2(r.along * 0.04, r.across * 0.3)) - 0.5) * 0.7) / 3.6);
      // Each path a band of pressed gray snow, its middle worn through to slush.
      float fromPath = min(abs(lp - 0.27), abs(lp - 0.73));
      float wide = 0.025 + 0.03 * snNoise(vec2(r.along * 0.11, r.across * 0.5));
      float band = 1.0 - smoothstep(wide + 0.02, wide + 0.07, fromPath), core = 1.0 - smoothstep(wide * 0.4, wide, fromPath);
      float busy = (1.0 - uRsFresh) * r.lane * smoothstep(0.3, 2.0, r.depth) * smoothstep(0.25, 0.65, snNoise(vec2(r.along * 0.07, r.across * 0.25 + 3.1)) * 0.75 + snNoise(p * 0.7) * 0.35);
      loose = mix(loose, SNOW * vec3(0.72, 0.74, 0.79) * (0.92 + 0.12 * snNoise(p * 2.3)), band * busy * fresh * 0.8);
      loose = mix(loose, mix(RS_SLUSH, c * 0.5, 0.2) * (0.85 + 0.3 * snNoise(p * 1.9)), core * busy * fresh * 0.75);
      // Plowed: a pale packed skin, the blade's streaks along it.
      float streak = snNoise(vec2(r.along * 0.06, r.across * 4.0));
      // (A blade's fresh cut down to the last half inch: the road shows through its streaks.)
      float cover = mix(0.78, 0.4 + 0.38 * smoothstep(0.3, 2.0, r.depth), r.cut);
      vec3 skin = mix(c, SNOW * vec3(0.66, 0.68, 0.72) * (0.88 + 0.16 * streak), cover);
      col = mix(col, mix(loose, skin, r.compacted), r.on);
      lying = mix(lying, max(fresh, r.compacted * 0.8), r.on);
    }
    #ifdef SNOW_TRACKS
      col = snowTracked(col, c, p, lying, trackWeight(p));
    #endif
    // The curb's berm: lumpy, its sunny face bright, the face away from the sun shaded bluish.
    if (r.berm > 0.005) {
      float b = smoothstep(0.0, 0.06, r.berm);
      vec3 tone = r.sun < 1.0 ? mix(vec3(0.62, 0.68, 0.84), vec3(1.0), (r.sun - 0.45) / 0.55) : vec3(r.sun);
      vec3 heap = SNOW * (1.0 + 0.1 * snNoise(vec2(r.along * 0.7, r.across * 1.3))) * tone;
      // Cool the road-facing slope of the berm. Preserve the crest and
      // leave completely cleared surfaces and the plow coverage alone.
      heap *= mix(vec3(0.56, 0.65, 0.78), vec3(1.0), 1.0 - r.on * (1.0 - smoothstep(0.35, 1.0, b)));
      col = mix(col, heap, b);
    }
    return col;
  }
  // How far up from the ground at w snow is banked against something standing there (0..1 cover
  // for a wall, a fence, a wheel: white up to the drift's height, its top edge ragged).
  float snowBanked(vec3 w) {
    if (uRsInfo.w <= 0.0 || w.y > 1.0) return 0.0;
    float h = snowDepthM(w.xz);
    // Road paint sits below sidewalk height. Without a drift there is nothing to bank.
    if (h <= 0.0) return 0.0;
    h *= 0.85 + 0.3 * snNoise(w.xz * 2.3 + w.y);
    return 1.0 - smoothstep(h - 0.04, h + 0.02, w.y);
  }`;
