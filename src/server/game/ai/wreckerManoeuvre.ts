// A short, low-speed path between two poses. Search forwards and backwards
// at truck turning radii, checking the rolling load through every arc.
import { Heap } from '../../../shared/heap';
import { angleDiff, rectContains } from '../../../shared/math';
import { driveways, insideApron, type Apron } from '../../../shared/world/driveway';
import { towAxle } from '../../../shared/sim/wheelLift';
import { foldedRig } from './freightClearance';
import type { Vehicle } from '../entities';
import type { World } from '../world';
import { clearBody, following, offset, type Pose } from './wheelLift';
import type { LanePoints } from './route';
import { aiNow } from '../determinism';

interface Step extends Pose { load?: Pose; cost: number; parent: number; direction: number }
// Flatbed cargo is secured on deck, unlike a rolling wheel-lift load.
// A lane change at a blocked light must stay behind the stop line.
interface DeckShift { load: Vehicle; line: LanePoints }
interface Search {
  shift?: DeckShift;
  nodes: Step[]; open: Heap; costs: Map<string, number>; retry: number; goal: Pose;
  work?: Generator<'pose' | 'node', void>; car?: Vehicle;
  leavingLot?: boolean; tight?: boolean; path?: Pose[]; loadGoal?: Pose; gate?: Apron; lot?: number;
}
const searches = new WeakMap<Vehicle, Search>();
const distance = (a: Pose, b: Pose) => Math.hypot(a.x - b.x, a.y - b.y);
const key = (p: Step) => [Math.round(p.x / 0.75), Math.round(p.y / 0.75),
Math.round(Math.cos(p.angle) * 9), Math.round(Math.sin(p.angle) * 9), p.direction,
p.load && Math.round(angleDiff(p.angle, p.load.angle) * 3)].join(',');
const blend = (a: Pose, b: Pose, t: number) => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
  angle: a.angle + angleDiff(a.angle, b.angle) * t
});
const near = (p: Pose, g: Pose) => distance(p, g) < 0.72 && Math.abs(angleDiff(p.angle, g.angle)) < 0.1;

function allowed(w: World, s: Search, v: Vehicle, p: Pose, partner?: Vehicle, from?: Pose) {
  const paved = (x: number, y: number) => w.map.onRoad(x, y) ||
    (s.lot !== undefined && rectContains(w.city.lots[s.lot].rect, x, y)) ||
    (s.gate && (x - s.gate.x) * s.gate.fx + (y - s.gate.y) * s.gate.fy >= 0 && insideApron(s.gate, x, y));
  const margin = s.path ? 0 : 0.65;
  const inside = (q: Pose) => paved(q.x,q.y) && (!margin ||
    (paved(q.x+margin,q.y) && paved(q.x-margin,q.y) && paved(q.x,q.y+margin) && paved(q.x,q.y-margin)));
  if (!inside(p)) {
    // Street driving can leave a wheel on the shoulder at a corner. Permit a
    // short correction toward pavement, with the usual solid and traffic checks.
    if (!from || inside(from)) return false;
    const gap = (q: Pose) => {
      const { d, seg } = w.map.nearestSegment(q.x,q.y);
      const roadGap = d - seg.width/2;
      if (s.lot === undefined || !v.towedBy) return roadGap;
      // The front of a trailer can be in the lot while its center is on the adjoining hardstand.
      const r = w.city.lots[s.lot].rect;
      const lotGap = Math.max(r.x0-q.x, q.x-r.x1, r.y0-q.y, q.y-r.y1);
      return Math.min(roadGap, lotGap);
    };
    const before = gap(from);
    if (before > (v.towedBy && s.lot !== undefined ? v.spec.length/2 : 3) || gap(p) >= before-0.00001) return false;
  }
  if (s.leavingLot && s.gate) {
    const gate = s.gate;
    const depth = (p.x-gate.x)*gate.fx + (p.y-gate.y)*gate.fy;
    if (depth > -v.spec.length && depth < gate.span + v.spec.length) {
      // The rear axle cuts inside a turn. Keep the rolling wheels in the curb cut too.
      const c = Math.cos(p.angle), sn = Math.sin(p.angle);
      for (const end of [1,-1] as const) {
        if (end === v.liftedEnd) continue;
        const axle = towAxle(v.spec,end);
        for (const side of [-1,1]) {
          const x = p.x + axle*c - side*sn*v.spec.width*0.45;
          const y = p.y + axle*sn + side*c*v.spec.width*0.45;
          const along = (x-gate.x)*gate.fx + (y-gate.y)*gate.fy;
          if (along >= 0 && along <= gate.span && !insideApron(gate,x,y) && !w.map.onRoad(x,y)) return false;
        }
      }
    }
  }
  return clearBody(w, v, p, partner, from);
}

