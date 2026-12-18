// The real bookmark, connection boundary, pre-paint script and title pose; no server or live saves.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three';
import { calendarDayOf, calendarFor, dateOf, setDaysPerMonth } from '../src/shared/calendar';
import { installUniverse, RULES } from '../src/shared/packs';
import { DEFAULT_UNIVERSE, loadUniverse } from '../src/universes';
import { defaultSettings } from '../src/shared/roomSettings';
import type { S2C } from '../src/shared/protocol';
import { LAST_WORLD_KEY, LastWorldRecorder, readLastWorld, titleUniverse, titleWorld } from '../src/client/front/lastWorld';

class MemoryStorage {
  data = new Map<string, string>();
  writes = 0;
  getItem(k: string): string | null { return this.data.get(k) ?? null; }
  setItem(k: string, v: string): void { this.writes++; this.data.set(k, v); }
}
const memory = new MemoryStorage();
const doc = Object.assign(new EventTarget(), { hidden: false, documentElement: { dataset: {} as Record<string, string> } });
const win = new EventTarget();
Object.assign(globalThis, { localStorage: memory, document: doc, window: win,
  location: { protocol: 'http:', host: 'example.invalid', search: '' } });
const welcome = (cd: number, dpm = 0, room = 'JULY', seed = 12345): S2C => ({ t: 'welcome', id: 1, room, seed, maxPlayers: 6, cd, dpm });
const snapshot = (cd: number, gt: number): S2C => ({ t: 's', cd, gd: 0, gt } as S2C);
const july = calendarDayOf(2027, 7, 17, calendarFor(0));
const december = calendarDayOf(2028, 12, 31, calendarFor(0));
const put = (x: unknown) => memory.setItem(LAST_WORLD_KEY, JSON.stringify(x));

// New visits have the existing fallback, without creating any bookmark or changing room defaults.
assert.equal(readLastWorld(), null);
assert.equal(titleUniverse(''), 'bayhaven');
const first = titleWorld(null, new Date(2026, 11, 8));
assert.equal(first.season, 'winter'); assert.equal(first.room, ''); assert.equal(first.seed, RULES.citySeed);
assert.equal(memory.writes, 0);
let now = 0;
const remember = new LastWorldRecorder(memory, () => now);
remember.receive(snapshot(july, 100)); remember.receive({ t: 'reject', reason: 'Missing save' }); remember.flush();
assert.equal(readLastWorld(), null, 'snapshots/rejections before welcome do not replace the bookmark');
remember.receive(welcome(july));
assert.equal(readLastWorld()!.season, 'summer');
remember.receive(snapshot(july, 23 * 60 + 17));
assert.equal(readLastWorld()!.minutes, 1397, 'the first real clock is persisted immediately');
const baselineWrites = memory.writes;
for (let i = 0; i < 75; i++) { now += 60; remember.receive(snapshot(july, 1397 + i / 100)); }
assert.equal(memory.writes, baselineWrites, 'clock snapshots do not write at the network frame rate');
now = 5001; remember.receive(snapshot(july, 1399));
assert.equal(memory.writes, baselineWrites + 1);
remember.receive(snapshot(july, 1400)); remember.flush();
assert.equal(readLastWorld()!.minutes, 1400, 'exiting flushes the latest observed clock');
const again = titleWorld();
assert.equal(again.cd, july); assert.equal(again.dpm, 0); assert.equal(again.seed, 12345);
assert.equal(again.season, 'summer'); assert.equal(again.minutes, 1400);
console.log('PASS joined-world bookmark, real-month mismatch, clock throttling and exit flush');

// Runtime calendar changes must keep cd and dpm together (a fixed calendar changes offset meaning).
const fixed = calendarDayOf(2028, 5, 11, calendarFor(14));
remember.receive({ t: 'settings', settings: { ...defaultSettings(), daysPerMonth: 14 }, cd: fixed });
assert.equal(titleWorld().season, 'spring'); assert.equal(titleWorld().dpm, 14); assert.equal(titleWorld().cd, fixed);
remember.receive({ t: 'settings', settings: { ...defaultSettings(), daysPerMonth: 0 }, cd: december });
remember.receive(snapshot(december + 1, 1));
assert.equal(dateOf(titleWorld().cd, 0, calendarFor(titleWorld().dpm)).year, 2029);
assert.equal(titleWorld().minutes, 1, 'midnight/date rollover persists immediately');
const beforeBadJoin = memory.getItem(LAST_WORLD_KEY);
const rejected = new LastWorldRecorder(memory);
rejected.receive({ t: 'reject', reason: 'Full' }); rejected.flush();
assert.equal(memory.getItem(LAST_WORLD_KEY), beforeBadJoin);
console.log('PASS live month-length changes, midnight/year rollover and failed-join preservation');

