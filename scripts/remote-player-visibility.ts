// Bayhaven's westbound sight line. Each observer consumes its own real delta stream.
import assert from 'node:assert/strict';
import { EntityStore } from '../src/client/net/entities';
import { Waypoint } from '../src/client/game/waypoint';
import { roomAt } from '../src/server/game/ai/doors';
import { seatPed, spawnVehicle, unseatPed } from '../src/server/game/factory';
import { buildSnapshot, playerList, SnapshotRows } from '../src/server/game/systems/snapshot';
import { seenFrom } from '../src/server/game/systems/sightLines';
import { vehicleIndex } from '../src/shared/packs';
import { PF } from '../src/shared/protocol';
import { LEVEL_BAND } from '../src/shared/world/levels';

process.env.GRIDLOCK_DATA = 'data-smoke/remote-player-visibility';
const { Room } = await import('../src/server/room');
const room = new Room('VIEW', 1337, 'free'), w = room.world;
function join(name: string) {
  const p = room.join(name, { send() {}, close() {} });
  room.stop();
  if (typeof p === 'string') throw new Error(p);
  return p;
}
const origin = { x: 900, y: 781 };
const observers = Array.from({ length: 5 }, (_, i) => {
  const player = join('Observer' + i);
  const body = w.peds.get(player.pid)!.body;
  Object.assign(body, origin);
  return { player, body, store: new EntityStore() };
});
let target = join('Walker'), ped = w.peds.get(target.pid)!;
const here = (d: number) => Object.assign(ped.body, { x: origin.x - d, y: origin.y });
const marker = () => playerList(w).find(p => p.id === target.id)!;
function check(expected: boolean[], label: string) {
  w.rebuildHashes();
  const shared = new SnapshotRows();
  w.time += 1 / 15;
  observers.forEach(({ player, store }, i) => {
    const before = store.all.get(ped.id);
    const packet = buildSnapshot(w, player, shared);
    assert(packet.t === 's');
    store.ingest(packet.st, packet.e, packet.k, packet.names, packet.oc);
    const after = store.all.get(ped.id);
    assert.equal(!!after, expected[i], label + ' observer ' + i);
    if (!after) return;
    assert(after.data[6] & PF.player);
    if (before) assert.equal(after, before, 'retain the same actor');
    else assert(packet.e.some(r => r[0] === ped.id), 'new actor starts with a complete row');
  });
}
const all = observers.map(() => true), none = observers.map(() => false);
const wp = new Waypoint(w.city);
here(250);
assert(wp.follow(marker(), marker(), origin));
for (const d of [250, 249, 220, 190, 189.9, 190, 220, 249, 250, 249]) {
  here(d);
  assert(seenFrom(w, origin, ped.body.x, ped.body.y));
  check(d < 250 ? all : none, 'clear street at ' + d);
  wp.track(marker());
  assert.equal(wp.point?.x, origin.x - d);
  assert.equal(marker().name, 'Walker');
}
check(all, 'unchanged delta');
assert(observers.every(o => o.store.all.get(ped.id)!.samples.length > 1));

here(220);
const blocked = w.city.segs.map(s => ({ x: (s.x0 + s.x1) / 2, y: (s.y0 + s.y1) / 2 })).find(p => {
  const d = Math.hypot(p.x - ped.body.x, p.y - ped.body.y);
  return d > 190 && d < 250 && !roomAt(w, p.x, p.y) && !seenFrom(w, p, ped.body.x, ped.body.y);
});
assert(blocked);
Object.assign(observers[1].body, blocked);
observers[2].body.x += LEVEL_BAND;
check([true, false, false, true, true], 'shared rows respect each observer after occlusion');
check([true, false, false, true, true], 'still blocked');
for (const o of observers) Object.assign(o.body, origin);
check(all, 'clear again');
ped.body.x += LEVEL_BAND;
check(none, 'target on an upper floor');
const inside = w.city.interiors.map(({ room: r }) => ({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2 }))
  .find(p => Math.abs(Math.hypot(p.x - origin.x, p.y - origin.y) - 220) < 29);
assert(inside);
Object.assign(ped.body, inside);
check(none, 'ground-floor interior');
here(220);
check(all, 'return to street');

const car = spawnVehicle(w, vehicleIndex('sedan'), ped.body.x, ped.body.y, Math.PI);
seatPed(w, ped, car, 0);
check(none, 'no duplicate pedestrian in car');
assert.equal(marker().vid, car.id);
car.body.x -= 5;
wp.track(marker());
assert.equal(wp.point?.x, car.body.x);
check(none, 'map follow while riding');
for (const o of observers) assert.equal(o.store.all.get(car.id)?.occ?.[0], ped.id);
unseatPed(w, ped, false);
here(220);
check(all, 'exit car');
assert.equal(marker().vid, 0);
for (const o of observers) assert(!o.store.all.get(car.id)?.occ?.includes(ped.id));
const oldId = ped.id;
await room.leave(target);
check(none, 'disconnect');
assert(!marker());
assert.equal(wp.track(null), null, 'short disconnect keeps the last location');
target = join('Walker');
ped = w.peds.get(target.pid)!;
assert.notEqual(ped.id, oldId);
here(220);
check(all, 'late rejoin');
assert(observers.every(o => !o.store.all.has(oldId)));
assert.equal(marker().pid, ped.id);
assert(wp.follow(marker(), marker(), origin));
assert.equal(wp.following?.id, target.id);

// A late observer must receive a full row even if the other four reuse theirs.
await room.leave(observers[4].player);
const late = join('Observer4'), body = w.peds.get(late.pid)!.body;
Object.assign(body, origin);
observers[4] = { player: late, body, store: new EntityStore() };
check(all, 'observer reconnect');
console.log('Five observers passed approach, retreat, occlusion, floors, map tracking, seats and rejoin');
