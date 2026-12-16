// Each street's snow as the city's shaders see it (the deep-snow look, roadSnowLook.ts): the server
// keeps how deep it lies on every street and off them (shared/sim/snow.ts RoadSnow, sent in the
// snapshots), and this hands that to the GPU. Four textures:
//   the index: which street a spot belongs to (2 m cells over the city, built once), so a fragment
//     finds its street in one fetch; spots near no street hold none;
//   the streets: each one's line, half width and driving lanes (built once);
//   the state: each one's depth, whether a plow has packed it, and the snow a plow has pushed onto
//     its curbs (kept here: the berms build as plows go by and settle as the snow melts), and
//     how many cuts it has;
//   the cuts: a street's plowed strips (the snow on them, then each cut's strips and its from and
//     to along the street: shared/sim/snow.ts).
// The state is a texel a street (a few thousand bytes), the cuts MAX_CUTS + 1; refreshed only when
// a street changes.
import * as THREE from 'three';
import { GROUND_CAP, MAX_CUTS, PACKED, ROAD_CAP, SNOW_STEP_IN, STRIP, snowDepthIn, type RoadSnow } from '../../shared/sim/snow';
import type { CityMap } from '../../shared/world/city';
import type { City } from '../../shared/world/cityTypes';
import { LANE_W } from '../../shared/world/cityTypes';

/** The index's cells (m), and how far past a street's edge it still counts (m: its curb berm). */
const CELL = 2, REACH = 3;
/** Streets a row in the streets' and the state's textures. */
const COLS = 64;
/** Pushed snow a curb's berm can hold (half inches of the street's depth, plowed off again and again). */
const BERM_CAP = 96;

/** The textures and their sizes, as shader uniforms (roadSnowUniforms puts them on a shader). */
export const roadSnow = {
  uRsIndex: { value: null as THREE.Texture | null },
  uRsSegs: { value: null as THREE.Texture | null },
  uRsState: { value: null as THREE.Texture | null },
  uRsCuts: { value: null as THREE.Texture | null },
  /** x the index's cell (m), y streets a row, z the snow off the road (0..1 of 3 feet), w 1 while
   *  there's any snow state to show (0: the shaders fall back to the plain snow cover). */
  uRsInfo: { value: new THREE.Vector4(CELL, COLS, 0, 0) },
  /** Toward the sun (game x, up, game y): the berms' faces lit and shaded. */
  uRsSun: { value: new THREE.Vector3(0.3, 1, 0.2).normalize() },
  /** 1: nobody's driven the snow yet (the front end's city, front/backdropSnow.ts): no wheel paths
   *  worn to slush. 0 in a game. */
  uRsFresh: { value: 0 },
};

/** Puts the road-snow uniforms on a shader (in an onBeforeCompile). */
export function roadSnowUniforms(sh: THREE.WebGLProgramParametersWithUniforms): void {
  Object.assign(sh.uniforms, roadSnow);
}

/** The snow lying now, and the city it lies on (RoadSnowMap.update). */
let lying: { snow: RoadSnow; map: CityMap; roofed: Uint8Array; cols: number } | null = null;

/** How deep the snow is under (x, y) (m) as physics reckons it (shared/sim/snow.ts: the driving
 *  lanes worn down), for people and wheels to sink into (render/worldView.ts); none indoors. */
export function snowUnder(x: number, y: number): number {
  if (!lying?.snow.live) return 0;
  const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
  if (i >= 0 && j >= 0 && i < lying.cols && lying.roofed[j * lying.cols + i]) return 0;
  return snowDepthIn(lying.snow.at(lying.map, x, y)) * 0.0254;
}

/** The surface code under (x, y) as physics reads it (shared/sim/snow.ts; 0 bare or indoors), and
 *  whether it's a street (a snowmobile's skis spark on one bare: render/worldView.ts). */
