// Opt-in integration check. Use a disposable PostgreSQL database with CREATE SCHEMA rights.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { ITEMS, RULES, UNIVERSE, VEHICLES } from '../src/shared/packs';
import { Pool } from '../src/server/db/pool';
import { openPostgres } from '../src/server/db/pgStore';
import { directStorage } from '../src/server/db/roomStorage';
import { saveText } from '../src/server/db/saveBody';
import { settleForDelete } from '../src/server/deleteGame';
import { parseSave, SAVE_VERSION, type RoomSave } from '../src/server/persist';
import { Room } from '../src/server/room';
import { character } from './players';

assert(process.env.DATABASE_URL, 'Set DATABASE_URL to a disposable test database');
const url = new URL(process.env.DATABASE_URL);
const admin = new Pool(url.href);
const schema = 'restart_' + randomBytes(8).toString('hex');
url.searchParams.set('options', '-c search_path=' + schema);
const universe = UNIVERSE.id, code = 'NEXT', vin = 'restart-car';
const alice = character('Alice', { bank: 100 });
const owner = 'character:' + alice.id;
const base: RoomSave = { version: SAVE_VERSION, universe, seed: RULES.citySeed, gameMinutes: 720, profiles: {}, owners: [] };

async function replay() {
  let store = await openPostgres(url.href, { tries: 1 });
  try {
    const account = await store.createAccount();
    assert.equal(await store.claimCharacter(account.id, alice), 'claimed');
    async function seed(id: string, save: RoomSave) {
      assert(await store.createWorld(id, universe, alice.id));
      await store.saveWorld({ code: id, universe, version: SAVE_VERSION, rotate: true,
        body: { json: JSON.stringify(save) }, characters: [], handovers: [] });
    }
    await seed('GONE', { ...base, owners: [[1, owner, 1500, 'House']],
      stashes: [[owner + '|deposit|6x6', [[0, 0, 0, { i: ITEMS[0].id, b: 1 }]]]],
      vehicles: [{ vin, model: VEHICLES.find(v => !v.comesWhenCalled)!.id, color: 0, hp: 100, angle: 0,
        at: { x: 1, y: 1 }, parked: { x: 1, y: 1 }, owner: 'player:' + owner, taken: false, reported: false, disguised: false }] });
    await seed(code, base);
    assert.equal(await store.deleteWorld('GONE', 'Old Town', settleForDelete('Old Town')), null);
    const read = async () => (await store.ownedCharacter(account.id, alice.id))!;
    async function join(expected: number, refund: number) {
      assert(await store.leaseWorld(code));
      assert(await store.holdCharacter(alice.id));
      const c = await read();
      const pass = await store.joinPass(c.id, universe, code);
      assert.equal(pass.handovers.length, expected);
      assert.equal(pass.refund, refund);
      const room = new Room(code, base.seed, undefined, undefined, undefined, false, {
        storage: directStorage(store, code), saves: await store.loadSaves(code), startOvers: await store.startOversIn(code),
      });
      const player = room.join(c.name, { send() {}, close() {} }, c, pass);
      room.stop();
      if (typeof player === 'string') throw Error(player);
      assert.equal(player.bank, 1600);
      return room;
    }
    async function verify(minutes: number[]) {
      const saves = await store.loadSaves(code);
      assert.equal(saves.length, minutes.length);
      for (const [i, minute] of minutes.entries()) {
        const slot = saves.find(s => s.slot === (i ? 'previous' : 'current'))!;
        const save = parseSave(saveText(slot.body))!;
        assert.equal(save.gameMinutes, minute);
        const count = minute === base.gameMinutes ? 0 : 1;
        const cars = save.vehicles?.filter(v => v.vin === vin) ?? [];
        assert.equal(cars.length, count);
        if (count) assert.equal(cars[0].owner, 'player:' + owner);
        assert.equal(save.stashes?.filter(([key]) => key.startsWith(owner + '|deposit|')).flatMap(([, items]) => items).length ?? 0, count);
      }
      assert.equal((await read()).bank, 1600);
    }
    const first = await join(1, 1500);
    // Fail inside PostgreSQL after rotating saves and applying the handover.
    await store.db.query(`CREATE FUNCTION fail_write() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'interrupted handover'; END $$`);
    await store.db.query('CREATE TRIGGER interrupt AFTER UPDATE OF applied_generation ON handovers FOR EACH ROW EXECUTE FUNCTION fail_write()');
    await assert.rejects(first.persist(), /interrupted handover/);
    await verify([720]);
    await store.db.query('DROP TRIGGER interrupt ON handovers');
    await store.close();
    store = await openPostgres(url.href, { tries: 1 });
    const retry = await join(1, 0);
    retry.world.gameMinutes = 730;
    await retry.persist();
    await verify([730, 720]);
    await store.close();
    store = await openPostgres(url.href, { tries: 1 });
    const reopened = await join(0, 0);
    assert.equal(reopened.world.gameMinutes, 730);
    reopened.world.gameMinutes = 740;
    await reopened.persist();
    await verify([740, 730]);
    console.log('PASS failed PostgreSQL save, retry and restart, ordered slots, one refund, one vehicle and one deposit');
  } finally { await store.close(); }
}

try {
  await admin.query('CREATE SCHEMA ' + schema);
  try { await replay(); } finally { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); }
} finally { await admin.close(); }
