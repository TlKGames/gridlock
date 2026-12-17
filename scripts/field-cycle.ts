import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { bid, fieldAt, plots, type FieldCommand, type FieldView } from '../src/shared/cultivation';
import { newBody } from '../src/shared/sim/physics';
import { dateOf } from '../src/shared/calendar';
import { loadRoom } from './saveStore';

function open(code: string) {
  const room = new Room(code, 1337, undefined, 8, 1), w = room.world;
  let views: FieldView[] = [];
  const pl = room.join('Farmer', { send(s) {
    const m = JSON.parse(s);
    if (m.t === 'fields') views = m.fields;
  }, close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const [plot, other] = plots(w.city);
  const move = (point: { x: number; y: number }) => Object.assign(w.peds.get(pl.pid)!.body, newBody(point.x, point.y));
  move(plot.center);
  const view = () => views.find(v => v.id === plot.id);
  const act = (op: FieldCommand['op'], version = view()?.version ?? 0, id = plot.id) =>
    room.onMessage(pl, { t: 'field', op, version, id });
  return { room, w, pl, plot, other, move, act, view };
}

async function cycle(code: string, reload: boolean) {
  let g = open(code);
  const stage = async (expected: FieldView['stage']) => {
    assert.equal(g.view()?.stage, expected);
    if (!reload) return;
    const before = g.view(), money = g.pl.cash + g.pl.bank;
    await g.room.leave(g.pl);
    await g.room.persist();
    assert.deepEqual(loadRoom(code)?.cultivation, g.room.cultivation.save());
    g = open(code);
    assert.deepEqual(g.view(), before);
    assert.equal(g.pl.cash + g.pl.bank, money);
  };
  assert(g.other);
  for (const plot of plots(g.w.city)) {
    for (const point of [plot.center, plot.buyer]) {
      assert(!g.w.statics.resolveCircle({ ...point }, .4, 0, false), plot.id + ' blocked');
      assert(!g.w.map.isWater(point.x, point.y));
      const site = fieldAt(g.w.city, point.x, point.y);
      assert.equal(site?.plot, plot);
      assert.equal(site.buyer, point === plot.buyer);
    }
  }
  g.w.gameMinutes = 1380;
  assert.equal(dateOf(g.w.calendarDay, 0, g.w.calendar).season, 'summer');
  g.pl.cash = g.pl.bank = 0;
  g.act('plow');
  assert.equal(g.view(), undefined);
  g.pl.cash = 20; g.pl.bank = 80;
  g.act('plow', 0, 'decorative');
  g.act('plow');
  g.act('plow', 0);
  assert.equal(g.pl.cash + g.pl.bank, 70);
  g.move(g.other.center);
  g.act('plow', 0, g.other.id);
  assert.equal(g.room.cultivation.save().length, 1);
  g.move(g.plot.center);
  await stage('plowed');
  const rival = g.room.join('Rival', { send() {}, close() {} });
  g.room.stop();
  if (typeof rival === 'string') throw Error(rival);
  Object.assign(g.w.peds.get(rival.pid)!.body, newBody(g.plot.center.x, g.plot.center.y));
  rival.cash = 500;
  g.room.onMessage(rival, { t: 'field', op: 'sow', version: 1, id: g.plot.id });
  assert.equal(rival.cash, 500);
  await g.room.leave(rival);
  g.act('sow');
  g.act('sow', 1);
  await stage('sown');
  assert.equal(g.view()?.minutes, 420); // 60 summer minutes, then 360 autumn minutes
  g.act('treat');
  g.act('treat');
  g.act('harvest');
  assert.equal(g.pl.cash + g.pl.bank, 35);
  await stage('treated');
  g.w.gameDay++;
  g.w.gameMinutes = 359;
  g.act('harvest');
  assert.equal(g.room.cultivation.save()[0].harvested, undefined);
  g.w.gameMinutes = 360;
  g.room.cultivation.update();
  await stage('ready');
  g.act('harvest');
  g.act('harvest', 3);
  g.act('harvest');
  const bushels = Math.round(g.plot.bushels * 1.25);
  assert.equal(g.view()?.bushels, bushels);
  await stage('harvested');
  g.act('sell');
  g.move(g.other.buyer);
  g.act('sell');
  assert.equal(g.pl.cash + g.pl.bank, 35);
  g.move(g.plot.buyer);
  g.act('sell');
  g.act('sell', 4);
  await stage('idle');
  g.move(g.plot.buyer);
  g.act('sell', 4);
  g.act('sell');
  assert.equal(g.pl.cash + g.pl.bank, 35 + bid(g.plot, g.w.gameDay, false) * bushels);
  const records = g.room.cultivation.save();
  assert.equal(records[0].version, 5);
  g.move(g.plot.center);
  g.act('plow', 0);
  assert.equal(g.view()?.stage, 'idle');
  g.act('plow');
  g.room.cultivation.reset(g.pl.ownerKey);
  assert.equal(g.view()?.stage, 'idle');
  await g.room.leave(g.pl);
  return records;
}
assert.deepEqual(await cycle('LIVE', false), await cycle('FARM', true));
console.log('Field cycle, seasonal growth, save parity, exclusive lease and single payment passed');