export function surfaceUnder(x: number, y: number): { code: number; street: boolean } {
  if (!lying) return { code: 0, street: false };
  const street = lying.map.onRoad(x, y);
  if (!lying.snow.live) return { code: 0, street };
  const i = Math.floor(x / CELL), j = Math.floor(y / CELL);
  if (i >= 0 && j >= 0 && i < lying.cols && lying.roofed[j * lying.cols + i]) return { code: 0, street };
  return { code: lying.snow.at(lying.map, x, y), street };
}

/** How deep the snow lies off the streets (m): what a plow's blade still finds to throw on a street
 *  it's packed (render/workParts.ts). */
export const snowOffRoad = (): number => (lying?.snow.live ? lying.snow.ground * SNOW_STEP_IN * 0.0254 : 0);

/** A placeholder until a city's built (a 1x1 texel of nothing), so shaders always have textures. */
const none = (format: THREE.PixelFormat, type: THREE.TextureDataType) => {
  const t = new THREE.DataTexture(type === THREE.FloatType ? new Float32Array(4) : new Uint8Array(4), 1, 1, format, type);
  t.needsUpdate = true;
  return t;
};
roadSnow.uRsIndex.value = none(THREE.RGBAFormat, THREE.UnsignedByteType); // (read as rg: zero, no street)
roadSnow.uRsSegs.value = none(THREE.RGBAFormat, THREE.FloatType);
roadSnow.uRsState.value = none(THREE.RGBAFormat, THREE.UnsignedByteType);
roadSnow.uRsCuts.value = none(THREE.RGBAFormat, THREE.FloatType);
/** Texels a street in the cuts' texture: the snow on them, then each cut. */
export const CUT_TEXELS = MAX_CUTS + 1;

