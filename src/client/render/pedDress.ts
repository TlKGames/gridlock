// What a ped is wearing and built like, and the boxes that draws: the body, each leg's thigh and
// shin, each arm's upper and forearm (pedMesh.ts merges and poses them). Player characters wear
// their chosen look from the wardrobe (shared/packs/wardrobe.ts); everyone else a plain outfit in
// their archetype's colors.
import * as THREE from 'three';
import { hash32 } from '../../shared/math';
import { CHARACTER_LOOKS, LOOK_KEYS, type CharLook, HAIR, PEDS, SHOES } from '../../shared/packs';
import { KIDS_HAIR, visibleHair, WOMENS_HAIR } from '../../shared/packs/hairstyles';
import { BODY_TYPES, BOTTOMS, type BodyType, type BottomStyle, CHAINS, EYEWEAR, FACIAL_HAIR, HATS, HEIGHTS, type Piece, type ShoeStyle,
  SHOE_STYLES, type Slot, TOPS, type TopStyle, WATCHES } from '../../shared/packs/wardrobe';
import { FORE, SHOULDER_L, UPPER } from './armIk';

/** Hip to knee, in the model's own (life-size) meters. */
export const KNEE = 0.42;
/** Height of the eye centers on the unscaled character. */
export const PED_EYE_Y = 1.745;
/** The top of the neck, where the head sits (and grows from, for a child's). */
const NECK_TOP = 1.585;

export interface Dress {
  skin: string; hair: string; hairStyle: number;
  top: TopStyle; bottom: BottomStyle; shoes: ShoeStyle; hat: Piece[]; face: Piece[]; chain: Piece[]; watch: Piece[];
  /** Colors by tint name (top, bottom, shoes, hat). */
  colours: Record<string, string>;
  body: BodyType; height: number;
  /** The head with its hair and hat against a grown-up's (a child's is bigger for its size). */
  eyePatch?: boolean;
  head: number;
  /** A string naming all of it (geometry is cached under it). */
  key: string;
}

// The plain outfit everyone in the street wears (their archetype's colors), and a dancer's.
const PLAIN_TOP: TopStyle = { name: '_plain', chest: 'top', waist: 'top', upper: 'top', fore: 'top', pieces: [] };
const PLAIN_BOTTOM: BottomStyle = { name: '_plain', hips: 'bottom', thigh: 'bottom', shin: 'bottom', belt: '#2a2622', pieces: [] };
const PLAIN_SHOES: ShoeStyle = { name: '_plain', foot: [0.25, 0.09, 0.16, 0.04, 0.04 - (0.86 - KNEE)], pieces: [] };
const PLAIN_CAP: Piece[] = [['body', 0.3, 0.09, 0.27, 0, 1.88, 0, 'hat'], ['body', 0.12, 0.03, 0.25, 0.17, 1.84, 0, 'hat']];
// A bikini stands proud of the chest and waist all round, so it shows from above.
const BARE_TOP: TopStyle = { name: '_bare', chest: 'skin', waist: 'skin', upper: 'skin', fore: 'skin', pieces: [['body', 0.34, 0.13, 0.58, 0, 1.36, 0, 'top']] };
const BARE_BOTTOM: BottomStyle = { name: '_bare', hips: 'skin', thigh: 'skin', shin: 'skin', belt: null, pieces: [['body', 0.31, 0.15, 0.5, 0, 0.85, 0, 'bottom']] };
// Summer clothes: a T-shirt (bare forearms) and shorts (bare shins, white socks at the shoes).
const TEE_TOP: TopStyle = { name: '_tee', chest: 'top', waist: 'top', upper: 'top', fore: 'skin', pieces: [] };
const SHORTS: BottomStyle = { name: '_shorts', hips: 'bottom', thigh: 'bottom', shin: 'skin', belt: null,
  pieces: [['shin', 0.165, 0.09, 0.165, 0, -(0.78 - KNEE) + 0.045, 0, '#f2f2ee']] };
const AVERAGE = BODY_TYPES[1] ?? { name: '', build: 1, chest: [1, 1], waist: [1, 1], hips: [1, 1], pieces: [] };

const at = <T>(list: T[], i: number): T => list[Math.max(0, Math.min(list.length - 1, i))];

