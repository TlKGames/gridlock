// Settlement preserves independently purchased contents and refundable bail, once per handover.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SavedThing, SavedPlaced } from '../src/shared/packs';
import type { RoomSave } from '../src/server/persist';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-settlement-entitlements-'));
process.env.GRIDLOCK_DATA = dir;
const { RULES, UNIVERSE, ITEMS, weaponIndex, WEAPONS } = await import('../src/shared/packs');
const { settle } = await import('../src/server/reset');
const { loadGrid, saveGrid } = await import('../src/server/game/items/gearSave');
const { saveRoom, SAVE_VERSION, characterPath, loadRoom } = await import('../src/server/persist');
const { deleteSaved, gameGone } = await import('../src/server/deleteGame');
const { transfersFor } = await import('../src/server/handovers');
const { dueRefunds } = await import('../src/server/game/systems/bail');
const owner = 'character:buyer';
const base: RoomSave = { version: SAVE_VERSION, universe: UNIVERSE.id, seed: RULES.citySeed, gameMinutes: 0, owners: [], profiles: {} };
const wi = weaponIndex('pistol'), bag = ITEMS.find((i) => i.id === 'daypack')!;
const gun: SavedThing = { g: WEAPONS[wi].id, ammo: 60, clip: 10, b: 1 };
const pack = (inside: SavedThing, paid = false): SavedThing => ({ i: bag.id, ...(paid ? { b: 1 as const } : {}), in: [[[0, 0, 0, inside]]] });
const rows = (t: SavedThing): SavedPlaced[] => saveGrid(loadGrid([[0, 0, 0, t]], RULES.stashGrid));
const saved = (t: SavedThing, key = `${owner}|p0`): RoomSave => ({ ...base, stashes: [[key, rows(t)]] });
const flatten = (t: SavedThing): SavedThing[] => [t, ...(t.in ?? []).flatMap((g) => g.flatMap((p) => flatten(p[3])))];
const returned = (s: ReturnType<typeof settle>) => s.stashes.flatMap(([, r]) => r.flatMap((p) => flatten(p[3])));
try {
  const original = saved(pack(gun)), before = JSON.stringify(original);
  const held = settle(original);
  assert.deepEqual(returned(held), [gun]);
  assert.equal(JSON.stringify(original), before, 'settlement does not mutate the old save');
  assert.deepEqual(returned(settle(saved(pack(gun, true)))), [pack(gun, true), gun], 'paid parent retained once with contents');
  assert.deepEqual(returned(settle(saved(pack(pack(gun))))), [gun], 'rescue bought contents through two found bags');
  assert.equal(returned(settle(saved(pack({ ...gun, b: undefined })))).length, 0, 'found-only contents still leave with the world');
  const deposited = saved(pack({ ...gun, b: undefined }), `${owner}|deposit|6x6`);
  assert.equal(returned(settle(deposited)).length, 2, 'existing deposit contents stay intact regardless of purchase flags');
  console.log('PASS nested bought contents, paid-parent deduplication, found-only exclusions and existing deposit boxes');

  // A real deleted-game parcel carries both recovered equipment and pending full bail.
  const bailout: RoomSave = { ...original,
    bails: [[owner, 25000, Date.now() + 3600000, 'Prisoner'], [owner, 100, 0, 'Already due']],
    deals: { asks: [], offers: [{ id: 1, key: 'home:1', from: owner, amount: 1234, until: 999999 }], due: [], next: 2 },
  };
  const settled = settle(bailout);
  assert.equal(settled.profiles[owner].refund, 26334);
  assert.equal(settle({ ...base, bails: [] }).profiles[owner], undefined, 'no bail ledger means no refund (including bondsman fees)');
  const refunded = structuredClone(bailout.bails!);
  dueRefunds(refunded, Infinity);
  assert.equal(settle({ ...base, bails: refunded }).profiles[owner], undefined, 'already paid bail cannot be paid again');

  // Interrupt publication with a second recipient's blocked mailbox, then retry deletion.
  bailout.bails!.push(['character:second', 50, 0, 'Other prisoner']);
  saveRoom('BAIL', bailout);
  const blocked = characterPath('handover', 'second', UNIVERSE.id) + '.d';
  writeFileSync(blocked, 'unavailable');
  assert.throws(() => deleteSaved('BAIL', 'Audit Town'));
  assert.equal(gameGone('BAIL'), false); assert.ok(loadRoom('BAIL'));
  assert.deepEqual(transfersFor('buyer', 'NEXT', 0, new Set()), [], 'unpublished bail/gear parcel cannot pay early');
  rmSync(blocked);
  assert.equal(deleteSaved('BAIL', 'Audit Town'), null);
  assert.equal(deleteSaved('BAIL', 'Audit Town'), null, 'repeated deletion is idempotent');
  const wallet = new Set<string>();
  const first = transfersFor('buyer', 'NEXT', 0, wallet);
  assert.equal(first.reduce((n, t) => n + t.refund, 0), 26334);
  assert.equal(first.flatMap((t) => returned({ profiles: {}, stashes: t.parcel.stashes, vehicles: [] })).filter((t) => t.g).length, 1);
  const replay = transfersFor('buyer', 'NEXT', 0, wallet, new Set(first.map((t) => t.receipt)));
  assert.ok(replay.every((t) => t.refund === 0));
  assert.ok(transfersFor('buyer', 'ELSE', 0, new Set()).every((t) => t.refund === 0 && !t.deposit));
  assert.equal(transfersFor('second', 'ELSE', 0, new Set())[0].refund, 50);
  console.log('PASS full-bail refunds, publication failure/retry, deletion retry and wallet acknowledgment pay once');
} finally { rmSync(dir, { recursive: true, force: true }); }
