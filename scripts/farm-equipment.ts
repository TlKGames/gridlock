import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { Cultivation } from '../src/server/game/systems/cultivation';
import { bid, cost, pass, plots, WORK_MINUTES, type FieldCommand, type FieldView } from '../src/shared/cultivation';
import { newBody, stepVehicle } from '../src/shared/sim/physics';
import { loadRoom } from './saveStore';

function enter() {
  const room = new Room('AGRO', 1337, undefined, 8, 1), w = room.world;
  const [plot, other] = plots(w.city);
  let view: FieldView | undefined;
  const pl = room.join('Farmer', { send(raw) {
    const m = JSON.parse(raw);
    if (m.t === 'fields') view = m.fields.find((f: FieldView) => f.id === plot.id);
  }, close() {} });
  if (typeof pl === 'string') throw Error(pl);
  room.stop();
  const p = w.peds.get(pl.pid)!;
  const walk = () => Object.assign(p.body, newBody(plot.center.x, plot.center.y));
  walk();
  const act = (op: FieldCommand['op'], data: Partial<FieldCommand> = {}) =>
    room.onMessage(pl, { t: 'field', op, id: plot.id, version: view?.version ?? 0, ...data });
  const rig = () => w.vehicles.get(p.vehicle)!;
  const line = pass(plot);
  const move = (metres: number) => {
    Object.assign(rig().body, { x: line.x + line.dx * metres, y: line.y + line.dy * metres });
    room.cultivation.update();
  };
  const finish = () => {
    const v = rig();
    v.ctl.throttle = 1;
    for (let i = 0; i < 1800 && view?.job; i++) {
      stepVehicle(v.body, v.spec, v.ctl, 1 / 30, w.statics, true);
      room.cultivation.update();
    }
    assert(!view?.job, v.spec.id + ' stalled at ' + JSON.stringify(view));
    act('return');
    assert(p.vehicle, 'cannot step out while moving');
    v.body.vx = v.body.vy = 0;
    act('return');
    assert(!p.vehicle);
    walk();
  };
  const quit = async () => { await room.leave(pl); await room.persist(); };
  return { room, w, pl, p, plot, other, act, rig, move, finish, quit, walk, view: () => view };
}

let g = enter();
g.pl.cash = 500; g.pl.bank = 0;
g.w.gameMinutes = 1400;
g.act('drive', { task: 'harvest' });
assert(!g.p.vehicle);
g.act('drive', { task: 'plow' });
assert.equal(g.rig()?.spec.id, 'field_plow');
g.act('hire', { task: 'plow' });
g.act('toggle');
assert.equal(g.rig().spec.id, 'farm_tractor');
g.move(.25); g.move(.5);
assert.equal(g.room.cultivation.save()[0].job!.metres, 0);
g.move(0); g.act('toggle');
g.move(.25); g.move(.5); g.move(.75); g.move(1);
g.move(.5); g.move(1);
assert.equal(g.room.cultivation.save()[0].job!.metres, 1);
await g.quit();
assert.equal(loadRoom('AGRO')?.cultivation?.[0].job?.metres, 1);
g = enter();
g.act('resume');
g.finish();
assert.equal(g.pl.cash, 500 - cost('plow', 'drive'));
g.act('hire', { task: 'sow' });
const money = g.pl.cash;
assert.equal(money, 500 - cost('plow', 'drive') - cost('sow', 'hire'));
g.act('sow');
g.act('drive', { task: 'sow' });
g.act('hire', { task: 'sow' });
assert(!g.p.vehicle);
assert.equal(g.pl.cash, money);
assert.equal(g.room.cultivation.save()[0].sown, undefined);
await g.quit();
g = enter();
g.w.gameDay++;
g.w.gameMinutes = 20;
g.w.time += 5;
g.room.cultivation.update();
assert.equal(g.room.cultivation.save()[0].sown, 1400 + WORK_MINUTES);
assert.equal(g.view()?.minutes, 465);
g.act('drive', { task: 'treat' });
assert.equal(g.rig().spec.id, 'field_treat');
g.finish();
g.w.gameMinutes = 500;
g.w.time += 4;
g.room.cultivation.update();
g.act('drive', { task: 'harvest' });
assert.equal(g.rig().spec.id, 'field_harvest');
g.finish();
assert.equal(g.view()?.stage, 'harvested');
const before = g.pl.cash, bushels = g.view()!.bushels;
g.act('load');
assert.equal(g.rig().spec.id, 'field_grain');
g.act('sell');
g.act('deliver', { buyer: g.other.id });
assert.equal(g.pl.cash, before);
await g.quit();
g = enter();
assert.equal(g.view()?.stage, 'harvested');
g.act('load');
const price = bid(g.other, g.w.gameDay, true);
assert.notEqual(price, bid(g.other, g.w.gameDay + 1, true));
Object.assign(g.rig().body, g.other.buyer);
g.act('deliver', { buyer: g.other.id, price: price + 1 });
assert.equal(g.pl.cash, before);
g.act('deliver', { buyer: g.other.id, price });
g.act('deliver', { buyer: g.other.id, price });
assert.equal(g.pl.cash, before + price * bushels);
assert.equal(g.view()?.stage, 'idle');
assert(!g.p.vehicle);
await g.quit();
assert.deepEqual(loadRoom('AGRO')?.cultivation?.[0].sale, { buyer: g.other.id, price, hauled: true });

// A new lease on the sold strip must clear the previous crop and sale.
g = enter();
g.act('hire', { task: 'plow' });
g.act('plow');
assert(!g.room.cultivation.save()[0].sale);
g.w.gameMinutes += WORK_MINUTES;
g.w.time += 4;
g.room.cultivation.update();
g.act('drive', { task: 'sow' });
assert.equal(g.rig().spec.id, 'field_sow');
g.finish();
assert.equal(g.view()?.stage, 'sown');
g.w.gameMinutes += 480;
g.w.time += 4;
g.room.cultivation.update();
g.act('hire', { task: 'harvest' });
g.act('harvest');
assert.equal(g.room.cultivation.save()[0].yield, undefined);
g.w.gameMinutes += WORK_MINUTES;
g.w.time += 4;
g.room.cultivation.update();
assert.equal(g.view()?.stage, 'harvested');
assert.equal(g.room.cultivation.save()[0].yield, g.plot.bushels);
await g.quit();

// All available fields due at the same moment, with no players online.
const all = plots(g.w.city);
let completions = 0;
const work = new Cultivation(g.w, all.map((p, i) => ({
  id: p.id, owner: 'worker' + i, version: 1, plowed: 100, job: { task: 'sow', due: 1445, metres: 0 },
})), () => completions++);
g.w.gameDay += 90;
work.update();
for (let i = 0; i < 3600; i++) { g.w.time += 1 / 30; work.update(); }
assert.equal(completions, all.length);
assert(work.save().every(r => r.ready === 1925 && r.version === 2));
console.log('Farm pass, disconnect, seasonal reservations, truck, bids and one payout passed across', all.length, 'plots');
