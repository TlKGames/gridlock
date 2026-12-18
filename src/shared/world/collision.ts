import { riverDistance,bed,valleyBridges,railRange } from './watershed';
import { handrails } from './marinas';
import {streetGrades, type StreetGrades} from './streetGrades';
import {beachBed,seaHeight,coastLift,bankBed} from './coastHeight';
// Static collision world: axis-aligned boxes (buildings, containers, fences) and tree trunks,
// bucketed in a uniform grid. Used by server physics and client-side prediction alike.
import { CityMap } from './city';
import { raisedPavements, streetLift } from './pavement';
import { type LoadingDock, loadingDock, dockHeight } from './launchSurfaces';
import { dockRect, moorings } from './moorings';
import { harbourDecks } from './harbour';
import { waterfront, waterfrontRails, RAIL_HEIGHT } from './waterfront';
import { rectContains, type Rect } from '../math';
import type { City } from './cityTypes';
import { MAP_H, MAP_W } from './cityTypes';
import { FIXTURES, UNIVERSE } from '../packs';
import { campSolid } from './campProps';
import { fixtureRect, ringSides } from './fixtures';
import { solidProp } from './interiors';
import { GARAGE_CLEARANCE } from './garageBlock';
import { doorsOf } from './doors';
import { DoorWorld } from './doorState';
import { PlacedBoxes } from './placedBoxes';
import { StairIndex } from './stairs';
import { fenceRuns, type FenceRun, type FenceStrike } from './fenceRuns';
import { inlandAt, type Inland } from './waterways';
import { Hedges } from './hedges';
import { gangSpots } from './gangSpots';
import {onLand} from './frontier';
import { OFFSHORE_LIMIT, offshore } from '../sim/offshore';
import { WORLD_X } from './levels';
import { KIND, massesFor } from './massing';
import { roofDoors } from './roofDoors';
import { wayCollision } from './ways';
import { type Box2, circleVsObb2, clearOf, type Hit, obbVsAabb, obbVsCircle, obbVsObb2, rayAabb, rayCircle, type RayHit, rayObb2 } from './shapes';
import { inObb } from './mapTypes';
import { cliff, grade, groundZ, type Terrain, terrainHit } from './terrain';
import { type PracticeRamp, rampHeight } from './practiceRamp';
import { type CircuitSite, circuitSpec, toCircuit } from './circuit';
import { ovalBank } from './circuitTrack';
import { HeadClearance } from './headClearance';

/** `gate` on a Box2: a box that can open (a vault door: its interior's index); open gates are passed through. */
export { type Box2, type Hit, type RayHit, obbVsAabb, obbVsCircle, rayAabb, rayCircle } from './shapes';
export interface Circle2 { x: number; y: number; r: number; h: number }

const EMPTY_CELL: readonly number[] = [];
const CELL = 24;
// Conservative street-level occupancy: one bit per square metre. Empty streets can
// skip the 24 m buckets of buildings and fittings on both sides of a road.
const WORDS = Math.ceil(MAP_W / 32);
/** A road bridge's parapet, outside the deck's edge (m): as drawn, with its cap's overhang. */
const BRIDGE_RAIL = 0.35;
// The grid covers the map and, east of it, the strips upper floors live in (world/levels.ts).
const NX = Math.ceil(WORLD_X / CELL);
/** Rows over the map's height; the roof grid's columns over its width (the map's own edge included). */
const N = Math.floor(MAP_H / CELL) + 1;
const RX = Math.floor(MAP_W / CELL) + 1;
const cellX = (x: number) => Math.max(0, Math.min(NX - 1, Math.floor(x / CELL)));
const cellY = (y: number) => Math.max(0, Math.min(N - 1, Math.floor(y / CELL)));
const TRUNK_R = 0.45;
/** A perch (stood on, climbed up to: sim/parkour.ts CLIMB) is no taller than this (m) and no
 *  narrower than this. */
const PERCH_MAX = 2.3, PERCH_SIDE = 0.9;
/** How far past the map's edge a boat can go out to sea (the map has ~80 m of sea all round). */
const SEA_MARGIN = OFFSHORE_LIMIT + 30;

