// The inventory (server game/items, docs/INVENTORY.md): a saved character's gear comes along; things
// take their cells in the pockets, a worn rig and backpack, and are moved, turned, stacked, equipped;
// only guns in a slot are in hand; items are used, bought over counters, fenced, given and sold
// between players, stashed at a property, taken out of a trunk; a death leaves what was found on the
// body for anyone, a bust loses the guns and contraband, strangers' bodies and the street have things
// on them, and gear and stashes are saved. `npx tsx scripts/inventory.ts`
import assert from 'node:assert/strict';
import { ITEMS, PROPERTIES, RULES, SERVICES, UNARMED, UNIVERSE, VEHICLES, WEAPONS, itemIndex, pedWith, weaponIndex } from '../src/shared/packs';
import { PK } from '../src/shared/protocol';
import type { Player } from '../src/server/game/entities';

{
  const { loadRoom, saveRoom, slotText } = await import('./saveStore');
  const { Room } = await import('../src/server/room');
  const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
  const { spawnPed, spawnVehicle, giveWeapon } = await import('../src/server/game/factory');
  const { killPed } = await import('../src/server/game/combat/damage');
  const { giveUp } = await import('../src/server/game/systems/revive');
  const G = await import('../src/server/game/items/gear');
  const { gunsIn } = await import('../src/server/game/items/gearGuns');
  const { loadGear, saveGear } = await import('../src/server/game/items/gearSave');
  const { trunkCells, trunkVin } = await import('../src/server/game/items/trunks');
  if (!ITEMS.length) { console.log(`${UNIVERSE.id} has no items: skipped.`); process.exit(0); }

  const {moveThing,equip}=await import('../src/server/game/items/gearMove');
  const legacy=loadGear({pockets:['candy','coffee','sandwich','lockpicks'].map(i=>[[0,0,0,{i}]])});
  assert.deepEqual(legacy.pockets.map(g=>[g.w,g.h,g.at.length]),[[5,4,4]]);
  const kit=G.newGear();
  for(const id of ['hiking_pack','daypack','schoolbag','sandwich'])
    assert(G.stowItem(G.carried(kit),itemIndex(id),1,{gear:kit}));
  const [outer,middle,inner,lunch]=[...G.accessible(kit)].map(({t})=>t);
  const into=(u:number,bag:number)=>moveThing(kit,null,u,{box:`bag:${bag}`,g:0,x:0,y:0,r:0});
  assert.equal(into(middle.u,outer.u),null);
  assert.equal(into(inner.u,middle.u),null);
  assert.equal(into(lunch.u,inner.u),null);
  assert.match(into(outer.u,inner.u)!,/itself/);
  assert.match(into(middle.u,middle.u)!,/itself/);
  assert(Math.abs(G.weightOf([outer])-(2.8+ITEMS[itemIndex('sandwich')].weight))<1e-8);
  assert.equal(equip(kit,null,outer.u),null);
  assert(!kit.slots.backpack);
  assert.equal(G.find(kit,lunch.u)?.t,lunch);
  const restored=loadGear(saveGear(kit));
  assert.deepEqual(saveGear(restored),saveGear(kit));
  assert.equal([...G.accessible(restored)].length,4);
  assert.equal(G.takeOff(kit,lunch.u),lunch);
  assert.equal(equip(kit,null,outer.u),null);
  assert(G.stowItem(kit.pockets,itemIndex('schoolbag'),1));
  assert.match(into(kit.pockets[0].at[0].t.u,inner.u)!,/three/);
  assert(!G.find(kit,lunch.u));

  const inbox = new Map<string, { t: string }[]>();
  const conn = (name: string) => ({ send(s: string) { const m = JSON.parse(s); (inbox.get(name) ?? inbox.set(name, []).get(name)!).push(m); }, close() {} });
  const char = sanitizeCharacter({ id: 'tess-items', universe: UNIVERSE.id, name: 'Tess Tester', look: {}, cash: 5000, bank: 0, garage: [], felonies: {}, deaths: 0, respect: {},
    gear: { slots: { backpack: { i: 'daypack', b: 1 }, primary: { g: 'pistol' } }, pockets: [[[0, 0, 0, { i: 'sandwich', n: 2 }]], [[0, 0, 0, { i: 'lockpicks' }]], [[0, 0, 0, { i: 'nonsense', n: 4 }]], [[0, 0, 0, { i: 'carkey' }]]] } })!;
  const pk = char.gear!.pockets!.flat().map((p) => p[3].i);
  assert.deepEqual(pk, ['sandwich', 'lockpicks'], 'unknown items and keys without a car are dropped');
  assert(char.gear!.slots!.backpack && !char.gear!.slots!.primary, 'a pistol is no long gun: not let into Primary');

  const room = new Room('ITEM', RULES.citySeed), w = room.world, items = room.items;
  const a = room.join('Tess', conn('a'), char) as Player, b = room.join('Bo', conn('b')) as Player;
  room.stop();
  assert.equal(typeof a, 'object'); assert.equal(typeof b, 'object');
  assert(inbox.get('a')!.some((m) => m.t === 'bag'), 'the inventory is sent on joining');
  const ped = (pl: Player) => w.peds.get(pl.pid)!;
  const at = (pl: Player, x: number, y: number) => { Object.assign(ped(pl).body, { x, y, vx: 0, vy: 0 }); w.rebuildHashes(); };
  const all = (pl: Player) => [...G.everything(pl.gear)].map((e) => e.t);
  const things = (pl: Player, id: string) => all(pl).filter((t): t is import('../src/server/game/items/gear').ItemThing => !G.isGun(t) && t.i === itemIndex(id));
  const count = (pl: Player, id: string) => things(pl, id).reduce((n, t) => n + t.n, 0);
  const u = (pl: Player, id: string) => things(pl, id)[0]?.u ?? -1;
  const stow = (pl: Player, id: string, n = 1, bought = false, vin?: string) => G.stowItem(G.carried(pl.gear), itemIndex(id), n, { gear: pl.gear, bought, vin });
  w.gameMinutes = 12 * 60;
  items.update();

  // The grid: default storage is one 5×4 grid; a day pack is 4×4.
  const backpack = () => G.carried(a.gear).at(-1)!;
  assert.equal(G.carried(a.gear).length, RULES.pockets.length + 1);
  assert.deepEqual(a.gear.pockets.map(g=>[g.w,g.h]),[[5,4]]);
  assert.equal(stow(a, 'camera'), 1);
  assert(a.gear.pockets[0].at.some(p=>G.nameOf(p.t)==='Camera'));
  const cam = u(a, 'camera');
  items.handle(a, { t: 'item', op: 'move', u: cam, dest: { box: 'backpack', g: 0, x: 3, y: 0, r: 1 } });
  const camAt = backpack().at.find((p) => p.t.u === cam)!;
  assert(camAt.x === 3 && camAt.r, 'moved and turned on its side (1×2 at the right edge)');
  items.handle(a, { t: 'item', op: 'move', u: cam, dest: { box: 'backpack', g: 0, x: 3, y: 3, r: 1 } });
  assert.equal(backpack().at.find((p) => p.t.u === cam)!.y, 0, 'off the grid\'s edge: refused');
  stow(a, 'candy', 3);
  stow(a, 'candy', 2);
  assert.equal(things(a, 'candy').length, 1, 'the same thing stacks');
  items.handle(a, { t: 'item', op: 'split', u: u(a, 'candy'), n: 2 });
  assert.deepEqual(things(a, 'candy').map((t) => t.n).sort(), [2, 3], 'split in two');
  items.handle(a, { t: 'item', op: 'move', u: things(a, 'candy')[1].u, dest: { onto: things(a, 'candy')[0].u } });
  assert.equal(things(a, 'candy').length, 1, 'dropped onto its stack: one again');
  const bagId=a.gear.slots.backpack!.u;
  items.handle(a, { t: 'item', op: 'equip', u: bagId });
  assert(!a.gear.slots.backpack && G.find(a.gear,cam));
  items.handle(a, { t: 'item', op: 'equip', u: bagId });
  assert(backpack().at.some(p=>p.t.u===cam));
  function fill(pl:Player) {
    const padding=new Set<number>();
    while(true) {
      const id=G.newU();
      if(!G.placeIn(pl.gear.pockets,{u:id,i:itemIndex('soda'),n:1}))break;
      padding.add(id);
    }
    return ()=>G.removeWhere(pl.gear,t=>padding.has(t.u));
  }
  const clearA=fill(a);

  // Guns: only what's in a slot is in hand, fists first; one of each kind.
  const pistol = weaponIndex('pistol'), smg = weaponIndex('smg'), rifle = weaponIndex('rifle');
  giveWeapon(ped(a), pistol, 30, true); giveWeapon(ped(a), smg, 60); giveWeapon(ped(a), rifle, 60);
  assert.equal(a.gear.slots.holster && G.isGun(a.gear.slots.holster) && a.gear.slots.holster.h.w, pistol, 'a pistol goes in the holster');
  assert.deepEqual(ped(a).weapons.map((h) => h.w), [UNARMED, smg, rifle, pistol], 'fists, Primary, Secondary, Holster');
  assert.equal(giveWeapon(ped(a), weaponIndex('shotgun'), 8), -1, 'a 5-wide shotgun: no slot free, too long for a 4×4 pack');
  clearA();
  giveWeapon(ped(a), weaponIndex('sawnoff'), 8);
  const shotgun = gunsIn(a.gear).find((t) => t.h.w === weaponIndex('sawnoff'))!;
  assert(!ped(a).weapons.some((h) => h === shotgun.h), 'no long slot free: in the backpack, not in hand');
  items.handle(a, { t: 'item', op: 'equip', u: shotgun.u });
  assert(ped(a).weapons.includes(shotgun.h) && gunsIn(a.gear).length === 4, 'equipped: swapped with the Primary, which went where it was');
  giveWeapon(ped(a), smg, 30);
  assert.equal(gunsIn(a.gear).filter((t) => t.h.w === smg).length, 1, 'another SMG: its ammo, not a second gun');

  // Eating.
  ped(a).hp = 40;
  items.handle(a, { t: 'item', op: 'use', u: u(a, 'sandwich') });
  assert.equal(ped(a).hp, 60); assert.equal(count(a, 'sandwich'), 1);

  // Over the counter: a service (gas kiosk) and a property's (corner store); a fence (chop shop).
  const gas = w.city.services.find((s) => SERVICES[s.spec].verb === 'gas' && s.counter)!;
  at(a, gas.counter!.x, gas.counter!.y);
  const cash = a.cash;
  assert.equal(room.items.buy(a, 'item', 'coffee', gas.id), null);
  assert.equal(count(a, 'coffee'), 1); assert.equal(a.cash, cash - ITEMS[itemIndex('coffee')].price!);
  assert.equal(room.items.buy(a, 'item', 'medkit', gas.id), 'Not sold here.');
  const store = w.city.properties.find((p) => PROPERTIES[p.spec].id === 'corner_store')!;
  at(a, (store.counter ?? store).x, (store.counter ?? store).y);
  assert.equal(room.items.buy(a, 'goods', 'bandages', store.id), null);
  const chop = w.city.services.find((s) => SERVICES[s.spec].verb === 'chopshop')!;
  stow(a, 'watch', 2);
  at(a, chop.x, chop.y);
  const before = a.cash;
  assert.equal(room.items.buy(a, 'fence', String(u(a, 'watch')), chop.id), null);
  assert.equal(a.cash, before + 2 * ITEMS[itemIndex('watch')].value!); assert.equal(count(a, 'watch'), 0);

  // Between players: given, then sold. Bo has only pockets.
  at(b, chop.x + 1.5, chop.y);
  items.handle(a, { t: 'item', op: 'give', u: u(a, 'candy'), n: 1, to: b.id });
  assert.equal(count(b, 'candy'), 1);
  stow(a, 'phone');
  // A click can arrive after another price or seller has replaced the displayed card.
  const [ca, cb, originalBank] = [a.cash, b.cash, b.bank];
  const other = room.join('Pat', conn('other')) as Player;
  room.stop();
  at(other, chop.x + 2, chop.y);
  stow(other, 'phone');
  b.cash = 100; b.bank = 10_000;
  const assets = () => [a, b, other].map(({ gear, cash, bank }) => ({ gear, cash, bank }));
  const beforeTrade = structuredClone(assets());
  const quote = (seller: Player, price: number) => {
    room.onMessage(seller, { t: 'item', op: 'offer', u: u(seller, 'phone'), to: b.id, price });
    const offer = items.view(b).offer!;
    assert.ok(offer.id);
    assert.equal(offer.from, seller.id);
    assert.equal(offer.price, price);
    return offer;
  };
  const reply = (offerId?: string, op: 'accept' | 'decline' = 'accept') =>
    room.onMessage(b, { t: 'item', op, offerId });
  const shown = quote(a, 50);
  const replacement = quote(a, 5000);
  assert.notEqual(replacement.id, shown.id);
  for (const id of [shown.id, undefined, '']) {
    reply(id);
    reply(id, 'decline');
    assert.deepEqual(assets(), beforeTrade);
    assert.deepEqual(items.view(b).offer, replacement);
  }
  const second = quote(other, 5000);
  reply(replacement.id);
  reply(replacement.id, 'decline');
  assert.deepEqual(items.view(b).offer, second);
  const repeated = quote(other, 5000);
  reply(second.id);
  assert.deepEqual(items.view(b).offer, repeated);
  reply(repeated.id, 'decline');
  assert.equal(items.view(b).offer, null);
  const expired = quote(a, 50);
  const start = w.time;
  w.time += 30; // Before the periodic sweep runs.
  reply(expired.id);
  assert.equal(items.view(b).offer, null);
  assert.deepEqual(assets(), beforeTrade);
  w.time = start;
  room.leave(other);
  b.cash = cb; b.bank = originalBank;
  const sale = quote(a, 50);
  reply(sale.id);
  reply(sale.id);
  assert.equal(items.view(b).offer, null);
  assert.equal(count(b, 'phone'), 1); assert.equal(a.cash, ca + 50); assert.equal(b.cash, cb - 50);
  assert(things(b, 'phone')[0]?.bought && !things(b, 'candy')[0]?.bought, 'paid for from a player: bought; a found thing given: still found');
  items.handle(a, { t: 'item', op: 'offer', u: u(a, 'camera'), to: b.id, price: 0 });
  stow(b, 'tape', 2); stow(b, 'soda', 1);
  const clearB=fill(b);
  reply(items.view(b).offer!.id);
  clearB();
  assert.equal(count(b, 'camera'), 0, 'no room in their pockets: the sale doesn\'t go through');
  assert.equal(count(a, 'camera'), 1);

  // The stash at a place of yours: across with a Ctrl-click, and back.
  room.econ.owners.set(store.id, a.ownerKey); a.owned.push(store.id);
  at(a, store.x, store.y);
  assert.equal(items.view(a).stash?.name, store.name);
  items.handle(a, { t: 'item', op: 'quick', u: u(a, 'bandages') });
  assert.equal(count(a, 'bandages'), 0); assert.equal(items.view(a).stash!.grid.at[0][3].id, 'bandages');
  items.handle(a, { t: 'item', op: 'quick', u: gunsIn(a.gear).find((t) => t.h.w === rifle)!.u });
  assert(!gunsIn(a.gear).some((t) => t.h.w === rifle) && items.view(a).stash!.grid.at.some((p) => p[3].id === 'rifle'), 'a gun stashed');

  // A parked car's trunk is a grid of its own: a stranger's is got open with picks and shown beside
  // your gear, things go in and out, and it shuts behind you; its key opens another without any; your
  // own car's opens as you walk up and is kept with the save (a stranger's isn't).
  const car = VEHICLES.findIndex((v) => v.movement === 'wheels' && v.seats <= 4 && v.price > 0);
  const road = w.map.nearestNode(store.x + 60, store.y);
  const v = spawnVehicle(w, car, road.x, road.y, 0);
  const behind = (veh: typeof v, dy = 0) => at(a, road.x - veh.spec.length / 2 - 0.6, road.y + dy);
  behind(v);
  assert.equal(items.view(a).trunk?.vid, v.id, 'standing at a shut trunk with picks');
  assert.notEqual(items.view(a).stash?.name, `${v.spec.name} trunk`, 'shut, its inside isn\'t shown');
  items.handle(a, { t: 'item', op: 'trunk', vid: v.id });
  const inside = items.view(a).stash;
  assert(inside && inside.name === `${v.spec.name} trunk` && items.view(a).trunk === null, 'picked open: the trunk is beside your gear');
  assert.deepEqual([inside.grid.w, inside.grid.h], trunkCells(v.spec), 'sized to the car');
  stow(a, 'sandwich', 1);
  items.handle(a, { t: 'item', op: 'quick', u: u(a, 'sandwich') });
  assert(items.view(a).stash!.grid.at.some((p) => p[3].id === 'sandwich'), 'a sandwich put in the trunk');
  at(a, store.x, store.y); items.update(); w.time += 1; items.update();
  behind(v);
  assert.equal(items.view(a).trunk?.vid, v.id, 'walked off, it shut behind you');
  const v2 = spawnVehicle(w, car, road.x, road.y + 12, 0);
  G.removeWhere(a.gear, (t) => !G.isGun(t) && !!ITEMS[t.i].use && 'open' in ITEMS[t.i].use!);
  stow(a, 'carkey', 1, false, v2.vin);
  behind(v2, 12);
  assert(G.holdsKey(a.gear, v2.vin) && items.view(a).stash?.name === `${v2.spec.name} trunk`, 'its key opens it');
  const v3 = spawnVehicle(w, car, road.x, road.y + 24, 0);
  const reg = w.registry.get(v3);
  if (reg) reg.owner = 'player:' + a.ownerKey; else w.registry.registerSpawn(v3, 'player:' + a.ownerKey);
  behind(v3, 24);
  assert(items.view(a).stash?.name === `${v3.spec.name} trunk` && !items.view(a).stash!.grid.at.length, 'your own car: open, and nothing in it you didn\'t put there');
  stow(a, 'sandwich', 1);
  items.handle(a, { t: 'item', op: 'quick', u: u(a, 'sandwich') });
  const savedKeys = items.stashes.save().map(([key]) => key);
  assert(savedKeys.some((key) => trunkVin(key) === v3.vin), 'your car\'s trunk is saved');
  assert(!savedKeys.some((key) => trunkVin(key) === v.vin), 'a stranger\'s isn\'t');
  const { Stashes } = await import('../src/server/game/items/stashes');
  const reloaded = new Stashes(w, items.stashes.save()), trunkKey = savedKeys.find((key) => trunkVin(key) === v3.vin)!;
  const trunkBack = reloaded.get(trunkKey);
  assert.deepEqual([trunkBack.w, trunkBack.h], trunkCells(v3.spec), 'reloaded at the car\'s size');
  assert(trunkBack.at.some((p) => !G.isGun(p.t) && ITEMS[p.t.i].id === 'sandwich'), 'with what was in it');

  // Busted: found contraband and the guns picked up go (not a blade); anything bought stays.
  stow(a, 'weed');
  stow(a, 'lockpicks', 1, true);
  giveWeapon(ped(a), weaponIndex('knife'), 0);
  giveWeapon(ped(a), pistol, 30, true); giveWeapon(ped(a), smg, 60);
  const smgThing = gunsIn(a.gear).find((t) => t.h.w === smg);
  if (smgThing) delete smgThing.h.bought;
  w.onBusted(a);
  assert.equal(count(a, 'weed'), 0);
  assert.equal(count(a, 'lockpicks'), 1, 'bought lock picks are yours: not confiscated');
  G.removeWhere(a.gear, (t) => !G.isGun(t) && ITEMS[t.i].id === 'lockpicks');
  const afterBust = gunsIn(a.gear);
  assert(afterBust.some((t) => t.h.w === pistol) && afterBust.some((t) => t.h.w === weaponIndex('knife')), 'the bought pistol and the knife stay');
  assert(!afterBust.some((t) => t.h.w === smg), 'the picked-up SMG is taken');
  assert(afterBust.every((t) => t.h.bought || WEAPONS[t.h.w].clip === 0), 'only bought guns and blades are left');
  G.removeWhere(a.gear, (t) => G.isGun(t) && t.h.w !== weaponIndex('knife'));

  // What they bought (an item, a gun, the backpack) stays with them through death; what they picked up doesn't.
  stow(a, 'sandwich', 1, true);
  giveWeapon(ped(a), pistol, 30, true); giveWeapon(ped(a), smg, 60);
  assert(loadGear(saveGear(a.gear)).slots.backpack, 'saved and loaded');
  const carrying = all(a).filter((t) => !G.isGun(t) && !G.isBought(t)).length;
  assert(carrying > 0);
  const { x, y } = ped(a).body;
  a.cash = 1000;
  const body = ped(a);
  killPed(w, body, null);
  giveUp(w, a); // down, then WASTED: that's when things fall (systems/revive.ts)
  const kept = all(a).filter((t) => !G.isGun(t));
  assert(kept.every(G.isBought) && ['Day pack', 'Sandwich', 'Coffee to go'].every((n) => kept.some((t) => G.nameOf(t) === n)), 'bought things kept (the backpack too), the rest left');
  assert(gunsIn(a.gear).some((t) => t.h.w === pistol) && !gunsIn(a.gear).some((t) => t.h.w === smg), 'the bought pistol is kept, the found SMG not');
  const guns = [...w.pickups.values()].filter((p) => p.type === PK.weapon && Math.hypot(p.x - x, p.y - y) < 4).map((p) => p.weapon);
  assert(guns.includes(smg) && !guns.includes(pistol), 'the found SMG lies on the body');
  // Marked on the dead player's map: the things, the cash and the gun all lie there longer.
  const grave = [...w.pickups.values()].filter((p) => p.grave === a.ownerKey);
  assert(grave.some((p) => p.type === PK.cash) && grave.length >= carrying + 1, 'the cash is marked too');
  assert(grave.every((p) => p.life === RULES.graveLife));
  const gv = items.view(a).grave!;
  assert(gv && Math.hypot(gv[0] - x, gv[1] - y) < 4, 'the grave is where they fell');
  assert.equal(items.view(b).grave, null, 'only on their own map');

  // Walking over loot with the base grid, then a backpack.
  G.removeWhere(b.gear, () => true);
  at(b, x, y); room.econ.update(); items.update();
  assert(all(b).length >= 1, 'picked up what fits in the pockets');
  const left = [...w.pickups.values()].filter((p) => p.grave === a.ownerKey && p.type === PK.item);
  const bag = w.id();
  w.pickups.set(bag, { id: bag, kind: 'pickup', type: PK.item, x, y, value: 1, weapon: itemIndex('hiking_pack'), life: 60 });
  items.update();
  assert(b.gear.slots.backpack, 'a backpack walked over is worn');
  for (const p of left) at(b, p.x, p.y), items.update();
  for (const p of [...w.pickups.values()].filter((p) => p.grave === a.ownerKey)) at(b, p.x, p.y), room.econ.update(), items.update();
  assert.equal(items.view(a).grave, null, 'collected: the marker goes');
  // The SMG Bo picked up is Bo's to lose, till Bo buys it outright at a gun shop.
  assert(gunsIn(b.gear).some((t) => t.h.w === smg && !t.h.bought), 'picked up: not bought');
  const guns2 = w.city.services.find((s) => SERVICES[s.spec].verb === 'gunshop' && s.counter)!;
  at(b, guns2.counter!.x, guns2.counter!.y);
  b.cash = 1e6;
  assert.equal(room.econ.buy(b, 'weapon', 'smg', guns2.id), null);
  assert(gunsIn(b.gear).some((t) => t.h.w === smg && t.h.bought), 'bought outright at the counter: kept from now on');
  assert.equal(room.econ.buy(b, 'weapon', 'smg', guns2.id), 'You have one.');
  assert.equal(room.items.buy(b, 'item', 'chest_rig', guns2.id), null);
  assert(b.gear.slots.rig, 'a rig bought is worn');
  // Dropped and picked back up, what was bought is still bought (bought gear is owned for good).
  stow(b, 'candy', 1, true);
  items.handle(b, { t: 'item', op: 'drop', u: gunsIn(b.gear).find((t) => t.h.w === smg)!.u });
  items.handle(b, { t: 'item', op: 'drop', u: things(b, 'candy').find((t) => t.bought)!.u });
  assert(!gunsIn(b.gear).some((t) => t.h.w === smg) && [...w.pickups.values()].filter((p) => p.bought).length === 2, 'dropped: both lie there, marked bought');
  room.econ.update(); items.update();
  assert(!gunsIn(b.gear).some((t) => t.h.w === smg) && !things(b, 'candy').some((t) => t.bought), 'dropped where you stand: not picked straight back up');
  // Stepped off them and back: picked up again.
  const { x: bx, y: by } = ped(b).body;
  at(b, bx + 3, by); room.econ.update(); items.update();
  at(b, bx, by); room.econ.update(); items.update();
  assert(gunsIn(b.gear).some((t) => t.h.w === smg && t.h.bought), 'the bought SMG, picked back up: still bought');
  assert(things(b, 'candy').some((t) => t.bought), 'the bought candy, picked back up: still bought');

  // A gun with nowhere to go stays on the ground.
  const c = room.join('Cy', conn('c')) as Player;
  room.stop();
  for (const id of ['carbine', 'rifle']) giveWeapon(ped(c), weaponIndex(id), 30);
  fill(c);
  const gun = w.id();
  at(c, x + 20, y);
  w.pickups.set(gun, { id: gun, kind: 'pickup', type: PK.weapon, x: x + 20, y, value: 30, weapon: weaponIndex('lmg'), life: 60 });
  room.econ.update();
  assert(w.pickups.has(gun), 'both long slots full, pockets too small: the LMG stays where it lies');

  // Strangers carry things; the street has some lying about.
  let dropped = 0;
  for (let k = 0; k < 30; k++) {
    const n = spawnPed(w, pedWith('civilian'), x + 30, y + k, 0, false);
    const was = w.pickups.size;
    killPed(w, n, null);
    dropped += [...w.pickups.values()].filter((p) => p.type === PK.item).length > 0 && w.pickups.size > was ? 1 : 0;
  }
  assert(dropped > 3, `bodies with things on them: ${dropped} / 30`);
  w.time += 10; items.update();
  assert([...w.pickups.values()].some((p) => p.street), 'items lie about in the street');

  // Saved: the character's gear, and the stash with the room.
  const saved = progressOf(b).gear!;
  const back = loadGear(sanitizeCharacter({ ...char, gear: saved })!.gear);
  assert.equal([...G.everything(back)].length, [...G.everything(b.gear)].length, 'gear survives a save');
  // ...and the browser keeps it (lobby/characterStore.ts): a rejoin, or a server restart, brings it back.
  const mem = new Map<string, string>();
  (globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  const browser = await import('../src/client/lobby/characterStore');
  mem.set('gridlock.characters.v2.carried', '1');
  mem.set('gridlock.characters.v3', JSON.stringify([{ ...char, gear: undefined }]));
  browser.saveProgress(char.id, progressOf(b));
  const rejoined = loadGear(sanitizeCharacter(browser.loadCharacters()[0])!.gear);
  assert(rejoined.slots.backpack && rejoined.slots.rig, 'the browser keeps the backpack and rig');
  assert(gunsIn(rejoined).some((t) => t.h.w === smg && t.h.bought), 'and the bought guns');
  room.persist();
  const again = new Room('ITEM', RULES.citySeed);
  assert.deepEqual(again.items.stashes.save(), room.items.stashes.save());
  // A browser that never saved gear (before 2026-12-03): the room's saved copy comes back with them.
  const had = [...G.everything(a.gear)].length;
  assert(had > 0);
  const t2 = again.join('Tess', conn('t2'), sanitizeCharacter({ ...char, gear: undefined })!) as Player;
  again.stop();
  assert.equal([...G.everything(t2.gear)].length, had, 'the room\'s copy of the gear is handed back');
  // A save from an older version (the city laid out anew, SAVE_VERSION bumped): the world starts
  // over, but nobody's things do. Their cash, cars and gear (bought guns and all) come back; only
  // property, whose ids belong to the old layout, is left behind.
  again.persist();
  const old = JSON.parse(slotText('ITEM', 'current')!);
  const profilesOf = (r: unknown) => (r as { profiles: Record<string, { cash: number; garage: number[]; gear?: unknown; owned: number[]; notes?: string[] }> }).profiles;
  const preBump = profilesOf(again);
  assert(Object.values(preBump).some((p) => JSON.stringify(p.gear ?? {}).includes('"b":1')), 'something bought is in the saved profiles');
  // Someone who had places in the old city: a diner (its price saved), a place from a save that
  // didn't keep prices, a safe with cash in it, a home bought off the market, things kept at their
  // place (a bought gun, a found sandwich) and things set down in a room (one bought, one found).
  const { saveGrid } = await import('../src/server/game/items/gearSave');
  const { placeSpec } = await import('../src/shared/placing');
  const owner = 'guest:reset', placeable = ITEMS.findIndex((_, i) => !!placeSpec(i));
  const shelf = G.newGrid(RULES.stashGrid);
  assert(G.placeIn([shelf], { u: G.newU(), h: { w: smg, ammo: 30, clip: 0, bought: true } }) && G.placeIn([shelf], { u: G.newU(), i: itemIndex('sandwich'), n: 1 }));
  const home = old.census.households.findIndex((h: { gone?: boolean; owner?: string }) => !h.gone && !h.owner);
  old.census.households[home] = { ...old.census.households[home], owner, paid: 40000 };
  // Their car, parked out in the old city in their own paint and a little knocked about; a wreck of
  // theirs; and a household's car.
  const sedan = VEHICLES.findIndex((v) => v.id === 'sedan');
  const oldCar = (vin: string, who: string, hp: number, extra = {}) => ({ vin, model: 'sedan', color: 7, hp, angle: 1, at: { x: 900, y: 900 },
    parked: { x: 900, y: 900 }, owner: who, taken: false, reported: false, disguised: false, slot: 'parking:3', lastDriver: 'player:' + owner, ...extra });
  const CAR = '11111111-2222-3333-4444-555555555555', WRECK = '11111111-2222-3333-4444-666666666666', HOUSE = '11111111-2222-3333-4444-777777777777';
  Object.assign(old, {
    deals: { asks: [], offers: [{ id: 1, key: 'home:99', from: owner, amount: 25000, until: 2000 }], due: [['guest:payee', 1500]], next: 2 },
    owners: [...old.owners, [9001, owner, 12345, 'The Test Diner'], [9002, owner]],
    safes: [...(old.safes ?? []), [9001, 500]],
    owned: [...(old.owned ?? []), { place: 9003, owner, till: 300, wages: 0, takings: 0 }],
    stashes: [...(old.stashes ?? []), [`${owner}|p9001`, saveGrid(shelf)]],
    placed: [...(old.placed ?? []), [ITEMS[placeable].id, 0, 1, 1, 0, owner, 1, -1], [ITEMS[placeable].id, 0, 2, 2, 0, owner, 0, -1]],
    profiles: { ...old.profiles, [owner]: { cash: 100, bank: 1000, garage: [sedan, sedan], owned: [9001, 9002], felonies: {}, deaths: 0 } },
    vehicles: [...(old.vehicles ?? []), oldCar(CAR, 'player:' + owner, 640, { parts: [3, 1], dents: [0.2, 0, 0.5, 0] }),
      oldCar(WRECK, 'player:' + owner, 0), oldCar(HOUSE, 'house:1', 700)],
  });
  // A real server-version upgrade makes both checkpoints old. Leaving the rotating backup
  // current exercises backup recovery instead of this test's settlement/reset contract.
  const makeOld = (saved: object) => ({ ...saved, version: 19 /* last incompatible city layout */ });
  const writeOldCheckpoints = (primary: object) => {
    const backup = JSON.parse(slotText('ITEM', 'previous')!);
    saveRoom('ITEM', makeOld(backup));
    saveRoom('ITEM', makeOld(primary));
  };
  writeOldCheckpoints(old);
  assert.equal(loadRoom('ITEM', RULES.citySeed), null, 'no current-format checkpoint bypasses settlement');
  const bumped = new Room('ITEM', RULES.citySeed), postBump = profilesOf(bumped);
  bumped.stop();
  assert(Object.keys(preBump).every((k) => postBump[k]), 'every player\'s profile outlives the bump');
  for (const [key, p] of Object.entries(preBump)) {
    assert.deepEqual([postBump[key].cash, postBump[key].garage, postBump[key].gear], [p.cash, p.garage, p.gear], `${key}: cash, cars and gear kept`);
    assert.deepEqual(postBump[key].owned, [], `${key}: property left with the old layout`);
  }
  const guest = bumped.join('Bo', conn('b2')) as Player;
  assert(gunsIn(guest.gear).some((t) => t.h.w === smg && t.h.bought), 'a guest rejoining after the bump has their bought gun');
  bumped.leave(guest);
  // Their places refunded into the bank on joining (the old save's price, else the dearest of its
  // kind; the safe's cash; the home at what they paid), and told so.
  const dearest = Math.max(0, ...PROPERTIES.map((p) => p.price ?? 0)), ranch = Math.max(0, ...SERVICES.map((s) => s.owned?.price ?? 0));
  const heir = bumped.join('Reset', conn('r')) as Player;
  assert.equal(heir.bank, 1000 + 12345 + 500 + dearest + 40000 + ranch + 300 + 25000, 'their held offer, places, their safe, their home and their ranch (and its till) refunded into the bank');
  assert(JSON.stringify(inbox.get('r')).includes('The Test Diner was refunded $12,345, and its safe'), 'and they\'re told what was refunded');
  assert(!profilesOf(bumped)[owner]?.notes, 'once');
  // Their car, the very one (its VIN, paint and wear), in storage to be called for, and told so; the
  // wreck stays with the old world (insurance), the household's car with its household. The second
  // sedan they'd bought (the wreck) is a fresh one in storage, as on any join (carDelivery.ts).
  const { canDeliver } = await import('../src/server/game/systems/carDelivery');
  const reg2 = bumped.world.registry;
  const carKept = reg2.find(CAR);
  assert(carKept && carKept.owner === 'player:' + owner && carKept.stored && carKept.color === 7 && carKept.hp === 640 &&
    JSON.stringify([carKept.parts, carKept.dents]) === JSON.stringify([[3, 1], [0.2, 0, 0.5, 0]]) && !carKept.slot && canDeliver(bumped.world, carKept),
    `their own car comes through the reset in storage, as it was (${JSON.stringify(carKept)})`);
  assert(!reg2.find(WRECK) && !reg2.find(HOUSE), 'not their wreck, nor a household\'s car');
  assert.equal([...reg2.owned('player:' + owner) ?? []].filter((r) => r.model === 'sedan').length, 2, 'one car a sedan they bought, no more');
  assert(JSON.stringify(inbox.get('r')).includes(`your ${VEHICLES[sedan].name} is in storage, just as you left it`), 'and they\'re told where their car is');
  // The bought things they kept there and set down: in a safe deposit box at any bank; found ones gone.
  const box = bumped.items.stashes.save().find(([k]) => k.startsWith(`${owner}|deposit|`));
  const held = box ? box[1].map((p) => (p[3] as { g?: string; i?: string }).g ?? (p[3] as { i?: string }).i) : [];
  assert.deepEqual(held.sort(), [WEAPONS[smg].id, ITEMS[placeable].id].sort(), `the bought gun and the bought thing set down are held, the sandwich isn't (${held})`);
  const bank = bumped.world.city.interiors.find((i) => !i.property && SERVICES[i.place.spec]?.verb === 'bank')!;
  const me = bumped.world.peds.get(heir.pid)!;
  me.body.x = bank.counter.x; me.body.y = bank.counter.y;
  assert.equal(bumped.items.stashes.at(heir, me)?.name, 'Safe deposit box', 'opened at a bank');
  const balance = heir.bank;
  bumped.items.stashes.deposit(owner, Array.from({ length: 350 }, () => ({ u: G.newU(), i: itemIndex('wallet'), n: 1, bought: true })));
  const contents = bumped.items.stashes.save().find(([k]) => k.startsWith(`${owner}|deposit|`))!;
  assert.equal(contents[1].length, 352);
  bumped.leave(heir);
  bumped.persist();
  const reopened = new Room('ITEM', RULES.citySeed);
  reopened.stop();
  assert.deepEqual(reopened.items.stashes.save().find(([k]) => k === contents[0]), contents, 'every item and grid position survives reopening');
  const paid = reopened.join('Reset', conn('reset-again')) as Player;
  assert.equal(paid.bank, balance, 'the buyer was refunded exactly once');
  const payee = reopened.join('Payee', conn('payee')) as Player;
  assert.equal(payee.bank, 1500, 'offline proceeds survive a reset and another save before first login');
  reopened.leave(payee);
  assert.equal((reopened.join('Payee', conn('payee-again')) as Player).bank, 1500, 'proceeds are paid once');
  reopened.persist();
  reopened.stop();
  const secondReset = JSON.parse(slotText('ITEM', 'current')!);
  writeOldCheckpoints(secondReset);
  assert.equal(loadRoom('ITEM', RULES.citySeed), null, 'the second reset also exercises settlement');
  const rebuilt = new Room('ITEM', RULES.citySeed);
  rebuilt.stop();
  const carried = rebuilt.items.stashes.save().find(([k]) => k.startsWith(`${owner}|deposit|`));
  assert.deepEqual(carried?.[1].map(row => row[3]), contents[1].map(row => row[3]), 'a full box survives a world reset, too');
  console.log('Grid, guns in slots, use, counters, fence, give and sell, stash, trunks and keys, bust, death drop, bodies, street and saves (and a save-version bump: refunds and a safe deposit box) passed.');
}
