import { avenueLots } from './avenueLots';
import { onPavement,survey,project } from './roadSurface';
import { roadAt } from './pavement';
import { plantBanks,northDeck,linksNear,linkAt,riverDistance,bed,mouths } from './watershed';
import {marinaSites,deckHeight,type Marina} from './marinas';
import {borders,onLand,edge} from './frontier';
import {islands} from './riverIslands';
import {cityPlan} from './geography';
import {cleanLandscape,type Landscape} from '../landscape';
import {DistrictRelief,reliefOf} from './districtRelief';
import {beachBed,seaHeight,bankBed} from './coastHeight';
import { SERVICES, UNIVERSE, ZONES } from '../packs';
import { DEFAULT_REGION } from '../regions';
import { addInland, inlandAt } from './waterways';
import { addGarageBlocks, inCourt } from './garageBlock';
import { lotLayout, DRIVE_WIDTH } from './parkingLayout';
// City assembly plus spatial lookups used by physics, AI and rendering.
import { dockRect, moorings } from './moorings';
import { groynes, placeBeaches } from './beaches';
import { completeHarbour, completeFishingServices } from './harbourLots';
import { stallObstacles } from './fishMarket';
import { harbourDecks, harbourObstacles, placeHarbours } from './harbour';
import { waterfront } from './waterfront';
import { rectContains, type Rect } from '../math';
import { Rng } from '../rng';
import { type Block, type City, CURB_BAY_LENGTH, LAND0, LAND_X1, LAND_Y1, MAP_H, MAP_W, type ParkSpot, type RoadNode, type Segment } from './cityTypes';
import { buildAuthoredCity } from './authored';
import { inPoly } from './mapTypes';
import { WORLD } from './worldSpec';
import { LotBuilder } from './lotgen';
import { placeFixtures } from './fixtures';
import { layoutCountry } from './country';
import { layoutFarms } from './farms';
import { layoutReserveSites } from './reserveSite';
import { generatedPlaces } from './placeLooks';
import { fountainObstacles } from './parkLayout';
import { rinkObstacles } from './rinks';
import { completeInteriors, buildInterior, interiorsOf, type Interior } from './interiors';
import { floorOf, LEVEL_BAND, FLOOR_H } from './levels';
import { PlaceBuilder } from './placegen';
import { streetNetwork } from './roadgen';
import { buildRailway } from './railgen';
import { placeCamps } from './camps';
import { turfDistrict } from './gangTurf';
import { placeTables } from './tables';
import { buildTerrain, clearLand } from './terrainGen';
import { groundOf } from './terrain';
import type { Way } from './wayTypes';

const HALF_PI = Math.PI / 2;

export function curbSpots(segs: Segment[], nodes: RoadNode[]): ParkSpot[] {
  const out: ParkSpot[] = [];
  for (const s of segs) {
    if (!s.parking) continue;
    const a = nodes[s.a], b = nodes[s.b];
    const startPad = (s.axis === 'h' ? a.wv : a.wh) / 2 + 6;
    const endPad = (s.axis === 'h' ? b.wv : b.wh) / 2 + 6;
    const len = s.axis === 'h' ? s.x1 - s.x0 : s.y1 - s.y0;
    const off = s.width / 2 - 0.2 - 1.2;
    for (let p = startPad; p < len - endPad; p += CURB_BAY_LENGTH) {
      if (s.axis === 'h') {
        out.push({ x: s.x0 + p, y: s.y0 + off, angle: 0, zone: -1 });
        out.push({ x: s.x0 + p, y: s.y0 - off, angle: Math.PI, zone: -1 });
      } else {
        out.push({ x: s.x0 - off, y: s.y0 + p, angle: HALF_PI, zone: -1 });
        out.push({ x: s.x0 + off, y: s.y0 + p, angle: -HALF_PI, zone: -1 });
      }
    }
  }
  return out;
}