export class StaticWorld {
  private readonly overhead: HeadClearance;
  // Server rooms contain hundreds of thousands of static shapes. Keep cold
  // rectangles in double precision outside the GC graph. Materialize each
  // touched box once so near() callbacks may retain it across nested queries.
  private readonly boxList: Box2[] = [];
  private readonly packed: Float64Array[] = [];
  get boxes(): Box2[] {
    if (this.packed.length) for (let i = 0; i < this.boxList.length; i++) this.boxAt(i);
    return this.boxList;
  }
  private boxAt(id: number): Box2 {
    const known = this.boxList[id];
    if (known) return known;
    const a = this.packed[id >>> 12], i = (id & 4095) * 5;
    return this.boxList[id] = { x0: a[i], y0: a[i + 1], x1: a[i + 2], y1: a[i + 3], h: a[i + 4] };
  }
  readonly circles: Circle2[] = [];
  /** Gates standing open right now (interior indexes): the server sets them, clients mirror it. */
  readonly openGates = new Set<number>();
  /** What players have put down in their rooms (shared/placing.ts): the server sets it, clients mirror it. */
  readonly placed = new PlacedBoxes();
  /** Doors (world/doorState.ts) and stairwells (world/stairs.ts), walked through in sim/physics.ts. */
  readonly doors: DoorWorld;
  readonly stairs: StairIndex;
  /** Yard hedges (world/hedges.ts): not walls, they hold you up. How flattened each is the server
   *  sets; clients mirror it. */
  readonly hedges: Hedges;
  readonly fences = new Map<string, FenceRun>();
  /** Whether the query running now sees shut doors (moving and sight do; probes for a way don't). */
  private withDoors = false;
  private boxCells: number[][] = [];
  private circleCells: number[][] = [];
  private readonly occupied = new Uint32Array(WORDS * Math.ceil(MAP_H));
  private stamp: Uint32Array;
  private stampC: Uint32Array;
  private q = 1;
  /** The ground's height (world/terrain.ts); absent in a flat world. */
  readonly terrain: Terrain | undefined;

  /** Bayhaven launch geometry shared by simulation and prediction. */
  readonly airports: readonly import('./airportLots').Airport[];
  readonly launchMap?: CityMap;
  readonly grades?: StreetGrades;
  readonly dock?: LoadingDock;
  readonly ramp?: PracticeRamp;
  private readonly circuits: CircuitSite[];

