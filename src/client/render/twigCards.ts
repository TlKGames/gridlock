// A broadleaf's fine winter twig lacework & hoarfrost rime-ice (matching winter park ref):
// Crossed alpha-tested feathery twig sprays merged with the tree's modeled trunk & branches in
// one InstancedMesh (zero extra draw calls). Hidden cleanly while in full leaf; revealed in late
// autumn, frosted with soft silvery hoarfrost/snow in winter, and tipped with chartreuse buds in
// March before leaves unfurl. Sways gently with the same live wind shader as the canopy.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../shared/rng';
import { outOfCrown } from './crownCover';
import { budSeason, leafSeason, windState, winterFrost } from './seasonLook';
import { WIND_SWAY_GLSL } from './treeSeasonLook';

const SIZE = 1024, HALF = SIZE / 2;
/** Solid white texel region of the atlas used by the modeled trunk & branches. */
const WOOD_UV = [0.5, 0.2];

function drawTwig(g: CanvasRenderingContext2D, rng: Rng, x: number, y: number, a: number, len: number, w: number, depth: number, up: boolean): void {
  const x1 = x + Math.cos(a) * len, y1 = y + Math.sin(a) * len;
  const cx = (x + x1) * 0.5 + rng.range(-0.12, 0.12) * len;
  const cy = (y + y1) * 0.5 + rng.range(-0.12, 0.12) * len;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(cx, cy, x1, y1);
  g.stroke();
  if (depth <= 0) return;
  const n = depth >= 4 ? 2 : 3;
  for (let k = 0; k < n; k++) {
    let b = a + rng.range(-0.48, 0.48) + (k === 0 ? 0 : (k % 2 ? 0.34 : -0.34));
    if (up) b += (-Math.PI / 2 - b) * 0.14;
    const t = k === 0 ? 1 : rng.range(0.42, 0.88);
    const sx = (1 - t) * (1 - t) * x + 2 * (1 - t) * t * cx + t * t * x1;
    const sy = (1 - t) * (1 - t) * y + 2 * (1 - t) * t * cy + t * t * y1;
    drawTwig(g, rng, sx, sy, b, len * rng.range(0.58, 0.72), Math.max(1.1, w * 0.66), depth - 1, up);
  }
}

let atlas: THREE.Texture | null = null;