export function generateCity(seed: number, options: { landscape?: Landscape; suburbanLayout?: 1 | 2; garageBlock?: boolean; swiftboxFloor?: boolean; harbourInfill?: boolean; compactKiosks?: boolean; annexes?: boolean } = {}): City {
  // A hand-made map (world/authored.ts): built from the universe's data, not generated.
  if (WORLD.map) return buildAuthoredCity(WORLD.map, seed);
  const rng = new Rng(seed);
  const generation = UNIVERSE.id === 'bayhaven' ? cleanLandscape(options.landscape).generation : undefined;
  const geography = generation && seed !== 1337 ? cityPlan(seed,generation.region,generation.version>=3?cleanLandscape(options.landscape).river:undefined,generation.version>=4,generation.version>=5) : undefined;
  const omit = new Set(generation?.omit);
  const { layout, nodes, segs, bridges } = streetNetwork(rng,geography,omit,!!generation && generation.version<8);
  // A railway (world/railgen.ts); an elevated one is a way.
  const ways: Way[] = [];
  // Rail service and station sites affect saved camps, properties and parking.
  // Reproduce the previous layout before fitting safer stairs to existing stops.
  const legacyRail = !!generation && generation.version < 9 && !!geography?.valley;
  const railway = omit.has('rail') ? undefined : buildRailway(layout, { nodes, segs }, ways, legacyRail);
  const lotBuilder = new LotBuilder(rng, seed);
  const lo = lotBuilder.build(layout);
  const nx = layout.xs.length - 1, ny = layout.ys.length - 1;
  const cellBlock = new Int32Array(nx * ny).fill(-1);
  layout.clusters.forEach((c, ci) => {
    for (let j = c.j0; j <= c.j1; j++) for (let i = c.i0; i <= c.i1; i++) cellBlock[j * nx + i] = ci;
  });
  const places = new PlaceBuilder(rng, lo.lots, lo.blocks, lo.obstacles, geography?.districts, omit);
  places.build();
  places.buildStudios(new Rng(seed ^ 0x5d10));
  places.buildLate(new Rng(seed ^ 0x3ec4));
  // Churches, water towers, gallows, barns, corrals... (world/fixtures.ts) before the trees, so
  // trees keep clear of them; open country's came with its rock.
  placeFixtures(rng, lo.lots, lo.blocks, (lot, r) => lotBuilder.keepClear(lot, r), lo.fixtures,
    (railway?.stations ?? []).flatMap((s) => (s.exits[0] ? [s.exits[0]] : [])));
  // No trees in a zoo's grounds, nor against its railing (world/grounds.ts); none on a farm's fields.
  for (const g of places.grounds) lotBuilder.keepClear(g.lot, g.rect);
  const farms = layoutFarms(lo.lots, (lot, r) => lotBuilder.keepClear(lot, r));
  const sites = layoutReserveSites(lo.lots, lo.obstacles, (lot, r) => lotBuilder.keepClear(lot, r));
  // Places whose buildings are generated (ServiceSpec.gen: the children's home), their yards cleared.
  generatedPlaces(lo.lots, places.services, (lot, r) => lotBuilder.keepClear(lot, r));
  lotBuilder.plantTrees();
  // The lots' buildings, then the farms' (world/farms.ts) and the kept plots' sites'
  // (world/reserveSite.ts), then a walled site's building and halls (world/walledSite.ts), and a
  // circuit's (world/circuit.ts) last, in the order their services came, so adding one moved no
  // other's index.
  const walledLots = new Set(lo.walled.map((s) => s.lot)), circuitLots = new Set(lo.circuits.map((s) => s.lot));
  const buildings = lo.lots.filter((l) => l.building && !walledLots.has(l.id) && !circuitLots.has(l.id)).map((l) => l.building!)
    .concat(farms.flatMap((f) => f.buildings.map((b) => b.building)))
    .concat(sites.flatMap((s) => s.buildings.flatMap((b) => (b.building ? [b.building] : []))))
    .concat(lo.lots.filter((l) => l.building && walledLots.has(l.id)).map((l) => l.building!))
    .concat(lo.walled.flatMap((s) => s.halls))
    .concat(lo.lots.filter((l) => l.building && circuitLots.has(l.id)).map((l) => l.building!));
  const serviceLots = new Set(places.services.map((p) => p.lot));
  // Parking stalls on lots turned into services/pads are dropped.
  const removedLots = new Set<number>();
  const lotsPerBlock = new Map<number, number>();
  const driveways = lo.lots.flatMap(lot => {
    if (!WORLD.modern || lot.use !== 'parking' || serviceLots.has(lot.id)) return [];
    const layout = lotLayout(lot);
    const count = lotsPerBlock.get(lot.block) ?? 0;
    if (layout && count < 2) {
      lotsPerBlock.set(lot.block, count + 1);
      return [layout];
    }
    removedLots.add(lot.id);
    lot.use = 'plaza';
    return [];
  });
  const curbs = curbSpots(segs, nodes).filter(p => !driveways.some(a => {
    const dx = p.x - a.x, dy = p.y - a.y;
    const outward = dx * a.fx + dy * a.fy;
    return outward >= 0 && outward < 12 && Math.abs(dx * a.fy - dy * a.fx) < DRIVE_WIDTH / 2 + 4;
  }));
  const parking = [...lo.parking.filter((p) => p.lot === undefined || (!serviceLots.has(p.lot) && !removedLots.has(p.lot))), ...curbs];
  // A landlocked map ends in cliffs all round: solid rock over the margin.
  if (WORLD.edge === 'cliffs') {
    const W = MAP_W, H = MAP_H, a = LAND0, bx = LAND_X1, by = LAND_Y1, rock = '#8a6a4f', h = 26;
    for (const rect of [{ x0: 0, y0: 0, x1: W, y1: a }, { x0: 0, y0: by, x1: W, y1: H }, { x0: 0, y0: a, x1: a, y1: by }, { x0: bx, y0: a, x1: W, y1: by }]) {
      lo.obstacles.push({ rect, h, color: rock, kind: 'rock' });
    }
  }
  // Parks' and plazas' fountains are solid (world/parkLayout.ts), but not under a zoo.
  fountainObstacles(lo.lots, places.grounds.map((g) => g.rect), lo.obstacles);
  // And their skating rinks' boards and huts (world/rinks.ts).
  rinkObstacles(lo.lots, places.grounds.map((g) => g.rect), lo.obstacles);
  const city: City = {
    seed, ...(geography ? {geography:layout.geography} : {}), xs: layout.xs, ys: layout.ys, riverRow: layout.riverRow, ponds: lo.ponds, edge: WORLD.edge,
    cellZone: layout.cellZone, cellDistrict: layout.cellDistrict, cellBlock,
    nodes, segs, blocks: lo.blocks, lots: lo.lots, buildings, obstacles: lo.obstacles, rocks: lo.rocks, fixtures: lo.fixtures, trees: lo.trees,
    parking, services: places.services, properties: places.properties, studios: places.studios, bridges, interiors: [], ways, tables: [],
    ...(railway ? { railway } : {}), ...(places.grounds.length ? { grounds: places.grounds } : {}), ...(farms.length ? { farms } : {}),
    ...(lo.airports.length ? { airports: lo.airports } : {}), ...(lo.walled.length ? { walled: lo.walled } : {}),
    ...(sites.length ? { sites } : {}),
    ...(lo.circuits.length ? { circuits: lo.circuits } : {}),
  };
  if(geography?.frontage)avenueLots(city,lotBuilder,(generation?.version??0)>=6);
  if(generation && generation.version>=6)for(const b of buildings){
    b.planned=true;
    if(generation.version>=7)b.spacious=true;
    const lot=city.lots[b.lot];
    if(b.kind!=='block'||b.use||b.gen||lot.building!==b||lot.service!==undefined||
       lot.property!==undefined||lot.premises!==undefined||lot.airport!==undefined)continue;
    switch(ZONES[lot.zone].id){
      case 'suburbs': case 'barrio': case 'projects': case 'residential':
      case 'trailers': case 'countryside': b.occupancy='flats';break;
      case 'commercial': case 'downtown': b.occupancy='office';break;
      case 'industrial': case 'docks': case 'harbour': b.occupancy='workshop';break;
    }
  }
  // Walk-in ground floors; their places do business at the counter inside.
  const compactKiosks: Interior[] = [];
  city.interiors = interiorsOf(city, compactKiosks);
  for (const i of city.interiors) {
    i.place.counter = { x: i.counter.x, y: i.counter.y };
    if (i.desk) i.place.desk = { x: i.desk.x, y: i.desk.y };
    if (i.bench) i.place.bench = { x: i.bench.x, y: i.bench.y };
  }
  const map = new CityMap(city);
  // A fishing harbor off the quay of harbor land (world/harbour.ts), then sand clear of it.
  const harbours = placeHarbours(city, (x, y) => map.zoneAt(x, y));
  if (harbours.length) city.harbours = harbours;
  if(UNIVERSE.id==='bayhaven')city.landscape=cleanLandscape(options.landscape);
  if(geography)city.islands=islands(map);
  city.beaches = placeBeaches(city, (x, y) => map.zoneAt(x, y))
    .filter(b=>!mouths(city).some(m=>b.rect.x0<m.x1&&b.rect.x1>m.x0&&b.rect.y0<m.y1&&b.rect.y1>m.y0))
    .filter(b=>!geography?.edges||geography.edges['nesw'.indexOf(b.shore)]==='ocean');
  for(const beach of city.beaches)beach.curvature=city.landscape?.coast;
  city.obstacles.push(...groynes(city), ...harbourObstacles(city, seed));
  const stallIndex = city.obstacles.length;
  city.trees = city.trees.filter(tree => !map.shore.walks.some(w => rectContains(w, tree.x, tree.y, 0.5)));
  // Homeless camps under the L (world/camps.ts): lots of their own, after every block's.
  const camps = placeCamps(city, (x, y) => map.zoneAt(x, y), (x, y) => map.blockAt(x, y), (x, y) => map.isWater(x, y));
  if (camps.length) city.camps = camps;
  // A walled site's other lots, its parking stalls and what collides (world/walledSite.ts): after
  // everything else's, camps' too, so adding one moved no other lot's or spot's index (camps are
  // laid out by lot id; saves keep indexes). Its lot's driveway takes no curb spot.
  const stalls = lo.parking.length, lotsBefore = lo.lots.length;
  lotBuilder.runLater();
  city.parking.push(...lo.parking.slice(stalls));
  // A circuit's closed buildings (world/circuit.ts), on lots of their own added then: last of all.
  for (const l of lo.lots.slice(lotsBefore)) if (l.building) city.buildings.push(l.building);
  // The ground's height in open country (world/terrain.ts), when the universe has hills: nothing
  // left standing on a cliff face or in a river.
  const terrain = buildTerrain(city, map);
  if (terrain) { city.terrain = terrain; clearLand(city, terrain); }
  for (const p of city.parking) if (p.zone < 0) p.zone = map.zoneAt(p.x, p.y);
  // Card and casino tables (world/tables.ts): the floors laid out for them, gangs' back rooms, friends' yards.
  placeTables(city, (x, y) => map.turfDistrictAt(x, y));
  layoutCountry(city);
  // Append infill after all saved lot and building indexes have been allocated.
  if (options.harbourInfill !== false) completeHarbour(lotBuilder, city, places);
  // Country and harbour rooms also have saved indexes.
  if (options.compactKiosks !== false) for (const i of compactKiosks) {
    i.place.counter = { x: i.counter.x, y: i.counter.y };
    city.interiors.push(i);
  }
  // Keep the original obstacle order even when the market frontage changes.
  city.obstacles.splice(stallIndex, 0, ...stallObstacles(city));
  if (options.garageBlock !== false) addGarageBlocks(city, map, options.suburbanLayout ?? 2);
  // Keep every previously saved interior index, including garage blocks.
  const depot = city.services.find(p => SERVICES[p.spec].id === 'swiftbox');
  if (depot && options.swiftboxFloor !== false) {
    const lot = city.lots[depot.lot];
    if (lot.building && lot.front >= 0) {
      const room = buildInterior(depot, false, city.buildings.indexOf(lot.building), lot, 'warehouse', seed);
      if (room) {
        depot.counter = { x: room.counter.x, y: room.counter.y };
        city.interiors.push(room);
      }
    }
  }
  if (UNIVERSE.id === 'bayhaven' && options.annexes !== false) completeInteriors(city);
  for(const i of city.interiors){
    // Legacy house rows used a 2.8 m pitch. Keep the exact floor count
    // while giving every occupied storey its actual headroom.
    const building=city.buildings[i.building];
    if (building?.kind === 'house' && !i.model)
      building.eaves = i.floors.length * FLOOR_H + 2.96;
  }
  city.region=generation?.region??DEFAULT_REGION;
  plantBanks(city);
  if(UNIVERSE.id==='bayhaven'){addInland(city);new DistrictRelief(map);city.exits=borders(new CityMap(city));}
  if (legacyRail && railway) {
    const updated = buildRailway(layout, { nodes, segs }, []);
    for (const station of railway.stations) {
      const safe = updated?.stations.find(s => s.a === station.a);
      if (safe) {
        station.towers = safe.towers;
        station.exits = safe.exits;
      }
    }
  }
  // Fit the deck after all saved indices (including camps and moorings) are fixed.
  if (generation && generation.version < 8 && geography?.valley) city.northDeck = northDeck(city);
  if (geography) completeFishingServices(map, places);
  return city;
}

