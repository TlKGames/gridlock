// A duplicate gun's attachments must all fit, or the entire trade/gift is left unchanged.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-attachment-transfers-'));
process.env.GRIDLOCK_DATA = dir;
const { ITEMS, RULES, weaponIndex } = await import('../src/shared/packs');
const { MAX_STACK } = await import('../src/shared/gearGrid');
const { slotFor } = await import('../src/shared/weaponParts');
const { newGear, newU, everything, isGun } = await import('../src/server/game/items/gear');
const { stowThing } = await import('../src/server/game/items/gearGuns');
const { saveGear } = await import('../src/server/game/items/gearSave');
const { Room } = await import('../src/server/room');
const wi = weaponIndex('pistol'), part = ITEMS.findIndex((_, i) => !!slotFor(wi, i));
const filler = ITEMS.findIndex((it) => !it.container && !it.key && (it.cells ?? [1, 1]).every((n) => n === 1));
assert.ok(part >= 0 && filler >= 0);
const gun = (bought = true) => ({ u: newU(), h: { w: wi, ammo: 20, clip: 10, ...(bought ? { bought: true as const } : {}), parts: [part] } });
const full = () => {
  const g = newGear();
  g.slots.holster = { u: newU(), h: { w: wi, ammo: 1, clip: 1, bought: true } };
  for (const grid of g.pockets) for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
    grid.at.push({ x, y, r: false, t: { u: newU(), i: filler, n: MAX_STACK } });
  }
  return g;
};
const room = new Room('ATTX', RULES.citySeed); room.stop();
try {
  const gear = full(), incoming = gun(), before = saveGear(gear);
  assert.equal(stowThing(gear, incoming), 0);
  assert.deepEqual(saveGear(gear), before, 'rejection leaves ammo, ownership, parts and stacks unchanged');
  assert.deepEqual(incoming.h.parts, [part], 'source gun remains intact');
  const roomy = newGear(); roomy.slots.holster = full().slots.holster;
  assert.equal(stowThing(roomy, incoming), 1);
  assert.ok(roomy.slots.holster && isGun(roomy.slots.holster));
  assert.equal(roomy.slots.holster.h.ammo, 31);
  assert.ok([...everything(roomy)].some(({ t }) => !isGun(t) && t.i === part && t.bought));

  // With just one cell of stack capacity, two equal parts must not half-transfer.
  const stacked = full();
  const slot = stacked.pockets[0].at[0];
  slot.t = { u: newU(), i: part, n: MAX_STACK - 1, bought: true };
  const both = gun(); both.h.parts = [part, part];
  const stackedBefore = saveGear(stacked);
  assert.equal(stowThing(stacked, both), 0);
  assert.deepEqual(saveGear(stacked), stackedBefore);
  assert.equal(stowThing(stacked, gun()), 1, 'one attachment still merges onto a compatible stack');
  console.log('PASS atomic duplicate-gun storage, simultaneous attachment capacity, and successful stacking');

  const enter = (name: string) => {
    const p = room.join(name, { send() {}, close() {} });
    if (typeof p === 'string') throw new Error(p);
    room.stop(); return p;
  };
  const buyer = enter('Buyer'), seller = enter('Seller');
  const w = room.world, pb = w.peds.get(buyer.pid)!, ps = w.peds.get(seller.pid)!;
  Object.assign(ps.body, pb.body); ps.body.x += 1;
  buyer.gear = full(); seller.gear = newGear(); buyer.cash = 1000; buyer.bank = 0; seller.cash = 0; seller.bank = 0;
  const offered = gun(false); seller.gear.slots.holster = offered;
  const offer = () => room.onMessage(seller, { t: 'item', op: 'offer', u: offered.u, n: 1, to: buyer.id, price: 100 });
  offer(); assert.ok(room.items.trades.offerTo(buyer));
  const buyerBefore = saveGear(buyer.gear), sellerBefore = saveGear(seller.gear);
  room.onMessage(buyer, { t: 'item', op: 'accept' });
  assert.equal(buyer.cash, 1000); assert.equal(seller.cash, 0);
  assert.deepEqual(saveGear(buyer.gear), buyerBefore); assert.deepEqual(saveGear(seller.gear), sellerBefore);
  room.onMessage(seller, { t: 'item', op: 'give', u: offered.u, n: 1, to: buyer.id });
  assert.deepEqual(saveGear(seller.gear), sellerBefore, 'failed gift keeps original gun in place');

  // A found attachment stack is NOT room for a newly purchased attachment.
  buyer.gear.pockets[0].at[0].t = { u: newU(), i: part, n: 1 };
  offer(); room.onMessage(buyer, { t: 'item', op: 'accept' });
  assert.equal(buyer.cash, 1000); assert.equal(seller.gear.slots.holster, offered);
  buyer.gear = newGear(); buyer.gear.slots.holster = full().slots.holster;
  offer(); room.onMessage(buyer, { t: 'item', op: 'accept' });
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100);
  assert.equal(seller.gear.slots.holster, undefined);
  const loose = [...everything(buyer.gear)].filter(({ t }) => !isGun(t) && t.i === part);
  assert.equal(loose.length, 1); assert.ok(!isGun(loose[0].t) && loose[0].t.bought);
  room.onMessage(buyer, { t: 'item', op: 'accept' });
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100, 'accepting twice never charges twice');
  console.log('PASS real offer/accept and gift paths: rejection preserves both inventories/balances; success transfers all parts once');
} finally { room.stop(); rmSync(dir, { recursive: true, force: true }); }
