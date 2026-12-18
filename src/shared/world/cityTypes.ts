import type { Rect } from '../math';
import type { GenUse } from '../packs/types';
import type { Interior } from './interiors';
import type { Way } from './wayTypes';
import type { Railway } from './railgen';
import type { TableSpot } from './tables';
import type { Terrain } from './terrain';
import type { AuthoredMap, Obb2, Pt, Surface } from './mapTypes';

/** Map size and the land's edges come from the installed universe (worldSpec.ts). */
export { LAND0, LAND_X1, LAND_Y1, MAP_H, MAP_SPAN, MAP_W, onMap } from './worldSpec';
export const LANE_W = 3.6;
export const CURB_BAY_LENGTH = 6.6;
export const PARK_W = 2.4;
export const SIDEWALK_W = 3;
export const RIVER_W = 76;

/** Facing directions for lot fronts. */
export const Dir = { N: 0, E: 1, S: 2, W: 3 } as const;
export type Dir = 0 | 1 | 2 | 3;
export const DIR_VEC: ReadonlyArray<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export interface RoadLine {
  highway?: boolean;
  pos: number;          // center coordinate (x for vertical lines, y for horizontal)
  width: number;
  lanes: number;        // per direction
  parking: boolean;     // parking lane on each curb
  arterial: boolean;
  /** Not a street: an elevated railway's corridor through the middle of a row of blocks (world/
   *  corridors.ts, railgen.ts), the blocks either side backing onto it. */
  rail?: boolean;
  /** A back alley (world/alleys.ts): one narrow lane through the blocks that want one, no sidewalks;
   *  blocks that don't want one span it. */
  alley?: boolean;
}

/** A back alley's paved width, wall to wall (world/alleys.ts). */
export const ALLEY_W = 6;

export interface RoadNode {
  id: number;
  i: number; j: number;
  x: number; y: number;
  segs: number[];
  lights: boolean;
  stopAxis?: 'all' | 'h' | 'v';
  wv: number;           // width of the vertical road through this node
  wh: number;           // width of the horizontal road through this node
}

export interface Segment {
  highway?: boolean;
  id: number;
  axis: 'h' | 'v';      // h runs along x, v runs along y
  a: number; b: number; // node ids; a is west/north of b
  x0: number; y0: number; x1: number; y1: number;
  width: number;
  lanes: number;
  parking: boolean;
  bridge: boolean;
  /** Along-road limits of a raised span with flat approaches at legacy intersections. */
  ramps?: { start: number; end: number };
  /** A trail through open country: a dirt road, no markings (roadgen.ts). */
  trail?: boolean;
  /** A back alley (world/alleys.ts): one narrow lane both ways, no sidewalks. */
  alley?: boolean;
  /** A hand-made map's road (world/authored.ts) runs at any angle: its unit direction from a to b
   *  (`axis` is then only the nearer of the two), what it's made of and its sidewalks. Generated
   *  roads leave these out and run exactly along their axis. */
  ux?: number; uy?: number;
  surface?: Surface;
  sidewalk?: number;
  name?: string;
}

/** `wild`: open country (zone layout 'wild'): ground, rock formations, ponds. `fleet`: a delivery
 *  fleet's van lot (world/fleetLot.ts). `airfield`: an airport's airside, mown grass under its
 *  runway, taxiways and apron (world/airportLots.ts). `camp`: a homeless camp under an elevated
 *  railway (world/camps.ts): in the railway's corridor, not one of its block's lots. `reserve`: a
 *  plot kept for a place still to come (world/reserves.ts), open ground. */
export type LotUse = 'building' | 'parking' | 'plaza' | 'yard' | 'park' | 'containers' | 'pad' | 'wild' | 'fleet' | 'airfield' | 'camp' | 'reserve';
/** Open ground people go and spend time on (server outings.ts, ai/commute.ts). */
export const OPEN_AIR: LotUse[] = ['park', 'plaza'];

export interface Building {
  rect: Rect;
  h: number;
  wall: string;
  roof: string;
  kind: 'block' | 'tower' | 'house' | 'warehouse' | 'hangar';
  windows: number;
  sign?: string;
  lot: number;
  /** A building drawn by a generator (render/rural/: 'farmhouse', 'barn', 'cellblock', ...) instead
   *  of as city masses. One of several on its lot (a farmyard's, a site's) has its own `front`
   *  (toward the road, or the site's front) and walk-in `use` (world/buildingUse.ts; 'none' for no
   *  way in); a place's own (ServiceSpec.gen) keeps its lot's. */
  gen?: string;
  front?: Dir;
  use?: GenUse;
  /** Land use for an unassigned regional block, shared by housing and floor plans. */
  planned?: boolean;
  spacious?: boolean;
  /** Minimum wall height needed under a pitched roof for the generated floors. */
  eaves?: number;
  singleSpan?: boolean;
  occupancy?: 'office'|'flats'|'workshop';
  /** Turned to any angle (a hand-made map): the exact box; `rect` then bounds it. */
  obb?: Obb2;
}

