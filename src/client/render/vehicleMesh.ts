// Builds vehicle meshes from pack part lists. Static parts are merged per (type, color, wrecked)
// into one geometry with vertex colors; animated parts (rotors, turrets, sirens) stay separate.
import * as THREE from 'three';
import { ActorRoot } from './actorRoot';
import { onMirrorReflections } from '../game/mirrorSettings';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PALETTE, type Paint, type Part, VEHICLES, type VehicleSpec } from '../../shared/packs';
import { isJet, onLegs, onSkis } from '../../shared/sim/kinds';
import { hitchOffset } from '../../shared/sim/physics';
import { densify, shapeGeometry, widthAt } from './bodyShape';
import { type Model, type ModelPart, vehicleModel } from './models';
import { type Dents, makeDents, setDents } from './vehicleDamage';
import { addCabinPart, bySide, type Cabin, type CabinTag, isCabinTag } from './cabinView';
import { hubbed, spinMesh, type WheelSpin, wheelSpin } from './wheelSpin';
import { repaint, type PaintRange } from './vehiclePaint';
import { trafficBodies, trafficViews, type TrafficBodies, type TrafficDetail } from './trafficWheels';
import { withSnow } from './seasonLook';
import { addWorkPart, type WorkParts } from './workParts';
import { lookOf } from '../../shared/garage';
import { showStance } from './stance';
import { armorMesh } from './garageLooks';
import { decalMesh } from './decals';
import { markLens } from './rearLenses';
import { tintPanes } from './glassTint';
import { eyePoint } from '../game/carEye';

const NAMED: Record<string, string> = {
  glass: '#1b2632', dark: '#202326', chrome: '#c9ccd0', trim: '#2a2c30', headlight: '#fff6d8', taillight: '#c4161c',
  red: '#e0201c', blue: '#1f5bff', white: '#f2f2ee', black: '#141518', yellow: '#e3b30c', olive: '#4f5536', tire: '#141414',
};

const paintColor = (p: Paint, body: string, wrecked: boolean): string => {
  if (wrecked) return p === 'glass' ? '#0c0c0c' : p === 'body' ? '#26221f' : '#1c1b1a';
  if (p === 'body') return body;
  if (p.startsWith('#')) return p;
  return NAMED[p] ?? '#ff00ff';
};

function profileGeometry(spec: VehicleSpec, part: Part): THREE.BufferGeometry {
  const L = spec.length, W = spec.width, H = spec.height;
  const depth = (part.y[1] - part.y[0]) * W;
  const bevel = Math.min(0.08, depth * 0.08, H * 0.05);
  const pts = spec.shape ? densify(part.profile!, 0.05) : part.profile!;
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x * L, z * H)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.02, depth - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, curveSegments: 1 });
  g.translate(0, 0, part.y[0] * W + bevel);
  g.clearGroups();
  return g;
}

