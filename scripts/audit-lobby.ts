// Production worker admission: deny excess allocations, release startup slots, and let friends
// join an existing room even when the server and their room-opening allowance are full.
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { WebSocket } from 'ws';

type Message = { t: string; [key: string]: unknown };
class Socket extends EventEmitter {
  readonly OPEN = 1;
  readyState = 1;
  bufferedAmount = 0;
  readonly got: Message[] = [];
  send(data: string, done?: (error?: Error) => void): void {
    const msg = JSON.parse(data) as Message;
    this.got.push(msg); this.emit('sent', msg); done?.();
  }
  ping(data: string): void { this.emit('pong', Buffer.from(data)); }
  close(): void { if (this.readyState === 3) return; this.readyState = 3; this.emit('close'); }
  terminate(): void { this.close(); }
  say(msg: object): void { this.emit('message', Buffer.from(JSON.stringify(msg))); }
  welcome(): Promise<Message> {
    return new Promise((resolve, reject) => {
      const finish = (msg: Message) => {
        if (msg.t !== 'welcome' && msg.t !== 'reject') return;
        clearTimeout(timer); this.off('sent', finish);
        if (msg.t === 'reject') reject(new Error(String(msg.reason))); else resolve(msg);
      };
      const timer = setTimeout(() => { this.off('sent', finish); reject(new Error('Worker join timed out')); }, 60_000);
      this.on('sent', finish);
    });
  }
}

const previous = process.env.GRIDLOCK_DATA;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-admission-'));
process.env.GRIDLOCK_DATA = dir;
const { Lobby } = await import('../src/server/lobby');
const { loadAllUniverses } = await import('../src/universes');
const { PROTOCOL_VERSION } = await import('../src/shared/protocol');
const lobby = new Lobby({ universes: await loadAllUniverses(), limits: {
  maxRooms: 2, maxStartingRooms: 1, opensPerMinute: 4, opensPerPeerPerMinute: 1,
} });
const sockets: Socket[] = [];
const attach = (peer: string) => {
  const s = new Socket(); sockets.push(s); lobby.attach(s as unknown as WebSocket, peer); return s;
};
const { hi } = await import('./players');
const hello = (name: string, room = '', create = true) => ({ t: 'hello', v: PROTOCOL_VERSION, universe: 'bayhaven', room, create, ...hi(name) });
/** The lobby reads the store before it answers a hello: a moment for that. */
const answered = () => new Promise((done) => setTimeout(done, 100));
try {
  const first = attach('peer-a'), second = attach('peer-b');
  const firstWelcome = first.welcome();
  first.say(hello('First'));
  await answered();
  assert.equal(lobby.stats().rooms, 1);
  second.say(hello('Second'));
  await answered();
  assert.match(String(second.got.find((m) => m.t === 'reject')?.reason), /starting other games/);
  assert.equal(lobby.stats().rooms, 1, 'startup denial creates no second worker');
  const firstRoom = String((await firstWelcome).room);

  // The denied attempt spends no opening allowance. The same socket can retry after ready.
  const secondWelcome = second.welcome();
  second.say(hello('Second'));
  await secondWelcome;
  assert.equal(lobby.stats().rooms, 2, 'ready releases the concurrent startup slot');

  const blocked = attach('peer-c');
  blocked.say(hello('Third'));
  await answered();
  assert.match(String(blocked.got.find((m) => m.t === 'reject')?.reason), /capacity/);
  assert.equal(lobby.stats().rooms, 2, 'capacity denial creates no third worker');

  const friend = attach('peer-a');
  const friendWelcome = friend.welcome();
  friend.say(hello('Friend', firstRoom, false));
  assert.equal((await friendWelcome).room, firstRoom);
  assert.equal(lobby.stats().rooms, 2);
  await answered();
  // One synchronous burst gives no worker acknowledgements a chance to arrive.
  for (let i = 0; i < 257; i++) friend.say({ t: 'ping', ts: i });
  await answered();
  assert.equal(friend.readyState, 3, 'an overflowing sender is disconnected');
  assert.equal(first.readyState, first.OPEN, 'its neighbour stays connected');
  console.log('PASS bounded worker input backlog per connection');
  console.log('PASS real worker startup/capacity limits, retry, and existing-room admission at capacity');
} finally {
  for (const s of sockets) s.close();
  await lobby.closeAll();
  rmSync(dir, { recursive: true, force: true });
  if (previous === undefined) delete process.env.GRIDLOCK_DATA; else process.env.GRIDLOCK_DATA = previous;
}
