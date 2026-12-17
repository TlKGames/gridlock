// Seasonal growing 3D farmland crops (Phase 2 Batch 2D): Corn, Wheat & Sunflowers.
// Each field deterministically grows one crop in neat rows matched to farmPaint.ts plowed furrows:
//   - Winter (Dec-Feb): cut corn stalks, plowed soil elsewhere, all subject to snow cover
//   - Spring (Mar-May): tender bright-green sprouts emerging from the plowed ridges (no blooms yet)
//   - Summer (Jun-Aug): tall lush corn, ripening wheat, and radiant yellow blooming sunflower fields
//   - Autumn (Sep-Nov): full-height golden-tan corn, shimmering harvest wheat, rich mature sunflowers
//                       rippling in traveling wind waves before late-November harvest plow-down!
import * as THREE from 'three';
import { plots, pass, type FieldView } from '../../shared/cultivation';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { cropTexture, type CropKind } from './farmCropArt';
import { FARM_ROW } from './farmPaint';
import { Batch } from './instancing';
import { stubbleHeight, cropSeason, farmCropMats, windState, winterFrost, withSnow } from './seasonLook';

const KINDS: CropKind[] = ['corn', 'wheat', 'sunflower'];

/** Mature harvest height (m) and per-patch subtle color variety per crop species. */
const SPEC: Record<CropKind, { h: number; tints: string[]; id: number }> = {
  corn:      { h: 2.38, tints: ['#ffffff', '#f5f8ee', '#eef4e4', '#faf6ec'], id: 0 },
  wheat:     { h: 1.24, tints: ['#ffffff', '#f8f6ea', '#f2f5e6', '#fcf8ec'], id: 1 },
  sunflower: { h: 2.08, tints: ['#ffffff', '#f7f8ee', '#f2f6ea', '#faf7ec'], id: 2 },
};

/** Patch covers 3.2 m along the row x 2 plowed rows (3.2 m) across. */
const PATCH_L = FARM_ROW * 2;
const PATCH_W = FARM_ROW * 2;

let cachedGeo: THREE.BufferGeometry | null = null;
const cachedMats = new Map<CropKind, THREE.MeshLambertMaterial>();

/** Multi-row 3D crop patch (12 tris): 2 longitudinal row curtains aligned to plowed ridges,
 *  2 angled cross-baffles (zero empty sightlines along rows), and 2 top-down canopy cards so fields
 *  read dense and lush at 44 m top-down AND detailed stalk-by-stalk in chase / first-person. */
function cropPatchGeo(): THREE.BufferGeometry {
  if (cachedGeo) return cachedGeo;
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const part: number[] = [];
  const idx: number[] = [];

  const addQuad = (
    p0: [number, number, number], p1: [number, number, number],
    p2: [number, number, number], p3: [number, number, number],
    u0: number, v0: number, u1: number, v1: number,
    nx: number, ny: number, nz: number, isTop: number,
  ) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    for (let k = 0; k < 4; k++) { norm.push(nx, ny, nz); part.push(isTop); }
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const hl = PATCH_L * 0.51;
  const sideV0 = 0.005, sideV1 = 0.648;
  // 1) Two parallel longitudinal row curtains sitting directly on the two plowed ridges (+/-0.8 m)
  for (const rz of [-FARM_ROW * 0.5, FARM_ROW * 0.5]) {
    addQuad([-hl, 0, rz], [hl, 0, rz], [hl, 1, rz], [-hl, 1, rz], 0, sideV0, 1, sideV1, 0, 0.92, 0.39, 0);
  }
  // 2) Two cross-baffle curtains spanning across the rows (blocks open corridors looking down rows)
  const cx = PATCH_L * 0.48, cz = PATCH_W * 0.46;
  addQuad([-cx, 0, -cz], [cx, 0, cz], [cx, 1, cz], [-cx, 1, -cz], 0, sideV0, 1, sideV1, 0.25, 0.94, -0.22, 0);
  addQuad([-cx, 0, cz], [cx, 0, -cz], [cx, 1, -cz], [-cx, 1, cz], 0, sideV0, 1, sideV1, -0.25, 0.94, -0.22, 0);

  // 3) Two undulating top-down canopy cards (CCW facing +Y, slightly overlapping to hide grid seams!)
  const topV0 = 0.678, topV1 = 0.994;
  const tl = PATCH_L * 0.56, tw = PATCH_W * 0.55;
  addQuad([-tl, 0.72, tw], [tl, 0.74, tw], [tl, 0.76, -tw], [-tl, 0.70, -tw], 0, topV0, 1, topV1, 0, 1, 0, 1);
  addQuad([-tl, 0.93, tw], [tl, 0.91, tw], [tl, 0.86, -tw], [-tl, 0.89, -tw], 1, topV1, 0, topV0, 0, 1, 0, 1);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aCropPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return (cachedGeo = g);
}

