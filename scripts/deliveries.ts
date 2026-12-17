// Headless check of delivery drops (story/verbs/deliveryDrops.ts, deliver.ts), played the way a player
// does: on a real room, the van pulled up at the curb the drop names, out of it, then walking (the
// same input the client sends) wherever the job's arrow points: to the van for a box, up the path to
// a house's door, or in through a business's door to its counter. Every business in the city and a
// spread of houses; each must be delivered, by walking, in good time.
// `npx tsx scripts/deliveries.ts [houses | --large]`
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deterministic } from '../src/server/game/determinism';
const data = mkdtempSync(join(tmpdir(), 'gridlock-deliveries-'));
process.on('exit', () => rmSync(data, { recursive: true, force: true }));
process.env.GRIDLOCK_DATA = data;
deterministic();
const { BTN } = await import('../src/shared/protocol');
const { Room } = await import('../src/server/room');
const { RULES } = await import('../src/shared/packs');
const { seatPed } = await import('../src/server/game/factory');
const { allDrops } = await import('../src/server/game/story/verbs/deliveryDrops');
type Drop = import('../src/server/game/story/verbs/deliveryDrops').Drop;

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('DLVR', RULES.citySeed); room.stop();
const pl = room.join('Courier', { send: () => {}, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, me = w.peds.get(pl.pid)!;
let seq = 1;
const step = (mx = 0, my = 0, buttons = 0) => { room.onMessage(pl, { t: 'in', i: [[seq++, mx, my, 0, 0, 0, buttons, -1]] } as never); room.tick(); };

const { houses, businesses } = allDrops(w);
check(houses.length > 200, `${houses.length} houses take parcels`);
check(businesses.length > 20, `${businesses.length} businesses take parcels at the counter`);
const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
check(houses.every((d) => far(d.street, d.door) < 30), `every house's curb is out front (furthest ${Math.max(...houses.map((d) => far(d.street, d.door))).toFixed(1)} m from the door)`);

// A shift, to have a run with a van: its route swapped for the drop being tried.
room.story.devStart(pl, 'shift', 0);
const run = () => pl.storyRun!;
for (let i = 0; i < 10; i++) step();
const van = w.vehicles.get(run().vehicles.get('van')!)!;
seatPed(w, me, van, 0);
for (let i = 0; i < 60 && run().mission.steps[run().step].do !== 'deliver'; i++) step();
step();

/** Standing room for a walker: clear of walls, furniture and stopped vehicles (the van among them). */
function standing(p: { x: number; y: number }, r = 0.38): boolean {
  if (w.statics.resolveCircle({ ...p }, r) || w.map.isWater(p.x, p.y)) return false;
  let hit = false;
  w.vehiclesNear(p.x, p.y, 8, (v) => {
    if (hit || v.body.alt > 2) return;
    const dx = p.x - v.body.x, dy = p.y - v.body.y, c = Math.cos(v.body.angle), s = Math.sin(v.body.angle);
    const along = Math.max(0, Math.abs(dx * c + dy * s) - v.spec.length / 2);
    const across = Math.max(0, Math.abs(-dx * s + dy * c) - v.spec.width / 2);
    if (along * along + across * across < r * r) hit = true;
  });
  return !hit;
}

/** A player walks round what's in the way to the arrow: the way there on a 0.4 m grid of standing
 *  room (the furthest point along it in plain sight, to head for), or null if there's none. */
function way(from: { x: number; y: number }, to: { x: number; y: number }) {
  const M = 12, r = { x0: Math.min(from.x, to.x) - M, y0: Math.min(from.y, to.y) - M, x1: Math.max(from.x, to.x) + M, y1: Math.max(from.y, to.y) + M };
  const G = 0.4, nx = Math.ceil((r.x1 - r.x0) / G), ny = Math.ceil((r.y1 - r.y0) / G);
  // Centre the starting cell on the courier. A grid that shifts by half a cell on
  // every replan can bounce between the van corner and an adjacent parked car.
  r.x0 += from.x - (r.x0 + (Math.floor((from.x - r.x0) / G) + 0.5) * G);
  r.y0 += from.y - (r.y0 + (Math.floor((from.y - r.y0) / G) + 0.5) * G);
  const cell = (p: { x: number; y: number }) => Math.max(0, Math.min(nx - 1, Math.floor((p.x - r.x0) / G))) + nx * Math.max(0, Math.min(ny - 1, Math.floor((p.y - r.y0) / G)));
  const at = (c: number) => ({ x: r.x0 + (c % nx + 0.5) * G, y: r.y0 + (Math.floor(c / nx) + 0.5) * G });
  const open = (c: number) => standing(at(c));
  const start = cell(from), goal = cell(to), prev = new Map<number, number>([[start, -1]]), queue = [start];
  while (queue.length) {
    const c = queue.shift()!;
    if (c === goal) break;
    const x = c % nx, y = Math.floor(c / nx);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + dx, Y = y + dy, n = X + nx * Y;
      if (X < 0 || Y < 0 || X >= nx || Y >= ny || prev.has(n) || (n !== goal && !open(n))) continue;
      prev.set(n, c); queue.push(n);
    }
  }
  if (!prev.has(goal)) return null;
  const path: number[] = [];
  for (let c = goal; c >= 0; c = prev.get(c)!) path.unshift(c);
  // The furthest point along it in plain sight (nothing in the way of walking straight there).
  const seen = (q: { x: number; y: number }) => {
    const n = Math.ceil(far(from, q) / 0.15);
    for (let k = 1; k <= n; k++) if (!standing({ x: from.x + (q.x - from.x) * k / n, y: from.y + (q.y - from.y) * k / n }, 0.37)) return false;
    return true;
  };
  for (let k = path.length - 1; k > 0; k--) if (seen(at(path[k]))) return at(path[k]);
  return at(path[Math.min(1, path.length - 1)]);
}

/** Pulls up at the drop's curb, gets out and walks to the arrow until it's handed over. */
function tryDrop(drop: Drop): string | null {
  const s = run().s as { drops: Drop[]; i: number; phase: string };
  s.drops = [{ ...drop }, { ...drop }]; s.i = 0; s.phase = 'drive';
  if (me.vehicle !== van.id) seatPed(w, me, van, 0);
  const kerb = drop.street as typeof drop.street & { angle?: number };
  Object.assign(van.body, { x: kerb.x, y: kerb.y, angle: kerb.angle ?? van.body.angle, vx: 0, vy: 0, av: 0 });
  step(); step();
  step(0, 0, BTN.enter);
  let picked = false, goal: { x: number; y: number } | undefined;
  // Around whatever's in the way to the arrow (a fresh look every half second). People get stepped
  // around by sidestepping when they block the way.
  let anchor = { x: me.body.x, y: me.body.y }, since = 0, head: { x: number; y: number } | null = null, aside = 0, side = 0, last = { x: me.body.x, y: me.body.y }, slow = 0;
  const at = () => `"${run().objective}" at (${me.body.x.toFixed(1)}, ${me.body.y.toFixed(1)})`;
  let reachedStep = false;
  for (let t = 0; t < 30 * 40; t++) {
    if (s.i > 0) return picked && !me.carrying ? null : 'missing pickup or handoff';
    if (me.carrying) picked = true;
    if (s.phase === 'drive') { if (t > 30) return `not taken for pulled up, ${at()}`; step(); continue; }
    // The main arrow stays at the door during pickup. Follow the cargo hint first,
    // then walk through the marked doorway until the job points to the counter.
    const mark = run().point;
    const entering = me.carrying && mark && drop.entry && far(mark, drop.entry) < 0.1;
    // Reach the marked step before turning through the opening. A diagonal
    // shortcut toward the inside can alternate around a barn wall on replans.
    if (entering && far(me.body, drop.entry!) < .85) reachedStep = true;
    const through = entering && reachedStep;
    const p = mark?.hint ?? (through ? drop.inner : mark);
    if (!p) return `no arrow (${s.phase})`;
    const d = far(me.body, p);
    // Stuck: hardly moved in four seconds (a way around can lead away from the arrow first).
    if (far(me.body, anchor) > 0.6) { anchor = { x: me.body.x, y: me.body.y }; since = t; }
    if (t - since > 30 * 4) {
      const people = [...w.peds.values()].filter((q) => q !== me && !q.vehicle && far(q.body, me.body) < 1.6).map((q) => q.ai?.task ?? 'player');
      return `stuck ${d.toFixed(1)} m from the arrow${people.length ? `, people in the way (${people.join(', ')})` : ''}, ${at()}`;
    }
    // (No way around to it: straight at it; stuck there fails below.)
    if (t % 15 === 0 || !head || far(me.body, head) < 0.35 || !goal || far(goal, p) > 0.1) {
      head = way(me.body, p) ?? p;
      goal = p;
    }
    const hd = Math.max(far(me.body, head), 0.01), ux = (head.x - me.body.x) / hd, uy = (head.y - me.body.y) / hd;
    slow = far(me.body, last) < 0.01 ? slow + 1 : 0;
    last = { x: me.body.x, y: me.body.y };
    if (slow > 6 && !aside) { side++; aside = 10 + 6 * (side % 4); }
    if (aside) { aside--; const k = side % 2 ? 1 : -1; step(-uy * k, ux * k); } else step(ux, uy);
  }
  return `out of time, ${at()}`;
}

const sites = ['Silver Spur Ranch', 'Cottonwood Creek Ranch', 'Saltmarsh Motor Speedway'];
const large = businesses.filter((d) => sites.includes(d.name.split(',')[0]));
check(businesses.length >= 71 && sites.every((name) => large.some((d) => d.name.startsWith(name))), 'Bayhaven includes both ranches and the speedway among at least 71 stops');
check(large.every((d) => far(d.entry!, d.inner!) < 5 && far(d.street, d.entry!) < 40), 'nearby pull-ups and matching doorways at all three sites');
const onlyLarge = process.argv.includes('--large');
const want = onlyLarge ? 0 : Number(process.argv[2] ?? 60);
const pick = <T,>(list: T[], n: number) => { const out: T[] = []; for (let k = 0; k < Math.min(n, list.length); k++) out.push(list[Math.floor((k + 0.5) * list.length / Math.min(n, list.length))]); return out; };
for (const [kind, list] of [['business', onlyLarge ? large : businesses], ['house', pick(houses, want)]] as const) {
  if (!list.length) continue;
  const bad: string[] = [];
  for (const d of list) {
    const why = tryDrop(d);
    if (large.includes(d)) console.log(d.name, far(d.street, d.entry!).toFixed(1), 'm to entrance', why ?? 'delivered');
    if (why) bad.push(`${d.name}: ${why}`);
  }
  check(!bad.length, `${list.length - bad.length} of ${list.length} ${kind} drops delivered by walking from the curb${bad.length ? `\n    ${bad.slice(0, 12).join('\n    ')}` : ''}`);
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall ok');
process.exit(failures ? 1 : 0);