  constructor(city: City, private readonly compact = false, existingMap?: CityMap) {
    this.airports = city.airports ?? [];
    this.overhead = new HeadClearance(city);
    this.terrain = city.terrain;
    this.circuits = city.circuits ?? [];
    this.ramp = this.circuits.find(c => c.ramp)?.ramp;
    if (UNIVERSE.id === 'bayhaven' && city.xs && city.ys && city.lots) {
      const map = existingMap?.city === city ? existingMap : new CityMap(city);
      if (raisedPavements(map)) {
        this.launchMap = map;
        this.grades = streetGrades(map);
        this.dock = loadingDock(city);
      }
    }
    this.shore = this.launchMap?.shore ?? waterfront(city);
    // The landings, and a harbor's decks (world/harbour.ts): dry, no water for a boat.
    this.docks = this.launchMap ? [...this.launchMap.docks, ...this.launchMap.decks]
      : [...moorings(city).filter((m) => !m.berth).map(dockRect), ...harbourDecks(city)];
    for (const rail of waterfrontRails(city, this.shore, [...this.docks,...(this.launchMap?.marinaGaps??[])])) this.addBox({ ...rail, h: RAIL_HEIGHT });
    for(const m of this.launchMap?.marinas??[])for(const rail of handrails(m))
      this.addBox({...rail,h:RAIL_HEIGHT});
    // The road bridges' parapets, either side of the deck (drawn in render/water.ts); a hand-made
    // map's are its own obstacles (world/authored.ts).
    if (!city.authored) for (const b of city.bridges) {
      const curve=this.grades?.district?.bridgeAt((b.x0+b.x1)/2);
      if(curve){
        for(let i=1;i<curve.offsets.length;i++)for(const side of [-1,1]){
          const a=curve.offsets[i-1],z=curve.offsets[i],len=Math.hypot(z-a,curve.step);
          const x=curve.center+side*(curve.half+BRIDGE_RAIL/2)+(a+z)/2,y=b.y0+(i-.5)*curve.step;
          const ex=(Math.abs(z-a)+BRIDGE_RAIL)/2,ey=(curve.step+BRIDGE_RAIL)/2;
          this.addBox({x0:x-ex,x1:x+ex,y0:y-ey,y1:y+ey,h:RAIL_HEIGHT,
            o:{cx:x,cy:y,ux:(z-a)/len,uy:curve.step/len,hl:len/2+.015,hw:BRIDGE_RAIL/2}});
        }
        continue;
      }
      this.addBox({ x0: b.x0 - BRIDGE_RAIL, x1: b.x0, y0: b.y0, y1: b.y1, h: RAIL_HEIGHT });
      this.addBox({ x0: b.x1, x1: b.x1 + BRIDGE_RAIL, y0: b.y0, y1: b.y1, h: RAIL_HEIGHT });
    }
    if(city.geography?.valley)for(const s of valleyBridges(city)){
      const ux=s.ux!,uy=s.uy!,offset=s.width/2+1.75;
      for(const side of [-1,1]){
        const {start,end}=railRange(city,s,side);
        if(end<=start)continue;
        const hl=(end-start)/2,mid=(start+end)/2;
        const cx=s.x0+ux*mid-side*uy*offset,cy=s.y0+uy*mid+side*ux*offset;
        const rx=Math.abs(ux)*hl+.25,ry=Math.abs(uy)*hl+.25;
        this.addBox({x0:cx-rx,x1:cx+rx,y0:cy-ry,y1:cy+ry,h:RAIL_HEIGHT,o:{cx,cy,ux,uy,hl,hw:.18}});
      }
    }
    this.sea = city.edge === 'sea';
    this.inland=city.inland;
    this.ponds = city.ponds;
    // Walk-in buildings: their room's walls (with the door gap), furniture and the solid rest,
    // instead of one solid box.
    const open = new Set(city.interiors.map((i) => i.building));
    // A turned building (a hand-made map) carries its exact box.
    city.buildings.forEach((b, bi) => { if (!open.has(bi)) this.addBox({ ...b.rect, h: b.h, ...(b.obb ? { o: b.obb } : {}) }); });
    city.interiors.forEach((i, k) => {
      for (const w of i.walls) this.interiorBox(w.rect, w.h);
      for (const p of i.props) if (solidProp(p.kind, p.on)) this.interiorBox(p.rect, p.h);
      if (i.vault) this.addBox({ ...i.vault.door, h: 3.2, gate: k });
      // Upper floors, out in their strips east of the map (world/levels.ts).
      for (const fl of i.floors) {
        for (const w of fl.walls) this.interiorBox(w.rect, w.h);
        for (const p of fl.props) if (solidProp(p.kind, p.on)) this.interiorBox(p.rect, p.h);
      }
    });
    for (const court of city.garageBlocks ?? []) for (const g of court.homes) {
      this.addBox({ ...g.shell, z0: GARAGE_CLEARANCE, h: 3.15, garage: true });
    }
    for (const o of city.obstacles) {
      if (o.fenceKey && o.kind === 'fence' && !o.obb) {
        for (const run of fenceRuns(o)) {
          this.fences.set(run.id, run);
          this.addBox({ ...run, fence: run });
        }
      } else this.addBox({ ...o.rect, h: o.h, ...(o.obb ? { o: o.obb } : {}) });
    }
    // A friend's card table out in the yard (world/tables.ts; tables indoors are their room's props).
    for (const t of city.tables) if (t.yard) this.addBox({ ...t.rect, h: 0.8 });
    // Payphone booths are solid (they don't get knocked over): the booth's body, square to the curb,
    // from its back panel to just in front of the phone (render/booths.ts draws it).
    for (const b of gangSpots(city).booths) {
      const c = Math.round(Math.cos(b.angle)), s = Math.round(Math.sin(b.angle));
      const cx = b.x + c * 0.125, cy = b.y + s * 0.125, hx = c ? 0.28 : 0.47, hy = c ? 0.47 : 0.28;
      this.addBox({ x0: cx - hx, y0: cy - hy, x1: cx + hx, y1: cy + hy, h: 2.5 });
    }
    for (const t of city.trees) this.addCircle({ x: t.x, y: t.y, r: TRUNK_R, h: 7 });
    // Open country's rock: round columns, boulders (world/landforms.ts).
    for (const r of city.rocks) this.addCircle({ x: r.x, y: r.y, r: r.r, h: r.h });
    // Fixtures (world/fixtures.ts): a footprint, a trunk, or a corral's rails with its gate open.
    for (const f of city.fixtures) {
      const spec = FIXTURES[f.spec], h = spec.height;
      if (spec.solid === 'box') this.addBox({ ...fixtureRect(f), h });
      else if (spec.solid === 'ring') for (const s of ringSides(f)) this.addBox({ ...s, h: Math.min(h, 1.6) });
      else if (typeof spec.solid === 'number') this.addCircle({ x: f.x, y: f.y, r: spec.solid, h });
    }
    // An elevated railway (world/ways.ts): its columns and stair towers on the street.
    const ways = wayCollision(city, (x, y) => this.boatWater(x, y));
    for (const b of ways.boxes) this.addBox(b);
    for (const c of ways.circles) this.addCircle(c);
    // Homeless camps under it (world/campProps.ts): shelters, gear, the burn barrel.
    for (const camp of city.camps ?? []) {
      for (const p of camp.props) {
        const s = campSolid(camp, p);
        if (s && 'r' in s) this.addCircle(s); else if (s) this.addBox(p.spot === undefined ? s : { ...s, shelter: p });
      }
    }
    // Roof doors' stair housings (world/roofDoors.ts): walls up on the roof, solid to anyone up there.
    for (const d of roofDoors(city)) this.addBox({ ...d.house, h: d.h + d.tall, z0: d.h });
    this.doors = new DoorWorld(doorsOf(city));
    for (const b of this.doors.boxes()) this.addBox(b);
    this.stairs = new StairIndex(city);
    this.hedges = new Hedges(city);
    this.stamp = new Uint32Array(this.boxList.length);
    this.stampC = new Uint32Array(this.circles.length);
    // Roofs, by the blocks each building is drawn as (world/massing.ts: a tower's podium and shaft
    // are separate roofs). Walk-in buildings are walls round an open room, so their collision boxes
    // have no roof of their own. What a helicopter can set down on.
    city.buildings.forEach((b, bi) => {
      for (const m of massesFor(b, city.seed, bi)) {
        // A house's pitched roof: it sits on the ridge, half a meter or so above the eaves.
        const id = this.roofs.push({ ...m.r, h: m.h + (m.kind === KIND.house ? 0.8 : 0), bi, ...(m.o ? { o: m.o } : {}) }) - 1;
        const [i0, j0, i1, j1] = StaticWorld.cellRange(m.r.x0, m.r.y0, m.r.x1, m.r.y1);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= Math.min(i1, RX - 1); i++) this.roofCells[j * RX + i].push(id);
      }
    });
    for (const court of city.garageBlocks ?? []) for (const g of court.homes) {
      const r = g.shell;
      const id = this.roofs.push({ ...r, h: 3.15, bi: city.interiors[g.room].building }) - 1;
      const [i0, j0, i1, j1] = StaticWorld.cellRange(r.x0, r.y0, r.x1, r.y1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.roofCells[j * RX + i].push(id);
    }
    // Perches: what's low and broad enough to climb up onto and stand on (a crate, a pump island, a
    // rock, a fountain's rim: sim/parkour.ts), as roofs no building owns.
    for (const o of city.obstacles) {
      const r = o.rect;
      if (o.obb || o.h > PERCH_MAX || o.h < 0.5 || Math.min(r.x1 - r.x0, r.y1 - r.y0) < PERCH_SIDE) continue;
      const id = this.roofs.push({ ...r, h: o.h, bi: -1 }) - 1;
      const [i0, j0, i1, j1] = StaticWorld.cellRange(r.x0, r.y0, r.x1, r.y1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= Math.min(i1, RX - 1); i++) this.roofCells[j * RX + i].push(id);
    }
  }

