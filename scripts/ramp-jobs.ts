import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { airlinerStates, updateAirliners } from '../src/server/game/systems/airliners';
import { type RampJob, rampView } from '../src/server/game/systems/rampJobs';
import { processPlayers } from '../src/server/game/systems/players';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { vehicleAccess } from '../src/server/game/vehicleAccess';
import { removeVehicle } from '../src/server/game/factory';
import { RULES } from '../src/shared/packs';
import { BTN } from '../src/shared/protocol';

const room = new Room('RAMP', RULES.citySeed);
room.stop();
const w = room.world, dt = 1 / 30;
const join = (name: string) => {
  const pl = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  return { pl, ped: w.peds.get(pl.pid)!, initial: pl.cash };
};
const a = join('Morgan'), b = join('Alex');
const step = (seconds = dt) => {
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    w.time += dt;
    w.gameMinutes += dt * RULES.gameMinutesPerSecond;
    if (w.gameMinutes >= 1440) { w.gameDay++; w.gameMinutes -= 1440; }
    updateAirliners(w, dt);
  }
};
const button = (who: typeof a) => {
  w.rebuildHashes();
  who.pl.queue.push([who.pl.ack + 1, 0, 0, 0, 0, 0, BTN.enter, -1]);
  processPlayers(w, dt);
  step();
};
const enter = (who: typeof a, j: RampJob) => {
  const v = j.vehicle;
  Object.assign(who.ped.body, { x: v.body.x, y: v.body.y + 1.5, alt: 0 });
  const offer = rampView(w, who.pl)!;
  assert(offer && !offer.active && offer.stand === j.stand && offer.kind === j.kind);
  assert.equal(vehicleAccess(w, who.ped, v).role, 'service');
  button(who);
  assert.equal(who.ped.vehicle, v.id);
  assert(j.driver === who.pl);
  assert(!who.pl.wanted && !v.stolenBy);
  const snap = buildSnapshot(w, who.pl);
  assert(snap.t === 's' && snap.you.ramp?.active && snap.you.mt);
  assert(Math.hypot(snap.you.mt[0] - j.target.x, snap.you.mt[1] - j.target.y) < 0.1);
};
const place = (j: RampJob, point = j.target, vx = 0) => Object.assign(j.vehicle.body, point, { vx, vy: 0, av: 0, alt: 0 });
const crew = () => [...w.vehicles.values()].filter(v => ['pushback_tug', 'baggage_tractor', 'fuel_bowser'].includes(v.spec.id));
const jobs = () => [...w.rampJobs.values()];
w.gameMinutes = 420;
step();
const first = airlinerStates(w);
assert.equal(first.length, 2);
assert.equal(jobs().length, 4);
const count = crew().length;
const bags = jobs().find(j => j.kind === 'bags')!;
const fuel = jobs().find(j => j.kind === 'fuel' && j.flight === bags.flight)!;
const other = jobs().find(j => j.kind === 'bags' && j.flight !== bags.flight)!;
const secondFuel = jobs().find(j => j.kind === 'fuel' && j.flight !== bags.flight)!;
const home = { x: bags.vehicle.body.x, y: bags.vehicle.body.y };
enter(a, bags);
assert(!vehicleAccess(w, b.ped, bags.vehicle).enter);
enter(b, fuel);
assert(!vehicleAccess(w, a.ped, fuel.vehicle, 1).enter);
place(bags, other.target);
place(fuel, secondFuel.target);
step(7);
assert.equal(a.pl.cash, a.initial);
assert.equal(b.pl.cash, b.initial);
assert.equal(bags.vehicle.body.x, other.target.x);
place(bags, bags.target, 2);
place(fuel);
step(4);
assert(!bags.stopped && fuel.stopped);
assert.equal(b.pl.cash, b.initial);
place(fuel, fuel.target, 2);
step();
assert.equal(fuel.stopped, undefined);
place(bags);
place(fuel);
step(3.2);
assert.equal(a.pl.cash, a.initial + 75);
assert(!a.ped.vehicle && !w.rampJobs.has(bags.vehicle.id));
assert.equal(b.pl.cash, b.initial);
step(3);
assert.equal(b.pl.cash, b.initial + 150);
assert(!b.ped.vehicle && !w.rampJobs.has(fuel.vehicle.id));
assert.equal(a.pl.earned, 75);
assert.equal(b.pl.earned, 150);
console.log('PASS simultaneous vehicle entry, wrong flight, speed, interrupted service, markers and pay');

enter(a, other);
enter(b, secondFuel);
place(secondFuel, { x: secondFuel.vehicle.body.x, y: secondFuel.vehicle.body.y - 12 });
button(b);
assert(!w.rampJobs.has(secondFuel.vehicle.id));
step(other.due - w.time + 1);
assert(!a.ped.vehicle && !w.rampJobs.has(other.vehicle.id));
step(12);
assert(Math.hypot(other.vehicle.body.x - other.target.x, other.vehicle.body.y - other.target.y) < 1);
assert.equal(a.pl.cash, a.initial + 75);
assert.equal(b.pl.cash, b.initial + 150);
console.log('PASS early exit and occupied timeout return work to the same crew without paying');

