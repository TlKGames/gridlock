// Purchased nested contents and full bail survive reset/deletion, including retry/receipt paths.
import assert from 'node:assert/strict';
import type { SavedThing, SavedPlaced } from '../src/shared/packs';
import type { RoomSave } from '../src/server/persist';

const { ITEMS, WEAPONS, RULES, UNIVERSE, VEHICLES, weaponIndex } = await import('../src/shared/packs');
const { settle } = await import('../src/server/reset');
const { loadGrid, saveGrid } = await import('../src/server/game/items/gearSave');
const { SAVE_VERSION } = await import('../src/server/persist');
const { saveRoom, loadRoom, store } = await import('./saveStore');
const { settleForDelete } = await import('../src/server/deleteGame');
const { trunkKey } = await import('../src/server/game/items/trunks');
const { Room } = await import('../src/server/room');
const { sanitizeCharacter } = await import('../src/server/characters');
const owner = 'character:settlement', pistol = WEAPONS[weaponIndex('pistol')].id;
const bag = ITEMS.find((i) => i.container?.wear === 'backpack')!.id;
const gun: SavedThing = { g: pistol, b: 1, ammo: 20, clip: 10, p: ['red_dot'] };
const rows = (t: SavedThing): SavedPlaced[] => [[0, 0, 0, t]];
const packed = (t: SavedThing, bought = false): SavedThing => ({ i: bag, ...(bought ? { b: 1 as const } : {}), in: [rows(t)] });
const profile = { cash: 0, bank: 100, garage: [], owned: [], felonies: {}, deaths: 0, notes: ['Existing note'] };
const base: RoomSave = { version: SAVE_VERSION, universe: UNIVERSE.id, seed: RULES.citySeed,
  gameMinutes: 720, owners: [], profiles: { [owner]: profile } };