  /** The same banks and timber decks used by pedestrian movement and rendering. */
  private shore: ReturnType<typeof waterfront>;
  private docks: ReturnType<typeof dockRect>[];
  private sea = true;
  private inland?:Inland[];
  private ponds: { x0: number; y0: number; x1: number; y1: number }[] = [];

  /** Water a boat can be on: the sea round the island, the whole river, under the bridges too (a
   *  boat goes under the deck: from above, the bridge hides it), and ponds. Upper-floor strips are dry. */
  boatWater(x: number, y: number, level?: number): boolean {
    if(this.launchMap?.city.geography?.valley){
      const d=riverDistance(this.launchMap.city,x,y);
      if(d> -5)return bed(d)<(level??seaHeight(this.launchMap.city));
    }
    if(this.launchMap && onLand(this.launchMap.city,x,y))return false;
    if (x >= MAP_W || y >= MAP_H || x < 0 || y < 0)
      return this.sea && offshore(x,y) <= SEA_MARGIN;
    const { lo, hiX, hiY, river } = this.shore;
    const outside = x < lo || x > hiX || y < lo || y > hiY;
    if(this.launchMap&&(outside||river&&y>river.y0&&y<river.y1)){
      const deck=this.launchMap.marinaHeight(x,y);
      if(deck!==undefined){
        // Only a ramp may submerge. A floating pier rises with the tide.
        const ramp=level!==undefined && this.launchMap.marinas.some(m=>rectContains(m.ramp,x,y));
        return deck<(ramp ? level : seaHeight(this.launchMap.city));
      }
      const bed=outside?beachBed(this.launchMap.city,x,y):bankBed(this.launchMap,x,y);
      if(bed!==undefined&&bed>=(level ?? seaHeight(this.launchMap.city)))return false;
    }
    if (outside || (river && y > river.y0 && y < river.y1))
      return (!outside || this.sea) && !this.docks.some(d => rectContains(d, x, y));
    return !!inlandAt(this.inland,x,y) || this.ponds.some((p) => x > p.x0 && x < p.x1 && y > p.y0 && y < p.y1);
  }

