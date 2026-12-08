// Insurance replacement entitlements survive more than twenty claims, saves and character joins.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CarCover } from '../src/shared/packs/characters';

const previous = process.env.GRIDLOCK_DATA, dir = mkdtempSync(join(tmpdir(), 'gridlock-insurance-backlog-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { RULES, VEHICLES, UNIVERSE } = await import('../src/shared/packs');
const { sanitizeCharacter, progressOf } = await import('../src/server/characters');
const { ensureOwned } = await import('../src/server/game/systems/carDelivery');
const { loadCover, coverOp, tickInsurance } = await import('../src/server/game/systems/insurance');
const { placeCar } = await import('../src/server/game/systems/valet');
const { wreckVehicle } = await import('../src/server/game/combat/damage');
const vi = VEHICLES.findIndex((s) => s.movement === 'wheels' && !s.trailer && s.price > 0);
const initial: CarCover = { insured: [vi], claims: Array.from({ length: 20 }, () => [vi, 100, 0]) };
let character = sanitizeCharacter({ id: 'claims-owner', universe: UNIVERSE.id, name: 'Claims Owner', cash: 100000, garage: [vi], cover: initial })!;
let room = new Room('COVR', RULES.citySeed); room.stop();
try {
  const pl = room.join(character.name, { send() {}, close() {} }, character);
  if (typeof pl === 'string') throw new Error(pl);
  room.stop(); const w = room.world, ped = w.peds.get(pl.pid)!;
  ensureOwned(w, pl);
  const reg = [...w.registry.owned('player:' + pl.ownerKey)!][0];
  assert.ok(reg);
  const car = placeCar(w, pl, reg, { x: ped.body.x + 6, y: ped.body.y, angle: 0 });
  car.hp = 0; wreckVehicle(w, car);
  assert.equal(pl.garage.length, 0);
  assert.equal(pl.cover.claims.length, 21, 'wrecking an owned car always creates its claim');
  assert.equal(pl.cover.claims[20][0], vi);
  const fee = pl.cover.claims[20][1]; assert.ok(fee > 0);
  character = sanitizeCharacter(JSON.parse(JSON.stringify({ ...character, ...progressOf(pl) })))!;
  assert.equal(character.cover!.claims.length, 21, 'browser save and character sanitization preserve claim 21');
  room.leave(pl); room.persist(); room.stop();
  room = new Room('COVR', RULES.citySeed); room.stop();
  const back = room.join(character.name, { send() {}, close() {} }, character);
  if (typeof back === 'string') throw new Error(back);
  room.stop();
  assert.equal(back.cover.claims.length, 21, 'saved room reload and player join preserve all claims');
  const cash = back.cash;
  assert.match(coverOp(room.world, back, 'claim', 20), /Claim made/);
  assert.equal(back.cash, cash - fee);
  assert.equal(coverOp(room.world, back, 'claim', 20), 'Nothing to claim.');
  assert.equal(back.cash, cash - fee, 'repeat acceptance cannot charge twice');
  back.cover.claims[20][2] = 1;
  tickInsurance(room.world);
  assert.equal(back.cover.claims.length, 20);
  assert.deepEqual(back.garage, [vi]);
  tickInsurance(room.world);
  assert.deepEqual(back.garage, [vi], 'replacement delivery is exactly once');
  assert.equal([...room.world.registry.owned('player:' + back.ownerKey)!].filter((r) => r.stored && r.model === VEHICLES[vi].id).length, 1);
  console.log('PASS 21st claim: actual wreck, browser save, room reopen, fee and exactly-once replacement');

  const many: CarCover = { insured: [], claims: Array.from({ length: 100 }, (_, k) => [vi, k, k % 2 ? 123 : 0]) };
  assert.equal(loadCover(JSON.parse(JSON.stringify(many)), []).claims.length, 100, 'no loader truncation at a different arbitrary cap');
  const bad: unknown[] = [null, {}, [], ['constructor', 1, 0], ['0', 1, 0], [0.5, 1, 0], [-1, 1, 0], [VEHICLES.length, 1, 0], [vi, Infinity, 0], [vi, 1, NaN]];
  assert.equal(loadCover({ insured: [], claims: bad as CarCover['claims'] }, []).claims.length, 0);
  assert.deepEqual(loadCover({ claims: {}, insured: {} } as never, []), { insured: [], claims: [] });
  assert.deepEqual(loadCover(undefined, []), { insured: [], claims: [] });
  console.log('PASS large valid claim backlogs preserved; malformed arrays, models and numbers rejected');
} finally {
  room.stop(); rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
