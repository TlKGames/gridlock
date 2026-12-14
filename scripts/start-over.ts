// Headless check of starting a character over (server/startOver.ts, docs/RESET-CHARACTER.md): what
// a character held in a game goes when they next come into it, or when the game next opens: their
// places are back on the market with nothing refunded, offers others made on their listings go back,
// their stashes and deposit box are emptied, and their game profile starts again; what they buy
// after starting over stays theirs. A dead (One Life) or jailed (Jail Time) character can't start
// over, nor one who's in a game; the route answers each.
// `npx tsx scripts/start-over.ts`
import { createServer, request } from 'node:http';
const { Room } = await import('../src/server/room');
const { RULES, UNIVERSE } = await import('../src/shared/packs');
const { startOver: startOverIn, startOverRoute } = await import('../src/server/startOver');
const { passFor, startedOverAt, store } = await import('./saveStore');
const startOver = (id: string, universe: string) => startOverIn(store, id, universe);
type Player = import('../src/server/game/entities').Player;
type CharacterSave = import('../src/shared/packs').CharacterSave;

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const conn = { send: () => {}, close: () => {} };
/** A character as a browser brings it: started over, the browser's copy is a new one's. */
const who = (id: string, name: string, bank = 500_000): CharacterSave => ({ id, universe: UNIVERSE.id, name, look: {} as never, created: 1, lastPlayed: 1,
  cash: RULES.startCash, bank, garage: [], felonies: {}, deaths: 0, respect: {}, met: [] });
const enter = (room: InstanceType<typeof Room>, c: CharacterSave): Player => {
  const pl = room.join(c.name, conn, c, passFor(c.id, room.code));
  if (typeof pl === 'string') throw new Error(pl);
  room.stop();
  return pl;
};
const profile = (room: InstanceType<typeof Room>, key: string) => (room as unknown as { profiles: Record<string, import('../src/server/persist').SavedProfile> }).profiles[key];

// A game where Ann owns a property (with a full safe and something kept there) and a home she's
// listed, with an offer on it from Bob; and a deposit box.
const room = new Room('OVER', RULES.citySeed);
room.stop();
const ann = enter(room, who('ann01', 'Ann')), bob = enter(room, who('bob01', 'Bob'));
const prop = room.world.city.properties.findIndex((p, i) => i > 0 && !room.econ.owners.has(i) && !!p);
room.econ.owners.set(prop, ann.ownerKey);
ann.owned.push(prop);
room.business.safes.set(prop, 7_000);
const kept = room.items.stashes.get(`${ann.ownerKey}|p${prop}`);
room.items.stashes.deposit(ann.ownerKey, [{ u: 1, i: 0, n: 1, bought: true } as never]);
kept.at.push({ x: 0, y: 0, r: 0, t: { u: 2, i: 0, n: 1, bought: true } } as never);
const forSale = room.census.households.find((h) => !h.gone && h.sale)!;
const bought = room.housing!.buy(ann, forSale.id), home = room.housing!.owned(ann.ownerKey)[0];
check(bought === null && !!home, `Ann buys a home${bought ? `: ${bought}` : ''}`);
const listing = `home:${home.id}`;
check(room.deals.act(ann, 'ask', listing, 900_000) === null, 'and lists it');
const bobBefore = bob.bank + bob.cash;
check(room.deals.act(bob, 'offer', listing, 300_000, undefined, room.housing!.offerTerms(home.id, bob.ownerKey)) === null && bob.bank + bob.cash === bobBefore - 300_000, 'Bob offers $300,000 on it (held from his money)');
room.leave(ann);
room.persist();

// 1. Dead, jailed or in a game: no starting over.
await store.setFate('dead01', UNIVERSE.id, { dead: { at: 1, cause: 'Shot', days: 1, cash: 0, felonies: {} } });
await store.setFate('jail01', UNIVERSE.id, { jail: { until: Date.now() + 3_600_000, days: 1 } });
await store.setFate('free01', UNIVERSE.id, { jail: { until: Date.now() - 1000, days: 1 } });
check(!!(await startOver('dead01', UNIVERSE.id)) && !startedOverAt('dead01'), 'a dead One Life character can\'t start over');
check(!!(await startOver('jail01', UNIVERSE.id)) && !startedOverAt('jail01'), 'nor one still serving time');
check((await startOver('free01', UNIVERSE.id)) === null && startedOverAt('free01') > 0, 'one whose time is served can');

