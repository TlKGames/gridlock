// The front end's city in a snowy month (front/backdrop.ts): a clean winter scene, by the game's own
// snow. A fresh, even cover on every street and off them (a new game's: shared/world/weather.ts
// START_COVER_IN) through the road-snow look (render/roadSnowMap.ts), with nobody's wheels worn into
// it yet (roadSnow.uRsFresh), and a light snow falling (render/weather.ts). The sky's light is left
// alone: the film keeps its afternoon. Handing the city to a game takes it all away again: the game's
// snow is the server's.
import * as THREE from 'three';
import { RoadSnow, SNOW_STEP_IN } from '../../shared/sim/snow';
import { START_COVER_IN, WEATHER_KINDS } from '../../shared/world/weather';
import type { CityView } from '../render/cityScene';
import { roadSnow, RoadSnowMap } from '../render/roadSnowMap';
import { WeatherView } from '../render/weather';

/** The spell falling: a steady snow (shared/world/weather.ts). */
const FALLING = WEATHER_KINDS.indexOf('snow');
/** The square of ground the flakes fall over around the shot's focus (m, each way). */
const REACH = 90;
/** The flakes this many times their size: seen from well above the roofs, the game's are too small. */
const FLAKE_SIZE = 6;

export class BackdropSnow {
  private lying: RoadSnow;
  private map: RoadSnowMap;
  private weather: WeatherView;
  /** What the snowfall put in the scene, taken out again on the way into a game. */
  private added: THREE.Object3D[];

  constructor(cs: CityView) {
    const scene = cs.stage.scene, before = scene.children.length;
    // Every street as a new game's (server systems/roadSnow.ts setSnow): loose, unplowed, three
    // times as deep off them.
    const d = Math.round(START_COVER_IN / SNOW_STEP_IN);
    this.lying = new RoadSnow(cs.city.segs.length);
    this.lying.seg.fill(d);
    this.lying.ground = d * 3;
    this.lying.live = true;
    this.map = new RoadSnowMap(cs.map);
    roadSnow.uRsFresh.value = 1;
    this.weather = new WeatherView(scene);
    this.weather.freezing = true;
    this.weather.snowfall.size = FLAKE_SIZE;
    this.weather.set([FALLING, FALLING, 1]);
    this.added = scene.children.slice(before);
  }

  /** The snow lying off the road (inches), for render/seasonLook.ts updateSeason. */
  get offRoad(): number { return this.lying.ground * SNOW_STEP_IN; }

  /** How hard it's snowing (0..1) and the wind in it, for updateSeason. */
  get sky(): { snow: number; storm: number } { return this.weather.sky; }

  /** Each frame: the streets' snow lit by the sun, and the flakes over the shot's `focus`. */
  update(dt: number, cs: CityView, focus: { x: number; y: number }): void {
    this.map.update(this.lying, cs.stage.sun);
    const r = { x0: focus.x - REACH, y0: focus.y - REACH, x1: focus.x + REACH, y1: focus.y + REACH };
    this.weather.update(dt, r, cs.stage.camera.position.y, cs.stage.lighting.night, null);
  }

  /** Out of the scene, and the streets' snow back to the game's (none until the server says). */
  remove(): void {
    this.weather.dispose();
    for (const o of this.added) {
      o.removeFromParent();
      o.traverse((m) => { const x = m as THREE.Mesh; x.geometry?.dispose(); (x.material as THREE.Material | undefined)?.dispose?.(); });
    }
    roadSnow.uRsFresh.value = 0;
    roadSnow.uRsInfo.value.z = 0;
    roadSnow.uRsInfo.value.w = 0;
  }
}
