import { gridJunction } from '../../shared/world/roadSurface';
import { STREET,ARTERIAL,surfacePaint,paintCorridors } from './roadPaint';
import { paintCanvas, type PaintCanvas, type PaintContext } from './paintCanvas';
import { paintCourt } from './courtPaint';
import { openings } from '../../shared/world/driveway';
// Paints a square chunk of the city ground (roads, markings, sidewalks, lots, water) to a canvas.
import { Rng } from '../../shared/rng';
import { ZONES } from '../../shared/packs';
import type { CityMap } from '../../shared/world/city';
import { LAND0, LAND_X1, LAND_Y1, MAP_W, type Segment } from '../../shared/world/cityTypes';
import { WORLD } from '../../shared/world/worldSpec';
import { hasWild, paintRelief } from './groundRelief';
import { boardwalk, paintLot, sidewalk } from './lotPaint';
import { paintAuthored } from './authoredPaint';
import { roadWear } from './roadWear';
import { paintNoParking } from './noParkingPaint';
import { paintGrounds } from './groundsPaint';
import { paintFarms } from './farmPaint';
import { paintAirports } from './airportPaint';
import { paintSpeedways } from './speedwayPaint';

// Keep full-detail texture uploads at 512 × 512 as the camera crosses the city.
export const CHUNK = 64;
export const GROUND_PX = 8; // full-detail pixels per meter
export const PREVIEW_PX = 4;
const ASPHALT=STREET, ASPHALT_ART=ARTERIAL;
const WATER = '#1f4250';

function roadSurface(s: Segment): string {
  return s.trail || !WORLD.modern ? TRAIL() : s.lanes > 1 ? ASPHALT_ART : ASPHALT;
}

let noise: PaintCanvas | null = null;
function noisePattern(): PaintCanvas {
  if (noise) return noise;
  noise = paintCanvas();
  noise.width = noise.height = 256;
  const ctx = noise.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.createImageData(256, 256);
  const rng = new Rng(99);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 110 + rng.next() * 50;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return noise;
}

/** Paints one chunk's ground. A generator: it pauses now and then (render/ground.ts spreads a
 *  chunk's painting over frames). */
export function* paintChunk(map: CityMap, cx: number, cy: number, canvas: PaintCanvas, px = GROUND_PX): Generator<void> {
  yield* paintArea(map, canvas, cx * CHUNK, cy * CHUNK, CHUNK, CHUNK, px, false);
}

/** A single lower-resolution copy of the street artwork, ready before the city is shown.
 *  Its bounds follow the promenade exactly, leaving beaches and open water to their own meshes. */
export function* paintCityGround(map: CityMap, canvas: HTMLCanvasElement, maxSide: number): Generator<void> {
  const { lo, hiX, hiY } = map.shore;
  const w = hiX - lo, h = hiY - lo;
  // One pixel per meter, capped at 32 MiB including mipmaps on larger worlds.
  const px = Math.min(1, maxSide / Math.max(w, h), Math.sqrt(6 * 1024 * 1024 / (w * h)));
  yield* paintArea(map, canvas, lo, lo, w, h, px, true);
}

