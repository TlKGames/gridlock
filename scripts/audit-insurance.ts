// Every destroyed owned car gets a saved claim, including the 21st and later entitlements.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Player, Vehicle } from '../src/server/game/entities';
import type { World } from '../src/server/game/world';
import type { CarCover } from '../src/shared/packs/characters';

const previous = process.env.GRIDLOCK_DATA;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-insurance-integrity-'));
process.env.GRIDLOCK_DATA = dir;
const { RULES, VEHICLES, UNIVERSE } = await import('../src/shared/packs');
const { carDestroyed, loadCover, coverOp, tickInsurance } = await import('../src/server/game/systems/insurance');
const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
const { saveProgress, loadCharacters } = await import('../src/client/lobby/characterStore');
const { Room } = await import('../src/server/room');
const vi = VEHICLES.findIndex((v) => v.price && v.movement === 'wheels');
assert.ok(vi >= 0 && RULES.insurer);
try {
  const pl = { id: 1, ownerKey: 'character:insured', name: 'Insured', garage: [vi], cover: { insured: [vi], claims: [] },
    cash: 0, bank: 0, send: () => {} } as unknown as Player;
  const w = { players: new Map([[pl.id, pl]]), registry: { get: () => ({ owner: 'player:' + pl.ownerKey }) }, onCars: () => {} } as unknown as World;
  for (let k = 0; k < 45; k++) { pl.garage = [vi]; pl.cover.insured = [vi]; carDestroyed(w, { type: vi, stolenBy: 0 } as Vehicle); }
  assert.equal(pl.garage.length, 0); assert.equal(pl.cover.claims.length, 45);
  assert.deepEqual(loadCover(JSON.parse(JSON.stringify(pl.cover)), []), pl.cover, 'save/load preserves all duplicate-model entitlements');
  const raw = { id: 'insured', name: 'Insured', universe: UNIVERSE.id, created: 1, lastPlayed: 1, look: {}, cash: 0,
    bank: 1000000, garage: [], felonies: {}, crimes: {}, deaths: 0, respect: {}, cover: pl.cover };
  const clean = sanitizeCharacter(raw)!;
  assert.equal(clean.cover!.claims.length, 45, 'character sanitization must not reintroduce the old cap');
  assert.deepEqual(loadCover({ insured: {}, claims: {} } as unknown as CarCover, []), { insured: [], claims: [] });
  const invalid = { insured: [], claims: [[-1, 10, 0], ['constructor', 10, 0], [0.5, 10, 0], [vi, NaN, 0], [vi, 10, Infinity], [vi, 10, 0]] };
  assert.deepEqual(loadCover(invalid as unknown as CarCover, []).claims, [[vi, 10, 0]]);

  // Use the actual browser progress-store function, then the real server sanitizer on reconnect.
  const memory = new Map<string, string>();
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => { memory.set(k, v); } } });
  try {
    memory.set('gridlock.characters.v2.carried', '1');
    memory.set('gridlock.characters.v3', JSON.stringify([{ ...clean, cover: { insured: [], claims: [] } }]));
    saveProgress(clean.id, clean);
    const browser = loadCharacters()[0];
    assert.equal(browser.cover!.claims.length, 45);
    assert.equal(sanitizeCharacter(browser)!.cover!.claims.length, 45);
  } finally {
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage); else Reflect.deleteProperty(globalThis, 'localStorage');
  }
  console.log('PASS 45 destroyed cars retain 45 valid claims through server and browser save/load');

  const room = new Room('CLMS', RULES.citySeed); room.stop();
  try {
    const joined = room.join(clean.name, { send: () => {}, close: () => {} }, clean);
    assert.ok(typeof joined !== 'string'); room.stop();
    assert.equal(joined.cover.claims.length, 45);
    // Claim a record beyond the old cap, complete it, and verify the car is added once.
    const before = joined.bank;
    const fee = joined.cover.claims[44][1];
    assert.match(coverOp(room.world, joined, 'claim', 44), /Claim made/);
    assert.equal(joined.bank, before - fee);
    assert.equal(coverOp(room.world, joined, 'claim', 44), 'Nothing to claim.');
    joined.cover.claims[44][2] = Date.now() - 1;
    tickInsurance(room.world);
    assert.equal(joined.garage.length, 1); assert.equal(joined.cover.claims.length, 44);
    tickInsurance(room.world);
    assert.equal(joined.garage.length, 1);
    const saved = sanitizeCharacter({ ...clean, ...progressOf(joined) })!;
    assert.equal(saved.cover!.claims.length, 44);
    assert.equal(saved.garage.length, 1);
    room.leave(joined);
    const again = room.join(saved.name, { send: () => {}, close: () => {} }, saved);
    assert.ok(typeof again !== 'string'); room.stop();
    assert.equal(again.cover.claims.length, 44); assert.equal(again.garage.length, 1);
    console.log('PASS claiming beyond index 20, exactly-once replacement and reconnect');
  } finally { room.stop(); }
} finally {
  rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
