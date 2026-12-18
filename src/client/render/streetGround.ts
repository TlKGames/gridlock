import { terrainCuts } from './terrainCuts';
import { GRID } from '../../shared/world/mountainGrades';
import { gridJunction } from '../../shared/world/roadSurface';
import { survey,onPavement } from '../../shared/world/roadSurface';
import { cutRoads,exposed } from './roadCut';
import {streetGrades} from '../../shared/world/streetGrades';
// A flat town's ground chunk at street level (shared/world/pavement.ts says how high): the land at 0
// (sidewalks, lots, parks, quays), the road a curb's height below it, and the curb the step between.
// Built as one mesh per chunk in place of a flat plane, all of it wearing the chunk's paint
// (groundPaint.ts): every block whole, its edges stepping down to the road at a curb or ramping down
// at a dropped curb (corners mitered), the rest of the chunk cut into the pieces the streets, blocks,
// quays and bridges leave, each at its height, and a face wherever two meet at different heights (a
// bridge's ramp up across the quay; anything the curbs leave open). People, cars and street things
// stand on it: the client's groundAt is streetLift.
import * as THREE from 'three';
import type { CityMap } from '../../shared/world/city';
import { SIDEWALK_W } from '../../shared/world/cityTypes';
import { BATTER, blockLift, DROP, edgeUp, KERB_H, pavementEdges, RAMP, raisedPavements, roadAt, roadZ } from '../../shared/world/pavement';

/** Where a curb's face takes its color from: just inside the edge, on the painted curb stone. */
const FACE_UV_DEPTH = 0.08;

/** A point of the ground: map x, y; height h; and where on the paint it samples (sx, sy). */
interface V { x: number; y: number; h: number; sx: number; sy: number }
const at = (x: number, y: number, h: number, sx = x, sy = y): V => ({ x, y, h, sx, sy });