  /** The ground's height at a point, and its rise per meter heading along (dx, dy). */
  private platformHeight(x: number, y: number): number {
    return (this.grades?.surface(x,y)??0)+(this.launchMap?coastLift(this.launchMap,x,y):0)+(this.ramp ? rampHeight(this.ramp, x, y) : 0) + (this.dock ? dockHeight(this.dock, x, y) : 0);
  }
  groundAt(x: number, y: number): number {
    const map = this.launchMap, river = map?.river;
    const deck = map && (map.city.geography?.valley || river && y >= river.y0 && y <= river.y1) ? streetLift(map, x, y) : 0;
    return groundZ(this.terrain, x, y) + this.platformHeight(x, y) + deck;
  }
  flightFloor(x: number, y: number): number {
    return groundZ(this.terrain, x, y) + this.platformHeight(x, y)
      + (this.launchMap ? streetLift(this.launchMap, x, y) : 0);
  }
  gradeAt(x: number, y: number, dx: number, dy: number): number {
    const slope = grade(this.terrain, x, y, dx, dy);
    if (!this.platformHeight(x, y)) return slope;
    return slope + this.platformHeight(x + dx / 2, y + dy / 2) - this.platformHeight(x - dx / 2, y - dy / 2);
  }
  /** How banked the track is here (0-1): a speedway's turns (world/circuitTrack.ts); 0 anywhere else. */
  bankAt(x: number, y: number): number {
    for (const c of this.circuits) {
      const [u, w] = toCircuit(c, x, y), b = ovalBank(circuitSpec(c).oval, u, w);
      if (b) return b;
    }
    return 0;
  }
  /** Holds a body that moved from (px, py) back from a cliff (world/terrain.ts); the push-back normal. */
  cliff(b: { x: number; y: number }, px: number, py: number): { nx: number; ny: number } | null { return cliff(this.terrain, b, px, py); }

  private roofs: (Box2 & { bi: number })[] = [];
  private roofCells: number[][] = Array.from({ length: RX * N }, () => []);

  /** Height of what's under a point on the street map: the highest roof whose footprint holds it at
   *  least `inset` meters in from the edge, else 0 (the street). Upper-floor strips have no roofs. */
  floorAt(x: number, y: number, inset = 0): number {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 0;
    let top = 0;
    for (const id of this.roofCells[Math.floor(y / CELL) * RX + Math.floor(x / CELL)]) {
      const r = this.roofs[id];
      if (r.h > top && (r.o ? inObb(r.o, x, y, inset) : x >= r.x0 + inset && x <= r.x1 - inset && y >= r.y0 + inset && y <= r.y1 - inset)) top = r.h;
    }
    return top;
  }