// Index of the last grid line at or below v. The final line borders the road but starts no cell.
function lowerIndex(lines: { pos: number }[], v: number): number {
  let lo = 0, hi = lines.length - 1;
  if (v < lines[0].pos) return -1;
  if (v >= lines[hi].pos) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].pos <= v) lo = mid; else hi = mid;
  }
  return lo;
}

/** Read-only spatial queries over a generated city. */
export class CityMap {
  readonly nx: number;
  readonly ny: number;
  /** The river between its banks (null: no river). */
  readonly river: Rect | null;

  private readonly frontage=new Map<number,Block[]>();
  private readonly junctionsByCell = new Map<number, RoadNode[]>();
  private readonly streetsByJunction = new Map<number, Set<number>>();
  readonly shore: ReturnType<typeof waterfront>;
  readonly docks: Rect[];
  readonly marinas: Marina[];
  readonly marinaGaps: Rect[];

  constructor(readonly city: City) {
    this.nx = city.xs.length - 1;
    this.ny = city.ys.length - 1;
    for(const b of city.blocks)if(b.frontage!==undefined){
      const r=b.rect;
      for(let j=lowerIndex(city.ys,r.y0);j<=lowerIndex(city.ys,r.y1);j++)
        for(let i=lowerIndex(city.xs,r.x0);i<=lowerIndex(city.xs,r.x1);i++){
          const key=j*this.nx+i;
          if(!this.frontage.has(key))this.frontage.set(key,[]);
          this.frontage.get(key)!.push(b);
        }
    }
    this.shore = waterfront(city);
    this.river = this.shore.river;
    const landings=moorings(city).filter(m=>!m.berth);
    this.docks=landings.map(dockRect);
    this.marinas=marinaSites(city,this.shore,landings);
    this.marinaGaps=this.marinas.flatMap(m=>[m.decks[0],m.ramp]);
    this.decks = harbourDecks(city);
  }

