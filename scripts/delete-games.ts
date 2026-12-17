// Headless check of deleting a saved game (server/deleteGame.ts, db/store.ts deleteWorld): only its
// host, the character who started it, can, and only once nobody's in it. The world and its saves go,
// its code is never opened again, and what its players bought there turns up in the next game each
// joins: places refunded into the bank, things in a safe deposit box, their own cars in storage, each
// told why.
// `npx tsx scripts/delete-games.ts`
import { EventEmitter } from 'node:events';
const { Lobby } = await import('../src/server/lobby');
const { PROTOCOL_VERSION } = await import('../src/shared/protocol');
const { UNIVERSE, VEHICLES } = await import('../src/shared/packs');
const { settled, store } = await import('./saveStore');
const { hi } = await import('./players');
type Room = import('../src/server/room').Room;

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const saved = (code: string) => store.savesSync(code).length > 0;

// Exercise the actual menu request. The HTTP route requires the browser account
// header even when the character is the host.
const { requestDelete } = await import('../src/client/front/rooms');
const { useAccountKey, ACCOUNT_HEADER } = await import('../src/client/lobby/account');
const originalFetch = globalThis.fetch;
try {
  useAccountKey('test-host');
  globalThis.fetch = async (url, init) => {
    const authorized = new Headers(init?.headers).get(ACCOUNT_HEADER) === 'test-host';
    const valid = url === '/api/games/delete' && init?.method === 'POST' && JSON.parse(String(init.body)).code === 'DLGA';
    return authorized && valid ? Response.json({ ok: true }) : Response.json({ error: 'Denied' }, { status: 401 });
  };
  check(await requestDelete('DLGA', 'dg-ann', 'Test Town') === null, 'menu submits an authenticated deletion');
  globalThis.fetch = async () => Response.json({ error: 'Busy' }, { status: 409 });
  check(await requestDelete('DLGA', 'dg-ann', 'Test Town') === 'Busy', 'menu preserves deletion errors');
} finally {
  globalThis.fetch = originalFetch;
  useAccountKey('');
}

/** A socket stand-in: keeps what the server sends. */
class FakeWs extends EventEmitter {
  OPEN = 1; readyState = 1; bufferedAmount = 0; got: { t: string; reason?: string; text?: string }[] = [];
  send(d: string) { try { this.got.push(JSON.parse(d)); } catch { /* a binary frame */ } }
  ping() {}
  close() { this.readyState = 3; }
  terminate() { this.readyState = 3; }
}

const lobby = new Lobby({ store });
const rooms = (lobby as unknown as { rooms: Map<string, { room: Room }> }).rooms;
const char = (id: string, name: string) => ({ id, universe: UNIVERSE.id, name, created: 1, lastPlayed: 1, cash: 100, bank: 0 });
/** A character into a game (`create`: a new one under that code; `resume`: back into a saved one). */
async function enter(id: string, name: string, room: string, how: { create?: boolean; resume?: boolean } = {}): Promise<FakeWs> {
  const ws = new FakeWs();
  lobby.attach(ws as never);
  ws.emit('message', JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE.id, room, ...how, ...hi(char(id, name), store) }));
  for (let i = 0; i < 100 && !ws.got.some((m) => m.t === 'welcome' || m.t === 'reject'); i++) await wait(10);
  return ws;
}
const welcomed = (ws: FakeWs) => ws.got.some((m) => m.t === 'welcome');
const playerOf = (code: string, id: string) => [...rooms.get(code)!.room.world.players.values()].find((p) => p.character?.id === id)!;

// Ann starts Test Town; Bob joins. Ann owns a place with cash in its safe; Bob has a thing in his
// deposit box and a car of his own.
const ann = await enter('dg-ann', 'Ann', 'DLGA', { create: true });
const bob = await enter('dg-bob', 'Bob', 'DLGA');
check(welcomed(ann) && welcomed(bob), 'Ann starts a game and Bob joins it');
const town = rooms.get('DLGA')!.room;
const prop = town.world.city.properties.findIndex((p, i) => i > 0 && !town.econ.owners.has(i) && !!p);
town.econ.owners.set(prop, 'character:dg-ann');
town.business.safes.set(prop, 7_000);
town.items.stashes.deposit('character:dg-bob', [{ u: 1, i: 0, n: 1, bought: true } as never]);
const model = VEHICLES.find((v) => !v.comesWhenCalled)!.id;
town.world.registry.adopt([{ vin: 'dg-car', model, color: 0, hp: 100, angle: 0, at: { x: 1, y: 1 }, parked: { x: 1, y: 1 },
  owner: 'player:character:dg-bob', taken: false, reported: false, disguised: false } as never]);