function partGeometry(spec: VehicleSpec, part: Part, color: THREE.Color): THREE.BufferGeometry {
  const L = spec.length, W = spec.width, H = spec.height;
  let g: THREE.BufferGeometry;
  if (part.profile) g = profileGeometry(spec, part);
  else {
    const sx = (part.x[1] - part.x[0]) * L, sy = (part.z[1] - part.z[0]) * H, sz = (part.y[1] - part.y[0]) * W;
    // Shaped bodies bend boxes along the length too, so long boxes (stripes) need segments.
    const segs = spec.shape ? Math.max(1, Math.ceil((part.x[1] - part.x[0]) / 0.06)) : 1;
    g = new THREE.BoxGeometry(Math.max(sx, 0.02), Math.max(sy, 0.02), Math.max(sz, 0.02), segs);
    g.translate(((part.x[0] + part.x[1]) / 2) * L, ((part.z[0] + part.z[1]) / 2) * H, ((part.y[0] + part.y[1]) / 2) * W);
  }
  const n = g.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) cols.set([color.r, color.g, color.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/** A box model's wheels, as one spinning `wheels` part with their hubs (render/wheelSpin.ts). */
function boxWheels(spec: VehicleSpec, axleOverride?: number[]): THREE.BufferGeometry | null {
  const hubs: number[] = [];
  const geos = wheels(spec, axleOverride, hubs);
  return geos.length ? hubbed(mergeGeometries(geos)!, hubs) : null;
}

function wheels(spec: VehicleSpec, axleOverride: number[] | undefined, hubs: number[]): THREE.BufferGeometry[] {
  if (spec.movement === 'plane' || spec.movement === 'rotor' || spec.movement === 'boat' || isJet(spec) || onLegs(spec) || onSkis(spec)) return [];
  const out: THREE.BufferGeometry[] = [];
  const radius = spec.movement === 'bike' ? 0.32 : spec.movement === 'tracks' ? 0 : Math.min(0.48, spec.height * 0.24);
  if (radius === 0) return out;
  const tractor = !!spec.trailer || (spec.fifthWheel && VEHICLES.some(other => other.hitch?.team === spec.id));
  const axles = axleOverride ?? (spec.hitchAs && spec.movement === 'wheels' ? [-0.28, -0.4] : spec.length > 9 ? [0.36, -0.2, -0.36] : spec.movement === 'bike' ? [0.38, -0.38] : tractor ? [0.33, -0.25, -0.38] : [0.33, -0.33]);
  const sides = spec.movement === 'bike' ? [0] : [-1, 1];
  const tyre = new THREE.Color('#1c1c1c'), rim = new THREE.Color(spec.movement === 'bike' ? '#3a3a3a' : '#9da2a8');
  const coloured = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.attributes.position.count;
    const cols = new Float32Array(n * 3);
    for (let i = 0; i < cols.length; i += 3) c.toArray(cols, i);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g.toNonIndexed();
  };
  for (const ax of axles) {
    const r = spec.wheelRadii?.[ax > 0 ? 0 : 1] ?? radius;
    hubs.push(ax * spec.length, r, 0);
    // Tuck wheels in where a shaped body narrows toward its ends.
    const tuck = spec.shape ? Math.min(1, widthAt({ ...spec.shape, hips: 0 }, ax, 0.3)) : 1;
    for (const s of sides) {
      const z = s * (spec.width / 2 * tuck - 0.13);
      const t = new THREE.CylinderGeometry(r, r, 0.28, 14).rotateX(Math.PI / 2).translate(ax * spec.length, r, z);
      out.push(coloured(t, tyre));
      if (s !== 0) {
        const h = new THREE.CylinderGeometry(r * 0.6, r * 0.6, 0.04, 10).rotateX(Math.PI / 2).translate(ax * spec.length, r, z + s * 0.14);
        out.push(coloured(h, rim));
      }
    }
  }
  return out;
}

const SHINY = new Set<Paint>(['glass', 'chrome']);

interface Built {
  body: THREE.BufferGeometry;
  shiny: THREE.BufferGeometry | null;
  /** The windows (Blender models' `glass`), apart from chrome: see-through from your own seat. */
  glass?: THREE.BufferGeometry | null;
  lights: THREE.BufferGeometry | null;
  /** `glb`: from the Blender model (geometry already relative to `offset`, the pivot). */
  animated: { tag: Part['tag'] | CabinTag; geo: THREE.BufferGeometry; offset: THREE.Vector3; glb?: boolean; blue?: boolean; axis?: THREE.Vector3; ratio?: number }[];
  /** The Blender model's wheels, each vertex tagged with its hub (render/wheelSpin.ts). */
  wheels?: THREE.BufferGeometry | null;
  trafficBodies?: TrafficBodies;
  paintSource?: { original: Built; ranges: PaintRange[]; shade: THREE.Color };
  trailer?: Built;
}
const cache = new Map<string, Built>();

/** A model part's geometry with its color baked in as vertex colors. */
function tinted(p: ModelPart, body: string, wrecked: boolean): THREE.BufferGeometry {
  const c = wrecked
    ? new THREE.Color(p.role === 'paint' ? '#26221f' : p.material === 'glass' ? '#0c0c0c' : '#1c1b1a')
    : p.role === 'paint' ? new THREE.Color(body) : p.color;
  // The merge reads these attributes. Only the color and possibly the index change.
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(p.geometry.attributes)) g.setAttribute(name, attr);
  g.setIndex(p.geometry.index);
  const n = g.attributes.position.count;
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < cols.length; i += 3) c.toArray(cols, i);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}

/** The parked semi-trailer GLB has two lowered landing legs. The attached
 * trailer deliberately reuses that art, so remove only the support-leg and
 * foot triangles at their exact known locations. This happens once while
 * building a cached mesh, never in the animation/render loop. The standalone
 * trailer retains its deployed landing gear.
 *
 * Coordinates are the Bayhaven semi-trailer's local meters: X forward, Y up,
 * Z across. Chassis beams and tires lie outside the narrow leg footprints.
 */
