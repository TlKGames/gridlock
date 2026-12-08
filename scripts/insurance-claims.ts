// Insurance never silently discards an earned replacement beyond the old 20-claim limit.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CarCover } from '../src/shared/packs/characters';
const dir = mkdtempSync(join(tmpdir(), 'gridlock-insurance-claims-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { RULES, UNIVERSE, VEHICLES } = await import('../src/shared/packs');
const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
const { carDestroyed, coverOp, tickInsurance, loadCover } = await import('../src/server/game/systems/insurance');
const { ensureOwned } = await import('../src/server/game/systems/carDelivery');
const { saveProgress, loadCharacters } = await import('../src/client/lobby/characterStore');
const { loadRoom } = await import('../src/server/persist');
const vi = VEHICLES.findIndex((v) => v.price && v.movement === 'wheels');
const room = new Room('ICLM', RULES.citySeed); room.stop();
try {
  const c = sanitizeCharacter({ id: 'insured', name: 'Insured', universe: UNIVERSE.id, garage: [vi], cash: 1000000,
    bank: 0, cover: { insured: [vi], claims: Array.from({ length: 20 }, () => [vi, 100, 0]) } })!;
  const pl = room.join(c.name, { send() {}, close() {} }, c);
  if (typeof pl === 'string') throw new Error(pl);
  room.stop(); const w = room.world;
  ensureOwned(w, pl);
  // An owned registration is the same prerequisite the real damage callback checks.
  const registered = [...w.registry.owned('player:' + pl.ownerKey) ?? []].find((r) => r.model === VEHICLES[vi].id);
  assert.ok(registered);
  const vehicle = { type: vi, vin: registered.vin, stolenBy: 0 };
  carDestroyed(w, vehicle as never);
  assert.equal(pl.garage.length, 0); assert.equal(pl.cover.claims.length, 21);
  carDestroyed(w, vehicle as never);
  assert.equal(pl.cover.claims.length, 21, 'a duplicate destruction callback without an owned car adds no claim');
  const storage = new Map<string, string>([['gridlock.characters.v3', JSON.stringify([c])], ['gridlock.characters.v2.carried', '1']]);
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); },
  } });
  saveProgress(c.id, progressOf(pl));
  const browser = loadCharacters()[0];
  assert.equal(browser.cover!.claims.length, 21);
  assert.equal(sanitizeCharacter(browser)!.cover!.claims.length, 21);
  room.persist();
  assert.equal(loadRoom('ICLM')!.profiles[pl.ownerKey].cover!.claims.length, 21);
  pl.cover = loadCover(JSON.parse(JSON.stringify(browser.cover)), []);
  assert.match(coverOp(w, pl, 'claim', 20), /Claim made/);
  const paid = pl.cash + pl.bank;
  assert.equal(coverOp(w, pl, 'claim', 20), 'Nothing to claim.');
  assert.equal(pl.cash + pl.bank, paid, 'a repeated claim never charges twice');
  pl.cover.claims[20][2] = 1;
  tickInsurance(w); tickInsurance(w);
  assert.deepEqual(pl.garage, [vi]); assert.equal(pl.cover.claims.length, 20);
  console.log('PASS claim 21 survives browser progress, character validation, room save and reload, and redeems exactly once');
  const many = { insured: [], claims: Array.from({ length: 60 }, () => [vi, 100, 0]) } as CarCover;
  assert.equal(loadCover(many, []).claims.length, 60);
  assert.deepEqual(loadCover({ claims: {}, insured: 'broken' } as unknown as CarCover, []), { insured: [], claims: [] });
  const malformed = { insured: [], claims: [[-1, 1, 0], [0.5, 1, 0], ['constructor', 1, 0], [vi, Infinity, 0], [vi, 1, NaN], [vi, -5, -4]] };
  assert.deepEqual(loadCover(malformed as unknown as CarCover, []).claims, [[vi, 0, 0]]);
  console.log('PASS larger valid claim backlogs are retained; malformed claims are rejected and negative amounts clamped');
} finally { room.stop(); rmSync(dir, { recursive: true, force: true }); }
