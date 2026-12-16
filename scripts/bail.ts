// Headless check of bail (server game/systems/bail.ts, shared/hardcore.ts bailFor): a prisoner's bail
// from their charges and sentence; another player posts it at a bail bonds counter, the prisoner walks
// out with their things back once and is told who paid, the money moves, and full bail comes back to
// the payer when the sentence would have ended; a bondsman's cut by phone is kept; a prisoner posts
// their own from the bank (not without the money); with the game's Bail setting off there's none.
// `npx tsx scripts/bail.ts`
export {};
import { rmSync } from 'node:fs';
const DATA = 'data-smoke/bail';
process.env.GRIDLOCK_DATA = DATA;
rmSync(DATA, { recursive: true, force: true });
const { sanitizeCharacter } = await import('../src/server/characters');
const { Room } = await import('../src/server/room');
const { Mode } = await import('../src/shared/protocol');
const { RULES, SERVICES, UNIVERSE, weaponIndex } = await import('../src/shared/packs');
const { bust } = await import('../src/server/game/systems/players');
const { GAME_DAY_MS, bailFor, bondFor } = await import('../src/shared/hardcore');
const { verbOf } = await import('../src/shared/verbs');
const { giveGun } = await import('../src/server/game/items/gearGuns');
const { saveGear } = await import('../src/server/game/items/gearSave');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

type Sent = { t: string; [k: string]: unknown };
const room = new Room('BAIL', RULES.citySeed);
room.stop();
const w = room.world;
// Preserve timer-based bail coverage for towns without a clerk. See court-calendar for Bayhaven.
const clerk = w.city.services.find(s => s.verb === 'court');
if (clerk) clerk.counter = undefined;
const make = (id: string, name: string, cash: number, bank: number) => sanitizeCharacter({ id, universe: UNIVERSE.id, name, look: {}, created: 1, lastPlayed: 1, cash, bank, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {}, rules: { jailTime: true } })!;
const join = (id: string, name: string, cash = 0, bank = 0) => {
  const sent: Sent[] = [];
  const pl = room.join('x', { send: (s: string) => sent.push(JSON.parse(s)), close: () => {} }, make(id, name, cash, bank));
  if (typeof pl === 'string') throw new Error(pl);
  return { pl, sent };
};
type J = ReturnType<typeof join>;
const notes = (j: J) => j.sent.filter((m) => m.t === 'msg' || m.t === 'notify').map((m) => String(m.text ?? ''));
const tick = (n: number) => { for (let i = 0; i < n; i++) room.tick(); };
const jail = (j: J, wanted: number, pending: Record<string, number>) => {
  j.pl.wanted = wanted; j.pl.pending = pending;
  bust(w, j.pl, w.peds.get(j.pl.pid)!);
  for (let i = 0; i < 400 && j.pl.mode === Mode.Busted; i++) room.tick();
  tick(35); // the inmates list goes out on the second
};
const pistols = (g: ReturnType<typeof saveGear>) => JSON.stringify(g).split('"g":"pistol"').length - 1;
const lastInside = (j: J) => [...j.sent].reverse().find((m) => m.t === 'inside')?.list as [number, string, number, number][] | undefined;

// A in jail with a pistol held at the desk; B free with money.
const a = join('bailA', 'Alice Price', 0, 0), b = join('bailB', 'Bruno Hale', 40000, 10000);
giveGun(a.pl.gear, w.peds.get(a.pl.pid)!, weaponIndex('pistol'), 30, true);
jail(a, 2, { assault: 2, robbery: 1 });
const sentence = (a.sent.find((m) => m.t === 'fate' && (m.fate as { jail?: unknown })?.jail)?.fate as { jail: Parameters<typeof bailFor>[0] }).jail;
const bail = bailFor(sentence)!;
const r = RULES.bail!;
check(bail === Math.round((r.base + r.perDay * sentence.days + 2 * 500 + 3000) / 50) * 50, `bail from the charges and the sentence: ${sentence.days} days, $${bail}`);
check(!!a.pl.jailed && a.pl.jailed.bail === bail, 'the prisoner carries it');
const list = lastInside(b);
check(!!list && list.some(([id, name, amt]) => id === a.pl.id && name === 'Alice Price' && amt === bail), 'everyone is told who is doing time and their bail');

// B tries from the street: refused. At the counter: posted.
const office = w.city.services.find((s) => verbOf(SERVICES[s.spec].verb)?.bail);
check(!!office, `this town has a bail bonds office (${office?.name})`);
room.onMessage(b.pl, { t: 'bail', who: a.pl.id, bond: false, place: office!.id });
check(!!a.pl.jailed, 'not from across town');
const bp = w.peds.get(b.pl.pid)!, at = office!.counter ?? office!;
bp.body.x = at.x; bp.body.y = at.y;
const cash0 = b.pl.cash, bank0 = b.pl.bank;
room.onMessage(b.pl, { t: 'bail', who: a.pl.id, bond: false, place: office!.id });
check(!a.pl.jailed, 'posted at the counter: the prisoner is out');
check(b.pl.cash === cash0 - bail && b.pl.bank === bank0, `the money moved: cash $${cash0} → $${b.pl.cash}`);
check(notes(a).some((t) => t.includes('Bruno Hale posted your bail')), 'the prisoner is told who paid');
check(pistols(saveGear(a.pl.gear)) === 1 && w.peds.get(a.pl.pid)!.weapons.some((h) => h.w === weaponIndex('pistol')), 'their things back, once');
check(a.sent.some((m) => m.t === 'fate' && !(m.fate as { jail?: unknown })?.jail), 'the sentence comes off their card (saved)');
tick(35);
check(!lastInside(b)?.length, 'and off everyone\'s list');
// Full bail comes back when the sentence would have ended.
const real = Date.now;
Date.now = () => real() + sentence.days * GAME_DAY_MS + 5000;
tick(35);
Date.now = real;
check(b.pl.bank === bank0 + bail, `full bail came back to the payer's bank ($${b.pl.bank})`);

// By phone, through a bondsman: the cut, kept.
jail(a, 1, { vehicleTheft: 1 });
const bail2 = a.pl.jailed!.bail!, bank1 = b.pl.bank;
bp.body.x = 300; bp.body.y = 300;
room.onMessage(b.pl, { t: 'bail', who: a.pl.id, bond: true });
check(!a.pl.jailed && b.pl.bank === bank1 - bondFor(bail2), `a bondsman by phone: $${bondFor(bail2)} of $${bail2} from the bank, and out`);
Date.now = () => real() + 15 * GAME_DAY_MS;
tick(35);
Date.now = real;
check(b.pl.bank === bank1 - bondFor(bail2), 'the bondsman keeps his cut');

// Self-bail from the bank: not without the money; then with it.
jail(a, 1, {});
const own = a.pl.jailed!.bail!;
room.onMessage(a.pl, { t: 'bail', who: a.pl.id, bond: false });
check(!!a.pl.jailed, 'no money in the bank: still inside');
a.pl.bank = own + 100;
room.onMessage(a.pl, { t: 'bail', who: a.pl.id, bond: false });
check(!a.pl.jailed && a.pl.bank === 100, 'self-bail from the bank: out');

// The host's Bail setting off: every sentence is served.
w.settings.bail = false;
jail(a, 1, {});
a.pl.bank = 1e6;
room.onMessage(a.pl, { t: 'bail', who: a.pl.id, bond: true });
check(!!a.pl.jailed, 'Bail off: no bail');
check(!lastInside(b)?.length, 'and nobody is listed');
w.settings.bail = true;

console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
