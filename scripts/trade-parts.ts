// Duplicate-gun transfers preserve every attachment, or leave both players unchanged.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GunThing, Gear } from '../src/server/game/items/gear';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-trade-parts-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { ITEMS, RULES, weaponIndex } = await import('../src/shared/packs');
const { newGear, newU, everything, isGun } = await import('../src/server/game/items/gear');
const { stowThing } = await import('../src/server/game/items/gearGuns');
const { slotFor } = await import('../src/shared/weaponParts');
const { MAX_STACK } = await import('../src/shared/gearGrid');
const wi = weaponIndex('pistol'), part = ITEMS.findIndex((_, i) => !!slotFor(wi, i));
const filler = ITEMS.findIndex((i, k) => k !== part && !i.container && !i.key && (i.cells ?? [1, 1]).every((x) => x === 1));
assert.ok(part >= 0 && filler >= 0);
const gun = (parts: number[] = [], bought = false): GunThing => ({ u: newU(), h: { w: wi, ammo: 20, clip: 10, parts, ...(bought ? { bought: true } : {}) } });
const full = (g: Gear) => {
  for (const grid of g.pockets) for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
    grid.at.push({ x, y, r: false, t: { u: newU(), i: filler, n: MAX_STACK } });
  }
};
const partsOn = (g: Gear) => [...everything(g)].filter(({ t }) => !isGun(t) && t.i === part);
const room = new Room('TRAD', RULES.citySeed); room.stop();
try {
  const seller = room.join('Seller', { send() {}, close() {} }); room.stop();
  const buyer = room.join('Buyer', { send() {}, close() {} }); room.stop();
  assert.ok(typeof seller !== 'string' && typeof buyer !== 'string');
  const w = room.world, sp = w.peds.get(seller.pid)!, bp = w.peds.get(buyer.pid)!;
  bp.body.x = sp.body.x + 1; bp.body.y = sp.body.y;
  const prepare = (bought = false) => {
    seller.gear = newGear(); buyer.gear = newGear();
    seller.cash = seller.bank = buyer.bank = 0; buyer.cash = 1000;
    buyer.gear.slots.holster = gun([], true);
    seller.gear.slots.holster = gun([part], bought);
    return seller.gear.slots.holster;
  };
  const accept = (g: GunThing, price = 100) => {
    room.onMessage(seller, { t: 'item', op: 'offer', u: g.u, n: 1, to: buyer.id, price });
    const offer = room.items.trades.offerTo(buyer);
    assert.ok(offer);
    room.onMessage(buyer, { t: 'item', op: 'accept', offerId: offer.id });
  };
  let offered = prepare(true); full(buyer.gear);
  const before = structuredClone({ seller: seller.gear, buyer: buyer.gear });
  accept(offered);
  assert.equal(buyer.cash, 1000); assert.equal(seller.cash, 0);
  assert.deepEqual({ seller: seller.gear, buyer: buyer.gear }, before);
  assert.equal(seller.gear.slots.holster, offered, 'the original gun remains in its original slot');
  console.log('PASS full-inventory paid duplicate gun is refused with no lost ammo, parts or money');

  // Free gifts also restore the exact source spot instead of merging into the seller's other gun.
  seller.gear.pockets[0].at.push({ x: 0, y: 0, r: false, t: gun([], true) });
  const giftBefore = structuredClone(seller.gear);
  room.onMessage(seller, { t: 'item', op: 'give', u: offered.u, n: 1, to: buyer.id });
  assert.deepEqual(seller.gear, giftBefore);
  assert.equal(seller.gear.slots.holster, offered);
  console.log('PASS rejected gifts restore the exact slot even when the sender owns another copy');

  // One part fits but the second does not: no partial insertion or ammo change.
  const tight = newGear(); tight.slots.holster = gun(); tight.pockets = [{ w: 1, h: 1, at: [] }];
  const twoParts = ITEMS.map((_, i) => i).filter((i) => !!slotFor(wi, i) && (ITEMS[i].cells ?? [1, 1]).every((n) => n === 1)).slice(0, 2);
  assert.equal(twoParts.length, 2);
  const tightBefore = structuredClone(tight);
  assert.equal(stowThing(tight, gun(twoParts, true)), 0);
  assert.deepEqual(tight, tightBefore, 'failure on the second part rolls back the whole transfer');

  offered = prepare(); full(buyer.gear);
  const stack = buyer.gear.pockets[0].at[0].t;
  assert.ok(!isGun(stack)); stack.i = part; stack.n = MAX_STACK - 1;
  accept(offered);
  assert.equal(buyer.cash, 1000, 'a bought part cannot use a found-part stack in the preflight');
  assert.equal(stack.n, MAX_STACK - 1);
  stack.bought = true;
  accept(offered);
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100);
  assert.equal(stack.n, MAX_STACK, 'a compatible existing stack can accept the attachment');
  assert.equal(seller.gear.slots.holster, undefined);
  console.log('PASS purchase ownership is checked before stacking; compatible full-inventory stack succeeds');

  offered = prepare();
  const oldAmmo = (buyer.gear.slots.holster as GunThing).h.ammo;
  accept(offered);
  assert.equal(buyer.cash, 900); assert.equal(seller.cash, 100);
  assert.equal((buyer.gear.slots.holster as GunThing).h.ammo, oldAmmo + offered.h.ammo + offered.h.clip);
  assert.equal(partsOn(buyer.gear).length, 1);
  const loosePart = partsOn(buyer.gear)[0].t;
  assert.ok(!isGun(loosePart) && loosePart.bought);
  assert.equal(seller.gear.slots.holster, undefined);
  console.log('PASS successful paid trade keeps the ammunition and purchased sight exactly once');
} finally { room.stop(); rmSync(dir, { recursive: true, force: true }); }