await town.persist();

// 1. Nobody deletes a game with players in it; only its host deletes it.
const busy = await lobby.deleteGame('DLGA', 'dg-ann', 'Test Town');
check(!!busy && /right now/.test(busy) && saved('DLGA'), `a game with players in it can't be deleted (${busy})`);
ann.emit('close'); bob.emit('close');
await wait(20);
const notHost = await lobby.deleteGame('DLGA', 'dg-bob', 'Test Town');
check(!!notHost && /host/.test(notHost) && saved('DLGA'), `Bob, who only joined, can't delete it (${notHost})`);
check((await store.aboutGames('dg-bob', ['DLGA'])).hosted.length === 0 && (await store.aboutGames('dg-ann', ['DLGA'])).hosted[0] === 'DLGA', 'Ann is its host, Bob isn\'t');

// 2. Ann deletes it, empty: the saves and the running world go, and the code with them.
const done = await lobby.deleteGame('DLGA', 'dg-ann', 'Test Town');
await settled();
check(done === null, `Ann, its host, deletes it once it's empty${done ? ` (${done})` : ''}`);
check(!saved('DLGA') && !rooms.has('DLGA'), 'its saves are gone and it\'s not running');
check((await store.aboutGames('dg-bob', ['DLGA'])).gone[0] === 'DLGA', 'everyone\'s lists learn it was deleted');
const back = await enter('dg-bob', 'Bob', 'DLGA', { resume: true });
check(!welcomed(back) && back.got.some((m) => m.t === 'reject' && /deleted/.test(m.reason ?? '')) && !saved('DLGA'), 'going back into it is refused, and doesn\'t open it again');
back.emit('close');
const again = await enter('dg-cat', 'Cat', 'DLGA', { create: true });
check(!rooms.has('DLGA') || rooms.get('DLGA')!.room !== town, 'its code isn\'t opened again as the old world');
again.emit('close');
await wait(20);

// 3. What they bought turns up in the next game each joins.
const ann2 = await enter('dg-ann', 'Ann', 'DLGB', { create: true });
const annNow = playerOf('DLGB', 'dg-ann');
check(annNow.bank >= 7_000 && ann2.got.some((m) => m.t === 'msg' && /^Test Town was deleted: .*refunded/.test(m.text ?? '')), `Ann's place is refunded into her bank ($${annNow.bank.toLocaleString('en-US')}), and she's told`);
const bob2 = await enter('dg-bob', 'Bob', 'DLGB');
const next = rooms.get('DLGB')!.room;
const box = next.items.stashes.save().find(([k]) => k.startsWith('character:dg-bob|deposit|'));
check(!!box && box[1].length === 1, 'Bob\'s bought thing is in his safe deposit box there');
const car = next.world.registry.find('dg-car');
check(!!car && !!car.stored && car.owner === 'player:character:dg-bob', 'and his car is in storage there');
check(bob2.got.filter((m) => m.t === 'msg' && /^Test Town was deleted/.test(m.text ?? '')).length === 2, 'he\'s told about both');
await next.persist();
await settled();
check(store.unrecorded('dg-ann').length === 0 && store.unrecorded('dg-bob').length === 0, 'each is handed over once (the save that took them in records it)');
const third = await enter('dg-ann', 'Ann', 'DLGC', { create: true });
// (Her bank is the server's now: the refund goes with her, once, and isn't paid again.)
check(playerOf('DLGC', 'dg-ann').bank === annNow.bank && !third.got.some((m) => m.t === 'msg' && /was deleted/.test(m.text ?? '')),
  `and not again in another game (her bank $${playerOf('DLGC', 'dg-ann').bank.toLocaleString('en-US')} comes with her, paid once)`);

console.log(failures ? `${failures} check(s) failed` : 'all delete-games checks passed');
process.exit(failures ? 1 : 0);