// 2. Ann starts over while the game runs on (Bob's in it), and comes back in.
check((await startOver('ann01', UNIVERSE.id)) === null, 'Ann starts over');
check(room.econ.owners.get(prop) === ann.ownerKey, 'nothing changes in a game until she comes into it (or it opens)');
const again = enter(room, who('ann01', 'Ann', 0));
check(!room.econ.owners.has(prop) && !again.owned.includes(prop) && !room.business.safes.has(prop), 'her property is back for sale, its safe emptied');
check(!home.owner && !!home.sale, 'her home is back on the market');
check(again.bank === 0 && !profile(room, again.ownerKey)?.refund, 'with nothing refunded');
check(!room.items.stashes.has(`${ann.ownerKey}|p${prop}`) && !(room.items.stashes.save()).some(([k]) => k.startsWith(ann.ownerKey + '|')), 'what she kept there, and her deposit box, are gone');
check(!room.deals.askOf(listing) && bob.bank + bob.cash === bobBefore, 'her listing is down and Bob\'s offer is back with him');
check(profile(room, ann.ownerKey)?.reset === startedOverAt('ann01'), 'the game notes it has cleared up after her');

// 3. What she buys after starting over stays hers, the game closing and opening again included.
room.econ.owners.set(prop, again.ownerKey);
again.owned.push(prop);
room.leave(again);
room.persist();
const reopened = new Room('OVER', RULES.citySeed);
reopened.stop();
check(reopened.econ.owners.get(prop) === ann.ownerKey, 'what she buys after starting over stays hers when the game opens again');

// 4. Cat owns a place in a game that isn't running when she starts over: it's cleared when it opens.
const cat = enter(reopened, who('cat01', 'Cat'));
const catProp = reopened.world.city.properties.findIndex((p, i) => i > 0 && !reopened.econ.owners.has(i) && !!p);
reopened.econ.owners.set(catProp, cat.ownerKey);
reopened.leave(cat);
await reopened.persist();
await startOver('cat01', UNIVERSE.id);
const later = new Room('OVER', RULES.citySeed);
later.stop();
check(!later.econ.owners.has(catProp) && later.econ.owners.get(prop) === ann.ownerKey, 'a game opening after she started over has her place back for sale (and Ann\'s still Ann\'s)');
check(!profile(later, cat.ownerKey)?.refund && profile(later, cat.ownerKey)?.owned.length === 0, 'with nothing refunded');

// 5. The route: POST only, a character in a game refused, the dead refused, the rest started over.
const server = createServer((req, res) => { if (!startOverRoute(req, res, new URL(req.url ?? '/', 'http://x'), store, (id) => id === 'busy01', new Set([UNIVERSE.id]))) res.end(); });
await new Promise<void>((done) => server.listen(0, done));
const port = (server.address() as { port: number }).port;
/** Asks the route as `key`'s account (no keep-alive: a pooled socket left open trips Node on Windows at exit). */
const ask = (method: string, body?: object, key = '') => new Promise<[number, string]>((done) => {
  const req = request({ port, path: '/api/start-over', method, agent: false, headers: key ? { 'x-gridlock-key': key } : {} }, (res) => {
    let text = '';
    res.on('data', (d) => { text += d; });
    res.on('end', () => { try { done([res.statusCode ?? 0, (JSON.parse(text) as { error?: string }).error ?? '']); } catch { done([res.statusCode ?? 0, '']); } });
  });
  req.end(body ? JSON.stringify(body) : undefined);
});
// (Each asks as the account that holds the character: server/startOver.ts checks it's theirs.)
const keyOf = (id: string, name: string) => store.accounts.playerSync(who(id, name));
const post = (id: string, name: string, universe = UNIVERSE.id) => ask('POST', { id, universe }, keyOf(id, name));
check((await ask('GET'))[0] === 405, 'the route takes POST only');
check((await ask('POST', { id: 'dan01', universe: UNIVERSE.id }))[0] === 401, 'and only from an account');
const busy = await post('busy01', 'Busy'), dead = await post('dead01', 'Dead'), elsewhere = await post('ann01', 'Ann', 'nowhere');
const theirs = await ask('POST', { id: 'dan01', universe: UNIVERSE.id }, keyOf('eve01', 'Eve'));
check(busy[0] === 409 && /in a game/.test(busy[1]), `in a game: refused (${busy[1]})`);
check(dead[0] === 409 && /dead/.test(dead[1]), `dead: refused (${dead[1]})`);
check(elsewhere[0] === 404, 'another universe\'s: refused');
check(theirs[0] === 404 && !startedOverAt('dan01'), 'another account\'s character: refused');
const fine = await post('dan01', 'Dan');
check(fine[0] === 200 && startedOverAt('dan01') > 0, 'anyone else: started over');
await new Promise((done) => server.close(done));

console.log(failures ? `${failures} check(s) failed` : 'all start-over checks passed');
process.exit(failures ? 1 : 0);
