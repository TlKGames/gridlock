// Homeless camps under the L (world/campProps.ts lays out what's in them, and makes it solid): every
// camp's shelters, gear, litter and burn barrel, models from the park set (art/camp.py), drawn in one
// set of batches for the whole city. Until a model loads, or if it fails, a plain box stands in for
// a solid thing, so what you bump into is drawn. From dusk the barrels burn: flames over the rim,
// a little smoke, a warm pool of light on the ground, and the nearest one lights the camp for real.
import * as THREE from 'three';
import { CAMPS } from '../../shared/packs';
import type { City } from '../../shared/world/cityTypes';
import { setShelters, type CampProp } from '../../shared/world/campProps';
import { groundAt } from '../../shared/world/terrain';
import type { Effects } from './effects';
import { Batch, lambert, UNIT } from './instancing';
import { parkModel } from './models';
import type { ParticleLayer } from './particles';
import { PropBatches } from './propBatches';

const STAND_IN = '#6b6258';

// Keep the original transforms of all parts of each shelter, including fallback boxes.
// Tile batching can reorder the instances. Match their ground origins at GPU precision.
type Part = { prop: CampProp; winter: boolean; hidden: boolean; mesh: THREE.InstancedMesh; index: number; original: THREE.Matrix4 };
const parts = new WeakMap<City, Part[]>();
const origin = (x: number, y: number) => Math.fround(x) + ',' + Math.fround(y);
const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

// Each model gets its own batches. Suppress an entirely inactive batch without
// interfering with distance culling. Only touch the GPU buffers when a spot changes.
function apply(entries: Part[]): void {
  const hiddenCounts = new Map<THREE.InstancedMesh, number>();
  for (const part of entries) {
    const { prop, mesh, index, original } = part;
    const hide = !!prop.cleared || !!prop.igloo !== part.winter;
    hiddenCounts.set(mesh, (hiddenCounts.get(mesh) ?? 0) + Number(hide));
    if (hide === part.hidden) continue;
    part.hidden = hide;
    mesh.setMatrixAt(index, hide ? hidden : original);
    mesh.instanceMatrix.needsUpdate = true;
  }
  for (const [mesh, count] of hiddenCounts) mesh.count = count === mesh.instanceMatrix.count ? 0 : mesh.instanceMatrix.count;
}

export function updateShelters(city: City, lot: number, rebuilt: number, winter: boolean): void {
  setShelters(city.camps, lot, rebuilt, winter);
  const entries = parts.get(city);
  if (entries) apply(entries);
}

export function buildCamps(scene: THREE.Scene, city: City): void {
  if (!city.camps?.length) return;
  const start = scene.children.length, shelters = new Map<string, CampProp>();
  const props = new PropBatches(parkModel), boxes = new Batch(UNIT.box(), lambert());
  const snow = new PropBatches(parkModel), drifts = new Batch(UNIT.box(), lambert());
  for (const camp of city.camps) {
    const specs = CAMPS[camp.kind]?.props ?? [];
    for (const p of camp.props) {
      if (p.spot !== undefined) shelters.set(origin(p.x, p.y), p);
      const s = specs[p.p];
      if (s?.igloo && p.spot !== undefined && !snow.add(s.igloo, p.x, p.y, p.angle)) {
        drifts.add(p.x, 0, p.y, p.hx * 2, s.height, p.hy * 2, '#dcebf7');
      }
      if (!s || props.add(s.id, p.x, p.y, p.angle) || !s.solid) continue;
      boxes.add(p.x, 0, p.y, p.hx * 2, s.height, p.hy * 2, STAND_IN);
    }
  }
  props.build(scene);
  boxes.build(scene);
  const boundary = scene.children.length;
  snow.build(scene);
  drifts.build(scene);
  const entries: Part[] = [], matrix = new THREE.Matrix4();
  for (let i = start; i < scene.children.length; i++) {
    const mesh = scene.children[i];
    if (!(mesh instanceof THREE.InstancedMesh)) continue;
    for (let index = 0; index < mesh.count; index++) {
      mesh.getMatrixAt(index, matrix);
      const prop = shelters.get(origin(matrix.elements[12], matrix.elements[14]));
      if (!prop) continue;
      entries.push({ prop, mesh, index, original: matrix.clone(), winter: i >= boundary, hidden: false });
    }
  }
  parts.set(city, entries);
  apply(entries);
}

/** How far off (m) a barrel's flames are worth drawing; its light's reach (m) and brightness. */
const SEEN = 110, REACH = 14, BRIGHT = 28;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export class CampFires {
  private barrels: { x: number; y: number; z: number }[] = [];
  /** The nearest burning barrel's light: always in the scene (off by day) so nothing recompiles. */
  private light = new THREE.PointLight('#ff9a4a', 0, REACH, 2);

  constructor(scene: THREE.Scene, city: City) {
    for (const camp of city.camps ?? []) {
      const specs = CAMPS[camp.kind]?.props ?? [];
      for (const p of camp.props) {
        const flame = specs[p.p]?.flame;
        if (flame !== undefined) this.barrels.push({ x: p.x, y: p.y, z: groundAt(p.x, p.y) + flame });
      }
    }
    if (this.barrels.length) scene.add(this.light);
  }

  /** Each frame, before the glow layer is drawn: `night` 0 (day) to 1, lit from dusk. */
  update(fx: Effects, glow: ParticleLayer, at: { x: number; y: number } | null | undefined, night: number, dt: number): void {
    const lit = THREE.MathUtils.smoothstep(night, 0.02, 0.2);
    this.light.intensity = 0;
    if (!at || lit <= 0) return;
    let near = SEEN, best = -1;
    this.barrels.forEach((b, i) => {
      const d = Math.hypot(b.x - at.x, b.y - at.y);
      if (d > SEEN) return;
      if (d < near) { near = d; best = i; }
      for (let k = Math.floor(dt * 28 * lit + Math.random()); k > 0; k--) {
        fx.add.spawn({ x: b.x + rnd(-0.18, 0.18), y: b.y + rnd(-0.18, 0.18), z: b.z + rnd(0, 0.1), vx: rnd(-0.15, 0.15), vy: rnd(-0.15, 0.15), vz: rnd(0.8, 1.3),
          size: rnd(0.3, 0.5), grow: -0.45, max: rnd(0.35, 0.6), r: 1, g: rnd(0.45, 0.68), b: 0.12, a: 0.9 });
      }
      if (Math.random() < dt * 1.5) fx.alpha.spawn({ x: b.x, y: b.y, z: b.z + 0.6, vx: rnd(-0.3, 0.3), vy: rnd(-0.3, 0.3), vz: 1.1, size: 0.6, grow: 1.4, max: rnd(1.8, 2.6), r: 0.3, g: 0.3, b: 0.3, a: 0.35, drag: 0.5 });
      glow.put(b.x, b.y, 0.06, 7, 1, 0, 1, 0.62, 0.3, 0.4 * lit);
      glow.put(b.x, b.y, b.z - groundAt(b.x, b.y) + 0.15, 1.1, 1, 0, 1, 0.75, 0.4, 0.7 * lit);
    });
    if (best < 0) return;
    const b = this.barrels[best], flicker = 0.85 + 0.15 * Math.sin(performance.now() / 70) * Math.sin(performance.now() / 190);
    this.light.position.set(b.x, b.z + 0.5, b.y);
    this.light.intensity = BRIGHT * lit * flicker;
  }
}
