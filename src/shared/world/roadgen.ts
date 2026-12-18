import { avenues } from './avenues';
import { inlandRoutes,reserved } from './watershed';
// Road network generation: road lines, districts per cell, merged blocks, river and bridges. The
// map's shape comes from the installed universe (worldSpec.ts). Open country (zones with layout
// 'wild') merges into big blocks between arterial lines, which run through it as trails.
import type { CityPlan } from './geography';
import { clamp, type Rect } from '../math';
import { DISTRICTS, ZONES, zoneIndex } from '../packs';
import type { Rng } from '../rng';
import { LAND0, LAND_X1, LAND_Y1, LANE_W, MAP_H, PARK_W, type RoadLine, type RoadNode, type Segment } from './cityTypes';
import { WORLD } from './worldSpec';
import { riverChannel } from './waterfront';
import { insertCorridors } from './corridors';
import { pickCampuses } from './campus';
import { pickSquares } from './squares';
import { type AirportSea, airportCells } from './airportSite';
import { insertAlleys } from './alleys';
import { pickReserves } from './reserves';

const MIN_GAP = 46;
/** A trail: one lane each way of packed dirt. */
const TRAIL_W = 2 * LANE_W + 1.2;

function makeLine(pos: number, arterial: boolean): RoadLine {
  return arterial
    ? { pos, arterial, lanes: 2, parking: false, width: 4 * LANE_W + 1.2 }
    : { pos, arterial, lanes: 1, parking: true, width: 2 * LANE_W + 2 * PARK_W + 0.4 };
}

/** Closest near the middle of the map's square part (a wider map's east only spreads out). */
function spacingAt(pos: number, rng: Rng): number {
  const t = clamp(Math.abs(pos - MAP_H / 2) / (MAP_H * 0.42), 0, 1);
  const { near, far } = WORLD.spacing;
  return (near + (far - near) * t) * rng.range(0.85, 1.18);
}

const isWild = (z: number) => z >= 0 && ZONES[z].layout === 'wild';

/** Generates road line positions along one axis, from LAND0 to `land1` (the land's far edge on it);
 *  optionally inserts a river row. */
export function genLines(rng: Rng, riverAt: number | null, land1: number, plan?: CityPlan, vertical=false): { lines: RoadLine[]; riverRow: number } {
  const pos: number[] = [LAND0 + 8];
  let riverRow = -1;
  for (;;) {
    const last = pos[pos.length - 1];
    let space = spacingAt(last, rng);
    if (plan) {
      const along = last / MAP_H;
      const factor = plan.pattern === 'Long blocks' ? (vertical ? 1.35 : .85)
        : plan.pattern === 'Ward grid' ? (Math.floor(along*5)%2 ? 1.35 : .84) : 1;
      const distance = Math.min(1, Math.abs(along - plan.core) / .42);
      space = Math.max(60, (74 + 58*distance) * plan.density * factor * ((plan.edges)?rng.range(.68,1.38):rng.range(.9,1.1)));
    }
    const next = last + space;
    if (riverAt !== null && riverRow < 0 && next >= riverAt - 40) {
      const start = Math.max(riverAt, last + MIN_GAP);
      riverRow = pos.length;
      pos.push(start, start + (plan?.riverWidth ?? WORLD.river!.width));
      continue;
    }
    if (next > land1 - 8 - MIN_GAP) break;
    pos.push(next);
  }
  pos.push(land1 - 8);
  const n = pos.length;
  const lines = pos.map((p, i) => makeLine(p, i === 0 || i === n - 1 || i % (plan?.arterialEvery ?? WORLD.arterialEvery) === 0));
  return { lines, riverRow };
}

/** A block's cells; `campus`: the run of blocks a campus service fills (world/campus.ts);
 *  `airport`: an airport's block, in this corner of the map (world/airportSite.ts); `reserve`: a plot
 *  kept for a place still to come (world/reserves.ts). */
export interface Cluster { i0: number; j0: number; i1: number; j1: number; campus?: number; airport?: AirportSea; square?: number; reserve?: number }

export interface RoadLayout {
  geography?: CityPlan;
  xs: RoadLine[];
  ys: RoadLine[];
  riverRow: number;
  cellZone: Int16Array;
  cellDistrict: Int16Array;
  clusters: Cluster[];
  cellCluster: Int32Array;
  bridgeLines: Set<number>;
}

