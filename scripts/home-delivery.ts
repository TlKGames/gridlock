import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-home-delivery-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { RULES, SERVICES, ITEMS, itemIndex } = await import('../src/shared/packs');
const { deliveryStop, orderHomes } = await import('../src/server/game/systems/roverHomes');
const { orderComing, runOrders, cancelOrder } = await import('../src/server/game/systems/roverOrders');
const { carried, stowItem, everything, isBought } = await import('../src/server/game/items/gear');
const room = new Room('DOOR', RULES.citySeed);
room.stop();
const messages: string[] = [];
const pl = room.join('Buyer', { send: m => messages.push(m), close: () => {} });
room.stop();
if (typeof pl === 'string') throw Error(pl);
const w = room.world, market = room.housing!, me = w.peds.get(pl.pid)!;
pl.bank = 500_000_000;
const shop = SERVICES.find(s => s.rovers?.shop)!.rovers!.shop!;
const item = shop.items[0], price = ITEMS[itemIndex(item)].price! + shop.fee;
const count = () => [...everything(pl.gear)].filter(({ t }) => !('h' in t) && ITEMS[t.i].id === item && isBought(t)).length;
const order = (home: string) => room.onMessage(pl, { t: 'order', item, home });
order('h1');
assert.equal(orderComing(w, pl), null);
assert.equal(pl.bank, 500_000_000);
for (const h of market.homes().filter(h => h.forSale).slice(0, 10)) assert.equal(market.buy(pl, h.id), null);
const options = orderHomes(w, pl, market);
room.onMessage(pl, { t: 'orderHomes' });
const response = messages.map(m => JSON.parse(m)).find(m => m.t === 'orderHomes');
assert.deepEqual(response.homes, options);
const stops = options.flatMap(a => deliveryStop(w, pl, market, a.id) ?? []);
console.log('reachable', stops.length, options.length);
assert.ok(stops.length >= 2);
const home = stops[1];
stowItem(carried(pl.gear), itemIndex('daypack'), 1, { gear: pl.gear });
const money = () => pl.cash + pl.bank;
const initial = money();
order(home.id);
assert.ok(orderComing(w, pl));
assert.equal(money(), initial - price);
const tick = () => { pl.queue.push([0, 0, 0, 0, 0, me.aim, 0, -1]); room.tick(); };
const distance = () => {
  const b = orderComing(w, pl)!;
  return Math.hypot(b.x - home.x, b.y - home.y);
};
assert.ok(Math.hypot(me.body.x - home.x, me.body.y - home.y) > 500);
const away = { x: me.body.x, y: me.body.y };
me.body.x += 30;
runOrders(w);
Object.assign(me.body, away);
let seconds = 0;
while (seconds < 200 && orderComing(w, pl) && distance() >= 2.2) {
  for (let i = 0; i < 30; i++) tick();
  seconds++;
}
assert.ok(orderComing(w, pl) && distance() < 2.2);
runOrders(w);
assert.ok(messages.some(m => m.includes('"waiting":true')));
assert.equal(count(), 0);
Object.assign(me.body, { x: home.x, y: home.y });
runOrders(w);
assert.equal(count(), 1);
assert.equal(orderComing(w, pl), null);
console.log('PASS autonomous doorstep arrival and handoff', seconds);
const balance = money();
const resetRobot = () => {
  const b = orderComing(w, pl);
  assert.ok(b);
  b.x = home.x; b.y = home.y;
};
const noOrder = (amount: number) => {
  runOrders(w); cancelOrder(w, pl);
  assert.equal(money(), amount);
  assert.equal(count(), 1);
  assert.equal(orderComing(w, pl), null);
};
Object.assign(me.body, away);
order(home.id);
order(stops[0].id);
assert.equal(money(), balance - price);
resetRobot();
runOrders(w);
w.time += 89;
runOrders(w);
assert.ok(orderComing(w, pl));
w.time += 1;
runOrders(w);
assert.equal(orderComing(w, pl), null);
noOrder(balance);
console.log('PASS one order, timeout at 90 seconds and exactly one full refund');

// Even an arrival near the route deadline gets the entire pickup window.
order(home.id);
w.time += 595;
resetRobot();
Object.assign(me.body, { x: home.x, y: home.y });
const bag = pl.gear.slots.backpack;
delete pl.gear.slots.backpack;
runOrders(w);
assert.ok(orderComing(w, pl));
w.time += 89;
runOrders(w);
assert.ok(orderComing(w, pl));
w.time += 1;
runOrders(w);
assert.equal(orderComing(w, pl), null);
pl.gear.slots.backpack = bag;
Object.assign(me.body, away);
noOrder(balance);
console.log('PASS late arrival, full pockets and one refund');

// A movable collision gate across the path, using the same open/closed state as a vault gate.
const x = (home.x + home.curb.x) / 2, y = (home.y + home.curb.y) / 2;
const gate = w.city.interiors.length + 1;
w.statics['addBox']({ x0: x - 0.6, y0: y - 0.6, x1: x + 0.6, y1: y + 0.6, h: 2, gate });
order(home.id);
assert.equal(orderComing(w, pl), null);
assert.equal(money(), balance);
w.statics.openGates.add(gate);
order(home.id);
resetRobot();
w.statics.openGates.delete(gate);
runOrders(w);
assert.equal(orderComing(w, pl), null);
noOrder(balance);
w.statics.openGates.add(gate);
console.log('PASS closed gate before dispatch and after payment');
order(home.id);
assert.ok(orderComing(w, pl));
market.transfer(Number(home.id.slice(1)), 'guest:NewOwner', 10000);
assert.equal(orderComing(w, pl), null);
order(home.id);
assert.equal(orderComing(w, pl), null);
noOrder(balance);
console.log('PASS sale cancels immediately, old selection cannot charge or redirect');

const rentals = market.homes().filter(h => h.rent && !h.tenant);
let rented = false;
for (const h of rentals) {
  assert.equal(room.rentals!.act(pl, 'rent', h.id, h.rent, market.rentQuote(h.id)), null);
  const id = 'h' + h.id;
  if (deliveryStop(w, pl, market, id)) {
    const saved = money();
    order(id);
    assert.ok(orderComing(w, pl));
    assert.equal(room.rentals!.act(pl, 'leave', h.id), null);
    assert.equal(orderComing(w, pl), null);
    noOrder(saved);
    rented = true;
    break;
  }
  room.rentals!.act(pl, 'leave', h.id);
}
assert.ok(rented);
console.log('PASS rental move-out refunds once');
const beforeLeave = money();
order(stops[0].id);
assert.ok(orderComing(w, pl));
cancelOrder(w, pl);
noOrder(beforeLeave);
console.log('PASS repeated disconnect cleanup');

// Legacy homes purchased at the door use a separate ID space from housing listings.
const property = w.city.properties.find(p => p.verb === 'home');
if (property) {
  pl.owned.push(property.id);
  const id = 'p' + property.id;
  assert.ok(orderHomes(w, pl, market).some(a => a.id === id));
  if (deliveryStop(w, pl, market, id)) {
    order(id);
    assert.ok(orderComing(w, pl));
    pl.owned.pop();
    runOrders(w);
    assert.equal(orderComing(w, pl), null);
    noOrder(beforeLeave);
    console.log('PASS property ownership rechecked before delivery');
  }
}
