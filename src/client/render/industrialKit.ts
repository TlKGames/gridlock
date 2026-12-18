import { groundAt } from '../../shared/world/terrain';
// The industrial kit (street audit B2; art/industrial.py) laid out on the city. On every shed's street
// front: a steel hood over each of the roller shutters the building shader paints (one every 9 m,
// render/buildingStreetFloor.ts), its guide channels and push-button box, an LED wall pack over it
// that lights at night, and a yellow guard post at each jamb; on a long front the first bay is the
// office instead (the shader paints its door and windows; the canopy over the door is the kit's);
// now and then, the electrical service. Round a side wall near the front: the gas meter, its pipe up
// the wall and along it on brackets, turning in through the wall. On every wall, downspouts from
// the roof's edge to splash blocks (art/industrial_walls.py), and on the side walls an exhaust fan
// up high and an intake louver low. And a modern compound's perimeter (lotgen
// `fence` obstacles: a base) is chain-link with barbed wire on a concrete mow strip, in place of a
// plain slab; the collision is still the obstacle's box. All of it hugs the walls or stands thin, so
// from above it's the hoods, posts and fence line that show, as they would.
import * as THREE from 'three';
import type { Rect } from '../../shared/math';
import { Rng } from '../../shared/rng';
import type { City } from '../../shared/world/cityTypes';
import { KIND, type Mass } from '../../shared/world/massing';
import { WORLD } from '../../shared/world/worldSpec';
import { chainLinkMaterial } from './chainLink';
import { Batch } from './instancing';
import { lampHeadMaterial } from './lampLight';
import { industrialModel, type Model } from './models';

/** The shader's shutters: one every BAY m along the front, its frame from 2.45 to 6.55 of each. */
const BAY = 9, DOOR_AT = 4.5, FRAME_END = 6.55;
/** Guard posts: how far either side of a door's middle, how far off the wall. */
const POST_ALONG = 2.3, POST_OUT = 0.42;
/** The side walls' fire doors (buildingStreetFloor.ts): every 30 m, at 19 m to 20 m. */
const FIRE_EVERY = 30, FIRE_AT = 19;
/** Chain-link: a bay's length (m), and the model's height to its outrigger's top. */
const FENCE_BAY = 3, FENCE_H = 2.75;
/** The office bay (buildingStreetFloor.ts OFFICE): with this many shutters or more, the door's middle
 *  along the front, and its head, where the canopy hangs. */
const OFFICE_MIN = 3, OFFICE_DOOR = 1.9, OFFICE_HEAD = 2.3;
/** Downspouts (art/industrial_walls.py): in from a corner, apart down a long wall, the collector
 *  head's drop below the roof's edge and the shoe's height. */
const SPOUT_IN = 0.35, SPOUT_EVERY = 15, SPOUT_HEAD = 0.42, SPOUT_SHOE = 0.3;
/** The clerestory's pane pitch (buildingStreetFloor.ts: a pane in each 4 m, the gaps on the multiples). */
const CLERE = 4;

const plain = new THREE.MeshLambertMaterial({ color: '#ffffff' });

/** One Batch per part of each model, by its role: `lamp` glows at night, `chain` is cut-out mesh. */
export class Kit {
  private kinds = new Map<string, { batch: Batch; color: string }[]>();
  /** Pieces added from now on belong to this building (the walk-in cutaway hides them with it; -1 none). */
  owner = -1;
  constructor(private lookup: (id: string) => Model | undefined) {}

  has(id: string): boolean { return !!this.parts(id); }

  private parts(id: string) {
    let k = this.kinds.get(id);
    if (k) return k;
    const m = this.lookup(id);
    if (!m) return undefined;
    k = m.parts.map((p) => {
      const mat = p.role === 'lamp' ? lampHeadMaterial : p.role === 'chain' ? chainLinkMaterial() : plain;
      return { batch: new Batch(p.geometry, mat, { cast: p.role !== 'chain', receive: true }), color: `#${p.color.getHexString(THREE.SRGBColorSpace)}` };
    });
    this.kinds.set(id, k);
    return k;
  }

  /** Model `id` at ground point (x, y), raised `z`, its +X out along world angle `angle`; `along`
   *  stretches it along the wall (its Blender Y), `up` heightwise. */
  add(id: string, x: number, y: number, angle: number, along = 1, up = 1, z = 0): void {
    z += groundAt(x,y);
    for (const p of this.parts(id) ?? []) { p.batch.owner = this.owner; p.batch.add(x, z, y, 1, up, along, p.color, -angle); }
  }

  build(scene: THREE.Scene): void {
    for (const k of this.kinds.values()) for (const p of k) p.batch.build(scene);
  }
}

