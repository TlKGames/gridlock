import {streetDrainage} from './streetDrainage';
import {tidal,MEAN_SEA,TIDE_RANGE} from '../../shared/world/coastHeight';
// Near the camera, detailed ground tiles are built a few milliseconds at a time. A flat city's
// streets are painted citywide before play; local detail blends over that continuous surface.
// Hilly and authored maps stream terrain out along the view using farGround.ts.
import * as THREE from 'three';
import type { CityMap } from '../../shared/world/city';
import { LAND0, LAND_X1, LAND_Y1, MAP_H, MAP_W } from '../../shared/world/cityTypes';
import { WORLD } from '../../shared/world/worldSpec';
import { buildRoadMarkings } from './roadMarkings';
import { buildBrush } from './brush';
import { CHUNK, GROUND_PX, PREVIEW_PX, paintChunk } from './groundPaint';
import { hasWild } from './groundRelief';
import { streetGround } from './streetGround';
import { KERB_H, raisedPavements } from '../../shared/world/pavement';
import { type GroundOverview, groundSheen, groundWet, withGroundDetail } from './groundDetail';
import { strataOf, terrainGeo, terrainMaterial } from './terrainMesh';
import { atEyeLevel, eyeCamera } from './eyeLevel';
import { GroundAtlas } from './groundAtlas';
import { FarGround } from './farGround';
import { withSnow } from './seasonLook';

/** `brush`: its bushes (brush.ts), built and dropped with it. */
interface Chunk { mesh: THREE.Mesh; tex: THREE.CanvasTexture; used: number; brush: THREE.InstancedMesh[] }

// RGBA8 plus mipmaps. Visible tiles take priority if a very wide view exceeds the budget.
const CACHE_BYTES = 64 * 1024 * 1024;
const textureBytes = (tex: THREE.CanvasTexture) => tex.image.width * tex.image.height * 4 * 4 / 3;
/** Chunks on screen built at once per frame; the time (ms) per frame for the job in the margin. */
const URGENT_PER_FRAME = 3;
const BUILD_BUDGET_MS = 3;
/** The margin the camera's view rect has round what's on screen (render/camera.ts viewRect). */
const VIEW_MARGIN = 40;
/** At eye level, the farthest the ground's streamed out along the view (m; past it, deep in the fog,
 *  the plain ground under the chunks). */
const FAR_MAX = 500;
const eyeAt = new THREE.Vector3(), eyeDir = new THREE.Vector3();
/** Chunk columns over the map's width, rows over its height; a chunk's key is j * NC + i. */
const NC = Math.ceil(MAP_W / CHUNK), NR = Math.ceil(MAP_H / CHUNK);

/** A chunk being built over frames. */
interface Job { k: number; steps: Generator<void> }

export class Ground {
  private chunks = new Map<number, Chunk>();
  private job: Job | null = null;
  private geo = new THREE.PlaneGeometry(CHUNK, CHUNK).rotateX(-Math.PI / 2);
  private sea: THREE.Mesh;
  /** The surface beneath the local tiles and beyond them. */
  private land: THREE.Mesh;
  /** Coarse chunks out along the view at eye level, until the full one's built in their place. */
  readonly far?: FarGround;
  private overview?: GroundOverview;
  private atlas?: GroundAtlas;
  private cacheBytes = CACHE_BYTES;
  /** Tiles for the pending Sellow shot, retained across frames until it is captured. */
  private preparedPhoto = new Set<number>();
  private frame = 0;
  private lastX = 0;
  private lastY = 0;

