// A zoo's pens as its book has them (docs/ZOO.md slice 2b; the S2C 'zoo' view, client game/zooState.ts),
// redrawn whenever the owner changes one, for every player: each pen's floor (render/zooPenFloor.ts)
// and pool, its viewing front (a railing on its plinth, or glass), its shelter, its dressing, and its
// sign lettered with what's in it ("Coming soon" while it's empty); and the stands the owner has put
// up along the promenade (docs/ZOO.md slice 4). Until a view comes in, the pens are drawn as the city
// laid them out (world/grounds.ts). The rest of the grounds: render/zooView.ts.
import * as THREE from 'three';
import { VEHICLES } from '../../shared/packs';
import type { Rect } from '../../shared/math';
import type { City } from '../../shared/world/cityTypes';
import type { Grounds, GroundsProp, Pen } from '../../shared/world/grounds';
import { standOf } from '../../shared/zoo/stands';
import { onZooView, zooOf, zooSpecOf } from '../game/zooState';
import { parkModel } from './models';
import { PropBatches } from './propBatches';
import { exhibitPool } from './basinWater';
import { penFloor } from './zooPenFloor';
import { addRun, LEAF_TINTS, penAt, signFace } from './zooView';

/** What a pen shows: its sign's words, floor color, pool, shelter and glass front. */
interface Look { sign: string; color: string; pool: boolean; shelter: boolean; glass: boolean }

const nameOf = (animal: string) => VEHICLES.find((v) => v.id === animal)?.name ?? animal;
const inRect = (r: Rect, x: number, y: number, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && y > r.y0 - pad && y < r.y1 + pad;

/** A pen's frame: its middle, the way it faces the promenade, its half depth and half width. */
function axes(p: Pen) {
  const r = p.rect, fx = Math.round(Math.cos(p.face)), fy = Math.round(Math.sin(p.face));
  const cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
  const hd = fx ? (r.x1 - r.x0) / 2 : (r.y1 - r.y0) / 2, hw = fx ? (r.y1 - r.y0) / 2 : (r.x1 - r.x0) / 2;
  /** The point `out` m in from the rear fence, `across` m to the side. */
  const at = (out: number, across: number) => ({ x: cx + fx * (out - hd - 0.3) - fy * across, y: cy + fy * (out - hd - 0.3) + fx * across });
  return { fx, fy, hd, hw, at };
}

/** Its pool across the back (as world/grounds.ts digs one): the city's, or where one would go. */
function poolOf(p: Pen): Rect {
  if (p.pool) return p.pool;
  const { hd, hw, at } = axes(p), depth = (2 * hd + 0.6) * 0.4, side = hw + 0.3 - 1.2;
  const a = at(1.2, -side), b = at(1.2 + depth, side);
  return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
}

/** The pens' looks: the book's, or the layout's until it's heard from. */
function looksOf(city: City, k: number, g: Grounds, fronts: Grounds['barriers']): Look[] {
  const spec = zooSpecOf(city, k), view = zooOf(k);
  return g.pens.map((pen, p) => {
    const b = view?.pens[p];
    if (!b || !spec) {
      const shelter = g.props.some((q) => q.id === 'shelter' && penAt(g, q.x, q.y) === p);
      return { sign: nameOf(pen.animal), color: pen.ground, pool: !!pen.pool, shelter, glass: fronts[p]?.kind === 'glass' };
    }
    const color = spec.grounds.find((x) => x.id === b.ground)?.color ?? pen.ground;
    return { sign: b.count > 0 ? nameOf(b.animal) : 'Coming soon', color, pool: b.pool, shelter: b.shelter, glass: b.glass };
  });
}

function drawPen(group: THREE.Group, props: PropBatches, g: Grounds, p: number, look: Look, front: Grounds['barriers'][number] | undefined): void {
  const pen = g.pens[p], { hw, at } = axes(pen), pool = look.pool ? poolOf(pen) : undefined;
  if(pool)group.add(exhibitPool(pool));
  group.add(penFloor(pen.rect, look.color, pool, g.place * 977 + p * 131 + 5));
  if (front) addRun(props, front, look.glass ? 'glass' : 'front');
  const s = g.signs[p];
  if (s) { props.add('sign_board', s.x, s.y, s.angle); group.add(signFace(look.sign, s)); }
  // The shelter: where the city put one, unless a pool's there now; else across the back (in front of
  // the pool if it has one).
  const laid = g.props.find((q) => q.id === 'shelter' && penAt(g, q.x, q.y) === p);
  let shelter: GroundsProp | undefined;
  if (look.shelter) {
    if (laid && !(pool && inRect(pool, laid.x, laid.y, 0.5))) shelter = laid;
    else {
      const spot = at(pool ? 1.2 + (poolDepth(pool, pen)) + 2.2 : 2.5, 0);
      shelter = { id: 'shelter', ...spot, angle: pen.face, s: Math.min(1.4, (2 * hw + 0.6 - 4) / 6.5) };
    }
    props.add('shelter', shelter.x, shelter.y, shelter.angle, 1, 1, shelter.s ?? 1);
  }
  // The rest of its dressing, clear of the pool and of a shelter it didn't have before.
  g.props.forEach((q, k) => {
    if (q.id === 'shelter' || penAt(g, q.x, q.y) !== p) return;
    if (pool && inRect(pool, q.x, q.y, 0.8)) return;
    if (shelter && shelter !== laid && Math.hypot(q.x - shelter.x, q.y - shelter.y) < 4) return;
    props.add(q.id, q.x, q.y, q.angle, 1, 1, q.s ?? 1, 0, LEAF_TINTS[k % LEAF_TINTS.length]);
  });
}

const poolDepth = (pool: Rect, pen: Pen) => (Math.round(Math.cos(pen.face)) ? pool.x1 - pool.x0 : pool.y1 - pool.y0);

function dispose(group: THREE.Group): void {
  group.removeFromParent();
  group.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.dispose();
    // A floor's its own; a sign's face shares its board and lettering with the others.
    else if (o instanceof THREE.Mesh && o.userData.floor) {
      const mat = o.material as THREE.MeshLambertMaterial;
      mat.map?.dispose(); mat.dispose(); o.geometry.dispose();
    }
  });
}

/** Draws the city's zoos' pens and keeps them to their books. */
export function startZooPens(scene: THREE.Scene, city: City): void {
  const drawn = new Map<number, { key: string; group: THREE.Group }>();
  const draw = (k: number) => {
    const g = city.grounds?.[k];
    if (!g || g.kind) return; // a ranch or a works: not a zoo
    const fronts = g.barriers.filter((b) => b.kind === 'front' || b.kind === 'glass');
    const looks = looksOf(city, k, g, fronts), stands = zooOf(k)?.stands ?? [], key = JSON.stringify([looks, stands]), old = drawn.get(k);
    if (old?.key === key) return;
    if (old) dispose(old.group);
    const group = new THREE.Group(), props = new PropBatches(parkModel), spec = zooSpecOf(city, k);
    looks.forEach((look, p) => drawPen(group, props, g, p, look, fronts[p]));
    // The stands up in the promenade's slots (art/zoo_stands.py), their fronts to the walk.
    stands.forEach((id, s) => {
      const st = spec && standOf(spec, id), slot = g.stalls?.[s];
      if (st && slot) props.add(st.model, slot.x, slot.y, slot.angle);
    });
    props.build(group);
    scene.add(group);
    drawn.set(k, { key, group });
  };
  (city.grounds ?? []).forEach((_, k) => draw(k));
  onZooView(draw);
}
