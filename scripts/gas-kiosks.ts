import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-kiosk-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { RULES, SERVICES, ITEMS, itemIndex } = await import('../src/shared/packs');
const { MAX_STACK } = await import('../src/shared/gearGrid');
const { carried, stowItem, everything, isBought } = await import('../src/server/game/items/gear');
const { stepFoot } = await import('../src/shared/sim/physics');
const { atmsOf } = await import('../src/shared/world/atms');
const { interiorsOf } = await import('../src/shared/world/interiors');
const { generateCity } = await import('../src/shared/world/city');
const { gasLayout } = await import('../src/shared/world/gas');
const { Mode } = await import('../src/shared/protocol');
const { VERBS } = await import('../src/shared/verbs');

assert.deepEqual(interiorsOf({ seed: 1, services: [], properties: [], lots: [], buildings: [] }), []);
assert.ok(VERBS.gas.automatic);
const fronts = new Set<number>();
let checked = 0;
for (const [index, seed] of [RULES.citySeed, 606, 5, 9].entries()) {
  const room = new Room('GAS' + index, seed);
  room.stop();
  const pl = room.join('Walker', { send() {}, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const w = room.world, city = w.city, me = w.peds.get(pl.pid)!, body = me.body;
  const atms = atmsOf(city), stations = city.services.filter(s => s.verb === 'gas');
  assert.equal(stations.length, 6);
  if (!index) {
    const noGas = { ...city, seed, services: city.services.filter(s => s.verb !== 'gas') };
    const otherRooms = interiorsOf(noGas);
    assert.ok(otherRooms.length && !otherRooms.some(i => i.place.verb === 'gas'));
    // Compare the two kiosk-era layouts before garage courts appended rooms.
    const legacy = generateCity(seed, { compactKiosks: false, garageBlock: false, swiftboxFloor: false, annexes: false });
    const kiosks = generateCity(seed, { garageBlock: false, swiftboxFloor: false, annexes: false });
    assert.equal(kiosks.interiors.length, legacy.interiors.length + 1);
    assert.equal(city.interiors[legacy.interiors.length].layout, 'kiosk');
    assert.ok(legacy.interiors.every((i, n) => i.building === city.interiors[n].building &&
      i.place.lot === city.interiors[n].place.lot && i.layout === city.interiors[n].layout));
    assert.deepEqual(atms, atmsOf(legacy));
    assert.deepEqual(stations.map(s => s.pad), legacy.services.filter(s => s.verb === 'gas').map(s => s.pad));
  }
  const coffee = itemIndex('coffee'), price = ITEMS[coffee].price!;
  const count = () => [...everything(pl.gear)].reduce((n, { t }) =>
    !('h' in t) && t.i === coffee && isBought(t) ? n + t.n : n, 0);
  stowItem(carried(pl.gear), itemIndex('daypack'), 1, { gear: pl.gear });
  for (const s of stations) {
    const pad = s.pad!, counter = s.counter!, lot = city.lots[s.lot], spec = SERVICES[s.spec];
    assert.ok(counter && pad, s.name);
    assert.equal(city.interiors.filter(i => i.place === s && i.layout === 'kiosk').length, 1);
    assert.equal(spec.counterHours, 'continuous');
    fronts.add(lot.front);
    const { pumps, islands, dir: [dx, dy] } = gasLayout(lot);
    assert.equal(pumps.length, 4);
    assert.equal(islands.length, 2);
    const walk = (to: { x: number; y: number }, label: string) => {
      for (let tick = 0; tick < 450; tick++) {
        const x = to.x - body.x, y = to.y - body.y, d = Math.hypot(x, y);
        if (d < 0.2) return;
        stepFoot(body, { mx: x / d, my: y / d, throttle: 0, steer: 0, handbrake: false, sprint: false,
          aimAngle: null } as never, 4, 1 / 30, w.statics, false);
      }
      assert.fail(seed + ' ' + s.name + ' blocked at ' + label + ' ' + [body.x, body.y, to.x, to.y]);
    };
    const rejected = (why: RegExp, item = 'coffee') => {
      const before = [pl.cash, pl.bank, count()];
      assert.match(room.items.buy(pl, 'item', item, s.id)!, why);
      assert.deepEqual([pl.cash, pl.bank, count()], before);
    };
    body.x = pad.x; body.y = pad.y;
    pl.cash = 100; pl.bank = 20;
    w.gameMinutes = checked % 2 ? 720 : 0;
    rejected(/too far|counter/i);
    walk(s, 'door');
    rejected(/counter/i);
    const inside = { x: s.x - dx * 2.7, y: s.y - dy * 2.7 };
    walk(inside, 'entrance');
    walk(counter, 'counter');
    pl.mode = Mode.Driver;
    rejected(/counter/i);
    pl.mode = Mode.Foot;
    rejected(/not sold/i, 'medkit');
    if (!checked) {
      try {
        Object.assign(spec, { counterHours: 'day' });
        rejected(/closed/i);
      } finally { Object.assign(spec, { counterHours: 'continuous' }); }
    }
    pl.cash = pl.bank = 0;
    rejected(/money/i);
    pl.cash = 1; pl.bank = 20;
    const before = count();
    room.onMessage(pl, { t: 'buy', kind: 'item', id: 'coffee', place: s.id });
    assert.deepEqual([pl.cash, pl.bank, count()], [0, 21 - price, before + 1], s.name);
    if (s === stations.at(-1)) {
      stowItem(carried(pl.gear), coffee, MAX_STACK * 1000, { gear: pl.gear, bought: true });
      rejected(/no room/i);
    }
    walk(inside, 'return aisle');
    walk(s, 'exit');
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x - s.x, p.y - s.y);
    const atm = atms.reduce((a, b) => distance(a) < distance(b) ? a : b);
    const corner = { x: dx ? s.x : atm.x, y: dy ? s.y : atm.y };
    walk(corner, 'corner');
    walk(atm, 'ATM');
    rejected(/counter/i);
    assert.equal(room.econ.buy(pl, 'withdraw', '1', -1 - atm.id), null);
    walk(corner, 'front');
    walk(s, 'forecourt');
    walk(pad, 'car');
    checked++;
  }
}
assert.equal(fronts.size, 4);
console.log('PASS', checked, 'station round trips, counter purchases and ATM withdrawals across all four orientations');
