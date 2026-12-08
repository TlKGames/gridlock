// Purchased contents and outstanding bail through reset/deletion and durable handover retry.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SavedPlaced, SavedThing } from '../src/shared/packs';
import type { RoomSave } from '../src/server/persist';

const previous = process.env.GRIDLOCK_DATA, dir = mkdtempSync(join(tmpdir(), 'gridlock-settle-entitlements-'));
process.env.GRIDLOCK_DATA = dir;
const { ITEMS, RULES, UNIVERSE, VEHICLES, weaponIndex, WEAPONS } = await import('../src/shared/packs');
const { loadGrid, saveGrid } = await import('../src/server/game/items/gearSave');
const { settle } = await import('../src/server/reset');
const { saveRoom, SAVE_VERSION, loadRoom } = await import('../src/server/persist');
const { deleteSaved } = await import('../src/server/deleteGame');
const { transfersFor } = await import('../src/server/handovers');
const { dueRefunds } = await import('../src/server/game/systems/bail');
const { Room } = await import('../src/server/room');
const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
const key = 'character:settle-owner', id = 'settle-owner';
const base: RoomSave = { version: SAVE_VERSION, universe: UNIVERSE.id, seed: RULES.citySeed, gameMinutes: 720, owners: [], profiles: {} };
const gun = WEAPONS[weaponIndex('pistol')].id;
const bag = ITEMS.find((i) => i.container?.wear === 'backpack')!.id;
const nested: SavedPlaced[] = [[0, 0, 0, { i: bag, in: [[[0, 0, 0, { g: gun, ammo: 60, clip: 10, b: 1 }]]] }]];
const flattened = (rows: SavedPlaced[]): SavedThing[] => rows.flatMap((r) => [r[3], ...(r[3].in ?? []).flatMap(flattened)]);
try {
  const rows = saveGrid(loadGrid(nested, RULES.stashGrid));
  assert.equal(flattened(rows).filter((t) => t.g === gun && t.b === 1).length, 1, 'fixture survives normal inventory loading');
  const old = { ...base, stashes: [[key + '|p0', rows] as [string, SavedPlaced[]]] };
  const untouched = JSON.stringify(old), out = settle(old);
  assert.equal(JSON.stringify(old), untouched, 'settlement does not mutate its source save');
  assert.equal(out.stashes.length, 1);
  assert.deepEqual(flattened(out.stashes[0][1]).map((t) => t.g ?? t.i), [gun]);
  const paidBag = structuredClone(old); paidBag.stashes[0][1][0][3].b = 1;
  const kept = flattened(settle(paidBag).stashes[0][1]);
  assert.equal(kept.filter((t) => t.i === bag).length, 1);
  assert.equal(kept.filter((t) => t.g === gun).length, 1, 'retained containers do not duplicate their contents');
  const found = structuredClone(old); delete found.stashes[0][1][0][3].in![0][0][3].b;
  assert.equal(settle(found).stashes.length, 0, 'found-only items still leave with the world');
  found.stashes[0][0] = key + '|deposit|6x6';
  assert.equal(flattened(settle(found).stashes[0][1]).length, 2, 'existing deposit boxes keep all their contents');
  // Trunks resolve ownership from the vehicle registration, not from the stash prefix.
  const trunk: RoomSave = { ...base, stashes: [['trunk|owned-vin|6x6', rows]], vehicles: [{ vin: 'owned-vin', model: VEHICLES[0].id,
    hp: 100, color: 0, angle: 0, at: { x: 1, y: 1 }, parked: { x: 1, y: 1 }, owner: 'player:' + key, taken: false, reported: false, disguised: false }] };
  assert.equal(flattened(settle(trunk).stashes[0][1]).filter((t) => t.g === gun).length, 1);
  console.log('PASS purchased contents in found bags, retained bags, deposits and registered trunks');

  const bails: NonNullable<RoomSave['bails']> = [[key, 25000, Date.now() + 3600000, 'Future'], [key, 600, 1, 'Due'], ['character:other', 700, 1, 'Other']];
  const money: RoomSave = { ...old, bails, profiles: { [key]: { cash: 0, bank: 500, garage: [], owned: [], felonies: {}, deaths: 0, refund: 9 } },
    deals: { asks: [], offers: [{ id: 1, key: 'home:1', from: key, amount: 1234, until: 999999 }], due: [], next: 2 } };
  const total = 25000 + 600 + 1234 + 9;
  assert.equal(settle(money).profiles[key].refund, total);
  assert.equal(settle(money).profiles['character:other'].refund, 700);
  const already = structuredClone(money);
  dueRefunds(already.bails!, 2); // paid refunds are removed before the world is settled
  assert.equal(settle(already).profiles[key].refund, total - 600);
  const malformed = { ...base, bails: [[key, NaN, 1, 'bad'], [key, -10, 1, 'negative']] as RoomSave['bails'] };
  assert.deepEqual(settle(malformed).profiles, {});
  console.log('PASS future/due full-bail refunds, multiple payers, and already-paid exclusion');

  saveRoom('DELT', money);
  assert.equal(deleteSaved('DELT', 'Old town'), null);
  assert.equal(deleteSaved('DELT', 'Old town'), null);
  const wallet = new Set<string>();
  const first = transfersFor(id, 'NEXT', 0, wallet);
  assert.equal(first.length, 1);
  assert.equal(first[0].refund, total);
  assert.equal(flattened(first[0].parcel.stashes[0][1]).filter((t) => t.g === gun).length, 1);
  const received = new Set(first.map((t) => t.receipt));
  const acknowledged = transfersFor(id, 'NEXT', 0, wallet, received);
  assert.equal(acknowledged.reduce((sum, t) => sum + t.refund, 0), 0);
  assert.equal(transfersFor(id, 'NEXT', 0, new Set(), received).length, 0);
  assert.equal(transfersFor(id, 'ELSE', 0, new Set()).reduce((sum, t) => sum + t.refund, 0), 0);
  console.log('PASS real disk deletion, repeated deletion and confirmed handover pay bail exactly once');

  saveRoom('RSET', { ...base, version: SAVE_VERSION - 1 as never, bails: [[key, 25000, Date.now() + 3600000, 'Reset prisoner']] });
  const character = sanitizeCharacter({ id, name: 'Refund Test', universe: UNIVERSE.id, bank: 100 })!;
  let last = character;
  for (let visit = 0; visit < 2; visit++) {
    const room = new Room('RSET', RULES.citySeed); room.stop();
    try {
      const pl = room.join(character.name, { send() {}, close() {} }, last);
      if (typeof pl === 'string') throw new Error(pl);
      room.stop(); assert.equal(pl.bank, 25100, `reset visit ${visit}: one refund`);
      last = { ...last, ...progressOf(pl) };
      room.leave(pl); room.persist();
      assert.equal(loadRoom('RSET')!.bails?.length ?? 0, 0, 'settled bail is not rescheduled');
    } finally { room.stop(); }
  }
  console.log('PASS actual stale-world reset and saved-world reopen do not lose or double-pay bail');
} finally {
  rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
