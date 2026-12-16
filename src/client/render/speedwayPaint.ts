// A racing circuit's paving on the ground canvas and the big map (groundPaint.ts, hud/mapArt.ts call
// this; the layout: shared/world/circuit.ts): the road courses, then the oval over them with its
// apron and the yellow line along its inside, white edge lines, pit road with its lanes in and out,
// the paddock behind the pit garages, the spectators' lot behind the grandstands, the checkered
// start/finish line and the name in the infield grass. The banked turns are built up over this
// (render/speedwayView.ts).
import type { PaintContext } from './paintCanvas';
import type { City } from '../../shared/world/cityTypes';
import { type CircuitSite, circuitSpec, toWorld } from '../../shared/world/circuit';
import type { Pt } from '../../shared/world/circuitTrack';

type InView = (x0: number, y0: number, x1: number, y1: number) => boolean;

export function paintSpeedways(ctx: PaintContext, city: City, inView: InView): void {
  for (const site of city.circuits ?? []) {
    const o = circuitSpec(site).oval, hu = o.straight / 2 + o.radius + 140, hw = o.radius + 180;
    if (inView(site.cx - hu, site.cy - hw, site.cx + hu, site.cy + hw)) paintSite(ctx, city, site);
  }
}

/** A loop `off` out from a center line (in the circuit's frame), on the map. */
function offset(site: CircuitSite, pts: Pt[], off: number): Pt[] {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], du = b[0] - a[0], dw = b[1] - a[1], l = Math.hypot(du, dw) || 1;
    // Out from a counterclockwise loop: the way along, turned clockwise.
    return toWorld(site, p[0] + (dw / l) * off, p[1] - (du / l) * off);
  });
}

function paintSite(ctx: PaintContext, city: City, site: CircuitSite): void {
  const spec = circuitSpec(site), o = spec.oval, c = spec.colors;
  const quad = (u0: number, u1: number, w0: number, w1: number, color: string) => {
    const a = toWorld(site, u0, w0), b = toWorld(site, u1, w1);
    ctx.fillStyle = color;
    ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
  };
  const stroke = (pts: Pt[], width: number, color: string, dash?: number[]) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.lineJoin = 'round';
    ctx.setLineDash(dash ?? []);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  const inner = o.radius - o.width / 2, p = spec.pit, pit0 = inner - p.offset - p.width, pit1 = inner - p.offset;
  // Grass over the whole site but the race office's lot (its front and parking are painted already).
  const lots = city.blocks[city.lots[site.lot].block].lots.map((i) => city.lots[i].rect), own = city.lots[site.lot].rect;
  const x0 = Math.min(...lots.map((r) => r.x0)), y0 = Math.min(...lots.map((r) => r.y0)), x1 = Math.max(...lots.map((r) => r.x1)), y1 = Math.max(...lots.map((r) => r.y1));
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
  ctx.rect(own.x0, own.y0, own.x1 - own.x0, own.y1 - own.y0);
  ctx.fillStyle = c.infield;
  ctx.fill('evenodd');
  // The paddock behind the pit garages, and the spectators' lot behind the grandstands, striped.
  quad(-p.run, p.run, pit0 - 44, pit0, c.paddock);
  const lot0 = o.radius + o.width / 2 + spec.wall.gap + 4;
  quad(-p.run - 20, p.run + 20, lot0, lot0 + 130, c.paddock);
  ctx.fillStyle = 'rgba(242,242,238,0.55)';
  for (let u = -p.run - 16; u < p.run + 16; u += 3) { const a = toWorld(site, u, lot0 + 80); const b = toWorld(site, u + 0.15, lot0 + 120); ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])); }
  // The road courses, then the oval over them.
  const [ovalLine, ...roads] = site.courses;
  for (const r of roads) stroke(r.pts.map(([u, w]) => toWorld(site, u, w)), r.width + 2, c.apron);
  for (const r of roads) stroke(r.pts.map(([u, w]) => toWorld(site, u, w)), r.width, c.asphalt);
  for (const r of roads) for (const s of [-1, 1]) stroke(offset(site, r.pts, (s * r.width) / 2 - s * 0.4), 0.3, c.lines);
  stroke(offset(site, ovalLine.pts, -o.width / 2 - 4), 9, c.apron);
  stroke(ovalLine.pts.map(([u, w]) => toWorld(site, u, w)), o.width + 1, c.asphalt);
  stroke(offset(site, ovalLine.pts, o.width / 2 - 0.5), 0.35, c.lines);
  stroke(offset(site, ovalLine.pts, -o.width / 2 + 0.3), 0.5, '#e2b93b');
  // Pit road: its lane, and the lanes in (off turn 4) and out (into turn 1); a dashed line down it.
  quad(-p.run, p.run, pit0, pit1, c.asphalt);
  ctx.fillStyle = c.asphalt;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    for (const [u, w] of [[s * p.run, pit0], [s * p.run, pit1], [s * (p.run + 40), inner + 1], [s * (p.run + 40), inner - 6]] as Pt[]) {
      const [x, y] = toWorld(site, u, w);
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = c.lines;
  for (let u = -p.run + 4; u < p.run - 4; u += 6) quad(u, u + 3, pit0 + p.width / 2 - 0.12, pit0 + p.width / 2 + 0.12, c.lines);
  // Mark the tuning bays on the garage side, leaving the through lane clear.
  if (p.boxes) {
    const [start, end] = p.boxes;
    quad(start, end, pit0, pit0 + 0.3, '#ffb541');
    const bays = Math.max(1, Math.round((end - start) / 10));
    for (let i = 0; i <= bays; i++) {
      const u = start + (end - start) * i / bays;
      quad(u - 0.12, u + 0.12, pit0, pit0 + p.width / 2 - 0.6, '#ffb541');
    }
  }
  // The start/finish line: checkered, two squares deep, across the front stretch.
  for (let k = 0; k * 1 < o.width; k++) for (const j of [0, 1]) {
    quad(-1 + j, j, inner + k, inner + k + 1, (k + j) % 2 ? '#111' : '#f4f4f0');
  }
  // The name in the infield grass, read from the grandstands.
  const [nx, ny] = toWorld(site, 0, -o.radius / 2 + 10);
  ctx.save();
  ctx.translate(nx, ny);
  if (site.flip < 0) ctx.rotate(Math.PI);
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(242,242,238,0.75)';
  ctx.fillText(c.name, 0, 0);
  ctx.restore();
}
