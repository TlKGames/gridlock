import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { World } from '../src/server/game/world';
import { carried, newGear, stowItem } from '../src/server/game/items/gear';
import { saveGear } from '../src/server/game/items/gearSave';
import { vehicleAccess } from '../src/server/game/vehicleAccess';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { mooredBoats } from '../src/server/game/systems/moorings';
import { placePins } from '../src/client/hud/placePins';
import { itemIndex, RULES, vehicleIndex, VEHICLES, type CharacterSave } from '../src/shared/packs';
import { BTN, Mode } from '../src/shared/protocol';
import { newBody } from '../src/shared/sim/physics';
import { afloat } from '../src/shared/sim/boat';
import { callId, cruise, port, voyagePrompt } from '../src/shared/voyage';
import { character } from './players';
import { loadRoom, saveRoom } from './saveStore';

for (const seed of [1337, 42, 99]) {
  const w = new World(seed), d = port(w.city)!;
  assert(d && w.map.onDock(d.x, d.y));
  assert(!w.statics.resolveCircle({ ...d }, .4));
  assert.equal(placePins(w.city, [], []).filter(p => p.key === 'voyage').length, 1);
  assert(!mooredBoats(w).some(v => Math.hypot(v.x-d.x, v.y-d.y) < 10));
  for (const minutes of [0, 360]) {
    w.gameMinutes = minutes;
    for (let i = 0; i <= 400; i++) {
      const body = { ...newBody(0,0), ...cruise(d, 15 + i / 10, RULES.gameMinutesPerSecond) };
      for (const id of ['bay_liner','bay_freighter']) {
        assert(body.y > 5 && afloat({ ...body, payload: id === 'bay_liner' ? 500 : 3700 }, VEHICLES[vehicleIndex(id)], w.statics), JSON.stringify({seed, minutes, i, body, id}));
      }
    }
  }
}
assert.match(voyagePrompt(1439, false), /12:00 AM/);
const code = 'LOOP';
let room = new Room(code, 1337);
const bag = newGear();
assert(stowItem(carried(bag), itemIndex('crowbar'), 1));
const gear = saveGear(bag);
const card = character('Ari', { cash: 120, bank: 85, gear });
function join(name: string, character?: CharacterSave) {
  const w = room.world, d = port(w.city)!;
  const pl = room.join(name, { send(s) {
    const m = JSON.parse(s);
    if (character && m.t === 'save') Object.assign(character, m.p);
  }, close() {} }, character);
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const p = w.peds.get(pl.pid)!;
  const act = (op: 'board' | 'cancel', id = callId(w.gameDay,w.gameMinutes)) =>
    room.onMessage(pl, { t: 'voyage', id, op });
  const check = (aboard: boolean) => {
    const ship = [...w.vehicles.values()].filter(v => v.voyageDock);
    assert.equal(ship.length, 1);
    assert.equal(vehicleAccess(w, p, ship[0]).ignition, false);
    assert.equal(ship[0].seats.filter(id => id === p.id).length, Number(aboard));
    assert.equal(p.vehicle, aboard ? ship[0].id : 0);
    if (aboard) assert(p.seat > 0);
    if (character) {
      assert.deepEqual(saveGear(pl.gear), gear);
      assert.equal(pl.cash, 120);
      assert.equal(pl.bank, 85);
    }
  };
  return { pl, p, act, check, dock: () => Object.assign(p.body, newBody(d.x, d.y)) };
}
async function restart(legacy = false) {
  const snapshot = room.voyage.save();
  for (const pl of [...room.world.players.values()]) await room.leave(pl);
  await room.persist();
  assert.deepEqual(loadRoom(code)?.voyage, snapshot);
  if (legacy) {
    const previous = loadRoom(code)!;
    const trip = previous.voyage!.active!;
    delete trip.route;
    trip.location.y += 1.2;
    saveRoom(code, previous);
  }
  room = new Room(code, 1337);
  assert.deepEqual(room.voyage.save(), snapshot);
}
function time(minute: number) {
  room.world.gameMinutes = 540 + minute;
  room.voyage.update();
}
time(2);
let a = join('Ari', card), b = join('Bo');
a.act('board');
a.check(false);
a.dock(); b.dock();
a.act('board', 8);
a.check(false);
a.act('board'); a.act('board'); a.check(true);
a.act('cancel'); a.check(false);
a.act('board'); b.act('board');
const frozen = room.voyage.save()!;
assert.equal(frozen.active?.roster.length, 2);
await restart();
a = join('Ari', card); b = join('Bo');
a.check(true); b.check(true);
assert.equal(typeof room.join('Duplicate', { send(){}, close(){} }, card), 'string');
assert(!card.last?.vehicle);
time(15);
a.act('cancel'); a.check(true);
const late = join('Late');
late.dock(); late.act('board'); late.check(false);
time(35);
a.pl.queue.push([1,0,0,0,0,0,BTN.enter,-1]);
room.tick();
a.check(true);
const snap = buildSnapshot(room.world, a.pl);
assert(snap.t === 's' && snap.you.voyage && snap.you.mode === Mode.Passenger);
assert(a.p.body.y < frozen.active!.destination.y - 50);
assert.equal(frozen.active!.roster.length, 2);
await restart(true);
b = join('Bo'); a = join('Ari', card);
a.check(true); b.check(true);
await room.leave(b.pl);
time(55);
a.check(false);
const d = port(room.world.city)!;
assert.equal(a.p.body.x, d.x);
assert.equal(a.p.body.y, d.y);
assert.deepEqual(room.voyage.save()?.ashore, ['guest:bo']);
await restart();
b = join('Bo'); a = join('Ari', card);
a.check(false); b.check(false);
assert.equal(b.p.body.x, d.x);
assert.equal(b.p.body.y, d.y);
assert.equal(room.voyage.save(), undefined);
time(60);
a.dock(); a.act('board'); a.check(true);
for (const name of ['C','D','E','F']) {
  const passenger = join(name);
  passenger.dock(); passenger.act('board'); passenger.check(true);
  await room.leave(passenger.pl);
}
b.dock(); b.act('board'); b.check(false);
time(90);
room.world.map.docks.length = 0;
room.voyage.update();
a.check(false);
assert(!room.world.map.isWater(a.p.body.x, a.p.body.y));
assert(!room.world.statics.resolveCircle({x:a.p.body.x,y:a.p.body.y}, .4));
console.log('Bayhaven Loop passed 4,812 route probes, boarding, cancellation, full roster, offshore and return restarts, missed call, gear and lost dock');