export function dressOf(id: number, arch: number, playerColor: string | null, chosen?: CharLook): Dress {
  const h = hash32(id);
  const pick = (arr: string[], salt: number) => arr[(hash32(h + salt) >>> 0) % arr.length];
  if (chosen) {
    const L = CHARACTER_LOOKS, c = chosen;
    const face = [...at(FACIAL_HAIR, c.beard).pieces, ...at(EYEWEAR, c.eyewear).pieces];
    return finish({
      skin: L.skin[c.skin], hair: L.hair[c.hair], hairStyle: c.hairStyle,
      top: at(TOPS, c.top), bottom: at(BOTTOMS, c.bottom), shoes: at(SHOE_STYLES, c.shoes), hat: at(HATS, c.hat).pieces,
      face, chain: at(CHAINS, c.chain).pieces, watch: at(WATCHES, c.watch).pieces,
      colours: { top: L.topColor[c.topColor], bottom: L.bottomColor[c.bottomColor], shoes: L.shoesColor[c.shoesColor], hat: L.hatColor[c.hatColor] },
      body: at(BODY_TYPES, c.body), height: at(HEIGHTS, c.height).scale, head: 1, key: `p${LOOK_KEYS.map(k => c[k]).join('.')}`,
    });
  }
  const spec = PEDS[arch], look = spec.look;
  const skin = pick(look.skin, 1), bare = look.outfit === 'bare', summer = look.outfit === 'summer';
  // A bare outfit's bikini stands out against the skin (gold on tan, white on pale reads as nothing on).
  const cloth = (arr: string[], salt: number) => bare ? apart(arr, hash32(h + salt) >>> 0, skin) : pick(arr, salt);
  const top = playerColor ?? cloth(look.top, 2), bottom = cloth(look.bottom, 3);
  const hat = look.hat && (hash32(h + 4) % 100) / 100 < (look.hatChance ?? 0) ? pick(look.hat, 5) : '';
  // Only ever a woman (a stripper, ped pack `gender`): one of the women's styles.
  // A child: any of the children's cuts.
  const hairStyle = spec.gender === 'female' ? WOMENS_HAIR[(hash32(h + 8) >>> 0) % WOMENS_HAIR.length]
    : spec.child ? KIDS_HAIR[(hash32(h + 8) >>> 0) % KIDS_HAIR.length] : hash32(h + 8) % 3 === 0 ? 1 : 0;
  const shoes = bare ? top : pick(SHOES, 7), head = look.head ?? 1;
  return finish({
    skin, hair: pick(look.hair ?? HAIR, 6), hairStyle, top: bare ? BARE_TOP : summer ? TEE_TOP : PLAIN_TOP, bottom: bare ? BARE_BOTTOM : summer ? SHORTS : PLAIN_BOTTOM,
    shoes: PLAIN_SHOES, hat: hat ? PLAIN_CAP : [], face: [], chain: [], watch: [], colours: { top, bottom, shoes, hat }, body: AVERAGE, height: 1, head,
    key: `n${skin}${top}${bottom}${shoes}${hat}${hairStyle}${look.outfit ?? ''}${head}`,
  });
}

const finish = (d: Omit<Dress, 'key'> & { key: string }): Dress => ({ ...d, key: `${d.key}:${d.hair}` });

/** The first color of `arr` from `start` far enough from `skin` to tell apart (RGB distance). */
function apart(arr: string[], start: number, skin: string): string {
  const s = new THREE.Color(skin), c = new THREE.Color();
  for (let i = 0; i < arr.length; i++) {
    const hex = arr[(start + i) % arr.length];
    c.set(hex);
    if (Math.hypot(c.r - s.r, c.g - s.g, c.b - s.b) > 0.35) return hex;
  }
  return arr[start % arr.length];
}

/** A tint (wardrobe.ts) as a color. */
function tint(d: Dress, t: string): string {
  if (t.startsWith('#')) return t;
  const shade = t.endsWith('-') ? -1 : t.endsWith('+') ? 1 : 0, name = shade ? t.slice(0, -1) : t;
  let hex = name === 'skin' ? d.skin : name === 'hair' ? d.hair : name === 'chest' ? tint(d, d.top.chest) : d.colours[name] ?? '#808080';
  if (name === 'stubble') hex = '#' + new THREE.Color(d.hair).lerp(new THREE.Color(d.skin), 0.5).getHexString();
  if (!shade) return hex;
  const c = new THREE.Color(hex);
  return '#' + (shade < 0 ? c.multiplyScalar(0.72) : c.lerp(new THREE.Color('#ffffff'), 0.22)).getHexString();
}