/** 4-season growing & wind-rippling material for Corn, Wheat, or Sunflowers. */
function cropMaterial(kind: CropKind, crop?: { value: THREE.Vector4; cut: THREE.Vector3 }): THREE.MeshLambertMaterial {
  const hit = cachedMats.get(kind);
  if (hit && !crop) return hit;
  const growing = cropTexture(kind);
  const mat = new THREE.MeshLambertMaterial({
    map: growing,
    alphaTest: 0.40,
    side: THREE.DoubleSide,
  });
  withSnow(mat, 0.06, 0.46);
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  const kid = SPEC[kind].id;

  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uCropSeason = crop ?? cropSeason;
    if (crop) sh.uniforms.uCut = { value: crop.cut };
    if (kind === 'corn') sh.uniforms.uStubbleHeight = stubbleHeight;
    sh.uniforms.uWind = windState;
    sh.uniforms.uWinterFrost = winterFrost;

    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        ${crop ? 'uniform vec3 uCut;' : ''}
        attribute float aCropPart;
        ${kid === 0 ? 'uniform float uStubbleHeight;' : ''}
        uniform vec4 uCropSeason;
        uniform vec4 uWind;
        varying float vCropSeed;
        varying float vCropPart;
        varying float vLocalY;
        varying float vWindCrest;
        varying vec3 vRestW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 wp = vec2(0.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix[3].xz;
          #endif
          vec2 qwp = floor(wp * 0.5 + 0.5);
          float s1 = fract(sin(dot(qwp, vec2(12.9898, 78.233))) * 43758.5453);
          vCropSeed = s1;
          vCropPart = aCropPart;
          vLocalY = position.y;

          // Seasonal growth height: tiny green sprouts in April -> lush summer -> full autumn harvest!
          float growth = ${kid === 0 ? 'max(uCropSeason.x, uCropSeason.y)' : 'uCropSeason.x'};
          float grow = clamp(growth * (0.90 + 0.20 * s1), 0.0, 1.0);
          // Hide horizontal canopy cards while seedlings are tiny so neat individual rows & plowed soil show.
          float canopyShow = smoothstep(0.28, 0.62, grow);
          ${kid === 0 ? `
          if (uStubbleHeight > 0.0) {
            // Retain both rows, one top card and no diagonal filler or leafy canopy.
            if (abs(normal.x) > 0.1 || (aCropPart > 0.5 && position.y > 0.8)) transformed = vec3(0.0);
            else if (aCropPart > 0.5) {
              // Align the cut ends with the two vertical rows instead of the overhanging canopy.
              transformed.x *= 0.51 / 0.56;
              transformed.z *= 0.94;
              transformed.y = uStubbleHeight * 0.85;
            } else transformed.y *= uStubbleHeight;
          } else` : ''}
          if (aCropPart > 0.5) {
            transformed.xz *= canopyShow;
            transformed.y *= mix(0.0, grow, canopyShow);
          } else {
            transformed.y *= grow;
            // Young sprouts sit tighter along the plowed ridge; mature crops fill out across the rows.
            transformed.z *= mix(0.62, 1.0, smoothstep(0.18, 0.68, grow));
          }

          ${crop ? 'if (dot(wp, uCut.xy) < uCut.z) transformed = vec3(0.0);' : ''}
          vec4 rw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            rw = instanceMatrix * rw;
          #endif
          vec3 worldRest = (modelMatrix * rw).xyz;
          vRestW = worldRest;

          // Traveling wind waves rolling continuously across the fields (stronger in wind/storms!).
          float wave = sin(worldRest.x * 0.14 + worldRest.z * 0.11 - uWind.x * (1.7 + uWind.y * 2.2) + s1 * 1.2);
          float detail = sin(worldRest.x * 0.37 - worldRest.z * 0.29 - uWind.x * 2.9);
          float bend = (wave * 0.68 + detail * 0.32) * (0.045 + uWind.y * 0.24) * transformed.y * transformed.y;
          vWindCrest = wave * 0.5 + 0.5;
          transformed.xz += uWind.zw * bend;
        }`)
      .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vRestW;');

    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        ${kid === 0 ? 'uniform float uStubbleHeight;' : ''}
        uniform vec4 uCropSeason;
        uniform float uWinterFrost;
        varying float vCropSeed;
        varying float vCropPart;
        varying float vLocalY;
        varying float vWindCrest;`)
      // Two-sided translucent foliage lighting: keep the skyward normal on BOTH sides of every
      // DoubleSide card instead of inverting it into the ground (prevents black backsides!).
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal = normalize(vNormal);`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          // Spring tender bright-green sprout flush
          c = mix(c, c * vec3(1.06, 1.24, 0.72), uCropSeason.w * 0.75);

          ${kid === 0 ? `
            // CORN: lush emerald-green stalks & copper silks in Summer (CornMidstage.jpg) ->
            // authentic dry weathered straw-khaki & parchment-brown in Autumn (Cornlatestage.jpg)!
            if (uStubbleHeight == 0.0) {
              float isTassel = smoothstep(0.78, 0.90, vLocalY) * (1.0 - vCropPart);
              if (isTassel > 0.5 && uCropSeason.z < 0.20) discard;
              float turn = smoothstep(0.06 + vCropSeed * 0.22, 0.72 + vCropSeed * 0.24, uCropSeason.y);
              vec3 dryBase = vec3(0.18, 0.13, 0.075);
              vec3 dryStraw = vec3(0.46, 0.36, 0.21);
              vec3 dryTip = vec3(0.60, 0.50, 0.34);
              vec3 harvestCorn = mix(dryBase, mix(dryStraw, dryTip, smoothstep(0.45, 0.95, vLocalY)), smoothstep(0.05, 0.75, vLocalY));
              c = mix(c, harvestCorn * (0.76 + 1.05 * l), turn * 0.94);
            }
          ` : kid === 1 ? `
            // WHEAT: vibrant meadow emerald-green throughout Summer (WheatMidStage.jpg) ->
            // glowing sun-bleached golden-straw & honey-ochre in Autumn (wheatlatestate.jpg)!
            float turn = smoothstep(0.04 + vCropSeed * 0.20, 0.74 + vCropSeed * 0.22, uCropSeason.y);
            vec3 honeyBase = vec3(0.32, 0.22, 0.08);
            vec3 goldStraw = vec3(0.64, 0.48, 0.19);
            vec3 bleachedTip = vec3(0.78, 0.65, 0.36);
            vec3 goldWheat = mix(honeyBase, mix(goldStraw, bleachedTip, smoothstep(0.50, 0.95, vLocalY) * 0.65 + vWindCrest * 0.35), smoothstep(0.08, 0.80, vLocalY));
            c = mix(c, goldWheat * (0.78 + 0.92 * l), turn * 0.94);
          ` : `
            // SUNFLOWERS: every stalk, leaf, vein & bud is green (c.r < c.g * 0.68), while EVERY
            // blossom pixel (petals, pollen ring, dark seed disk & edges) has c.r >= c.g * 0.80!
            // Using red/green ratio cleanly hides 100% of the flower head in Spring (zero floating rings!).
            float isFlower = smoothstep(0.72, 0.92, c.r / max(c.g, 0.001));
            if (isFlower > 0.15 && uCropSeason.z < 0.25) discard;
            // Late-stage sunflowers keep rich olive-green foliage while flower heads deepen slightly to warm harvest gold
            float turn = smoothstep(0.18 + vCropSeed * 0.22, 0.90, uCropSeason.y);
            vec3 lateLeaf = c * vec3(1.12, 0.96, 0.72);
            vec3 matureHead = c * vec3(1.03, 0.90, 0.70);
            c = mix(mix(c, lateLeaf, turn * 0.55), mix(c, matureHead, turn * 0.38), isFlower);
          `}

          // Subtle sunlit depth gradient (shaded soil roots -> luminous wave crests)
          c *= mix(0.76, 1.06, smoothstep(0.0, 0.85, max(vLocalY, vCropPart * 0.85)));
          c *= 0.93 + 0.14 * vWindCrest;
          // Crisp early-morning frost sheen if freezing weather hits before harvest plow-down
          c = mix(c, vec3(0.76, 0.80, 0.84), uWinterFrost * smoothstep(0.4, 0.95, vLocalY) * 0.32);
          diffuseColor.rgb = c;
        }`);
  };
  mat.customProgramCacheKey = () => `${prevKey()}|farmCrop-${kind}v5${crop ? "-worked" : ""}`;
  if (crop) return mat;
  cachedMats.set(kind, mat);
  farmCropMats.push({ mat, growing, cut: kind === 'corn' ? cropTexture('stubble') : undefined });
  return mat;
}