  /** A harbor's wharf, piers, breakwater and slipway (world/harbour.ts): dry ground over the water. */
  readonly decks: Rect[];

  hasLot(id: number | undefined): id is number {
    return id !== undefined && Number.isInteger(id) && !!this.city.lots[id];
  }

  cellAt(x: number, y: number): number {
    if (x >= LEVEL_BAND) return -1; // an upper floor (world/levels.ts): indoors, no street cell
    const i = lowerIndex(this.city.xs, x), j = lowerIndex(this.city.ys, y);
    return i < 0 || i >= this.nx || j < 0 || j >= this.ny ? -1 : j * this.nx + i;
  }

  zoneAt(x: number, y: number): number {
    if (this.city.authored) return this.areaAt(x, y).zone;
    const c = this.cellAt(x, y);
    if (c < 0) return -1;
    if(this.frontage.has(c)){
      const block=this.blockAt(x,y);
      if(block)return block.zone;
    }
    const z = this.city.cellZone[c];
    if (z >= 0) return z;
    // River cells: borrow the zone of the cell above.
    return c - this.nx >= 0 ? this.city.cellZone[c - this.nx] : -1;
  }

  districtAt(x: number, y: number): number {
    if (this.city.authored) return this.areaAt(x, y).district;
    const c = this.cellAt(x, y);
    return c < 0 ? -1 : this.city.cellDistrict[c];
  }

