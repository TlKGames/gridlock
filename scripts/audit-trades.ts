// Duplicate-gun transfers are all-or-nothing for ammo, ownership, fitted parts and payment.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ITEMS, RULES, weaponIndex } from '../src/shared/packs';
import { MAX_STACK } from '../src/shared/gearGrid';
import { slotFor } from '../src/shared/weaponParts';
import { everything, isGun, newGear, newU, type Gear, type GunThing } from '../src/server/game/items/gear';
import { stowThing } from '../src/server/game/items/gearGuns';

const wi = weaponIndex('pistol');
const parts = ITEMS.flatMap((_, i) => slotFor(wi, i) ? [i] : []);
assert.ok(parts.length >= 2);
const [part, second] = parts;
const filler = ITEMS.findIndex((it, i) => !parts.includes(i) && !it.container && !it.key && (it.cells ?? [1, 1]).every((x) => x === 1));
assert.ok(filler >= 0);
const gun = (bought = true, attachments = [part]): GunThing => ({ u: newU(), h: { w: wi, ammo: 20, clip: 10, ...(bought ? { bought: true } : {}), parts: attachments } });
const packed = (): Gear => {
  const g = newGear(); g.slots.holster = gun(false, []);
  for (const grid of g.pockets) for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) {
    grid.at.push({ x, y, r: false, t: { u: newU(), i: filler, n: MAX_STACK } });
  }
  return g;
};
const count = (g: Gear, i: number) => [...everything(g)].reduce((n, { t }) => n + (!isGun(t) && t.i === i ? t.n : 0), 0);
{
  const g = packed(), before = structuredClone(g), incoming = gun();
  assert.equal(stowThing(g, incoming), 0);
  assert.deepEqual(g, before, 'failed receipt must not merge ammo, upgrade ownership or move any item');
  assert.deepEqual(incoming.h.parts, [part]);
}
{
  const g = packed();
  // The first part can stack; the second cannot fit. No partial attachment transfer is allowed.
  g.pockets[0].at[0].t = { u: newU(), i: part, n: 1, bought: true };
  const before = structuredClone(g);
  assert.equal(stowThing(g, gun(true, [part, second])), 0);
  assert.deepEqual(g, before);
}
{
  const g = newGear(); g.slots.holster = gun(false, []);
  assert.equal(stowThing(g, gun()), 1);
  assert.equal(g.slots.holster.h.ammo, 50);
  assert.equal(g.slots.holster.h.bought, true);
  assert.equal(count(g, part), 1);
  assert.equal(stowThing(packed(), gun(true, [])), 1, 'ammo-only duplicate guns still fit full pockets');
}
console.log('PASS atomic attachment preflight, multiple parts and successful ammo merges');

const previous = process.env.GRIDLOCK_DATA;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-trade-integrity-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const room = new Room('TRAD', RULES.citySeed); room.stop();
try {
  const a = room.join('Buyer', { send: () => {}, close: () => {} });
  const b = room.join('Seller', { send: () => {}, close: () => {} });
  assert.ok(typeof a !== 'string' && typeof b !== 'string'); room.stop();
  const pa = room.world.peds.get(a.pid)!, pb = room.world.peds.get(b.pid)!;
  Object.assign(pb.body, { ...pa.body, x: pa.body.x + 1 });
  const setup = (paid: boolean) => {
    a.gear = packed(); b.gear = newGear(); b.gear.slots.holster = gun(paid);
    a.cash = 1000; a.bank = 0; b.cash = b.bank = 0;
    return b.gear.slots.holster;
  };
  const sell = (u: number) => {
    room.onMessage(b, { t: 'item', op: 'offer', u, n: 1, to: a.id, price: 100 });
    assert.ok(room.items.trades.offerTo(a));
    room.onMessage(a, { t: 'item', op: 'accept' });
  };
  for (const paid of [true, false]) {
    const offered = setup(paid);
    const beforeA: Gear = structuredClone(a.gear), beforeB: Gear = structuredClone(b.gear);
    sell(offered.u);
    assert.equal(a.cash, 1000); assert.equal(b.cash, 0);
    assert.deepEqual(a.gear, beforeA); assert.deepEqual(b.gear, beforeB);
  }
  {
    const offered = setup(false);
    a.gear.pockets[0].at[0].t = { u: newU(), i: part, n: 1 }; // found parts do not stack with paid parts
    const before = structuredClone(a.gear);
    sell(offered.u);
    assert.equal(a.cash, 1000); assert.equal(b.cash, 0);
    assert.deepEqual(a.gear, before); assert.equal(b.gear.slots.holster, offered);
  }
  {
    const offered = setup(true), before = structuredClone(b.gear);
    room.onMessage(b, { t: 'item', op: 'give', u: offered.u, n: 1, to: a.id });
    assert.deepEqual(b.gear, before, 'a failed gift leaves the original gun intact with its owner');
  }
  {
    const offered = setup(false);
    a.gear.pockets = newGear().pockets;
    sell(offered.u);
    assert.equal(a.cash, 900); assert.equal(b.cash, 100);
    assert.equal(b.gear.slots.holster, undefined);
    assert.equal(count(a.gear, part), 1);
    assert.ok([...everything(a.gear)].some(({ t }) => !isGun(t) && t.i === part && t.bought));
    room.onMessage(a, { t: 'item', op: 'accept' });
    assert.equal(a.cash, 900); assert.equal(b.cash, 100); assert.equal(count(a.gear, part), 1);
  }
  console.log('PASS actual offer/accept/give messages: blocked trades retain money/gear; successful trades pay once');
} finally {
  room.stop(); rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