/** A wall of `r`: face 0 north (y0), 1 east (x1), 2 south (y1), 3 west (x0), as the building shader
 *  numbers them; `at(s, out)` is the ground point `s` along it (from x0 or y0) and `out` off it. */
function wall(r: Rect, face: number) {
  const len = face % 2 ? r.y1 - r.y0 : r.x1 - r.x0;
  const angle = [-Math.PI / 2, 0, Math.PI / 2, Math.PI][face];
  const at = (s: number, out: number): [number, number] => [
    face === 1 ? r.x1 + out : face === 3 ? r.x0 - out : r.x0 + s,
    face === 0 ? r.y0 - out : face === 2 ? r.y1 + out : r.y0 + s,
  ];
  return { len, angle, at };
}

export type ShedMass = Mass & { front: number; wallBases: number[] };

/** Lays the kit out. True if it drew the compounds' fences (the caller then leaves out their boxes);
 *  false if not, or if the models aren't loaded (the shader's paint and the boxes stand alone). */
export function industrialKit(scene: THREE.Scene, city: City, masses: ShedMass[]): boolean {
  const kit = new Kit(industrialModel);
  if (!kit.has('roller_hood')) return false;
  for (const m of masses) {
    if (m.kind !== KIND.metal || m.o || m.base > 0.5 || m.front < 0 || m.wallBases[m.front] > 0.5) continue;
    const rng = new Rng(Math.round(m.r.x0 * 31 + m.r.y0 * 17));
    const f = wall(m.r, m.front);
    // As many whole shutters as fit; with three or more, the first bay is the office instead.
    const bays = Math.floor((f.len - FRAME_END) / BAY) + 1, office = bays >= OFFICE_MIN;
    for (let k = office ? 1 : 0; k < bays; k++) {
      const s = BAY * k + DOOR_AT;
      kit.add('roller_hood', ...f.at(s, 0), f.angle);
      for (const side of [-1, 1]) kit.add('guard_post', ...f.at(s + side * POST_ALONG, POST_OUT), f.angle);
    }
    if (office && kit.has('office_canopy')) kit.add('office_canopy', ...f.at(OFFICE_DOOR, 0), f.angle, 1, 1, OFFICE_HEAD);
    // Between the first two doors, or clear of the office's window (it ends at 8.4 m).
    if (bays >= 2 && rng.chance(0.6)) kit.add('elec_panel', ...f.at(office ? BAY + 0.9 : BAY, 0), f.angle);
    const gas = gasService(kit, m, rng);
    if (kit.has('spout_pipe')) walls(kit, m, rng, gas);
  }
  const fenced = WORLD.modern && kit.has('chain_bay');
  if (fenced) fences(kit, city);
  kit.build(scene);
  return fenced;
}

/** Where the gas service runs: its wall, and the stretch of it (m along) the pipe covers. */
type GasRun = { face: number; from: number; to: number } | null;

/** The gas meter on a side wall 2 m back from the front, its pipe on along that wall. */
function gasService(kit: Kit, m: ShedMass, rng: Rng): GasRun {
  const face = (m.front + (rng.chance(0.5) ? 1 : 3)) % 4;
  if (m.wallBases[face] > 0.5) return null;
  const f = wall(m.r, face);
  if (f.len < 10) return null;
  // Which end of the side wall is at the front: its start if the front is north or west.
  const fromStart = m.front === 0 || m.front === 3, dir = fromStart ? 1 : -1;
  let s = fromStart ? 2 : f.len - 2;
  const fire = (p: number) => { const q = ((p % FIRE_EVERY) + FIRE_EVERY) % FIRE_EVERY; return q > FIRE_AT - 0.8 && q < FIRE_AT + 1.8; };
  if (fire(s)) s += dir * 3;
  kit.add('gas_meter', ...f.at(s, 0), f.angle);
  const runs = Math.max(2, Math.min(Math.floor((f.len - 5) / 2), rng.int(3, 7)));
  for (let i = 0; i < runs; i++) kit.add('gas_run', ...f.at(s + dir * (i * 2 + 1), 0), f.angle);
  kit.add('gas_end', ...f.at(s + dir * runs * 2, 0), f.angle);
  const end = s + dir * runs * 2;
  return { face, from: Math.min(s, end) - 0.6, to: Math.max(s, end) + 0.6 };
}

/** Rainwater and air on a shed's walls: a downspout at each end of every wall and every 15 m or so
 *  down the long ones, from the roof's edge to a splash block; on each side wall an exhaust fan up
 *  high and an intake louver low. All clear of the fire doors, the gas pipe and each other. */