function* paintArea(map: CityMap, canvas: PaintCanvas, X0: number, Y0: number, w: number, h: number, px: number, overview: boolean): Generator<void> {
  const city = map.city;
  const cx = Math.floor(X0 / CHUNK), cy = Math.floor(Y0 / CHUNK);
  canvas.width = Math.max(1, Math.round(w * px));
  canvas.height = Math.max(1, Math.round(h * px));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const X1 = X0 + w, Y1 = Y0 + h;
  const sx = canvas.width / w, sy = canvas.height / h;
  ctx.setTransform(sx, 0, 0, sy, -X0 * sx, -Y0 * sy);
  const inView = (x0: number, y0: number, x1: number, y1: number) => x1 >= X0 && x0 <= X1 && y1 >= Y0 && y0 <= Y1;
  const rect = (x0: number, y0: number, x1: number, y1: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); };

  if (city.edge === 'sea') {
    rect(X0, Y0, X1, Y1, WATER);
    // Shoreline: a lighter shallow band, then land.
    rect(LAND0 - 3, LAND0 - 3, LAND_X1 + 3, LAND_Y1 + 3, '#2c5866');
  }
  rect(LAND0, LAND0, LAND_X1, LAND_Y1, city.geography?.valley?"#829360":WORLD.ground);
  // A hand-made map paints its own ground, water and roads at any angle (authoredPaint.ts); the
  // rest of this is the generated grid city's.
  if (city.authored) paintAuthored(ctx, map, inView, (cy * 4099 + cx) * 7907 + 11);
  else yield* paintGrid();
  function* paintGrid(): Generator<void> {
  // Open country's ground from the lie of the land (groundRelief.ts); towns and roads go over it.
  if (!overview && hasWild()) { yield* paintRelief(ctx, map, X0, Y0, CHUNK); grain(ctx, map, cx, cy); yield; }
  const r = map.river;
  if (r && inView(0, r.y0, MAP_W, r.y1)) {
    // Embankment: concrete in a modern city, a muddy bank before.
    rect(X0, r.y0 - 1.5, X1, r.y1 + 1.5, WORLD.modern ? '#8c8a82' : '#6e5a40');
    rect(X0, r.y0, X1, r.y1, WATER);
  }

  // Perpendicular joints span each path. Anchor them to the shore so adjacent chunks agree.
  for (const w of map.shore.walks) {
    if (!inView(w.x0, w.y0, w.x1, w.y1)) continue;
    rect(w.x0, w.y0, w.x1, w.y1, WORLD.modern ? '#a7a398' : '#a89575');
    if (!WORLD.modern) continue; // A dirt footpath follows the bank in open country.
    const horizontal = w.x1 - w.x0 > w.y1 - w.y0;
    const start = horizontal ? w.x0 : w.y0, end = horizontal ? w.x1 : w.y1;
    const pitch = (end - start) / Math.max(1, Math.round((end - start) / 3));
    const first = Math.max(1, Math.floor(((horizontal ? X0 : Y0) - start) / pitch));
    for (let i = first; start + i * pitch < Math.min(end - 0.01, (horizontal ? X1 : Y1) + 0.1); i++) {
      const t = start + i * pitch;
      if (horizontal) rect(t, w.y0, t + 0.08, w.y1, '#898579');
      else rect(w.x0, t, w.x1, t + 0.08, '#898579');
    }
  }
  for (const p of city.ponds) if (inView(p.x0, p.y0, p.x1, p.y1)) rect(p.x0, p.y0, p.x1, p.y1, WATER);

  // A railway's own corridor (world/corridors.ts): a paved alley under the viaduct.
  for (const [lines, v] of [[city.xs, true], [city.ys, false]] as const) {
    for (const l of lines) {
      if (!l.rail) continue;
      const r = v ? { x0: l.pos - l.width / 2, x1: l.pos + l.width / 2, y0: LAND0, y1: LAND_Y1 } : { x0: LAND0, x1: LAND_X1, y0: l.pos - l.width / 2, y1: l.pos + l.width / 2 };
      if (!inView(r.x0, r.y0, r.x1, r.y1)) continue;
      rect(r.x0, r.y0, r.x1, r.y1, WORLD.modern ? '#6f6c66' : '#6e5a40');
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      for (let a = Math.floor((v ? Math.max(r.y0, Y0) : Math.max(r.x0, X0)) / 2.4) * 2.4; a < (v ? Math.min(r.y1, Y1) : Math.min(r.x1, X1)); a += 2.4) {
        if (v) ctx.fillRect(r.x0, a, r.x1 - r.x0, 0.12); else ctx.fillRect(a, r.y0, 0.12, r.y1 - r.y0);
      }
    }
  }
  yield;
  if(city.geography?.valley)surfacePaint(ctx,city,inView,true);
  // Roads (trails: packed dirt).
  for (const s of city.segs) {
    if(s.ux!==undefined)continue;
    const hw = s.width / 2;
    const x0 = Math.min(s.x0, s.x1) - (s.axis === 'v' ? hw : 0), x1 = Math.max(s.x0, s.x1) + (s.axis === 'v' ? hw : 0);
    const y0 = Math.min(s.y0, s.y1) - (s.axis === 'h' ? hw : 0), y1 = Math.max(s.y0, s.y1) + (s.axis === 'h' ? hw : 0);
    if (!inView(x0, y0, x1, y1)) continue;
    rect(x0, y0, x1, y1, roadSurface(s));
  }
  if(city.geography?.valley)surfacePaint(ctx,city,inView,false);
  for (const n of city.nodes) if(gridJunction(city,n)){
    if (!inView(n.x - n.wv, n.y - n.wh, n.x + n.wv, n.y + n.wh)) continue;
    rect(n.x - n.wv / 2, n.y - n.wh / 2, n.x + n.wv / 2, n.y + n.wh / 2, !WORLD.modern || n.segs.every((si) => city.segs[si].trail) ? TRAIL() : city.geography?.valley&&n.segs.some(k=>city.segs[k].lanes>1)?ASPHALT_ART:ASPHALT);
  }
  if (WORLD.modern) for (const s of city.segs) {
    if (s.ux===undefined&&!s.trail) roadWear(ctx, s, inView);
    if (overview && s.id % 16 === 0) yield;
  }

  if(city.geography?.valley)paintCorridors(ctx,city,inView);
  yield;
  // Blocks and lots.
  for (const b of city.blocks) {
    const br = b.rect;
    if (!inView(br.x0, br.y0, br.x1, br.y1)) continue;
    const z = ZONES[b.zone];
    if (z.layout === 'wild' && b.reserve === undefined) continue; // painted by the lie of the land, above
    rect(br.x0, br.y0, br.x1, br.y1, z.sidewalk);
    if (WORLD.modern) sidewalk(ctx, br);
    else if (z.busy) boardwalk(ctx, br); // a town's plank walks; elsewhere bare ground

    for (const li of b.lots) paintLot(ctx, city.lots[li], z.ground);
    if (b.court) paintCourt(ctx, b.court);
    for (const li of b.lots) contactShadow(ctx, city.lots[li].building?.rect);
    if (overview) yield;
  }
  paintGrounds(ctx, city, inView);
  paintFarms(ctx, city, inView);
  paintAirports(ctx, city, inView);
  paintSpeedways(ctx, city, inView);
  // Red curbs and NO PARKING stencils (a driveway's apron, next, goes over its curb).
  if (WORLD.modern) paintNoParking(ctx, map, inView);

  if (WORLD.modern) for (const a of openings(map)) {
    if (!inView(a.x-18,a.y-18,a.x+18,a.y+18)) continue;
    ctx.save();
    ctx.transform(a.fx, a.fy, -a.fy, a.fx, a.x, a.y);
    ctx.beginPath();
    ctx.moveTo(0,a.left); ctx.lineTo(a.span,a.left-a.flare);
    ctx.lineTo(a.span,a.right+a.flare); ctx.lineTo(0,a.right); ctx.closePath();
    ctx.fillStyle = '#45484d'; // Parking lot asphalt extends to the curb, including both flares.
    ctx.fill();
    ctx.restore();
  }

  yield;
  }
  if (overview) return; // Grain is subpixel here, and the canvas ends at the shore.
  const size = canvas.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.12;
  ctx.globalCompositeOperation = 'overlay';
  const pattern = ctx.createPattern(noisePattern(), 'repeat')!;
  // The grain tile covers 64 world meters at either resolution.
  pattern.setTransform(new DOMMatrix().scale(px / 4));
  ctx.fillStyle = pattern;
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  // The ocean and beach meshes own the seaward side of the promenade at every terrain LOD.
  if (city.edge === 'sea' && !city.authored) {
    const { lo, hiX, hiY } = map.shore;
    const l = (lo - X0) * px, t = (lo - Y0) * px, r = (hiX - X0) * px, b = (hiY - Y0) * px;
    if (l > 0) ctx.clearRect(0, 0, l, size);
    if (t > 0) ctx.clearRect(0, 0, size, t);
    if (r < size) ctx.clearRect(r, 0, size - r, size);
    if (b < size) ctx.clearRect(0, b, size, size - b);
  }
}

