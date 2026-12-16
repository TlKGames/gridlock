// Run with node scripts/test-all.mjs street-loop (isolated saves).
import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { sanitizeCharacter } from '../src/server/characters';
import { seatPed, spawnVehicle, unseatPed } from '../src/server/game/factory';
import { RULES, UNIVERSE, vehicleIndex } from '../src/shared/packs';
import type { RaceView } from '../src/shared/race';
import { crossed, streetLoop, streetLoops } from '../src/shared/world/streetLoop';
import { Races } from '../src/server/game/systems/races';

const room = new Room('LOOP', RULES.citySeed);
room.stop();
const w = room.world, loop = streetLoop(w.city, UNIVERSE.id)!;
assert.equal(loop.gates.length, 9);
const segs = w.city.segs.filter(s => s.id !== w.city.nodes.find(n => n.i === 12 && n.j === 16)!.segs
  .find(id => w.city.segs[id].axis === 'h' && w.city.nodes[w.city.segs[id].a].i === 12));
assert.equal(streetLoop({ ...w.city, segs }, UNIVERSE.id), undefined);
assert.equal(streetLoop({ ...w.city, circuits: [] }, UNIVERSE.id)?.slots.length, 4);
assert.equal(streetLoop(w.city, 'other'), undefined);
for (const g of loop.gates) {
  const p = (d: number, side = 0) => ({ x: g.x + d * g.dx - side * g.dy, y: g.y + d * g.dy + side * g.dx });
  assert.ok(crossed(g, p(-1), p(1)));
  assert.ok(!crossed(g, p(1), p(-1)) && !crossed(g, p(-1, 9), p(1, 9)));
}
console.log('PASS local graph, missing road, no race office, gate directions and widths');

function driver(name: string) {
  const messages: { t: string; race?: RaceView; text?: string }[] = [];
  const char = sanitizeCharacter({ id: name, name, universe: UNIVERSE.id, bank: 100000, cash: 0, garage: [], created: 1, lastPlayed: 1, look: {}, felonies: {}, crimes: {}, deaths: 0, respect: {} })!;
  const pl = room.join(name, { send(s: string) { messages.push(JSON.parse(s)); }, close() {} }, char);
  if (typeof pl === 'string') throw Error(pl);
  room.stop();
  const ped = w.peds.get(pl.pid)!;
  const v = spawnVehicle(w, vehicleIndex('muscle'), 500 + 10 * pl.id, 520, 0, -1);
  seatPed(w, ped, v, 0);
  return { pl, ped, v, messages, view: () => messages.filter(m => m.t === 'race').at(-1)?.race,
    request: (id: string) => room.races.buy(pl, 'street:' + id, 0) };
}
let a = driver('AdaQuill');
const b = driver('BoFenn'), c = driver('CalFinn');
const update = (t: number) => room.races.update(t);
const start = () => {
  assert.equal(a.request('start'), null);
  update(0);
  return a.view()!.id;
};
const id = start();
assert.ok(b.request('start'));
assert.ok(b.request('join:99999'));
assert.equal(b.request('join:' + id), null);
assert.ok(b.request('join:' + id));
assert.equal(c.request('decline:' + id), null);
const late = driver('DonSmith');
assert.equal(late.view()?.id, id);
const before = [c.v.body.x, late.v.body.x], cash = a.pl.cash;
const counts = [w.peds.size, w.vehicles.size];
update(30);
assert.equal(a.view()?.phase, 'grid');
assert.deepEqual([w.peds.size, w.vehicles.size], counts);
assert.deepEqual([c.v.body.x, late.v.body.x], before);
assert.equal(a.v.body.x, loop.slots[0].x);
assert.equal(b.v.body.y, loop.slots[1].y);
assert.ok(late.request('join:' + id));
update(3);
assert.equal(b.view()?.phase, 'racing');
assert.equal(w.streetGrid, undefined);
console.log('PASS voluntary grid, observers, late arrival, no AI, stale and repeated requests');