function retractSemiLandingGear(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const index = g.getIndex();
  const count = index ? index.count : pos.count;
  const kept: number[] = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;
    const support = (n: number) => {
      const x = pos.getX(n), y = pos.getY(n), z = Math.abs(pos.getZ(n));
      return x >= 2.74 && x <= 3.16 && y >= -0.02 && y <= 1.29 &&
        z >= 0.62 && z <= 1.06;
    };
    if (support(i0) && support(i1) && support(i2)) continue;
    kept.push(i0, i1, i2);
  }
  // All parts of this attached GLB must remain indexed: Three's geometry
  // merger rejects a mixture of indexed and non-indexed material meshes.
  // This is a one-time build cost, not a per-frame render operation.
  g.setIndex(kept);
  return g;
}

/** A Blender model split into the same draw groups as the box models: body (paint and fixed parts),
 *  shiny (glass, chrome), lamp lenses, and the moving parts (rotors, turret, siren halves). */
function fromModel(m: Model, body: string, wrecked: boolean, retractGear = false, ranges?: PaintRange[]): Built {
  let vertices = 0;
  const statics: THREE.BufferGeometry[] = [], shiny: THREE.BufferGeometry[] = [], lights: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [], doorGlass: THREE.BufferGeometry[] = [];
  const animated: Built['animated'] = [];
  let wheels: THREE.BufferGeometry | null = null;
  for (const p of m.parts) {
    const g = retractGear ? retractSemiLandingGear(tinted(p, body, wrecked)) : tinted(p, body, wrecked);
    if (p.role === 'siren_red' || p.role === 'siren_blue') {
      if (wrecked) statics.push(g);
      else animated.push({ tag: 'siren', geo: g, offset: new THREE.Vector3(), glb: true, blue: p.role === 'siren_blue' });
    } else if (p.role === 'beacon' && !wrecked) {
      animated.push({ tag: 'beacon' as Part['tag'], geo: g, offset: new THREE.Vector3(), glb: true });
    } else if (p.role === 'door_mirror' && !wrecked) {
      // Chrome from outside; from the seat, a copy just behind its face shows the road behind
      // (render/mirrorView.ts), one per door.
      doorGlass.push(g);
      for (const side of bySide(p.geometry)) animated.push({ tag: 'mirror', geo: side.translate(-0.002, 0, 0), offset: new THREE.Vector3(), glb: true });
    } else if (p.role === 'shiny' && p.material === 'glass' && !wrecked) glass.push(g);
    else if (p.role === 'shiny' && !wrecked) shiny.push(g);
    else if ((p.role === 'head' || p.role === 'tail') && !wrecked) lights.push(markLens(g, m === vehicleModel('metro') ? 'ends' : p.role));
    else {
      const count = g.attributes.position.count;
      if (p.role === 'paint') ranges?.push({ start: vertices, count });
      vertices += count;
      statics.push(g);
    }
  }
  if (retractGear) {
    // The lower legs are retracted under the trailer deck rather than left
    // touching the road. Merge these short folded supports into the existing
    // static body: no additional scene objects or draw calls per semi.
    const steel = new THREE.Color('#555b60');
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.12, 0.28, 0.13);
      g.deleteAttribute('uv'); // match the loaded model's position/normal/color set
      g.translate(2.95, 1.06, side * 0.82);
      const values = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < g.attributes.position.count; i++)
        values.set([steel.r, steel.g, steel.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(values, 3));
      statics.push(g);
    }
  }
  for (const a of m.anim) {
    if (a.tag === 'wheels' && a.hubs) { wheels = hubbed(mergeGeometries(a.parts.map((p) => tinted(p, body, wrecked)))!, a.hubs); continue; }
    // The cabin (art/cabin.py): its dash face apart, to take the live dials, the rear-view mirror's
    // glass, to take the road behind, the head unit's screen, the station on air, and the legends lit
    // at night (render/cabinView.ts). Wrecked, they go dark with the rest.
    const own = (role: string) => (a.tag === 'interior' && !wrecked ? a.parts.filter((p) => p.role === role) : []);
    const screen = own('dash_screen'), glassBack = own('mirror_glass'), radio = own('radio_screen'), lit = own('backlit');
    const apart = new Set([...screen, ...glassBack, ...radio, ...lit]);
    const rest = a.parts.filter((p) => !apart.has(p));
    // (A bike's clocks are only the face: nothing else to merge.)
    const geo = rest.length ? mergeGeometries(rest.map((p) => tinted(p, body, wrecked))) : null;
    if (geo) animated.push({ tag: a.tag as Part['tag'], geo, offset: a.pivot.clone(), glb: true, ...((a.tag === 'steer' || a.tag === 'helm') && m.steerAxis ? { axis: m.steerAxis, ratio: m.steerRatio } : {}) });
    if (screen.length) animated.push({ tag: 'dash', geo: mergeGeometries(screen.map((p) => p.geometry.clone()))!, offset: a.pivot.clone(), glb: true });
    if (glassBack.length) animated.push({ tag: 'mirror', geo: mergeGeometries(glassBack.map((p) => p.geometry.clone()))!, offset: a.pivot.clone(), glb: true });
    if (radio.length) animated.push({ tag: 'radio', geo: mergeGeometries(radio.map((p) => p.geometry.clone()))!, offset: a.pivot.clone(), glb: true });
    if (lit.length) animated.push({ tag: 'backlit', geo: mergeGeometries(lit.map((p) => p.geometry.clone()))!, offset: a.pivot.clone(), glb: true });
  }
  // Exterior mirror faces are last in the existing chrome draw. Off leaves the painted
  // housings in place and skips the faces, without adding a draw call to traffic.
  const chrome = shiny.length || doorGlass.length ? mergeGeometries([...shiny, ...doorGlass]) : null;
  if (chrome && doorGlass.length) {
    const fixed = shiny.reduce((count, g) => count + (g.index?.count ?? g.attributes.position.count), 0);
    const unsubscribe = onMirrorReflections(on => chrome.setDrawRange(0, on ? Infinity : fixed));
    chrome.addEventListener('dispose', unsubscribe);
  }
  return {
    body: mergeGeometries(statics)!,
    shiny: chrome,
    glass: glass.length ? mergeGeometries(glass) : null,
    lights: lights.length ? mergeGeometries(lights) : null,
    animated,
    wheels,
  };
}

