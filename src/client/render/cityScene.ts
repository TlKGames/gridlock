import type { Landscape } from '../../shared/landscape';
import {streetGrades} from '../../shared/world/streetGrades';
import {coastLift,tidal} from '../../shared/world/coastHeight';
// The city as drawn: generated from its seed, and everything standing in it (streets, buildings,
// water, the railway, shopfronts, interiors). Built once: the front end's backdrop (front/backdrop.ts)
// shows it behind the menus, and the game takes it over when you join (game/game.ts), so going in
// doesn't build the city a second time. The backdrop builds it a piece at a time (cityBuild) so the
// menus stay live. Direct joins use the same slices to keep socket messages flowing.
import { CityMap, generateCity } from '../../shared/world/city';
import type { City } from '../../shared/world/cityTypes';
import { StaticWorld } from '../../shared/world/collision';
import { loadingDock, dockHeight } from '../../shared/world/launchSurfaces';
import { circuitLift } from '../../shared/world/circuit';
import { raisedPavements, streetLift } from '../../shared/world/pavement';
import { installGroundLift, installTerrain } from '../../shared/world/terrain';
import { installWays } from '../../shared/world/ways';
import { RULES } from '../../shared/packs';
import { buildFuelTanks, JetBridges } from './airportView';
import { CityMeshes } from './cityMeshes';
import { FrozenCity } from './frozenCity';
import { frozen } from './freeze';
import { GameTables } from './gameTables';
import { GasStations } from './gasStations';
import { Graffiti } from './graffiti';
import { paintCityGround } from './groundPaint';
import { Ground } from './ground';
import { Gulls } from './gulls';
import { HolidayView } from './holidayView';
import { Interiors } from './interiors';
import { RailwayView } from './railway';
import { RinkView } from './rinkView';
import { Stage } from './scene';
import { Storefronts } from './storefronts';
import { Tumbleweeds } from './tumbleweeds';
import { Water } from './water';

export interface CityScene {
  seed: number;
  city: City;
  map: CityMap;
  statics: StaticWorld;
  stage: Stage;
  ground: Ground;
  tumbleweeds: Tumbleweeds;
  gulls: Gulls;
  meshes: CityMeshes;
  railway: RailwayView;
  water: Water;
  storefronts: Storefronts;
  gas: GasStations;
  /** December's lights, wreaths and trees (render/holidayView.ts). */
  holiday: HolidayView;
  /** The parks' skating rinks, ice or court by the month (render/rinkView.ts). */
  rinks: RinkView;
  interiors: Interiors;
  jetBridges: JetBridges;
}

/** The city as far as it can be seen from outside: everything but the collision world and the rooms
 *  (which start hidden, render/interiors.ts). */
export type CityView = Omit<CityScene, 'statics' | 'interiors'>;

/** Builds the city a piece at a time: it yields null between pieces, the view once everything you can
 *  see from outside is built (it can be drawn from then on), and returns the whole scene. The rooms
 *  come last: their tables are the furniture models (render/models.ts), so those must be in by then. */
export function* cityBuild(seed: number, canvas: HTMLCanvasElement, suburbanLayout: 1 | 2 = 2, landscape?: Landscape): Generator<CityView | null, CityScene, void> {
  const city = generateCity(seed, { suburbanLayout, landscape });
  installWays(city.ways);
  installTerrain(city.terrain);
  const map = new CityMap(city);
  // The road a curb's height below the land (world/pavement.ts): everything on it stands on it, the
  // street props and trees built just below included.
  // A speedway's banked turns stand up off the flat too (world/circuit.ts).
  const grades=streetGrades(map);
  const street = raisedPavements(map) ? (x: number, y: number) => streetLift(map, x, y) : null, circuits = city.circuits ?? [];
  const dock = loadingDock(city);
  installGroundLift(circuits.length || dock || tidal(city) ? (x, y) => (street ? street(x, y) : 0)
    + grades.surface(x,y) + coastLift(map,x,y) + circuitLift(circuits, x, y) + (dock ? dockHeight(dock,x,y) : 0) : street, (x,y)=>grades.surface(x,y));
  yield null;
  const stage = new Stage(canvas);
  // A piece that throws takes its renderer with it: nothing half built is left on the canvas.
  try { return yield* onStage(seed, city, map, stage); } catch (e) { stage.dispose(); throw e; }
}

