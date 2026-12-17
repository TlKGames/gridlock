// Headless checks of yard hedges (shared/world/hedges.ts, server systems/hedges.ts): on foot you push
// through at about a quarter of your pace; a car pushing in slowly is dragged down (harder the faster
// it goes) and wears a gap; fast, it breaks through, flattening the length and losing some of its
// speed, with only a scratch; a bike loses more than a car. Everyone is told what's flattened, and it
// grows back over the game days. Walkers go round a hedge when there's a way. Shared physics runs
// the same twice over. `npx tsx scripts/hedges.ts`
import { deepStrictEqual } from 'node:assert';
process.env.GRIDLOCK_DATA = 'data-smoke/hedges';
const { Room } = await import('../src/server/room');
const { HEDGE, PEDS, RULES, vehicleIndex, VEHICLES, pedIndex } = await import('../src/shared/packs');
const { generateCity } = await import('../src/shared/world/city');
const { StaticWorld } = await import('../src/shared/world/collision');
const { Hedges, hedged } = await import('../src/shared/world/hedges');
const { DT, emptyControls, newBody, PED_RADIUS, stepFoot, stepVehicle } = await import('../src/shared/sim/physics');
const { spawnPed, spawnVehicle } = await import('../src/server/game/factory');
const { footDirection } = await import('../src/server/game/ai/footNavigation');
const { stepPedBody } = await import('../src/server/game/systems/movement');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

// --- Where they are: the same lengths every time the city is built, round every house's yard. ---
const city = generateCity(RULES.citySeed);
const a = new Hedges(city), b = new Hedges(city);
const yards = city.lots.filter(hedged).length;
check(HEDGE.on && a.list.length > yards * 4, `${a.list.length} lengths of hedge round ${yards} yards`);
check(JSON.stringify(a.list) === JSON.stringify(b.list), 'built twice, the same lengths (server, prediction and drawing agree)');

// Compare the hot path with the general, deduplicated query across cell
// boundaries, partial flattening and gaps. Keep the gameplay fixture intact.
for (let i = 0; i < b.flat.length; i++) b.flat[i] = (i % 5) / 4;
for (const h of b.list.slice(0, 256)) {
  for (const r of [PED_RADIUS, 1.2, 17]) {
    const x = h.x1, y = h.y0;
    let expected = 0;
    b.near(x - r, y - r, x + r, y + r, i => {
      const v = b.list[i];
      const dx = Math.max(0, v.x0 - x, x - v.x1), dy = Math.max(0, v.y0 - y, y - v.y1);
      if (dx * dx + dy * dy < r * r) expected = Math.max(expected, 1 - b.flat[i]);
    });
    deepStrictEqual(b.densityAt(x, y, r), expected);
  }
}
b.flat.fill(0);

/** A length in the middle of town, along x (crossed going +y), with open ground a few meters either
 *  side of its middle: nothing solid and no other hedge (bar its neighbor's, back to back with it). */
const world = new StaticWorld(city);
const clearAt = (x: number, y: number) => !world.resolveCircle({ x, y }, 1.2) && !world.hedges.densityAt(x, y, 1.2) && !city.buildings.some((bd) => x > bd.rect.x0 - 2 && x < bd.rect.x1 + 2 && y > bd.rect.y0 - 2 && y < bd.rect.y1 + 2);
/** Where the hedges crossed going +y at x from y0 end (the far side of a back-to-back pair). */
const farSide = (x: number, y0: number) => { let y = y0; while (y < y0 + 3 && world.hedges.densityAt(x, y, 0.05)) y += 0.05; return y; };
const pick = (exclude: number[] = []) => world.hedges.list.findIndex((h, i) => {
  const x = (h.x0 + h.x1) / 2, end = farSide(x, h.y0 + 0.05);
  return !exclude.includes(i) && h.along && h.x1 - h.x0 > 2 &&
    end - h.y0 < 1.5 && [-6, -3].every((d) => clearAt(x, h.y0 + d)) && [3, 6].every((d) => clearAt(x, end + d));
});
const hi = pick();
check(hi >= 0, 'a length with open ground both sides to try it on');
const H = world.hedges.list[hi];
const hx = (H.x0 + H.x1) / 2, Hend = farSide(hx, H.y0 + 0.05);

