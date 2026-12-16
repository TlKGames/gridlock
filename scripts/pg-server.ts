// A real server on Postgres (docs/ACCOUNTS-DB.md), as a redeploy sees it: a game started on one server
// is saved into the database (gzipped, from the room's own thread) when its last player leaves; a
// second server started alongside can't open it while the first holds it, and once the first is gone
// (its lease run out) the second opens it from that save. Needs DATABASE_URL (CI's Postgres service or
// a local one); runs in a schema of its own, dropped after.
// `DATABASE_URL=postgres://... npx tsx scripts/pg-server.ts`
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import { saveWorld } from '../src/server/db/pgWorlds';
import { Pool } from '../src/server/db/pool';
import { netHi } from './players';

if (!process.env.DATABASE_URL) { console.log('skipped: no DATABASE_URL'); process.exit(0); }
let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const schema = `server_${randomBytes(4).toString('hex')}`;
const admin = new Pool(process.env.DATABASE_URL);
await admin.query(`CREATE SCHEMA ${schema}`);
const url = new URL(process.env.DATABASE_URL);
url.searchParams.set('options', `-c search_path=${schema}`);
const db = new Pool(url.href);

const servers: ChildProcess[] = [];
async function serve(port: number): Promise<{ proc: ChildProcess; log: () => string }> {
  let log = '';
  const proc = spawn(process.execPath, ['--import', 'tsx', 'src/server/main.ts'], {
    env: { ...process.env, GRIDLOCK_PORT: String(port), DATABASE_URL: url.href, GRIDLOCK_STORE: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout!.on('data', (d) => { log += String(d); });
  proc.stderr!.on('data', (d) => { log += String(d); });
  servers.push(proc);
  for (let k = 0; k < 240 && !log.includes('GRIDLOCK server on'); k++) await sleep(250);
  if (!log.includes('GRIDLOCK server on')) throw new Error(`the server did not start:\n${log}`);
  return { proc, log: () => log };
}
/** The player: an account and a character made on the first server (both servers share the database). */
let pat = null as { key: string; charId: string } | null;
/** A player into `room` on the server at `port`: their messages, once welcomed or turned away. */
async function hello(port: number, room: string, how: object): Promise<{ ws: WebSocket; got: { t: string; [k: string]: unknown }[] }> {
  pat ??= await netHi(`http://127.0.0.1:${port}`, 'Postgres Pat');
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const got: { t: string; [k: string]: unknown }[] = [];
  ws.on('message', (d) => { try { got.push(JSON.parse(String(d))); } catch { /* binary */ } });
  await new Promise<void>((res, rej) => { ws.once('open', () => res()); ws.once('error', rej); });
  ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL_VERSION, universe: 'bayhaven', room, ...pat, ...how }));
  for (let k = 0; k < 480 && !got.some((m) => m.t === 'welcome' || m.t === 'reject'); k++) await sleep(250);
  return { ws, got };
}