  constructor(private scene: THREE.Scene, private map: CityMap, private renderer: THREE.WebGLRenderer, overview?: HTMLCanvasElement) {
    // Sea or bare rock outside the map. Water has its own surfaces above it (water.ts).
    const past = map.city.edge === 'sea' ? '#1f4250' : '#6e5440';
    const cx = MAP_W / 2, cy = MAP_H / 2, R = 4000;
    const rect = (x0: number, y0: number, x1: number, y1: number) => [new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y0), new THREE.Vector2(x1, y1), new THREE.Vector2(x0, y1)];
    const shape = new THREE.Shape(rect(cx - R, cy - R, cx + R, cy + R));
    shape.holes.push(new THREE.Path(rect(LAND0, LAND0, LAND_X1, LAND_Y1)));
    const under = (s: THREE.Shape, color: string) => new THREE.Mesh(new THREE.ShapeGeometry(s).rotateX(Math.PI / 2), new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    this.sea = under(shape, past);
    if (map.city.edge === 'sea') {
      this.sea.renderOrder = -5;
      (this.sea.material as THREE.Material).depthWrite = false;
    }
    // In a flat city the backdrop is the actual street artwork. Align the road plane with the
    // full tiles and below their markings. A flat plane at sidewalk height buries them by 13 cm.
    if (overview) {
      const { lo, hiX, hiY } = map.shore;
      const w = hiX - lo, h = hiY - lo;
      const tex = new THREE.CanvasTexture(overview);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      this.cacheBytes -= textureBytes(tex);
      this.overview = { tex, bounds: new THREE.Vector4(lo, lo, 1 / w, 1 / h), time: { value: 0 } };
      const geometry = this.atlas = new GroundAtlas(lo, hiX, hiY, map);
      const material = withGroundDetail(new THREE.MeshLambertMaterial({ map: tex }),undefined,false,false,tidal(map.city)?map.river:null,map.city.landscape?map:undefined);
      this.land = new THREE.Mesh(geometry, material);
      this.land.position.set(lo + w / 2, -KERB_H, lo + h / 2);
      this.land.renderOrder = 1; // Let closer opaque ground reject covered backdrop pixels.
    } else {
      this.land = under(new THREE.Shape(rect(LAND0, LAND0, LAND_X1, LAND_Y1)), WORLD.ground);
      withSnow(this.land.material as THREE.MeshLambertMaterial);
      this.far = new FarGround(scene, map, renderer);
    }
    // Below the lowest wash (world/terrain.ts), or it would show through wherever the land dips.
    const t = map.city.terrain;
    let low = tidal(map.city)?MEAN_SEA-TIDE_RANGE:0;
    if (t) for (let k = 0; k < t.base.length; k++) low = Math.min(low, t.base[k] - t.gorgeD[k]);
    if (raisedPavements(map)) low = Math.min(low, -KERB_H);
    this.sea.position.y = -0.05 + (low < 0 ? low - 0.5 : 0);
    if (!overview) this.land.position.y = this.sea.position.y;
    this.sea.receiveShadow = this.land.receiveShadow = true;
    scene.add(this.sea, this.land);
    // paintCityGround leaves its canvas in map coordinates for the final paint layer.
    if (overview) streetDrainage(scene,map);
    buildRoadMarkings(scene, map, overview?.getContext('2d') ?? undefined);
  }

