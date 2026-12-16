import { paintCanvas, type PaintCanvas, type PaintContext } from './paintCanvas';
// No parking, marked the way a real city marks it and drawn so the camera overhead can read it.
// The spans are shared/world/driveway.ts paintedCurbs, the same as the red gutter stripe
// (roadMarkings.ts): the no-parking zones the parking AI and tow trucks go by, broken where a
// driveway opens (still no parking there). The curb stone along each span is painted red, worn
// where tires have scraped it, and a mid-block span long enough to hold it has NO PARKING stenciled in
// its parking lane. Corners keep only the red curb: the junction already says why.
// Painted into the ground chunks (groundPaint.ts), so a span's paint is the same in every chunk it crosses.
import { Rng } from '../../shared/rng';
import type { CityMap } from '../../shared/world/city';
import { LANE_W } from '../../shared/world/cityTypes';
import { paintedCurbs } from '../../shared/world/driveway';

const KERB_RED = '#b8382f';
/** How deep the painted curb stone is (m), from the road's edge in over the sidewalk. */
const KERB = 0.32;
const STENCIL = 'rgba(232,229,220,0.88)';
/** The stencil's length and letter height (m), and how far a span must run past a junction to get one. */
const TEXT_LEN = 5.4, TEXT_H = 1.05, CORNER = 10.5;
/** Canvas text is set at this many units a meter, then scaled back (tiny font sizes render badly). */
const FONT_UNIT = 32;

type InView = (x0: number, y0: number, x1: number, y1: number) => boolean;

export function paintNoParking(ctx: PaintContext, map: CityMap, inView: InView): void {
  const city = map.city;
  for (const [id, zones] of paintedCurbs(map)) {
    const s = city.segs[id], h = s.axis === 'h', hw = s.width / 2, mid = h ? s.y0 : s.x0;
    const a = city.nodes[s.a], b = city.nodes[s.b];
    const start = h ? s.x0 + a.wv / 2 : s.y0 + a.wh / 2, end = h ? s.x1 - b.wv / 2 : s.y1 - b.wh / 2;
    // A box in road terms (along the road, across from its center line) on the canvas.
    const box = (along0: number, along1: number, across0: number, across1: number): [number, number, number, number] => {
      const c0 = mid + Math.min(across0, across1), c1 = mid + Math.max(across0, across1);
      return h ? [along0, c0, along1 - along0, c1 - c0] : [c0, along0, c1 - c0, along1 - along0];
    };
    for (const z of zones) {
      const from = Math.max(start, z.from), to = Math.min(end, z.to);
      if (to - from < 0.5) continue;
      const [x, y, w, ht] = box(from, to, z.side * hw, z.side * (hw + KERB));
      if (!inView(x - 4, y - 4, x + w + 4, y + ht + 4)) continue;
      const rng = new Rng(id * 7919 + Math.round(z.from * 10) * 31 + (z.side > 0 ? 1 : 0));
      ctx.fillStyle = KERB_RED;
      ctx.fillRect(x, y, w, ht);
      // Scrapes and chips where the paint's gone back to concrete.
      ctx.fillStyle = 'rgba(168,163,152,0.55)';
      for (let k = Math.floor((to - from) / 1.6); k > 0; k--) {
        const at = rng.range(from, to), len = rng.range(0.08, 0.5), inner = rng.range(0, KERB * 0.6);
        ctx.fillRect(...box(at, Math.min(to, at + len), z.side * (hw + inner), z.side * (hw + inner + rng.range(0.04, 0.14))));
      }
      // The stencil, mid-block only, in the middle of the parking lane.
      const lo = from + (from - start < 1 ? CORNER : 1), hi = to - (end - to < 1 ? CORNER : 1);
      const lane = hw - s.lanes * LANE_W;
      if (hi - lo < TEXT_LEN || lane < 1.6) continue;
      stencil(ctx, rng, (lo + hi) / 2, mid + z.side * (hw - lane / 2), h);
    }
  }
}

/** NO PARKING along the curb, reading left to right on screen (bottom to top on a north-south road). */
function stencil(ctx: PaintContext, rng: Rng, along: number, across: number, h: boolean): void {
  const i = Math.floor(rng.next() * WORN);
  const art = worn[i] ??= wornStencil(WORN_SEED + i);
  ctx.save();
  if (h) ctx.translate(along, across); else ctx.translate(across, along);
  if (!h) ctx.rotate(-Math.PI / 2);
  ctx.drawImage(art, -TEXT_LEN / 2, -TEXT_H * PAD / 2, TEXT_LEN, TEXT_H * PAD);
  ctx.restore();
}

/** A few worn copies of the stencil, made once: the paint, with the asphalt showing through in spots. */
const WORN = 4, WORN_SEED = 4243;
/** Room round the letters, as a share of their height; how much taller than the font road letters are. */
const PAD = 1.3, STRETCH = 1.4;
const worn: PaintCanvas[] = [];
function wornStencil(seed: number): PaintCanvas {
  const c = paintCanvas();
  const wide = TEXT_LEN * FONT_UNIT, tall = TEXT_H * PAD * FONT_UNIT;
  c.width = wide; c.height = tall;
  // The CPU-painted ground can flush this stencil much later, during the grain overlay.
  const g = c.getContext('2d', { willReadFrequently: true })!, rng = new Rng(seed);
  // Capitals stand about 0.72 of the font size: set so they fill TEXT_H once stretched.
  g.font = `900 ${Math.round((TEXT_H * FONT_UNIT) / (0.72 * STRETCH))}px Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = STENCIL;
  g.save();
  g.scale(1, STRETCH);
  g.fillText('NO PARKING', wide / 2, tall / 2 / STRETCH, wide * 0.96);
  g.restore();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = 'rgba(0,0,0,0.55)';
  for (let k = 0; k < 30; k++) {
    g.beginPath();
    g.arc(rng.range(0, wide), rng.range(0, tall), rng.range(0.02, 0.06) * FONT_UNIT, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}