try {
  const one = await serve(5296);
  check(/migrated: 0001_init\.sql/.test(one.log()), 'the first server brings the schema up to date');
  const item = { kind: 'car' as const, ref: 'VIN1', character: 'buyer', name: 'Car', value: 0 };
  const sample = { code: 'QZZX', universe: 'bayhaven', version: 20, rotate: true,
    body: { json: '{}' }, characters: [], handovers: [], ownership: [item] };
  await saveWorld(db, 'probe', sample);
  let duplicateRefused = false;
  try { await saveWorld(db, 'probe', { ...sample, ownership: [item, item] }); }
  catch (err) { duplicateRefused = (err as { code?: string }).code === '23505'; }
  const ledger = () => db.query(`SELECT o.character_id, o.generation FROM world_ownership o
    JOIN worlds w ON w.code = o.world_code AND w.generation = o.generation WHERE w.code = 'QZZX'`);
  const rows = (await ledger()).rows;
  check(duplicateRefused && rows.length === 1 && rows[0].character_id === 'buyer' && Number(rows[0].generation) === 1,
    'duplicate ownership rolls back the entire new generation');
  await saveWorld(db, 'probe', { ...sample, ownership: [] });
  check(!(await ledger()).rows.length, 'selling the last car clears the ownership index');
  pat = await netHi('http://127.0.0.1:5296', 'Postgres Pat');
  const peer = await netHi('http://127.0.0.1:5296', 'Postgres Kim');
  await db.query('UPDATE characters SET bank = CASE WHEN id=$1 THEN 100 ELSE 0 END WHERE id IN ($1,$2)', [pat.charId, peer.charId]);
  const first = await hello(5296, '', { create: true });
  const code = (first.got.find((m) => m.t === 'welcome') as { room?: string } | undefined)?.room ?? '';
  check(!!code, `a game is started (${code})`);
  const second = await hello(5296, code, { key: peer.key, charId: peer.charId });
  const payment = JSON.stringify({ t: 'pay', request: 'restart-test', recipient: peer.charId, amount: 80, note: 'private test' });
  const paid = async (client: typeof first) => {
    client.ws.send(payment);
    for (let k = 0; k < 300; k++) {
      const reply = client.got.find(m => m.t === 'payment' && m.status === 'paid');
      if (reply) return (reply.receipt as { id: string }).id;
      await sleep(100);
    }
    throw Error('No payment receipt');
  };
  const original = await paid(first);
  check(!!original, 'the server acknowledged a same-room payment');
  first.ws.send(JSON.stringify({ t: 'ome', op: 'history' }));
  const history = () => first.got.find(m => m.t === 'ome' && m.op === 'history');
  for (let k = 0; k < 100 && !history(); k++) await sleep(100);
  const entries = history()?.entries as { id: string; note: string }[] | undefined;
  check(entries?.length === 1 && entries[0].id === original && entries[0].note === 'private test',
    'the phone retrieves the saved receipt through the room worker');
  second.ws.close();
  first.ws.close();
  let saved: { part: string; length: number; raw: number }[] = [];
  for (let k = 0; k < 120 && !saved.length; k++) {
    await sleep(250);
    saved = (await db.query(`SELECT part, length(body) AS length, raw_size AS raw FROM world_saves WHERE world_code = $1 AND slot = 'current' ORDER BY part`, [code])).rows;
  }
  const kb = (n: number) => `${Math.round(n / 1024)} KB`;
  check(saved.map((p) => p.part).join() === 'npcs,vehicles,world' && saved.every((p) => p.length > 100),
    `its last player gone, it's saved in Postgres in parts (${saved.map((p) => `${p.part} ${kb(p.length)} of ${kb(p.raw)}`).join(', ')})`);
  const w = (await db.query('SELECT host_character_id, held_by FROM worlds WHERE code = $1', [code])).rows[0];
  check(w?.host_character_id === pat?.charId && !!w.held_by, 'with its host recorded, and held by the first server');
  const kept = (await db.query('SELECT name, account_id, played_seconds FROM characters WHERE id = $1', [pat?.charId])).rows[0];
  check(kept?.name === 'Postgres Pat' && !!kept.account_id, 'the character is kept in Postgres, in its account');

  // A deploy: the new server comes up while the old one still runs.
  await serve(5297);
  // One character, one server: Pat in a game on the old one can't play on the new one meanwhile.
  const busy = await hello(5296, '', { create: true });
  const elsewhere = await hello(5297, '', { create: true });
  const no = elsewhere.got.find((m) => m.t === 'reject') as { reason?: string } | undefined;
  check(busy.got.some((m) => m.t === 'welcome') && /still being saved/.test(no?.reason ?? ''), `while Pat plays on the old server, the new one won't take them (${no?.reason})`);
  elsewhere.ws.close();
  busy.ws.close();
  let free = false;
  for (let k = 0; k < 120 && !free; k++) { await sleep(250); free = !(await db.query('SELECT held_by FROM characters WHERE id = $1', [pat?.charId])).rows[0]?.held_by; }
  check(free, 'once they leave and what they left with is kept, the old server lets them go');
  // The old one still holds the first game.
  const early = await hello(5297, code, { resume: true });
  const refused = early.got.find((m) => m.t === 'reject') as { reason?: string } | undefined;
  check(!!refused && /still being saved/.test(refused.reason ?? ''), `the new server waits for the old one to let go (${refused?.reason})`);
  early.ws.close();
  // The old one stops (killed here, so its lease runs out rather than being handed back).
  one.proc.kill();
  await db.query(`UPDATE worlds SET held_until = now() - interval '1 second' WHERE code = $1`, [code]);
  const back = await hello(5297, code, { resume: true });
  check(back.got.some((m) => m.t === 'welcome'), 'then Continue opens it on the new server, from its save');
  const replay = await paid(back);
  const banks = (await db.query('SELECT id, bank FROM characters WHERE id IN ($1,$2)', [pat.charId, peer.charId])).rows;
  const receipts = await db.query('SELECT id FROM payments WHERE sender=$1', [pat.charId]);
  check(original === replay && receipts.rowCount === 1 && receipts.rows[0].id === original &&
    banks.find(c => c.id === pat?.charId)?.bank === 20 && banks.find(c => c.id === peer.charId)?.bank === 80,
    'after process replacement, replay returns the original receipt with the recipient offline and no second debit');
  back.ws.close();
  const health = await fetch('http://127.0.0.1:5297/api/health').then((r) => r.json() as Promise<{ ok: boolean; store: string }>);
  check(health.ok && health.store === 'postgres', 'the health check reads the database');
} finally {
  for (const s of servers) s.kill();
  await db.close();
  await sleep(500);
  await admin.query(`DROP SCHEMA ${schema} CASCADE`).catch((err) => console.warn('dropping the check schema:', err.message));
  await admin.close();
}
console.log(failures ? `${failures} check(s) failed` : 'all Postgres server checks passed');
process.exit(failures ? 1 : 0);