function advance(w: World, s: Search, truck: Vehicle, car: Vehicle | undefined, node: Step, target: Pose) {
  if (s.shift) {
    const { line, load } = s.shift;
    const ahead = (line.ex - target.x) * line.hx + (line.ey - target.y) * line.hy;
    const c = Math.cos(target.angle), sn = Math.sin(target.angle);
    const extent = Math.abs(c * line.hx + sn * line.hy) * truck.spec.length / 2 +
      Math.abs(c * line.hy - sn * line.hx) * truck.spec.width / 2;
    if (load.towedBy !== truck.id || ahead < extent) return;
  }
  if (!allowed(w, s, truck, target, car ?? s.shift?.load, node)) return;
  let load: Pose | undefined;
  if (car && node.load) {
    load = following(truck, car, target, node.load);
    if (s.leavingLot) {
      const facing = car.liftedEnd === -1 ? Math.PI : 0;
      const bend = Math.abs(angleDiff(target.angle, load.angle + facing));
      // A displaced load may start folded. Allow it to straighten from that pose.
      if (bend > Math.PI/3 && bend >= Math.abs(angleDiff(node.angle, node.load.angle + facing))) return;
    }
    if (!allowed(w, s, car, load, truck, node.load) || foldedRig(truck,target,car,load)) return;
  }
  return { ...node, ...target, load };
}

function score(s: Search, p: Step) {
  const g = s.goal, yaw = Math.abs(angleDiff(p.angle, g.angle));
  const lateral = Math.abs((p.y - g.y) * Math.cos(g.angle) - (p.x - g.x) * Math.sin(g.angle));
  let error = distance(p, g) + Math.min(lateral, 4) + yaw * 3;
  if (p.load && s.loadGoal) error += distance(p.load, s.loadGoal) * 0.65 + 2 * Math.abs(angleDiff(p.load.angle, s.loadGoal.angle));
  return p.cost + 2.4 * error;
}

// Try a smooth forward approach first. In the yard, finish with a straight
// pull so the trailing axle settles between the bay markings.
function* directPath(w: World, s: Search, truck: Vehicle, car: Vehicle | undefined, from: Step): Generator<'pose', Pose[] | undefined> {
  for (const lead of (s.loadGoal ? [15, 9, 0] : [0])) {
    const end = offset(s.goal, -lead), d = distance(from, end);
    for (const dir of (car && (!s.gate || s.loadGoal) ? [1] : [1, -1])) for (const scale of [0.55, 0.35, 0.8]) {
      const a = offset(from, dir * d * scale), b = offset(end, -dir * d * scale);
      const path: Pose[] = [];
      let step: Step | undefined = from;
      const count = Math.max(2, Math.ceil(d * (s.tight ? 8 : 2)));
      for (let i = 1; i <= count && step; i++) {
        const t = i / count, u = 1 - t;
        const x = u * u * u * from.x + 3 * u * u * t * a.x + 3 * u * t * t * b.x + t * t * t * end.x;
        const y = u * u * u * from.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * end.y;
        const dx = u * u * (a.x - from.x) + 2 * u * t * (b.x - a.x) + t * t * (end.x - b.x);
        const dy = u * u * (a.y - from.y) + 2 * u * t * (b.y - a.y) + t * t * (end.y - b.y);
        const p = { x, y, angle: Math.atan2(dir * dy, dir * dx) };
        if (Math.abs(angleDiff(step.angle, p.angle)) > distance(step, p) * 0.24 + 0.005) { step = undefined; break; }
        yield 'pose';
        step = advance(w, s, truck, car, step, p);
        path.push(p);
      }
      for (let t = 0.5; t <= lead && step; t += 0.5) {
        yield 'pose';
        const p = offset(end, t); step = advance(w, s, truck, car, step, p); path.push(p);
      }
      if (step && (!s.loadGoal || (step.load && near(step.load, s.loadGoal)))) return path;
    }
  }
}

function* explore(w: World, s: Search, truck: Vehicle, car?: Vehicle): Generator<'node' | 'pose', void> {
  while (s.open.size && s.nodes.length < 20000) {
    yield 'node';
    const [id] = s.open.pop(), from = s.nodes[id];
    if (from.cost > s.costs.get(key(from))!) continue;
    const direct = (id === 0 || (id % 19 === 0 && distance(from, s.goal) < 22)) ?
      yield* directPath(w, s, truck, car, from) : undefined;
    if (direct || (near(from, s.goal) && (!s.loadGoal || (from.load && near(from.load, s.loadGoal))))) {
      const path: Pose[] = direct?.reverse() ?? [s.goal];
      for (let i = id; s.nodes[i].parent >= 0; i = s.nodes[i].parent) path.push(s.nodes[i]);
      s.path = path.reverse();
      return;
    }
    // A bumper can fit between two coarse samples. After a rejected step,
    // sweep the nearby arcs at driving-tick resolution to find a way past it.
    const slices = s.tight && distance(from, s.nodes[0]) < 5 ? 12 : 2;
    for (const direction of [1, -1]) for (const turn of [0, -1, 1, -0.5, 0.5]) {
      let to: Step | undefined = from;
      const delta = direction * 0.28 * turn / slices;
      for (let j = 0; j < slices && to; j++) {
        yield 'pose';
        const heading: number = to.angle + delta / 2;
        to = advance(w, s, truck, car, to, {
          x: to.x + direction * (1.52 / slices) * Math.cos(heading),
          y: to.y + direction * (1.52 / slices) * Math.sin(heading), angle: to.angle + delta
        });
      }
      if (!to) continue;
      to.parent = id; to.direction = direction;
      to.cost = from.cost + 1.52 + (direction < 0 ? (car ? 0.95 : 0.35) : 0) + Math.abs(turn) * 0.16 +
        (from.direction && from.direction !== direction ? 2.5 : 0);
      const k = key(to);
      if ((s.costs.get(k) ?? Infinity) <= to.cost) continue;
      s.costs.set(k, to.cost); s.open.push(s.nodes.length, score(s, to)); s.nodes.push(to);
    }
  }
  s.retry = w.time + 1;
}

