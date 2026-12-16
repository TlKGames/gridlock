// Headless checks of the tuning garage's base (packs CAR_PARTS / GARAGE_MENU, shared/garage.ts, server
// systems/carMods.ts): the catalog and which vehicles take what; a part bought at the body shop is
// fitted, paid for once and free to swap back to; it shows on the car's snapshot row (its look) for
// everyone; a player's own car keeps its parts and paint in the character's save (that car only,
// not their other car of its model), and they're on one car again in another game; a save's junk is dropped; a horse takes only paint.
// `npx tsx scripts/garage.ts`
import { rmSync } from 'node:fs';
process.env.GRIDLOCK_DATA = 'data-smoke/garage';
rmSync('data-smoke/garage', { recursive: true, force: true });
const { Room } = await import('../src/server/room');
const { CAR_PARTS, GARAGE_MENU, RULES, SERVICES, UNIVERSE, VEHICLES, vehicleIndex } = await import('../src/shared/packs');
const { cleanGarageMods, cleanMods, fitted, lookCode, lookOf, menuFor, partsFor } = await import('../src/shared/garage');
const { progressOf, sanitizeCharacter } = await import('../src/server/characters');
const { buildSnapshot } = await import('../src/server/game/systems/snapshot');
const { seatPed, spawnVehicle, unseatPed } = await import('../src/server/game/factory');
const { settle } = await import('../src/server/reset');

let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

// The catalog.
const finishes = CAR_PARTS.filter((p) => p.slot === 'finish');
check(finishes.length >= 6 && finishes.filter((p) => p.stock).length === 1, `paint finishes: ${finishes.map((p) => p.name).join(', ')}`);
check(GARAGE_MENU.map((h) => h.name).join() === 'Paint,Tires,Engine,Suspension,Nitrous,Decals,Armor', 'the menu: Paint, Tires, Engine, Suspension, Nitrous, Decals, Armor');
const sedan = VEHICLES[vehicleIndex('sedan')], horse = VEHICLES.find((v) => v.material === 'flesh' && v.comesWhenCalled)!;
check(menuFor(sedan).some((h) => h.paint) && partsFor(sedan, 'finish').length === finishes.length, 'a sedan takes every finish');
check(partsFor(horse, 'finish').length === 0 && menuFor(horse).every((h) => h.paint), `a ${horse.name} takes paint only`);
check(VEHICLES.some((v) => v.armorable) && VEHICLES.some((v) => !v.armorable && v.material !== 'flesh'), `armor marked on some vehicles (${VEHICLES.filter((v) => v.armorable).map((v) => v.id).join(', ')})`);
check(VEHICLES.some((v) => v.liftable), `lift kits on trucks and SUVs (${VEHICLES.filter((v) => v.liftable).map((v) => v.id).join(', ')})`);

// A character buys a sedan and drives it into the body shop.
const told: string[] = [];
const conn = { send: (m: string) => { const o = JSON.parse(m); if (o.t === 'msg') told.push(o.text); }, close: () => {} };
const char = sanitizeCharacter({ id: 'garage01', universe: UNIVERSE.id, name: 'Tuner', look: {}, created: 1, lastPlayed: 1, cash: 0, bank: 100000, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {} })!;
const room = new Room('GARAGE1', RULES.citySeed);
room.stop();
const pl = room.join('Tuner', conn, char);
if (typeof pl === 'string') throw new Error(pl);
room.stop();
const w = room.world;
w.gameMinutes = 12 * 60;
const me = w.peds.get(pl.pid)!;
const dealer = w.city.services.find((s) => SERVICES[s.spec].verb === 'dealer' && SERVICES[s.spec].stock?.includes('sedan'))!;
const shop = w.city.services.find((s) => SERVICES[s.spec].verb === 'respray')!;
Object.assign(me.body, { x: dealer.x, y: dealer.y });
check(room.econ.buy(pl, 'vehicle', 'sedan', dealer.id) === null, 'bought a sedan');
const other = w.vehicles.get(pl.garageCar)!, otherColor = other.color;
check(room.econ.buy(pl, 'vehicle', 'sedan', dealer.id) === null, 'and a second sedan');
const car = w.vehicles.get(pl.garageCar)!;
const modsOf = (list: { model: string; mods: unknown }[] | undefined, model: string) => list?.find((e) => e.model === model)?.mods as import('../src/shared/garage').CarMods | undefined;
const at = shop.pad ?? shop;
Object.assign(car.body, { x: at.x, y: at.y, vx: 0, vy: 0 });
seatPed(w, me, car, 0);
const buy = (id: string) => room.econ.buy(pl, 'mod', id, shop.id);
const money = () => pl.cash + pl.bank;