// A stock model's fittings, glass, wheels and cabin are identical across its paint options.
// Keep the template per vehicle type since types sharing an asset can have different glass.
const templates = new Map<number, { original: Built; ranges: PaintRange[] }>();
function paintedModel(type: number, model: Model, body: string, wrecked: boolean): Built {
  if (wrecked || VEHICLES[type].trailer || model.anim.some(a => a.parts.some(p => p.role === 'paint')))
    return fromModel(model, body, wrecked);
  const template = templates.get(type);
  if (!template) {
    const ranges: PaintRange[] = [];
    const original = fromModel(model, body, false, false, ranges);
    templates.set(type, { original, ranges });
    return original;
  }
  const { original, ranges } = template;
  if (!ranges.length) return original;
  const shade = new THREE.Color(body);
  return { ...original, body: repaint(original.body, ranges, shade), trafficBodies: undefined,
    paintSource: { original, ranges, shade } };
}

function stockTraffic(b: Built, wheels: THREE.BufferGeometry): TrafficBodies {
  if (!b.paintSource) return trafficBodies(b.body, wheels);
  const { original, ranges, shade } = b.paintSource;
  // The first car may have had a custom garage look and skipped this step.
  original.trafficBodies ??= trafficBodies(original.body, wheels);
  return trafficViews(b.body, repaint(original.trafficBodies.far, ranges, shade));
}

