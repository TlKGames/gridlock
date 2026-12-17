// Run with node --import tsx scripts/visual-replay/six-player.ts [new-trace.json].
// Six loopback sockets, real server and EntityStore. No browser drawing or WAN.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { EntityStore } from '../../src/client/net/entities';
import { PROTOCOL_VERSION, TICK_HZ, type S2C } from '../../src/shared/protocol';
import { netHi } from '../players';

const duration = 20;
const destinations = ['Crown Center', 'Northgate', 'Ironworks', 'Pier Nine', 'Market Street', 'Millbrook'];
const port = process.env.GRIDLOCK_PORT ?? '5248';
const base = 'http://127.0.0.1:' + port;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-six-'));
const server = spawn(process.execPath, ['--require', './scripts/visual-replay/local-only.cjs',
  '--require', './scripts/visual-replay/concurrent/sends.cjs', '--import', 'tsx', 'src/server/main.ts'], {
  env: { ...process.env, GRIDLOCK_PORT: port, GRIDLOCK_DATA: dir, GRIDLOCK_STORE: 'memory', DATABASE_URL: '' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
let log = '', room = '', phase = '';
server.stdout.on('data', data => { log += data; });
async function until(test: () => boolean, what: string) {
  for (let i = 0; i < 600 && server.exitCode === null; i++) {
    if (test()) return;
    await sleep(50);
  }
  throw Error(what + ': ' + log.slice(-400));
}
type Sample = { phase: string; st: number; received: number; applied: number; ack: number; pid: number; x: number; y: number; sent?: number };
const sockets: WebSocket[] = [];
async function connect(index: number) {
  const { key, charId } = await netHi(base, 'Replay' + index);
  const socket = new WebSocket(base.replace('http:', 'ws:') + '/ws');
  sockets.push(socket);
  const send = (msg: object) => socket.send(JSON.stringify(msg));
  const store = new EntityStore(), rows: Sample[] = [], replies: string[] = [];
  socket.on('message', raw => {
    const received = Date.now();
    const m: S2C = JSON.parse(raw.toString());
    if (m.t === 'welcome') {
      if (!index) room = m.room;
      assert.equal(m.room, room);
      assert.equal(m.seed, 1337);
    }
    if (m.t === 'console') replies.push(...m.lines);
    if (m.t !== 's') return;
    store.ingest(m.st, m.e, m.k, m.names, m.oc);
    const [x, y] = m.you.body;
    rows.push({ phase, st: m.st, received, applied: Date.now(), ack: m.ack, pid: m.you.pid, x, y });
  });
  await once(socket, 'open');
  send({ t: 'hello', v: PROTOCOL_VERSION, universe: 'bayhaven', key, charId, create: !index, room, slots: 6, public: false });
  await until(() => !!rows.length, 'No initial snapshot for player ' + index);
  send({ t: 'console', line: 'cheat god' });
  return { send, rows, replies, seq: 0 };
}
const clients: Awaited<ReturnType<typeof connect>>[] = [];
const starts = new Map<string, number>();
const initial = new Map<string, Sample[]>();
const distance = (a: Sample, b: Sample) => Math.hypot(a.x - b.x, a.y - b.y);
const gap = (rows: Sample[], field: 'sent' | 'received' | 'applied') =>
  Math.max(...rows.slice(1).map((r, i) => r[field]! - rows[i][field]!));
try {
  await until(() => log.includes('GRIDLOCK server on'), 'Server startup');
  for (let i = 0; i < destinations.length; i++) clients.push(await connect(i));
  for (const name of ['spread', 'together']) {
    for (const [i, c] of clients.entries()) {
      c.replies.length = 0;
      c.send({ t: 'console', line: 'cheat tp ' + destinations[name === 'spread' ? i : 0] });
    }
    await until(() => clients.every(c => c.replies.some(s => s.startsWith('Teleported'))), 'Teleport');
    console.log(name, clients.map(c => c.replies.at(-1)));
    await sleep(2000);
    const positions = clients.map(c => c.rows.at(-1)!);
    for (const [i, a] of positions.entries()) for (const b of positions.slice(i + 1)) {
      const d = distance(a, b);
      assert(name === 'spread' ? d > 100 : d < 10, name + ' placement failed at ' + d + ' m');
    }
    initial.set(name, positions);
    phase = name;
    const start = Date.now();
    starts.set(name, start);
    for (const c of clients) c.seq = c.rows.at(-1)!.ack;
    for (let n = 0; n < duration * TICK_HZ; n++) {
      for (const [i, c] of clients.entries()) {
        // Tight circles keep the motion probe near its starting point, away from building corners.
        const a = i + n * 2 / TICK_HZ;
        c.send({ t: 'in', i: [[++c.seq, 0.5 * Math.cos(a), 0.5 * Math.sin(a), 0, 0, a, 0, -1]] });
      }
      await sleep(Math.max(0, start + (n + 1) * 1000 / TICK_HZ - Date.now()));
    }
    phase = name + '-release';
    for (const c of clients) c.send({ t: 'in', i: [[++c.seq, 0, 0, 0, 0, 0, 0, -1]] });
    await until(() => clients.every(c => c.rows.at(-1)!.ack === c.seq), 'Neutral input not acknowledged');
    await sleep(1500);
    for (const c of clients) {
      const last = c.rows.at(-1)!;
      const idle = c.rows.filter(r => r.phase === phase && r.received >= last.received - 750);
      assert(idle.length >= 5 && idle.every(r => distance(last, r) < 0.1), 'Movement after releasing input');
    }
    phase = '';
  }
  await sleep(500);
  const sends = new Map<string, number>();
  for (const [, id, st, sent] of log.matchAll(/^SEND (\d+) (\d+) (\d+)/gm)) sends.set(id + '/' + st, +sent);
  for (const [i, c] of clients.entries()) for (const r of c.rows) r.sent = sends.get(i + '/' + r.st);
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify({ starts: Object.fromEntries(starts), clients: clients.map(c => c.rows) }), { flag: 'wx' });
  for (const [name, start] of starts) {
    const ids = new Set<number>();
    for (const [i, c] of clients.entries()) {
      const rows = c.rows.filter(r => r.phase === name);
      assert(rows.length > 1 && rows.every((r, j) => r.sent !== undefined && (!j || r.st > rows[j - 1].st)), 'Unmatched snapshots');
      const first = initial.get(name)![i];
      ids.add(first.pid);
      const ack = rows.find(r => r.ack > first.ack);
      const moved = rows.find(r => distance(r, first) > 0.1);
      let anchor = first, longest = 0;
      for (const r of rows) {
        longest = Math.max(longest, r.applied - Math.max(start, anchor.applied));
        if (distance(r, anchor) > 0.1) anchor = r;
      }
      // Compare all three clocks for the same two snapshots, not three unrelated maxima.
      let worst = 1;
      for (let j = 2; j < rows.length; j++) {
        if (rows[j].applied - rows[j - 1].applied > rows[worst].applied - rows[worst - 1].applied) worst = j;
      }
      const pair = rows.slice(worst - 1, worst + 1);
      console.log(name, i, rows.length, 'first ack/motion ms', ack && ack.applied - start, moved && moved.applied - start,
        'longest pause ms', longest,
        'worst applied pair send/receive/apply ms', gap(pair, 'sent'), gap(pair, 'received'), gap(pair, 'applied'));
      assert(ack && moved && rows.every(r => r.pid === first.pid), 'Missing input, movement or changed player');
      assert(longest < 1000, 'Investigate one second without movement, including collisions');
      assert(rows[0].applied - start < 1000 && start + duration * 1000 - rows.at(-1)!.applied < 1000 &&
        gap(rows, 'applied') < 1000, 'One-second snapshot stall');
    }
    assert.equal(ids.size, clients.length);
  }
} finally {
  for (const socket of sockets) socket.terminate();
  if (server.exitCode === null && server.signalCode === null) { server.kill(); await once(server, 'exit'); }
  rmSync(dir, { recursive: true, force: true });
}
