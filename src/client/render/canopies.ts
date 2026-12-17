// What hangs off a building's street front: shop awnings in a modern town (striped or plain canvas
// sloping out over the sidewalk, or a glass canopy on a steel frame), and an older era's porch of
// boards on posts over the boardwalk. Seen mostly from above, so the tops carry the detail (stripes,
// boards, frames); the edges (valances, fascias, arms, rails) show at the edges of the view.
import { type Roofs } from './rainCover';
import type { Rect } from '../../shared/math';
import type { Rng } from '../../shared/rng';
import { DIR_VEC } from '../../shared/world/cityTypes';
import { Color } from 'three';
import type { TrimLevels } from './buildingTrim';
import type { DetailBatches } from './buildingDetail';

const W = (r: Rect) => r.x1 - r.x0;
const D = (r: Rect) => r.y1 - r.y0;

const shade = (hex: string, k: number): string => {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `#${((ch(n >> 16) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).padStart(6, '0')}`;
};

/** A building's street front: boxes laid along it (`s` along the frontage from its middle, `o` out
 *  from the wall), sized along it (`ws`), up (`h`) and out (`wo`). */
function frontage(r: Rect, front: number, out: DetailBatches, roofs?: Roofs) {
  const [dx, dz] = DIR_VEC[front as 0 | 1 | 2 | 3];
  const along = dx === 0; // the frontage runs along x when the front faces north or south
  const span = along ? W(r) : D(r);
  const wallX = dx > 0 ? r.x1 : r.x0, wallZ = dz > 0 ? r.y1 : r.y0;
  const place = (batch: 'box' | 'glass', s: number, o: number, y: number, ws: number, h: number, wo: number, color: string) => {
    const x = along ? (r.x0 + r.x1) / 2 + s : wallX + dx * o;
    const z = along ? wallZ + dz * o : (r.y0 + r.y1) / 2 + s;
    out[batch].add(x, y, z, along ? ws : wo, h, along ? wo : ws, color);
    // Register the two continuous slats or glass panel, not stripes, fascia or hardware.
    if (roofs && wo > .5 && h < .1) {
      const a = (along ? ws : wo) / 2, b = (along ? wo : ws) / 2;
      roofs.add({ x0: x - a, x1: x + a, y0: z - b, y1: z + b }, out[batch].elevation + y + h);
    }
  };
  return { span, place };
}

const CANVAS = ['#b0302a', '#2f6a3a', '#24508f', '#d9a32a', '#7a2a5a', '#2a7a7a', '#3a3a3e'];
const TRIM = '#efe9dc', STEEL = '#3b3f45';

/** Shop awnings along a modern building's street front: one per shop (one to three), each its own. */
export function awnings(r: Rect, front: number, rng: Rng, levels: TrimLevels, roofs?: Roofs): void {
  const { span, place } = frontage(r, front, levels.near);
  const distant = frontage(r, front, levels.far, roofs).place;
  const shops = span > 20 ? rng.int(2, 3) : span > 11 ? rng.int(1, 2) : 1;
  const gap = 0.9, usable = span * 0.9;
  const each = (usable - gap * (shops - 1)) / shops;
  for (let k = 0; k < shops; k++) {
    const s = -usable / 2 + each / 2 + k * (each + gap);
    const kind = rng.next();
    if (kind < 0.2) glassCanopy(place, distant, s, each, rng);
    else canvas(place, distant, s, each, rng, kind < 0.65);
  }
}

type Place = ReturnType<typeof frontage>['place'];

/** A canvas awning: two slats stepping down as it slopes out, striped or plain with a trim edge,
 *  a valance hanging at the front, a cheek at each end, arms underneath. */