  /** Use the same whole blocks as the turf overlay, including on merged parcels.
   * Streets without a block keep their local district. */
  turfDistrictAt(x: number, y: number): number {
    const b = this.city.authored || this.frontage.size ? this.blockAt(x, y) : this.city.blocks[this.city.cellBlock[this.cellAt(x, y)]];
    return b ? turfDistrict(b) : this.districtAt(x, y);
  }

  blockAt(x: number, y: number): Block | null {
    if (this.city.authored) return this.city.blocks.find((b) => x >= b.rect.x0 && x <= b.rect.x1 && y >= b.rect.y0 && y <= b.rect.y1) ?? null;
    const c = this.cellAt(x, y);
    if (c < 0) return null;
    const bi = this.city.cellBlock[c];
    if (bi >= 0) {
      const b = this.city.blocks[bi], r = b.rect;
      if (x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1) return b;
    }
    // An avenue parcel can extend into a neighbouring cell's setback.
    return this.frontage.get(c)?.find(b=>rectContains(b.rect,x,y))??null;
  }

  isWater(x: number, y: number, level?: number): boolean {
    const d=riverDistance(this.city,x,y);
    if(d> -5)return bed(d)<(level??seaHeight(this.city))&&!linkAt(this.city,x,y,2)?.bridge;
    if(onLand(this.city,x,y))return false;
    if (x >= LEVEL_BAND) return false; // an upper floor: dry
    if (x < this.shore.lo || x > this.shore.hiX || y < this.shore.lo || y > this.shore.hiY) return this.city.edge === 'sea' && !this.onDock(x, y, level) && (beachBed(this.city,x,y)??-Infinity)<(level??seaHeight(this.city));
    const a = this.city.authored;
    if (a) return a.water.some((p) => inPoly(p, x, y)) && !this.onBridge(x, y);
    const r = this.river;
    if (r && y > r.y0 && y < r.y1) {
      const px=reliefOf(this.city)?.transform(x,y,true)?.x??x;
      for (const b of this.city.bridges) if (px >= b.x0 && px <= b.x1) return false;
      return !this.onDock(x, y, level)&&(bankBed(this,x,y,level)??-Infinity)<(level??seaHeight(this.city));
    }
    if(inlandAt(this.city.inland,x,y)) return true;
    for (const p of this.city.ponds) if (x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1) return true;
    // A river down a gorge's floor (world/terrain.ts).
    return !!this.city.terrain && groundOf(this.city.terrain, x, y).water;
  }

