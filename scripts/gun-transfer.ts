// A duplicate gun transfer is all-or-nothing: ammo, loose attachments, ownership and payment.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_STACK } from '../src/shared/gearGrid';
import type { GunThing } from '../src/server/game/items/gear';

const previous = process.env.GRIDLOCK_DATA, dir = mkdtempSync(join(tmpdir(), 'gridlock-gun-transfer-'));
process.env.GRIDLOCK_DATA = dir;
const { ITEMS, RULES, weaponIndex } = await import('../src/shared/packs');
const { newGear, newGrid, newU, everything, isGun } = await import('../src/server/game/items/gear');
const { stowThing } = await import('../src/server/game/items/gearGuns');
const { saveGear } = await import('../src/server/game/items/gearSave');
const { slotFor } = await import('../src/shared/weaponParts');
const { Room } = await import('../src/server/room');
const wi = weaponIndex('pistol');
const parts = ITEMS.flatMap((it, i) => slotFor(wi, i) && (it.cells ?? [1, 1]).every((v) => v === 1) ? [i] : []);
assert.ok(parts.length >= 2);
const part = parts[0], second = parts.find((i) => slotFor(wi, i) !== slotFor(wi, part))!;
assert.ok(second !== undefined);
const filler = ITEMS.findIndex((it, i) => !parts.includes(i) && !it.container && !it.key && (it.cells ?? [1, 1]).every((v) => v === 1));
const gun = (bought = true, attachments = [part, second]): GunThing => ({ u: newU(), h: { w: wi, ammo: 20, clip: 10, ...(bought ? { bought: true as const } : {}), parts: attachments } });
function filled() {
  const gear = newGear();
  gear.slots.holster = gun(false, []);
  for (const g of gear.pockets) for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++)
    g.at.push({ x, y, r: false, t: { u: newU(), i: filler, n: MAX_STACK } });
  return gear;
}
const room = new Room('GUNS', RULES.citySeed); room.stop();
try {
  for (const size of [0, 1]) {
    const gear = filled();
    if (size) gear.pockets = [newGrid([1, 1])]; // the first attachment fits, but not the second
    const before = JSON.stringify(saveGear(gear)), incoming = gun(), original = JSON.stringify(incoming);
    assert.equal(stowThing(gear, incoming), 0);
    assert.equal(JSON.stringify(saveGear(gear)), before, 'failed/partial capacity changes no ammo, stacks or bought flags');
    assert.equal(JSON.stringify(incoming), original, 'the source gun retains its ammo and attachments');
  }
  const roomy = filled(); roomy.pockets = [newGrid([2, 1])];
  assert.equal(stowThing(roomy, gun()), 1);
  assert.ok(roomy.slots.holster && isGun(roomy.slots.holster));
  assert.equal(roomy.slots.holster.h.ammo, 50);
  for (const i of [part, second]) assert.equal([...everything(roomy)].filter(({ t }) => !isGun(t) && t.i === i && t.bought).length, 1);
  const bare = filled();
  assert.equal(stowThing(bare, gun(true, [])), 1, 'an attachment-free duplicate still merges into full pockets');
  console.log('PASS duplicate-gun atomicity for zero/partial space; success preserves every attachment');

  const joinPlayer = (name: string) => {
    const pl = room.join(name, { send() {}, close() {} });
    if (typeof pl === 'string') throw new Error(pl);
    room.stop(); return pl;
  };
  const buyer = joinPlayer('Buyer'), seller = joinPlayer('Seller');
  const a = room.world.peds.get(buyer.pid)!, b = room.world.peds.get(seller.pid)!;
  Object.assign(b.body, { ...a.body, x: a.body.x + 1 });
  const offer = () => {
    const incoming = seller.gear.slots.holster!;
    room.onMessage(seller, { t: 'item', op: 'offer', u: incoming.u, n: 1, to: buyer.id, price: 100 });
    assert.ok(room.items.trades.offerTo(buyer));
    room.onMessage(buyer, { t: 'item', op: 'accept' });
  };
  buyer.gear = filled(); buyer.cash = 1000; buyer.bank = 0;
  seller.gear = newGear(); seller.gear.slots.holster = gun(); seller.cash = seller.bank = 0;
  const beforeBuyer = JSON.stringify(saveGear(buyer.gear)), beforeSeller = JSON.stringify(saveGear(seller.gear));
  offer();
  assert.equal(buyer.cash, 1000); assert.equal(seller.cash, 0);
  assert.equal(JSON.stringify(saveGear(buyer.gear)), beforeBuyer);
  assert.equal(JSON.stringify(saveGear(seller.gear)), beforeSeller);
  // Giving also must return the intact gun to the sender when attachments cannot fit.
  room.onMessage(seller, { t: 'item', op: 'give', u: seller.gear.slots.holster!.u, n: 1, to: buyer.id });
  assert.equal(JSON.stringify(saveGear(seller.gear)), beforeSeller);
  assert.equal(JSON.stringify(saveGear(buyer.gear)), beforeBuyer);
  buyer.gear.pockets = [newGrid([2, 1])];
  offer();
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100);
  assert.equal(seller.gear.slots.holster, undefined);
  for (const i of [part, second]) assert.ok([...everything(buyer.gear)].some(({ t }) => !isGun(t) && t.i === i && t.bought));
  console.log('PASS real offer/accept and give paths preserve both inventories and balances on rejection');

  // A found sight would stack, but buying its gun makes it purchased: preflight must use that flag.
  buyer.gear = filled(); buyer.cash = 1000;
  const stack = buyer.gear.pockets[0].at[0];
  stack.t = { u: newU(), i: part, n: 1 }; // found, not bought
  seller.gear = newGear(); seller.gear.slots.holster = gun(false, [part]); seller.cash = 0;
  const original = JSON.stringify(saveGear(seller.gear));
  offer();
  assert.equal(buyer.cash, 1000); assert.equal(seller.cash, 0);
  assert.equal(JSON.stringify(saveGear(seller.gear)), original);
  assert.ok(!isGun(stack.t) && stack.t.n === 1 && !stack.t.bought);
  stack.t = { u: newU(), i: part, n: 1, bought: true }; // purchased stack can accept the purchased sight
  offer();
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100);
  assert.ok(!isGun(stack.t) && stack.t.n === 2 && stack.t.bought);
  console.log('PASS paid-trade preflight uses the post-purchase attachment stacking rules');
} finally {
  room.stop(); rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