export function genLayout(rng: Rng, geography?: CityPlan, omit:ReadonlySet<string>=new Set()): RoadLayout {
  const districts = geography?.districts ?? DISTRICTS;
  const { lines: xs } = genLines(rng, null, LAND_X1, geography, true);
  const g = genLines(rng, WORLD.river && !geography?.valley ? MAP_H * (geography?.riverAt ?? WORLD.river.at) : null, LAND_Y1, geography);
  const ys = g.lines;
  // An elevated railway's corridor through the blocks (world/corridors.ts).
  const riverRow = omit.has('rail') ? g.riverRow : insertCorridors(xs, ys, g.riverRow, geography?.railAt);
  // Paired through roads form a box junction with four transfers. Reserve
  // both alignments before merging blocks, including both river crossings.
  if (geography && !geography.valley) {
    const pair = (lines:RoadLine[], at:number) => {
      let best=Infinity, start=0;
      for(let k=2;k<lines.length-3;k++){
        if(lines[k].rail || lines[k+1].rail || (lines===ys && k+1>=riverRow))continue;
        const distance=Math.abs((lines[k].pos+lines[k+1].pos)/2-at*MAP_H);
        if(distance<best){best=distance;start=k;}
      }
      if(best<Infinity)for(const l of lines.slice(start,start+2)) Object.assign(l,makeLine(l.pos,true),{highway:true});
    };
    pair(xs,geography.highwayX);
    pair(ys,geography.highwayY);
  }
  const nx = xs.length - 1, ny = ys.length - 1;
  const cellZone = new Int16Array(nx * ny);
  const cellDistrict = new Int16Array(nx * ny);

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      if (j === riverRow) { cellZone[k] = -1; cellDistrict[k] = -1; continue; }
      const u = (xs[i].pos + xs[i + 1].pos) / 2 / MAP_H + (rng.next() - 0.5) * 0.045;
      const v = (ys[j].pos + ys[j + 1].pos) / 2 / MAP_H + (rng.next() - 0.5) * 0.045;
      let best = 0, bestD = Infinity;
      districts.forEach((d, di) => {
        // An airport's district takes its own rectangle (below), not a share of the cells.
        if (omit.has(d.zone) || ZONES[zoneIndex(d.zone)].layout === 'airport') return;
        const dx = u - d.x, dy = v - d.y;
        const dd = (dx * dx + dy * dy) / ((d.weight ?? 1) * (d.weight ?? 1));
        if (dd < bestD) { bestD = dd; best = di; }
      });
      // Keep enough contiguous quay frontage for the fish market and
      // tackle shop, including in cities with a small port district.
      const port=geography?.coast;
      const frontage=port===0?j===0:port===1?i===nx-1:port===2?j===ny-1:port===3?i===0:false;
      if (geography && (geography.edges ? frontage && Math.abs((port===0||port===2?u:v*1.5)-geography.quay)<.15
        : j===ny-1 && Math.abs(u-.66)<.145)) best=districts.findIndex(d=>d.zone==='harbour');
      cellDistrict[k] = best;
      cellZone[k] = zoneIndex(districts[best].zone);
    }
  }

  const cellCluster = new Int32Array(nx * ny).fill(-1);
  const clusters: Cluster[] = [];
  const source=geography?.valley;
  const valley=source && {...source,avenues:source.avenues.map(line=>line.slice())};
  if(valley && geography)geography={...geography,valley};
  const plot=(i:number,j:number,right=i,bottom=j)=>({x0:xs[i].pos,y0:ys[j].pos,x1:xs[right+1].pos,y1:ys[bottom+1].pos});
  const free = (i: number, j: number, z: number) =>
    i < nx && j < ny && j !== riverRow && cellCluster[j * nx + i] === -1 && cellZone[j * nx + i] === z;
  const claim = (c: Cluster) => {
    const id = clusters.push(c) - 1;
    for (let j = c.j0; j <= c.j1; j++) for (let i = c.i0; i <= c.i1; i++) cellCluster[j * nx + i] = id;
  };
  // Merging may not cut an arterial or the river banks.
  const canCutV = (i: number) => !xs[i].arterial;
  const canCutH = (j: number) => !ys[j].arterial && j !== riverRow && j !== riverRow + 1;
  // Plots kept for places still to come first, whatever their zone (world/reserves.ts).
  const reserves=()=>pickReserves(xs, ys, riverRow, (i, j) => cellCluster[j * nx + i] !== -1, (run, reserve) => claim({ ...run, reserve }), omit, !!geography, geography?.layoutSeed);
  if(!geography?.edges)reserves();
  // Then an airport: its corner of the map, one block, across arterials (world/airportSite.ts).
  districts.forEach((d, di) => {
    const z = zoneIndex(d.zone), a = ZONES[z].airport;
    if (omit.has('airport') || ZONES[z].layout !== 'airport' || !a) return;
    const site=(candidate:typeof d)=>{
      const c=airportCells(xs,ys,riverRow,candidate,a);
      if(c && valley && reserved({...valley,avenues:valley.avenues.slice(0,2)},plot(c.i0,c.j0,c.i1,c.j1)))return null;
      return c;
    };
    let c = site(d);
    if(!c && geography?.edges){
      for(const [x,y] of [[d.x,1-d.y],[1.5-d.x,d.y],[1.5-d.x,1-d.y]]){
        c=site({...d,x,y});
        if(c){d.x=x;d.y=y;break;}
      }
    }
    if (!c) return;
    for (let j = c.j0; j <= c.j1; j++) for (let i = c.i0; i <= c.i1; i++) { cellZone[j * nx + i] = z; cellDistrict[j * nx + i] = di; }
    claim({ i0: c.i0, j0: c.j0, i1: c.i1, j1: c.j1, airport: c.sea });
  });
  if(valley){
    const trunk={...valley,avenues:valley.avenues.slice(0,2)};
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      if(reserved(trunk,plot(i,j)))cellCluster[j*nx+i]=-2;
    }
    reserves();
    for(const site of clusters){
      const r=plot(site.i0,site.j0,site.i1,site.j1);
      for(const path of valley.avenues.slice(2)){
        const k=path.findIndex(p=>p.x>r.x0-35&&p.x<r.x1+35&&p.y>r.y0-35&&p.y<r.y1+35);
        if(k>=0)path.length=k;
      }
    }
    inlandRoutes(valley,geography!.layoutSeed!,clusters.map(s=>plot(s.i0,s.j0,s.i1,s.j1)));
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      if(reserved(valley,plot(i,j)))cellCluster[j*nx+i]=-2;
    }
  }
  if(geography?.edges&&!valley)reserves();
  if(geography){
    // Guarantee room for public gardens, including water and zoo sites,
    // when a small district would otherwise lose its park to the railway.
    const parks=districts.flatMap((d,id)=>d.zone==='park'?[id]:[]);
    for(const id of parks){
      const d=districts[id];
      const sites=[];
      for(let j=0;j<ny-1;j++)for(let i=0;i<nx;i++){
        const k=j*nx+i;
        if(j===riverRow || cellCluster[k]!==-1 || xs[i].rail || xs[i+1].rail ||
           xs[i+1].pos-xs[i].pos<100 || ys[j+1].pos-ys[j].pos<96)continue;
        const distance=(xs[i].pos/MAP_H-d.x)**2+(ys[j].pos/MAP_H-d.y)**2;
        if(distance<.07)sites.push({k,distance});
      }
      for(const {k} of sites.sort((a,b)=>a.distance-b.distance).slice(0,3)){
        cellDistrict[k]=id;
        cellZone[k]=zoneIndex('park');
      }
    }
  }
  // A moved airport or speedway can consume an entire district. Preserve
  // a usable parcel near its anchor before assigning the remaining blocks.
  if(geography?.edges)for(const zone of ['base','industrial']){
    if(omit.has(zone))continue;
    const id=districts.findIndex(d=>d.zone===zone),d=districts[id];
    const z=zoneIndex(zone);
    if(cellZone.some((v,k)=>v===z && cellCluster[k]===-1))continue;
    let best=-1,score=Infinity;
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      const k=j*nx+i;
      if(j===riverRow||cellCluster[k]!==-1)continue;
      if(['base','park','harbour','industrial'].includes(ZONES[cellZone[k]].id))continue;
      const cost=(xs[i].pos/MAP_H-d.x)**2+(ys[j].pos/MAP_H-d.y)**2;
      if(cost<score){best=k;score=cost;}
    }
    if(best>=0){cellZone[best]=z;cellDistrict[best]=id;}
  }
  // A campus's blocks come next (a fulfillment center needs its whole run).
  pickCampuses(xs, ys, cellZone, riverRow, free, (run, service) => claim({ ...run, campus: service }), omit, !!geography);
  // Then the town squares, a block each (world/squares.ts).
  pickSquares(xs, ys, cellZone, cellDistrict, riverRow, free, (run, square) => claim({ ...run, square }));

  // Open country: as big a rectangle of one wild zone as fits between arterials (trails).
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const z = cellZone[j * nx + i];
      if (!isWild(z) || !free(i, j, z)) continue;
      let i1 = i;
      while (free(i1 + 1, j, z) && canCutV(i1 + 1)) i1++;
      let j1 = j;
      const rowFree = (jj: number) => { for (let ii = i; ii <= i1; ii++) if (!free(ii, jj, z)) return false; return true; };
      while (canCutH(j1 + 1) && rowFree(j1 + 1)) j1++;
      claim({ i0: i, j0: j, i1, j1 });
    }
  }
  const bigLayouts = new Set(['park', 'compound']);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const z = cellZone[j * nx + i];
      if (z < 0 || !free(i, j, z) || !bigLayouts.has(ZONES[z].layout)) continue;
      if (free(i + 1, j, z) && free(i, j + 1, z) && free(i + 1, j + 1, z) && canCutV(i + 1) && canCutH(j + 1)) {
        claim({ i0: i, j0: j, i1: i + 1, j1: j + 1 });
      }
    }
  }
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const z = cellZone[j * nx + i];
      if (z < 0 || !free(i, j, z)) continue;
      const drop = valley ? .53 : ZONES[z].roadDrop * (bigLayouts.has(ZONES[z].layout) ? 2 : 1);
      if (rng.chance(drop)) {
        const horiz = rng.chance(0.5);
        if (horiz && free(i + 1, j, z) && canCutV(i + 1)) { claim({ i0: i, j0: j, i1: i + 1, j1: j }); continue; }
        if (free(i, j + 1, z) && canCutH(j + 1)) { claim({ i0: i, j0: j, i1: i, j1: j + 1 }); continue; }
      }
      claim({ i0: i, j0: j, i1: i, j1: j });
    }
  }

  const bridgeLines = new Set<number>();
  xs.forEach((l, i) => { if (l.arterial) bridgeLines.add(i); });
  for (const i of [...bridgeLines]) {
    if (!xs[i].highway && i !== 0 && i !== xs.length - 1 && bridgeLines.size > 4 && rng.chance(0.3)) bridgeLines.delete(i);
  }
  const L: RoadLayout = { geography, xs, ys, riverRow, cellZone, cellDistrict, clusters, cellCluster, bridgeLines };
  // Back alleys through the deep blocks that want them (world/alleys.ts).
  insertAlleys(L);
  return L;
}