  marinaHeight(x:number,y:number,level?:number){
    for(const m of this.marinas){
      if(!rectContains(m.bounds,x,y))continue;
      const z=deckHeight(m,x,y,(level??seaHeight(this.city)));
      if(z!==undefined)return z;
    }
  }

  onDock(x: number, y: number, level?: number): boolean {
    const height=this.marinaHeight(x,y,level);
    return height!==undefined?height>=(level??seaHeight(this.city)):
      this.docks.some(d => rectContains(d, x, y)) || this.decks.some(d => rectContains(d, x, y));
  }

  /** True when (x,y) lies on a road surface (not sidewalk/lot). */
  onRoad(x: number, y: number): boolean {
    return this.roadSurface(x, y, false);
  }

  /** For callers that have just checked isWater at this exact position. */
  onDryRoad(x: number, y: number): boolean {
    return this.roadSurface(x, y, true);
  }

  private roadSurface(x: number, y: number, dry: boolean): boolean {
    if(edge(this.city,x,y)?.road||onPavement(this.city,x,y))return true;
    // A dedicated rail corridor is a gap between blocks. Only the actual
    // cross streets use the roadway surface under its platforms.
    const rail=this.city.railway;
    if(rail?.own && Math.abs((rail.axis==='h'?y:x)-rail.pos)<=rail.width/2)return roadAt(this,x,y);
    if(this.city.geography?.valley && this.city.cellBlock[this.cellAt(x,y)]===-1)return roadAt(this,x,y);
    // A hand-made map: on one of its roads (world/authored.ts).
    if (this.city.authored) return this.roadUnder(x, y, false) !== null;
    if (!dry && this.isWater(x, y)) return false;
    if(this.river&&y>this.river.y0&&y<this.river.y1&&bankBed(this,x,y)!==undefined)return false;
    const plan=reliefOf(this.city)?.transform(x,y,true);
    if(plan){x=plan.x;y=plan.y;}
    const block = this.blockAt(x, y);
    return !block || (!!block.court && inCourt(block.court, x, y));
  }

