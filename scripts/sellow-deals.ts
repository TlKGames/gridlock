// Players selling to players in the property app (server game/sellowDeals.ts): an owner lists a home
// and a property at their price, another player's offers hold their money, turned down it goes
// back, accepted the place changes hands and the money moves; offers run out; money owed to a
// player who's away waits for them. `npx tsx scripts/sellow-deals.ts`
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SellowListing } from '../src/shared/protocol';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-deals-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { ITEMS, RULES } = await import('../src/shared/packs');
const { placeSpec } = await import('../src/shared/placing');
const { newU, placeIn } = await import('../src/server/game/items/gear');
try {
  const room = new Room('DEAL', RULES.citySeed);
  room.stop();
  const w = room.world;
  type Sent = { t: string; list?: SellowListing[]; kind?: string; text?: string; from?: string; body?: string };
  const join = (name: string) => {
    const sent: Sent[] = [];
    const conn = { send: (s: string) => sent.push(JSON.parse(s)), close() {} };
    const pl = room.join(name, conn);
    room.stop();
    if (typeof pl === 'string') throw Error(pl);
    return { pl, sent, conn, app: () => sent.filter(m => m.t === 'sellow').at(-1)!.list! };
  };
  const a = join('Seller'), b = join('Buyer');
  // What came back: a refusal (the fresh list sent after it is skipped), else the last message.
  const say = (who: typeof a, m: Record<string, unknown>) => {
    room.onMessage(who.pl, { t: 'sellow', ...m } as never);
    const [warn, list] = who.sent.slice(-2);
    return warn?.t === 'msg' && warn.kind === 'warn' && list?.t === 'sellow' ? warn : who.sent.at(-1)!;
  };
  // The seller buys a home off the market and lists it at their price.
  say(a, { op: 'list' });
  const listed = a.app().find(l => l.key.startsWith('home:') && l.close === 'app')!;
  a.pl.bank = listed.price;
  say(a, { op: 'buy', key: listed.key });
  assert.equal(a.pl.bank, 0, 'bought');
  // (A bought home is a new household on the census: a new key.)
  const home = a.app().find(l => l.key.startsWith('home:') && l.mine)!;
  say(a, { op: 'ask', key: home.key, amount: 250000 });
  assert.equal(a.app().find(l => l.key === home.key)!.ask, 250000, 'listed at their price');
  assert.match(String(say(b, { op: 'ask', key: home.key, amount: 1 }).text), /isn't yours/, 'only the owner lists it');
  // The buyer offers: the money's held; turned down, it comes back.
  b.pl.bank = 300000; b.pl.cash = 0;
  say(b, { op: 'list' });
  const seen = b.app().find(l => l.key === home.key)!;
  assert.equal(seen.close, 'offer', 'others make offers');
  say(b, { op: 'offer', key: home.key, terms: seen.terms, amount: 200000 });
  assert.equal(b.pl.bank, 100000, 'offer money held');
  assert.ok(a.sent.some(m => m.t === 'text' && /offers \$200,000/.test(m.body ?? '')), 'the owner gets a text');
  const first = a.app().find(l => l.key === home.key)!.offers![0];
  say(a, { op: 'decline', id: first.id });
  assert.equal(b.pl.bank, 300000, 'turned down: money back');
  // A better offer, accepted: the home's the buyer's, the money the seller's.
  say(b, { op: 'offer', key: home.key, terms: seen.terms, amount: 240000 });
  const second = a.app().find(l => l.key === home.key)!.offers![0];
  say(a, { op: 'accept', id: second.id });
  assert.equal(room.housing!.ownerOf(Number(home.key.slice(5))), b.pl.ownerKey, 'the buyer owns it');
  assert.equal(a.pl.bank, 240000, 'the seller is paid');
  assert.equal(b.pl.bank, 60000);
  assert.ok(!a.app().some(l => l.key === home.key && l.mine), 'gone from the seller\'s');
  // A property bought at its door, with things kept in its stash and set down in its room, sold the
  // same way: what the seller kept there goes to their safe deposit box (game/movingOut.ts).
  const roomOf = (id: number) => w.city.interiors.findIndex(i => i.property && i.place.id === id);
  const prop = w.city.properties.find(p => roomOf(p.id) >= 0)!;
  room.econ.owners.set(prop.id, a.pl.ownerKey); a.pl.owned.push(prop.id);
  const stashes = room.items.stashes, placed = (room.placements as unknown as { list: unknown[] }).list;
  const box = (key: string) => stashes.save().find(([k]) => k.startsWith(`${key}|deposit|`))?.[1].length ?? 0;
  assert.ok(placeIn([stashes.get(`${a.pl.ownerKey}|p${prop.id}`)], { u: newU(), i: 0, n: 1, bought: true }), 'kept in its stash');
  const k = roomOf(prop.id), r = w.city.interiors[k].room, furniture = ITEMS.findIndex((_, i) => placeSpec(i));
  placed.push({ id: 9000, i: furniture, k, x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, r: 0, owner: a.pl.ownerKey, bought: true });
  const boxed = box(a.pl.ownerKey);
  say(a, { op: 'ask', key: 'prop:' + prop.id, amount: 90000 });
  b.pl.bank = 90000;
  say(b, { op: 'offer', key: 'prop:' + prop.id, amount: 90000 });
  say(a, { op: 'list' });
  say(a, { op: 'accept', id: a.app().find(l => l.key === 'prop:' + prop.id)!.offers![0].id });
  assert.equal(room.econ.owners.get(prop.id), b.pl.ownerKey, 'property changed hands');
  assert.ok(b.pl.owned.includes(prop.id) && !a.pl.owned.includes(prop.id), 'their owned lists follow');
  assert.ok(!stashes.has(`${a.pl.ownerKey}|p${prop.id}`), 'the seller\'s stash there is emptied');
  assert.equal(room.placements.countOn(prop.lot), 0, 'what they set down is picked up');
  assert.equal(box(a.pl.ownerKey), boxed + 2, 'both in the seller\'s safe deposit box');
  assert.ok(a.sent.some(m => m.t === 'msg' && /safe deposit box/.test(m.text ?? '')), 'and they\'re told');
  // Offers run out.
  say(b, { op: 'ask', key: 'prop:' + prop.id, amount: 120000 });
  a.pl.bank = 100000;
  say(a, { op: 'offer', key: 'prop:' + prop.id, amount: 100000 });
  const held = a.pl.bank;
  w.gameDay += 2; room.deals.update();
  assert.equal(a.pl.bank, held + 100000, 'an offer out of date goes back');
  // Money owed to someone away waits for them.
  a.pl.bank = 50000;
  say(a, { op: 'offer', key: 'prop:' + prop.id, amount: 50000 });
  room.leave(a.pl);
  say(b, { op: 'list' });
  say(b, { op: 'decline', id: b.app().find(l => l.key === 'prop:' + prop.id)!.offers![0].id });
  assert.deepEqual(room.deals.save().due, [[a.pl.ownerKey, 50000]], 'owed while they\'re away');
  const back = join('Seller');
  assert.equal(room.deals.save().due.length, 0, 'paid on rejoin');
  assert.equal(back.pl.bank, 50000);
  room.deals.update();
  assert.equal(back.pl.bank, 50000, 'the next update does not repeat the refund');
  console.log('Listed, offered, declined, accepted (a home and a property), expired, and paid back after being away.');
} finally { rmSync(dir, { recursive: true, force: true }); }
