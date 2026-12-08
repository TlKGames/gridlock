// World settlement preserves purchased contents and refundable full bail, including deletion retries.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RoomSave } from '../src/server/persist';
import type { SavedThing, SavedPlaced } from '../src/shared/packs';

const previous = process.env.GRIDLOCK_DATA;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-settlement-integrity-'));
process.env.GRIDLOCK_DATA = dir;
const { ITEMS, RULES, UNIVERSE, WEAPONS, weaponIndex } = await import('../src/shared/packs');
const { settle } = await import('../src/server/reset');
const { loadGrid, saveGrid } = await import('../src/server/game/items/gearSave');
const { saveRoom, readRoomSave, SAVE_VERSION, roomFile } = await import('../src/server/persist');
const { deleteSaved } = await import('../src/server/deleteGame');
const { transfersFor } = await import('../src/server/handovers');
const { dueRefunds } = await import('../src/server/game/systems/bail');
const { Room } = await import('../src/server/room');
const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
const { writeFileSync } = await import('node:fs');

const owner = 'character:buyer';
const wi = weaponIndex('pistol');
const bag = ITEMS.find((it) => it.container?.wear === 'backpack')!;
assert.ok(bag && wi >= 0);
const pistol: SavedThing = { g: WEAPONS[wi].id, ammo: 60, clip: 10, b: 1 };
const contents: SavedPlaced[] = [[0, 0, 0, pistol]];
const packed: SavedThing = { i: bag.id, in: [contents] };
const base = (): RoomSave => ({ version: SAVE_VERSION, universe: UNIVERSE.id, seed: RULES.citySeed,
  gameMinutes: 0, owners: [], safes: [], profiles: {} });
const allThings = (rows: SavedPlaced[]): SavedThing[] => rows.flatMap((row) => [row[3], ...(row[3].in ?? []).flatMap(allThings)]);
const itemsOf = (s: ReturnType<typeof settle>) => s.stashes.flatMap(([, rows]) => allThings(rows));
const checked = (t: SavedThing) => saveGrid(loadGrid([[0, 0, 0, t]], RULES.stashGrid));
try {
  {
    const original = base(); original.stashes = [[owner + '|p0', checked(packed)]];
    const before = structuredClone(original), s = settle(original), items = itemsOf(s);
    assert.equal(items.filter((t) => t.g === pistol.g).length, 1);
    assert.equal(items.filter((t) => t.i === bag.id).length, 0, 'found bag itself is not returned');
    assert.equal(items[0].b, 1); assert.equal(items[0].ammo, 60); assert.equal(items[0].clip, 10);
    assert.deepEqual(original, before, 'settlement does not mutate its input save');
    assert.deepEqual(settle(original), s, 'repeating settlement produces the same goods and notes');
    const again = settle({ ...base(), stashes: s.stashes, profiles: s.profiles });
    assert.equal(itemsOf(again).filter((t) => t.g === pistol.g).length, 1, 'a later reset preserves deposit-box goods exactly once');
  }
  {
    const s = settle({ ...base(), stashes: [[owner + '|p0', checked({ ...packed, b: 1 })]] });
    const items = itemsOf(s);
    assert.equal(items.filter((t) => t.i === bag.id).length, 1);
    assert.equal(items.filter((t) => t.g === pistol.g).length, 1, 'retained container contents are not also deposited loose');
    assert.equal(s.stashes[0][1][0][3].in?.[0]?.[0]?.[3]?.g, pistol.g);
  }
  {
    const found = { ...packed, in: [[[0, 0, 0, { ...pistol, b: undefined }]] as SavedPlaced[]] };
    assert.equal(settle({ ...base(), stashes: [[owner + '|p0', checked(found)]] }).stashes.length, 0);
    const deposit = settle({ ...base(), stashes: [[owner + '|deposit|12x12', checked(packed)]] });
    // Existing deposit boxes are retained intact, including found containers.
    assert.equal(itemsOf(deposit).filter((t) => t.g === pistol.g).length, 1);
    assert.equal(itemsOf(deposit).filter((t) => t.i === bag.id).length, 1);
  }
  console.log('PASS settlement rescues purchased contents, retains bought containers once and preserves source saves');

  const key = 'character:bailbuyer', now = Date.now();
  const profile = { cash: 0, bank: 500, garage: [], owned: [], felonies: {}, deaths: 0, notes: ['Existing note'] };
  const held: RoomSave = { ...base(), profiles: { [key]: profile }, bails: [[key, 25000, now + 3600000, 'Prisoner']],
    deals: { asks: [], offers: [{ id: 1, key: 'home:1', from: key, amount: 1234, until: 999999 }], due: [], next: 2 } };
  const before = structuredClone(held);
  assert.equal(settle(held).profiles[key].refund, 26234);
  assert.deepEqual(held, before);
  assert.equal(settle(held).profiles[key].refund, 26234);
  {
    const refunds: NonNullable<RoomSave['bails']> = [[key, 50, now - 1, 'Already due'], [key, 70, now + 1000, 'Future']];
    const paid = dueRefunds(refunds, now);
    assert.equal(paid[0][1], 50);
    assert.equal(settle({ ...base(), bails: refunds }).profiles[key].refund, 70, 'already-paid bail is not settled twice');
    const malformed = [[key, NaN, now, 'bad'], [key, -1, now, 'bad'], [key, 10, NaN, 'bad'], [key, 50, now, 'valid']];
    assert.equal(settle({ ...base(), bails: malformed as RoomSave['bails'] }).profiles[key].refund, 50);
  }
  saveRoom('BAIL', held);
  assert.equal(deleteSaved('BAIL', 'Refund test'), null);
  assert.equal(deleteSaved('BAIL', 'Refund test'), null, 'deleting again is idempotent');
  const wallet = new Set<string>();
  const first = transfersFor('bailbuyer', 'NEXT', 0, wallet);
  assert.equal(first.reduce((sum, t) => sum + t.refund, 0), 26234);
  const confirmed = transfersFor('bailbuyer', 'NEXT', 0, wallet, new Set(first.map((t) => t.receipt)));
  assert.equal(confirmed.reduce((sum, t) => sum + t.refund, 0), 0);
  assert.equal(transfersFor('bailbuyer', 'MORE', 0, new Set()).reduce((sum, t) => sum + t.refund, 0), 0);
  console.log('PASS deleted-game bail handover: full refund, retried deletion and wallet confirmation pay once');

  // A save-version reset uses the same settlement through the real Room constructor and join.
  writeFileSync(roomFile('RSET'), JSON.stringify({ ...held, version: SAVE_VERSION - 1 }));
  const room = new Room('RSET', RULES.citySeed); room.stop();
  try {
    const character = sanitizeCharacter({ id: 'bailbuyer', name: 'Bail Buyer', universe: UNIVERSE.id,
      created: 1, lastPlayed: 1, look: {}, cash: 0, bank: 500, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {} })!;
    const pl = room.join(character.name, { send: () => {}, close: () => {} }, character);
    assert.ok(typeof pl !== 'string'); room.stop();
    assert.equal(pl.bank, 26734);
    const saved = { ...character, ...progressOf(pl) };
    room.leave(pl); room.persist();
    assert.deepEqual(readRoomSave('RSET')?.bails, []);
    const back = room.join(character.name, { send: () => {}, close: () => {} }, sanitizeCharacter(saved)!);
    assert.ok(typeof back !== 'string'); room.stop();
    assert.equal(back.bank, 26734, 'a rejoin cannot replay settled bail');
    console.log('PASS real save-version reset and rejoin preserve bail without double payment');
  } finally { room.stop(); }
} finally {
  rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
