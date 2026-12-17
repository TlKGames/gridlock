// MUDLINE's stadium truck as arcade sprites (the mudline repo, src/render/sprites.ts, retro style): the
// truck is a stack of slices, each a few colored rectangles, rotated and drawn one pixel higher than
// the last, baked from 32 angles into a sheet per paint, with an outline and a soft shadow.

type RGB = [number, number, number];
type Token = 'body' | 'tyre' | 'tread' | 'chassis' | 'glass' | 'bed';
/** x0, y0, x1, y1 in truck space (x forward), color, brightness. */
type Rect = [number, number, number, number, Token, number?];

/** The four arcade paints: the player, then the computer drivers. */
export const PAINTS: { rgb: RGB; css: string }[] = [
  { rgb: [222, 48, 44], css: '#de302c' }, { rgb: [52, 104, 232], css: '#3468e8' },
  { rgb: [244, 204, 48], css: '#f4cc30' }, { rgb: [66, 196, 84], css: '#42c454' },
  { rgb: [240, 128, 36], css: '#f08024' }, { rgb: [160, 76, 220], css: '#a04cdc' },
];

const FIXED: Record<Exclude<Token, 'body'>, RGB> = { tyre: [26, 26, 30], tread: [66, 66, 74], chassis: [44, 40, 44], glass: [36, 52, 92], bed: [58, 50, 50] };
const wheels = (x0: number, x1: number, y0: number, y1: number, t: Token): Rect[] =>
  [[-x1, -y1, -x0, -y0, t], [x0, -y1, x1, -y0, t], [-x1, y0, -x0, y1, t], [x0, y0, x1, y1, t]];

const LAYERS: Rect[][] = [
  wheels(2.5, 6.5, 3.2, 5.6, 'tyre'),
  wheels(2.5, 6.5, 3.2, 5.6, 'tyre'),
  [...wheels(2.5, 6.5, 3.2, 5.6, 'tread'), [-6.5, -3, 6.5, 3, 'chassis']],
  [[-7, -3.5, 7, 3.5, 'body', 0.55]],
  [[-7, -3.5, 7, 3.5, 'body', 0.78]],
  [[-7, -3.5, 7, 3.5, 'body'], [-6, -2.5, -1.5, 2.5, 'bed'], [3.5, -3, 7, 3, 'body', 1.18]],
  [[-1, -3, 3.5, 3, 'glass']],
  [[-1, -3, 3.5, 3, 'body', 1.25], [0.5, -2, 2.5, 2, 'body', 1.05]],
];
const FRAME = 32, CX = 16, CY = 19, ANGLES = 32;

const color = (tok: Token, body: RGB, shade = 1): RGB => {
  const b = tok === 'body' ? body : FIXED[tok];
  return [Math.min(255, b[0] * shade), Math.min(255, b[1] * shade), Math.min(255, b[2] * shade)];
};

function raster(layers: Rect[][], body: RGB, flat: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = FRAME * ANGLES; cv.height = FRAME;
  const ctx = cv.getContext('2d')!, img = ctx.createImageData(cv.width, cv.height), d = img.data, W = cv.width;
  for (let a = 0; a < ANGLES; a++) {
    const ang = (a / ANGLES) * Math.PI * 2, cs = Math.cos(ang), sn = Math.sin(ang), ox = a * FRAME;
    for (let z = 0; z < layers.length; z++) {
      for (const r of layers[z]) {
        const col = flat ? [0, 0, 0] : color(r[4], body, r[5] ?? 1);
        const reach = Math.hypot(Math.max(Math.abs(r[0]), Math.abs(r[2])), Math.max(Math.abs(r[1]), Math.abs(r[3]))) + 1;
        const y0 = Math.max(0, Math.floor(CY - z - reach)), y1 = Math.min(FRAME - 1, Math.ceil(CY - z + reach));
        const x0 = Math.max(0, Math.floor(CX - reach)), x1 = Math.min(FRAME - 1, Math.ceil(CX + reach));
        for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
          const dx = px + 0.5 - CX, dy = py + 0.5 - (CY - z), lx = dx * cs + dy * sn, ly = -dx * sn + dy * cs;
          if (lx < r[0] || lx >= r[2] || ly < r[1] || ly >= r[3]) continue;
          const o = (py * W + ox + px) * 4;
          d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = flat ? 90 : 255;
        }
      }
      if (flat) break;
    }
    if (flat) continue;
    // A dark outline round the whole truck.
    const edge: number[] = [];
    for (let py = 0; py < FRAME; py++) for (let px = 0; px < FRAME; px++) {
      const o = (py * W + ox + px) * 4;
      if (d[o + 3]) continue;
      if ((px > 0 && d[o - 1]) || (px < FRAME - 1 && d[o + 7]) || (py > 0 && d[o - W * 4 + 3]) || (py < FRAME - 1 && d[o + W * 4 + 3])) edge.push(o);
    }
    for (const o of edge) { d[o] = 16; d[o + 1] = 12; d[o + 2] = 16; d[o + 3] = 255; }
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

const sheets = new Map<number, { sheet: HTMLCanvasElement; shadow: HTMLCanvasElement }>();
function sheetFor(paint: number, ride: number): { sheet: HTMLCanvasElement; shadow: HTMLCanvasElement } {
  const key = paint + ride * PAINTS.length;
  let s = sheets.get(key);
  if (s) return s;
  const layers = LAYERS.slice();
  if (ride === 1) {
    layers.splice(3, 3, [[-6, -2.4, 6, 2.4, 'body']], [[-5, -2, 5, 2, 'body', 1.3]]);
    layers[layers.length - 1] = [[-2, -2, 2, 2, 'chassis'], [-6, -4, -4, 4, 'body']];
  } else if (ride === 2) {
    layers.push([[-6, -3.5, 3, 3.5, 'body', 1.15], [-4, -3, -3, 3, 'tread'], [-1, -3, 0, 3, 'tread']]);
  }
  sheets.set(key, (s = { sheet: raster(layers, PAINTS[paint % PAINTS.length].rgb, false), shadow: raster([LAYERS.slice(0, 4).flat()], [0, 0, 0], true) }));
  return s;
}

/** A truck in a paint at (x, y), heading `h`, `lift` px above its shadow. */
export function drawTruck(g: CanvasRenderingContext2D, paint: number, x: number, y: number, h: number, lift: number, ride = 0): void {
  const s = sheetFor(paint, ride);
  let f = Math.round((h / (Math.PI * 2)) * ANGLES) % ANGLES;
  if (f < 0) f += ANGLES;
  g.drawImage(s.shadow, f * FRAME, 0, FRAME, FRAME, Math.round(x - CX + 1 + lift * 0.4), Math.round(y - CY + 2), FRAME, FRAME);
  g.drawImage(s.sheet, f * FRAME, 0, FRAME, FRAME, Math.round(x - CX), Math.round(y - CY - lift), FRAME, FRAME);
}
