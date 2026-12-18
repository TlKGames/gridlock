// Local foot navigation. Door and elevator routing supply the destination. Only search
// for a detour when the next few steps would hit something.
import type { Interior } from '../../../shared/world/interiors';
import { obbVsCircle } from '../../../shared/world/shapes';
import { PED_RADIUS } from '../../../shared/sim/physics';
import type { Ped, Vehicle } from '../entities';
import type { World } from '../world';
import { roomAt } from './doors';
import { aiNow } from '../determinism';

type Point = { x: number; y: number };
type Step = Point & { parent?: Step; cost: number; rank: number };
/** `hedges`: the way goes round hedges (false once there's no way round, and it goes through). */
type Detour = { goal: Point; sidewalk: boolean; steps: Point[]; retry: number; hedges: boolean };
type Search = { start: Point; plan: Detour; moves: Generator<void, Point[]>; cell: number };
/** The rooms a walk may pass through: the one it starts in and the one it's making for. Any other
 *  building's room is as good as solid, so someone cutting past an open front door doesn't wander in
 *  and get stuck against the back wall. */
type Rooms = readonly (Interior | undefined)[];
const roomsFor = (w: World, a: Point, goal: Point): Rooms => [roomAt(w, a.x, a.y), roomAt(w, goal.x, goal.y)];
const queues = new WeakMap<World, { tick: number; waiting: Map<Ped, Search> }>();
const DETOUR_BUDGET_MS = 0.8, DETOUR_STEPS = 64;
const detours = new WeakMap<Ped, Detour>();
// Reuse a short, clear stretch for a few simulation ticks. Nearby people are
// still checked every tick, and physics resolves contact on every step.
const checked = new WeakMap<Ped, { x: number; y: number; goal: Point; until: number }>();
const pullAside = new WeakMap<Ped, { spot: Point; until: number }>();
export function resetFootRoute(p: Ped): void {
  detours.delete(p);
  pullAside.delete(p);
  checked.delete(p);
}

function touchesCar(point: Point, v: Vehicle): boolean {
  const b = v.body;
  const radius = PED_RADIUS + 0.08;
  const reach = (v.spec.length + v.spec.width) / 2 + radius;
  if (Math.abs(point.x - b.x) > reach || Math.abs(point.y - b.y) > reach) return false;
  return !!obbVsCircle(b.x, b.y, Math.cos(b.angle), Math.sin(b.angle), v.spec.length / 2, v.spec.width / 2,
    { x: point.x, y: point.y, r: radius });
}

// A parked car can cover a sidewalk waypoint itself. Move that waypoint to a
// reachable edge so the walker can finish this leg and advance to the next.
export function openFootWaypoint(w: World, goal: Point, from: Point): Point {
  let obstacle: Vehicle | undefined;
  w.vehiclesNear(goal.x, goal.y, 12, v => {
    if (v.body.alt < 2 && touchesCar(goal, v) && Math.hypot(v.body.vx, v.body.vy) < 0.5) obstacle = v;
  });
  if (!obstacle) return goal;
  const { body, spec } = obstacle, c = Math.cos(body.angle), s = Math.sin(body.angle);
  let best = Infinity, result = goal;
  for (const [along, across] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const f = along * (spec.length / 2 + PED_RADIUS + 0.35), r = across * (spec.width / 2 + PED_RADIUS + 0.35);
    const at = { x: body.x + c * f - s * r, y: body.y + s * f + c * r };
    if (w.map.isWater(at.x, at.y) || (!w.map.onRoad(goal.x, goal.y) && w.map.onRoad(at.x, at.y)) ||
        w.statics.resolveCircle({ ...at }, PED_RADIUS)) continue;
    let blocked = false;
    w.vehiclesNear(at.x, at.y, 12, v => { if (v.body.alt < 2 && touchesCar(at, v)) blocked = true; });
    const cost = Math.hypot(at.x - goal.x, at.y - goal.y) + Math.hypot(at.x - from.x, at.y - from.y);
    if (!blocked && cost < best) { best = cost; result = at; }
  }
  return result;
}

/** A hedge this thick (world/hedges.ts) is as good as a wall to someone choosing a way: they go
 *  round one if they can, and push through only when there's no way round. */
const HEDGE_THICK = 0.5;

