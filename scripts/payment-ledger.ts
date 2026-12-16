// Both stores run the same room and worker contract. PostgreSQL uses a fresh test schema.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { RULES, UNIVERSE } from '../src/shared/packs';
import type { S2C } from '../src/shared/protocol';
import { Room } from '../src/server/room';
import { WorkerRoom } from '../src/server/workerRoom';
import { MemoryStore } from '../src/server/db/memoryStore';
import { directStorage } from '../src/server/db/roomStorage';
import { Pool } from '../src/server/db/pool';
import { PgStore, openPostgres } from '../src/server/db/pgStore';
import { characterKey, queueWrite } from '../src/server/db/writeQueue';
import { character } from './players';

const U = UNIVERSE.id, code = 'PAID';
const request = { t: 'pay', recipient: character('Bert').id, request: 'first', amount: 80 } as const;
type Reply = Extract<S2C, { t: 'payment' }>;
async function until(ok: () => boolean) {
  for (let i = 0; i < 600; i++) { if (ok()) return; await delay(25); }
  throw Error('Timed out waiting for payment');
}
async function contract(store: MemoryStore | PgStore) {
  const ac = await store.createAccount();
  const a = character('Ann', { bank: 100 }), b = character('Bert', { bank: 10 });
  for (const c of [a, b]) {
    assert.equal(typeof await store.createCharacter(ac.id, c), 'object');
    assert.ok(await store.holdCharacter(c.id));
  }
  assert.ok(await store.createWorld(code, U, a.id));
  const read = async (id: string) => (await store.ownedCharacter(ac.id, id))!;
  const balances = async () => [(await read(a.id)).bank, (await read(b.id)).bank];
  const replies: Reply[] = [];
  const conn = { send(data: string) { if (data.includes('"t":"payment"')) replies.push(JSON.parse(data)); }, close() {} };
  const pass = (id: string) => store.joinPass(id, U, code);
  const open = async () => {
    const room = new Room(code, RULES.citySeed, undefined, undefined, undefined, false,
      { storage: directStorage(store, code), saves: await store.loadSaves(code), startOvers: {} });
    const join = async (id: string) => {
      const c = await read(id), pl = room.join(c.name, conn, c, await pass(id));
      room.stop();
      if (typeof pl === 'string') throw Error(pl);
      return pl;
    };
    return { room, from: await join(a.id), to: await join(b.id) };
  };
  let { room, from, to } = await open();
  await room.persist();
  for (const amount of [-2, 0, 0.5, NaN, Infinity, 1e12]) room.onMessage(from, { ...request, amount });
  room.onMessage(from, { ...request, recipient: a.id });
  assert.equal(replies.filter(r => r.status === 'rejected').length, 7);
  room.onMessage(from, { ...request, recipient: 'offline' });
  await until(() => replies.length === 8);
  assert.equal(replies.at(-1)?.status, 'rejected');
  assert.deepEqual([from.bank, to.bank], [100, 10]);
  // Drop a room before its pending checkpoint lands. Nothing should have been committed.
  room.onMessage(from, request);
  await until(() => from.bank === 20);
  assert.equal(to.bank, 10);
  assert.equal(await store.receipt(a.id, request.request), null);
  assert.deepEqual(await balances(), [100, 10]);
  ({ room, from, to } = await open());
  replies.length = 0;
  room.onMessage(from, request);
  room.onMessage(from, { ...request, request: 'second' });
  await until(() => from.bank === 20);
  room.onMessage(from, request);
  room.onMessage(from, { ...request, amount: 2 });
  assert.equal(replies.at(-1)?.status, 'rejected');
  assert.equal(to.bank, 10);
  room.onMessage(to, { t: 'checkOut' });
  assert.ok(!to.gone);
  assert.ok(!replies.some(r => r.status === 'paid'));

  // A missing lease must abort even if the other character could be written.
  await store.releaseCharacter(b.id);
  await assert.rejects(room.persist(), /Payment participant/);
  assert.deepEqual(await balances(), [100, 10]);
  assert.equal(await store.receipt(a.id, 'first'), null);
  assert.ok(await store.holdCharacter(b.id));
  if (store instanceof PgStore) {
    // Force rollback after the receipt and character updates, before COMMIT.
    const tx = store.db.tx.bind(store.db);
    store.db.tx = op => tx(async q => { await op(q); throw Error('simulated outage'); });
    try { await assert.rejects(room.persist(), /simulated outage/); } finally { store.db.tx = tx; }
    assert.deepEqual(await balances(), [100, 10]);
    assert.equal(await store.receipt(a.id, 'first'), null);
  }
  let release!: () => void;
  const gate = new Promise<void>(r => { release = r; });
  if (store instanceof PgStore) {
    void queueWrite(characterKey(U, a.id), 'prior character save', async () => {
      await gate;
      await store.writeCharacter({ id: a.id, universe: U, at: Date.now() - 5000, progress: a });
    });
  }
  const first = room.persist();
  if (store instanceof PgStore) {
    await delay(100);
    assert.equal(await store.receipt(a.id, 'first'), null);
    assert.ok(!replies.some(r => r.status === 'paid'));
  }
  release();
  // Second capture while the first acknowledgement is still outstanding.
  await Promise.all([first, room.persist()]);
  assert.deepEqual([from.bank, to.bank], [20, 90]);
  assert.deepEqual(await balances(), [20, 90]);
  const receipt = await store.receipt(a.id, 'first');
  assert.ok(receipt);
  assert.equal(replies.filter(r => r.status === 'paid').length, 1);
  assert.equal(await store.receipt(a.id, 'second'), null);
  for (const c of [a, b]) await store.writeCharacter({ id: c.id, universe: U, progress: c, at: Date.now() + 60000 });
  assert.deepEqual(await balances(), [20, 90]);
  console.log('PASS', store.kind, 'rollback, race, queued and stale writes, duplicate capture');
  // A fresh room must recover a lost acknowledgement even with insufficient funds now.
  replies.length = 0;
  ({ room, from, to } = await open());
  room.onMessage(from, request);
  await until(() => replies.length > 0);
  assert.deepEqual(replies[0], { t: 'payment', status: 'paid', request: 'first', receipt });
  room.onMessage(from, { ...request, amount: 1 });
  await until(() => replies.length > 1);
  assert.equal(replies[1].status, 'rejected');
  room.onMessage(from, { ...request, request: 'second' });
  await until(() => replies.length > 2);
  assert.equal(replies[2].status, 'rejected');
  assert.deepEqual([from.bank, to.bank], [20, 90]);
  room.onMessage(to, { ...request, recipient: a.id, amount: 30 });
  await until(() => to.bank === 60);
  // Commit succeeded but the worker did not receive its storage acknowledgement.
  const saveWorld = store.saveWorld.bind(store);
  store.saveWorld = async data => { await saveWorld(data); throw Error('lost acknowledgement'); };
  try { await assert.rejects(room.persist(), /lost acknowledgement/); } finally { store.saveWorld = saveWorld; }
  assert.deepEqual(await balances(), [50, 60]);
  assert.equal(from.bank, 20);
  const left = room.leave(to);
  await room.persist();
  await left;
  assert.deepEqual(await balances(), [50, 60]);
  console.log('PASS', store.kind, 'restart replay, sender-scoped IDs, overdraft and disconnect');

  // Real worker messaging, compression and acknowledgement.
  const worker = new WorkerRoom({ code, universe: U, saves: await store.loadSaves(code), startOvers: {} }, store);
  try {
    const one = await worker.join(a.name, conn, await read(a.id), await pass(a.id));
    const two = await worker.join(b.name, conn, await read(b.id), await pass(b.id));
    assert.ok('seat' in one && 'seat' in two);
    replies.length = 0;
    worker.onMessage(one.seat, { ...request, request: 'worker', amount: 50 });
    await until(() => replies.some(r => r.status === 'paid'));
    assert.deepEqual(await balances(), [0, 110]);
    assert.ok(await store.receipt(a.id, 'worker'));
    console.log('PASS', store.kind, 'worker save and exact balance payment');
  } finally { await worker.close(); }
}

await contract(new MemoryStore());
if (process.env.DATABASE_URL) {
  const schema = 'payment_' + randomBytes(6).toString('hex');
  const admin = new Pool(process.env.DATABASE_URL);
  await admin.query('CREATE SCHEMA ' + schema);
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('options', '-c search_path=' + schema);
  try {
    const store = await openPostgres(url.href, { tries: 1 });
    try { await contract(store); } finally { await store.close(); }
    const reopened = await openPostgres(url.href, { tries: 1 });
    try {
      assert.ok(await reopened.receipt(character('Ann').id, 'first'));
      assert.equal((await reopened.db.query('SELECT count(*) AS n FROM payments')).rows[0].n, 3);
      console.log('PASS postgres fresh connection and exactly three distinct receipts');
    } finally { await reopened.close(); }
  } finally { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.close(); }
}