const restored = (s: ReturnType<typeof settle>) => s.stashes.flatMap(([, r]) => r.map((row) => row[3]));
const allThings = (t: SavedThing): SavedThing[] => [t, ...(t.in ?? []).flatMap((r) => r.flatMap((p) => allThings(p[3])))];
const stand = { id: 1, owner, bought: true, item: "optic_auto", x: 1, y: 2, alt: 0, angle: 0 };
assert.deepEqual(restored(settle({ ...base, optics: [stand] })), [{ i: stand.item, b: 1 }]);
assert.deepEqual(restored(settle({ ...base, optics: [{ ...stand, bought: false }] })), []);
try {
  const { BOATS } = await import('../src/shared/commercial');
  const { holdingsOf } = await import('../src/server/holdings');
  const { settleSave } = await import('../src/server/deleteGame');
  const fleet = (boat: number) => ({ vin: 'hull-' + boat, boat,
    gear: [{ x: 1, y: 1, tag: 'pot', index: 0, ready: 720, quantity: 2 }],
    lots: [{ index: 0, quantity: 4, hands: ['character:hand'] }] });
  const harbor = { ...base, profiles: Object.fromEntries(BOATS.map((_, i) =>
    ['character:captain' + i, { ...profile, fleet: fleet(i), fishingDue: 75 }])) };
  const reset = settle(harbor);
  const preview = holdingsOf(harbor);
  assert.equal(preview.length, BOATS.length);
  saveRoom('BOAT', harbor);
  const remove = settleForDelete('Quay');
  for (let i = 0; i < 2; i++) assert.equal(await store.deleteWorld('BOAT', 'Quay', remove), null);
  for (const [i, spec] of BOATS.entries()) {
    const character = 'captain' + i, saved = reset.profiles['character:' + character];
    assert.deepEqual(saved.fleet, fleet(i));
    assert.equal(saved.refund, undefined);
    assert.deepEqual(preview.find(h => h.character === character), { character, kind: 'boat', name: spec.name, value: spec.price });
    const pass = store.joinPassSync(character, UNIVERSE.id, 'NEXT');
    assert.equal(pass.refund, spec.price + 75);
    assert.equal(pass.handovers[0].vehicles.length, 0);
    assert.equal(pass.handovers[0].notes.filter(n => n.includes(spec.name)).length, 1);
    assert.equal(store.joinPassSync(character, UNIVERSE.id, 'NEXT').refund, 0);
    assert.equal(store.joinPassSync(character, UNIVERSE.id, 'ELSE').handovers.length, 0);
  }
  assert.equal(store.unrecorded('hand').length, 0);
  console.log('PASS commercial hulls, room-only gear and cargo, crew pay, reset and retry');

  // Offline crew cannot claim from a room after it has been deleted.
  const { notes, ...plain } = profile;
  const fishing = { ...base, profiles: {
    'character:hand': { ...plain, fishingDue: 875 },
    'character:combined': { ...profile, fishingDue: 875, refund: 123 },
    'character:paid': plain,
    'guest:hand': { ...plain, fishingDue: 875 },
  } };
  saveRoom('FISH', fishing);
  const deletion = settleForDelete('Harbor');
  assert.equal(await store.deleteWorld('FISH', 'Harbor', deletion), null);
  assert.equal(await store.deleteWorld('FISH', 'Harbor', deletion), null);
  for (const [id, amount] of [['hand', 875], ['combined', 998]] as const) {
    const pass = store.joinPassSync(id, UNIVERSE.id, 'NEXT');
    assert.equal(pass.refund, amount, 'include the offline fishing share once');
    assert.equal(pass.handovers.length, 1);
    const messages = pass.handovers[0].notes;
    assert.equal(messages.filter(n => /Harbor.*fishing.*\$875/.test(n)).length, 1);
    if (id === 'combined') assert.ok(messages.includes('Existing note'));
    assert.equal(store.joinPassSync(id, UNIVERSE.id, 'NEXT').refund, 0);
    const elsewhere = store.joinPassSync(id, UNIVERSE.id, 'ELSE');
    assert.equal(elsewhere.refund, 0);
    assert.equal(elsewhere.handovers.length, 0);
  }
  assert.equal(store.unrecorded('paid').length, 0);
  console.log('PASS offline fishing share alone and with a refund, deletion retry and cross-world claims');

  // Validate the fixture survived the real saved-gear loader before testing settlement.
  const checked = saveGrid(loadGrid(rows(packed(gun)), RULES.stashGrid));
  assert.equal(checked[0][3].in?.[0][0][3].g, pistol);
  const stashSave = { ...base, stashes: [[owner + '|p0', checked]] as RoomSave['stashes'] };
  const loose = restored(settle(stashSave));
  assert.equal(loose.length, 1);
  assert.deepEqual(loose[0], gun, 'bought gun, ammo and sight survive their found backpack');
  const nestedSave = { ...base, stashes: [[owner + '|p0', rows(packed(packed(gun)))]] as RoomSave['stashes'] };
  assert.equal(saveGrid(loadGrid(nestedSave.stashes![0][1], RULES.stashGrid))[0][3].in?.[0][0][3].in?.[0][0][3].g, pistol);
  assert.deepEqual(restored(settle(nestedSave)), [gun], 'ownership search recurses through nested found containers');
  const paid = restored(settle({ ...base, stashes: [[owner + '|p0', rows(packed(gun, true))]] }));
  assert.equal(paid.length, 1);
  assert.equal(paid.flatMap(allThings).filter((t) => t.g === pistol).length, 1, 'a kept container does not duplicate its contents');
  const foundGun: SavedThing = { g: pistol, ammo: 20, clip: 10 };
  assert.equal(restored(settle({ ...base, stashes: [[owner + '|p0', rows(packed(foundGun))]] })).length, 0);
  const deposit = restored(settle({ ...base, stashes: [[owner + '|deposit|6x6', rows(packed(foundGun))]] }));
  assert.equal(deposit[0].i, bag, 'existing deposits retain even found goods as before');
  const vin = 'settlement-car';
  const vehicles = [{ vin, model: VEHICLES.find((v) => !!v.price)!.id, owner: 'player:' + owner,
    color: 0, hp: 100, angle: 0, at: { x: 1, y: 1 }, parked: { x: 1, y: 1 }, taken: false, reported: false, disguised: false }];
  // Original audit case, with neither cargo nor any other credit or notice.
  const empty = { ...fleet(2), gear: [], lots: [] };
  const moored = { ...base, profiles: { [owner]: { ...plain, fleet: empty } } };
  const hullOnly = settleSave('Quay', moored);
  assert.ok(hullOnly instanceof Map);
  assert.equal(hullOnly.get('settlement')!.refund, 9000);
  assert.equal(holdingsOf(moored)[0].value, 9000);
  const duplicate = { ...base, profiles: { ...moored.profiles, 'character:copy': { ...plain, fleet: empty } } };
  assert.equal(holdingsOf(duplicate).length, 1);
  const registered = { ...base, profiles: { [owner]: { ...profile, fleet: fleet(2) } },
    vehicles: [{ ...vehicles[0], vin: fleet(2).vin, model: BOATS[2].model }] };
  assert.deepEqual(holdingsOf(registered).map(h => h.kind), ['car']);
  const carried = settleSave('Quay', registered);
  assert.ok(carried instanceof Map);
  assert.equal(carried.get('settlement')!.refund, 0);
  assert.deepEqual(carried.get('settlement')!.vehicles.map(v => v.vin), [fleet(2).vin]);
  assert.deepEqual(restored(settle({ ...base, vehicles, stashes: [[trunkKey(vin, [6, 6]), checked]] })), [gun]);
  console.log('PASS nested purchases, intact purchased bags, found-item policy, deposits and owned trunks');

  const save: RoomSave = { ...stashSave, bails: [[owner, 25000, Date.now() + 3600000, 'Future'], [owner, 7000, 1, 'Overdue']],
    deals: { asks: [], offers: [{ id: 1, key: 'home:1', from: owner, amount: 1234, until: 999999 }], due: [], next: 2 } };
  const before = structuredClone(save), expected = 25000 + 7000 + 1234;
  assert.equal(settle(save).profiles[owner].refund, expected);
  assert.deepEqual(save, before, 'preparing settlement never mutates the original save');
  assert.equal(settle(save).profiles[owner].refund, expected, 'retrying preparation does not add refunds twice');
  saveRoom('BAIL', save);
  assert.equal(await store.deleteWorld('BAIL', 'Old Town', settleForDelete('Old Town')), null);
  assert.equal(await store.deleteWorld('BAIL', 'Old Town', settleForDelete('Old Town')), null, 'deleting again does nothing');
  assert.equal(store.unrecorded('settlement').length, 1, 'and stages nothing twice');
  const first = store.joinPassSync('settlement', UNIVERSE.id, 'NEXT');
  assert.equal(first.refund, expected);
  assert.equal(first.handovers.flatMap((t) => t.stashes).flatMap(([, r]) => r).length, 1);
  assert.equal(store.joinPassSync('settlement', UNIVERSE.id, 'NEXT').refund, 0, 'the refund is paid once');
  assert.equal(store.joinPassSync('settlement', UNIVERSE.id, 'ELSE').handovers.length, 0, 'claimed by the game they joined');
  console.log('PASS full-bail + offer refunds: deletion retry, paid once, claimed by one game');

  // The world-version reset uses the same settlement, without handing the bail back a second time.
  saveRoom('RSET', { ...save, profiles: { [owner]: { ...profile, fishingDue: 875 } }, version: 19 /* last incompatible city layout */ as never });
  const room = new Room('RSET', RULES.citySeed); room.stop();
  try {
    const c = sanitizeCharacter({ id: 'settlement', name: 'Settlement', universe: UNIVERSE.id, bank: 100 })!;
    const pl = room.join(c.name, { send() {}, close() {} }, c); room.stop();
    assert.ok(typeof pl !== 'string');
    assert.equal(pl.bank, 100 + expected);
    assert.equal(pl.cash, c.cash + 875, 'reset retains the ordinary cash payout');
    await room.persist();
    assert.equal(loadRoom('RSET')!.profiles[owner].fishingDue, undefined);
    assert.deepEqual(loadRoom('RSET')!.bails, [], 'settled bail cannot be paid again by the new world');
    room.leave(pl);
    const again = room.join(c.name, { send() {}, close() {} }, { ...c, bank: pl.bank, cash: pl.cash }); room.stop();
    assert.ok(typeof again !== 'string');
    assert.equal(again.bank, 100 + expected);
    assert.equal(again.cash, pl.cash, 'rejoining after reset cannot pay the share twice');
  } finally { room.stop(); }
  console.log('PASS real world-version reset and rejoin preserve bail exactly once');
} finally { /* nothing on disk */ }
