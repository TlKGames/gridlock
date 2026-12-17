import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { TABLES } from '../src/shared/packs';
import { NO_INPUT as idle } from '../src/shared/arcade/types';
import { ROUTE, JUMP, bikeHeight } from '../src/shared/arcade/route';
import { BONUS_S1 } from '../src/shared/arcade/route/street';
import { RACER, RIDES, you } from '../src/shared/arcade/racer';
import { TRACKS } from '../src/shared/arcade/racer/tracks';

const ready = { ...idle, a: true }, right = { ...idle, x: 1 }, down = { ...idle, y: 1 };
const paper = ROUTE.start(14);
paper.phase = 'ride';
paper.hazards = [];
ROUTE.step(paper, ready);
const throw1 = paper.flying[0];
for (let i = 0; i < 40; i++) ROUTE.step(paper, idle);
assert(throw1.z > throw1.launch && throw1.x < paper.x);
for (let i = 0; i < 75; i++) ROUTE.step(paper, idle);
assert.equal(throw1.z, 0);
assert.equal(paper.flying.length, 0);
ROUTE.step(paper, { ...idle, b: true });
assert(paper.flying[0].vx > 0);
const bag = paper.papers;
const jump = { ...ready, b: true };
ROUTE.step(paper, jump);
assert.equal(paper.air, JUMP);
assert.equal(paper.papers, bag);
for (let i = 0; i < 22; i++) ROUTE.step(paper, jump);
assert(bikeHeight(paper.air) > 1);
paper.things = [{ kind: 'cone', x: paper.x, s: paper.s, done: false }];
ROUTE.step(paper, jump);
assert.equal(paper.crash, 0);
for (let i = 0; i < 30; i++) ROUTE.step(paper, jump);
assert.equal(paper.air, 0);
assert.equal(paper.papers, bag);
paper.things = [{ kind: 'cone', x: paper.x, s: paper.s, done: false }];
ROUTE.step(paper, idle);
assert(paper.crash > 0);
// Run the whole week at full speed, steering straight and timing throws with the demo rider.
const run = ROUTE.start(1);
while (!run.over && run.t < 60000) ROUTE.step(run, { ...ROUTE.demo(run), x: 0, y: -1 });
assert(run.over && run.week.length === 7 && run.week.every(day => day.kept > 0));
assert.equal(run.week[6].score, run.score);
const week = ROUTE.start(77);
for (let day = 0; day < 7; day++) {
  assert.equal(week.day, day);
  assert(!week.over);
  for (let i = 0; i < 100; i++) ROUTE.step(week, idle);
  for (const h of week.houses) if (h.sub) h.got = 2;
  week.s = BONUS_S1; week.phase = 'bonus';
  ROUTE.step(week, idle);
  assert.equal(week.week.length, day + 1);
  assert(week.week[day].perfect);
  const delay = week.timer;
  for (let i = 0; i < delay; i++) ROUTE.step(week, idle);
}
assert(week.over && week.day === 6 && week.week[6].score === week.score);
assert.equal(ROUTE.start(77).week.length, 0);
console.log('PASS both throw directions, flight, jump, landing, seven daily reports and restart');

assert.equal(TRACKS.length, 8);
for (const [course, track] of TRACKS.entries()) {
  const s = RACER.start(77);
  for (let i = 0; i < course; i++) { RACER.step(s, right); RACER.step(s, idle); }
  const ride = course % RIDES.length;
  for (let i = 0; i < ride; i++) { RACER.step(s, down); RACER.step(s, idle); }
  RACER.step(s, ready);
  assert.equal(s.race.track.def.id, track.id);
  assert.deepEqual(you(s).stats, RIDES[ride].stats);
  for (let i = 0; i < 60 * 150 && s.stage === 'race'; i++) RACER.step(s, RACER.demo(s));
  assert.equal(s.stage, 'result', track.name);
  assert(s.race.trucks.some(t => t.finished), track.name);
  console.log('PASS', track.name, RIDES[ride].name, Math.round(s.race.time), 's');
}
const linked = RACER.start(77, 3);
RACER.step(linked, right, [down, { ...right, y: -1 }]);
RACER.step(linked, right, [down, { ...right, y: -1 }]);
assert.equal(linked.course, 1);
assert.deepEqual(linked.rides, [0, 1, 2]);
RACER.leave!(linked, 0);
RACER.step(linked, idle, [right, ready]);
RACER.step(linked, idle, [ready, idle]);
assert.equal(linked.stage, 'race');
assert.equal(linked.course, 2);
assert(!you(linked, 0).human && you(linked, 1).human);
RACER.leave!(linked, 1);
assert(!you(linked, 1).human);
assert.equal(RACER.score(RACER.start(77)), 0);

const room = new Room('PLAY', 1337, 'free'), w = room.world;
let ticket = 0;
const pl = room.join('Player', { send(data) { const m = JSON.parse(data); if (m.t === 'arcPlay') ticket = m.play; }, close() {} });
if (typeof pl === 'string') throw Error(pl);
room.stop();
const table = (id: string) => w.city.tables.find(t => TABLES[t.spec].cabinet === id)!;
const route = table('route'), racer = table('racer');
const now = Date.now;
let clock = now();
try {
  Date.now = () => clock;
  for (const spot of [route, racer, route, racer]) {
    Object.assign(w.peds.get(pl.pid)!.body, spot.at);
    const table = spot.id, arc = room.arcade;
    const previous = ticket;
    arc.handle(pl, { op: 'arcCoin', table });
    if (spot === racer) arc.handle(pl, { op: 'arcGo', table });
    assert(ticket > previous);
    clock += 60000;
    const before = JSON.stringify(arc.board(spot));
    if (!previous) {
      arc.handle(pl, { op: 'arcScore', table: racer.id, n: ticket, m: 7000, s: 'BAD' });
      assert(!arc.board(racer).some(r => r.n === 'BAD'));
      arc.handle(pl, { op: 'arcScore', table, n: ticket, m: 7000, s: 'WIN' });
      assert(arc.board(route).some(r => r.n === 'WIN'));
    } else {
      arc.handle(pl, { op: 'arcLeave', table });
      arc.handle(pl, { op: 'arcScore', table, n: ticket, m: 9000, s: 'BAD' });
      assert.equal(JSON.stringify(arc.board(spot)), before);
    }
  }
} finally { Date.now = now; room.stop(); }
console.log('PASS linked seats, host transfer, leave, credit replay protection and cabinet score isolation');