  /** Nearest street junction to a point (on a way's strip or an upper floor, to the point over the
   *  map: world/levels.ts). */
  nearestNode(x: number, y: number): RoadNode {
    x -= floorOf(x) * LEVEL_BAND;
    let best = this.city.nodes[0], bd = Infinity;
    const i = Math.max(0, lowerIndex(this.city.xs, x)), j = Math.max(0, lowerIndex(this.city.ys, y));
    const key = j * (this.nx + 1) + i;
    let candidates = this.junctionsByCell.get(key);
    if (!candidates) {
      candidates = this.city.nodes.filter(n => Math.abs(n.i - i) <= 3 && Math.abs(n.j - j) <= 3);
      if (!candidates.length) candidates = this.city.nodes;
      this.junctionsByCell.set(key, candidates);
    }
    for (const n of candidates) {
      const d = (n.x - x) ** 2 + (n.y - y) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  /** Roads around a junction, including streets passing the mouth of a nearby alley. */
  nearbyStreetIds(n: RoadNode): ReadonlySet<number> {
    let near = this.streetsByJunction.get(n.id);
    if (!near) {
      // Every street meeting a junction up to two streets away: the nearest junction can be an
      // alley's mouth beside the middle of a long street whose own ends are both two away.
      near = new Set<number>();
      const across = (from: RoadNode, id: number) => { const s = this.city.segs[id]; return this.city.nodes[s.a === from.id ? s.b : s.a]; };
      for (const id of n.segs) {
        const other = across(n, id);
        for (const next of other.segs) {
          near.add(next);
          for (const far of across(other, next).segs) near.add(far);
        }
      }
      this.streetsByJunction.set(n.id, near);
    }
    return near;
  }

  // Fixed service destinations, blocked cars and junction midpoints are
  // queried on consecutive ticks. The hash only chooses a slot. Check exact
  // coordinates and relief identity (installed late in city assembly).
  private readonly roadHits: { x: number; y: number; relief?: DistrictRelief; exits: City['exits']; seg: Segment; t: number; d: number }[] = [];

  /** Nearest road segment and the distance along it, for snapping vehicles onto the network. */
  nearestSegment(x: number, y: number): { seg: Segment; t: number; d: number } {
    let best = this.city.segs[0], bt = 0, bd = Infinity;
    x -= floorOf(x) * LEVEL_BAND;
    const relief = reliefOf(this.city);
    const slot = (Math.imul(Math.floor(x * 4), 73856093) ^ Math.imul(Math.floor(y * 4), 19349663)) & 1023;
    const hit = this.roadHits[slot];
    if (hit && hit.x === x && hit.y === y && hit.relief === relief && hit.exits === this.city.exits)
      return { seg: hit.seg, t: hit.t, d: hit.d };
    const n = this.nearestNode(x, y);
    // A long diagonal can pass a nearby cul-de-sac without joining it.
    const links=linksNear(this.city,x,y);
    const near=this.nearbyStreetIds(n);
    // Keep junction order for tie breaks, then consider only extra links.
    // Avoid projecting the same curved corridor twice.
    const roads = this.city.geography?.valley ? survey(this.city).roads : undefined;
    for (const si of near) {
      const s = this.city.segs[si];
      if (s.ux !== undefined) {
        if(roads){
          const {d2,t}=project(roads.get(si)!,x,y);
          if(d2<bd){bd=d2;best=s;bt=t;}
          continue;
        }
        // A road at an angle (a hand-made map): project onto it.
        const len = segLength(s), t = Math.max(0, Math.min(len, (x - s.x0) * s.ux + (y - s.y0) * s.uy!));
        const d = (s.x0 + s.ux * t - x) ** 2 + (s.y0 + s.uy! * t - y) ** 2;
        if (d < bd) { bd = d; best = s; bt = t; }
        continue;
      }
      const bend=relief?.bends.get(si);
      if(bend){
        const a=s.axis==='h'?x:y,off=bend.offset(a);
        const start=s.axis==='h'?s.x0:s.y0,end=s.axis==='h'?s.x1:s.y1;
        const t=Math.min(end-start,Math.max(0,a-start));
        const d=(a-start-t)**2+((s.axis==='h'?y:x)-bend.center-off)**2;
        if(d<bd){bd=d;best=s;bt=t;}
        continue;
      }
      const len = s.axis === 'h' ? s.x1 - s.x0 : s.y1 - s.y0;
      const along = s.axis === 'h' ? x - s.x0 : y - s.y0;
      const t = Math.max(0, Math.min(len, along));
      const px = s.axis === 'h' ? s.x0 + t : s.x0, py = s.axis === 'h' ? s.y0 : s.y0 + t;
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < bd) { bd = d; best = s; bt = t; }
    }
    if (links && roads) for (const s of links) {
      if (near.has(s.id)) continue;
      const { d2, t } = project(roads.get(s.id)!, x, y);
      if (d2 < bd) { bd = d2; best = s; bt = t; }
    }
    const d = Math.sqrt(bd);
    this.roadHits[slot] = { x, y, relief, exits: this.city.exits, seg: best, t: bt, d };
    return { seg: best, t: bt, d };
  }

  // A hand-made map's lookups (world/authored.ts): by its polygons and roads instead of the grid.
  private areaAt(x: number, y: number): { zone: number; district: number } {
    const a = this.city.authored!;
    return a.areas.find((ar) => inPoly(ar.poly, x, y)) ?? { zone: a.defaultZone, district: a.defaultDistrict };
  }

  /** The road (a hand-made map's) whose surface is under (x, y), with its sidewalks if asked. */
  roadUnder(x: number, y: number, walks: boolean): Segment | null {
    for (const s of this.city.segs) {
      const ux = s.ux ?? (s.axis === 'h' ? 1 : 0), uy = s.uy ?? (s.axis === 'v' ? 1 : 0);
      const dx = x - s.x0, dy = y - s.y0, t = dx * ux + dy * uy, len = segLength(s);
      const half = s.width / 2 + (walks ? s.sidewalk ?? 0 : 0);
      if (t < -half || t > len + half) continue;
      if (Math.abs(-dx * uy + dy * ux) <= half) return s;
    }
    return null;
  }

  private onBridge(x: number, y: number): boolean {
    const s = this.roadUnder(x, y, true);
    return !!s?.bridge;
  }
}

/** A road's length, center to center (any angle). */
export function segLength(s: Segment): number {
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
  return Math.sqrt(dx * dx + dy * dy);
}