// Fitting parts.
const metallic = finishes.find((p) => p.id === 'finish_metallic')!, matte = finishes.find((p) => p.id === 'finish_matte')!, gloss = finishes.find((p) => p.stock)!;
check(fitted(car.spec, car.mods, 'finish') === gloss && lookCode(car.spec, car.mods) === 0, 'it comes in gloss: its look is plain (0)');
let cash = money();
let err = buy(metallic.id);
check(err === null && fitted(car.spec, car.mods, 'finish') === metallic && money() === cash - metallic.price, `metallic fitted for $${metallic.price} (${err ?? 'ok'})`);
const look = lookCode(car.spec, car.mods);
check(look > 0 && lookOf(look).finish === metallic, `its look says metallic (${look})`);
const snap = buildSnapshot(w, pl) as { e?: number[][] };
const row = snap.e?.find((r) => r[0] === car.id);
check(row?.[13] === look, `everyone's snapshot shows it (row[13] = ${row?.[13]})`);
cash = money();
check(buy(matte.id) === null && fitted(car.spec, car.mods, 'finish') === matte && money() === cash - matte.price, 'matte bought next');
cash = money();
check(buy(metallic.id) === null && fitted(car.spec, car.mods, 'finish') === metallic && money() === cash, 'back to metallic for nothing: the car has it');
check(buy(gloss.id) === null && fitted(car.spec, car.mods, 'finish') === gloss && money() === cash, 'and back to gloss, the stock finish, for nothing');
check(buy(metallic.id) === null && money() === cash, 'metallic on again, still free');
check(buy('no_such_part') !== null, 'no such part: refused');
pl.cash = 0; pl.bank = 0;
const chrome = finishes.find((p) => p.id === 'finish_chrome')!;
check(buy(chrome.id) === 'Not enough money.' && fitted(car.spec, car.mods, 'finish') === metallic, 'chrome with no money: refused, metallic stays');
pl.bank = 100000;

