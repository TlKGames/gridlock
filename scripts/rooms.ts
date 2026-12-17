// Headless check that games persist on the server with nobody hosting: a room is saved as it's
// played; after everyone leaves and the server lets it go (or restarts), any member can open it
// again by its code, alone, and finds it as it was (property, the clock). Saves from an older
// version or another universe are left alone. Then the server's way: a room in its own worker
// thread with its universe installed, and a page from another universe sent to the right one.
// `npx tsx scripts/rooms.ts`
export {};
import { breakdown } from './stallTrace';
import type { RoomPerformance } from '../src/shared/protocol';
const { hi } = await import('./players');
const { Lobby } = await import('../src/server/lobby');
const { SAVE_VERSION } = await import('../src/server/persist');
const { loadRoom, saveRoom, savedUniverse } = await import('./saveStore');
const { PROTOCOL_VERSION } = await import('../src/shared/protocol');
const { UNIVERSE } = await import('../src/shared/packs');
const { loadAllUniverses } = await import('../src/universes');
const UNIVERSE_ID = UNIVERSE.id;

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A stand-in browser socket: what the server sends, and a way to say hello and hang up. */
function socket() {
  const handlers: Record<string, (d?: unknown) => void> = {};
  const got: { t: string; [k: string]: unknown }[] = [];
  const ws = { OPEN: 1, readyState: 1, bufferedAmount: 0, send: (d: string) => got.push(JSON.parse(d)), close: () => handlers.close?.(), on: (e: string, f: (d?: unknown) => void) => { handlers[e] = f; } };
  return { ws, got, say: (m: unknown) => handlers.message?.(JSON.stringify(m)), hangUp: () => handlers.close?.() };
}
/** Until the lobby has answered a hello (it reads the store first). */
const answered = async (s: { got: { t: string }[] }) => { for (let i = 0; i < 200 && !s.got.some((m) => m.t === 'welcome' || m.t === 'reject'); i++) await wait(25); };
const character = (id: string, name: string) => ({ id, universe: UNIVERSE_ID, name, look: {}, created: 1, lastPlayed: 1, cash: 50_000, bank: 0, garage: [], felonies: {}, deaths: 0, respect: {} });
/** (`name` is the character's; a hello names the character by its account's key and its id.) */
const hello = (_name: string, room: string, create: boolean, char: { name?: string; [k: string]: unknown }, extra: object = {}) =>
  ({ t: 'hello', v: PROTOCOL_VERSION, universe: UNIVERSE_ID, room, create, ...hi(char), ...extra });

type Hosted = { room: { econ: { owners: Map<number, string> }; world: { gameMinutes: number }; persist(): void; stop(): void; emptySince: number } };
const lobby = new Lobby();
const rooms = (lobby as unknown as { rooms: Map<string, Hosted> }).rooms;

// Ana creates a game; Bo joins it; Ana owns a property; both leave.
const ana = socket();
lobby.attach(ana.ws as never);
ana.say(hello('Ana', '', true, character('ana1', 'Ana')));
await answered(ana);
const code = [...rooms.keys()][0];
check(!!code && !ana.got.some((m) => m.t === 'reject'), `Ana creates game ${code}`);
const bo = socket();
lobby.attach(bo.ws as never);
bo.say(hello('Bo', code, false, character('bo1', 'Bo')));
await answered(bo);
check(!bo.got.some((m) => m.t === 'reject'), 'Bo joins it by its code');
const room = rooms.get(code)!.room;
room.econ.owners.set(3, 'character:ana1');
room.world.gameMinutes = 777;
ana.hangUp(); bo.hangUp();
room.stop();
check(loadRoom(code)?.owners.some(([id, who]) => id === 3 && who === 'character:ana1') === true, 'leaving saves the room: who owns what');

// The server lets the empty room go (as it does after ten idle minutes, or a restart).
room.emptySince = 0;
(lobby as unknown as { reap(): void }).reap();
await wait(100);
check(!rooms.has(code), 'the empty room is unloaded from the server');

// Next day Bo comes back alone, Ana offline: the room opens again from its save.
const bo2 = socket();
lobby.attach(bo2.ws as never);
bo2.say(hello('Bo', code, false, character('bo1', 'Bo'), { resume: true }));
await answered(bo2);
const again = rooms.get(code)?.room;
check(!!again && !bo2.got.some((m) => m.t === 'reject'), 'Bo reopens it alone; nobody hosts it');
check(again?.econ.owners.get(3) === 'character:ana1' && Math.floor(again.world.gameMinutes) === 777, "and finds it as it was: Ana's property, the clock");
bo2.hangUp(); again?.stop();
// Joining by its code (not Continue) opens it too.
const bo3 = socket();
lobby.attach(bo3.ws as never);
rooms.delete(code);
bo3.say(hello('Bo', code, false, character('bo1', 'Bo')));
await answered(bo3);
check(rooms.has(code) && !bo3.got.some((m) => m.t === 'reject'), 'joining by its code opens a saved room too');
bo3.hangUp(); rooms.get(code)?.room.stop();
// A code that was never played is still refused.
const eve = socket();
lobby.attach(eve.ws as never);
eve.say(hello('Eve', 'ZZZZ', false, character('eve1', 'Eve')));
await answered(eve);
check(eve.got.some((m) => m.t === 'reject'), 'an unknown code is refused');