// The same shape is validated without modules in index.html, before any artwork can paint.
const html = readFileSync(new URL('../src/client/index.html', import.meta.url), 'utf8');
const inline = /<script>([\s\S]*?)<\/script>/.exec(html)![1];
const splash = (storage: unknown, search = '') => {
  const document = { documentElement: { dataset: {} as Record<string, string> } };
  runInNewContext(inline, { localStorage: storage, location: { search }, document, URLSearchParams,
    Date: class extends Date { getMonth() { return 11; } } });
  return document.documentElement.dataset;
};
remember.receive(welcome(july)); remember.receive(snapshot(july, 600));
const good = readLastWorld()!;
assert.equal(splash(memory).splashSeason, 'summer', 'the very first splash is July, even on a December host clock');
assert.equal(splash(memory).splashWorld, 'bayhaven');
for (const bad of [null, [], {}, { ...good, v: 2 }, { ...good, universe: 'constructor' },
  { ...good, cd: null }, { ...good, cd: 1.5 }, { ...good, cd: 1e15 }, { ...good, seed: '12345' },
  { ...good, room: '../SAVE' }, { ...good, dpm: 32 }, { ...good, dpm: -1 },
  { ...good, minutes: 1440 }, { ...good, minutes: '720' }, { ...good, season: 'bad' }]) {
  put(bad); assert.equal(readLastWorld(), null, JSON.stringify(bad));
  assert.equal(splash(memory).splashSeason, 'winter', JSON.stringify(bad));
}
memory.setItem(LAST_WORLD_KEY, '{broken'); assert.equal(readLastWorld(), null); assert.equal(splash(memory).splashSeason, 'winter');
const blocked = { getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); } };
assert.equal(readLastWorld(blocked), null); assert.equal(splash(blocked).splashSeason, 'winter');
const cannotSave = new LastWorldRecorder(blocked); cannotSave.receive(welcome(july)); cannotSave.receive(snapshot(july, 5)); cannotSave.flush();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw Error('private browser'); } });
assert.equal(readLastWorld(), null); assert.doesNotThrow(() => new LastWorldRecorder().receive(welcome(july)));
Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: memory });
console.log('PASS first-paint script, malformed/unknown records and blocked or exhausted browser storage');

// Different calendar origins (Redrock starts in April 1885) cannot be read as Bayhaven dates.
installUniverse(await loadUniverse('redrock'));
const redDate = calendarDayOf(1886, 8, 3, calendarFor(7));
const red = new LastWorldRecorder(memory);
red.receive(welcome(redDate, 7, 'WEST', 789)); red.receive(snapshot(redDate, 350));
assert.equal(titleUniverse(''), 'redrock'); assert.equal(titleUniverse('?u=bayhaven'), 'bayhaven');
assert.equal(splash(memory).splashWorld, 'redrock'); assert.equal(splash(memory).splashSeason, 'summer');
assert.equal(splash(memory, '?u=bayhaven').splashSeason, 'winter', 'explicit different world uses its own fallback');
assert.equal(titleWorld().cd, redDate); assert.equal(titleWorld().minutes, 350);
installUniverse(DEFAULT_UNIVERSE);
assert.equal(titleWorld().room, '', 'explicitly installed other universe cannot inherit a foreign calendar');
assert.equal(titleUniverse('?u=constructor'), 'redrock');
assert.match(html, /data-splash-world="redrock"[^\n]*--splash-art: none/);
assert.match(html, /data-splash-world="dallas"[^\n]*--splash-art: none/);
put(good);
console.log('PASS universe persistence, explicit URL overrides and no cross-universe calendar contamination');