  /** The building (index) whose roof is under a point, if any (as floorAt). */
  roofAt(x: number, y: number, inset = 0): number {
    if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return -1;
    let best = -1, top = 0;
    for (const id of this.roofCells[Math.floor(y / CELL) * RX + Math.floor(x / CELL)]) {
      const r = this.roofs[id];
      if (r.h > top && (r.o ? inObb(r.o, x, y, inset) : x >= r.x0 + inset && x <= r.x1 - inset && y >= r.y0 + inset && y <= r.y1 - inset)) { top = r.h; best = r.bi; }
    }
    return best;
  }

  private static cellRange(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
    return [cellX(x0), cellY(y0), cellX(x1), cellY(y1)];
  }

  private cover(x0: number, y0: number, x1: number, y1: number): void {
    const left = Math.max(0, Math.floor(x0)), right = Math.min(MAP_W - 1, Math.floor(x1));
    if (left > right) return;
    const first = left >>> 5, last = right >>> 5;
    for (let j = Math.max(0, Math.floor(y0)); j <= y1 && j < MAP_H; j++) {
      for (let i = first; i <= last; i++) {
        this.occupied[j * WORDS + i] |= (i === first ? -1 << (left & 31) : -1) &
          (i === last ? 0xffffffff >>> (31 - (right & 31)) : -1);
      }
    }
  }

  // Only reject a whole pose before its first contact. Corrections can push it into
  // other shapes, so subsequent contacts still use the original order and bounds.
  vacant(x0: number, y0: number, x1: number, y1: number): boolean {
    if (x0 < 0 || y0 < 0 || x1 >= MAP_W || y1 >= MAP_H) return false;
    const word = x0 >>> 5;
    // A car straddling a 32 m word boundary can still be in empty space.
    const last = x1 >>> 5;
    if (word !== last) {
      if (last !== word + 1) return false;
      const left = -1 << (x0 & 31), right = 0xffffffff >>> (31 - (x1 & 31));
      for (let y = Math.floor(y0); y <= y1; y++) {
        const i = y * WORDS + word;
        if ((this.occupied[i] & left) || (this.occupied[i + 1] & right)) return false;
      }
      return !this.placed.hasCandidates(x0, y0, x1, y1);
    }
    const mask = (-1 << (x0 & 31)) & (0xffffffff >>> (31 - (x1 & 31)));
    for (let y = Math.floor(y0); y <= y1; y++) if (this.occupied[y * WORDS + word] & mask) return false;
    return !this.placed.hasCandidates(x0, y0, x1, y1);
  }

  // The many plain walls and chairs have no per-box state. Copy their
  // coordinates straight into packed storage without a temporary object.
  private interiorBox(r: Rect, h: number): void {
    if (!this.compact) { this.indexBox(r, this.boxList.push({ ...r, h }) - 1); return; }
    const id = this.boxList.length++;
    const a = this.packed[id >>> 12] ??= new Float64Array(4096 * 5), i = (id & 4095) * 5;
    a[i] = r.x0; a[i + 1] = r.y0; a[i + 2] = r.x1; a[i + 3] = r.y1; a[i + 4] = h;
    this.indexBox(r, id);
  }

  private addBox(b: Box2): void {
    if (this.compact && !b.fence && !b.shelter && b.door === undefined && b.gate === undefined && b.z0 === undefined && !b.o) {
      this.interiorBox(b, b.h);
    } else this.indexBox(b, this.boxList.push(b) - 1);
  }