// --- On foot: a quarter of your pace inside it. ---
const walk = (w: InstanceType<typeof StaticWorld>) => {
  const body = newBody(hx, H.y0 - 3), c = emptyControls(), pace = PEDS[pedIndex('civilian')].runSpeed;
  c.my = 1;
  let inside = 0, t = 0;
  while (body.y < Hend + 3 && t < 30) { stepFoot(body, c, pace, DT, w); t += DT; if (w.hedges.densityAt(body.x, body.y, PED_RADIUS) > 0) inside += DT; }
  return { t, inside, crossing: (Hend - H.y0 + 2 * PED_RADIUS) / pace };
};
const wk = walk(world);
const slowdown = wk.inside / wk.crossing;
check(Math.abs(slowdown - 1 / HEDGE.footPace) < 0.6, `walking through takes ${slowdown.toFixed(1)}x as long as open ground (${wk.inside.toFixed(2)} s in it; pace ${HEDGE.footPace})`);

// --- In a car: dragged, harder the faster; fast, it breaks through. ---
const sedan = VEHICLES[vehicleIndex('sedan')], bike = VEHICLES[vehicleIndex('dirtbike')];
/** Drives straight at the hedge (+y) from standing off, at `v0`, gas held `gas`; tells what it lost. */
const drive = (spec: typeof sedan, v0: number, gas: number, w: InstanceType<typeof StaticWorld>, secs = 6, gap = 0.4) => {
  const body = newBody(hx, H.y0 - spec.length / 2 - gap, Math.PI / 2), c = emptyControls();
  body.vy = v0; c.throttle = gas;
  const speeds: number[] = [], nosing: number[] = [];
  let broke = false, pushed = 0, t = 0;
  for (; t < secs; t += DT) {
    stepVehicle(body, spec, c, DT, w, true);
    w.hedges.meet(body, spec, DT, (h) => { if (h.broke) broke = true; else pushed += h.m; });
    speeds.push(Math.hypot(body.vx, body.vy));
    // Its nose still in the hedge (once it's out it's on open ground and picks up again).
    const nose = body.y + spec.length / 2;
    if (nose > H.y0 && nose < Hend) nosing.push(speeds.at(-1)!);
    if (body.y - spec.length / 2 > Hend + 0.5) break;
  }
  return { body, speeds, nosing, broke, pushed, through: body.y - spec.length / 2 > Hend, t };
};
const fresh = () => new StaticWorld(city);
const crawl = drive(sedan, 3, 1, fresh(), 12);
// Measured while its nose is in the hedge: how thick the length picked is (the city's roll) doesn't
// matter, and the open ground past it, where it's free to pick up speed again, doesn't count.
const inside = Math.max(...crawl.nosing);
check(crawl.through && !crawl.broke && crawl.nosing.length > 0 && inside > 4 && inside < 6, `gas held, a car pushes slowly through (at most ${inside.toFixed(1)} m/s with its nose in it, ${crawl.t.toFixed(1)} s)`);
// The drag at 3 m/s and at 8 m/s, coasting, over its first few ticks in it (from its nose at the hedge).
const loss = (v0: number, spec = sedan) => { const r = drive(spec, v0, 0, fresh(), 0.1, 0); return (v0 - r.speeds.at(-1)!) / 0.1; };
const l3 = loss(3), l8 = loss(8);
check(l8 > l3 * 2, `the faster it goes in, the harder it's slowed (${l3.toFixed(1)} m/s² at 3 m/s, ${l8.toFixed(1)} at 8)`);
const ram = drive(sedan, 15, 0, fresh(), 0.1);
check(ram.broke && ram.speeds.at(-1)! > 15 * .7 && ram.speeds.at(-1)! < 15 * .8, `at 15 m/s it breaks straight through and keeps most of its speed (${ram.speeds.at(-1)!.toFixed(1)} m/s left)`);
const bikeLoss = loss(6, bike), carLoss = loss(6);
check(bikeLoss > carLoss * 1.4, `a bike is slowed more than a car (${bikeLoss.toFixed(1)} against ${carLoss.toFixed(1)} m/s² at 6 m/s)`);
// The client's prediction runs the same steps: the same result to the bit.
const twice = [drive(sedan, 7, 1, fresh(), 3), drive(sedan, 7, 1, fresh(), 3)].map((r) => [r.body.x, r.body.y, r.body.vx, r.body.vy, r.body.angle].join());
check(twice[0] === twice[1], 'the same drive twice over ends in the same place (shared physics)');