function build(type: number, colorIdx: number, wrecked: boolean): Built {
  const spec = VEHICLES[type];
  const model = vehicleModel(spec.bodyModelId ?? spec.id);
  const key = `${type}:${colorIdx}:${wrecked ? 1 : 0}:${model ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const body = PALETTE[colorIdx] ?? '#888888';
  const built = model ? paintedModel(type, model, body, wrecked) : buildParts(spec, spec.model, body, wrecked);
  const trailerModel = spec.trailer ? vehicleModel(`${spec.id}_trailer`) : undefined;
  // The same detailed GLB is also a freestanding trailer. Hide its lowered
  // landing gear only when it is attached to the semi's fifth wheel.
  if (trailerModel) built.trailer = fromModel(trailerModel, body, wrecked, spec.id === 'semi');
  else if (spec.trailer) {
    // The trailer is built as its own "vehicle" with only rear axles.
    const t = spec.trailer;
    const tspec: VehicleSpec = { ...spec, length: t.length, width: t.width, height: t.height, model: t.model, trailer: undefined, shape: undefined };
    built.trailer = buildParts(tspec, t.model, body, wrecked, [-0.28, -0.4]);
  }
  cache.set(key, built);
  return built;
}

function buildParts(spec: VehicleSpec, model: Part[], body: string, wrecked: boolean, axles?: number[]): Built {
  const staticParts: THREE.BufferGeometry[] = [];
  const shinyParts: THREE.BufferGeometry[] = [];
  const panes: THREE.BufferGeometry[] = [];
  const lightParts: THREE.BufferGeometry[] = [];
  const animated: Built['animated'] = [];
  for (const part of model) {
    const col = new THREE.Color(paintColor(part.paint, body, wrecked));
    const raw = partGeometry(spec, part, col);
    const g = raw.index ? raw.toNonIndexed() : raw;
    if (spec.shape) shapeGeometry(g, spec.shape, spec.length, spec.height);
    if (part.tag?.startsWith('leg_')) {
      // A leg swings from its top: geometry relative to that pivot.
      g.computeBoundingBox();
      const bb = g.boundingBox!;
      const pivot = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2);
      g.translate(-pivot.x, -pivot.y, -pivot.z);
      animated.push({ tag: part.tag, geo: g, offset: pivot });
    } else if (part.tag === 'rotor' || part.tag === 'tailrotor' || part.tag === 'turret' || part.tag === 'barrel' || part.tag === 'siren') {
      g.computeBoundingBox();
      const offset = g.boundingBox!.getCenter(new THREE.Vector3());
      if (part.tag === 'rotor' || part.tag === 'tailrotor') g.translate(-offset.x, -offset.y, -offset.z);
      animated.push({ tag: part.tag, geo: g, offset });
    } else if ((part.tag === 'headlight' || part.tag === 'taillight') && !wrecked) lightParts.push(markLens(g, part.tag === 'taillight' ? 'tail' : 'head'));
    else if (part.paint === 'glass' && !wrecked && !axles && spec.seats > 0) panes.push(g);
    else if (SHINY.has(part.paint) && !wrecked) shinyParts.push(g);
    else staticParts.push(g);
  }
  return {
    body: mergeGeometries(staticParts)!,
    shiny: shinyParts.length ? mergeGeometries(shinyParts) : null,
    glass: panes.length ? mergeGeometries(panes) : null,
    lights: lightParts.length ? mergeGeometries(lightParts) : null,
    animated,
    wheels: boxWheels(spec, axles),
  };
}

// Paint reflects the scene environment (set up in Stage); glass and chrome are mirror-like.
const bodyMat = withSnow(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.38 }), 0.15);
/** Animals (`material: 'flesh'`): coat and hide are matte and lit like the world's other props
 *  (Lambert, no environment reflection, which washed a gray elephant out white), so their colors
 *  show as authored. */
const hideMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Paint finishes from the garage (packs CarPart.paint), one material each, made when first seen:
 *  a clear coat or a pearl's color shift takes the physical material, the rest the plain one. */
const finishMats = new Map<string, THREE.Material>();
function paintMat(look: number): THREE.Material {
  const f = lookOf(look).finish;
  const p = f?.paint;
  if (!f || !p) return bodyMat;
  let m = finishMats.get(f.id);
  if (!m) {
    const base = { vertexColors: true, metalness: p.metalness, roughness: p.roughness };
    m = withSnow(p.clearcoat || p.pearl
      ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: p.clearcoat ?? 0, clearcoatRoughness: 0.08,
        iridescence: p.pearl ?? 0, iridescenceIOR: 1.5, iridescenceThicknessRange: [250, 650] })
      : new THREE.MeshStandardMaterial(base), 0.15);
    finishMats.set(f.id, m);
  }
  return m;
}
export const shinyMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.9, roughness: 0.08 });
/** Lamp lenses: plain glass by day and on parked cars, glowing when the lights are on. */
export const lampMats = {
  off: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.2, roughness: 0.25, color: '#9a9a9a' }),
  on: new THREE.MeshBasicMaterial({ vertexColors: true }),
};
export const sirenMats = {
  red: new THREE.MeshBasicMaterial({ color: '#ff2a2a' }), redDim: new THREE.MeshLambertMaterial({ color: '#661010' }),
  blue: new THREE.MeshBasicMaterial({ color: '#3a6bff' }), blueDim: new THREE.MeshLambertMaterial({ color: '#10205a' }),
};
const animMat = new THREE.MeshLambertMaterial({ vertexColors: true });

export interface VehicleView {
  containers?: THREE.Mesh[];
  bank?: number; nose?: number;
  root: THREE.Group;
  wheelLift?: {arm: THREE.Mesh; cradle: THREE.Group};
  turret: THREE.Group | null;
  rotors: THREE.Mesh[];
  tailRotors: THREE.Mesh[];
  sirens: THREE.Mesh[];
  /** Head and tail lamp lenses (cab and trailer); their material shows whether the lights are on. */
  lamps: THREE.Mesh[];
  /** A mount's legs (userData.leg: leg_fl...) and its stride state (render/legs.ts). */
  legs: THREE.Mesh[];
  gait: import('./legs').GaitState | null;
  /** How far up on its hind legs a spooked mount is drawn (radians, eased). */
  rearing?: number;
  /** A horse's saddle and bridle (the model's `tack` part): drawn only on an owned horse (VF.tack). */
  tack?: THREE.Mesh;
  /** Each piece of tack it can wear (`tack_<part>`, tinted its color, and `tack_<part>_fix`, its
   *  buckles and irons as they are), shown by the tack code it's sent (render/tackView.ts). */
  tackParts?: Map<string, THREE.Mesh>;
  tackCode?: number;
  stirrup?: THREE.Vector3;
  /** Pivot at the hitch; rotate it by (trailer angle - vehicle angle). */
  trailer: THREE.Group | null;
  key: string;
  /** Its paint's material (the finish the garage gave it): what its dents are made from. */
  paint: THREE.Material;
  /** The cab's body / glass / lamp meshes, and their dent materials once it's taken damage. */
  cab: { body: THREE.Mesh; shiny: THREE.Mesh | null; lamps: THREE.Mesh | null; glass: THREE.Mesh | null };
  dents: Dents | null;
  /** The cabin you see from the driver's seat (render/cabinView.ts), if the model has one. */
  cabin?: Cabin;
  /** Its wheels' turn (render/wheelSpin.ts roll), cab and trailer alike. */
  wheels?: WheelSpin;
  traffic?: TrafficDetail;
  /** Its decal (render/decals.ts): lost once it's badly dented. */
  decal?: THREE.Mesh;
  /** A work vehicle's blade, spinners and beacons (render/workParts.ts). */
  work?: WorkParts;
}

/** The wheels of a Blender model, turning (render/wheelSpin.ts): one mesh, the view's own material. */
function addWheels(view: VehicleView, geo: THREE.BufferGeometry | null | undefined, into: THREE.Object3D): THREE.Mesh | undefined {
  if (!geo) return;
  view.wheels ??= wheelSpin();
  const m = spinMesh(geo, view.wheels);
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.wheel = true;
  into.add(m);
  return m;
}

/** Shows the vehicle's dent levels (front, rear, left, right): the cab swaps to its own denting
 *  materials the first time it's damaged; a clean one keeps the shared ones. */
export function showDamage(v: VehicleView, spec: VehicleSpec, seed: number, sides: number[]): void {
  if (!v.dents) {
    if (!sides.some((s) => s > 0)) return;
    v.dents = makeDents(spec, seed, { body: v.paint, shiny: shinyMat, lampOn: lampMats.on, lampOff: lampMats.off });
    v.cab.body.material = v.dents.body;
    if (v.cab.shiny) v.cab.shiny.material = v.dents.shiny;
  }
  setDents(v.dents, sides);
  if (v.decal) v.decal.visible = !sides.some((s) => s >= 2);
}

/** The lamp material to use this frame (the dented one if the cab is damaged). */
export function lampMaterial(v: VehicleView, m: THREE.Mesh, on: boolean): THREE.Material {
  return v.dents && m === v.cab.lamps ? (on ? v.dents.lampOn : v.dents.lampOff) : on ? lampMats.on : lampMats.off;
}

export function animateWheelLift(fork: NonNullable<VehicleView['wheelLift']>, length: number,
  deployed: number | undefined, height: number | undefined, dt: number) {
  const anchor = length * 0.39;
  const reach = (deployed ?? length * 0.52) - anchor;
  const t = Math.min(1, dt * 7);
  fork.arm.scale.x += (reach - fork.arm.scale.x) * t;
  fork.arm.position.x = -anchor - fork.arm.scale.x / 2;
  fork.cradle.position.x = -anchor - fork.arm.scale.x;
  fork.cradle.position.y += ((height ?? 0) + 0.09 - fork.cradle.position.y) * t;
  fork.arm.position.y = (fork.cradle.position.y + 0.38) / 2;
  fork.arm.rotation.z = Math.atan2(0.38 - fork.cradle.position.y, fork.arm.scale.x);
}

const forkMaterial = new THREE.MeshStandardMaterial({ color: 0x52585a, metalness: 0.6, roughness: 0.4 });
const forkArm = new THREE.BoxGeometry(1, 0.19, 0.32);
const forkCrossbar = new THREE.BoxGeometry(0.2, 0.16, 2.36);
const forkTine = new THREE.BoxGeometry(0.68, 0.14, 0.18);

/** `look`: what the garage's done to it (shared/garage.ts lookCode): its paint finish. */
// Shared ribbed steel boxes. Their visibility follows the server manifest.
const containerBody = new THREE.BoxGeometry(2.55, 1.6, 2.95, 36, 1, 1);
const sides = containerBody.attributes.position;
for (let i = 0; i < sides.count; i++) {
  if (Math.round((sides.getX(i) + 1.275) * 36 / 2.55) % 2) sides.setZ(i, sides.getZ(i) * .96);
}
containerBody.computeVertexNormals();
const boxMaterials = [0xcb5237, 0x2f788d, 0xd59d37].map(color => new THREE.MeshStandardMaterial({color}));

export function makeVehicle(type: number, colorIdx: number, wrecked: boolean, look = 0): VehicleView {
  const spec = VEHICLES[type];
  const b = build(type, colorIdx, wrecked);
  const root = new ActorRoot();
  const skin = spec.material === 'flesh' ? hideMat : paintMat(look);
  const body = new THREE.Mesh(b.body, skin);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);
  const shiny = b.shiny ? new THREE.Mesh(b.shiny, shinyMat) : null;
  if (shiny) root.add(shiny);
  // The windows, tinted pane by pane once per model (render/glassTint.ts; cabinGlass.ts picks the
  // material each frame).
  if (b.glass && b.glass.userData.panes === undefined) b.glass = tintPanes(b.glass, eyePoint(spec).x, spec.glass === 'privacy');
  const glass = b.glass ? new THREE.Mesh(b.glass, shinyMat) : null;
  if (glass) root.add(glass);
  const view: VehicleView = { root, turret: null, rotors: [], tailRotors: [], sirens: [], lamps: [], legs: [], gait: null, trailer: null, key: `${type}:${colorIdx}:${wrecked}:${look}`,
    paint: skin, cab: { body, shiny, lamps: null, glass }, dents: null };
  // The garage's decal and armor kit (render/decals.ts, render/garageLooks.ts).
  const parts = look ? lookOf(look) : {};
  const decal = decalMesh(b.body, type, parts.decal);
  if (decal) { root.add(decal); view.decal = decal; }
  const armor = parts.armor?.armor ? armorMesh(spec.id) : null;
  if (armor) root.add(armor);
  if (spec.id === 'bay_freighter') {
    view.containers = boxMaterials.map((material, i) => {
      const container = new THREE.Mesh(containerBody, material);
      container.position.set((-.14 + i * .195) * spec.length, .33 * spec.height + .8, 0);
      container.castShadow = true;
      container.visible = false;
      root.add(container);
      return container;
    });
  }
  if (spec.id === 'wrecker') {
    const arm = new THREE.Mesh(forkArm, forkMaterial);
    const cradle = new THREE.Group();
    cradle.add(new THREE.Mesh(forkCrossbar, forkMaterial));
    for (const side of [-1,1]) {
      const tine = new THREE.Mesh(forkTine, forkMaterial);
      tine.position.set(-0.25,0,side*1.02); cradle.add(tine);
    }
    arm.scale.x=spec.length*0.13; arm.position.set(-spec.length*0.455,0.23,0);
    cradle.position.set(-spec.length*0.52,0.09,0);
    root.add(arm,cradle); view.wheelLift={arm,cradle};
  }
  if (b.lights) { const m = new THREE.Mesh(b.lights, lampMats.off); view.lamps.push(m); view.cab.lamps = m; root.add(m); }
  const wheels = addWheels(view, b.wheels, root);
  if (wheels && !look && !wrecked && spec.movement === 'wheels' && spec.shape && !spec.trailer &&
      (spec.roles.includes('traffic') || spec.roles.includes('parked'))) {
    b.trafficBodies ??= stockTraffic(b, wheels.geometry);
    view.traffic = { bodies: b.trafficBodies, wheels };
    body.geometry = b.trafficBodies.near;
  }
  if (b.trailer && spec.trailer) {
    const pivot = new THREE.Group();
    pivot.position.x = -hitchOffset(spec);
    const tb = new THREE.Group();
    tb.position.x = -spec.trailer.length / 2; // the trailer's front edge sits on the hitch
    const tm = new THREE.Mesh(b.trailer.body, skin);
    tm.castShadow = true; tm.receiveShadow = true;
    tb.add(tm);
    if (b.trailer.shiny) tb.add(new THREE.Mesh(b.trailer.shiny, shinyMat));
    if (b.trailer.lights) { const m = new THREE.Mesh(b.trailer.lights, lampMats.off); view.lamps.push(m); tb.add(m); }
    addWheels(view, b.trailer.wheels, tb);
    pivot.add(tb);
    root.add(pivot);
    view.trailer = pivot;
  }
  const shins: { tag: string; m: THREE.Mesh; at: THREE.Vector3 }[] = [];
  for (const a of b.animated) {
    if (isCabinTag(a.tag)) { addCabinPart(view, a.tag, a.geo, a.offset, animMat, a.axis, a.ratio); continue; }
    const limb = a.tag?.startsWith('leg_') || (a.tag as string | undefined)?.startsWith('shin_');
    const m = new THREE.Mesh(a.geo, a.tag === 'siren' ? sirenMats.redDim : limb ? skin : animMat);
    m.castShadow = true;
    if (a.tag?.startsWith('leg_')) {
      // A mount's leg on its pivot (render/legs.ts swings it by gait).
      m.position.copy(a.offset);
      m.userData.leg = a.tag;
      view.legs.push(m);
      root.add(m);
      continue;
    }
    // A jointed leg's lower half (art/limbs.py): hung from its upper leg at the knee or hock, below.
    if (limb) { shins.push({ tag: a.tag as string, m, at: a.offset }); continue; }
    if (a.glb) {
      // Blender parts: the turret / rotors sit on their pivot; siren halves carry their color; a
      // horse's tack is shown only while it's someone's (worldView, VF.tack).
      if ((a.tag as string) === 'tack') {
        m.position.copy(a.offset);
        m.visible = false;
        view.tack = m;
        root.add(m);
      } else if ((a.tag as string).startsWith('tack_')) {
        // A piece of tack: hidden till it's worn; its leather or cloth tinted on its own material.
        const tag = a.tag as string;
        if (!tag.endsWith('_fix')) m.material = new THREE.MeshLambertMaterial({ vertexColors: true });
        m.position.copy(a.offset);
        m.visible = false;
        (view.tackParts ??= new Map()).set(tag, m);
        root.add(m);
      } else if (a.tag === 'turret') {
        view.turret = new THREE.Group();
        view.turret.position.copy(a.offset);
        view.turret.add(m);
        root.add(view.turret);
      } else if (a.tag === 'rotor' || a.tag === 'tailrotor') {
        m.position.copy(a.offset);
        (a.tag === 'rotor' ? view.rotors : view.tailRotors).push(m);
        root.add(m);
      } else if (addWorkPart(view, a.tag as string, m, a.offset)) {
        // A work vehicle's blade, spinners or beacons (render/workParts.ts).
      } else {
        m.userData.blue = !!a.blue;
        m.material = a.blue ? sirenMats.blueDim : sirenMats.redDim;
        view.sirens.push(m);
        root.add(m);
      }
      continue;
    }
    if (a.tag === 'turret' || a.tag === 'barrel') {
      if (!view.turret) {
        view.turret = new THREE.Group();
        // Pivot the turret around its own center (front-back midpoint of the turret part).
        const tpart = spec.model.find((p) => p.tag === 'turret');
        const pivot = tpart ? ((tpart.x[0] + tpart.x[1]) / 2) * spec.length : 0;
        view.turret.position.x = pivot;
        view.turret.userData.pivot = pivot;
        root.add(view.turret);
      }
      m.position.x = -view.turret.userData.pivot;
      view.turret.add(m);
    } else if (a.tag === 'rotor') {
      m.position.copy(a.offset);
      // Make the rotor read as a disc: two crossed blades.
      const blade2 = new THREE.Mesh(a.geo, animMat);
      blade2.rotation.y = Math.PI / 2;
      m.add(blade2);
      view.rotors.push(m);
      root.add(m);
    } else if (a.tag === 'tailrotor') {
      m.position.copy(a.offset);
      view.tailRotors.push(m);
      root.add(m);
    } else {
      // Sirens: left half red, right half blue (by position).
      m.userData.blue = a.offset.z > 0;
      m.material = m.userData.blue ? sirenMats.blueDim : sirenMats.redDim;
      view.sirens.push(m);
      root.add(m);
    }
  }
  for (const s of shins) {
    const leg = view.legs.find((l) => l.userData.leg === `leg_${s.tag.slice(5)}`);
    if (!leg) { s.m.position.copy(s.at); root.add(s.m); continue; }
    s.m.position.copy(s.at).sub(leg.position);
    leg.add(s.m);
    leg.userData.shin = s.m;
  }
  showStance(root, look, view.trailer, spec.id);
  return view;
}
