import { terrainCuts } from './terrainCuts';
import { corridorMarkings } from './roadPaint';
import { stopDistance,crossing,approach } from '../../shared/world/roadSurface';
import {reliefOf} from '../../shared/world/districtRelief';
import { ZONES } from '../../shared/packs';
import { paintedCurbs } from '../../shared/world/driveway';
import { heavyImpound, impound, impoundAt } from '../../shared/world/impound';
// Road paint in world meters. Each stripe is a lit quad, batched by map tile.
import * as THREE from 'three';
import type { CityMap } from '../../shared/world/city';
import { BAY_WIDTH, BAY_DEPTH, lotLayout } from '../../shared/world/parkingLayout';
import { LANE_W } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { hasStopSign } from '../../shared/world/traffic';
import { WORLD } from '../../shared/world/worldSpec';
import { tileKey } from './instancing';
import { withSnow } from './seasonLook';

const CURB_RED = '#c23e36', CURB_HALF_STRIPE = 0.12;
const WHITE = '#e8e6df', YELLOW = '#e2b93b';
const CROSSWALK = '#d1cfc9', PARKING_EDGE = '#92928e', STALL = '#a3a49d';

export function buildRoadMarkings(scene: THREE.Scene, map: CityMap, overview?: CanvasRenderingContext2D): void {
  if (!WORLD.modern) return;
  // Buried under deep snow (render/roadSnowLook.ts); light snow leaves it showing.
  const mat = withSnow(new THREE.MeshLambertMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 2);
  mat.vertexColors = true;
  const field=reliefOf(map.city);
  const tiles = new Map<number, { positions: number[]; colors: number[]; indices: number[] }>();
  const tint = new THREE.Color();
  type Point = {x:number;y:number};
  const mix=(p:Point,q:Point,t:number)=>({x:p.x+t*(q.x-p.x),y:p.y+t*(q.y-p.y)});
  function polygon(points:Point[],color:string){
    const [a,,b]=points;
    const key=tileKey((a.x+b.x)/2,(a.y+b.y)/2);
    let tile=tiles.get(key);
    if(!tile){tile={positions:[],colors:[],indices:[]};tiles.set(key,tile);}
    tint.set(color);
    const emit=(poly:Point[])=>{
      const i=tile.positions.length/3;
      for(const p of poly){
        const q=field?.transform(p.x,p.y)??p;
        tile.positions.push(q.x,groundAt(q.x,q.y)+.005,q.y);
        tile.colors.push(tint.r,tint.g,tint.b);
      }
      for(let j=2;j<poly.length;j++)tile.indices.push(i,i+j-1,i+j);
    };
    if(field?.mountains)terrainCuts(points,mix,emit);else emit(points);
  }
  const rect = (x: number, y: number, w: number, h: number, color: string): void => {
    // Mipmaps average even a subpixel stripe into the distant pavement at grazing angles.
    // Use the same rectangles as the full-size paint, before any splits to follow a ramp.
    if (overview) {
      overview.fillStyle = color;
      overview.fillRect(x, y, w, h);
    }
    if(field?.mountains){
      polygon([{x,y},{x,y:y+h},{x:x+w,y:y+h},{x:x+w,y}],color);
      return;
    }
    // Over ground that isn't level (a bridge's ramp), in short pieces that follow it.
    const z = (px: number, py: number) => groundAt(px, py);
    const zs = [z(x, y), z(x + w, y), z(x, y + h), z(x + w, y + h), z(x + w / 2, y + h / 2)];
    const bend=field?.transform(x+w/2,y+h/2)||field?.transform(x,y)||field?.transform(x+w,y+h);
    if ((bend||Math.max(...zs) - Math.min(...zs) > 0.002) && Math.max(w, h) > 0.5) {
      const n = Math.ceil(Math.max(w, h) / 0.5);
      for (let k = 0; k < n; k++) {
        if (w >= h) paint(x + (w * k) / n, y, w / n, h, color);
        else paint(x, y + (h * k) / n, w, h / n, color);
      }
    } else paint(x, y, w, h, color);
  };
  const paint = (x: number, y: number, w: number, h: number, color: string) => {
    const key = tileKey(x + w / 2, y + h / 2);
    let tile = tiles.get(key);
    if (!tile) { tile = { positions: [], colors: [], indices: [] }; tiles.set(key, tile); }
    // On the ground under each corner: the road a curb down from a parking lot's (world/pavement.ts).
    const i = tile.positions.length / 3, z = (px: number, py: number) => groundAt(px, py) + 0.005;
    for(const [px,py] of [[x,y],[x,y+h],[x+w,y+h],[x+w,y]]){
      const p=field?.transform(px,py),ax=p?.x??px,ay=p?.y??py;
      tile.positions.push(ax,z(ax,ay),ay);
    }
    tint.set(color);
    for (let v = 0; v < 4; v++) tile.colors.push(tint.r, tint.g, tint.b);
    tile.indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };

  // Match the two painted approaches to each quadrant of a junction.
  type Tip = { x: number; y: number };
  const corners = new Map<string, { h?: Tip; v?: Tip }>();
  const zones = paintedCurbs(map);
  const city = map.city;
  for (const s of city.segs) {
    if(s.ux!==undefined)continue;
    // No paint down a trail or a back alley (world/alleys.ts).
    if (s.trail || s.alley) continue;
    const a = city.nodes[s.a], b = city.nodes[s.b], horizontal = s.axis === 'h';
    const back=(n:typeof a)=>Math.max((horizontal?n.wv:n.wh)/2+.5,stopDistance(city,s,n)??0);
    const start=(horizontal?s.x0:s.y0)+back(a);
    const end=(horizontal?s.x1:s.y1)-back(b);
    if(end<=start)continue;
    // Coordinates along/across the road. Bridge decks provide their own raised paint.
    const strip = (from: number, to: number, side: number, width: number, color: string) => {
      if (to <= from) return;
      if (horizontal) rect(from, s.y0 + side, to - from, width, color);
      else rect(s.x0 + side, from, width, to - from, color);
    };
    for (const z of zones.get(s.id) ?? []) {
      const from = Math.max(start, z.from), to = Math.min(end, z.to);
      if (to <= from) continue;
      const offset = z.side * (s.width/2 - 0.15);
      strip(from, to, offset - CURB_HALF_STRIPE, 2 * CURB_HALF_STRIPE, CURB_RED);
      for (const node of [a, b]) {
        const first = node === a, direction = first ? 1 : -1;
        if (first ? from !== start : to !== end) continue;
        const key = horizontal ? [node.id, direction, z.side] : [node.id, z.side, direction];
        const id = key.join(',');
        const corner = corners.get(id) ?? {};
        const at = first ? from : to;
        corner[s.axis] = horizontal ? { x: at, y: s.y0 + offset } : { x: s.x0 + offset, y: at };
        corners.set(id, corner);
      }
    }
    // A graph node can split one continuous road even when there is no side street.
    const through = (node: typeof a) => stopDistance(city,s,node)===0 || node.segs.length === 2 && !node.lights &&
      !hasStopSign(node, s.axis) && node.segs.every(id => {
        const other = city.segs[id];
        return other.ux===undefined && other.axis === s.axis && !other.alley && !other.trail && other.lanes === s.lanes;
      });
    const paintStart = through(a) ? (horizontal ? a.x : a.y) : start;
    const paintEnd = through(b) ? (horizontal ? b.x : b.y) : end;
    const line = (off: number, width: number, color: string, dash = Infinity, gap = 0) => {
      // Anchor dashes to world distance so their phase also survives a straight join.
      const first = Number.isFinite(dash) ? Math.floor(paintStart / (dash + gap)) * (dash + gap) : paintStart;
      for (let at = first; at < paintEnd; at += dash + gap) {
        // Keep the dash phase along the segment, but leave the crossing and stop bar clear.
        const from = Math.max(at, paintStart + (a.lights ? 3 : 0));
        const stop = Math.min(paintEnd - (b.lights ? 3 : 0), at + dash), side = off - width / 2;
        if (s.bridge && map.river) {
          strip(from, Math.min(stop, map.river.y0), side, width, color);
          strip(Math.max(from, map.river.y1), stop, side, width, color);
        } else strip(from, stop, side, width, color);
      }
    };
    // Fog lines share the lane paint batch and its normal snow burial.
    if (!s.parking && !s.bridge) {
      const zone = ZONES[map.zoneAt((s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2)]?.id;
      if (zone === 'farmland' || zone === 'countryside') {
        const edge = s.width / 2 - 0.28;
        line(-edge, 0.14, WHITE);
        line(edge, 0.14, WHITE);
      }
    }
    if (s.lanes > 1) {
      line(-0.2, 0.15, YELLOW);
      line(0.2, 0.15, YELLOW);
      line(-LANE_W, 0.15, WHITE, 3, 6);
      line(LANE_W, 0.15, WHITE, 3, 6);
    } else {
      line(0, 0.15, YELLOW, 3, 4);
      if (s.parking) {
        line(-LANE_W, 0.12, PARKING_EDGE);
        line(LANE_W, 0.12, PARKING_EDGE);
      }
    }
    const lanes = s.lanes * LANE_W;
    // At a bridge the stop bar fits between the last crosswalk stripe and the deck joint.
    const barWidth = s.bridge ? 0.25 : 0.4;
    const near = s.bridge && map.river ? map.river.y0 - barWidth : start + (a.lights ? 2.6 : 0);
    const far = s.bridge && map.river ? map.river.y1 + barWidth : end - (b.lights ? 2.6 : 0);
    if (a.lights || hasStopSign(a, s.axis)) strip(near, near + barWidth, horizontal ? -0.2 - lanes : 0.2, lanes, WHITE);
    if (b.lights || hasStopSign(b, s.axis)) strip(far - barWidth, far, horizontal ? 0.2 : -0.2 - lanes, lanes, WHITE);
    for (const n of [a, b]) {
      const mixed=stopDistance(city,s,n)!==undefined;
      const base=mixed?Math.max(approach(city,s,n).trim,(horizontal?n.wv:n.wh)/2+.5):0;
      if (mixed?!crossing(s,n,base):!n.lights) continue;
      const direction = n === a ? 1 : -1;
      const edge = mixed?base+.2:(horizontal ? n.wv : n.wh) / 2 + 0.3;
      const at = (horizontal ? n.x : n.y) + direction * edge - (direction < 0 ? 2.4 : 0);
      for (let off = -s.width / 2 + 0.6; off < s.width / 2 - 0.6; off += 1.2) {
        strip(at, at + 2.4, off, 0.6, CROSSWALK);
      }
    }
  }

  for (const { h, v } of corners.values()) {
    if (!h || !v) continue;
    // The horizontal leg owns the square at the bend. Butt the vertical leg
    // against it so the quads meet without overlapping at the same depth.
    const bendX = v.x + Math.sign(v.x - h.x) * CURB_HALF_STRIPE;
    const bendY = h.y + Math.sign(v.y - h.y) * CURB_HALF_STRIPE;
    rect(Math.min(h.x, bendX), h.y - CURB_HALF_STRIPE,
      Math.abs(h.x - bendX), 2 * CURB_HALF_STRIPE, CURB_RED);
    rect(v.x - CURB_HALF_STRIPE, Math.min(v.y, bendY),
      2 * CURB_HALF_STRIPE, Math.abs(v.y - bendY), CURB_RED);
  }

  for (const lot of city.lots) {
    const aisle = lotLayout(lot);
    if (!aisle) continue;
    for (let depth = 2; depth + 1 < aisle.length; depth += 4) {
      const x = aisle.x - depth * aisle.fx, y = aisle.y - depth * aisle.fy;
      const width = aisle.fx ? 1.5 : 0.12, height = aisle.fy ? 1.5 : 0.12;
      rect(x - width / 2, y - height / 2, width, height, STALL);
    }
  }

  const painted = new Set<string>();
  for (const yard of [impound(city), heavyImpound(city)]) {
    if (!yard) continue;
    for (const bay of [...yard.longBays, {pose: yard.standby, spaces: yard.reserved},
      ...(yard.tractorStand ? [{pose:yard.tractorStand, spaces:[], length:7, width:3.5}] : [])]) {
      const {pose, spaces} = bay;
      const { x, y } = pose;
      const length = bay.length ?? spaces.length * BAY_WIDTH, cross = bay.width ?? BAY_DEPTH;
      const width = yard.fx ? length : cross;
      const height = yard.fx ? cross : length;
      const left = x - width / 2, top = y - height / 2;
      for (const edge of [left, left + width - 0.15]) rect(edge, top, 0.15, height, '#d4ad53');
      for (const edge of [top, top + height - 0.15]) rect(left, edge, width, 0.15, '#d4ad53');
    }
  }
  for (const [index, spot] of city.parking.entries()) {
    const yard = impoundAt(city, spot.lot);
    if (yard && (yard.longBays.length || !yard.bays.includes(index))) continue;
    if (spot.lot === undefined || city.lots[spot.lot].use !== 'parking') continue;
    const horizontal = Math.abs(Math.cos(spot.angle)) > 0.5;
    for (const side of [-1, 1]) {
      const x = spot.x + (horizontal ? 0 : side * BAY_WIDTH / 2);
      const y = spot.y + (horizontal ? side * BAY_WIDTH / 2 : 0);
      const key = x.toFixed(4) + ',' + y.toFixed(4) + ',' + horizontal;
      if (painted.has(key)) continue;
      painted.add(key);
      const w = horizontal ? BAY_DEPTH : 0.15, h = horizontal ? 0.15 : BAY_DEPTH;
      rect(x - w / 2, y - h / 2, w, h, STALL);
    }
  }
  if(city.geography?.valley)corridorMarkings(city,(points,color)=>{
    if(overview){
      overview.beginPath();
      overview.moveTo(points[0].x,points[0].y);
      for(const p of points)overview.lineTo(p.x,p.y);
      overview.closePath();overview.fillStyle=color;overview.fill();
    }
    polygon(points,color);
  });
  for (const tile of tiles.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(tile.positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(tile.colors, 3));
    geo.setIndex(tile.indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}