// --- In a room: the server flattens it, tells everyone, scratches the car, grows it back. ---
const room = new Room('HDGE', RULES.citySeed);
room.stop();
const msgs: { t: string; flat?: [number, number][] }[] = [];
const pl = room.join('Gardener', { send: (d) => msgs.push(JSON.parse(d)), close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world;
const me = w.peds.get(pl.pid)!;
me.body.x = hx + 30; me.body.y = H.y0 - 20;
const lastFlat = () => new Map(msgs.filter((m) => m.t === 'hedges').at(-1)?.flat ?? []);
const car = spawnVehicle(w, vehicleIndex('sedan'), hx, H.y0 - sedan.length / 2 - 0.5, Math.PI / 2);
const hp0 = car.hp;
for (let i = 0; i < 20; i++) { if (i < 2) { car.body.vx = 0; car.body.vy = 14; } room.tick(); }
check(lastFlat().get(hi) === 20, 'a car through it at speed flattens it, and everyone is told');
check(hp0 - car.hp > 0 && hp0 - car.hp < hp0 * 0.05, `the car takes only a scratch (${(hp0 - car.hp).toFixed(1)} of ${hp0})`);
check(w.statics.hedges.densityAt(hx, (H.y0 + H.y1) / 2, PED_RADIUS) < 0.05, 'the gap it left is no longer in the way');
// Another length, pushed through slowly: worn down part way.
const hj = world.hedges.list.findIndex((h, i) => i !== hi && h.along && Math.abs((h.x0 + h.x1) / 2 - hx) > 60 && pick([...Array(i).keys()]) === i);
const J = world.hedges.list[hj], jx = (J.x0 + J.x1) / 2;
me.body.x = jx + 30; me.body.y = J.y0 - 20;
const slow = spawnVehicle(w, vehicleIndex('sedan'), jx, J.y0 - sedan.length / 2 - 0.5, Math.PI / 2);
for (let i = 0; i < 30 * 5; i++) { slow.body.angle = Math.PI / 2; slow.body.vx = 0; slow.body.vy = Math.min(slow.body.vy + 0.3, 2.5); room.tick(); }
const worn = (lastFlat().get(hj) ?? 0) / 20;
check(worn > 0.3 && worn < 1, `a car pushed slowly through wears a gap (${(worn * 100).toFixed(0)}% flattened)`);
// Someone joining hears what's flattened.
const late: { t: string; flat?: [number, number][] }[] = [];
const pl2 = room.join('Neighbor', { send: (d) => late.push(JSON.parse(d)), close: () => {} });
if (typeof pl2 === 'string') throw new Error(pl2);
check(late.some((m) => m.t === 'hedges' && m.flat?.some(([i]) => i === hi)), 'joining, you are told what is flattened');
// Over the game days it grows back: half way, then whole.
const days = HEDGE.regrowDays * 24 * 60 / RULES.gameMinutesPerSecond;
room.hedges.update(days / 2); room.hedges.update(0.3);
const half = (lastFlat().get(hi) ?? 0) / 20;
check(half > 0.3 && half < 0.7, `half the regrowing time later it's half grown back (${(half * 100).toFixed(0)}% flat)`);
room.hedges.update(days); room.hedges.update(0.3);
check(!lastFlat().has(hi) && !lastFlat().has(hj), `${HEDGE.regrowDays} game days on, it's whole again`);

// --- Walkers go round a hedge when there's a way: out past the end of a yard's side hedge. ---
const side = city.lots.filter(hedged).map((lot) => {
  // A side hedge running to the open front: its front end, and a spot either side of it there.
  const r = lot.rect, f = lot.front;
  if (f !== 0 && f !== 2) return null;
  const y = f === 0 ? r.y0 + 1.6 : r.y1 - 1.6, x = r.x1 - 0.3;
  const from = { x: x - 1.4, y }, to = { x: x + 1.4, y };
  if (w.statics.hedges.densityAt(x, y, 0.1) < 0.9 || ![from, to].every((p) => !w.statics.resolveCircle({ ...p }, PED_RADIUS) && !w.statics.hedges.densityAt(p.x, p.y, PED_RADIUS))) return null;
  return { from, to };
}).find((s) => s);
check(!!side, 'a yard whose side hedge runs to its open front, with room either side');
if (side) {
  const p = spawnPed(w, pedIndex('civilian'), side.from.x, side.from.y);
  me.body.x = side.from.x + 20; me.body.y = side.from.y + 20;
  p.ai!.task = 'return';
  let t = 0, inHedge = 0;
  for (; t < 30 && Math.hypot(p.body.x - side.to.x, p.body.y - side.to.y) > 0.4; t += DT) {
    w.time += DT;
    const d = footDirection(w, p, side.to, 1);
    p.ctl.mx = d.x; p.ctl.my = d.y;
    stepPedBody(w, p, DT, p.spec.walkSpeed);
    if (w.statics.hedges.densityAt(p.body.x, p.body.y, PED_RADIUS) > 0.5) inHedge += DT;
  }
  check(t < 30 && inHedge < 0.5, `a walker goes round the hedge's end rather than through (${t.toFixed(1)} s, ${inHedge.toFixed(2)} s in it)`);
}

// Compare both contact results and corrected positions against the full bucket search.
{
  const { MAP_W, MAP_H } = await import('../src/shared/world/cityTypes');
  const { Rng } = await import('../src/shared/rng');
  const probe = () => {
    const rng = new Rng(538);
    return Array.from({ length: 10000 }, (_, i) => {
      const x = i % 4 ? rng.range(-2, MAP_W + 2) : 32 * rng.int(0, Math.floor(MAP_W / 32)) - 0.1;
      const y = rng.range(-2, MAP_H + 2);
      const p = { x, y }, car = { x, y, angle: rng.range(0, Math.PI) };
      return [world.resolveCircle(p, PED_RADIUS, 0, !!(i % 2)), p, world.resolveObb(car, 2.4, 1), car];
    });
  };
  const actual = probe();
  // Force the detailed path even in cells the street bitmap says are clear.
  const candidates = world.placed.hasCandidates;
  world.placed.hasCandidates = () => true;
  try { deepStrictEqual(actual, probe()); } finally { world.placed.hasCandidates = candidates; }
  const x = hx, y = H.y0 - 3;
  world.placed.set([{ x0: x - 0.1, x1: x + 0.1, y0: y - 0.1, y1: y + 0.1, h: 2 }]);
  check(!!world.resolveCircle({ x, y }, PED_RADIUS), 'newly placed furniture blocks a clear spot');
  world.placed.set([]);
  check(!world.resolveCircle({ x, y }, PED_RADIUS), 'removing furniture clears the spot again');
}

console.log(failures ? `${failures} check(s) failed` : 'all hedge checks passed');
process.exit(failures ? 1 : 0);
