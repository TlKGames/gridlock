import { survey,gridJunction } from '../../shared/world/roadSurface';
import { course,offset } from '../../shared/world/watershed';
import {reliefOf} from '../../shared/world/districtRelief';
// The city map image shared by the radar and the big map: dark land, streets drawn as streets,
// blocks in muted zone colors, buildings, and gang turf hatched in the gang's color.
import {borderArt} from './borderArt';
import { MOUTH, WATER, riverShare } from '../../shared/world/waterways';
import { FACTIONS, FIXTURES, ZONES } from '../../shared/packs';
import { fixtureRect } from '../../shared/world/fixtures';
import type { CityMap } from '../../shared/world/city';
import { MAP_H, MAP_W } from '../../shared/world/cityTypes';
import { turfDistrict, turfGang } from '../../shared/world/gangTurf';
import { drawAuthoredMap } from './mapArtAuthored';
import { paintSpeedways } from '../render/speedwayPaint';

export const MAP_COLORS = { water: '#0e2431', land: '#15181d', road: '#3a404a', arterial: '#4b525e', rock: '#3a2a22', sand: '#8a7a58',rail: '#8f96a3', station: '#d8dde6' };

/** Blends a hex color toward another (t = share of `b`). */
function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** Diagonal stripes in a color, for hatching turf. */
function hatch(ctx: CanvasRenderingContext2D, color: string, scale: number): CanvasPattern {
  const c = document.createElement('canvas');
  const n = Math.max(6, Math.round(14 * scale));
  c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.strokeStyle = color;
  g.lineWidth = Math.max(1, n * 0.18);
  g.beginPath(); g.moveTo(-1, n + 1); g.lineTo(n + 1, -1); g.stroke();
  return ctx.createPattern(c, 'repeat')!;
}