// A clear-path check runs to completion before the detour generator can
// yield. Reuse its synchronous vehicle visitor and sample point per world.
class SegmentProbe {
  cx = 0; cy = 0; halfX = 0; halfY = 0;
  readonly point = { x: 0, y: 0 };
  readonly cars: Vehicle[] = [];
  readonly collect = (v: Vehicle) => {
    if (v.body.alt >= 2 || v.spec.movement === 'boat') return;
    const reach = (v.spec.length + v.spec.width) / 2 + PED_RADIUS + 0.08 + 1e-7;
    if (Math.abs(v.body.x - this.cx) <= reach + this.halfX &&
        Math.abs(v.body.y - this.cy) <= reach + this.halfY) this.cars.push(v);
  };
}
const probes = new WeakMap<World, SegmentProbe>();

/** `hedges`: standing hedges count as in the way. */
function clear(w: World, a: Point, b: Point, sidewalk: boolean, rooms: Rooms, limit = Infinity, hedges = false): boolean {
  const dx = b.x - a.x, dy = b.y - a.y, distance = Math.hypot(dx, dy);
  if (!distance) return true;
  const length = Math.min(limit, distance);
  // Bound the entire sampled segment once. Most vehicles returned by
  // the broad search cannot touch any sample, even on a diagonal.
  const mx = dx / distance * length / 2, my = dy / distance * length / 2;
  const cx = a.x + mx, cy = a.y + my;
  let probe = probes.get(w);
  if (!probe) probes.set(w, probe = new SegmentProbe());
  probe.cx = cx; probe.cy = cy; probe.halfX = Math.abs(mx); probe.halfY = Math.abs(my);
  const { cars, point } = probe;
  while (cars.length) cars.pop();
  w.vehiclesNear(cx, cy, length / 2 + 12, probe.collect);
  // The static occupancy grid includes placed furniture. Prove the whole
  // short segment empty once, otherwise keep the exact per-sample checks.
  const rx = probe.halfX + PED_RADIUS + 1e-7, ry = probe.halfY + PED_RADIUS + 1e-7;
  const vacant = w.statics.vacant(cx - rx, cy - ry, cx + rx, cy + ry);
  const count = Math.ceil(length / PED_RADIUS);
  for (let i = 1; i <= count; i++) {
    const t = length / distance * i / count;
    point.x = a.x + dx * t; point.y = a.y + dy * t;
    for (let j = 0; j < cars.length; j++) if (touchesCar(point, cars[j])) return false;
    // Garage court lanes count as road even though they lie inside a block.
    if (w.map.isWater(point.x, point.y) || (sidewalk && w.map.onDryRoad(point.x, point.y)) ||
        (!vacant && w.statics.resolveCircle(point, PED_RADIUS))) return false;
    if (hedges && w.statics.hedges.densityAt(point.x, point.y, PED_RADIUS) > HEDGE_THICK) return false;
    const room = roomAt(w, point.x, point.y);
    if (room && !rooms.includes(room)) return false;
  }
  return true;
}

const MAX_EXPANSIONS = 400;
/** The search's step (m), and its step when that finds no way: a gap under a meter or so wide (the
 *  end of a diner's counter, against the wall) can fall between every point on the coarse one. */
const CELL = 1, FINE = 0.5;
const neighbours = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
function* detour(w: World, start: Point, goal: Point, sidewalk: boolean, cell = CELL, hedges = false): Generator<void, Point[]> {
  const initial = Math.hypot(start.x - goal.x, start.y - goal.y);
  const rooms = roomsFor(w, start, goal);
  const open: Step[] = [{ x: start.x, y: start.y, cost: 0, rank: initial }];
  // Each expansion moves at most one cell on either axis.
  const stride = 2 * MAX_EXPANSIONS + 1;
  const seen = new Set<number>([0]);
  // A bounded search around the blockage, including steps away from the goal
  // when a long wall or a partition requires walking around its end.
  for (let expanded = 0; expanded < MAX_EXPANSIONS && open.length; expanded++) {
    let best = 0;
    for (let i = 1; i < open.length; i++) if (open[i].rank < open[best].rank) best = i;
    const current = open.splice(best, 1)[0];
    const distance = Math.hypot(current.x - goal.x, current.y - goal.y);
    if (current.parent && distance < initial + 3 && clear(w, current, goal, sidewalk, rooms, 8, hedges)) {
      const steps: Point[] = [];
      for (let s: Step | undefined = current; s?.parent; s = s.parent) steps.push(s);
      return steps.reverse();
    }
    // A node may need eight collision tests after its lookahead. Return to
    // the shared deadline between pairs of tests, even on a cluttered corner.
    let probes = 0;
    for (const [dx, dy] of neighbours) {
      const x = current.x + dx * cell, y = current.y + dy * cell;
      const key = Math.round((y - start.y) / cell) * stride + Math.round((x - start.x) / cell);
      if (seen.has(key)) continue;
      if (probes++ % 2 === 0) yield;
      if (!clear(w, current, { x, y }, sidewalk, rooms, Infinity, hedges)) continue;
      seen.add(key);
      const cost = current.cost + Math.hypot(dx, dy) * cell;
      open.push({ x, y, cost, rank: cost + 1.4 * Math.hypot(x - goal.x, y - goal.y), parent: current });
    }
    yield;
  }
  return [];
}

