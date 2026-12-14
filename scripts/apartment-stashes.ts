// Two leases at one Bayhaven entrance. Use the same inventory messages as the client.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Player } from '../src/server/game/entities';

const dir = mkdtempSync(join(tmpdir(), 'gridlock-units-'));
process.env.GRIDLOCK_DATA = dir;
const { Room } = await import('../src/server/room');
const { homeDoor } = await import('../src/server/game/housing');
const { carried, everything, stowItem } = await import('../src/server/game/items/gear');
const { itemIndex } = await import('../src/shared/packs');

async function check(code: string, first: number, second: number) {
  let room = new Room(code, 1337);
  function enter(name: string) {
    const p = room.join(name, { send() {}, close() {} });
    room.stop();
    if (typeof p === 'string') throw Error(p);
    return p;
  }
  let pl = enter('Ellis');
  pl.bank = 100000;
  const lease = (id: number, op: 'rent' | 'leave' = 'rent', who = pl) =>
    room.onMessage(who, { t: 'sellow', op, key: 'home:' + id,
      amount: room.census.households[id - 1].let?.rent, rentQuote: room.housing!.rentQuote(id) });
  const door = (p: Player) => {
    const body = room.world.peds.get(p.pid)!.body;
    const { x, y } = homeDoor(room.world, room.census.households[first - 1]);
    Object.assign(body, { x, y });
    room.world.rebuildHashes();
    return body;
  };
  const stash = (p = pl) => room.items.view(p).stash;
  const find = (id: string, p = pl) => [...everything(p.gear)].find(({ t }) => 'i' in t && t.i === itemIndex(id))?.t.u;
  const give = (id: string, p = pl) => {
    assert.equal(stowItem(carried(p.gear), itemIndex(id), 1, { bought: true }), 1);
    return find(id, p)!;
  };
  lease(first);
  door(pl);
  const u = give('sandwich');
  room.onMessage(pl, { t: 'item', op: 'quick', u });
  assert.equal(stash()?.grid.at[0][3].u, u);
  lease(second);
  const select = (id: number, p = pl) => room.onMessage(p, { t: 'item', op: 'selectStash', stashId: 'h' + id });
  const quick = (id: number, u: number, p = pl) => room.onMessage(p, { t: 'item', op: 'quick', stashId: 'h' + id, u });
  const expectBoth = () => {
    const choices = stash()?.choices!;
    assert.deepEqual(choices.map(s => s.id), ['h949', 'h956']);
    assert.match(choices[0].name, /Apt 2C$/);
    assert.match(choices[1].name, /Apt 5A$/);
    assert(!JSON.stringify(choices).includes(pl.ownerKey));
  };
  expectBoth();
  select(second);
  assert.equal(stash()?.id, 'h' + second);
  assert.equal(stash()?.grid.at.length, 0);
  const spare = give('bandages');
  const move = (id: number, u: number) => room.onMessage(pl, { t: 'item', op: 'move', stashId: 'h' + id, u,
    dest: { box: 'stash', g: 0, x: 0, y: 0, r: 0 } });
  room.onMessage(pl, { t: 'item', op: 'quick', u: spare });
  assert.equal(find('bandages'), spare, 'no implicit target at a shared entrance');
  move(first, spare);
  assert.equal(find('bandages'), spare);
  move(second, spare);
  assert.equal(stash()?.grid.at[0][3].u, spare);
  select(first);
  assert.equal(stash()?.grid.at[0][3].u, u);
  await room.persist();
  room.leave(pl);
  room = new Room(code, 1337);
  pl = enter('Ellis');
  const body = door(pl);
  expectBoth();
  select(first);
  const stored = stash()!.grid.at[0][3];
  assert.equal(stored.id, 'sandwich');
  const other = enter('Kai');
  door(other);
  select(first, other);
  quick(first, stored.u, other);
  assert(!stash(other) && !find('sandwich', other));
  const x = body.x;
  body.x += 100;
  quick(first, stored.u);
  assert(!find('sandwich'));
  body.x = x;
  select(first);
  quick(first, stored.u);
  assert.equal(find('sandwich'), stored.u);
  assert.equal(stash()?.grid.at.length, 0);
  quick(first, stored.u);
  assert.equal(stash()?.grid.at.length, 1);
  lease(first, 'leave');
  assert.equal(stash()?.id, 'h' + second);
  assert(!stash()?.choices);
  const late = give('lockpicks');
  select(first);
  quick(first, late);
  move(first, late);
  assert.equal(find('lockpicks'), late, 'stale requests cannot fall back to the remaining unit');
  other.bank = 100000;
  lease(first, 'rent', other);
  assert.equal(stash(other)?.id, 'h' + first);
  assert.equal(stash(other)?.grid.at.length, 0, 'the next tenant inherits no items');
  const own = give('bandages', other);
  quick(first, own, other);
  quick(first, own);
  assert.equal(stash(other)?.grid.at[0][3].u, own);
  const remaining = stash()!.grid.at;
  assert.deepEqual(remaining.map(r => r[3].id), ['bandages']);
  quick(second, remaining[0][3].u);
  assert(find('bandages'));
  const saved = room.items.stashes.save().filter(([key]) => key.startsWith(pl.ownerKey + '|'));
  assert.equal(saved.length, 1);
  assert(saved[0][0].includes('|deposit|'));
  assert.deepEqual(saved[0][1].map(r => [r[3].i, r[3].n ?? 1]), [['sandwich', 1]]);
  console.log('Passed leases', first, second, 'including disk reload, transfer checks and move-out');
}
try {
  await check('FLAT', 956, 949);
  await check('UNIT', 949, 956);
} finally { rmSync(dir, { recursive: true, force: true }); }
