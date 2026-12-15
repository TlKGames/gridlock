// The vehicle, weapon and furniture models built in Blender (art/build.py), loaded once when joining a game. Each model
// is a node named after its game id (userData.model) holding a static mesh and any moving parts
// (userData.anim: rotor, tailrotor, turret) whose origin is their pivot. Materials say how they're
// drawn: vehicles by role (userData.role: paint, fixed, shiny, head, tail, siren_red, siren_blue),
// weapons by name (w_steel, w_wood...). Until they load, or if they fail, the packs' box models stand in.
import * as THREE from 'three';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import dracoWasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';
import dracoWrapper from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import { ASSETS } from '../assets';
import furnitureGlb from '../models/furniture.glb?url';
import streetGlb from '../models/street.glb?url';
import treesGlb from '../models/trees.glb?url';
import docksGlb from '../models/docks.glb?url';
import industrialGlb from '../models/industrial.glb?url';
import harbourGlb from '../models/harbour.glb?url';
import fishingGlb from '../models/fishing.glb?url';
import parkGlb from '../models/park.glb?url';
import animalsGlb from '../models/animals.glb?url';
import swiftyGlb from '../models/swifty.glb?url';
import worksGlb from '../models/works.glb?url';
import holidayGlb from '../models/holiday.glb?url';
import snowmenGlb from '../models/snowmen.glb?url';
import garageGlb from '../models/garage.glb?url';
import ruralGlb from '../models/rural.glb?url';

/** One material's worth of a model: geometry in the model's own space (meters, x forward, y up). */
export interface ModelPart { role: string; material: string; color: THREE.Color; geometry: THREE.BufferGeometry }
/** A moving part: its geometry is relative to `pivot` (the model-space point it turns about).
 *  `hubs`: a `wheels` part's wheel centers, x y z after one another (render/wheelSpin.ts). */
export interface ModelAnim { tag: string; pivot: THREE.Vector3; parts: ModelPart[]; hubs?: number[] }
/** `eye`: a vehicle's driver's eyes, from its cabin as built (art/car.py): meters from its middle,
 *  x forward, y to the driver's right, z off the ground. */
export interface Model {
  parts: ModelPart[]; anim: ModelAnim[]; seatEyes?: Record<number, [number, number, number]>; eye?: { x: number; y: number; z: number };
  /** The steering column's line (art/cabin.py), in model space: the `steer` or `helm` part turns
   *  about it, `steerRatio` times the road wheels' angle (a car's wheel 15, a bike's bars 1). */
  steerAxis?: THREE.Vector3;
  steerRatio?: number;
}

const vehicles = new Map<string, Model>();
const weapons = new Map<string, Model>();
const furniture = new Map<string, Model>();

export const vehicleModel = (id: string): Model | undefined => vehicles.get(id);
export const weaponGlb = (id: string): Model | undefined => weapons.get(id);
/** Casino and card-room furniture (art/furniture.py), the same in every universe. */
export const furnitureModel = (id: string): Model | undefined => furniture.get(id);
const street = new Map<string, Model>();
/** Street furniture a car can knock over (art/street.py), named by the packs' street props. */
export const streetModel = (id: string): Model | undefined => street.get(id);
const trees = new Map<string, Model>();
/** The city's tree species (art/trees.py), by id: every one loaded, or none (the lobed stand-ins). */
export const treeModel = (id: string): Model | undefined => trees.get(id);
const docks = new Map<string, Model>();
/** The docks' models (art/docks.py): the shipping container. */
export const docksModel = (id: string): Model | undefined => docks.get(id);
const industrial = new Map<string, Model>();
/** The industrial kit (art/industrial.py): roller-shutter hoods, guard posts, services, chain-link. */
export const industrialModel = (id: string): Model | undefined => industrial.get(id);
const harbour = new Map<string, Model>();
/** A fishing harbor's wharf, piers, breakwater, hardstand, slipway and light (art/harbour.py). */
export const harbourModel = (id: string): Model | undefined => harbour.get(id);
const fishing = new Map<string, Model>();
/** The fishing harbor's dressing (art/fishing.py): canopies, flues, plant, nets, hulls on stands. */
export const fishingModel = (id: string): Model | undefined => fishing.get(id);
const park = new Map<string, Model>();
/** Park furniture and the zoo's railings, buildings and dressing (art/park.py). */
export const parkModel = (id: string): Model | undefined => park.get(id);
const works = new Map<string, Model>();
/** Bayhaven Public Works' depot (art/works.py): the barn, salt dome, fuel island, sign and gate. */
export const worksModel = (id: string): Model | undefined => works.get(id);
const holiday = new Map<string, Model>();
/** December's dressing (art/holiday.py): the town square's tree, a lit yard tree and a door wreath. */
export const holidayModel = (id: string): Model | undefined => holiday.get(id);
const snowmen = new Map<string, Model>();
/** Yard snowmen for the snowy months (art/snowmen.py): snowman, snowman_small, snowman_lopsided,
 *  snowman_big, each standing on its origin facing +x. */
export const snowmanModel = (id: string): Model | undefined => snowmen.get(id);
const robots = new Map<string, Model>();
/** Sidewalk robots (art/swifty.py), named by the packs' ped `rover` looks: lid, eyes, status light
 *  and wheels as moving parts (render/roverView.ts). */