function requestDetour(w: World, p: Ped, goal: Point, sidewalk: boolean, hedges: boolean): void {
  let queue = queues.get(w);
  if (!queue) {
    queue = { tick: -Infinity, waiting: new Map() };
    queues.set(w, queue);
  }
  const start = { x: p.body.x, y: p.body.y };
  const plan: Detour = { goal: { ...goal }, sidewalk, steps: [], retry: Infinity, hedges };
  detours.set(p, plan);
  queue.waiting.set(p, { start, plan, moves: detour(w, start, plan.goal, sidewalk, CELL, hedges), cell: CELL });
}

// Spend one shared slice on blocked walkers each tick. Put an unfinished
// search at the back so another walker can make progress on the next expansion.
export function advanceFootRoutes(w: World): void {
  const queue = queues.get(w);
  if (!queue || queue.tick === w.time || !queue.waiting.size) return;
  queue.tick = w.time;
  const deadline = aiNow() + DETOUR_BUDGET_MS;
  let remaining = DETOUR_STEPS;
  do {
    const [walker, search] = queue.waiting.entries().next().value!;
    queue.waiting.delete(walker);
    if (detours.get(walker) !== search.plan) continue;
    if (walker.dead || walker.vehicle || w.peds.get(walker.id) !== walker ||
        Math.hypot(walker.body.x - search.start.x, walker.body.y - search.start.y) > 0.5) {
      detours.delete(walker);
      continue;
    }
    const next = search.moves.next();
    if (next.done && !next.value.length && search.plan.hedges) {
      // No way round the hedges: through them, then.
      search.plan.hedges = false;
      search.moves = detour(w, search.start, search.plan.goal, search.plan.sidewalk, CELL);
      queue.waiting.set(walker, search);
    } else if (next.done && !next.value.length && search.cell !== FINE) {
      search.cell = FINE;
      // The gap between a van and a court mouth can be under half a meter.
      const court = search.plan.sidewalk && w.map.blockAt(search.start.x, search.start.y)?.court;
      search.moves = detour(w, search.start, search.plan.goal, search.plan.sidewalk, court ? 0.2 : FINE);
      queue.waiting.set(walker, search);
    } else if (next.done) {
      search.plan.steps = next.value;
      search.plan.retry = w.time + 0.65;
    } else queue.waiting.set(walker, search);
  } while (queue.waiting.size && --remaining > 0 && aiNow() < deadline);
}