const dataTex = (data: Uint8Array<ArrayBuffer> | Float32Array<ArrayBuffer>, w: number, h: number, format: THREE.PixelFormat = THREE.RGBAFormat) => {
  const t = new THREE.DataTexture(data, w, h, format, data instanceof Float32Array ? THREE.FloatType : THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};

export class RoadSnowMap {
  private state: Uint8Array<ArrayBuffer>;
  private stateTex: THREE.DataTexture;
  private cuts: Float32Array<ArrayBuffer>;
  private cutsTex: THREE.DataTexture;
  /** What each street's value and cuts were when last drawn, and the snow pushed onto its curbs
   *  (half inches). */
  private seen: Uint8Array;
  private seenCuts: number[][];
  private berm: Float32Array;
  private ground = 0;

  private city: City;
  private roofed = new Uint8Array(0);
  private cols = 0;

  constructor(private map: CityMap) {
    const city = this.city = map.city;
    const segs = city.segs, rows = Math.max(1, Math.ceil(segs.length / COLS));
    // The streets: (x0, y0, ux, uy), (half width, driving half width, length, straight joins), two texels each.
    const geo = new Float32Array(COLS * 2 * rows * 4);
    for (const s of segs) {
      const ux = s.ux ?? (s.axis === 'h' ? 1 : 0), uy = s.uy ?? (s.axis === 'v' ? 1 : 0);
      const o = ((Math.floor(s.id / COLS) * COLS * 2) + (s.id % COLS) * 2) * 4;
      // A rail corridor can split a straight street without adding a crossing.
      // A lookup cell straddling that join must keep the curb on both sides.
      const straight = (node: number) => {
        const ids = city.nodes[node].segs;
        if (ids.length !== 2) return false;
        const other = segs[ids[0] === s.id ? ids[1] : ids[0]];
        const vx = other.ux ?? (other.axis === 'h' ? 1 : 0);
        const vy = other.uy ?? (other.axis === 'v' ? 1 : 0);
        return Math.abs(ux * vy - uy * vx) < 0.0001;
      };
      const joins = (straight(s.a) ? 1 : 0) + (straight(s.b) ? 2 : 0);
      geo.set([s.x0, s.y0, ux, uy, s.width / 2, Math.min(s.width / 2, s.lanes * LANE_W), Math.hypot(s.x1 - s.x0, s.y1 - s.y0), joins], o);
    }
    roadSnow.uRsSegs.value = dataTex(geo, COLS * 2, rows);
    this.state = new Uint8Array(COLS * rows * 4);
    this.stateTex = dataTex(this.state, COLS, rows);
    roadSnow.uRsState.value = this.stateTex;
    this.cuts = new Float32Array(COLS * CUT_TEXELS * rows * 4);
    this.cutsTex = dataTex(this.cuts, COLS * CUT_TEXELS, rows);
    roadSnow.uRsCuts.value = this.cutsTex;
    this.seen = new Uint8Array(segs.length);
    this.seenCuts = Array.from({ length: segs.length }, () => []);
    this.berm = new Float32Array(segs.length);
    roadSnow.uRsIndex.value = this.index();
  }

  /** The index: each cell the nearest street within its half width and REACH, its id + 1 (rg). */
  private index(): THREE.DataTexture {
    let w = 0, h = 0;
    for (const s of this.city.segs) { w = Math.max(w, s.x0, s.x1); h = Math.max(h, s.y0, s.y1); }
    const cols = Math.ceil((w + 40) / CELL), rows = Math.ceil((h + 40) / CELL);
    const data = new Uint8Array(cols * rows * 2), best = new Float32Array(cols * rows).fill(Infinity);
    for (const s of this.city.segs) {
      const ux = s.ux ?? (s.axis === 'h' ? 1 : 0), uy = s.uy ?? (s.axis === 'v' ? 1 : 0);
      const len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0), out = s.width / 2 + REACH;
      const i0 = Math.max(0, Math.floor((Math.min(s.x0, s.x1) - out) / CELL)), i1 = Math.min(cols - 1, Math.ceil((Math.max(s.x0, s.x1) + out) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(s.y0, s.y1) - out) / CELL)), j1 = Math.min(rows - 1, Math.ceil((Math.max(s.y0, s.y1) + out) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * CELL - s.x0, dy = (j + 0.5) * CELL - s.y0;
        const along = dx * ux + dy * uy, across = Math.abs(dx * uy - dy * ux);
        // Past its ends it's a junction's: the distance to the end, so the crossing street wins there.
        const d = across + Math.max(0, -along, along - len);
        if (d > out || d >= best[j * cols + i]) continue;
        best[j * cols + i] = d;
        const id = s.id + 1, o = (j * cols + i) * 2;
        data[o] = id & 255; data[o + 1] = id >> 8;
      }
    }
    // Under a roof, nobody wades (a cell whose middle is inside a building).
    const roofed = this.roofed = new Uint8Array(cols * rows);
    this.cols = cols;
    for (const { rect: r } of this.city.buildings) {
      const i0 = Math.max(0, Math.ceil(r.x0 / CELL - 0.5)), i1 = Math.min(cols - 1, Math.floor(r.x1 / CELL - 0.5));
      const j0 = Math.max(0, Math.ceil(r.y0 / CELL - 0.5)), j1 = Math.min(rows - 1, Math.floor(r.y1 / CELL - 0.5));
      for (let j = j0; j <= j1; j++) roofed.fill(1, j * cols + i0, j * cols + i1 + 1);
    }
    // Two bytes a cell (the id); unpacked a byte a row (cols needn't be a multiple of 2).
    const t = dataTex(data, cols, rows, THREE.RGFormat);
    t.unpackAlignment = 1;
    return t;
  }

  /** Each frame: what the server says lies on the streets (`snow`), into the state texture. A
   *  street that's just been plowed puts what it had on its curbs' berms; the berms settle as the
   *  snow off the road melts. `sun` lights the berms. */
  update(snow: RoadSnow, sun: THREE.DirectionalLight): void {
    roadSnow.uRsSun.value.copy(sun.position).sub(sun.target.position).normalize();
    if (lying?.snow !== snow) lying = { snow, map: this.map, roofed: this.roofed, cols: this.cols };
    const g = snow.live ? snow.ground : 0;
    let dirty = false;
    if (g !== this.ground) {
      // Melting: the berms go down with the snow around them (never under it).
      if (g < this.ground) { const k = this.ground > 0 ? g / this.ground : 0; for (let i = 0; i < this.berm.length; i++) this.berm[i] *= k; dirty = true; }
      this.ground = g;
      roadSnow.uRsInfo.value.z = g / GROUND_CAP;
    }
    // Keep cleared lanes on the street shader during the last seconds of the cover fade,
    // even when no rain remains to keep the physics field live.
    roadSnow.uRsInfo.value.w = snow.live || snow.receivedGroundIn !== null ? 1 : 0;
    const seg = snow.seg;
    for (let i = 0; i < seg.length; i++) {
      const v = snow.live ? seg[i] : 0, was = this.seen[i];
      const cuts = snow.live ? snow.cuts[i] : NO_CUTS, newCuts = cuts !== this.seenCuts[i];
      if (v === was && !newCuts && !dirty) continue;
      if (v !== was) {
        // Plowed: from loose snow to a packed skin; what came off goes to the curbs.
        const d = v & 31, before = was & 31;
        if (v & PACKED && before > d) this.berm[i] = Math.min(BERM_CAP, this.berm[i] + before - d);
        if (!v) this.berm[i] = 0;
        this.seen[i] = v;
      }
      if (newCuts) {
        // A blade's strips: what came off them goes to the curbs too, for the share of the street.
        const more = this.cutShare(i, cuts) - this.cutShare(i, this.seenCuts[i]);
        if (more > 0) this.berm[i] = Math.min(BERM_CAP, this.berm[i] + more * Math.max(0, (v & 31) - (snow.cut[i] & 31)) * 2);
        this.seenCuts[i] = cuts;
        this.putCuts(i, cuts, snow.cut[i]);
      }
      const o = ((Math.floor(i / COLS) * COLS) + (i % COLS)) * 4;
      this.state[o] = Math.round(((v & 31) / ROAD_CAP) * 255);
      this.state[o + 1] = v & PACKED ? 255 : 0;
      this.state[o + 2] = Math.round((this.berm[i] / BERM_CAP) * 255);
      this.state[o + 3] = cuts.length / 3;
      this.stateTex.needsUpdate = true;
    }
  }

  /** How much of street `i` its cuts cover (0..1, as if none overlapped). */
  private cutShare(i: number, cuts: number[]): number {
    const s = this.city.segs[i], len = Math.hypot(s.x1 - s.x0, s.y1 - s.y0);
    let a = 0;
    for (let c = 0; c < cuts.length; c += 3) a += bits(cuts[c]) * STRIP * (cuts[c + 2] - cuts[c + 1]);
    return len > 0 ? Math.min(1, a / (s.width * len)) : 0;
  }

  /** Street `i`'s cuts into their texels: (the snow on them in inches, packed), then each one's
   *  strips (low 16, high 16) and from and to along the street (m). */
  private putCuts(i: number, cuts: number[], cut: number): void {
    const o = ((Math.floor(i / COLS) * COLS * CUT_TEXELS) + (i % COLS) * CUT_TEXELS) * 4;
    this.cuts.fill(0, o, o + CUT_TEXELS * 4);
    this.cuts.set([snowDepthIn(cut), cut & PACKED ? 1 : 0, 0, 0], o);
    for (let c = 0, t = o + 4; c < cuts.length && c < MAX_CUTS * 3; c += 3, t += 4) {
      this.cuts.set([cuts[c] & 0xffff, Math.floor(cuts[c] / 65536), cuts[c + 1], cuts[c + 2]], t);
    }
    this.cutsTex.needsUpdate = true;
  }
}

const NO_CUTS: number[] = [];
const bits = (m: number) => { let n = 0; for (m >>>= 0; m; m = (m & (m - 1)) >>> 0) n++; return n; };
