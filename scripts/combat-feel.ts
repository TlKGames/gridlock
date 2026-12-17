// Headless checks of the server side of the on-foot combat pass (C1): a player's aim climbs and their
// cone opens with sustained fire and moving, and settles back (shared/sim/recoil.ts, combat/gunAim.ts); a weapon
// just changed to isn't fired till it's up (systems/players.ts RAISE_S); kill notices keep a gang's
// name as written and say "a" or "an" (combat/damage.ts aPed); a gun dropped where you stand isn't
// picked straight back up (items/loot.ts leftWhereDropped). `npx tsx scripts/combat-feel.ts`
export {};
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-feel-'));
process.env.GRIDLOCK_DATA = dir;
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { Room } = await import('../src/server/room');
const { FACTIONS, PEDS, RULES, WEAPONS, ped, weaponIndex } = await import('../src/shared/packs');
const { giveWeapon, spawnPed, removePed } = await import('../src/server/game/factory');
const { tickWeapon, tryFire } = await import('../src/server/game/combat/fire');
const { aPed, killPed } = await import('../src/server/game/combat/damage');
const { helpUp } = await import('../src/server/game/systems/revive');
const { newRecoil, recoilOf, spreadCone } = await import('../src/shared/sim/recoil');
const { gunsIn } = await import('../src/server/game/items/gearGuns');
const { RAISE_S } = await import('../src/server/game/systems/players');
const { TICK_HZ } = await import('../src/shared/protocol');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

const room = new Room('FEEL', RULES.citySeed);
room.stop();
const pl = room.join('Shooter', { send: () => {}, close: () => {} });
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world, me = w.peds.get(pl.pid)!;
const rifle = weaponIndex('rifle'), pistol = weaponIndex('pistol');
me.wi = giveWeapon(me, rifle, 300);
const dt = 1 / TICK_HZ;

// 1. Sustained fire climbs the aim and opens the cone; both settle back once you stop; moving opens it more.
me.aim = 0;
const rc = recoilOf(WEAPONS[rifle]), run = me.spec.runSpeed;
const cold = spreadCone(newRecoil(), rc, 0, run, false);
for (let t = 0; t < 1; t += dt) { me.trigger = true; tryFire(w, me); tickWeapon(me, dt); }
me.trigger = false;
const r = me.recoil!, hot = r.heat;
check(hot > 0.8, `a second of rifle fire heats the cone (${hot.toFixed(2)})`);
check(r.up > 0.05, `and climbs the aim (${r.up.toFixed(3)} rad)`);
check(spreadCone(r, rc, 0, run, false) > 2 * cold, `hot, shots go ${(spreadCone(r, rc, 0, run, false) / cold).toFixed(2)}x wider`);
for (let t = 0; t < 1; t += dt) tickWeapon(me, dt);
check(r.heat === 0, 'a second after the last shot the cone has settled');
for (let t = 0; t < 2; t += dt) tickWeapon(me, dt);
check(r.up === 0 && r.side === 0, 'three seconds after, the aim is back where it was');
check(spreadCone(r, rc, run, run, false) > 1.6 * cold && spreadCone(r, rc, 0, run, false) === cold, 'running widens it, standing still not');

// 2. A weapon just changed to comes up before it fires.
const pi = giveWeapon(me, pistol, 60);
me.fireCd = 0; me.reloadT = 0;
pl.queue.push([1, 0, 0, 0, 0, 0, 1, pi]); // trigger held as the pistol is chosen
const clip = () => gunsIn(pl.gear).find((t) => t.h.w === pistol)!.h.clip;
const before = clip();
room.tick();
check(me.wi === pi && clip() === before, 'chosen with the trigger held: not fired at once');
for (let i = 0; i < Math.ceil(RAISE_S * TICK_HZ) + 2; i++) { pl.queue.push([2 + i, 0, 0, 0, 0, 0, i % 2, -1]); room.tick(); }
check(clip() < before, `fired once it's up (${RAISE_S} s)`);

// 3. Common roles, acronyms and articles are independent of the active gang names.
check(aPed(ped('cop')) === 'a police officer', 'a police officer');
check(aPed(ped('executive')) === 'an executive', 'an executive');
check(aPed(ped('swat')) === 'a SWAT', 'a SWAT');
check(aPed({ name: 'Elm Street member', properName: true }) === 'an Elm Street member', 'an before a vowel in a proper name');

// 4. A gun dropped where you stand stays there till you've stepped off it.
const u = gunsIn(pl.gear).find((t) => t.h.w === pistol)!.u;
room.items.handle(pl, { t: 'item', op: 'drop', u });
const on = () => [...w.pickups.values()].some((p) => p.weapon === pistol && p.droppedBy === me.id);
const step = () => { room.econ.update(); room.items.update(); };
step(); step();
check(on() && !gunsIn(pl.gear).some((t) => t.h.w === pistol), 'dropped: it lies there, not picked straight back up');
const { x } = me.body;
me.body.x = x + 4; step();
me.body.x = x; step();
check(gunsIn(pl.gear).some((t) => t.h.w === pistol), 'stepped off it and back: picked up');

// 5. Exercise both notification paths with the current roster, including the
// unnamed fallback used when the NPC has no individual name.
const gangs = FACTIONS.filter(f => f.gang);
check(gangs.length === 4, 'all four Bayhaven gangs registered');
const messages: string[] = [];
const notify = w.notify;
w.notify = (kind, text, to) => { if (to === pl) messages.push(kind + ': ' + text); };
pl.actHeld = true;
for (const gang of gangs) {
  const members = PEDS.filter(p => p.behaviour === 'gang' && p.faction === gang.id);
  check(members.length > 0, gang.name + ' has a member');
  for (const spec of members) {
    const target = spawnPed(w, PEDS.indexOf(spec), me.body.x + 0.5, me.body.y, 0, false);
    w.rebuildHashes();
    messages.length = 0;
    killPed(w, target, me);
    helpUp(w, pl, me, RULES.revive.hold);
    const label = (/^[aeiou]/i.test(spec.name) ? 'an ' : 'a ') + spec.name;
    check(messages.includes(`kill: ${pl.name} took out ${label}`), 'kill notice for ' + label);
    check(!target.dead && messages.includes(`info: You got ${label} back on their feet`), 'revive notice for ' + label);
    removePed(w, target);
  }
}
const named = spawnPed(w, PEDS.indexOf(ped('executive')), me.body.x + 0.5, me.body.y);
named.npcName = 'Alex Rivera';
w.rebuildHashes();
killPed(w, named, me);
helpUp(w, pl, me, RULES.revive.hold);
check(messages.includes('info: You got Alex Rivera back on their feet'), 'personal name takes precedence on revival');
pl.actHeld = false;
w.notify = notify;

if (failures) { console.log(`${failures} failed`); process.exit(1); }
console.log('all passed');
