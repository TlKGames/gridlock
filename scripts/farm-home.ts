// Buy the listed farm on a multi-building lot and check the public coordinates
// against the generated house itself, never against the housing lookup.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { S2C } from '../src/shared/protocol';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-farm-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
try {
  const { World } = await import('../src/server/game/world');
  const { homeDoor, workplaceDoor } = await import('../src/server/game/housing');
  // Pass additional world seeds to repeat the city-wide entrance audit.
  let checked = 0;
  for (const seed of process.argv.slice(2).map(Number)) {
    const w = new World(seed);
    for (const i of w.city.interiors) {
      if (i.layout !== 'home' && i.layout !== 'flats') continue;
      const pin = homeDoor(w, i.place);
      assert(Math.hypot(pin.x - i.place.x, pin.y - i.place.y) <= 3, `seed ${seed}, lot ${i.place.lot}`);
      checked++;
    }
  }
  if (checked) console.log(checked, 'residential pins within 3 m');
  const messages: S2C[] = [];
  const conn = { send: (data: string) => messages.push(JSON.parse(data)), close() {} };
  function open() {
    const room = new Room('FARM', 1341);
    const buyer = room.join('Buyer', conn);
    room.stop();
    if (typeof buyer === 'string') throw Error(buyer);
    return { room, buyer };
  }
  const { room, buyer } = open();
  const house = room.world.city.interiors.find(i => i.place.lot === 30 && i.layout === 'home')!;
  const workshop = room.world.city.interiors.find(i => i.place.lot === house.place.lot && i.layout === 'workshop')!;
  assert.deepEqual(workplaceDoor(room.world, house.place), { x: workshop.place.x, y: workshop.place.y });
  const home = room.housing!.homes().find(h => h.lot === house.place.lot && h.forSale)!;
  const key = 'home:' + home.id;
  room.onMessage(buyer, { t: 'sellow', op: 'list' });
  const listing = messages.filter(m => m.t === 'sellow').at(-1)!.list.find(h => h.key === key)!;
  assert.equal(listing.x, house.place.x);
  assert.equal(listing.y, house.place.y);
  buyer.bank = home.price;
  room.onMessage(buyer, { t: 'sellow', op: 'buy', key });
  const mine = room.housing!.homesOf(buyer.ownerKey).find(h => h.lot === home.lot)!;
  assert(mine);
  await room.persist();
  room.leave(buyer);
  messages.length = 0;
  const { room: again, buyer: back } = open();
  assert.equal(again.housing!.ownerOf(mine.id), back.ownerKey);
  const pins = messages.filter(m => m.t === 'profile').at(-1)!.p.places!;
  assert(pins.some(([x, y, kind]) => kind === 'home' && x === Math.round(house.place.x) && y === Math.round(house.place.y)));
  const ped = again.world.peds.get(back.pid)!;
  const distance = Math.hypot(ped.body.x - house.place.x, ped.body.y - house.place.y);
  assert(distance < 2, 'rejoin by the house');
  const stash = () => again.items.stashes.at(back, ped)?.key;
  assert.equal(stash(), back.ownerKey + '|h' + mine.id);
  for (const i of again.world.city.interiors.filter(i => i.place.lot === home.lot)) {
    const r = i.room;
    ped.body.x = (r.x0 + r.x1) / 2;
    ped.body.y = (r.y0 + r.y1) / 2;
    assert.equal(stash(), i.layout === 'home' ? back.ownerKey + '|h' + mine.id : undefined, i.layout);
  }
  console.log('Listing', home.id, 'owned household', mine.id, 'rejoin distance', distance.toFixed(2));
} finally { rmSync(dir, { recursive: true, force: true }); }