/** Bakes the map at `scale` pixels per meter. */
export function bakeCityMap(map: CityMap, scale: number): HTMLCanvasElement {
  const city = map.city;
  const c = document.createElement('canvas');
  c.width = Math.round(MAP_W * scale);
  c.height = Math.round(MAP_H * scale);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  // Past the land: sea, or (a landlocked map) the cliffs, drawn like rock.
  ctx.fillStyle = city.edge === 'sea' ? MAP_COLORS.water : MAP_COLORS.rock;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = MAP_COLORS.land;
  const { lo, hiX, hiY } = map.shore;
  ctx.fillRect(lo, lo, hiX - lo, hiY - lo);
  // A hand-made map draws its own (mapArtAuthored.ts): roads and buildings at any angle.
  if (city.authored) { drawAuthoredMap(ctx, map); ctx.restore(); return c; }
  if(city.geography?.valley){
    for(let j=0;j<map.ny;j++)for(let i=0;i<map.nx;i++){
      const k=j*map.nx+i;
      if(city.cellBlock[k]>=0)continue;
      const x=city.xs[i].pos,y=city.ys[j].pos;
      ctx.fillStyle=mix(ZONES[city.cellZone[k]].mapColor,MAP_COLORS.land,.54);
      ctx.fillRect(x,y,city.xs[i+1].pos-x+.25,city.ys[j+1].pos-y+.25);
    }
  }
  if(map.river){
    const r=map.river;
    ctx.fillStyle=WATER.river.color;
    ctx.fillRect(lo,r.y0,hiX-lo,r.y1-r.y0);
    if(city.edge==='sea')for(const x of [lo,hiX]){
      const dir=x===lo?1:-1;
      // A soft fan beyond the mouth instead of a rectangular river in the sea.
      for(let d=-MOUTH.offshore;d<MOUTH.upstream;d+=2){
        const off=Math.max(0,-d),mid=(r.y0+r.y1)/2;
        const radius=(r.y1-r.y0)/2+off*MOUTH.spread;
        const center=mid+dir*off*MOUTH.deflection;
        const grad=ctx.createLinearGradient(0,center-radius,0,center+radius);
        for(let i=0;i<=12;i++){
          const y=center+radius*(i/6-1);
          const share=riverShare(map,x+dir*d,y,d<0?'ocean':'river');
          grad.addColorStop(i/12,mix(MAP_COLORS.water,WATER.river.color,share));
        }
        ctx.fillStyle=grad;
        ctx.fillRect(x+dir*d,center-radius,dir*2,2*radius);
      }
    }
  }
  ctx.fillStyle = '#79634c';
  for (const d of map.docks) ctx.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0);
  for(const m of map.marinas){
    ctx.fillStyle='#c19d68';
    for(const d of m.decks)ctx.fillRect(d.x0,d.y0,d.x1-d.x0,d.y1-d.y0);
    const r=m.ramp;
    ctx.fillStyle='#b5bab9';
    ctx.fillRect(r.x0,r.y0,r.x1-r.x0,r.y1-r.y0);
  }
  // A harbor's wharf and piers in timber, its hardstand, slipway and breakwater in concrete.
  for (const h of city.harbours ?? []) {
    for (const d of [h.wharf, ...h.piers]) ctx.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0);
    ctx.fillStyle = '#8d8b85';
    for (const d of [h.hard, h.slip, ...h.mole]) ctx.fillRect(d.x0, d.y0, d.x1 - d.x0, d.y1 - d.y0);
    ctx.fillStyle = '#79634c';
  }
  // Tidal sand and banks are overlaid at draw time (tidalMap.ts).
  for (const b of city.blocks) {
    ctx.fillStyle = mix(ZONES[b.zone].mapColor, MAP_COLORS.land, 0.4);
    ctx.fillRect(b.rect.x0, b.rect.y0, b.rect.x1 - b.rect.x0, b.rect.y1 - b.rect.y0);
  }
  // An airport's apron and taxiways in gray, its runway darker with a white centerline.
  for (const a of city.airports ?? []) {
    const fill = (r: { x0: number; y0: number; x1: number; y1: number }) => ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
    ctx.fillStyle = '#8a8c8e'; fill(a.apron); a.taxiways.forEach(fill);
    ctx.fillStyle = '#3c3f44'; fill(a.runway);
    const [p, q] = a.ends;
    ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 3; ctx.setLineDash([24, 18]);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); ctx.setLineDash([]);
  }
  // A speedway's courses, pit road and lots, as on the ground (render/speedwayPaint.ts).
  paintSpeedways(ctx, city, () => true);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  for (const bd of city.buildings) ctx.fillRect(bd.rect.x0, bd.rect.y0, bd.rect.x1 - bd.rect.x0, bd.rect.y1 - bd.rect.y0);
  // Solid fixtures (a church, a barn) show as buildings do.
  for (const f of city.fixtures) {
    if (FIXTURES[f.spec].solid !== 'box') continue;
    const r = fixtureRect(f);
    ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  }
  // Open country: ponds and rock formations.
  ctx.fillStyle = MAP_COLORS.water;
  for(const a of city.inland??[]) {
    ctx.fillStyle=WATER[a.kind].color;
    ctx.beginPath();
    for(const p of a.outline)ctx.lineTo(p.x,p.y);
    ctx.closePath();ctx.fill();
  }
  ctx.fillStyle=WATER.pond.color;
  for (const p of city.ponds) ctx.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
  ctx.fillStyle = MAP_COLORS.rock;
  for (const o of city.obstacles) if (o.kind === 'rock') ctx.fillRect(o.rect.x0, o.rect.y0, o.rect.x1 - o.rect.x0, o.rect.y1 - o.rect.y0);
  for (const r of city.rocks) {
    if (r.r < 2) continue; // boulders are too small to map
    ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.fill();
  }
  if(city.geography?.valley){
    const line=course(city);
    ctx.save();ctx.beginPath();
    for(const p of line){const q=offset(p,p.radius);ctx.lineTo(q.x,q.y);}
    for(let i=line.length-1;i>=0;i--){const q=offset(line[i],-line[i].radius);ctx.lineTo(q.x,q.y);}
    ctx.closePath();ctx.strokeStyle='#918666';ctx.lineWidth=8;ctx.stroke();
    ctx.fillStyle=WATER.river.color;ctx.fill();ctx.restore();
  }
  // Streets on top of the land between blocks, wider and brighter for arterials.
  if(city.geography?.valley){
    ctx.fillStyle=MAP_COLORS.road;ctx.beginPath();
    for(const q of survey(city).patches){
      ctx.moveTo(q.points[0].x,q.points[0].y);
      for(let i=1;i<q.points.length;i++)ctx.lineTo(q.points[i].x,q.points[i].y);
      ctx.closePath();
    }
    ctx.fill();
    for(const n of city.nodes)if(gridJunction(city,n))ctx.fillRect(n.x-n.wv/2,n.y-n.wh/2,n.wv,n.wh);
  }
  // The major road owns the junction colour, independent of generation order.
  const priority=(s:CityMap['city']['segs'][number])=>s.highway?3:s.lanes;
  for (const s of [...city.segs].sort((a,b)=>priority(a)-priority(b))) {
    if(city.geography?.valley&&s.ux!==undefined)continue;
    ctx.fillStyle = s.highway ? '#9d7542' : s.lanes > 1 ? MAP_COLORS.arterial : MAP_COLORS.road;
    if(s.ux!==undefined){
      ctx.save();ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=s.width;ctx.lineCap='round';
      ctx.beginPath();
      const rows=survey(city).roads.get(s.id)!.rows;
      ctx.moveTo(rows[0].x,rows[0].y);
      for(let i=1;i<rows.length;i++)ctx.lineTo(rows[i].x,rows[i].y);
      ctx.stroke();ctx.restore();continue;
    }
    const half = s.width / 2;
    const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1), y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
    const bend=reliefOf(city)?.bends.get(s.id);
    if(bend){
      ctx.save();ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=s.width;
      ctx.beginPath();ctx.moveTo(x0,y0);
      bend.offsets.forEach((d,i)=>{
        const a=bend.start+i*bend.step;
        ctx.lineTo(bend.horizontal?a:bend.center+d,bend.horizontal?bend.center+d:a);
      });
      ctx.lineTo(x1,y1);ctx.stroke();ctx.restore();
    }else if (s.axis === 'h') ctx.fillRect(x0, (y0 + y1) / 2 - half, x1 - x0, half * 2);
    else ctx.fillRect((x0 + x1) / 2 - half, y0, half * 2, y1 - y0);
  }
  // The railway: a dark line with cross ties, its stations as blocks.
  const rail = city.railway;
  if (rail) {
    const P = (a: number, l: number) => (rail.axis === 'h' ? [a, rail.pos + l] : [rail.pos + l, a]) as [number, number];
    const mid = (rail.tracks[0] + rail.tracks[rail.tracks.length - 1]) / 2;
    ctx.strokeStyle = MAP_COLORS.rail; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(...P(rail.a0 - 30, mid)); ctx.lineTo(...P(rail.a1 + 30, mid)); ctx.stroke();
    ctx.lineWidth = 1.2; ctx.setLineDash([1.2, 5]);
    ctx.beginPath(); ctx.moveTo(...P(rail.a0 - 30, mid - 3)); ctx.lineTo(...P(rail.a1 + 30, mid - 3)); ctx.moveTo(...P(rail.a0 - 30, mid + 3)); ctx.lineTo(...P(rail.a1 + 30, mid + 3)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = MAP_COLORS.station;
    for (const s of rail.stations) {
      const p = P(s.a - s.half, mid - 6), q = P(s.a + s.half, mid + 6);
      ctx.fillRect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
    }
  }
  borderArt(ctx,city);
  ctx.restore();
  // Gang turf: hatched in the gang's color with a solid edge.
  const patterns = new Map(FACTIONS.filter((f) => f.gang).map((f) => [f.id, hatch(ctx, `${f.color}66`, scale)]));
  for (const b of city.blocks) {
    const gang = turfGang(city, turfDistrict(b));
    if (!gang) continue;
    const r = { x: b.rect.x0 * scale, y: b.rect.y0 * scale, w: (b.rect.x1 - b.rect.x0) * scale, h: (b.rect.y1 - b.rect.y0) * scale };
    ctx.fillStyle = patterns.get(gang)!;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = `${FACTIONS.find((f) => f.id === gang)!.color}aa`;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
  }
  return c;
}
