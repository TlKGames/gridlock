import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { sanitizeCharacter } from '../src/server/characters';
import { fromRow, toRow } from '../src/server/db/characterRows';
import { processPlayers } from '../src/server/game/systems/players';
import { playerList } from '../src/server/game/systems/snapshot';
import { BTN } from '../src/shared/protocol';
import { cleanLook, DEFAULT_LOOK, RULES } from '../src/shared/packs';
import { GAIT_KEYS, gaitKey } from '../src/shared/packs/gaits';
import { DT } from '../src/shared/sim/physics';
import { character } from './players';

assert.equal(gaitKey(cleanLook(DEFAULT_LOOK).gait), 'casual');
for (const gait of ['__proto__', 'constructor', 'future', 3, {}, ['bounce']]) {
  assert.equal(cleanLook({ gait }).gait, 'casual');
}
const outfits = GAIT_KEYS.map(gait => {
  const look = { ...DEFAULT_LOOK, gait, hat: 1, watch: 1, eyewear: 1, chain: 1 };
  const c = sanitizeCharacter(character('Walker', { look }))!;
  const saved = fromRow(JSON.parse(JSON.stringify(toRow(c))));
  assert.deepEqual(saved.look, look);
  return saved;
});
const room = new Room('GAIT', RULES.citySeed);
const w = room.world;
const conn = { send() {}, close() {} };
const a = room.join('Walker', conn, outfits[0]);
const received: string[] = [];
const b = room.join('Peer', { send(data) { received.push(data); }, close() {} }, character('Peer'));
room.stop();
assert(typeof a !== 'string' && typeof b !== 'string');
const first = w.peds.get(a.pid)!, second = w.peds.get(b.pid)!;
// Race on parallel lanes so scenery at the spawn point cannot stop one of the players.
const road = w.city.segs.find(s => s.axis === 'h' && !s.trail && !s.bridge && !s.alley && s.x1 - s.x0 > 35)!;
const origin = { x: (road.x0 + road.x1) / 2, y: road.y0 - .75 };
let seq = 0;
for (const sprint of [false, true]) {
  const distances = new Set<number>();
  for (const c of outfits) {
    a.look = c.look;
    received.length = 0;
    w.broadcast({ t: 'players', list: playerList(w) });
    assert.equal(received.length, 1);
    const roster: ReturnType<typeof playerList> = JSON.parse(received[0]).list;
    assert.deepEqual(roster.find(r => r.pid === first.id)?.look, c.look);
    assert.equal(gaitKey(roster.find(r => r.pid === second.id)?.look?.gait), 'casual');
    for (const [ped, offset] of [[first, 0], [second, 1.5]] as const) {
      Object.assign(ped.body, { x: origin.x, y: origin.y + offset, vx: 0, vy: 0 });
    }
    for (let i = 0; i < 15; i++) {
      for (const pl of [a, b]) pl.queue.push([seq, 1, 0, 0, 0, 0, sprint ? BTN.sprint : 0, -1]);
      seq++;
      w.time += DT;
      processPlayers(w, DT);
    }
    const dx = first.body.x - origin.x;
    assert(dx > 2);
    assert(Math.abs(dx - (second.body.x - origin.x)) < 1e-6, 'same pace as peer');
    distances.add(dx);
  }
  assert.equal(distances.size, 1);
  console.log('PASS', GAIT_KEYS.length, sprint ? 'sprints' : 'walks', [...distances][0], 'metres in 15 ticks');
}