export interface Lot {
  courtYard?: Rect;
  id: number;
  rect: Rect;
  block: number;
  zone: number;
  use: LotUse;
  building?: Building;
  front: Dir | -1;      // side facing a street, -1 for interior lots
  /** Its front faces a back alley, not a street (world/alleys.ts). */
  alley?: boolean;
  door?: { x: number; y: number };
  pad?: { x: number; y: number; angle: number };
  service?: number;     // SERVICES index
  property?: number;    // PROPERTIES index
  propertyId?: number;  // index into City.properties
  /** The radio studio here (STUDIOS index; world/placegen.ts). */
  studio?: number;
  name?: string;
  /** The campus service (SERVICES index) this lot's shed was laid out for (world/campus.ts). */
  campus?: number;
  /** A town square's green (SQUARES index; world/squares.ts): a park lot laid out as a square. */
  square?: number;
  /** Its front looks across the street onto this square (SQUARES index): civic buildings go here. */
  facesSquare?: number;
  /** Its building has a portico on its front (ServiceSpec.front; world/portico.ts). */
  portico?: true;
  /** A harbor's lot (world/harbourLots.ts): on the quay row facing the water, or the row behind;
   *  `premises` what it was laid out for (its zone's ZoneSpec.premises index). */
  harbour?: 'quay' | 'back';
  premises?: number;
  /** A compact fish market retrofitted into an ordinary commercial frontage. */
  marketInfill?: true;
  /** An airport's lot (world/airportLots.ts): what it was laid out for. No shop or home takes it. */
  airport?: 'airfield' | 'terminal' | 'tower' | 'hangar' | 'cargo' | 'landside';
  /** A terminal's gates: one door onto the apron for each stand (world/terminalLayout.ts). */
  gates?: number;
  /** Kept for a place still to come (RESERVES index; ReserveSpec): open ground, no shop or home. */
  reserve?: number;
}

export interface Block {
  frontage?: number; // avenue segment serving a parcel outside the grid
  court?: import('./garageBlock').GarageBlock;
  id: number;
  rect: Rect;           // curb outline (sidewalk outer edge)
  zone: number;
  district: number;
  lots: number[];
  /** A run of blocks one campus service fills (SERVICES index; world/campus.ts). */
  campus?: number;
  /** A town square fills it (SQUARES index; world/squares.ts). */
  square?: number;
  /** A plot kept for a place still to come fills it (RESERVES index; world/roadgen.ts). */
  reserve?: number;
}

export interface Tree { x: number; y: number; r: number }

/** A placed fixture (world/fixtures.ts): FIXTURES index, its center, a quarter `turn` (0: its front
 *  faces east, 1 south, 2 west, 3 north), and its color (for 'body' parts). */
export interface Fixture { lot?: number; spec: number; x: number; y: number; turn: 0 | 1 | 2 | 3; color: string }

/** Rock in open country (solid, round in plan): a butte or mesa's columns (`mesa`: sheer sides,
 *  flat top), or a lump or boulder; `v` picks one of the drawn shapes. */
export interface Rock { x: number; y: number; r: number; h: number; color: string; mesa: boolean; v: number }

export interface Obstacle {
  /** Explicitly destructible scenery only. Unmarked perimeters stay solid. */
  fenceKey?: string;
  rect: Rect;
  h: number;
  color: string;
  // pump islands, sign poles: gas stations; rock: open country's buttes and outcrops, cliffs at the edge
  // fountain: a park's basin (world/parkLayout.ts); zoo: a zoo's railings and pen barriers (world/grounds.ts),
  // both drawn from Blender models by their own renderers (render/parkView.ts, zooView.ts); harbour: a
  // harbor's light (world/harbour.ts, render/harbourView.ts); portico: a civic building's columns
  // (world/portico.ts, render/civicView.ts); tank: an airport fuel farm's (round in its rect:
  // world/airportLots.ts, render/airportView.ts); ranch, works: a ranch's or a rendering works' fences
  // and buildings (world/ranch.ts, knacker.ts), drawn by the grounds' view (render/zooView.ts) like a zoo's;
  // country: a farm's buildings and a junkyard's wrecks and shack (world/farms.ts, junkyard.ts), plain
  // boxes until their models are in; depot: a city works yard's barn, dome, pumps, sign and chain-link
  // (world/worksGrounds.ts), drawn by render/worksView.ts
  // walled: a walled site's fences, gate, towers and yard pieces (world/walledSite.ts), drawn from
  // models by render/walledView.ts
  // rink: a park skating rink's boards and skate hut (world/rinks.ts), drawn by render/rinkView.ts
  kind: 'container' | 'fence' | 'wall' | 'crane' | 'pump' | 'pole' | 'rock' | 'fountain' | 'zoo' | 'ranch' | 'works' | 'harbour' | 'portico' | 'tank' | 'country' | 'depot' | 'walled' | 'rink';
  /** Turned to any angle: the exact box; `rect` bounds it. */
  obb?: Obb2;
}