function search(w: World, s: Search, truck: Vehicle, car?: Vehicle): void {
  // Retain the candidate and its collision samples across ticks. A complete
  // curve or tight reversing arc can exceed the entire slice by itself.
  const until = aiNow() + 2;
  const work = s.work ??= explore(w, s, truck, car);
  let nodes = 0;
  do {
    const step = work.next();
    if (step.done) { delete s.work; return; }
    if (step.value === 'node') nodes++;
  } while (nodes < 48 && aiNow() < until);
}

// Only a live generator for this exact goal counts as planning. An exhausted
// search, retry delay or blocked path must still trip the movement watchdog.
export function planningManoeuvre(truck: Vehicle, goal: Pose): boolean {
  const s = searches.get(truck);
  return s?.goal === goal && !!s.work;
}

export function cancelManoeuvre(truck: Vehicle, goal: Pose): void {
  if (searches.get(truck)?.goal === goal) searches.delete(truck);
}

export function holdWrecker(v: Vehicle) {
  v.ctl.handbrake = true;
  v.ctl.throttle = v.ctl.steer = 0;
  v.recoveryPose = { x: v.body.x, y: v.body.y, angle: v.body.angle };
}

export function manoeuvre(w: World, truck: Vehicle, goal: Pose, dt: number,
  options: { shift?: DeckShift; car?: Vehicle; loadGoal?: Pose; lot?: number; leavingLot?: boolean } = {}): boolean {
  const { car, loadGoal, lot } = options;
  let s = searches.get(truck);
  holdWrecker(truck);
  if (!s || s.goal !== goal || s.car !== car || s.lot !== lot || s.leavingLot !== options.leavingLot || (s.retry && w.time >= s.retry)) {
    const first: Step = { ...truck.body, load: car && { ...car.body }, cost: 0, parent: -1, direction: 0 };
    const open = new Heap(); open.push(0, 0);
    s = {
      nodes: [first], open, costs: new Map([[key(first), 0]]), retry: 0, goal, car, loadGoal, shift: options.shift, leavingLot: options.leavingLot,
      tight: s?.goal === goal && s.tight, lot, gate: lot === undefined ? undefined : driveways(w.map).get(lot)
    };
    searches.set(truck, s);
  }
  if (s.retry) return false;
  if (!s.path) {
    w.traceStep?.(truck.spec.id, 'Local maneuver search');
    search(w, s, truck, car);
  }
  w.traceStep?.(truck.spec.id, 'Follow local maneuver');
  const target = s.path?.[0];
  if (!target) {
    if (s.path?.length === 0) {
      // Confirm the last step survived contacts before handing off to hauling or releasing the load.
      if (distance(truck.body, goal) < 0.03 && Math.abs(angleDiff(truck.body.angle, goal.angle)) < 0.015) {
        searches.delete(truck);
        return true;
      }
      s.retry = w.time + 0.1;
    }
    return false;
  }
  const d = distance(truck.body, target);
  const t = Math.min(1, (car ? 2.8 : 3.4) * dt / Math.max(d, 4 * Math.abs(angleDiff(truck.body.angle, target.angle)), 0.001));
  const next = blend(truck.body, target, t);
  const node: Step = { ...truck.body, load: car?.body, cost: 0, direction: 0, parent: -1 };
  if (!advance(w, s, truck, car, node, next)) {
    // On the way out of a lot the goal is a waypoint, and the search took "near" it as there. If the
    // last little hop onto it can't be made (a load folded to the bend limit can't straighten on it),
    // near is there: retrying would only find the same one-hop path again, for ever.
    if (s.leavingLot && s.path!.length === 1 && near(truck.body, goal) &&
      (!s.loadGoal || (car && near(car.body, s.loadGoal)))) {
      searches.delete(truck);
      return true;
    }
    s.tight = true; s.retry = w.time + 0.5; return false;
  }
  truck.recoveryPose = next;
  truck.ctl.handbrake = false;
  if (t < 1) return false;
  s.path!.shift();
  return false;
}