/** A box piece: in life-size meters, scaled by `s` (the ped's draw scale), vertex-colored. */
export function box(p: Piece, s: number, color: string): THREE.BufferGeometry {
  const [, d, h, w, x, y, z] = p;
  const g = new THREE.BoxGeometry(d * s, h * s, w * s).translate(x * s, y * s, z * s).toNonIndexed();
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

// Write each slot directly into its final buffers, in the same face order as box().
const cube = new THREE.BoxGeometry().toNonIndexed().attributes;
export function dressGeometry(parts: [Piece, string][], scale: number): THREE.BufferGeometry {
  const size = cube.position.count, count = size * parts.length;
  const position = new Float32Array(count * 3), normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2), color = new Float32Array(count * 3);
  const unit = cube.position.array, tint = new THREE.Color();
  let offset = 0;
  for (const [[, d, h, w, x, y, z], shade] of parts) {
    normal.set(cube.normal.array, offset * 3);
    uv.set(cube.uv.array, offset * 2);
    tint.set(shade);
    for (let i = 0, j = offset * 3; i < unit.length; i += 3, j += 3) {
      // BoxGeometry stores the scaled vertex as float32 before translating it.
      position[j] = Math.fround(unit[i] * d * scale) + x * scale;
      position[j + 1] = Math.fround(unit[i + 1] * h * scale) + y * scale;
      position[j + 2] = Math.fround(unit[i + 2] * w * scale) + z * scale;
      color[j] = tint.r;
      color[j + 1] = tint.g;
      color[j + 2] = tint.b;
    }
    offset += size;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return g;
}

/** A body piece reshaped to the body type: deeper and wider at the chest, waist or hips. */
function shaped(p: Piece, b: BodyType): Piece {
  if (p[0] !== 'body') return p;
  const y = p[5], f = y >= 1.53 ? null : y >= 1.24 ? b.chest : y >= 0.93 ? b.waist : y >= 0.6 ? b.hips : null;
  return f ? [p[0], p[1] * f[0], p[2], p[3] * f[1], p[4] * f[0], y, p[6] * f[1], p[7]] : p;
}

/** Fit a front panel to each exposed step of the torso, e.g. waist, chest and bust. Keep its
 *  authored relief above the cloth. A chain uses the dressed torso so it clears the jacket too. */
function fittedFront(detail: Piece, body: BodyType, surface: Piece[]): Piece[] {
  const [, depth, height, width, x, y, z, colour] = detail;
  const low = y - height / 2, high = y + height / 2;
  const relief = Math.max(0.004, x + depth / 2 - 0.15);
  const cuts = new Set([low, high]);
  for (const p of surface) {
    for (const edge of [p[5] - p[2] / 2, p[5] + p[2] / 2]) {
      if (edge > low + 0.0001 && edge < high - 0.0001) cuts.add(Math.round(edge * 100000) / 100000);
    }
  }
  const edges = [...cuts].sort((a, b) => a - b);
  const panels: Piece[] = [];
  for (let i = 1; i < edges.length; i++) {
    const mid = (edges[i] + edges[i - 1]) / 2;
    const across = (mid >= 1.25 ? body.chest : mid >= 0.90 ? body.waist : body.hips)[1];
    let front = -Infinity;
    for (const p of surface) {
      if (Math.abs(p[5] - mid) < p[2] / 2 && Math.abs(p[6] - z * across) < (p[3] + width * across) / 2 - 0.0001)
        front = Math.max(front, p[4] + p[1] / 2);
    }
    if (!Number.isFinite(front)) continue;
    const thick = relief, center = front + thick / 2;
    const prev = panels[panels.length - 1];
    if (prev && prev[4] === center && prev[3] === width * across && Math.abs(prev[5] + prev[2] / 2 - edges[i - 1]) < 0.0001) {
      const bottom = prev[5] - prev[2] / 2;
      prev[2] = edges[i] - bottom;
      prev[5] = (edges[i] + bottom) / 2;
    } else panels.push(['body', thick, edges[i] - edges[i - 1], width * across, center, mid, z * across, colour]);
  }
  return panels;
}

/** Every box of the dressed figure, slot by slot, with its color. */
export function piecesOf(d: Dress, footwear?: [Piece, string][]): Record<Slot | 'head', [Piece, string][]> {
  const { top, bottom, shoes } = d;
  const out: Record<Slot | 'head', [Piece, string][]> = { body: [], head: [], upper: [], fore: [], foreL: [], thigh: [], shin: [] };
  const add = (p: Piece, color = tint(d, p[7])) => out[p[0]].push([shaped(p, d.body), color]);
  // The head, face, hair and hat, grown about the top of the neck by `head`.
  const k = d.head;
  const headPiece = (p: Piece) => {
    const piece: Piece = k === 1 ? p : [p[0], p[1] * k, p[2] * k, p[3] * k, p[4] * k, NECK_TOP + (p[5] - NECK_TOP) * k, p[6] * k, p[7]];
    out.head.push([piece, tint(d, p[7])]);
  };
  if (top.chestPieces) top.chestPieces.forEach(p => add(p));
  else add(['body', 0.3, 0.26, 0.54, 0, 1.38, 0, top.chest]);
  // The rig pivots stay fixed for its arm poses. Join each pivot to this build's shoulder.
  const shoulder = top.shoulder ?? (top.upper === 'skin' ? top.chest : top.upper);
  const inner = 0.27 * d.body.chest[1] - 0.01, outer = Math.abs(SHOULDER_L.z);
  for (const side of [-1, 1]) {
    const bridge: Piece = ['body', 0.115, 0.075, outer - inner, 0, 1.443, side * (inner + outer) / 2, shoulder];
    out.body.push([bridge, tint(d, shoulder)]);
  }
  add(['body', 0.27, 0.38, 0.44, 0, 1.06, 0, top.waist]);          // waist
  add(['body', 0.29, 0.07, 0.46, 0, 0.86, 0, bottom.belt ?? bottom.hips]); // belt
  add(['body', 0.28, 0.12, 0.44, 0, 0.84, 0, bottom.hips]);        // hips
  add(['body', 0.11, 0.08, 0.13, 0, 1.55, 0, 'skin']);             // neck
  headPiece(['body', 0.25, 0.27, 0.23, 0.01, 1.72, 0, 'skin']);    // head
  headPiece(['body', 0.011, 0.027, 0.032, 0.138, PED_EYE_Y, -0.056, '#29221f']); // eyes
  headPiece(['body', 0.011, 0.027, 0.032, 0.138, PED_EYE_Y, 0.056, '#29221f']);
  headPiece(['body', 0.038, 0.043, 0.033, 0.149, 1.705, 0, 'skin']); // nose
  headPiece(['body', 0.011, 0.012, 0.052, 0.138, 1.66, 0, '#' + new THREE.Color(d.skin).multiplyScalar(0.48).getHexString()]); // mouth
  for (const p of visibleHair(d.hairStyle, d.hat.length > 0)) headPiece(['body', ...p, 'hair']);
  for (const p of [...d.hat, ...d.face]) headPiece(p);
  if (d.eyePatch) {
    headPiece(['body', .022, .075, .085, .151, PED_EYE_Y, -.056, '#211f22']);
    headPiece(['body', .19, .018, .014, .051, PED_EYE_Y + .015, -.119, '#211f22']);
  }
  add(['thigh', 0.17, KNEE + 0.02, 0.17, 0, -KNEE / 2, 0, bottom.thigh]);
  add(['shin', 0.16, 0.78 - KNEE, 0.16, 0, -(0.78 - KNEE) / 2, 0, bottom.shin]);
  const [fd, fh, fw, fx, fy] = shoes.foot;
  const shoe = (p: Piece) => (footwear ?? out.shin).push([shaped(p, d.body), tint(d, p[7])]);
  shoe(['shin', fd, fh, fw, fx, fy, 0, 'shoes']);
  add(['upper', 0.13, UPPER + 0.02, 0.13, 0, -UPPER / 2, 0, top.upper]);
  add(['fore', 0.12, FORE - 0.06, 0.12, 0, -(FORE - 0.06) / 2, 0, top.fore]);
  add(['fore', 0.11, 0.13, 0.11, 0, -FORE, 0, 'skin']);           // hand
  for (const p of [...d.body.pieces, ...top.pieces, ...bottom.pieces]) add(p);
  for (const p of shoes.pieces) shoe(p);
  for (const p of d.watch) add(p);
  const fit = (details: Piece[]) => {
    for (const p of details) {
      const panels = fittedFront(p, d.body, out.body.map(([piece]) => piece));
      for (const panel of panels) out.body.push([panel, tint(d, p[7])]);
    }
  };
  if (top.front) fit(top.front);
  if (d.chain.length) {
    for (const p of d.chain) if (p[4] < 0.14) add(p);
    fit(d.chain.filter(p => p[4] >= 0.14));
  }
  return out;
}