// Saves from an older version or another universe aren't loaded.
const base = loadRoom(code)!;
saveRoom('OLDV', { ...base, version: 1 as never });
saveRoom('WEST', { ...base, universe: 'dustwater' });
check(loadRoom('OLDV') === null && loadRoom('WEST') === null && base.version === SAVE_VERSION, 'older-version and other-universe saves are left alone');
check(savedUniverse('WEST') === 'dustwater' && savedUniverse(code) === UNIVERSE_ID, 'the lobby can still tell which universe a save is from');
// Another universe's character isn't let in.
const tex = socket();
lobby.attach(tex.ws as never);
tex.say(hello('Tex', code, false, { ...character('tex1', 'Tex'), universe: 'dustwater' }));
await answered(tex);
check(tex.got.some((m) => m.t === 'reject'), "a character from another universe can't join");
// A page running another universe is told which universe the room is in.
const lost = socket();
lobby.attach(lost.ws as never);
lost.say({ ...hello('Lost', 'WEST', false, character('lost1', 'Lost')), universe: UNIVERSE_ID });
await answered(lost);
check(lost.got.some((m) => m.t === 'reject' && m.universe === 'dustwater'), 'joining a room from the wrong universe says which universe it is in');

// Reconstruction uses the end of each room phase and the beginning of each
// nested operation. A collection spanning two labels must be apportioned once.
const recorded = breakdown([
  { at: 0, cpu: 0 }, { at: 2, cpu: 1, subject: 1, operation: 'Collect vehicles and riders' },
  { at: 7, cpu: 5, subject: 1, operation: 'JSON encoding' }, { at: 12, cpu: 10, phase: 'Snapshots' },
  { at: 15, cpu: 11, phase: 'Persistence' }, { at: 15.2, cpu: 11.1, phase: 'After final phase' },
], [{ startTime: 6, duration: 4 }, { startTime: 8, duration: 5 }]);
const snapshot = recorded.phases[0];
check(recorded.ms === 15.2 && recorded.cpuMs === 11.1 && recorded.gcMs === 7 &&
  snapshot.ms === 12 && snapshot.gcMs === 6 && recorded.phases[1].gcMs === 1 &&
  snapshot.operations?.map(o => o.ms).join() === '2,5,5' &&
  snapshot.operations.map(o => o.gcMs).join() === '0,1,5', 'stall trace accounts for every phase, operation and overlapping GC interval');
check(breakdown([{ at: 0 }, { at: 4, phase: 'Towing' }], []).cpuMs === undefined,
  'a missing thread CPU clock leaves its time unavailable');

// The server's way: rooms in worker threads, each with its universe installed.
const server = new Lobby({ universes: await loadAllUniverses() });
const srooms = (server as unknown as { rooms: Map<string, { size: number; close(): void }> }).rooms;
const cy = socket();
const workerStart = performance.now();
server.attach(cy.ws as never);
cy.say(hello('Cy', '', true, character('cy1', 'Cy')));
for (let i = 0; i < 100 && !cy.got.some((m) => m.t === 'welcome' || m.t === 'reject'); i++) await wait(100);
console.log('Worker hello to reply ms', (performance.now() - workerStart).toFixed(1), '(100 × 100 ms polling limit)');
const wcode = [...srooms.keys()][0];
check(cy.got.some((m) => m.t === 'welcome'), `a room runs in a worker thread (${wcode}) and seats a character`);
for (let i = 0; i < 30 && !cy.got.some((m) => m.t === 's'); i++) await wait(100);
check(cy.got.some((m) => m.t === 's'), 'and its snapshots come back over the thread');
for (let i = 0; i < 30 && !cy.got.some(m => m.t === 'perf'); i++) await wait(100);
const sample = cy.got.find(m => m.t === 'perf')?.room as RoomPerformance | undefined;
check(!!sample?.worstPhase?.name && sample.worstPhase.ms > 0 && sample.worstPhase.ms <= sample.worstMs,
  'the worker reports the dominant phase of the slowest tick');
check(!!sample && (sample.gcMs ?? -1) >= 0 && (sample.gapMs ?? 0) > 0 &&
  (sample.cpuMs === undefined || sample.cpuMs >= 0), 'worker reports GC and timer peaks, with thread CPU where available');
for (let i = 0; i < 20 && srooms.get(wcode)!.size !== 1; i++) await wait(100);
check(srooms.get(wcode)!.size === 1, 'the lobby knows who is in it');
cy.hangUp();
await wait(300);
await srooms.get(wcode)!.close();
check(savedUniverse(wcode) === UNIVERSE_ID && loadRoom(wcode) !== null, 'closing the worker room saves it (gzipped in its thread), tagged with its universe');

console.log(failures ? `${failures} check(s) failed` : 'all room persistence checks passed');
process.exit(failures ? 1 : 0);