/** High-res 1024x1024 botanical twig lace atlas (white + alpha, tinted by bark & winter hoarfrost). */
export function twigAtlas(): THREE.Texture {
  if (atlas) return atlas;
  if (typeof document === 'undefined') {
    const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    t.needsUpdate = true;
    return (atlas = t);
  }
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const rng = new Rng(4219);
  g.strokeStyle = '#fff';
  g.lineCap = 'round';
  // Top-down feathery twig fan (left upper quadrant).
  for (let k = 0; k < 12; k++) {
    const a = (k + rng.range(0, 0.5)) / 12 * Math.PI * 2;
    drawTwig(g, rng, HALF * 0.5 + Math.cos(a) * 32, HALF * 0.5 + Math.sin(a) * 32, a, 86, 4.4, 5, false);
  }
  // Upright radiating winter crown spray (right upper quadrant).
  for (let k = 0; k < 9; k++) {
    const u = k / 8 - 0.5;
    const a = -Math.PI / 2 + u * 2.15 + rng.range(-0.08, 0.08);
    drawTwig(g, rng, HALF * 1.5 + u * 96, HALF - 36 - rng.range(0, 38), a, 96, 4.6, 5, true);
  }
  // Solid lower half for modeled trunk & branches (well clear of twig mip bleed).
  g.fillStyle = '#fff';
  g.fillRect(0, HALF + 64, SIZE, SIZE - HALF - 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // Coverage-preserving mip chain so fine winter twigs stay lacy from 44 m top-down.
  const levels: HTMLCanvasElement[] = [c];
  for (let s = SIZE / 2; s >= 1; s /= 2) {
    const m = document.createElement('canvas');
    m.width = m.height = s;
    const mg = m.getContext('2d', { willReadFrequently: true })!;
    mg.drawImage(levels[levels.length - 1], 0, 0, s, s);
    const d = mg.getImageData(0, 0, s, s);
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = Math.min(255, d.data[i] * 1.62);
    mg.putImageData(d, 0, 0);
    levels.push(m);
  }
  tex.mipmaps = levels as unknown as THREE.Texture['mipmaps'];
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  atlas = tex;
  return tex;
}

function card(a: number[], b: number[], c: number[], d: number[], uv: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

function bare(g: THREE.BufferGeometry, uv?: number[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const src = g.index ? g.toNonIndexed() : g;
  out.setAttribute('position', src.getAttribute('position'));
  if (!src.getAttribute('normal')) src.computeVertexNormals();
  out.setAttribute('normal', src.getAttribute('normal'));
  const n = src.getAttribute('position').count;
  out.setAttribute('uv', uv ? new THREE.Float32BufferAttribute(new Array(n).fill(0).flatMap(() => uv), 2) : src.getAttribute('uv'));
  out.setAttribute('aOut', src.getAttribute('aOut') ?? new THREE.Float32BufferAttribute(new Float32Array(n), 1));
  return out;
}

/** Merges modeled wood with feathery twig sprays anchored right over the upper branches. */
export function withTwigs(wood: THREE.BufferGeometry, leaves: THREE.BufferGeometry): THREE.BufferGeometry {
  wood = wood.clone();
  wood.setAttribute('aOut', new THREE.Float32BufferAttribute(outOfCrown(wood, leaves), 1));
  leaves.computeBoundingBox();
  const crown = leaves.boundingBox!;
  const ctr = crown.getCenter(new THREE.Vector3()), h = crown.getSize(new THREE.Vector3()).multiplyScalar(0.5 * 0.90);
  const cards: THREE.BufferGeometry[] = [];
  // Four upright radiating planes (45 deg steps) anchored down into the branch forks so nothing floats.
  const y0 = Math.max(0.95, crown.min.y - 0.14), y1 = crown.max.y + 0.04;
  const r = Math.max(h.x, h.z) * 0.96;
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 4, cx = Math.cos(a) * r, cz = Math.sin(a) * r;
    cards.push(card([ctr.x - cx, y0, ctr.z - cz], [ctr.x + cx, y0, ctr.z + cz],
                    [ctr.x + cx, y1, ctr.z + cz], [ctr.x - cx, y1, ctr.z - cz], [0.5, 0.5, 1, 1]));
  }
  // The crown can sit well below the tallest forks. Anchor smaller
  // sprays at the exposed wood tips so winter trees have a broken
  // outline instead of four identical fans around a bare central spike.
  const pos=wood.getAttribute('position'),outer=wood.getAttribute('aOut');
  const tips:THREE.Vector3[]=[];
  const tip=new THREE.Vector3();
  for(let k=0;k<9;k++){
    const a=k*Math.PI/4;
    const dir=k===8?new THREE.Vector3(0,1,0):new THREE.Vector3(Math.cos(a),.55,Math.sin(a)).normalize();
    let best=-Infinity,index=-1;
    for(let i=0;i<pos.count;i++){
      if(!outer.getX(i)||pos.getY(i)<y0)continue;
      const score=tip.fromBufferAttribute(pos,i).dot(dir);
      if(score>best){best=score;index=i;}
    }
    if(index<0)continue;
    tip.fromBufferAttribute(pos,index);
    if(tips.some(t=>t.distanceTo(tip)<r*.38))continue;
    tips.push(tip.clone());
    const width=Math.max(.24,r*.37),height=width*1.22;
    const along=tip.clone().sub(new THREE.Vector3(ctr.x,y0,ctr.z)).normalize();
    const right=new THREE.Vector3(Math.sin(a+.35),0,-Math.cos(a+.35));
    const corner=(x:number,y:number)=>tip.clone().addScaledVector(right,x*width)
      .addScaledVector(along,y*height).toArray();
    cards.push(card(corner(-1,-.32),corner(1,-.32),corner(1,.68),corner(-1,.68),[.5,.5,1,1]));
  }
  // Two horizontal lacy fans for top-down winter readability & snowy crown sparkle.
  for (const [y, s, a] of [[ctr.y + h.y * 0.34, 0.84, 0.5], [ctr.y - h.y * 0.12, 0.98, 0]]) {
    const c = Math.cos(a) * s, sn = Math.sin(a) * s;
    const p = (u: number, v: number) => [ctr.x + (u * c - v * sn) * h.x, y, ctr.z + (u * sn + v * c) * h.z];
    cards.push(card(p(-1, 1), p(1, 1), p(1, -1), p(-1, -1), [0, 0.5, 0.5, 1]));
  }
  return mergeGeometries([bare(wood, WOOD_UV), ...cards.map((g) => bare(g))])!;
}

// Keep twigs completely out of sight during spring/summer/peak-fall leaf-on; reveal in late Nov & winter.
const HIDE = `if (vMapUv.y > 0.48) {
    float tips=0.5+0.25*sin(vTwigRestW.x*3.4+vTwigSeed*19.0)+0.25*cos(vTwigRestW.z*4.1+vTwigRestW.y*2.5);
    if (uLeafSeason.x > 0.20+0.58*tips) discard;
  }
  if (vOut > 0.2 && uLeafSeason.x > 0.8 - 0.32 * vOut + 0.12 * vTwigSeed) discard;`;
// Early spring swelling chartreuse buds on bare twigs (March) + silvery winter hoarfrost/rime-ice!
const TWIG_LOOK = `if (vMapUv.y > 0.48) {
    float n = snNoise(vSnowW.xz * 2.1 + vec2(0.73, -0.59) * vSnowW.y * 2.1);
    if (uWinterFrost > 0.01) {
      // Silvery luminous hoarfrost & rime coating the delicate outer winter twigs (winter park ref!).
      float rime = clamp(uWinterFrost * (0.30 + 0.50 * n), 0.0, 0.68);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.81, 0.88), rime);
    }
    if (uBuds > 0.01) {
      float b = smoothstep(0.32, 0.66, n);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.28, 0.03), uBuds * (0.40 + 0.50 * b));
    }
  }`;
const EDGE = `if (vMapUv.y > 0.48) diffuseColor.a *= smoothstep(0.10, 0.36, abs(dot(normalize(vNormal), normalize(vViewPosition))));`;

const VARYINGS = 'varying float vOut;\nvarying float vTwigSeed;\nvarying vec3 vTwigRestW;';
const VERTEX = `vOut = aOut;
  vec2 tp = vec2(0.0);
  vec4 rw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    tp = instanceMatrix[3].xz;
    rw = instanceMatrix * rw;
  #endif
  vTwigSeed = fract(sin(dot(floor(tp * 2.0 + 0.5), vec2(12.9898, 78.233))) * 43758.5453);
  vTwigRestW = (modelMatrix * rw).xyz;
  transformed += treeWindOffset(transformed, tp);`;

function seasoned(sh: THREE.WebGLProgramParametersWithUniforms, frag: string): void {
  sh.uniforms.uLeafSeason = leafSeason;
  sh.uniforms.uWind = windState;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\nattribute float aOut;\n${WIND_SWAY_GLSL}\n${VARYINGS}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX}`)
    .replace('vSnowW = (modelMatrix * sw).xyz;', 'vSnowW = vTwigRestW;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>\nuniform vec4 uLeafSeason;\n${VARYINGS}`)
    .replace('#include <alphatest_fragment>', frag);
}

