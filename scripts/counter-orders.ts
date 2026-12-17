import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { C2S, S2C } from '../src/shared/protocol';
import type { OrderCounter } from '../src/shared/delivery';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-counter-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { RULES, PROPERTIES, ITEMS, itemIndex } = await import('../src/shared/packs');
const { deliveryStop, orderHomes } = await import('../src/server/game/systems/roverHomes');
const { orderComing, runOrders, cancelOrder } = await import('../src/server/game/systems/roverOrders');
const { carried, newGear, newU, placeIn, stowItem, everything, isBought } = await import('../src/server/game/items/gear');
const { deliveryCounter } = await import('../src/server/game/items/shop');
const { deliveryProduct } = await import('../src/shared/delivery');
const { HOME_HANDOFF_SECONDS } = await import('../src/shared/protocol');
const room = new Room('TILL', RULES.citySeed);
room.stop();
const messages: S2C[] = [];
const conn = { send: (s: string) => messages.push(JSON.parse(s)), close() {} };
const pl = room.join('Customer', conn);
room.stop();
if (typeof pl === 'string') throw Error(pl);
const w = room.world, market = room.housing!, me = w.peds.get(pl.pid)!;
const diner = w.city.properties.find(p => PROPERTIES[p.spec].id === 'diner' && p.counter)!;
const gas = w.city.services.find(p => p.verb === 'gas' && p.counter)!;
const counter = { place: diner.id, property: true };
const kiosk = { place: gas.id, property: false };
const go = (point: { x: number; y: number }) => { me.body.x = point.x; me.body.y = point.y; };
const total = () => pl.cash + pl.bank;
const count = () => [...everything(pl.gear)].reduce((n, { t }) =>
  !('h' in t) && ITEMS[t.i].id === 'burger' && isBought(t) ? n + t.n : n, 0);
const send = (msg: C2S) => room.onMessage(pl, msg);
const order = (home?: string, origin: OrderCounter | undefined = counter, item = 'burger') =>
  send({ t: 'order', item, home, counter: origin });
const reject = (fn: () => void, why: RegExp) => {
  const before = total(), start = messages.length, robot = orderComing(w, pl);
  fn();
  const error = messages.slice(start).find(m => m.t === 'orderError');
  assert.ok(error?.t === 'orderError', 'expected rejection ' + why);
  assert.match(error.reason, why);
  assert.equal(total(), before);
  assert.equal(orderComing(w, pl), robot);
};
pl.cash = 5; pl.bank = 100_000_000;
w.gameMinutes = 720;
let checked = 0;
for (const property of [true, false]) {
  for (const place of property ? w.city.properties : w.city.services) {
    if (property ? !['diner', 'corner_store'].includes(PROPERTIES[place.spec].id) : place.verb !== 'gas') continue;
    if (!property) assert.ok(place.counter, place.name);
    go(place.counter ?? place);
    const result = deliveryCounter(w, pl, { property, place: place.id });
    if (place.counter) {
      assert.notEqual(typeof result, 'string', place.name);
      checked++;
    } else assert.equal(typeof result, 'string', 'no counter at a bare forecourt');
  }
}
console.log('PASS validated', checked, 'Bayhaven counters');
go(diner.counter!);
reject(() => order(), /home/i);
reject(() => order('h1234'), /unavailable/i);
reject(() => order('h1', { property: true, place: -1 }), /invalid/i);
reject(() => order('h1', null as never), /invalid/i);
for (const h of market.homes().filter(h => h.forSale).slice(0, 8)) assert.equal(market.buy(pl, h.id), null);
const stops = orderHomes(w, pl, market).flatMap(a => deliveryStop(w, pl, market, a.id) ?? []);
assert.ok(stops.length >= 2);
const home = stops[1];
reject(() => order(home.id, counter, 'bandages'), /not available/i);
reject(() => order(home.id, counter, 'invalid'), /not available/i);
me.body.x += 5;
reject(() => order(home.id), /counter|far/i);
go(diner.counter!);
w.gameMinutes = 0;
reject(() => order(home.id), /closed/i);
w.gameMinutes = 720;
pl.bank = 11;
reject(() => order(home.id), /money/i);
pl.bank = 500;
console.log('PASS residence, counter identity, location, stock, hours and funds');

