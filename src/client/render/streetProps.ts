// Street furniture that stays put: the live traffic-light heads (render/signalHeads.ts), bus shelters,
// and unified multi-silhouette Bayhaven Press newspaper/magazine kiosk rows (3 Blender kiosk styles ×
// 6 Bayhaven parody papers with crisp textured fronts in TileBatches).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ZONES } from '../../shared/packs';
import type { Rng } from '../../shared/rng';
import type { Breakables } from '../../shared/world/breakables';
import type { City } from '../../shared/world/cityTypes';
import { groundAt } from '../../shared/world/terrain';
import { WORLD } from '../../shared/world/worldSpec';
import { Batch, lambert, UNIT } from './instancing';
import { streetModel } from './models';
import { type SignalGlow, SignalHeads, type View } from './signalHeads';
import { NEWS_PAPERS, newsKioskAtlas } from './streetPropArt';
import type { BatchSlot, TileBatches } from './tileBatches';

type KioskModel = 'newsbox' | 'newsbox_free' | 'newsbox_ped';
const KIOSK_SPECS: readonly { id: KioskModel; x: number; y: number; w: number; h: number }[] = [
  { id: 'newsbox', x: -0.257, y: 0.51, w: 0.42, h: 0.78 },
  { id: 'newsbox_free', x: -0.264, y: 0.52, w: 0.43, h: 0.82 },
  { id: 'newsbox_ped', x: -0.235, y: 0.835, w: 0.36, h: 0.44 },
];

const kioskGeoCache = new Map<string, { body: THREE.BufferGeometry; face: THREE.BufferGeometry }>();
let newsDecalMat: THREE.MeshStandardMaterial | undefined;

/** Builds a cached tinted Blender kiosk body + mapped Bayhaven Press front-decal geometry. */
function kioskGeosFor(spec: (typeof KIOSK_SPECS)[number], paperIdx: number): { body: THREE.BufferGeometry; face: THREE.BufferGeometry } | undefined {
  const key = `${spec.id}:${paperIdx}`;
  const hit = kioskGeoCache.get(key);
  if (hit) return hit;
  const model = streetModel(spec.id);
  if (!model || !model.parts.length) return undefined;
  const tint = new THREE.Color(NEWS_PAPERS[paperIdx].color);
  const indexed = model.parts.every((pt) => pt.geometry.index);
  const geos = model.parts.map((pt) => {
    const src = indexed ? pt.geometry : pt.geometry.index ? pt.geometry.toNonIndexed() : pt.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position'));
    g.setAttribute('normal', src.getAttribute('normal'));
    if (indexed) g.setIndex(src.index);
    const col = pt.material === 'st_news' ? tint : pt.color;
    const n = g.getAttribute('position').count, cols = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cols.set([col.r, col.g, col.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  });
  const atlas = newsKioskAtlas();
  if (!newsDecalMat) newsDecalMat = new THREE.MeshStandardMaterial({ map: atlas.texture, roughness: 0.42, metalness: 0.08 });
  const [u0, v0, du, dv] = atlas.uvOf(paperIdx);
  const face = new THREE.PlaneGeometry(spec.w, spec.h);
  const uv = face.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * du, v0 + uv.getY(i) * dv);
  face.rotateY(-Math.PI / 2).translate(spec.x, spec.y, 0);
  const built = { body: mergeGeometries(geos)!, face };
  kioskGeoCache.set(key, built);
  return built;
}

export class StreetProps {
  /** The traffic lights' heads (render/signalHeads.ts; the posts and arms: render/breakables.ts). */
  private heads: SignalHeads | null = null;

  /** `batches`: the street props' tile batches (render/tileBatches.ts), where the heads & kiosks go. */
  constructor(scene: THREE.Scene, private city: City, rng: Rng, batches: TileBatches, props: Breakables) {
    if (!WORLD.modern) return; // an older era: no modern street furniture
    const box = new Batch(UNIT.box(), lambert());
    this.heads = new SignalHeads(scene, props.signals, batches);
    this.sidewalkClutter(box, rng, batches);
    // Parks' and plazas' benches, lamps and fountains: render/parkView.ts.
    box.build(scene);
  }

  updateSignals(serverSeconds: number, view: View, gloom: number, night: number): SignalGlow[] {
    return this.heads?.update(serverSeconds, view, gloom, night) ?? [];
  }

  setSignalDown(k: number, down: boolean): void {
    this.heads?.setDown(k, down);
  }

  private sidewalkClutter(box: Batch, rng: Rng, batches: TileBatches): void {
    const kioskSlots: { slots: BatchSlot[]; x: number; y: number; g: number; turn: number }[] = [];
    for (const b of this.city.blocks) {
      const z = ZONES[b.zone];
      if (z.layout === 'park' || z.layout === 'compound' || !z.busy) continue;
      const r = b.rect;
      // Varied 2-4 kiosk newspaper/magazine rows at busy corners (mixed silhouettes & Bayhaven papers!).
      for (const [cx, cy, sx, sy] of [[r.x0, r.y0, 1, 1], [r.x1, r.y0, -1, 1], [r.x1, r.y1, -1, -1], [r.x0, r.y1, 1, -1]] as const) {
        if (!rng.chance(0.32)) continue;
        const alongX = rng.chance(0.5), n = rng.int(2, 4);
        const ox = alongX ? 0 : -sx, oy = alongX ? -sy : 0;
        const turn = Math.atan2(-oy, ox);
        const startPaper = rng.int(0, NEWS_PAPERS.length - 1);
        for (let k = 0; k < n; k++) {
          const off = 3.2 + k * 0.58;
          const x = cx + sx * (alongX ? off : 0.75), y = cy + sy * (alongX ? 0.75 : off), g = groundAt(x, y);
          const paperIdx = (startPaper + k) % NEWS_PAPERS.length;
          // Mix classic turret boxes, chunky rounded FREE boxes & slim pedestal stands right next to each other!
          const spec = paperIdx === 0 ? KIOSK_SPECS[0] : KIOSK_SPECS[rng.int(0, KIOSK_SPECS.length - 1)];
          const built = kioskGeosFor(spec, paperIdx);
          if (built && newsDecalMat) {
            kioskSlots.push({
              slots: [batches.add(x, y, 'solid', built.body), batches.add(x, y, 'solid', built.face, newsDecalMat)],
              x, y, g, turn,
            });
          } else {
            box.add(x, g, y, 0.5, 1.05, 0.5, NEWS_PAPERS[paperIdx].color);
            box.add(x, g + 1.05, y, 0.54, 0.04, 0.54, '#2b2d30');
          }
        }
      }
    }
    if (kioskSlots.length) {
      batches.afterBuild(() => {
        const pose = new THREE.Object3D();
        for (const p of kioskSlots) {
          pose.position.set(p.x, p.g, p.y);
          pose.rotation.set(0, p.turn, 0);
          pose.updateMatrix();
          for (const sl of p.slots) sl.setMatrix(pose.matrix);
        }
      });
    }
  }
}