  update(view: { x0: number; y0: number; x1: number; y1: number }): void {
    this.frame++;
    if (this.overview) this.overview.time.value = performance.now() / 1000;
    const i0 = Math.max(0, Math.floor(view.x0 / CHUNK)), i1 = Math.min(NC - 1, Math.floor(view.x1 / CHUNK));
    const j0 = Math.max(0, Math.floor(view.y0 / CHUNK)), j1 = Math.min(NR - 1, Math.floor(view.y1 / CHUNK));
    const cx = (view.x0 + view.x1) / 2, cy = (view.y0 + view.y1) / 2;
    const aheadX = cx + THREE.MathUtils.clamp((cx - this.lastX) * 20, -VIEW_MARGIN, VIEW_MARGIN);
    const aheadY = cy + THREE.MathUtils.clamp((cy - this.lastY) * 20, -VIEW_MARGIN, VIEW_MARGIN);
    this.lastX = cx;
    this.lastY = cy;
    const missing: [number, number, number][] = [];
    const previews: [number, number, number][] = [];
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = this.chunks.get(j * NC + i);
        if (c) {
          c.used = this.frame;
          if (c.tex.image.width === CHUNK * GROUND_PX) continue;
        } else this.far?.touch(j * NC + i, this.frame); // (shown until the full chunk's built)
        const d = ((i + 0.5) * CHUNK - aheadX) ** 2 + ((j + 0.5) * CHUNK - aheadY) ** 2;
        (c ? previews : missing).push([i, j, d]);
      }
    }
    missing.sort((a, b) => a[2] - b[2]);
    previews.sort((a, b) => a[2] - b[2]);
    // On screen: built now, whole (finishing it if it's the job under way). Nearest first. One the far
    // ground covers already waits for the job in the margin.
    const onScreen = (i: number, j: number) => (i + 1) * CHUNK > view.x0 + VIEW_MARGIN && i * CHUNK < view.x1 - VIEW_MARGIN
      && (j + 1) * CHUNK > view.y0 + VIEW_MARGIN && j * CHUNK < view.y1 - VIEW_MARGIN;
    let urgent = 0;
    for (const [i, j] of missing) {
      if (this.overview || urgent >= URGENT_PER_FRAME) break;
      if (!onScreen(i, j) || this.far?.has(j * NC + i)) continue;
      const k = j * NC + i;
      const steps = this.job?.k === k ? this.job.steps : this.build(i, j, PREVIEW_PX);
      if (this.job?.k === k) this.job = null;
      while (!steps.next().done) { /* all of it, this frame */ }
      urgent++;
    }
    // At eye level, the ground out along the view to the fog, coarse (refined once it's near).
    const far = !this.far ? [] : this.farTiles(i0, i1, j0, j1);
    const farKeys = new Set(far.map(([i, j]) => j * NC + i));
    // In the margin: the job, a few milliseconds a frame; the nearest missing chunk next, then the
    // nearest missing far out along the view, then a near one sharpened.
    if (this.job) {
      const i = this.job.k % NC, j = Math.floor(this.job.k / NC);
      if ((i < i0 || i > i1 || j < j0 || j > j1) && !farKeys.has(this.job.k)) this.job = null;
    }
    const t0 = performance.now();
    while (performance.now() - t0 < BUILD_BUDGET_MS) {
      if (!this.job) {
        const next = missing.find(([i, j]) => !this.chunks.has(j * NC + i));
        const out = next || !this.far || this.far.full ? undefined : far.find(([i, j]) => !this.chunks.has(j * NC + i) && !this.far?.has(j * NC + i));
        const tile = next ?? out ?? previews[0];
        if (!tile) break;
        const [i, j] = tile, k = j * NC + i;
        this.job = { k, steps: next ? this.build(i, j, GROUND_PX) : out ? this.far!.build(k, i, j, this.frame) : this.refine(i, j) };
      }
      if (this.job.steps.next().done) {
        this.job = null;
        break; // At most one background texture becomes ready for upload per frame.
      }
    }
    this.evict();
    this.far?.update(this.frame, far.length);
  }

  /** At eye level (chase and first person, eyeLevel.ts) the view runs far past the camera's rect
   *  round its feet: the chunks out along it to the fog (or FAR_MAX), clamped to the map, outside the
   *  rect, nearest first. Those already built are kept (used this frame). Looking down: none. */
  private farTiles(i0: number, i1: number, j0: number, j1: number): [number, number, number][] {
    const cam = atEyeLevel() ? eyeCamera() : null;
    if (!(cam instanceof THREE.PerspectiveCamera)) return [];
    cam.getWorldPosition(eyeAt);
    cam.getWorldDirection(eyeDir);
    const fx = eyeDir.x, fy = eyeDir.z, fl = Math.hypot(fx, fy);
    if (fl < 1e-3) return [];
    const fog = this.scene.fog as THREE.Fog | null;
    const reach = Math.min(FAR_MAX, fog?.far ?? FAR_MAX, cam.far);
    // Half the view across, and a chunk's own half-diagonal either side of it.
    const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect), r = CHUNK * 0.71;
    const ex = eyeAt.x, ey = eyeAt.z, out: [number, number, number][] = [];
    const a0 = Math.max(0, Math.floor((ex - reach) / CHUNK)), a1 = Math.min(NC - 1, Math.floor((ex + reach) / CHUNK));
    const b0 = Math.max(0, Math.floor((ey - reach) / CHUNK)), b1 = Math.min(NR - 1, Math.floor((ey + reach) / CHUNK));
    for (let j = b0; j <= b1; j++) {
      for (let i = a0; i <= a1; i++) {
        if (i >= i0 && i <= i1 && j >= j0 && j <= j1) continue;
        const dx = (i + 0.5) * CHUNK - ex, dy = (j + 0.5) * CHUNK - ey, d = Math.hypot(dx, dy);
        if (d > reach + r) continue;
        const off = Math.acos(THREE.MathUtils.clamp((dx * fx + dy * fy) / (d * fl), -1, 1));
        if (d > r && off > half + Math.asin(Math.min(1, r / d))) continue;
        const c = this.chunks.get(j * NC + i);
        if (c) c.used = this.frame;
        this.far?.touch(j * NC + i, this.frame);
        out.push([i, j, d]);
      }
    }
    return out.sort((a, b) => a[2] - b[2]);
  }

  /** Whole-resolution ground under a view away from the camera's (hud listing photos), one chunk a
   *  call, all of it at once; true once it's all there. */
  prepare(view: { x0: number; y0: number; x1: number; y1: number }): boolean {
    const i0 = Math.max(0, Math.floor(view.x0 / CHUNK)), i1 = Math.min(NC - 1, Math.floor(view.x1 / CHUNK));
    const j0 = Math.max(0, Math.floor(view.y0 / CHUNK)), j1 = Math.min(NR - 1, Math.floor(view.y1 / CHUNK));
    // The ordinary camera increments the frame and evicts older distant tiles
    // after this call. Retain the whole photo footprint until the shot is taken.
    this.preparedPhoto.clear();
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++)
      this.preparedPhoto.add(j * NC + i);
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * NC + i, c = this.chunks.get(k);
        if (c) c.used = this.frame;
        if (c && c.tex.image.width === CHUNK * GROUND_PX) continue;
        if (this.job?.k === k) this.job = null;
        const steps = c ? this.refine(i, j) : this.build(i, j, GROUND_PX, true);
        while (!steps.next().done) { /* all of it, now */ }
        return false;
      }
    }
    return true;
  }

  /** The photo has been taken; normal ground-cache eviction may resume. */
  releasePrepared(): void { this.preparedPhoto.clear(); }

  private *texture(i: number, j: number, px: number): Generator<void, THREE.CanvasTexture> {
    const canvas = document.createElement('canvas');
    yield* paintChunk(this.map, i, j, canvas, px);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.generateMipmaps = true;
    this.renderer.initTexture(tex);
    return tex;
  }

  private *refine(i: number, j: number): Generator<void> {
    const chunk = this.chunks.get(j * NC + i)!;
    const tex = yield* this.texture(i, j, GROUND_PX);
    (chunk.mesh.material as THREE.MeshLambertMaterial).map = tex;
    chunk.tex.dispose();
    chunk.tex = tex;
  }

  private *build(i: number, j: number, px: number, immediate = false): Generator<void> {
    // alphaTest: a trench's cut-out (groundPaint.ts) shows through.
    // Out in the hills a bent surface (terrainMesh.ts) that shades and casts shadow; else flat.
    const hills = yield* terrainGeo(i * CHUNK, j * CHUNK, CHUNK);
    // Upload last so a canceled terrain job has no GPU resources to release.
    const tex = yield* this.texture(i, j, px);
    const mat = hills ? terrainMaterial(tex, strataOf(this.map, (i + 0.5) * CHUNK, (j + 0.5) * CHUNK))
      : withGroundDetail(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }), this.overview, immediate, this.atlas?.hasRamp(i, j),tidal(this.map.city)?this.map.river:null,this.map.city.landscape?this.map:undefined);
    // A town with curbs: the road a step down from the land (streetGround.ts), in the chunk's paint.
    const street = hills ? null : streetGround(this.map, i * CHUNK, j * CHUNK, CHUNK);
    const mesh = new THREE.Mesh(hills ?? street ?? this.geo, mat);
    mesh.castShadow = !!hills;
    mesh.position.set((i + 0.5) * CHUNK, 0, (j + 0.5) * CHUNK);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    const brush = hasWild() ? buildBrush(this.scene, this.map, i * CHUNK, j * CHUNK, CHUNK) : [];
    this.chunks.set(j * NC + i, { mesh, tex, used: this.frame, brush });
    this.atlas?.setDetailed(i, j, true);
    this.far?.drop(j * NC + i); // (the coarse one it replaces)
    (mat as THREE.MeshLambertMaterial).color.setScalar(this.shade);
  }

  private shade = 1;
  /** Rain on the ground (0 dry .. 1 soaked): wet asphalt and paving go darker, and shine with the sky
   *  (the fog's color, the horizon's) at a low angle (groundDetail.ts). */
  setWet(wet: number): void {
    groundWet.value = wet;
    const fog = this.scene.fog as THREE.Fog | null;
    if (fog) groundSheen.value.copy(fog.color);
    const shade = 1 - 0.38 * wet;
    if (Math.abs(shade - this.shade) < 0.005) return;
    this.shade = shade;
    for (const c of this.chunks.values()) (c.mesh.material as THREE.MeshLambertMaterial).color.setScalar(shade);
    if (this.far) this.far.material.color.setScalar(shade);
    (this.land.material as THREE.MeshLambertMaterial).color.set(this.overview ? 0xffffff : WORLD.ground).multiplyScalar(shade);
  }

  private evict(): void {
    let bytes = 0;
    for (const c of this.chunks.values()) bytes += textureBytes(c.tex);
    if (bytes <= this.cacheBytes) return;
    const sorted = [...this.chunks.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [k, c] of sorted) {
      if (bytes <= this.cacheBytes) break;
      if (c.used === this.frame || this.preparedPhoto.has(k)) continue;
      bytes -= textureBytes(c.tex);
      this.scene.remove(c.mesh);
      (c.mesh.material as THREE.Material).dispose();
      if (c.mesh.geometry !== this.geo) c.mesh.geometry.dispose();
      for (const k of c.mesh.children) (k as THREE.Mesh).geometry.dispose();
      c.tex.dispose();
      // The bush shape and material are shared; only each chunk's instances go.
      for (const b of c.brush) { this.scene.remove(b); b.dispose(); }
      this.chunks.delete(k);
      this.atlas?.setDetailed(k % NC, Math.floor(k / NC), false);
    }
  }
}