/** Where a wall meets the ground, the sky's light can't reach: a soft dark rim round the footprint,
 *  darkest at the wall (the building stands over the inside). */
function contactShadow(ctx: PaintContext, b: { x0: number; y0: number; x1: number; y1: number } | undefined): void {
  if (!b) return;
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (const d of [0.2, 0.45, 0.75, 1.1]) ctx.fillRect(b.x0 - d, b.y0 - d, b.x1 - b.x0 + 2 * d, b.y1 - b.y0 + 2 * d);
}

/** Trails' dirt color: the open country's (the first wild zone's), else a plain dirt brown. */
let trailColor: string | null = null;
const TRAIL = (): string => (trailColor ??= ZONES.find((z) => z.wild)?.wild?.trail ?? '#8a7356');

/** Open country's fine grain over its ground (groundRelief.ts paints the ground itself): pebbles,
 *  dry tufts and scuffed dirt, small and round, wherever the country is open (trails go over it).
 *  Per chunk from its own seed. The brush is 3D (brush.ts). */
function grain(ctx: PaintContext, map: CityMap, cx: number, cy: number): void {
  const rng = new Rng((cy * 4099 + cx) * 7907 + 3);
  const X0 = cx * CHUNK, Y0 = cy * CHUNK;
  for (let k = 0; k < (CHUNK * CHUNK) / 10; k++) {
    const x = X0 + rng.next() * CHUNK, y = Y0 + rng.next() * CHUNK, t = rng.next(), r = rng.range(0.06, 0.22);
    const z = map.zoneAt(x, y);
    if (z < 0 || ZONES[z].layout !== 'wild') continue;
    ctx.fillStyle = t < 0.45 ? 'rgba(60,45,30,0.22)' : t < 0.8 ? 'rgba(255,240,210,0.16)' : 'rgba(80,90,50,0.25)';
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
}