  private indexBox(b: Rect, id: number): void {
    if (b.x0 < MAP_W) this.cover(b.x0, b.y0, b.x1, b.y1);
    const i0 = cellX(b.x0), i1 = cellX(b.x1), j0 = cellY(b.y0), j1 = cellY(b.y1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (this.boxCells[j * NX + i] ??= []).push(id);
  }

  private addCircle(c: Circle2): void {
    this.cover(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r);
    const id = this.circles.push(c) - 1;
    const [i0, j0, i1, j1] = StaticWorld.cellRange(c.x - c.r, c.y - c.r, c.x + c.r, c.y + c.r);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (this.circleCells[j * NX + i] ??= []).push(id);
  }

  /** Calls fn for each box/circle overlapping the query rect (each once). */
  near(x0: number, y0: number, x1: number, y1: number, box: (b: Box2) => void, circle?: (c: Circle2) => void, doors = this.withDoors): void {
    const q = ++this.q;
    const i0 = cellX(x0), j0 = cellY(y0), i1 = cellX(x1), j1 = cellY(y1);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (const id of this.boxCells[j * NX + i] ?? EMPTY_CELL) {
          if (this.stamp[id] === q) continue;
          this.stamp[id] = q;
          const b = this.boxAt(id);
          if (b.fence?.down || b.shelter?.cleared) continue;
          if (b.gate !== undefined && this.openGates.has(b.gate)) continue; // an open vault door
          if (b.door !== undefined && (!doors || this.doors.swing[b.door])) continue;
          box(b);
        }
        if (!circle) continue;
        for (const id of this.circleCells[j * NX + i] ?? EMPTY_CELL) {
          if (this.stampC[id] === q) continue;
          this.stampC[id] = q;
          circle(this.circles[id]);
        }
      }
    }
    this.placed.near(x0, y0, x1, y1, box);
  }

  /** Clearance above a cylinder's feet, including ceilings and the undersides of raised boxes. */
  headroomAt(x: number, y: number, foot: number, r = 0.35): number {
    let top = this.overhead.above(x, y, foot, r);
    this.near(x - r, y - r, x + r, y + r, (b) => {
      if (b.z0 === undefined || b.z0 <= foot) return;
      const dx = x - Math.max(b.x0, Math.min(b.x1, x)), dy = y - Math.max(b.y0, Math.min(b.y1, y));
      if (b.o ? !!circleVsObb2(x, y, r, b.o) : dx * dx + dy * dy <= r * r) top = Math.min(top, b.z0);
    }, () => {});
    return top - foot;
  }

  /** Pushes a circle out of static geometry taller than z (`doors`: shut doors too, for someone
   *  walking; a probe for a way through leaves them out). Mutates p; returns the last hit or null. */
  resolveCircle(p: { x: number; y: number }, r: number, z = 0, doors = false): Hit | null {
    if (this.vacant(p.x - r, p.y - r, p.x + r, p.y + r)) return null;
    return this.separateCircle(p, r, z, doors);
  }

  private separateCircle(p: { x: number; y: number }, r: number, z: number, doors: boolean): Hit | null {
    let hit: Hit | null = null;
    this.withDoors = doors;
    this.near(p.x - r, p.y - r, p.x + r, p.y + r, (b) => {
      if (p.x + r < b.x0 || p.x - r > b.x1 || p.y + r < b.y0 || p.y - r > b.y1 || clearOf(b, z)) return;
      if (b.o) {
        const h = circleVsObb2(p.x, p.y, r, b.o);
        if (h) { p.x += h.nx * h.depth; p.y += h.ny * h.depth; hit = h; }
        return;
      }
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cy = Math.max(b.y0, Math.min(p.y, b.y1));
      let dx = p.x - cx, dy = p.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 >= r * r) return;
      if (d2 > 1e-9) {
        const d = Math.sqrt(d2);
        dx /= d; dy /= d;
        p.x += dx * (r - d); p.y += dy * (r - d);
        hit = { nx: dx, ny: dy, depth: r - d };
      } else {
        // Center inside the box: exit through the nearest face.
        const l = p.x - b.x0, rr = b.x1 - p.x, t = p.y - b.y0, bt = b.y1 - p.y;
        const m = Math.min(l, rr, t, bt);
        if (m === l) { p.x = b.x0 - r; hit = { nx: -1, ny: 0, depth: m + r }; }
        else if (m === rr) { p.x = b.x1 + r; hit = { nx: 1, ny: 0, depth: m + r }; }
        else if (m === t) { p.y = b.y0 - r; hit = { nx: 0, ny: -1, depth: m + r }; }
        else { p.y = b.y1 + r; hit = { nx: 0, ny: 1, depth: m + r }; }
      }
    }, (c) => {
      if (c.h <= z) return;
      const dx = p.x - c.x, dy = p.y - c.y, rr = r + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr || d2 < 1e-9) return;
      const d = Math.sqrt(d2);
      p.x += (dx / d) * (rr - d); p.y += (dy / d) * (rr - d);
      hit = { nx: dx / d, ny: dy / d, depth: rr - d };
    });
    this.withDoors = false;
    return hit;
  }

  /**
   * Separates an oriented box (center, angle, half extents) from static geometry.
   * Mutates o; returns the deepest contact normal (pointing away from the obstacle).
   */
  resolveObb(o: { x: number; y: number; angle: number }, hl: number, hw: number, z = 0, strike?: FenceStrike, height = 0): Hit | null {
    const c = Math.cos(o.angle), s = Math.sin(o.angle);
    const ex = Math.abs(c) * hl + Math.abs(s) * hw, ey = Math.abs(s) * hl + Math.abs(c) * hw;
    if (this.vacant(o.x - ex, o.y - ey, o.x + ex, o.y + ey)) return null;
    return this.separateBox(o, hl, hw, z, c, s, ex, ey, strike, height);
  }

  private separateBox(o: { x: number; y: number }, hl: number, hw: number, z: number,
      c: number, s: number, ex: number, ey: number, strike: FenceStrike | undefined, height: number): Hit | null {
    let worst: Hit | null = null;
    for (let pass = 0; pass < 2; pass++) {
      this.near(o.x - ex - 1, o.y - ey - 1, o.x + ex + 1, o.y + ey + 1, (b) => {
        // Bounds first (a turned building's rect is its bounds, so the early out holds for it too).
        if ((b.garage && height > 0 ? z >= b.h || z + height <= GARAGE_CLEARANCE : clearOf(b, z)) || o.x + ex < b.x0 || o.x - ex > b.x1 || o.y + ey < b.y0 || o.y - ey > b.y1) return;
        const h = b.o ? obbVsObb2(o.x, o.y, c, s, hl, hw, b.o) : obbVsAabb(o.x, o.y, c, s, hl, hw, b);
        if (!h || (b.fence && strike?.touch(b.fence))) return;
        o.x += h.nx * h.depth; o.y += h.ny * h.depth;
        if (!worst || h.depth > worst.depth) worst = h;
      }, (ci) => {
        if (ci.h <= z || Math.abs(o.x - ci.x) > ex + ci.r || Math.abs(o.y - ci.y) > ey + ci.r) return;
        const h = obbVsCircle(o.x, o.y, c, s, hl, hw, ci);
        if (!h) return;
        o.x += h.nx * h.depth; o.y += h.ny * h.depth;
        if (!worst || h.depth > worst.depth) worst = h;
      });
      if (!worst) break; // No correction to the pose, so a second pass would test the same geometry.
    }
    return worst;
  }

  /** First static hit along a segment at height z above the ground at each end (t: the fraction
   *  along it): a box or circle taller than z, or a rise of ground between the ends. A shut door
   *  stops it (sight, bullets) unless `doors` is false (a probe for a way through). */
  raycast(x0: number, y0: number, x1: number, y1: number, z = 1.2, doors = true, raisedGap = 0.5): RayHit | null {
    this.withDoors = doors;
    const hit = this.raycastFlat(x0, y0, x1, y1, z, raisedGap);
    this.withDoors = false;
    const g = terrainHit(this.terrain, x0, y0, x1, y1, z, hit ? hit.t : 1, this.grades?.district?.mountains);
    if (g === null) return hit;
    const len = Math.hypot(x1 - x0, y1 - y0) || 1;
    return { t: g, nx: -(x1 - x0) / len, ny: -(y1 - y0) / len };
  }

  private raycastFlat(x0: number, y0: number, x1: number, y1: number, z: number, raisedGap: number): RayHit | null {
    const dx = x1 - x0, dy = y1 - y0;
    const out: { best: RayHit | null } = { best: null };
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / CELL));
    for (let k = 0; k < steps; k++) {
      const ta = k / steps, tb = (k + 1) / steps;
      if (out.best && out.best.t < ta) break;
      const ax = x0 + dx * ta, ay = y0 + dy * ta, bx = x0 + dx * tb, by = y0 + dy * tb;
      this.near(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (b) => {
        if (b.h <= z || b.z0 !== undefined && z < b.z0 - raisedGap) return;
        const h = b.o ? rayObb2(x0, y0, dx, dy, b.o) : rayAabb(x0, y0, dx, dy, b);
        if (h && (!out.best || h.t < out.best.t)) out.best = h;
      }, (c) => {
        if (c.h <= z) return;
        const h = rayCircle(x0, y0, dx, dy, c.x, c.y, c.r);
        if (h && (!out.best || h.t < out.best.t)) out.best = h;
      });
    }
    return out.best;
  }
}