// Worked strips carry their own growth uniform, independent of decorative seasonal crops.
interface Strip { mat: THREE.Material; value: THREE.Vector4; cut: THREE.Vector3; line: ReturnType<typeof pass> }
const strips = new WeakMap<City, Map<string, Strip>>();
export function showFields(city: City, fields: FieldView[]) {
  strips.get(city)?.forEach(({ mat, value, cut, line }, id) => {
    const f = fields.find(v => v.id === id);
    mat.visible = !!f && (f.stage === 'sown' || f.stage === 'treated' || f.stage === 'ready');
    const growth = f?.growth ?? 0;
    const progress = f?.job?.task === 'harvest' ? f.job.progress : 0;
    cut.z = progress ? line.x * line.dx + line.y * line.dy + line.length * progress / 100 : -1e8;
    value.set(.12 + .88 * growth, Math.max(0, 2 * growth - 1), 0, 1 - growth);
  });
}

/** Builds all deterministic 3D seasonal Corn, Wheat & Sunflower fields into the city scene. */
export function buildFarmCrops(scene: THREE.Scene, city: City): void {
  const farms = city.farms ?? [];
  if (!farms.length) return;
  const worked = new Map<string, Strip>();
  strips.set(city, worked);
  const geo = cropPatchGeo();
  const batches: Record<CropKind, Batch> = {
    corn: new Batch(geo, cropMaterial('corn'), { cast: false, receive: true }),
    wheat: new Batch(geo, cropMaterial('wheat'), { cast: false, receive: true }),
    sunflower: new Batch(geo, cropMaterial('sunflower'), { cast: false, receive: true }),
  };

  for (const farm of farms) {
    farm.fields.forEach((f, fi) => {
      const plot = plots(city).find(p => p.field === f);
      const kind = plot ? 'wheat' : KINDS[(farm.lot * 5 + fi) % KINDS.length];
      const sp = SPEC[kind];
      let batch = batches[kind];
      const r = f.rect;
      const rng = new Rng(farm.lot * 3571 + fi * 193 + 11);
      // Stay cleanly inside the tractor headland border painted in farmPaint.ts
      const pad = 1.4;
      const x0 = r.x0 + pad, x1 = r.x1 - pad, y0 = r.y0 + pad, y1 = r.y1 - pad;
      if (x1 - x0 < PATCH_W || y1 - y0 < PATCH_W) return;

      if (plot) {
        const value = new THREE.Vector4();
        const line = pass(plot), cut = new THREE.Vector3(line.dx, line.dy, -1e8);
        const mat = cropMaterial(kind, { value, cut });
        mat.visible = false;
        worked.set(plot.id, { mat, value, cut, line });
        batch = new Batch(geo, mat, { cast: false, receive: true });
      }
      const baseRot = f.rowsX ? 0 : Math.PI / 2;
      for (let y = y0 + PATCH_W * 0.5; y <= y1 - PATCH_W * 0.5 + 0.1; y += PATCH_W) {
        for (let x = x0 + PATCH_L * 0.5; x <= x1 - PATCH_L * 0.5 + 0.1; x += PATCH_L) {
          const jx = f.rowsX ? rng.range(-0.18, 0.18) : rng.range(-0.08, 0.08);
          const jy = f.rowsX ? rng.range(-0.08, 0.08) : rng.range(-0.18, 0.18);
          const px = x + jx, py = y + jy;
          const gy = groundAt(px, py) - 0.03;
          const sy = sp.h * rng.range(0.92, 1.08);
          // Alternate 180° flips along the same row axis to break up repetition while keeping rows aligned
          const rot = baseRot + (rng.chance(0.5) ? Math.PI : 0);
          batch.add(px, gy, py, 1, sy, 1, rng.pick(sp.tints), rot);
        }
      }
      if (plot) batch.build(scene);
    });
  }

  for (const kind of KINDS) batches[kind].build(scene);
}