const fenceRevision = new WeakMap<Ped, number>();
export function footDirection(w: World, p: Ped, goal: Point, speed: number): Point {
  const b = p.body, ai = p.ai!;
  if (w.fences.revision && fenceRevision.get(p) !== w.fences.revision) {
    resetFootRoute(p);
    fenceRevision.set(p, w.fences.revision);
  }
  // Skip the road lookup while reusing a verified stretch with no detour or neighbour.
  let sidewalk = ai.task !== 'wander' || ai.crossing === 'walking' ? false : undefined;
  let rooms: Rooms | undefined;
  const yieldSpot = pullAside.get(p);
  if (yieldSpot && w.time < yieldSpot.until) {
    sidewalk ??= !w.map.onRoad(b.x, b.y);
    const dx = yieldSpot.spot.x - b.x, dy = yieldSpot.spot.y - b.y, d = Math.hypot(dx, dy);
    if (d < 0.15) return { x: 0, y: 0 };
    if (clear(w, b, yieldSpot.spot, sidewalk, rooms ??= roomsFor(w, b, goal))) return { x: dx / d, y: dy / d };
  }
  if (yieldSpot) pullAside.delete(p);
  let plan = detours.get(p);
  if (plan) sidewalk ??= !w.map.onRoad(b.x, b.y);
  if (plan && (sidewalk !== plan.sidewalk || Math.hypot(goal.x - plan.goal.x, goal.y - plan.goal.y) > 3)) {
    detours.delete(p);
    plan = undefined;
  }
  while (plan?.steps.length && Math.hypot(plan.steps[0].x - b.x, plan.steps[0].y - b.y) < (plan.sidewalk && w.map.blockAt(b.x, b.y)?.court ? 0.08 : 0.25)) plan.steps.shift();
  let target = plan?.steps[0] ?? goal;
  const recent = checked.get(p);
  const reuse = target === goal && recent && w.time < recent.until &&
    Math.hypot(goal.x - recent.goal.x, goal.y - recent.goal.y) < 0.15 &&
    Math.hypot(b.x - recent.x, b.y - recent.y) < 0.8;
  // Round the hedges if there's a way (not once you're in one, or there's no way round).
  const hedges = !reuse && (plan?.hedges ?? true) && w.statics.hedges.densityAt(b.x, b.y, PED_RADIUS) <= HEDGE_THICK;
  if (!reuse && !clear(w, b, target, sidewalk ??= !w.map.onRoad(b.x, b.y), rooms ??= roomsFor(w, b, goal), 2, hedges)) {
    if (!plan || w.time >= plan.retry) requestDetour(w, p, goal, sidewalk, hedges);
    advanceFootRoutes(w);
    const now = detours.get(p), next = now?.steps[0];
    // A car or gate may have moved since this edge was first explored.
    target = next && next !== target && clear(w, b, next, sidewalk, rooms!, 2, now!.hedges && hedges) ? next : b;
    checked.delete(p);
  } else if (!reuse && target === goal) {
    if (plan?.retry === Infinity) detours.delete(p);
    if (recent) {
      recent.x = b.x; recent.y = b.y; recent.goal = goal; recent.until = w.time + 0.15;
    } else checked.set(p, { x: b.x, y: b.y, goal, until: w.time + 0.15 });
  }
  const dx = target.x - b.x, dy = target.y - b.y, length = Math.hypot(dx, dy);
  if (!length) return { x: 0, y: 0 };
  const mx = dx / length, my = dy / length;
  const look = Math.min(2.4, 0.9 + speed * 0.35, target === goal ? length : Math.hypot(goal.x - b.x, goal.y - b.y));
  let near = Infinity, side = 1, neighbourId = 0;
  w.pedsNear(b.x, b.y, look + 1, other => {
    if (other === p || other.dead || other.vehicle || (other.id === ai.target && (ai.task === 'attack' || ai.task === 'arrest'))) return;
    const rx = other.body.x - b.x, ry = other.body.y - b.y;
    const along = rx * mx + ry * my, across = ry * mx - rx * my;
    if (along <= 0 || along > look || along >= near || Math.abs(across) >= 2 * PED_RADIUS + 0.15) return;
    near = along; neighbourId = other.id;
    // Head-on walkers both keep to their own right.
    side = across < 0.15 ? 1 : -1;
  });
  if (near === Infinity) return { x: mx, y: my };
  sidewalk ??= !w.map.onRoad(b.x, b.y);
  rooms ??= roomsFor(w, b, goal);
  const norm = Math.hypot(1, 1.2);
  for (const turn of [side, -side]) {
    const x = (mx - turn * my * 1.2) / norm, y = (my + turn * mx * 1.2) / norm;
    const step = { x: b.x + x, y: b.y + y };
    if (!clear(w, b, step, sidewalk, rooms)) continue;
    let occupied = false;
    w.pedsNear(step.x, step.y, 2 * PED_RADIUS, other => {
      if (other !== p && !other.dead && !other.vehicle && other.id !== neighbourId) occupied = true;
    });
    if (!occupied) return { x, y };
  }
  // Opposing walkers in a narrow doorway can't both sidestep. One gives
  // ground until there is space to pass, using a stable tie-break.
  if (p.id > neighbourId) {
    for (const sign of [side, -side]) {
      const spot = { x: b.x - 0.8 * mx - sign * my, y: b.y - 0.8 * my + sign * mx };
      if (clear(w, b, spot, sidewalk, rooms)) {
        pullAside.set(p, { spot, until: w.time + 1.3 + 1.3 / speed });
        return { x: 0, y: 0 };
      }
    }
    if (clear(w, b, { x: b.x - mx, y: b.y - my }, sidewalk, rooms)) return { x: -0.65 * mx, y: -0.65 * my };
  }
  return { x: 0, y: 0 };
}