// Compare the same timetable with a second room where all offers expire.
const baseline = new Room('BASE', RULES.citySeed);
baseline.stop();
const control = baseline.world;
for (const name of ['Morgan', 'Alex']) {
  const guest = baseline.join(name, { send() {}, close() {} });
  baseline.stop();
  if (typeof guest === 'string') throw Error(guest);
  Object.assign(control.peds.get(guest.pid)!.body, home);
}
control.gameMinutes = 420;
const aiPush = new Map<number, number>();
for (let tick = 0; tick < 450 / dt && aiPush.size < 2; tick++) {
  control.time += dt;
  control.gameMinutes += dt * RULES.gameMinutesPerSecond;
  updateAirliners(control, dt);
  if (!tick) assert.deepEqual(airlinerStates(control).map(f => [f.stand, f.until]), first.map(f => [f.stand, f.until]));
  for (const fl of airlinerStates(control))
    if (fl.phase === 'pushback' && first.some(x => x.stand === fl.stand) && !aiPush.has(fl.stand)) aiPush.set(fl.stand, control.time);
}
assert.equal(aiPush.size, 2);
const departed = new Set<number>();
let reused: RampJob | undefined;
for (let i = 0; i < 7200 && (!reused || departed.size < 2); i++) {
  step(1);
  const states = airlinerStates(w);
  for (const fl of first) {
    const current = states.find(s => s.vid === fl.vid);
    if (w.time >= fl.until && w.time - fl.until < 1) assert(current?.ready, 'crew must be clear at scheduled departure');
    if (current?.phase === 'pushback' && !departed.has(fl.vid)) {
      const reference = aiPush.get(fl.stand)!;
      assert(w.time <= reference + 1 + dt, 'player handoff delayed pushback');
      console.log('Stand', fl.stand + 1, 'scheduled', fl.until.toFixed(1), 'AI push', reference.toFixed(1), 'observed by', w.time.toFixed(1));
      departed.add(fl.vid);
    }
  }
  for (const j of jobs()) {
    assert(states.some(s => s.vid === j.flight && s.stand + 1 === j.stand && s.phase === 'parked'));
    if (!reused && j.kind === 'bags' && j.stand === bags.stand && j.flight !== bags.flight && departed.size === 2) reused = j;
  }
  assert.equal(crew().length, count);
}
assert.equal(departed.size, 2);
assert(reused);
assert.equal(reused.vehicle.id, bags.vehicle.id);
assert(Math.hypot(reused.vehicle.body.x - home.x, reused.vehicle.body.y - home.y) < 1);
enter(a, reused);
place(reused);
step(2);
await room.leave(a.pl);
step(5);
assert(!w.rampJobs.has(reused.vehicle.id));
assert.equal(a.pl.cash, a.initial + 75);
assert.equal(b.pl.cash, b.initial + 150);
console.log('PASS two pushbacks within AI baseline, stand reuse, disconnect during loading and stable fleet size');

const final = jobs().find(j => j.flight === reused.flight && j.kind === 'fuel')!;
enter(b, final);
place(final);
step(5);
removeVehicle(w, w.vehicles.get(final.flight)!);
step(3);
assert(!b.ped.vehicle && !w.rampJobs.has(final.vehicle.id));
assert.equal(b.pl.cash, b.initial + 150);
const day = w.gameDay;
w.gameMinutes = 1439;
step(2);
assert.equal(w.gameDay, day + 1);
let fresh = false;
for (let i = 0; i < 1100 && !fresh; i++) {
  step(1);
  fresh = w.gameMinutes >= 330 && airlinerStates(w).some(s => s.phase === 'approach');
}
assert(fresh, 'new arrivals after midnight');
console.log('PASS withdrawn flight cancellation and next-day timetable');


// Keep the welcome guide and run the real room loop, including physics and player input.
{
  const live = new Room('LIVE', RULES.citySeed);
  live.stop();
  const world = live.world;
  const team = ['Alex', 'Morgan'].map(name => {
    const player = live.join(name, { send() {}, close() {} });
    live.stop();
    if (typeof player === 'string') throw Error(player);
    return { player, ped: world.peds.get(player.pid)!, cash: player.cash };
  });
  live.tick();
  const pair = [...world.rampJobs.values()].slice(0, 2);
  assert.deepEqual(pair.map(j => j.kind), ['bags', 'fuel']);
  team.forEach(({ player, ped }, i) => {
    const { x, y } = pair[i].vehicle.body;
    Object.assign(ped.body, { x, y: y + 1.5, alt: 0 });
    player.queue.push([1, 0, 0, 0, 0, 0, BTN.enter, -1]);
  });
  world.rebuildHashes();
  live.tick();
  pair.forEach((j, i) => {
    assert.equal(j.driver?.id, team[i].player.id);
    Object.assign(j.vehicle.body, j.target, { angle: world.vehicles.get(j.flight)!.body.angle, vx: 0, vy: 0, av: 0 });
  });
  for (let i = 0; i < 240; i++) live.tick();
  team.forEach(({ player, ped, cash }, i) => {
    assert.equal(player.cash, cash + [75, 150][i]);
    assert(!ped.vehicle && !ped.dead && !world.rampJobs.has(pair[i].vehicle.id));
    assert(!rampView(world, player)?.active);
  });
  console.log('PASS two simultaneous jobs in a full room with the welcome guide');
}