function walls(kit: Kit, m: ShedMass, rng: Rng, gas: GasRun): void {
  const top = m.h, used: number[][] = [[], [], [], []];
  const fire = (p: number) => { const q = ((p % FIRE_EVERY) + FIRE_EVERY) % FIRE_EVERY; return q > FIRE_AT - 1 && q < FIRE_AT + 2; };
  // The front's shutters, their posts and push buttons (2 m to 7 m into each 9 m bay but the office's).
  const fl = wall(m.r, m.front).len, bays = Math.floor((fl - FRAME_END) / BAY) + 1, office = bays >= OFFICE_MIN;
  const door = (s: number) => { const k = Math.floor(s / BAY), r = s - k * BAY; return k < bays && !(office && k === 0) && r > 2 && r < 7; };
  const free = (face: number, s: number, half: number) =>
    !(face === m.front ? door(s) : fire(s)) && !(gas && gas.face === face && s + half > gas.from && s - half < gas.to)
    && used[face].every((u) => Math.abs(u - s) > half + 1);
  // A downspout runs down between two panes of the clerestory (one every CLERE m, its gaps on the
  // multiples), never across the glass.
  const gap = (s: number) => Math.abs(s - CLERE * Math.round(s / CLERE)) < 0.4;
  for (let face = 0; face < 4; face++) {
    if (m.wallBases[face] > 0.5) continue;
    const f = wall(m.r, face);
    // Downspouts: in from both corners, then between them on the sides and back.
    const end = f.len - SPOUT_IN, stops = [SPOUT_IN, gap(end) ? end : CLERE * Math.floor(end / CLERE)];
    if (face !== m.front) for (let n = Math.round(f.len / SPOUT_EVERY), i = 1; i < n; i++) stops.push(CLERE * Math.round(f.len * i / n / CLERE));
    for (const s of stops) {
      if (!free(face, s, 0.3)) continue;
      used[face].push(s);
      kit.add('spout_head', ...f.at(s, 0), f.angle, 1, 1, top);
      kit.add('spout_pipe', ...f.at(s, 0), f.angle, 1, top - SPOUT_HEAD - SPOUT_SHOE, SPOUT_SHOE);
      kit.add('spout_shoe', ...f.at(s, 0), f.angle);
    }
    if (face === m.front || face === (m.front + 2) % 4 || f.len < 12) continue;
    // A side wall: the fan a third of the way back, the louver two thirds, each moved off anything there.
    // The fan hangs clear below the clerestory (its glass from 2.2 m under the eaves).
    const fanZ = Math.max(2.6, Math.min(top * 0.62, top - 2.92));
    for (const [id, t, half, z] of [['wall_fan', 0.36, 0.6, fanZ], ['wall_louver', 0.68, 0.7, 0.9]] as const) {
      let s = f.len * (t + rng.range(-0.06, 0.06));
      for (let tries = 0; tries < 6 && !free(face, s, half); tries++) s += 2.5;
      if (s > f.len - 2 || !free(face, s, half)) continue;
      used[face].push(s);
      kit.add(id, ...f.at(s, 0), f.angle, 1, 1, z);
    }
  }
}

/** A compound's fences: chain-link bays down each `fence` obstacle, a terminal post at each end, the
 *  barbed wire leaning out of the compound (away from its block's middle). */
function fences(kit: Kit, city: City): void {
  for (const o of city.obstacles) {
    if (o.kind !== 'fence' || o.obb || o.fenceKey) continue;
    const r = o.rect, alongX = r.x1 - r.x0 >= r.y1 - r.y0;
    const len = alongX ? r.x1 - r.x0 : r.y1 - r.y0, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    const block = city.blocks.find((b) => cx >= b.rect.x0 && cx <= b.rect.x1 && cy >= b.rect.y0 && cy <= b.rect.y1);
    const mid = block ? (alongX ? (block.rect.y0 + block.rect.y1) / 2 : (block.rect.x0 + block.rect.x1) / 2) : 0;
    const outSign = alongX ? Math.sign(cy - mid) || 1 : Math.sign(cx - mid) || 1;
    const angle = alongX ? (outSign > 0 ? Math.PI / 2 : -Math.PI / 2) : (outSign > 0 ? 0 : Math.PI);
    const n = Math.max(1, Math.round(len / FENCE_BAY)), step = len / n, up = o.h / FENCE_H;
    const at = (t: number): [number, number] => alongX ? [r.x0 + t, cy] : [cx, r.y0 + t];
    for (let i = 0; i < n; i++) kit.add('chain_bay', ...at((i + 0.5) * step), angle, step / FENCE_BAY, up);
    for (const t of [0, len]) kit.add('chain_post', ...at(t), angle, 1, up);
  }
}
