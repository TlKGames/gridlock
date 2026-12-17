// The installed universe's map settings (Universe.world over these defaults: Bayhaven's island).
// Set by installUniverse before any game code loads, so modules may size their grids from them at
// load time. MAP_W / MAP_H / LAND0 / LAND_X1 / LAND_Y1 are re-exported by cityTypes.ts.
//
// A map is MAP_W (east-west, x) by MAP_H (north-south, y): `size` is its height, and its width too
// unless `width` says otherwise (Bayhaven runs on east into the country). Every map fraction a
// universe gives (district seeds, the river, the railway, ...) is a fraction of the height, on both
// axes, so the square part of a wider map is laid out just as a square map would be and what's
// east of it lies past 1.
import type { WorldSpec } from '../packs/types';

export const DEFAULT_WORLD: WorldSpec = {
  size: 2048,
  margin: 80,
  edge: 'sea',
  river: { at: 0.6, width: 76 },
  spacing: { near: 74, far: 134 },
  arterialEvery: 4,
  ground: '#b7b4ab',
  modern: true,
};

/** The world spec in force. */
export const WORLD: WorldSpec = { ...DEFAULT_WORLD };
/** The map's width (x, east-west) and height (y, north-south), meters. */
export let MAP_W = DEFAULT_WORLD.size;
export let MAP_H = DEFAULT_WORLD.size;
/** The land inside the margin: x and y from LAND0 to LAND_X1 / LAND_Y1. */
export let LAND0 = DEFAULT_WORLD.margin;
export let LAND_X1 = DEFAULT_WORLD.size - DEFAULT_WORLD.margin;
export let LAND_Y1 = DEFAULT_WORLD.size - DEFAULT_WORLD.margin;
/** The longer side (grids and bounds that want one number). */
export let MAP_SPAN = DEFAULT_WORLD.size;

// Keep the upper-floor and viaduct strips synchronized with the installed
// map, even when a tool imports levels before loading its universe.
export const MAX_FLOORS = 8, MAX_WAYS = 3;
const floorBand = (width: number) => width <= 2560 ? 2560 : Math.ceil((width + 512) / 256) * 256;
export let LEVEL_BAND = floorBand(MAP_W);
export let WORLD_X = MAP_W + LEVEL_BAND * (MAX_FLOORS + MAX_WAYS);

export function installWorld(w: Partial<WorldSpec> | undefined): void {
  // Clear what the last universe set first: an optional setting it had (Bayhaven's railway) must
  // not carry over into one that leaves it out.
  for (const k of Object.keys(WORLD)) delete (WORLD as unknown as Record<string, unknown>)[k];
  Object.assign(WORLD, DEFAULT_WORLD, w ?? {});
  MAP_H = WORLD.size;
  MAP_W = WORLD.width ?? WORLD.size;
  LEVEL_BAND = floorBand(MAP_W);
  WORLD_X = MAP_W + LEVEL_BAND * (MAX_FLOORS + MAX_WAYS);
  MAP_SPAN = Math.max(MAP_W, MAP_H);
  LAND0 = WORLD.margin;
  LAND_X1 = MAP_W - WORLD.margin;
  LAND_Y1 = MAP_H - WORLD.margin;
}

/** Whether (x, y) is on the map at all (margin included). */
export const onMap = (x: number, y: number): boolean => x >= 0 && y >= 0 && x <= MAP_W && y <= MAP_H;