// The 5×4 starter grid now has space. Fill it explicitly for the waiting
// and refund cases, then restore the customer's gear for a successful order.
const starter = pl.gear;
pl.gear = newGear();
for (const grid of carried(pl.gear)) {
  while (placeIn([grid], { i: itemIndex('candy'), n: 1, u: newU() })) {}
}
const before = total(), price = deliveryProduct('burger')!.total;
assert.equal(price, 17);
const arrive = () => {
  const robot = orderComing(w, pl);
  assert.ok(robot);
  robot.x = home.x; robot.y = home.y;
  runOrders(w);
};
const phone = () => send({ t: 'order', item: 'burger', home: home.id });
order(home.id);
assert.equal(pl.cash, 0);
assert.equal(total(), before - price);
assert.equal(count(), 0);
reject(phone, /already/i);
w.gameMinutes = 0;
arrive();
assert.ok(messages.some(m => m.t === 'orderOut' && m.waiting && m.destination === home.label));
go(home);
runOrders(w);
assert.ok(orderComing(w, pl), 'full pockets keep the order waiting');
w.time += HOME_HANDOFF_SECONDS;
runOrders(w);
cancelOrder(w, pl);
assert.equal(total(), before);
assert.equal(count(), 0);
assert.equal(orderComing(w, pl), null);
console.log('PASS counter first, phone duplicate, shop closes in transit, full inventory and one refund');

w.gameMinutes = 720;
go(diner.counter!);
phone();
reject(() => order(home.id), /already/i);
assert.equal(total(), before - price);
cancelOrder(w, pl);
assert.equal(total(), before);
const gate = w.city.interiors.length + 1;
w.statics['addBox']({ x0: home.x - 0.4, y0: home.y - 0.4, x1: home.x + 0.4, y1: home.y + 0.4, h: 2, gate });
reject(() => order(home.id), /blocked/i);
w.statics.openGates.add(gate);
order(home.id);
w.statics.openGates.delete(gate);
arrive();
assert.equal(orderComing(w, pl), null);
assert.equal(total(), before);
w.statics.openGates.add(gate);
console.log('PASS phone first, counter duplicate, blocked checkout and mid-route barrier');

go(gas.counter!);
reject(() => order(home.id, kiosk), /not available/i);
order(stops[0].id, kiosk, 'coffee');
assert.equal(total(), before - deliveryProduct('coffee')!.total);
market.transfer(Number(stops[0].id.slice(1)), 'guest:NewOwner', 1);
assert.equal(orderComing(w, pl), null);
assert.equal(total(), before);
console.log('PASS service counter, move-out and one refund');

go(diner.counter!);
pl.gear = starter;
stowItem(carried(pl.gear), itemIndex('daypack'), 1, { gear: pl.gear });
order(home.id);
w.gameMinutes = 0;
arrive();
go(home);
runOrders(w); runOrders(w);
assert.equal(count(), 1);
assert.equal(total(), before - price);
assert.equal(orderComing(w, pl), null);
assert.ok(messages.some(m => m.t === 'orderOut' && !m.robot));
console.log('PASS one purchased parcel after closing time');

w.gameMinutes = 720;
go(diner.counter!);
order(home.id);
assert.equal(total(), before - 2 * price);
await room.leave(pl);
await room.persist();
const again = new Room('TILL', RULES.citySeed);
again.stop();
const back = again.join('Customer', conn);
again.stop();
if (typeof back === 'string') throw Error(back);
assert.equal(back.cash + back.bank, before - price);
assert.equal(orderComing(again.world, back), null);
console.log('PASS disconnect and reload preserve one refund and no in-flight order');
