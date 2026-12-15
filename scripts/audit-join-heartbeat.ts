// Run separately with node --import tsx scripts/audit-join-heartbeat.ts.
// Real WebSockets and wall clocks, including the 26.75 s cold-start pong.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket, WebSocketServer } from 'ws';
import { Lobby } from '../src/server/lobby';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import { hi } from './players';

const lobby = new Lobby();
const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
server.on('connection', ws => lobby.attach(ws));
await once(server, 'listening');
const address = server.address();
assert.ok(address && typeof address !== 'string');
const url = 'ws://127.0.0.1:' + address.port;
const clients: WebSocket[] = [];
let start = performance.now();
const elapsed = () => Math.round(performance.now() - start);
let room = '';
async function join(name: string, mode: 'healthy' | 'slow' | 'gone' | 'loading' | 'resume') {
  const ws = new WebSocket(url, { autoPong: false });
  clients.push(ws);
  const state = { ws, pings: 0, snaps: 0, closed: 0, ready: 0 };
  const send = (msg: object) => ws.send(JSON.stringify(msg));
  const ready = () => { state.ready = elapsed(); send({ t: 'ready' }); };
  ws.on('close', () => { state.closed = elapsed(); });
  ws.on('ping', data => {
    state.pings++;
    if (mode === 'gone') { ws.pong('stale'); return; }
    if (mode === 'slow' && state.pings === 1) {
      setTimeout(() => {
        if (ws.readyState === ws.OPEN) { ws.pong(data); ready(); }
      }, 26_750).unref();
    } else ws.pong(data);
  });
  await once(ws, 'open');
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Welcome timed out')), 15000).unref();
    ws.on('message', raw => {
      const m = JSON.parse(String(raw));
      if (m.t === 'reject') reject(Error(m.reason));
      if (m.t === 's') state.snaps++;
      if (m.t !== 'welcome') return;
      clearTimeout(timer);
      room ||= m.room;
      assert.equal(m.room, room);
      if (mode !== 'slow' && mode !== 'loading') ready();
      resolve();
    });
    send({ t: 'hello', v: PROTOCOL_VERSION, universe: 'bayhaven', room, create: !room,
      resume: mode === 'resume', slots: 6, frameReady: true, ...hi(name) });
  });
  return state;
}
try {
  const healthy = await join('Healthy', 'healthy');
  start = performance.now(); // Exclude world generation from the peer deadlines.
  const slow = await join('Slow', 'slow');
  const gone = await join('Gone', 'gone');
  const loading = await join('Loading', 'loading');
  const old = await join('Return', 'healthy');
  const leave = await join('Leave', 'healthy');
  const dropped = once(old.ws, 'close', { signal: AbortSignal.timeout(5000) });
  const replacement = await join('Return', 'healthy');
  await dropped;
  assert.equal(old.ws.readyState, WebSocket.CLOSED);
  leave.ws.close();
  await once(leave.ws, 'close');
  const resumed = await join('Leave', 'resume');
  const live = [healthy, slow, replacement, resumed];
  for (const target of [35000, 49500, 65000, 95000]) {
    const counts = live.map(c => c.snaps);
    await sleep(target - elapsed());
    console.log(elapsed(), [healthy, slow, gone, loading, replacement, resumed].map(({ws,...stats}) => stats));
    live.forEach((c,i) => {
      assert.equal(c.ws.readyState, WebSocket.OPEN);
      assert.ok(c.snaps > counts[i]);
    });
    assert.ok(gone.closed >= 29500 && gone.closed < 35000);
    if (target === 35000) assert.equal(slow.pings, 1);
    else assert.ok(slow.ready >= 41500 && slow.pings >= 2);
    if (target < 90000) assert.equal(loading.closed, 0);
  }
  assert.ok(loading.closed >= 89500 && loading.closed < 95000);
  await join('Fresh', 'healthy');
  await join('Another', 'healthy');
  console.log('PASS delayed pong, stale pong, deadline, six seats, takeover, resume and seat reuse');
} finally {
  for (const ws of clients) ws.terminate();
  for (const ws of server.clients) ws.terminate();
  await new Promise<void>(resolve => server.close(() => resolve()));
  await lobby.closeAll();
}