/** This chunk's ground (centered on the chunk), or null for a town without curbs (a flat plane). */
export function streetGround(map: CityMap, X0: number, Y0: number, size: number): THREE.BufferGeometry | null {
  if (!raisedPavements(map)) return null;
  const X1 = X0 + size, Y1 = Y0 + size, cx = X0 + size / 2, cy = Y0 + size / 2;
  const surface:number[]=[];
  let surveyOffset: number[] | undefined;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [];
  const city = map.city, r = map.river;
  const grades=streetGrades(map), {xs:xc,ys:yc}=grades.cuts(X0,Y0,size);
  const mountain=grades.district?.mountains;
  const cuts:[keyof Pick<V,'x'|'y'>,number][]=[];
  for(const x of xc)cuts.push(['x',x]);
  for(const y of yc)cuts.push(['y',y]);
  const hint = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();

  // The pieces: the chunk cut at every street's, block's, quay's and bridge's edges.
  const xs = new Set([X0, X1]), ys = new Set([Y0, Y1]);
  const cut = (x0: number, y0: number, x1: number, y1: number) => {
    if(x1<X0||y1<Y0||x0>X1||y0>Y1)return;
    for (const x of [x0, x1]) if (x > X0 && x < X1) xs.add(x);
    for (const y of [y0, y1]) if (y > Y0 && y < Y1) ys.add(y);
  };
  for (const s of city.segs) {
    if(s.ux!==undefined)continue;
    const hw = s.width / 2, v = s.axis === 'v';
    cut(Math.min(s.x0, s.x1) - (v ? hw : 0), Math.min(s.y0, s.y1) - (v ? 0 : hw), Math.max(s.x0, s.x1) + (v ? hw : 0), Math.max(s.y0, s.y1) + (v ? 0 : hw));
  }
  for (const n of city.nodes) if(gridJunction(city,n))cut(n.x - n.wv / 2, n.y - n.wh / 2, n.x + n.wv / 2, n.y + n.wh / 2);
  for (const b of city.blocks) cut(b.rect.x0, b.rect.y0, b.rect.x1, b.rect.y1);
  for (const w of map.shore.walks) cut(w.x0, w.y0, w.x1, w.y1);
  for (const b of city.bridges) cut(b.x0, b.y0, b.x1, b.y1);
  if (r) cut(X0, r.y0 - SIDEWALK_W, X0, r.y1 + SIDEWALK_W);
  const gx = [...xs].sort((a, b) => a - b), gy = [...ys].sort((a, b) => a - b);

  // What each piece is, and the height of its ground at a point of it (a block's own: blockLift).
  type Kind = 'block' | 'road' | 'land';
  const kindAt = (x: number, y: number): Kind => (map.blockAt(x, y) ? 'block' : roadAt(map, x, y) ? 'road' : 'land');
  // Under a bridge's deck (render/water.ts draws it) the ground stays down out of sight.
  const deck = (y: number) => !!r && y > r.y0 + 1e-6 && y < r.y1 - 1e-6;
  const zOf = (k: Kind, x: number, y: number, mx: number, my: number): number =>
    k === 'land' ? 0 : k === 'road' ? (deck(my) ? 0 : roadZ(map, x, y)) : blockLift(map, map.blockAt(mx, my)!, x, y);

  const patches=city.geography?.valley?survey(city).nearby(X0,Y0,X1,Y1):[];
  const kinds: Kind[] = [];
  for (let j = 0; j + 1 < gy.length; j++) for (let i = 0; i + 1 < gx.length; i++) {
    const mx = (gx[i] + gx[i + 1]) / 2, my = (gy[j] + gy[j + 1]) / 2, k = kindAt(mx, my);
    kinds.push(k);
    if (k === 'block') continue; // drawn whole, below
    const z = (x: number, y: number) => zOf(k, x, y, mx, my);
    hint.set(0, 1, 0);
    if(k==='land'&&patches.length){
      const x0=gx[i],x1=gx[i+1],y0=gy[j],y1=gy[j+1];
      const land=cutRoads([{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}],patches,
        points=>poly(points.map(q=>at(q.x,q.y,-KERB_H))));
      for(const points of land){
        hint.set(0,1,0);
        poly(points.map(q=>at(q.x,q.y,0)));
        let a=points[points.length-1];
        for(const b of points){
          const len=Math.hypot(b.x-a.x,b.y-a.y);
          if(len>.0001){
            const dx=(b.y-a.y)/len,dy=(a.x-b.x)/len;
            const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
            if(onPavement(city,x+.001*dx,y+.001*dy)&&!onPavement(city,x-.001*dx,y-.001*dy))
              face(at(a.x,a.y,0),at(b.x,b.y,0),[0,0],[-KERB_H,-KERB_H],dx,dy,true);
          }
          a=b;
        }
      }
      continue;
    }
    poly([at(gx[i], gy[j], z(gx[i], gy[j])), at(gx[i + 1], gy[j], z(gx[i + 1], gy[j])), at(gx[i + 1], gy[j + 1], z(gx[i + 1], gy[j + 1])), at(gx[i], gy[j + 1], z(gx[i], gy[j + 1]))]);
  }
  // Inside the tile, join pieces at different heights. The outer edge is closed in poly(),
  // including when the adjacent tile is still the flat city map.
  const nx = gx.length - 1, ny = gy.length - 1, E = 1e-4;
  const side = (i: number, j: number, x: number, y: number, px: number, py: number): number => {
    return zOf(kinds[j * nx + i], x, y, px, py);
  };
  for (let j = 0; j < ny; j++) for (let i = 1; i < nx; i++) {
    const x = gx[i], y0 = gy[j], y1 = gy[j + 1], my = (y0 + y1) / 2;
    const a = [side(i - 1, j, x, y0, x - E, my), side(i - 1, j, x, y1, x - E, my)];
    const b = [side(i, j, x, y0, x + E, my), side(i, j, x, y1, x + E, my)];
    face(at(x, y0, 0), at(x, y1, 0), a, b, 1, 0);
  }
  for (let j = 1; j < ny; j++) for (let i = 0; i < nx; i++) {
    const y = gy[j], x0 = gx[i], x1 = gx[i + 1], mx = (x0 + x1) / 2;
    const a = [side(i, j - 1, x0, y, mx, y - E), side(i, j - 1, x1, y, mx, y - E)];
    const b = [side(i, j, x0, y, mx, y + E), side(i, j, x1, y, mx, y + E)];
    face(at(x0, y, 0), at(x1, y, 0), a, b, 0, 1);
  }

  // Every block over the chunk, whole: its middle flat at 0, a band DROP wide round it shaped by
  // its curbs and dropped curbs, mitered at the corners.
  for (const b of city.blocks) {
    const br = b.rect;
    if (br.x1 < X0 || br.x0 > X1 || br.y1 < Y0 || br.y0 > Y1) continue;
    hint.set(0, 1, 0);
    if(b.frontage!==undefined){
      // Detached avenue parcels stop behind the continuous sidewalk.
      poly([at(br.x0,br.y0,0),at(br.x1,br.y0,0),at(br.x1,br.y1,0),at(br.x0,br.y1,0)]);
      continue;
    }
    if (br.x1 - br.x0 > 2 * DROP && br.y1 - br.y0 > 2 * DROP) {
      poly([at(br.x0 + DROP, br.y0 + DROP, 0), at(br.x1 - DROP, br.y0 + DROP, 0), at(br.x1 - DROP, br.y1 - DROP, 0), at(br.x0 + DROP, br.y1 - DROP, 0)]);
    }
    for (const e of pavementEdges(map, b)) {
      // Where two edges' slopes meet at a corner the ground is the lower of them: rows and cuts
      // close enough to follow it.
      const ds = [0, BATTER, DROP / 4, DROP / 2, DROP], len = e.len;
      const cuts = new Set([0, len, ...ds.slice(1).flatMap((d) => [d, len - d])]);
      e.runs.forEach(([p, q], k) => { cuts.add(p); cuts.add(q); if (!e.hold[k][0]) cuts.add(p + RAMP); if (!e.hold[k][1]) cuts.add(q - RAMP); });
      for (const [p, q] of e.drops) { cuts.add(p); cuts.add(q); }
      const ss = [...cuts].filter((s) => s >= 0 && s <= len).sort((p, q) => p - q);
      const pt = (s: number, d: number): V => {
        const a = Math.min(Math.max(s, d), len - d), x = e.ox + e.ux * a + e.nx * d, y = e.oy + e.uy * a + e.ny * d;
        const sd = d === 0 ? FACE_UV_DEPTH : d;
        return at(x, y, blockLift(map, b, x, y), e.ox + e.ux * a + e.nx * sd, e.oy + e.uy * a + e.ny * sd);
      };
      hint.set(-e.nx * 0.5, 1, -e.ny * 0.5);
      for (let k = 0; k + 1 < ss.length; k++) {
        if (ss[k + 1] - ss[k] < 1e-4) continue;
        for (let p = 0; p + 1 < ds.length; p++) poly([pt(ss[k], ds[p]), pt(ss[k + 1], ds[p]), pt(ss[k + 1], ds[p + 1]), pt(ss[k], ds[p + 1])]);
      }
      // A dropped curb's open side, where the curb doesn't come down to meet it along the edge.
      for (const [p, q] of e.drops) for (const [c, toward] of [[p, 1], [q, -1]] as const) {
        if (c < DROP || c > len - DROP || e.runs.some(([u, w]) => Math.abs(u - c) < 0.06 || Math.abs(w - c) < 0.06)) continue;
        const x = e.ox + e.ux * c, y = e.oy + e.uy * c, low = (edgeUp(e, c + toward * 0.01, 0) - 1) * KERB_H;
        hint.set(e.ux * toward, 0, e.uy * toward);
        poly([at(x, y, low), at(x, y, 0), at(x + e.nx * DROP, y + e.ny * DROP, 0)]);
      }
    }
  }

  if (!pos.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  if(city.geography?.valley)geo.setAttribute('roadBed',new THREE.Int8BufferAttribute(surface,1));
  if (surveyOffset) geo.setAttribute('surveyOffset', new THREE.Float32BufferAttribute(surveyOffset, 2));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;

  /** The face along P0-P1 between side A's heights `a` and side B's `b` (at P0, P1); (dx, dy) points
   *  from A to B. Split where the two cross. */
  function face(p0: V, p1: V, a: number[], b: number[], dx: number, dy: number, formed=false): void {
    const d0 = a[0] - b[0], d1 = a[1] - b[1];
    if (Math.abs(d0) < 1e-4 && Math.abs(d1) < 1e-4) return;
    const parts: [number, number][] = d0 * d1 < 0 ? [[0, d0 / (d0 - d1)], [d0 / (d0 - d1), 1]] : [[0, 1]];
    const visible=patches.length&&!formed?exposed(p0,p1,patches):[[0,1]];
    for(const [l,h] of visible)for(const [u,v] of parts){
      const t0=Math.max(l,u),t1=Math.min(h,v);
      if(t1-t0<1e-7)continue;
      const tm = (t0 + t1) / 2, aHigh = a[0] + (a[1] - a[0]) * tm > b[0] + (b[1] - b[0]) * tm;
      const lerp = (v: number[], t: number) => v[0] + (v[1] - v[0]) * t;
      const P = (t: number) => ({ x: p0.x + (p1.x - p0.x) * t, y: p0.y + (p1.y - p0.y) * t });
      // Paint from just inside the higher side; facing the lower.
      const s = aHigh ? -FACE_UV_DEPTH : FACE_UV_DEPTH;
      hint.set(aHigh ? dx : -dx, 0, aHigh ? dy : -dy);
      const q0 = P(t0), q1 = P(t1), sx0 = q0.x + dx * s, sy0 = q0.y + dy * s, sx1 = q1.x + dx * s, sy1 = q1.y + dy * s;
      const hi0 = Math.max(lerp(a, t0), lerp(b, t0)), lo0 = Math.min(lerp(a, t0), lerp(b, t0));
      const hi1 = Math.max(lerp(a, t1), lerp(b, t1)), lo1 = Math.min(lerp(a, t1), lerp(b, t1));
      poly([at(q0.x, q0.y, lo0, sx0, sy0), at(q1.x, q1.y, lo1, sx1, sy1), at(q1.x, q1.y, hi1, sx1, sy1), at(q0.x, q0.y, hi0, sx0, sy0)]);
    }
  }

  /** A flat polygon, cut to the chunk and laid as triangles facing along `hint`. */
  function poly(vs: V[]): void {
    for (const [k, lim, keep] of [['x', X0, 1], ['x', X1, -1], ['y', Y0, 1], ['y', Y1, -1]] as const) {
      const out: V[] = [];
      for (let i = 0; i < vs.length; i++) {
        const p = vs[i], q = vs[(i + 1) % vs.length];
        const pin = (p[k] - lim) * keep >= -1e-9, qin = (q[k] - lim) * keep >= -1e-9;
        if (pin) out.push(p);
        if (pin !== qin) {
          const t = (lim - p[k]) / (q[k] - p[k]);
          out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, h: p.h + (q.h - p.h) * t, sx: p.sx + (q.sx - p.sx) * t, sy: p.sy + (q.sy - p.sy) * t });
        }
      }
      vs = out;
      if (vs.length < 3) return;
    }
    if(mountain && cuts.length)terrainCuts(vs,interpolate,emit);
    else if(cuts.length)split(vs,0);
    else emit(vs);
  }

  // Keep paint coordinates and curb heights on both halves. A long road
  // polygon can otherwise span a whole crest without a vertex on it.
  function interpolate(p:V,q:V,t:number){
    return at(p.x+t*(q.x-p.x),p.y+t*(q.y-p.y),p.h+t*(q.h-p.h),p.sx+t*(q.sx-p.sx),p.sy+t*(q.sy-p.sy));
  }
  function split(vs:V[],start:number):void {
    for(let j=start;j<cuts.length;j++){
      const [k,lim]=cuts[j];
      if(!vs.some(p=>p[k]<lim-1e-7)||!vs.some(p=>p[k]>lim+1e-7))continue;
      const a:V[]=[],b:V[]=[];
      for(let i=0;i<vs.length;i++){
        const p=vs[i],q=vs[(i+1)%vs.length];
        if(p[k]<=lim)a.push(p);
        if(p[k]>=lim)b.push(p);
        if((p[k]-lim)*(q[k]-lim)<0){
          const t=(lim-p[k])/(q[k]-p[k]);
          const m=interpolate(p,q,t);
          a.push(m);b.push(m);
        }
      }
      split(a,j+1);split(b,j+1);return;
    }
    emit(vs);
  }
  function emit(vs:V[]){
    // Miter the sloping sidewalk corners along their ridge. A fan across
    // the other diagonal would cut through it at two of the four corners.
    if(!mountain&&cuts.length&&vs.length===4&&hint.y>0){
      const gap=(i:number)=>{
        const a=vs[i],b=vs[i+2];
        return Math.abs(grades.survey((a.x+b.x)/2,(a.y+b.y)/2)-
          (grades.survey(a.x,a.y)+grades.survey(b.x,b.y))/2);
      };
      if(gap(0)>gap(1)+1e-6)vs.push(vs.shift()!);
    }
    for (let i = 1; i + 1 < vs.length; i++) tri(vs[0], vs[i], vs[i + 1]);
    // Close the exposed side of a raised tile where the next tile is still flat. Use the
    // clipped surface edge, including dropped curbs and ramps, so nothing rises above the paint.
    if (hint.y <= 0) return;
    // A polygon just touching this tile clips to a line. Its neighbor owns that edge.
    if (vs.every(p => p.x === vs[0].x) || vs.every(p => p.y === vs[0].y)) return;
    const hx = hint.x, hy = hint.y, hz = hint.z;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length];
      if (Math.max(a.h, b.h) <= -KERB_H) continue;
      if (a.x === X0 && b.x === X0) hint.set(-1, 0, 0);
      else if (a.x === X1 && b.x === X1) hint.set(1, 0, 0);
      else if (a.y === Y0 && b.y === Y0) hint.set(0, 0, -1);
      else if (a.y === Y1 && b.y === Y1) hint.set(0, 0, 1);
      else continue;
      const lowA = { ...a, h: -KERB_H }, lowB = { ...b, h: -KERB_H };
      tri(a, b, lowB); tri(a, lowB, lowA);
    }
    hint.set(hx, hy, hz);
  }

  function tri(a: V, b: V, c: V): void {
    const h=(p:V)=>p.h+grades.survey(p.x,p.y);
    e1.set(b.x - a.x, h(b) - h(a), b.y - a.y);
    e2.set(c.x - a.x, h(c) - h(a), c.y - a.y);
    e1.cross(e2);
    // Diagonals close to a junction can leave a valid sub-millimetre sliver.
    if (e1.lengthSq() < 1e-20) return;
    if (e1.dot(hint) < 0) { e1.negate(); [b, c] = [c, b]; }
    e1.normalize();
    if(city.geography?.valley){
      const bed=hint.y>0&&Math.max(a.h,b.h,c.h)<=-KERB_H+1e-6?1:-1;
      surface.push(bed,bed,bed);
    }
    for (const p of [a, b, c]) {
      const shifted=grades.district?.transform(p.x,p.y);
      // Atlas paint follows the survey before bending. Curb UVs include a separate texel inset.
      const dx = (shifted?.x ?? p.x) - p.x, dy = (shifted?.y ?? p.y) - p.y;
      if (!surveyOffset && (dx || dy)) surveyOffset = new Array(pos.length / 3 * 2).fill(0);
      surveyOffset?.push(dx, dy);
      pos.push((shifted?.x??p.x) - cx, h(p), (shifted?.y??p.y) - cy);
      if(mountain && hint.y>0 && a.h===b.h && b.h===c.h){
        // Smooth light across chunk seams. Leave curb faces and ramps crisp.
        const dx=mountain.height(p.x-GRID,p.y)-mountain.height(p.x+GRID,p.y);
        const dz=mountain.height(p.x,p.y-GRID)-mountain.height(p.x,p.y+GRID);
        const k=1/Math.sqrt(dx*dx+dz*dz+4*GRID*GRID);
        nrm.push(dx*k,2*GRID*k,dz*k);
      }else nrm.push(e1.x, e1.y, e1.z);
      // The paint sample, kept on this chunk's texture.
      uv.push(Math.min(1, Math.max(0, (p.sx - X0) / size)), 1 - Math.min(1, Math.max(0, (p.sy - Y0) / size)));
    }
  }
}