// Drive legal-sized increments. Second driver goes straight across the finish without the other gates.
const drive = (d: typeof a, x: number, y: number) => {
  const body = d.v.body, x0 = body.x, y0 = body.y;
  const n = Math.ceil(Math.hypot(x - x0, y - y0) / 1.5);
  for (let i = 1; i <= n; i++) {
    body.x = x0 + (x - x0) * i / n;
    body.y = y0 + (y - y0) * i / n;
    update(1 / 30);
  }
};
const finish = loop.gates.at(-1)!;
drive(b, finish.x - 4, finish.y);
drive(b, finish.x + 3, finish.y);
for (const g of loop.gates) {
  drive(a, g.x - 3 * g.dx, g.y - 3 * g.dy);
  drive(a, g.x + 3 * g.dx, g.y + 3 * g.dy);
}
update(1);
assert.equal(a.view()?.cars[0].gate, 9);
assert.equal(a.pl.cash, cash + loop.prize);
await room.leave(a.pl);
// Clear the finish area before staging a second event.
Object.assign(a.v.body, { x: 720, y: 500 });
assert.equal(a.view()?.cars[1].gate, 0);
update(46);
assert.equal(b.view()?.phase, 'done');
assert.equal(b.view()?.cars[1].done, -1);
update(13);
assert.equal(b.view(), null);
assert.equal(a.pl.cash, cash + loop.prize);
assert.equal(a.messages.filter(m => m.text?.includes('street race prize')).length, 1);
assert.deepEqual(room.races.saved(), {});
console.log('PASS ordered finish, shortcut rejected, grace period, one payout and cleanup');

a = driver('AdaQuill');
assert.equal(a.view(), null);
const next = start();
assert.ok(b.request('join:' + id));
assert.equal(b.request('join:' + next), null);
seatPed(w, c.ped, b.v, 1);
const old = a.v.body.x;
update(30);
assert.equal(a.view(), null);
assert.equal(a.v.body.x, old);
unseatPed(w, c.ped);
seatPed(w, c.ped, c.v, 0);
const withdraw = start();
assert.equal(b.request('join:' + withdraw), null);
assert.equal(b.request('decline:' + withdraw), null);
update(30);
assert.equal(a.view(), null);
const cancel = start();
assert.equal(a.request('decline:' + cancel), null);
update(0);
assert.equal(a.view(), null);
const restored = new Races(w);
restored.load(room.races.saved());
restored.sendTo(a.pl);
assert.equal(a.view(), null);
console.log('PASS passenger check, withdrawal, cancellation and clean restart');

const blocked = start();
assert.equal(b.request('join:' + blocked), null);
Object.assign(c.v.body, loop.slots[0]);
update(30);
assert.equal(a.view(), null);
assert.equal(a.v.body.x, old);
Object.assign(c.v.body, { x: 250, y: 300 });
const timed = start();
assert.equal(b.request('join:' + timed), null);
update(30);
assert.equal(a.view()?.phase, 'grid');
update(3);
update(241);
assert.ok(a.view()?.cars.every(car => car.done === -1));
update(13);
assert.equal(a.view(), null);
assert.equal(b.messages.filter(m => m.text?.includes('street race prize')).length, 0);
console.log('PASS blocked start, timeout and no prize without a finish');