/** Modeled deciduous wood + lacy winter twig material (with snow, hoarfrost rime, spring buds & wind sway). */
export function twigWood<M extends THREE.MeshLambertMaterial>(mat: M): M {
  mat.map = twigAtlas();
  mat.alphaTest = 0.42;
  mat.side = THREE.DoubleSide;
  const prev = mat.onBeforeCompile.bind(mat), prevKey = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (sh, renderer) => {
    prev(sh, renderer);
    sh.uniforms.uBuds = budSeason;
    sh.uniforms.uWinterFrost = winterFrost;
    seasoned(sh, `${EDGE}\n#include <alphatest_fragment>\n${HIDE}\n${TWIG_LOOK}`);
    sh.fragmentShader = sh.fragmentShader.replace(
      'uniform vec4 uLeafSeason;',
      'uniform vec4 uLeafSeason;\nuniform float uBuds;\nuniform float uWinterFrost;',
    );
  };
  mat.customProgramCacheKey = () => `${prevKey()}|twigs3`;
  return mat;
}

/** Matching depth shadow material for deciduous wood & twigs (with seasonal reveal & wind sway). */
export function twigDepth(): THREE.MeshDepthMaterial {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: twigAtlas(), alphaTest: 0.42, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => seasoned(sh, `#include <alphatest_fragment>\n${HIDE}`);
  mat.customProgramCacheKey = () => 'twig-depth3';
  return mat;
}
