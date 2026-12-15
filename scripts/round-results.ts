// Drive the real round logic, then replay the ordered messages through MissionHud.
import assert from 'node:assert/strict';
import type { S2C } from '../src/shared/protocol';
import { MissionHud } from '../src/client/hud/missionHud';

process.env.GRIDLOCK_DATA = 'data-smoke/round-results';
const { Room } = await import('../src/server/room');
type Packet = Extract<S2C, { t: 'round' | 'mode' }>;

async function play(mode: string) {
  const room = new Room('RSLT', 1337, mode);
  room.stop();
  const { rounds, world } = room;
  rounds.round = 3;
  const join = (name: string) => {
    const messages: Packet[] = [];
    const p = room.join(name, { send(data) {
      const msg = JSON.parse(data);
      if (msg.t === 'mode' || msg.t === 'round') messages.push(msg);
    }, close() {} });
    room.stop();
    if (typeof p === 'string') throw Error(p);
    return { p, messages };
  };
  const group = ['Ana', 'Bo', 'Cal', 'Dee', 'Eli', 'Flo'].map(join);
  const [a, b] = group.map(g => g.p);
  const funds = group.map(g => g.p.cash);
  const tag = (times: number[]) => {
    rounds.tick(world, 0);
    group.forEach(({ p }, i) => p.itTime = times[i]);
    world.time += rounds.mode.target + 1;
    rounds.tick(world, 0);
  };
  if (mode === 'tag') tag([10.3, 10.1, 59.96, 61, 120, 338.64]);
  else {
    // Both crossed between checks. The original first qualifier still wins.
    const field = mode === 'frags' ? 'frags' : 'earned';
    a[field] = rounds.mode.target;
    b[field] = rounds.mode.target + 1;
    rounds.check(world);
  }
  const messages = group[0].messages;
  const result = messages.find(m => m.t === 'round');
  assert.ok(result);
  assert.equal(result.winner, mode === 'tag' ? 'Bo' : 'Ana');
  assert.equal(result.standings.length, 6);
  assert.equal(result.standings[0][0], result.winner);
  assert.equal(rounds.round, 4);
  assert.deepEqual(group.map(g => g.p.cash), funds);
  for (const { p, messages: stream } of group) {
    assert.deepEqual(stream, messages);
    assert.equal(p.frags + p.earned + p.itTime, 0);
  }
  const first = messages.slice();
  await room.leave(group[5].p);
  const late = join('Gus');
  assert.deepEqual(late.messages, [rounds.modeMsg()]);
  group[5] = late;
  if (mode === 'tag') {
    assert.deepEqual(result.standings.slice(0, 2), [['Bo', 10.1], ['Ana', 10.3]]);
    for (const [x, y, name] of [[10.1, 10.3, 'Ana'], [10.1, 10.1, 'Ana'], [10.04, 10.03, 'Bo']] as const) {
      tag([x, y, 50, 60, 70, 80]);
      const end = messages.at(-2);
      assert.ok(end?.t === 'round');
      assert.equal(end.winner, name);
      assert.equal(end.standings[0][0], name);
      assert.equal(end.standings[0][1], Math.min(x, y));
    }
  }
  return first;
}

const streams = [await play('tag'), await play('frags'), await play('money')];

// Only the DOM operations used by the results panel.
class Box {
  children: Box[] = [];
  style = {};
  classList = { toggle() {} };
  hidden = false;
  textContent = '';
  className = '';
  appendChild(child: Box) { this.children.push(child); }
  querySelector(selector: string) {
    return this.children.find(c => '.' + c.className === selector) ?? null;
  }
  set innerHTML(_value: string) { this.children = []; }
}
Object.assign(globalThis, {
  document: { createElement: () => new Box() },
  ResizeObserver: class { observe() {} },
  window: { setTimeout: () => 1, clearTimeout() {} },
});
for (const stream of streams) {
  const root = new Box();
  const status = new Box(), outcomes = new Box();
  status.className = 'hud-tr';
  outcomes.className = 'hud-outcomes';
  root.children.push(status, outcomes);
  const hud = new MissionHud(root as unknown as HTMLElement);
  const panel = outcomes.children.find(c => c.className === 'hud-results')!;
  for (const m of stream) {
    if (m.t === 'mode') hud.setMode(m.mode, m.round, m.ends, m.it);
    else {
      hud.showRound(m.winner, m.standings);
      assert.ok(panel.children[0].textContent.startsWith(m.winner + ' wins'));
      assert.equal(panel.children[1].children[0].textContent, m.winner);
      assert.notEqual(panel.children.at(-1)!.textContent, 'Round 3 starting…');
      if (m.mode === 'tag') {
        assert.deepEqual(panel.children.slice(1, 4).map(c => c.children[1].textContent), ['0:10.1 it', '0:10.3 it', '1:00.0 it']);
      }
    }
  }
  assert.equal(panel.hidden, false);
  assert.equal(panel.children.at(-1)!.textContent, 'Round 4 starting…');
  if (hud.mode.score === 'tag') {
    hud.showRound('Bo', [['Bo', 10.03], ['Ana', 10.04]]);
    hud.setMode('tag', 5);
    assert.deepEqual(panel.children.slice(1, 3).map(c => c.children[1].textContent), ['0:10.03 it', '0:10.04 it']);
    assert.equal(panel.children.at(-1)!.textContent, 'Round 5 starting…');
  }
  hud.setMode('free', 1);
  assert.equal(panel.hidden, true);

  const mission = { title: 'Four Minutes', who: 'Swifty', giver: '', brief: '', objective: 'Eastfield', ends: 0 };
  const banner = outcomes.querySelector('.hud-banner')!;
  hud.setMission(mission);
  hud.setMission(null, 'failed');
  assert.equal(banner.textContent, 'MISSION FAILED');
  hud.setMission({ ...mission, guide: 'hold' });
  assert.equal(banner.hidden, false, 'pinning the checkpoint does not restart the job');
  hud.setMission({ ...mission, title: 'Another job' });
  assert.equal(banner.hidden, false);
  hud.setMission({ ...mission, objective: '' });
  assert.equal(banner.hidden, true, 'server acknowledged a restart before the next objective');
  hud.setMission(mission);
  hud.setMission(null, 'passed');
  hud.setMission({ ...mission, guide: 'free' });
  assert.equal(banner.hidden, false);
  assert.equal(banner.textContent, 'MISSION PASSED');
}
console.log('PASS six-player results, close Tag times, ties, race qualifiers, late joins and next-round footers');
