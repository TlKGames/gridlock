import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { RULES, UNIVERSE } from '../src/shared/packs';
import type { C2S, S2C } from '../src/shared/protocol';
import { Room } from '../src/server/room';
import { directStorage } from '../src/server/db/roomStorage';
import { MemoryStore } from '../src/server/db/memoryStore';
import { PgStore, openPostgres } from '../src/server/db/pgStore';
import { Pool } from '../src/server/db/pool';
import { character } from './players';

const code = 'OMEE', U = UNIVERSE.id;
async function run(store: MemoryStore | PgStore) {
  const chars = [character('Ava', { bank: 100 }), character('Ben'), character('Cy')];
  const [a,b,c] = chars;
  const ac = await store.createAccount();
  for (const ch of chars) {
    assert.equal(typeof await store.createCharacter(ac.id, ch), 'object');
    assert.ok(await store.holdCharacter(ch.id));
  }
  assert.ok(await store.createWorld(code, U, a.id));
  const open = async () => {
    const room = new Room(code, RULES.citySeed, undefined, undefined, undefined, false,
      { storage: directStorage(store, code), saves: await store.loadSaves(code), startOvers: {} });
    const join = async (id: string) => {
      const msgs: S2C[] = [], ch = (await store.ownedCharacter(ac.id, id))!;
      const pl = room.join(ch.name, { send(data) { msgs.push(JSON.parse(data)); }, close() {} }, ch, await store.joinPass(id, U, code));
      room.stop();
      if (typeof pl === 'string') throw Error(pl);
      return { pl, msgs, async send(cmd: C2S, twice = false) {
        const first = msgs.length;
        room.onMessage(pl, cmd);
        if (twice) room.onMessage(pl, cmd);
        for (let i = 0; i < 300; i++) {
          const m = msgs.slice(first).find(m => m.t === 'ome' || m.t === 'payment');
          if (m) return m;
          await delay(10);
        }
        throw Error('No reply for ' + JSON.stringify(cmd));
      } };
    };
    return { room, payer: await join(a.id), author: await join(b.id), third: await join(c.id) };
  };
  let {room, payer, author, third} = await open();
  const note = '<i>Only us</i> 🏁';
  const ask = { t: 'ome', op: 'ask', id: 'one', payer: a.id, amount: 40, note } as const;
  const accept = { t: 'ome', op: 'accept', id: ask.id } as const;
  const decline = { t: 'ome', op: 'decline', id: ask.id } as const;
  const rejected = (m: S2C) => assert.ok((m.t === 'ome' && m.op === 'result' && m.error) || (m.t === 'payment' && m.status === 'rejected'), JSON.stringify(m));
  rejected(await author.send({ ...ask, note: 'x'.repeat(81) }));
  rejected(await author.send({ ...ask, note: 'bad\nline' }));
  rejected(await author.send({ ...ask, amount: -2 }));
  await author.send(ask);
  await author.send(ask);
  rejected(await author.send({ ...ask, amount: 99 }));
  rejected(await third.send(accept));
  rejected(await third.send(decline));
  rejected(await author.send(accept));
  assert.equal((await store.ome(a.id, code, { op: 'requests' })).entries.length, 1);
  await room.persist();
  assert.equal(await store.editCharacter(ac.id, b.id, { name: 'Benny' }), null);
  ({room, payer, author, third} = await open());
  const inbox = await payer.send({ t: 'ome', op: 'requests' });
  assert.ok(inbox.t === 'ome' && inbox.op === 'requests');
  assert.deepEqual(inbox.entries[0].peer, { name: 'Benny', id: b.id });
  assert.equal(inbox.entries[0].note, note);
  const forged = { ...accept, amount: 90, recipient: c.id, note: 'changed' };
  await payer.send(forged, true);
  assert.deepEqual([payer.pl.bank, author.pl.bank, third.pl.bank], [60,0,0]);
  await payer.send(decline);
  assert.equal((await store.ome(a.id, code, { op: 'requests' })).entries[0].status, 'pending');
  if (store instanceof PgStore) {
    const tx = store.db.tx.bind(store.db);
    store.db.tx = fn => tx(async q => { await fn(q); throw Error('rollback probe'); });
    try { await assert.rejects(room.persist(), /rollback probe/); } finally { store.db.tx = tx; }
    assert.equal((await store.ome(a.id, code, { op: 'requests' })).entries[0].status, 'pending');
    assert.equal(await store.receipt(a.id, 'ask_one'), null);
  }
  await room.persist();
  await payer.send(accept);
  await payer.send(decline);
  assert.deepEqual([payer.pl.bank, author.pl.bank, third.pl.bank], [60,40,0]);
  assert.equal((await store.ome(b.id, code, { op: 'requests' })).entries[0].status, 'paid');
  assert.equal((await store.ome(b.id, code, { op: 'history' })).entries[0].note, note);
  assert.equal((await store.ome(a.id, code, { op: 'history' })).entries.length, 1);
  console.log('PASS', store.kind, 'rename, role checks, note validation, duplicate approval and final payment');
  await author.send({ ...ask, id: 'two' });
  await payer.send({ ...decline, id: 'two' });
  await payer.send({ ...accept, id: 'two' });
  assert.equal((await store.ome(b.id, code, { op: 'requests' })).entries[0].status, 'declined');
  const direct = { t: 'pay', recipient: b.id, amount: 1, note: 'x'.repeat(80), request: 'direct' } as const;
  rejected(await payer.send({ ...direct, note: 'x'.repeat(81) }));
  rejected(await payer.send({ ...direct, request: 'ask_two' }));
  for (let i = 0; i < 7; i++) {
    if (i === 3) await delay(1010);
    await payer.send({ ...direct, request: 'direct' + i });
    await room.persist();
  }
  rejected(await payer.send({ ...direct, request: 'direct6', note: 'different' }));
  const first = await payer.send({ t: 'ome', op: 'history' });
  assert.ok(first.t === 'ome' && first.op === 'history' && first.next && first.entries.length === 6);
  const second = await payer.send({ t: 'ome', op: 'history', before: first.next });
  assert.ok(second.t === 'ome' && second.op === 'history' && !second.next && second.entries.length === 2);
  assert.equal(new Set([...first.entries, ...second.entries].map(e => e.id)).size, 8);
  assert.equal(first.entries[0].note.length, 80);
  for (const op of ['requests', 'history'] as const) {
    const forgedRead = { t: 'ome', op, actor: a.id } as const;
    const privateView = await third.send(forgedRead);
    assert.ok(privateView.t === 'ome' && privateView.op === op && !privateView.entries.length);
  }
  assert.ok(!JSON.stringify(third.msgs).includes('Only us'));
  assert.deepEqual([payer.pl.bank, author.pl.bank, third.pl.bank], [53,47,0]);
  console.log('PASS', store.kind, 'decline, bounded notes, cursor paging and third-party privacy');
}
await run(new MemoryStore());
if (process.env.DATABASE_URL) {
  const schema = 'ome_' + randomBytes(6).toString('hex');
  const admin = new Pool(process.env.DATABASE_URL);
  await admin.query('CREATE SCHEMA ' + schema);
  const url = new URL(process.env.DATABASE_URL);
  url.searchParams.set('options', '-c search_path=' + schema);
  try {
    const store = await openPostgres(url.href, { tries: 1 });
    try { await run(store); } finally { await store.close(); }
  } finally { await admin.query('DROP SCHEMA ' + schema + ' CASCADE'); await admin.close(); }
}
