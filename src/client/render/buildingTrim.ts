// Fine rooftop and awning parts switch together by block. Both levels use the same lot and cutaway
// owners. Distance is measured to the buildings' footprints so a long frontage stays detailed
// all the way along it. Raised cameras see detailed roofs farther out.
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { groundAt } from '../../shared/world/terrain';
import type { DetailBatches } from './buildingDetail';
import { TILE, tileKey } from './instancing';

export interface TrimLevels { near: DetailBatches; far: DetailBatches }
interface Section { rect: Rect; near: THREE.Group; far: THREE.Group }
// Match the 240 m static facade batches. Both levels keep every original
// instance and lot. Distance still uses the union of the building footprints.
const TRIM_TILE = TILE * 1.5;
const REACH = 80, BAND = 12;

function copy(b: DetailBatches): DetailBatches {
  return { box: b.box.emptyCopy(), flat: b.flat.emptyCopy(), glass: b.glass.emptyCopy(), cyl: b.cyl.emptyCopy(), gable: b.gable.emptyCopy() };
}

export class BuildingTrim {
  private pending = new Map<number, { rect: Rect; levels: TrimLevels }>();
  private sections: Section[] = [];
  private last = new THREE.Vector3(Infinity, Infinity, Infinity);
  private down = false;
  private zoom = 1;
  private forward = new THREE.Vector3();

  forBuilding(r: Rect, base: DetailBatches, owner: number, lot: number): TrimLevels {
    const key = tileKey((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, TRIM_TILE);
    let cell = this.pending.get(key);
    if (!cell) {
      cell = { rect: { ...r }, levels: { near: copy(base), far: copy(base) } };
      this.pending.set(key, cell);
    }
    const b = cell.rect;
    b.x0 = Math.min(b.x0, r.x0);
    b.x1 = Math.max(b.x1, r.x1);
    b.y0 = Math.min(b.y0, r.y0);
    b.y1 = Math.max(b.y1, r.y1);
    for (const level of [cell.levels.near, cell.levels.far]) for (const batch of Object.values(level)) {
      batch.owner = owner; batch.lot = lot; batch.elevation=base.box.elevation;
    }
    return cell.levels;
  }

  build(scene: THREE.Scene): void {
    for (const { rect, levels } of this.pending.values()) {
      const near = new THREE.Group(), far = new THREE.Group();
      for (const batch of Object.values(levels.near)) batch.buildTile(near);
      for (const batch of Object.values(levels.far)) batch.buildTile(far);
      far.visible = false;
      scene.add(near, far);
      this.sections.push({ rect, near, far });
    }
    this.pending.clear();
  }

  update(camera: THREE.Camera): void {
    const eye = camera.position, down = camera.getWorldDirection(this.forward).y <= -0.97;
    const zoom = camera instanceof THREE.PerspectiveCamera ? Math.max(1, camera.zoom) : 1;
    if (down === this.down && Math.abs(zoom - this.zoom) < 0.05 && this.last.distanceToSquared(eye) < 16) return;
    this.down = down;
    this.zoom = zoom;
    this.last.copy(eye);
    const reach = REACH * zoom + 3 * Math.max(0, eye.y - groundAt(eye.x, eye.z));
    for (const { rect, near, far } of this.sections) {
      const dx = Math.max(rect.x0 - eye.x, 0, eye.x - rect.x1);
      const dz = Math.max(rect.y0 - eye.z, 0, eye.z - rect.y1);
      const limit = reach + (near.visible ? BAND : 0);
      near.visible = down || dx * dx + dz * dz <= limit * limit;
      far.visible = !near.visible;
    }
  }
}