// A new coat on your own car goes with it.
const coat = room.econ.buy(pl, 'respray', '3', shop.id);
check(coat === null && car.color === 3 && modsOf(pl.mods, 'sedan')?.color === 3, `a new coat (color 3) is kept with the car (${coat ?? 'ok'})`);
// The pit boxes use the circuit frame, not the office counter or its hours.
const { inPitBox, toWorld } = await import('../src/shared/world/circuit');
const { rating } = await import('../src/shared/race');
const { topRows } = await import('../src/client/hud/garageMenu');
const { withPart } = await import('../src/shared/garage');
const site = w.city.circuits![0];
const raceway = w.city.services.find((s) => s.lot === site.lot && s.spec === site.service)!;
const pitBuy = (id: string) => room.econ.buy(pl, 'mod', id, raceway.id);
const movePit = (u: number, lateral: number) => {
  const [x, y] = toWorld(site, u, lateral);
  Object.assign(car.body, { x, y, vx: 0, vy: 0 });
};
for (const flip of [1, -1] as const) {
  const shifted = { ...site, cx: 430, cy: 800, flip };
  check(inPitBox(shifted, ...toWorld(shifted, 0, 125)) && !inPitBox(shifted, ...toWorld(shifted, 0, 130))
    && !inPitBox(shifted, ...toWorld(shifted, 170, 125)), 'pit lane follows the site, flip ' + flip);
}
check(topRows(sedan, true).every((r) => !r.heading?.paint) && topRows(sedan).some((r) => r.heading?.paint), 'paint only appears at the body shop');
check(['muscle', 'roadster', 'sports', 'supercar'].map((id) => rating(VEHICLES[vehicleIndex(id)])).join() === '235,246,258,298', 'stock ratings match the Speedway design');
const engine = CAR_PARTS.find((p) => p.id === 'engine_1')!;
const preview = rating(sedan, withPart(car.mods, engine));
cash = money();
Object.assign(car.body, raceway.counter ?? { x: raceway.x, y: raceway.y });
check(!!pitBuy(engine.id), 'the office cannot sell parts');
movePit(0, 130);
check(!!pitBuy(engine.id), 'through lane cannot sell parts');
movePit(0, 125);
car.body.vy = -1;
check(!!pitBuy(engine.id), 'moving vehicles cannot tune');
car.body.vy = 0;
seatPed(w, me, car, 1);
check(!!pitBuy(engine.id), 'passengers cannot tune');
seatPed(w, me, car, 0);
check(!!pitBuy(matte.id) && !!room.econ.buy(pl, 'respray', '4', raceway.id) && car.color === 3, 'no paint or finish changes in the pits');
check(money() === cash && rating(sedan, car.mods) < preview, 'refused requests cost nothing and preview alone does not fit parts');
pl.bank = 0;
check(pitBuy(engine.id) === 'Not enough money.', 'pit denies unaffordable parts');
pl.bank = cash;
w.gameMinutes = 3 * 60;
check(pitBuy(engine.id) === null && rating(sedan, car.mods) === preview && money() === cash - engine.price, 'pit opens independently of the office and charges the previewed upgrade once');
cash = money();
check(!pitBuy(engine.id) && !pitBuy('engine_stock') && !pitBuy(engine.id) && money() === cash, 'duplicate and owned refits are free');
w.gameMinutes = 12 * 60;

const saved = progressOf(pl);
check(modsOf(saved.mods, 'sedan')?.fit.finish === metallic.id && !!modsOf(saved.mods, 'sedan')?.own.includes(matte.id), 'the character\'s save has its finish and the parts it owns');
check(saved.mods?.length === 1 && !!saved.mods[0].id && saved.mods[0].id === w.registry.get(car)?.car, 'one entry, for that car (the id its registration has)');
check(!other.mods && !w.registry.get(other)?.mods && other.color === otherColor, 'their other sedan stays as it came: parts are per car, not per model');

// Not in the body shop: nothing done.
Object.assign(car.body, { x: at.x + 200, y: at.y });
Object.assign(me.body, { x: at.x + 200, y: at.y });
check(buy(matte.id) !== null, 'away from the body shop: refused');

// Someone else's car: fitted, but it isn't yours to keep.
const stolen = spawnVehicle(w, vehicleIndex('coupe'), at.x, at.y + 6, 0, 1);
Object.assign(car.body, { x: at.x, y: at.y - 30 });
Object.assign(me.body, { x: at.x, y: at.y });
seatPed(w, me, stolen, 0);
check(buy(matte.id) === null && fitted(stolen.spec, stolen.mods, 'finish') === matte && !modsOf(pl.mods, 'coupe'), 'a stolen coupe can be done up, but the character doesn\'t keep it');

// Their other sedan done up differently: each keeps its own.
unseatPed(w, me, true);
Object.assign(stolen.body, { x: at.x, y: at.y + 40 });
// (Put away when the second was bought: called up again.)
const other2 = w.registry.liveVehicle(other.vin) ?? w.registry.show(w.registry.find(other.vin)!);
Object.assign(other2.body, { x: at.x, y: at.y, vx: 0, vy: 0 });
seatPed(w, me, other2, 0);
err = buy(chrome.id);
check(err === null && fitted(other2.spec, other2.mods, 'finish') === chrome && fitted(car.spec, car.mods, 'finish') === metallic, `their other sedan in chrome; the first stays metallic (${err ?? 'ok'})`);
check(pl.mods?.length === 2 && pl.mods[0].id !== pl.mods[1].id, 'two entries, one a car');