/** The drawn city on its stage, a piece at a time (cityBuild). */
function* onStage(seed: number, city: City, map: CityMap, stage: Stage): Generator<CityView | null, CityScene, void> {
  const scene = stage.scene;
  // What never moves is frozen out of the per-frame matrix walk (render/freeze.ts); trains,
  // tumbleweeds, water and the rooms keep theirs.
  // The buildings and street furniture a few milliseconds' worth at a time; nothing's drawn until
  // the view's done, so they're frozen together at the end.
  const before = new Set(scene.children);
  const meshes = new CityMeshes(scene, city, true, map);
  yield* sliced(meshes.steps());
  const fixed = new FrozenCity(scene, scene.children.filter(c => !before.has(c)));
  scene.onBeforeRender = (renderer, world, camera) => {
    meshes.trim.update(camera);
    const shadow = stage.sun.shadow;
    const drawShadows = renderer.shadowMap.enabled && (renderer.shadowMap.autoUpdate || renderer.shadowMap.needsUpdate)
      && stage.sun.castShadow && (shadow.autoUpdate || shadow.needsUpdate);
    if (drawShadows) shadow.updateMatrices(stage.sun);
    fixed.prepare(camera, drawShadows ? shadow.getFrustum() : null);
    meshes.furniture.batches.prepare(world, camera, camera === stage.camera, drawShadows ? shadow.getFrustum() : null);
  };
  scene.onAfterRender = () => fixed.restore();
  yield null;
  const overview = raisedPavements(map) ? document.createElement('canvas') : undefined;
  if (overview) yield* sliced(paintCityGround(map, overview, stage.renderer.capabilities.maxTextureSize));
  const ground = new Ground(scene, map, stage.renderer, overview);
  const water = new Water(scene, map);
  const railway = new RailwayView(scene, city, (x, y) => map.isWater(x, y));
  yield null;
  const view: CityView = {
    seed, city, map, stage, meshes, ground, water, railway,
    tumbleweeds: new Tumbleweeds(scene, map),
    gulls: new Gulls(scene, city),
    storefronts: frozen(scene, () => new Storefronts(scene, city)),
    gas: frozen(scene, () => new GasStations(scene, city)),
    holiday: frozen(scene, () => new HolidayView(scene, city, meshes.monuments, meshes.homeEaves, meshes.furniture.props)),
    rinks: frozen(scene, () => new RinkView(scene, city)),
    jetBridges: new JetBridges(scene, city),
  };
  frozen(scene, () => buildFuelTanks(scene, city));
  yield view;
  // The gangs' tags paint their atlas on a canvas, about a second on a phone: after the view, so
  // the title's first frame doesn't wait for them (the game, which finishes the build, has them).
  if (RULES.graffiti) frozen(scene, () => new Graffiti(scene, city, meshes.graffitiSpots));
  yield null;
  const statics = new StaticWorld(city, false, map);
  yield null;
  const tables = new GameTables(scene, city);
  yield null;
  const interiors = new Interiors(scene, city, tables, true);
  // The rooms a few milliseconds' worth at a time.
  yield* sliced(interiors.prebuild());
  return { ...view, statics, interiors };
}

/** Roughly how long a piece of a sliced build runs before giving the page a turn (ms). */
const SLICE_MS = 12;

/** Runs `steps`, yielding null whenever a slice's time is up. */
function* sliced(steps: Iterable<unknown>): Generator<null, void, void> {
  let from = performance.now();
  for (const _ of steps) if (performance.now() - from > SLICE_MS) { yield null; from = performance.now(); }
}

/** Runs a build (or what's left of one) to the end. */
export async function finishBuild(build: Generator<CityView | null, CityScene, void>): Promise<CityScene> {
  for (;;) {
    const step = build.next();
    if (step.done) return step.value;
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
}

export function buildCityScene(seed: number, canvas: HTMLCanvasElement, suburbanLayout: 1 | 2 = 2, landscape?: Landscape): Promise<CityScene> {
  return finishBuild(cityBuild(seed, canvas, suburbanLayout, landscape));
}
