// Screen every listing in the same Bayhaven market as the Phase 5 camera audit.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { SellowListing } from '../src/shared/protocol';
import { listingView } from '../src/client/render/listingPhotos';

process.env.GRIDLOCK_DATA = 'data-smoke/sellow-frontage';
const { Room } = await import('../src/server/room');
const room = new Room('VIEW', 1337, 'free'), city = room.world.city;
let list: SellowListing[] = [];
const player = room.join('Visitor', { send(data: string) {
  const msg = JSON.parse(data);
  if (msg.t === 'sellow') list = msg.list;
}, close() {} });
room.stop();
if (typeof player === 'string') throw Error(player);
room.onMessage(player, { t: 'sellow', op: 'list' });
assert.equal(list.length, 280);
const boxes = city.buildings.map(({ lot, rect: r, h }) => ({
  lot, box: new THREE.Box3(new THREE.Vector3(r.x0, 0, r.y0), new THREE.Vector3(r.x1, h, r.y1)),
}));
const hit = new THREE.Vector3();
for (const l of list) {
  const { cam, cx, cy } = listingView(city, l);
  const origin = cam.position, ray = new THREE.Ray(origin, cam.getWorldDirection(new THREE.Vector3()));
  const lot = city.lots[l.lot], gate = city.grounds?.find(g => g.lot === l.lot)?.gate;
  const r = lot.building?.rect ?? lot.rect;
  if (gate) assert.deepEqual([cx, cy], [gate.x, gate.y]);
  else if (l.name.startsWith('Departures Bar')) assert.deepEqual([cx, cy], [lot.door!.x, lot.door!.y]);
  else assert.deepEqual([cx, cy], [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2], l.key);
  const distance = Math.hypot(cx - origin.x, cy - origin.z);
  if (gate) assert(distance < 20, 'gate fills the photo');
  let onTarget = false;
  for (const { lot: id, box } of boxes) {
    if (id === l.lot) {
      if (ray.intersectsBox(box)) onTarget = true;
      continue;
    }
    assert(!box.containsPoint(origin), l.key + ' starts inside lot ' + id);
    if (ray.intersectBox(box, hit))
      assert(Math.hypot(hit.x - origin.x, hit.z - origin.z) >= distance, l.key + ' blocked by lot ' + id);
  }
  if (lot.building) assert(onTarget, l.key + ' misses its building');
}
const zoo = list.find(l => l.key.startsWith('zoo:'))!;
const before = listingView(city, zoo);
player.bank = zoo.price + 10;
room.onMessage(player, { t: 'sellow', op: 'buy', key: zoo.key });
const bought = list.find(l => l.key === zoo.key)!;
assert(bought.mine);
assert.deepEqual([bought.lot, bought.x, bought.y], [zoo.lot, zoo.x, zoo.y]);
const after = listingView(city, bought);
assert(before.cam.position.equals(after.cam.position) && before.cam.quaternion.equals(after.cam.quaternion));
console.log('PASS', list.length, 'listing sightlines, exact lots, gate framing and purchase continuity');