// Narrow the first available start without breaking the rest of the route.
const nodes = w.city.nodes.map(n => n.i === 13 && n.j === 16 ? { ...n, wv: 40 } : n);
const alternate = streetLoop({ ...w.city, nodes }, UNIVERSE.id)!;
assert.ok(alternate.slots[0].x > loop.slots[0].x);
assert.equal(alternate.gates[0].x, alternate.slots[0].x + 15);
const routes = streetLoops(w.city, UNIVERSE.id);
assert.equal(routes.length, 5);
assert.equal(new Set(routes.map(l => l.slots[0].x + ',' + l.slots[0].y)).size, 5);
assert.ok(a.request('start:bogus'));
assert.ok(a.request('start:west:extra'));
for (const route of routes) {
  assert.equal(a.request('start:' + route.id), null);
  update(0);
  assert.equal(a.view()?.street?.name, route.name);
  assert.ok(b.request('start:east'));
  assert.equal(b.request('join:' + a.view()!.id), null);
  const before = [a.v.body.x, a.v.body.y, b.v.body.x, b.v.body.y];
  update(30);
  assert.equal(a.view()?.phase, 'grid');
  assert.ok(w.streetGrid);
  assert.equal(b.v.body.y, route.slots[1].y);
  // An uninvolved driver passes in the opposite lane, then moves into a start slot.
  Object.assign(c.v.body, { x: route.slots[0].x, y: route.gates[0].y - 2, angle: Math.PI });
  update(1);
  assert.equal(a.view()?.phase, 'grid');
  Object.assign(c.v.body, route.slots[0]);
  update(1);
  assert.equal(a.view(), null);
  assert.equal(w.streetGrid, undefined);
  assert.deepEqual([a.v.body.x, a.v.body.y, b.v.body.x, b.v.body.y], before);
  assert.equal(c.v.body.x, route.slots[0].x);
  Object.assign(c.v.body, { x: 250, y: 300 });
}
console.log('PASS five distinct starts, overlapping requests, passing traffic, countdown rollback and release');

// A trailer can occupy the grid even when its cab is clear.
const trailer = spawnVehicle(w, vehicleIndex('semi'), loop.slots[0].x + 11, loop.slots[0].y, 0);
assert.equal(b.request('join:' + start()), null);
update(30);
assert.equal(a.view(), null);
assert.equal(w.streetGrid, undefined);
trailer.body.x += 80;
const home = { x: a.v.body.x, y: a.v.body.y };
assert.equal(b.request('join:' + start()), null);
update(30);
assert.equal(a.view()?.phase, 'grid');
Object.assign(c.v.body, home);
Object.assign(late.v.body, loop.slots[1]);
update(1);
assert.equal(w.streetGrid, undefined);
assert.equal(a.v.body.x, loop.slots[0].x);
assert.equal(c.v.body.x, home.x);
assert.ok(!a.v.ctl.handbrake);
Object.assign(late.v.body, { x: 620, y: 500 });
Object.assign(c.v.body, { x: 250, y: 300 });
Object.assign(a.v.body, home);
console.log('PASS trailer obstruction and occupied return point');

// Drive the straights and junction centers with the server's actual gate sequence.
for (const route of routes) {
  const initial = a.pl.cash;
  assert.equal(a.request('start:' + route.id), null);
  update(0);
  assert.equal(b.request('join:' + a.view()!.id), null);
  update(30);
  update(3);
  assert.equal(a.view()?.phase, 'racing');
  assert.equal(w.streetGrid, undefined);
  for (const [index, g] of route.gates.entries()) {
    drive(a, g.x + g.dx, g.y + g.dy);
    if (index % 2 === 1) drive(a, g.x + 30 * g.dx, g.y + 30 * g.dy);
  }
  assert.equal(a.pl.cash, initial + route.prize, route.name);
  update(46);
  update(13);
  assert.equal(a.view(), null);
  Object.assign(a.v.body, home);
  Object.assign(b.v.body, { x: 650, y: 500 });
}
console.log('PASS every route through all nine gates, payout and release');

const full = start();
for (const d of [b, c, late]) assert.equal(d.request('join:' + full), null);
const fifth = driver('EdMiles');
assert.equal(fifth.request('join:' + full), 'The grid is full.');
const unmoved = fifth.v.body.x;
update(30);
assert.equal(fifth.view()?.cars.length, 4);
assert.equal(fifth.view()?.phase, 'grid');
assert.equal(fifth.v.body.x, unmoved);
await room.leave(a.pl);
update(3);
update(1);
assert.equal(b.view(), null);
assert.equal(w.streetGrid, undefined);
assert.ok(!b.v.ctl.handbrake);
update(241);
update(13);
assert.equal(b.view(), null);
console.log('PASS four-driver capacity, spectating fifth player and grid disconnect');