// Retry only the inexpensive layout pass. Save identifiers are allocated
// after selecting a connected graph with both river spans and all transfers.
export function streetNetwork(rng:Rng, plan:CityPlan|undefined, omit:ReadonlySet<string>, legacyNorth=false){
  for(let attempt=0; ;attempt++){
    const layout=genLayout(rng,plan,omit);
    const graph=genGraph(layout,legacyNorth);
    const {nodes,segs}=graph;
    if(!plan?.edges)return {layout,...graph};
    const reached=new Set([0]);
    for(const id of reached)for(const k of nodes[id].segs){
      reached.add(segs[k].a);reached.add(segs[k].b);
    }
    if(plan.valley){
      if(reached.size===nodes.length && (omit.has('airport')||layout.clusters.some(c=>c.airport)))return {layout,...graph};
      if(attempt>=20)throw new Error('Disconnected watershed '+plan.layoutSeed+' '+reached.size+'/'+nodes.length);
      continue;
    }
    if(reached.size===nodes.length && segs.filter(s=>s.highway&&s.bridge).length===2 &&
       nodes.filter(n=>n.segs.filter(k=>segs[k].highway).length===4).length===4 &&
       (omit.has('airport')||layout.clusters.some(c=>c.airport)))return {layout,...graph};
    if(attempt>=31)throw new Error('No connected street layout for '+plan.layoutSeed);
  }
}
/** Builds the segment/node graph from a layout. */
export function genGraph(L: RoadLayout, legacyNorth = false): { nodes: RoadNode[]; segs: Segment[]; bridges: Rect[] } {
  const { xs, ys, riverRow, cellCluster } = L;
  const nx = xs.length - 1, ny = ys.length - 1;
  // Outside is never a parcel. The old sentinel became positive north of row
  // zero, drawing a street over the river. Retain that topology for saved IDs.
  const clusterAt = (i: number, j: number) => {
    if (legacyNorth && j < 0) return -2 - i - j * 1000;
    return i < 0 || j < 0 || i >= nx || j >= ny ? -2 : cellCluster[j * nx + i];
  };
  const nodeId = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const nodes: RoadNode[] = [];
  const segs: Segment[] = [];
  const bridges: Rect[] = [];
  const channel = riverChannel(ys, riverRow);

  const node = (i: number, j: number): RoadNode => {
    const k = j * (nx + 1) + i;
    if (nodeId[k] < 0) {
      nodeId[k] = nodes.length;
      nodes.push({ id: nodes.length, i, j, x: xs[i].pos, y: ys[j].pos, segs: [], lights: false, wv: xs[i].width, wh: ys[j].width });
    }
    return nodes[nodeId[k]];
  };
  const add = (axis: 'h' | 'v', a: RoadNode, b: RoadNode, line: RoadLine, bridge: boolean, trail = false) => {
    if (line.highway) trail=false;
    const s: Segment = { ...(line.highway ? {highway:true} : {}), id: segs.length, axis, a: a.id, b: b.id, x0: a.x, y0: a.y, x1: b.x, y1: b.y,
      width: trail ? TRAIL_W : line.width, lanes: trail ? 1 : line.lanes, parking: line.parking && !bridge && !trail, bridge,
      ...(trail ? { trail } : {}), ...(line.alley ? { alley: true } : {}) };
    segs.push(s);
    a.segs.push(s.id);
    b.segs.push(s.id);
  };
  const off = (i: number, j: number) => i < 0 || j < 0 || i >= nx || j >= ny;
  const cluster = (i: number, j: number) => (off(i, j) || cellCluster[j * nx + i] < 0 ? undefined : L.clusters[cellCluster[j * nx + i]]);
  // Open country: between two wild cells (or wild and the river or the map's edge) there's only a
  // road along an arterial line: a trail, or a country road where its zone's are paved. A plot kept
  // for a place still to come isn't open country: streets ring it.
  const zoneAt = (i: number, j: number) => (off(i, j) ? -2 : L.cellZone[j * nx + i]);
  const wildAt = (i: number, j: number) => isWild(zoneAt(i, j)) && cluster(i, j)?.reserve === undefined;
  const openAt = (i: number, j: number) => zoneAt(i, j) < 0 || wildAt(i, j);
  const wildPair = (ia: number, ja: number, ib: number, jb: number) =>
    (wildAt(ia, ja) || wildAt(ib, jb)) && openAt(ia, ja) && openAt(ib, jb);
  const paved = (i: number, j: number) => wildAt(i, j) && ZONES[zoneAt(i, j)].wild?.roads === 'paved';
  const trailAt = (ia: number, ja: number, ib: number, jb: number) =>
    wildPair(ia, ja, ib, jb) && !paved(ia, ja) && !paved(ib, jb);
  // No coast road between an airport and the sea: a road with the airport one side and off the map the other.
  const airport = (i: number, j: number) => !!cluster(i, j)?.airport;
  const offCoast = (ia: number, ja: number, ib: number, jb: number) => (off(ia, ja) && airport(ib, jb)) || (off(ib, jb) && airport(ia, ja));

  // Is there a road along line ys[j] past cell column i (h), or along xs[i] past cell row j (v).
  // A railway's corridor (world/corridors.ts) has no street along it; the streets crossing it pass
  // under its viaduct.
  const hAt = (i: number, j: number) => {
    if (i < 0 || i >= nx || ys[j].rail) return false;
    const above = clusterAt(i, j - 1), below = clusterAt(i, j);
    if(L.geography?.valley && above<0 && below<0)return false;
    return !(above === below && above >= 0) && !offCoast(i, j - 1, i, j) && (ys[j].arterial || !wildPair(i, j - 1, i, j));
  };
  const vAt = (i: number, j: number) => {
    if (j < 0 || j >= ny || j === riverRow || xs[i].rail) return false;
    const left = clusterAt(i - 1, j), right = clusterAt(i, j);
    if(L.geography?.valley && left<0 && right<0)return false;
    return !(left === right && left >= 0) && !offCoast(i - 1, j, i, j) && (xs[i].arterial || !wildPair(i - 1, j, i, j));
  };
  // A street runs on past a back alley (world/alleys.ts) that doesn't meet it there, as one segment:
  // no junction in the middle of it.
  const runsOn = (alley: boolean | undefined, meets: boolean, trail: boolean, was: boolean) => !!alley && !meets && trail === was;
  for (let j = 0; j <= ny; j++) {
    let from = -1, fromTrail = false;
    const end = (i: number) => { if (from >= 0) add('h', node(from, j), node(i, j), ys[j], false, fromTrail); from = -1; };
    for (let i = 0; i < nx; i++) {
      if (!hAt(i, j)) { end(i); continue; }
      const trail = trailAt(i, j - 1, i, j);
      if (from >= 0 && !runsOn(xs[i].alley, vAt(i, j - 1) || vAt(i, j), trail, fromTrail)) end(i);
      if (from < 0) { from = i; fromTrail = trail; }
    }
    end(nx);
  }
  for (let i = 0; i <= nx; i++) {
    let from = -1, fromTrail = false;
    const end = (j: number) => { if (from >= 0) add('v', node(i, from), node(i, j), xs[i], false, fromTrail); from = -1; };
    for (let j = 0; j < ny; j++) {
      if (j === riverRow) {
        end(j);
        if (xs[i].rail || !channel || !L.bridgeLines.has(i)) continue;
        add('v', node(i, j), node(i, j + 1), xs[i], true, trailAt(i - 1, j - 1, i, j - 1));
        const half = segs[segs.length - 1].width / 2;
        bridges.push({ x0: xs[i].pos - half, x1: xs[i].pos + half, y0: channel.y0, y1: channel.y1 });
        continue;
      }
      if (!vAt(i, j)) { end(j); continue; }
      const trail = trailAt(i - 1, j, i, j);
      if (from >= 0 && !runsOn(ys[j].alley, hAt(i - 1, j) || hAt(i, j), trail, fromTrail)) end(j);
      if (from < 0) { from = j; fromTrail = trail; }
    }
    end(ny);
  }
  // Measure uninterrupted streets in blocks. A substantially longer through
  // street gets priority over the shorter side street at local crossings.
  const spans = segs.map(() => 0);
  for (const road of segs) {
    if (spans[road.id] || road.trail) continue;
    const chain = [road];
    const seen = new Set([road.id]);
    for (const part of chain) for (const end of [part.a, part.b]) {
      for (const id of nodes[end].segs) {
        if (seen.has(id) || segs[id].axis !== road.axis || segs[id].trail) continue;
        seen.add(id);
        chain.push(segs[id]);
      }
    }
    for (const part of chain) spans[part.id] = chain.length;
  }
  for (const n of nodes) {
    n.lights = WORLD.modern && n.segs.length >= 3 && (xs[n.i].arterial || ys[n.j].arterial);
    // Where only trails meet, the crossing is trail-sized and has no lights.
    if (n.segs.every((s) => segs[s].trail)) { n.wv = Math.min(n.wv, TRAIL_W); n.wh = Math.min(n.wh, TRAIL_W); n.lights = false; }
    if (WORLD.modern && !n.lights && n.segs.length >= 3 && n.segs.every(id => !segs[id].trail)) {
      const roads = n.segs.map(id => segs[id]);
      const through = (axis: 'h' | 'v') => {
        const arms = roads.filter(s => s.axis === axis);
        return arms.length === 2 ? spans[arms[0].id] : 0;
      };
      const h = through('h'), v = through('v');
      const span = (axis: 'h' | 'v') => Math.max(...roads.filter(s => s.axis === axis).map(s => spans[s.id]));
      n.stopAxis = h >= 2 * span('v') ? 'v' : v >= 2 * span('h') ? 'h' : 'all';
    }
    // Where a back alley meets a street: no lights, and the alley gives way.
    if (ys[n.j].alley || xs[n.i].alley) {
      n.lights = false;
      if (n.segs.length >= 3) n.stopAxis = ys[n.j].alley ? 'h' : 'v'; else delete n.stopAxis;
    }
  }
  if(L.geography?.valley)avenues(L,nodes,segs);
  return { nodes, segs, bridges };
}