// Another game: one of their sedans comes back metallic in its color, the other chrome.
const finishOf = (r: { mods?: { fit: { finish?: string } } } | undefined) => r?.mods?.fit.finish;
const saveOf = (p: typeof pl) => sanitizeCharacter({ ...char, ...JSON.parse(JSON.stringify(progressOf(p))) })!;
const back = saveOf(pl);
check(back.mods?.length === 2 && !modsOf(back.mods, 'coupe'), 'the save comes back clean (only cars they own)');
check(cleanGarageMods([{ model: 'sedan', mods: { fit: {}, own: ['finish_matte'] } }, { model: 'sedan', mods: { fit: {}, own: ['finish_chrome'] } }], ['sedan']).length === 1,
  'no more entries of a model than they have cars of it');
const room2 = new Room('GARAGE2', RULES.citySeed);
room2.stop();
const pl2 = room2.join('Tuner', conn, back);
if (typeof pl2 === 'string') throw new Error(pl2);
room2.stop();
const sedans = [...room2.world.registry.owned('player:' + pl2.ownerKey) ?? []].filter((r) => r.model === 'sedan');
const rec = sedans.find((r) => finishOf(r) === metallic.id);
check(!!rec && rec.color === 3, 'its registration in the new game has them');
check(sedans.length === 2 && sedans.map(finishOf).sort().join() === [chrome.id, metallic.id].sort().join(), 'and the other sedan there is chrome');
const again = room2.world.registry.show(rec!);
check(rating(again.spec, again.mods) === preview && !sedans.find((r) => r !== rec)?.mods?.fit.engine, 'the pit upgrade follows only its own car into another game');
check(again.color === 3 && fitted(again.spec, again.mods, 'finish') === metallic && lookCode(again.spec, again.mods) === look, 'called up, it\'s metallic in color 3');

// Back in the first game (with the save from the second), then after a restart and a new city's
// carry-over: the same sedan is metallic and the same one chrome every time.
room.leave(pl);
const rejoin = (r: InstanceType<typeof Room>) => { const p = r.join('Tuner', conn, saveOf(pl2)); if (typeof p === 'string') throw new Error(p); r.stop(); return r.world.registry; };
const same = (reg: ReturnType<typeof rejoin>) => finishOf(reg.find(car.vin)) === metallic.id && finishOf(reg.find(other.vin)) === chrome.id;
check(same(rejoin(room)), 'rejoining the first game: the metallic sedan is metallic, the other chrome');
room.persist();
const room1b = new Room('GARAGE1', RULES.citySeed);
room1b.stop();
const reg1b = rejoin(room1b);
check(same(reg1b), 'and the same after a restart');
const carried = settle({ vehicles: reg1b.save(), profiles: {} }).vehicles;
check(carried.find((r) => r.vin === car.vin)?.car === reg1b.find(car.vin)?.car && carried.find((r) => r.vin === other.vin)?.car === reg1b.find(other.vin)?.car,
  'a new city\'s carry-over keeps which car is which');

// Junk in a save is dropped.
const junk = cleanMods({ fit: { finish: 'finish_chrome', tires: 'finish_matte', engine: 'nope' }, own: ['finish_matte', 'nope', 'finish_gloss'], color: 999 });
check(junk?.fit.finish === 'finish_chrome' && !junk.fit.tires && !junk.fit.engine && junk.own.join() === 'finish_matte,finish_chrome' && junk.color === undefined,
  'a save\'s unknown parts, parts in the wrong slot and bad colors are dropped');
check(cleanMods({ fit: {}, own: [] }) === undefined, 'nothing done: nothing saved');

console.log(failures ? `${failures} FAILED` : 'all garage checks passed');
process.exit(failures ? 1 : 0);