// Exercise the production connection's receipt and lifecycle hooks, not just the storage helper.
class FakeSocket extends EventTarget {
  static latest: FakeSocket;
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_url: string) { super(); FakeSocket.latest = this; }
  send(_data: string): void {}
  receive(m: S2C): void { this.onmessage?.({ data: JSON.stringify(m) }); }
  close(): void { this.readyState = 3; this.dispatchEvent(new Event('close')); this.onclose?.(); }
}
Object.assign(globalThis, { WebSocket: FakeSocket });
const { Connection } = await import('../src/client/net/connection');
// (No guests now: a character of this browser's account, named by id in the hello.)
const guest = { id: 'a1b2c3d4e5f60718', universe: 'bayhaven', name: 'Guest', look: {}, created: 0, lastPlayed: 0, cash: 0, bank: 0, garage: [], felonies: {}, deaths: 0, respect: {} } as unknown as import('../src/shared/packs').CharacterSave;
const conn = new Connection(guest, 'JULY', false), socket = FakeSocket.latest;
socket.receive(welcome(july)); socket.receive(snapshot(july, 700));
assert.equal(titleWorld().minutes, 700, 'guests and buffered messages update the bookmark before Game subscribes');
socket.receive(snapshot(july, 701)); win.dispatchEvent(new Event('pagehide'));
assert.equal(titleWorld().minutes, 701);
socket.receive(snapshot(july, 702)); doc.dispatchEvent(new Event('visibilitychange'));
assert.equal(titleWorld().minutes, 702);
socket.receive(snapshot(july, 703)); conn.close();
assert.equal(titleWorld().minutes, 703);
const conn2 = new Connection(guest, 'JULY', false), socket2 = FakeSocket.latest;
let remoteClosed = false; conn2.onClose = () => { remoteClosed = true; };
socket2.receive(welcome(july)); socket2.receive(snapshot(july, 704)); socket2.receive(snapshot(july, 705)); socket2.close();
assert.equal(titleWorld().minutes, 705, 'remote disconnect flushes as well as explicit close');
assert.equal(remoteClosed, true, 'the ordinary disconnect callback still runs');
const saved = memory.getItem(LAST_WORLD_KEY);
const failed = new Connection(guest, 'FAIL', false); FakeSocket.latest.receive({ t: 'reject', reason: 'No save' }); failed.close();
assert.equal(memory.getItem(LAST_WORLD_KEY), saved);
console.log('PASS real Connection: buffered welcome/snapshots, guest, refresh, hidden tab, explicit exit and disconnect');

// A travel receipt hands off to launch in this document even without storage.
let destination='',hash='';
Object.assign(globalThis,{history:{replaceState(_state:unknown,_title:string,url:string){hash=url;}}});
const travel=new Connection(guest,'JULY',false), out=FakeSocket.latest;
travel.onClose=()=>assert.fail('normal disconnect handler ran during travel');
travel.onTravel=code=>{destination=code;};
out.receive({t:'travel',code:'NEXT'});
assert.equal(out.readyState,3);
assert.equal(destination,'NEXT');
assert.equal(hash,'#NEXT');
console.log('PASS town handoff closes the old socket without a page reload');

// Run the actual title pose with rendering boundaries stubbed. Correct calendar AND clock must reach
// the sun/seasonal hooks before the first draw; start() must request the remembered city seed.
const { Backdrop } = await import('../src/client/front/backdrop');
const final = titleWorld(); setDaysPerMonth(final.dpm);
const backdrop = new Backdrop({} as HTMLCanvasElement, { style: {} } as HTMLElement, {} as never);
const internal = backdrop as unknown as { run(seed: number): Promise<void>; pose(cs: unknown, dt: number): void; shot: unknown };
let requested = -1;
internal.run = async (seed) => { requested = seed; };
await backdrop.start(); assert.equal(requested, final.seed);
internal.shot = { from: () => new THREE.Vector3(0, 100, 0), at: () => new THREE.Vector3(), focus: { x: 0, y: 0 } };
let lit = -1, month = -1, yearAtLight = -1;
const stage = { camera: new THREE.PerspectiveCamera(34), stars: { yearT: -1 },
  lighting: { night: 0, gloom: 0 }, sun: { shadow: { needsUpdate: false } }, fitShadow() {},
  setTime(minutes: number) { lit = minutes; yearAtLight = this.stars.yearT; } };
const cs = { stage, ground: { update() {} }, meshes: { uniforms: { uNight: { value: 0 } } },
  water: { update() {} }, holiday: { update(m: number) { month = m; } }, rinks: { update() {} } };
internal.pose(cs, 1);
assert.equal(month, 7); assert.equal(lit, 705);
assert.equal(yearAtLight, dateOf(july, 705, calendarFor(0)).yearT);
internal.pose(cs, 1); assert.equal(lit, 705, 'saved preview does not advance the server clock while in menus');
console.log('PASS title city seed and first-frame season, sun/year and clock from the remembered world');

// Wiring guards: the boot installs the preview calendar before loading menu/season modules; reconnect
// must not flash back to the real-world season, and a failed create must restore the menu artwork.
const boot = readFileSync(new URL('../src/client/main.ts', import.meta.url), 'utf8');
assert.ok(boot.indexOf('setDaysPerMonth(preview.dpm)') < boot.indexOf("await import('./lobby')"));
const launch = readFileSync(new URL('../src/client/front/launch.ts', import.meta.url), 'utf8');
assert.match(launch, /splashSeason = g \? seasonOf\(g.month \?\? realMonth\(\)\) : menuSeason/);
assert.match(launch, /splashSeason = menuSeason/);
assert.equal(defaultSettings().daysPerMonth, calendarFor().daysPerMonth, 'the remembered page calendar cannot change new-game defaults');
console.log('PASS boot calendar ordering, new-game defaults and launch/reject splash restoration guards');
setDaysPerMonth(undefined);
console.log('All last-world checks passed.');