function canvas(place: Place, distant: Place, s: number, w: number, rng: Rng, striped: boolean): void {
  const depth = rng.range(1.3, 1.9), top = 3.25, drop = 0.18;
  const main = rng.pick(CANVAS), second = striped ? TRIM : shade(main, 0.82);
  const slats = 2, slat = depth / slats;
  // The two slats and the hanging edge keep the outline from down the road.
  const tint = striped ? new Color(main).lerp(new Color(second), 0.5).getStyle() : main;
  for (let i = 0; i < slats; i++) distant('box', s, slat * (i + 0.5), top - drop * (i + 1), w, 0.07, slat + 0.02, tint);
  distant('box', s, depth + 0.01, top - drop * slats - 0.28, w, 0.28, 0.03, striped ? main : TRIM);
  // Stripes run out from the wall; plain canvas gets one strip in a darker fold either side.
  const stripe = striped ? 0.42 : w;
  const n = Math.max(1, Math.round(w / stripe)), sw = w / n;
  for (let i = 0; i < slats; i++) {
    const y = top - drop * (i + 1), o = slat * (i + 0.5);
    for (let j = 0; j < n; j++) {
      const c = striped ? (j % 2 ? second : main) : main;
      place('box', s - w / 2 + sw * (j + 0.5), o, y, sw + 0.002, 0.07, slat + 0.02, i ? c : shade(c, 1.06));
    }
  }
  // The valance: a hanging front edge (in trim on plain canvas), scalloped in short and long tabs.
  const edge = striped ? main : TRIM, tab = 0.3;
  for (let x = -w / 2 + tab / 2; x < w / 2; x += tab) {
    const long = Math.round((x + w / 2) / tab) % 2 === 0;
    place('box', s + x, depth + 0.01, top - drop * slats - (long ? 0.32 : 0.24), tab - 0.02, long ? 0.32 : 0.24, 0.03, edge);
  }
  // Cheeks at the ends, and arms out from the wall underneath.
  for (const e of [-1, 1]) place('box', s + e * (w / 2 - 0.02), depth / 2, top - drop * slats - 0.2, 0.04, 0.3, depth, shade(main, 0.7));
  const arms = Math.max(2, Math.round(w / 2.5));
  for (let a = 0; a < arms; a++) place('box', s - w / 2 + 0.2 + (a * (w - 0.4)) / (arms - 1), depth / 2, top - drop * slats - 0.08, 0.05, 0.05, depth, STEEL);
}

/** A glass canopy: a steel frame (edge beams and ribs back to the wall) under clear glass. */
function glassCanopy(place: Place, distant: Place, s: number, w: number, rng: Rng): void {
  const depth = rng.range(1.5, 2.2), y = 3.35;
  distant('glass', s, depth / 2, y + 0.06, w, 0.04, depth, '#a9c4d4');
  distant('box', s, depth, y, w, 0.12, 0.1, STEEL);
  place('glass', s, depth / 2, y + 0.06, w, 0.04, depth, '#a9c4d4');
  place('box', s, depth, y, w, 0.12, 0.1, STEEL); // front beam
  place('box', s, 0.05, y, w, 0.12, 0.1, STEEL); // wall plate
  const ribs = Math.max(2, Math.round(w / 1.2));
  for (let k = 0; k < ribs; k++) place('box', s - w / 2 + 0.05 + (k * (w - 0.1)) / (ribs - 1), depth / 2, y, 0.07, 0.1, depth, STEEL);
}

/** An older era's porch over the boardwalk: a roof of boards, a fascia, a beam along posts, and a
 *  hitching rail out front. */
export function porch(r: Rect, front: number, rng: Rng, out: DetailBatches): void {
  const { span, place } = frontage(r, front, out);
  const depth = 2.6, ph = 3.0;
  const wood = shade('#7a5a3a', rng.range(0.8, 1.05));
  // Boards running out from the wall, each a shade apart, a crack between.
  const boards = Math.max(4, Math.round(span / 0.32)), bw = span / boards;
  for (let k = 0; k < boards; k++) {
    place('box', -span / 2 + bw * (k + 0.5), depth / 2, ph, bw - 0.03, 0.1, depth, shade(wood, 0.88 + rng.next() * 0.22));
  }
  place('box', 0, depth - 0.03, ph - 0.12, span + 0.1, 0.26, 0.06, shade(wood, 0.75)); // fascia
  place('box', 0, depth - 0.15, ph - 0.24, span, 0.18, 0.16, shade(wood, 0.7)); // beam on the posts
  const n = Math.max(2, Math.round(span / 3));
  for (let k = 0; k < n; k++) place('box', -span / 2 + 0.3 + (k * (span - 0.6)) / (n - 1), depth - 0.15, 0, 0.16, ph - 0.24, 0.16, '#5a4026');
  // A hitching rail at the walk's edge, on two short posts.
  if (rng.chance(0.6)) {
    const len = Math.min(span * 0.6, 5), at = rng.range(-span / 4, span / 4);
    place('box', at, depth + 0.6, 0.95, len, 0.1, 0.1, '#6a4a2e');
    for (const e of [-1, 1]) place('box', at + e * (len / 2 - 0.1), depth + 0.6, 0, 0.12, 1.0, 0.12, '#5a4026');
  }
}
