// Renting homes in the property app (server game/rentals.ts): the market has homes for rent from the
// start; an owner lets theirs, a player rents it (first day from the bank, paid to the owner), lives
// there (homesOf) but can't sell it; rent falls due each midnight; behind with it they're texted,
// far enough behind they're evicted and it's up for rent again, what they kept there in their safe
// deposit box; a tenant away owes nothing for the days away (and two weeks away, the lease ends), and an owner away gets the news when
// back; moving out of a market rental puts it back up for rent; a home sold to another player
// leaves what the seller kept there in their deposit box. `npx tsx scripts/sellow-rent.ts`
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SellowListing } from '../src/shared/protocol';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-rent-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { ITEMS, RULES } = await import('../src/shared/packs');
const { placeSpec } = await import('../src/shared/placing');
const { newU, placeIn } = await import('../src/server/game/items/gear');
try {
  const room = new Room('RENT', RULES.citySeed);
  room.stop();
  const w = room.world, housing = room.housing!, rentals = room.rentals!;
  type Sent = { t: string; list?: SellowListing[]; text?: string; body?: string; kind?: string };
  const join = (name: string) => {
    const sent: Sent[] = [];
    const pl = room.join(name, { send: (s: string) => sent.push(JSON.parse(s)), close() {} });
    room.stop();
    if (typeof pl === 'string') throw Error(pl);
    return { pl, sent, app: () => sent.filter(m => m.t === 'sellow').at(-1)!.list! };
  };
  const { sendAct, labelOf } = await import('../src/client/hud/phoneSellowActions');
  const { SellowApp } = await import('../src/client/hud/phoneSellow');
  const a = join('Landlord'), b = join('Tenant');
  // What came back: a refusal (the fresh list sent after it is skipped), else the last message.
  const say = (who: typeof a, m: Record<string, unknown>) => {
    room.onMessage(who.pl, { t: 'sellow', ...m } as never);
    const [warn, list] = who.sent.slice(-2);
    return warn?.t === 'msg' && warn.kind === 'warn' && list?.t === 'sellow' ? warn : who.sent.at(-1)!;
  };
  const texts = (who: typeof a, re: RegExp) => who.sent.filter(m => m.t === 'text' && re.test(m.body ?? '')).length;
  rentals.update(); // its clock starts
  const midnight = () => { w.gameDay++; rentals.update(); };
  const notes = (who: typeof a, re: RegExp) => who.sent.filter(m => m.t === 'msg' && re.test(m.text ?? '')).length;
  // Something bought kept in a home's stash, and something put down in its room (as the player would).
  const stashes = room.items.stashes, placed = () => (room.placements as unknown as { list: unknown[] }).list;
  const putAway = (key: string, id: number) => placeIn([stashes.get(`${key}|h${id}`)], { u: newU(), i: 0, n: 1, bought: true });
  const furniture = ITEMS.findIndex((_, i) => placeSpec(i));
  const room0 = (lot: number) => w.city.interiors.findIndex(i => i.generic && i.place.lot === lot);
  const putDown = (key: string, lot: number) => {
    const k = room0(lot), r = w.city.interiors[k].room;
    placed().push({ id: 9000 + placed().length, i: furniture, k, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, r: 0, owner: key, bought: true });
  };
  const box = (key: string) => stashes.save().find(([k]) => k.startsWith(`${key}|deposit|`))?.[1].length ?? 0;
  const lotOf = (id: number) => room.census.households[id - 1].lot;

  // The market has homes for rent from the start, as well as for sale.
  say(b, { op: 'list' });
  const forRent = b.app().filter(l => l.rent !== undefined && !l.owner);
  const forSale = b.app().filter(l => l.key.startsWith('home:') && l.close === 'app');
  for (const l of [...forRent, ...forSale]) assert.equal(l.canPlace, room0(l.lot) >= 0, l.key);
  assert.ok(forRent.length > 10 && forSale.length > 10, `market homes to rent (${forRent.length}) and buy (${forSale.length})`);
  assert.ok(forRent.every(l => l.close === ''), 'a home for rent isn\'t bought');

  // The landlord buys a home and lets it.
  say(a, { op: 'list' });
  const pick = forSale.find(l => room0(lotOf(Number(l.key.slice(5)))) >= 0)!;
  assert.ok(pick && furniture >= 0, 'a home for sale with a room to put things down in');
  a.pl.bank = pick.price;
  say(a, { op: 'buy', key: pick.key });
  const home = a.app().find(l => l.key.startsWith('home:') && l.mine)!, id = Number(home.key.slice(5));
  const listing = (who: typeof a, key: string) => {
    say(who, { op: 'list' });
    return who.app().find(l => l.key === key)!;
  };
  const sign = (who: typeof a, l: SellowListing) =>
    sendAct(m => room.onMessage(who.pl, m), { a: 'rent' }, l, 0);

  // Reproduce a delayed phone action while the owner changes the daily rate.
  say(a, { op: 'letout', key: home.key, amount: 250 });
  const initial = listing(b, home.key);
  assert.ok(initial.rentQuote);
  assert.match(labelOf({ a: 'rent' }, initial, 0, false), /\$250 a day/);
  b.pl.bank = 10000;
  const ownerBalance = a.pl.bank;
  const unchanged = () => {
    assert.equal(b.pl.bank, 10000);
    assert.equal(a.pl.bank, ownerBalance);
    assert.equal(room.census.households[id - 1].tenant, undefined);
    assert.equal(housing.homesOf(b.pl.ownerKey).length, 0);
    assert.ok(housing.homesOf(a.pl.ownerKey).some(h => h.id === id));
  };
  say(a, { op: 'letout', key: home.key, amount: 1000 });
  sign(b, initial);
  unchanged();
  assert.equal(b.sent.at(-2)?.kind, 'warn');
  const refreshed = b.app().find(l => l.key === home.key)!;
  assert.equal(refreshed.rent, 1000);
  assert.notEqual(refreshed.rentQuote, initial.rentQuote);
  assert.equal(listing(b, home.key).rentQuote, refreshed.rentQuote);
  const phone = new SellowApp(() => assert.fail('refresh must not sign a different lease'));
  phone.setList([initial], [], home.key);
  phone.setList([refreshed], []);
  assert.equal(phone['viewing'], null);
  phone.nav('ok');
  say(b, { op: 'rent', key: home.key });
  say(b, { op: 'rent', key: home.key, amount: 1000 });
  say(b, { op: 'rent', key: home.key, amount: 250, rentQuote: refreshed.rentQuote });
  say(b, { op: 'rent', key: home.key, amount: 1000, rentQuote: forRent[0].rentQuote });
  unchanged();

  // Same price, same home, same game minute, but a new ad.
  say(a, { op: 'unlet', key: home.key });
  sign(b, refreshed);
  say(a, { op: 'letout', key: home.key, amount: 1000 });
  sign(b, refreshed);
  unchanged();
  const relisted = b.app().find(l => l.key === home.key)!;
  assert.notEqual(relisted.rentQuote, refreshed.rentQuote);
  say(a, { op: 'letout', key: home.key, amount: 500 });
  sign(b, relisted);
  unchanged();
  const agreed = b.app().find(l => l.key === home.key)!;
  assert.equal(a.app().find(l => l.key === home.key)!.rent, 500, 'let at their rent');
  assert.match(String(say(b, { op: 'letout', key: home.key, amount: 1 }).text), /isn't your home/, 'only the owner lets it');

  // The tenant rents it: the first day from their bank, to the landlord.
  b.pl.bank = 400;
  assert.match(String(say(b, { op: 'rent', key: home.key, amount: agreed.rent, rentQuote: agreed.rentQuote }).text), /\$500 in the bank/, 'needs the first day');
  b.pl.bank = 1000; a.pl.bank = 0;
  sign(b, agreed);
  sign(b, agreed); // A replay must not collect twice.
  assert.equal(b.pl.bank, 500); assert.equal(a.pl.bank, 500, 'first day paid to the landlord');
  assert.deepEqual(housing.homesOf(b.pl.ownerKey).map(h => h.id), [id], 'the tenant lives there');
  assert.equal(housing.homesOf(a.pl.ownerKey).length, 0, 'the landlord doesn\'t, while it\'s let');
  const seen = b.app().find(l => l.key === home.key)!;
  assert.ok(seen.renting && seen.tenantRent === 500 && seen.sell === undefined, 'renting, not theirs to sell');
  assert.match(String(say(b, { op: 'sell', key: home.key }).text), /isn't your home/, 'a tenant can\'t sell it');
  assert.equal(a.app().find(l => l.key === home.key)!.tenant, 'Tenant', 'the landlord sees who rents it');
  // The tenant keeps something in the stash and puts something down.
  putAway(b.pl.ownerKey, id); putDown(b.pl.ownerKey, lotOf(id));
  assert.equal(room.placements.countOn(lotOf(id)), 1);

  // Rent falls due at midnight, paid from the bank.
  midnight();
  assert.equal(b.pl.bank, 0); assert.equal(a.pl.bank, 1000, 'a day\'s rent paid');
  // Behind with it: texted, then evicted.
  midnight();
  assert.equal(texts(b, /rent is \$500 behind/), 1, 'texted when behind');
  midnight();
  assert.ok(housing.homesOf(b.pl.ownerKey).length, 'two days behind: still there');
  midnight();
  assert.equal(housing.homesOf(b.pl.ownerKey).length, 0, `${RULES.listings.rent.evictDays} days behind: evicted`);
  assert.equal(texts(b, /been evicted from your rented home in \w.*\. Anything you kept there is in your safe deposit box/), 1, 'texted where, and where their things are');
  assert.equal(texts(a, /Your tenant at your home in \w.* has been evicted/), 1, 'and the landlord');
  assert.equal(housing.homes().find(h => h.id === id)!.rent, 500, 'up for rent again at the landlord\'s rent');
  assert.equal(housing.homesOf(a.pl.ownerKey).length, 1, 'the landlord has it back');
  // What the tenant kept there is theirs still: in their safe deposit box, and they're told.
  assert.ok(!stashes.has(`${b.pl.ownerKey}|h${id}`), 'the home\'s stash is emptied');
  assert.equal(room.placements.countOn(lotOf(id)), 0, 'what they put down is picked up');
  assert.equal(box(b.pl.ownerKey), 2, 'both in their safe deposit box');
  assert.equal(notes(b, /safe deposit box/), 1, 'and they\'re told');

  // A tenant away owes nothing for the days they're away: never evicted while they can't see it.
  b.pl.bank = 500;
  sign(b, listing(b, home.key));
  room.leave(b.pl);
  const before = a.pl.bank;
  for (let d = 0; d <= RULES.listings.rent.evictDays; d++) midnight();
  assert.equal(a.pl.bank, before, 'nothing due while they\'re away');
  assert.equal(housing.homes().find(h => h.id === id)!.tenant?.key, b.pl.ownerKey, 'still their home after days away');
  const back = join('Tenant');
  back.pl.bank = 2000;
  w.gameMinutes = (w.gameMinutes + 60) % 1440; rentals.update();
  assert.equal(back.pl.bank, 1500, 'back in town: that day\'s rent, no more');
  assert.equal(a.pl.bank, before + 500, 'paid to the landlord');
  // Moving out while the landlord's away: they're texted when they're back.
  room.leave(a.pl);
  say(back, { op: 'leave', key: home.key });
  assert.equal(housing.homesOf(back.pl.ownerKey).length, 0, 'moved out');
  const a2 = join('Landlord');
  assert.equal(texts(a2, /has moved out of your home/), 1, 'the landlord gets the text when they\'re back');

  // A market home rented and left goes back on the market.
  const m = forRent[0], mid = Number(m.key.slice(5));
  back.pl.bank = 10000;
  sign(back, m);
  assert.ok(housing.homes().find(h => h.id === mid)!.tenant, 'rented from the market');
  say(back, { op: 'leave', key: m.key });
  const after = housing.homes().find(h => h.id === mid)!;
  assert.ok(!after.tenant && !after.forSale && after.rent !== undefined, 'back up for rent, a rental still');

  // Away two weeks or more of real time, the lease ends (owing nothing): the home isn't held for
  // good, what they kept there goes to their deposit box, and they're texted when they're back.
  // (The real clock faked: a day of it at a time.)
  const DAY = 86_400_000, away = RULES.listings.rent.awayRealDays;
  let clock = Date.now();
  rentals.realNow = () => clock;
  const far = forRent[1], fid = Number(far.key.slice(5)), boxed = box(back.pl.ownerKey);
  sign(back, far);
  putAway(back.pl.ownerKey, fid);
  room.leave(back.pl);
  clock += (away - 1) * DAY; midnight();
  assert.ok(housing.homes().find(h => h.id === fid)!.tenant, `away ${away - 1} days: still theirs`);
  clock += DAY; midnight();
  const freed = housing.homes().find(h => h.id === fid)!;
  assert.ok(!freed.tenant && !freed.forSale && freed.rent !== undefined, `away ${away} days: the lease ends, it's up for rent again`);
  assert.equal(box(back.pl.ownerKey), boxed + 1, 'what they kept there is in their deposit box');
  const back2 = join('Tenant');
  assert.equal(texts(back2, new RegExp(`away ${away} days, so your lease on your rented home in \\w.* ended\\. Anything you kept there is in your safe deposit box`)), 1, 'and they\'re texted when they\'re back');
  rentals.realNow = Date.now;

  // A home sold to another player: what the seller kept there goes to their safe deposit box.
  const me = a2.pl.ownerKey;
  putAway(me, id); putDown(me, lotOf(id));
  say(a2, { op: 'ask', key: home.key, amount: 1000 });
  back2.pl.bank = 5000;
  say(back2, { op: 'list' });
  say(back2, { op: 'offer', key: home.key, terms: back2.app().find(l => l.key === home.key)!.terms, amount: 1000 });
  say(a2, { op: 'accept', key: home.key, id: room.deals.offersOn(home.key)[0].id });
  assert.equal(housing.ownerOf(id), back2.pl.ownerKey, 'sold');
  assert.ok(!stashes.has(`${me}|h${id}`) && room.placements.countOn(lotOf(id)) === 0, 'nothing of the seller\'s left there');
  assert.equal(box(me), 2, 'it\'s in their safe deposit box');
  assert.equal(notes(a2, /safe deposit box/), 1, 'and they\'re told');
  // A sale to another landlord preserves the tenancy. A sale to the tenant ends it in place.
  const buyer = join('Resident'), other = join('Other');
  const key = home.key, owner = buyer.pl.ownerKey, stash = `${owner}|h${id}`;
  const row = room.census.households[id - 1];
  const sellTo = (seller: typeof a, bidder: typeof a) => {
    say(seller, { op: 'ask', key, amount: 10000 });
    say(bidder, { op: 'list' });
    say(bidder, { op: 'offer', key, terms: bidder.app().find(l => l.key === key)!.terms, amount: 10000 });
    say(seller, { op: 'accept', key, id: room.deals.offersOn(key)[0].id });
    assert.equal(row.owner, bidder.pl.ownerKey);
  };
  buyer.pl.bank = 10250;
  other.pl.bank = 10000;
  say(back2, { op: 'letout', key, amount: 250 });
  sign(buyer, listing(buyer, key));
  assert.ok(putAway(owner, id));
  putDown(owner, lotOf(id));
  sellTo(back2, other);
  assert.equal(row.tenant?.key, owner, 'another landlord inherits the existing lease');
  sellTo(other, buyer);
  assert.equal(other.pl.bank, 10000);
  assert.equal(buyer.pl.bank, 0);
  assert.equal(row.tenant, undefined, 'buying the rented home ends the lease');
  assert.equal(row.let, undefined);
  assert.ok(buyer.app().find(l => l.key === key)?.mine);
  assert.ok(!buyer.app().find(l => l.key === key)?.renting);
  const checkHome = (r: InstanceType<typeof Room>) => {
    const h = r.census.households[id - 1];
    assert.equal(h.owner, owner);
    assert.equal(h.paid, 10000);
    assert.equal(h.tenant, undefined);
    assert.equal(h.let, undefined);
    assert.ok(r.housing!.homesOf(owner).includes(h));
    assert.equal(r.items.stashes.get(stash).at.length, 1);
    assert.equal(r.placements.countOn(h.lot), 1);
  };
  for (let day = 0; day <= RULES.listings.rent.evictDays; day++) midnight();
  checkHome(room);
  assert.equal(texts(buyer, /behind|evicted/), 0);
  assert.equal(box(owner), 0);
  assert.match(String(say(other, { op: 'rent', key }).text), /isn't up for rent/);

  // A pre-fix save with arrears and an expired absence must be repaired before billing.
  row.tenant = { key: owner, rent: 250, owed: 500, seen: 1 };
  row.let = { rent: 250, since: 1 };
  await room.persist();
  const loaded = new Room('RENT', RULES.citySeed);
  loaded.stop();
  checkHome(loaded);
  loaded.rentals!.update();
  checkHome(loaded);
  await loaded.persist();
  const reopened = new Room('RENT', RULES.citySeed);
  reopened.stop();
  checkHome(reopened);
  console.log('Tenant purchase, third-party lease, belongings and legacy lease repair passed.');
  console.log(`Market rentals ${forRent.length}; let, rented, paid, fell behind, evicted (things to the deposit box), nothing due while away, moved out, lease ended after ${RULES.listings.rent.awayRealDays} real days away, sold on.`);
} finally { rmSync(dir, { recursive: true, force: true }); }
