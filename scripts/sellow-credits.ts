// A declined bid while away must fund the first rent check on return, including after a restart.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { C2S, SellowListing } from '../src/shared/protocol';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-credits-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { sanitizeCharacter } = await import('../src/server/characters');
const { RULES, UNIVERSE } = await import('../src/shared/packs');
try {
  const open = () => {
    const room = new Room('RENT', RULES.citySeed);
    room.stop();
    return room;
  };
  let room = open();
  const enter = (name: string) => {
    let list: SellowListing[] = [];
    const texts: string[] = [];
    const pl = room.join(name, { send(s) {
      const msg = JSON.parse(s);
      if (msg.t === 'sellow') list = msg.list;
      if (msg.t === 'text') texts.push(msg.body);
    }, close() {} });
    room.stop();
    if (typeof pl === 'string') throw Error(pl);
    const act = (m: Omit<Extract<C2S, { t: 'sellow' }>, 't'>) => room.onMessage(pl, { t: 'sellow', ...m });
    const listings = () => { act({ op: 'list' }); return list; };
    return { pl, act, listings, texts };
  };
  const owner = enter('Owner');
  const cases = [{ name: 'Tenant', refund: 9500 }, { name: 'Short', refund: 100 }];
  const homes = owner.listings().filter(l => l.key.startsWith('home:') && l.close === 'app').slice(0, 2);
  owner.pl.bank = homes[0].price + homes[1].price;
  room.rentals!.update();
  const tenants = cases.map(({ name, refund }, i) => {
    owner.act({ op: 'buy', key: homes[i].key });
    const id = Math.max(...room.housing!.owned(owner.pl.ownerKey).map(h => h.id));
    const key = 'home:' + id;
    owner.act({ op: 'letout', key, amount: 250 });
    const tenant = enter(name);
    tenant.pl.bank = 250;
    tenant.pl.cash = refund;
    const ad = tenant.listings().find(l => l.key === key)!;
    tenant.act({ op: 'rent', key, amount: ad.rent, rentQuote: ad.rentQuote });
    assert.equal(tenant.pl.bank, 0);
    return { tenant, key, id, refund };
  });
  assert.equal(owner.pl.bank, 500);
  for (let i = 0; i < 2; i++) {
    room.world.gameDay++;
    room.rentals!.update();
    room.deals.update();
  }
  for (const { tenant, key, id, refund } of tenants) {
    assert.equal(room.census.households[id - 1].tenant?.owed, 500);
    owner.act({ op: 'ask', key, amount: 20000 });
    const terms = tenant.listings().find(l => l.key === key)!.terms;
    tenant.act({ op: 'offer', key, amount: refund, terms });
    assert.equal(tenant.pl.cash, 0);
    const bid = room.deals.offersOn(key)[0];
    room.leave(tenant.pl);
    owner.act({ op: 'decline', id: bid.id });
    assert.equal(room.deals.offersOn(key).length, 0);
  }
  assert.deepEqual(room.deals.save().due, tenants.map(t => [t.tenant.pl.ownerKey, t.refund]));
  room.world.gameDay++;
  room.rentals!.update(); // Both tenants are still offline.
  await room.persist();
  room = open();
  const paid = enter('Tenant');
  assert.equal(paid.pl.bank, 9500);
  assert.deepEqual(room.deals.save().due, [[tenants[1].tenant.pl.ownerKey, 100]]);
  const short = enter('Short');
  assert.equal(short.pl.bank, 100);
  const lease = () => room.census.households[tenants[0].id - 1].tenant;
  room.tick();
  assert.equal(paid.pl.bank, 8750);
  assert.equal(lease()?.key, paid.pl.ownerKey);
  assert.equal(lease()?.owed, 0);
  assert.ok(!paid.texts.some(s => /evicted/.test(s)));
  assert.equal(short.pl.bank, 0);
  assert.equal(room.census.households[tenants[1].id - 1].tenant, undefined);
  assert.ok(short.texts.some(s => /evicted/.test(s)));
  assert.deepEqual(room.deals.save().due, [[owner.pl.ownerKey, 850]], 'offline landlord gets both payments');
  for (let i = 0; i < 2; i++) {
    await room.persist();
    room = open();
    const landlord = enter('Owner'), renter = enter('Tenant');
    room.tick();
    assert.equal(landlord.pl.bank, 1350);
    assert.equal(renter.pl.bank, 8750);
    assert.equal(lease()?.owed, 0);
    assert.deepEqual(room.deals.save().due, []);
  }
  // A character uses browser progress rather than the guest profile on join.
  const character = sanitizeCharacter({ id: 'credit-test', name: 'Pat', universe: UNIVERSE.id, bank: 125 })!;
  const key = 'character:' + character.id;
  room.deals.credit(key, 400);
  room.deals.credit(key, 50);
  const saves: number[] = [];
  const pat = room.join(character.name, { send(s) {
    const msg = JSON.parse(s);
    if (msg.t === 'save') saves.push(msg.p.bank);
  }, close() {} }, character);
  room.stop();
  if (typeof pat === 'string') throw Error(pat);
  assert.equal(saves[0], 575, 'the first character save includes both pending credits');
  room.tick();
  assert.equal(pat.bank, 575);
  assert.deepEqual(room.deals.save().due, []);
  console.log('Refund before rent, insufficient funds, offline landlord, two reloads and character save passed.');
} finally { rmSync(dir, { recursive: true, force: true }); }