export interface ParkSpot { garage?: boolean; x: number; y: number; angle: number; zone: number; lot?: number }

export interface Place {
  id: number;
  lot: number;
  verb: string;
  spec: number;         // SERVICES or PROPERTIES index
  x: number; y: number; // door / trigger point
  pad?: { x: number; y: number; angle: number };
  name: string;
  /** Walk-in places: where you stand inside to do business (instead of at the door). */
  counter?: { x: number; y: number };
  /** Walk-in businesses with a back room: where the owner does the books (safe, pay-off, meetings). */
  desk?: { x: number; y: number };
  /** A gun shop's workbench: where you work on your guns (hud/gunsmith.ts). */
  bench?: { x: number; y: number };
  /** A lift stop's floors by name, ground first, where it has no roof to go up to (a barn's ladder:
   *  Interior.floorNames; hud/places.ts). */
  floors?: string[];
}

export interface City {
  region?: import('../regions').Region;
  inland?: import('./waterways').Inland[];
  exits?: import('./frontier').Exit[];
  islands?: import('./riverIslands').Island[];
  geography?: import('./geography').CityPlan;
  landscape?: import('../landscape').Landscape;
  suburbanLayout?: 1 | 2;
  garageBlocks?: import('./garageBlock').GarageBlock[];
  seed: number;
  xs: RoadLine[];       // vertical roads (pos = x)
  ys: RoadLine[];       // horizontal roads (pos = y)
  riverRow: number;     // cell row index that is river (-1: no river)
  /** Still water in open country (ponds): water like the river. */
  ponds: Rect[];
  /** What lies past the land: sea all round, or cliffs (solid). */
  edge: 'sea' | 'cliffs';
  /** Sand out into the sea off the quay (world/beaches.ts). */
  beaches?: import('./beaches').Beach[];
  /** Fishing harbors off the quay: wharf, piers, breakwater, slipway (world/harbour.ts). */
  harbours?: import('./harbour').Harbour[];
  /** Homeless camps under an elevated railway (world/camps.ts). */
  camps?: import('./camps').Camp[];
  /** Airports: runway, taxiways, apron and stands (world/airportLots.ts). */
  airports?: import('./airportLots').Airport[];
  cellZone: Int16Array; // zone per cell, -1 water
  cellDistrict: Int16Array;
  cellBlock: Int32Array;
  nodes: RoadNode[];
  segs: Segment[];
  blocks: Block[];
  lots: Lot[];
  buildings: Building[];
  obstacles: Obstacle[];
  /** Open country's rock: buttes, mesas, outcrops and boulders (world/landforms.ts). */
  rocks: Rock[];
  /** Churches, water towers, barns, corrals, windmills, cacti... (world/fixtures.ts). */
  fixtures: Fixture[];
  trees: Tree[];
  parking: ParkSpot[];
  services: Place[];
  properties: Place[];
  /** Buildings the radio stations broadcast from (verb 'studio', spec: STUDIOS index). */
  studios: Place[];
  bridges: Rect[];
  /** Continuous deck spanning one or more existing northern grid segments in v3–7 saves. */
  northDeck?: Segment;
  /** Walk-in ground floors (world/interiors.ts). */
  interiors: Interior[];
  /** Raised ways: an elevated railway's viaduct (world/railgen.ts). */
  ways: Way[];
  /** The railway, if the universe has one (world/railgen.ts). */
  railway?: Railway;
  /** Card and casino tables (world/tables.ts). */
  tables: TableSpot[];
  /** Grounds fenced off a park: a zoo and its pens (world/grounds.ts). */
  grounds?: import('./grounds').Grounds[];
  /** Farms on farmland's plots: fields and farmyards (world/farms.ts). */
  farms?: import('./farms').Farm[];
  /** Fenced-in sites on reserved plots: a state prison (world/walledSite.ts). */
  walled?: import('./walledSite').WalledSite[];
  /** Places built on kept plots before they have a service (world/reserveSite.ts): the livestock
   *  auction, the packing plant. */
  sites?: import('./reserveSite').ReserveSite[];
  /** Racing circuits on reserved plots: a speedway (world/circuit.ts). */
  circuits?: import('./circuit').CircuitSite[];
  /** The ground's height in open country (world/terrain.ts); absent: flat. */
  terrain?: Terrain;
  /** Built from a hand-made map (world/authored.ts), not generated: its water, areas and ground,
   *  read by CityMap's lookups and the ground painter. */
  authored?: AuthoredCity;
}

export interface AuthoredCity {
  map: AuthoredMap;
  water: Pt[][];
  /** Areas with the universe's zone and district resolved to indexes. */
  areas: { poly: Pt[]; zone: number; district: number }[];
  defaultZone: number;
  defaultDistrict: number;
}