export const robotModel = (id: string): Model | undefined => robots.get(id);
const garage = new Map<string, Model>();
/** The tuning garage's visible parts (art/garage_parts.py): tire chains and studs for a unit wheel,
 *  the nitrous bottle, and each armorable and liftable car's own armor and lift kits
 *  (render/garageLooks.ts fits them to a car). */
export const garageModel = (id: string): Model | undefined => garage.get(id);
const rural = new Map<string, Model>();
/** The countryside east of the city (art/rural.py, Artist 3): trailer homes, then farms, junkyard and prison. */
export const ruralModel = (id: string): Model | undefined => rural.get(id);

/** Draco's decoder ships with three; Vite gives its two files hashed URLs, so look them up by name. */
function draco(): DRACOLoader {
  const d = new DRACOLoader();
  const files: Record<string, string> = { 'draco_wasm_wrapper.js': dracoWrapper, 'draco_decoder.wasm': dracoWasm };
  (d as unknown as { _loadLibrary: (url: string, type: string) => Promise<unknown> })._loadLibrary = (url, type) =>
    new Promise((resolve, reject) => {
      const f = new THREE.FileLoader(d.manager);
      f.setResponseType(type as 'arraybuffer' | 'text');
      f.load(files[url] ?? url, resolve, undefined, reject);
    });
  return d;
}

function partsOf(node: THREE.Object3D, space: THREE.Matrix4, skip: (o: THREE.Object3D) => boolean): ModelPart[] {
  const out: ModelPart[] = [];
  node.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || skip(o)) return;
    const mat = o.material as THREE.MeshStandardMaterial;
    const g = (o.geometry as THREE.BufferGeometry).clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(space, o.matrixWorld));
    out.push({ role: (mat.userData.role as string) ?? 'fixed', material: mat.name, color: mat.color.clone(), geometry: g });
  });
  return out;
}

/** Splits a loaded scene into models by their id nodes. */
function index(scene: THREE.Object3D, into: Map<string, Model>): void {
  scene.updateMatrixWorld(true);
  for (const root of scene.children) {
    const id = root.userData.model as string | undefined;
    if (!id) continue;
    const toRoot = root.matrixWorld.clone().invert();
    const inAnim = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p && p !== root; p = p.parent) if (p.userData.anim) return true; return false; };
    const anim: ModelAnim[] = [];
    for (const child of root.children) {
      if (!child.userData.anim) continue;
      const pivot = child.getWorldPosition(new THREE.Vector3()).applyMatrix4(toRoot);
      const hubs = child.userData.hubs as number[] | undefined;
      anim.push({ tag: child.userData.anim as string, pivot, parts: partsOf(child, child.matrixWorld.clone().invert(), () => false), ...(hubs ? { hubs } : {}) });
    }
    const e = root.userData.eye as number[] | undefined, s = root.userData.steer_axis as number[] | undefined;
    const r = root.userData.steer_ratio as number | undefined;
    const seatEyes = root.userData.seat_eyes as Model['seatEyes'];
    into.set(id, { parts: partsOf(root, toRoot, inAnim), anim, ...(seatEyes ? { seatEyes } : {}), ...(e ? { eye: { x: e[0], y: e[1], z: e[2] } } : {}),
      ...(s ? { steerAxis: new THREE.Vector3(s[0], s[1], s[2]).normalize() } : {}), ...(r ? { steerRatio: r } : {}) });
  }
}

/** Start the exterior scenery immediately. Calling all() also loads the gameplay models; warm()
 *  only downloads them into the browser's cache (no parsing on the page), so all() finds them there.
 *  Failed model sets keep their stand-ins. */
export function loadModels(): { scenery: Promise<void>; all: () => Promise<void>; warm: () => void } {
  const loader = new GLTFLoader().setDRACOLoader(draco());
  const one = async (url: string, into: Map<string, Model>) => {
    try { index((await loader.loadAsync(url)).scene, into); } catch (e) { console.warn('models: could not load', url, e); }
  };
  const scenery = Promise.all([
    one(streetGlb, street),
    one(treesGlb, trees),
    one(docksGlb, docks),
    one(industrialGlb, industrial),
    one(harbourGlb, harbour),
    one(fishingGlb, fishing),
    one(parkGlb, park),
    one(worksGlb, works),
    one(holidayGlb, holiday),
    one(snowmenGlb, snowmen),
    one(ruralGlb, rural),
  ]).then(() => {});
  // The gameplay models: the installed universe's (client/assets.ts; a universe without them draws
  // box models), and the zoo's animals (art/animals.py), which are vehicles too (packs:
  // zooAnimals.ts): same map, own file.
  const gameplay: [string | undefined, Map<string, Model>][] = [
    [ASSETS.vehiclesGlb, vehicles], [ASSETS.weaponsGlb, weapons], [furnitureGlb, furniture],
    [animalsGlb, vehicles], [swiftyGlb, robots], [garageGlb, garage],
  ];
  let rest: Promise<void> | undefined;
  const all = () => rest ??= scenery.then(() => Promise.all(gameplay.map(([url, into]) => (url ? one(url, into) : undefined))))
    .then(() => {});
  let warmed = false;
  const warm = () => {
    if (warmed || rest) return;
    warmed = true;
    for (const [url] of gameplay) {
      if (url) void fetch(url, { priority: 'low' } as RequestInit).then((r) => r.arrayBuffer()).catch(() => { /* all() tries again */ });
    }
  };
  return { scenery, all, warm };
}
