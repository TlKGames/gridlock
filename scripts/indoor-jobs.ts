// Headless check of the indoor and upstairs jobs (server missions/watch.ts): the watch is posted on
// the right floors, walking in the front door gets you seen and radioed up, the mark runs out of the
// building and gets away, a quiet way in (straight onto the floor) lets you do it with no alarm, and
// the back way in works: up the fire escape, in at the roof door (world/fireEscapes.ts).
// `npx tsx scripts/indoor-jobs.ts`
import { floorOf, groundOf } from '../src/shared/world/levels';
import { damagePed } from '../src/server/game/combat/damage';
import type { Player } from '../src/server/game/entities';
import { Room } from '../src/server/room';
import { ladders } from '../src/server/game/systems/lifts';
import { residentTitle, shownName } from '../src/server/game/professions';
import { roofDoors } from '../src/shared/world/roofDoors';

process.env.GRIDLOCK_DATA = 'data-smoke';
const room = new Room('INDR', 4242, 'free');
room.stop();
const msgs: string[] = [];
const joined = room.join('tester', { send: (d) => msgs.push(d), close: () => {} });
if (typeof joined === 'string') throw new Error(joined);
const pl: Player = joined;
room.stop();
const w = room.world;
const me = () => w.peds.get(pl.pid)!;
const tick = (n: number) => { for (let k = 0; k < n; k++) { me().hp = 999; room.tick(); } };
const put = (x: number, y: number) => { const p = me(); p.body.x = x; p.body.y = y; p.body.vx = p.body.vy = 0; p.body.alt = 0; };
const fails: string[] = [];
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) fails.push(what); };
tick(30);

function start(): NonNullable<typeof pl.mission> {
  put(1200, 1200);
  const err = room.missions.devJob(pl, 'hit_upstairs');
  if (err) throw new Error(err);
  return pl.mission!;
}

// 1. Posted on the right floors.
const censusSize = w.services!.census.residents.length;
let st = start();
const ind = st.indoors!, roles = st.watch!.list.map((s) => s.role);
console.log(`job in ${st.place} (floor ${ind.floor}), watch: ${roles.join(', ')}`);
check(ind.floor > 0, 'the mark is upstairs');
for (const s of st.watch!.list) {
  const p = w.peds.get(s.id)!;
  check(floorOf(p.body.x) === (s.role === 'lookout' ? 0 : ind.floor), `${s.role} on floor ${floorOf(p.body.x)}`);
}
check(roles.includes('lookout'), 'a lookout in the lobby');
// The city's own people (missions/crew.ts): the mark works or lives there, the rest hired for it.
const lot = ind.building.place.lot;
for (const s of st.watch!.list) {
  const p = w.peds.get(s.id)!, r = p.resident;
  console.log(`   ${s.role}: ${shownName(p.npcName ?? '?', r)}`);
  check(!!r && !!residentTitle(r), `the ${s.role} is a resident with a title`);
}
const markR = w.peds.get(st.focus)!.resident!;
check(st.name === markR.identity?.name, 'the job is called after him');
const homeLot = w.services!.census.households[markR.household - 1].lot;
// Nobody there who fits (no grown man free), it's the nearest who does.
console.log(`   the mark ${markR.job?.lot === lot || markR.side?.lot === lot ? 'works' : homeLot === lot ? 'lives' : 'lives near'} there`);
const hands = st.watch!.list.filter((s) => s.role !== 'mark').map((s) => w.peds.get(s.id)!.resident!);
check(hands.every((r) => [r.job, r.side].some((j) => j?.lot === lot && j.post?.startsWith('gig/'))), 'the lookout and the guards were hired for the job');
check(new Set(hands.map((r) => r.household)).size === hands.length, 'each from a different household');
check(hands.every((r) => r.id <= censusSize), 'all of them people who already lived in town');
room.missions.drop(pl);
check(hands.every((r) => ![r.job, r.side].some((j) => j?.post?.startsWith('gig/'))), 'the job over, they are let go');

// 2. In by the front door (three jobs, three buildings): the lookout sees you and radios up; the
// mark runs out and gets away.
for (let run = 0; run < 3; run++) {
  st = start();
  console.log(`-- front door: ${st.place} (watch: ${st.watch!.list.map((s) => s.role).join(', ')})`);
  const lobby = st.indoors!.building, door = lobby.place;
  const cx = (lobby.room.x0 + lobby.room.x1) / 2, cy = (lobby.room.y0 + lobby.room.y1) / 2, n = Math.hypot(cx - door.x, cy - door.y);
  put(door.x + ((cx - door.x) / n) * 1.2, door.y + ((cy - door.y) / n) * 1.2);
  tick(30);
  check(!!st.watch!.radioAt, 'the lookout saw you walk in the front door');
  tick(90);
  check(!!st.watch!.alarm, 'he radioed up: the floor is up in arms');
  check(/running/.test(JSON.stringify(msgs.slice(-40))), "objective: he's running");
  const mark = w.peds.get(st.focus)!;
  // Out of the way, on the street where the job started, so you don't block the stairs.
  put(1200, 1200);
  const floors = new Set<number>();
  for (let k = 0; k < 30 * 120 && pl.mission === st; k++) { tick(1); if (!mark.dead && w.peds.get(mark.id)) floors.add(floorOf(mark.body.x)); }
  check(floors.has(0), `the mark made it down to the street (floors seen ${[...floors].join(',')})`);
  check(pl.mission !== st && /got away/.test(msgs.slice(-20).join('')), 'he got away: the job failed');
  if (pl.mission === st) {
    console.log('   path:', JSON.stringify(st.watch!.path?.map((l) => [+l.x.toFixed(1), +l.y.toFixed(1), l.down ? 'down' : ''])));
    const r = lobby.room;
    console.log('   lobby', (r.x1 - r.x0).toFixed(1), 'x', (r.y1 - r.y0).toFixed(1), 'floor', floorOf(mark.body.x));
    console.log('   mark:', mark.ai!.task, JSON.stringify(mark.ai!.post), 'from the door', Math.hypot(mark.body.x - door.x, mark.body.y - door.y).toFixed(1), mark.body.x.toFixed(1), mark.body.y.toFixed(1));
    room.missions.drop(pl);
  }
}

// 3. A quiet way in: straight onto his floor, nobody sees you; the hit passes with no alarm.
st = start();
const lk = st.watch!.list.find((s) => s.role === 'lookout');
const m2 = w.peds.get(st.focus)!;
put(m2.body.x - Math.cos(m2.aim) * 6, m2.body.y - Math.sin(m2.aim) * 6);
tick(2);
const cash = pl.cash;
damagePed(w, m2, 9999, pl.pid);
tick(5);
check(!pl.mission && pl.cash > cash, 'the hit passed');
check(!!m2.resident?.deceased, 'he is dead in the census too');
check(!lk || !st.watch!.radioAt, 'the lookout never saw you');
const g = groundOf(m2.body.x, m2.body.y);
console.log(`(mark was at ${g.x.toFixed(1)}, ${g.y.toFixed(1)} floor ${g.f})`);

// 4. The back way: up the fire escape to the roof, in at the roof door onto the top floor, past the
// lobby's lookout; and back down the ladder.
let seq = 1e6;
const walk = (mx: number, my: number, n: number) => { for (let k = 0; k < n; k++) { pl.queue.push([seq++, mx, my, 0, 0, Math.atan2(my, mx), 0, -1]); tick(1); } };
st = start();
const bi = st.indoors!.building, k = w.city.interiors.indexOf(bi);
const ladder = ladders(w).find((l) => l.k === k), roofDoor = roofDoors(w.city).find((d) => d.k === k);
check(!!ladder && !!roofDoor, 'the building has a fire escape and a roof door');
if (ladder && roofDoor) {
  put(ladder.foot.x, ladder.foot.y);
  walk(-ladder.out.x, -ladder.out.y, 6);
  check(!!me().move,'ladder traversal underway');
  for(let step=0;me().move&&step<1200;step++)walk(0,0,1);
  check(Math.abs(me().body.alt - ladder.h) < 0.5, `up the ladder onto the roof (alt ${me().body.alt.toFixed(1)} of ${ladder.h.toFixed(1)})`);
  const p = me();
  p.body.x = roofDoor.step.x; p.body.y = roofDoor.step.y;
  walk(-roofDoor.out.x, -roofDoor.out.y, 20);
  check(floorOf(me().body.x) === bi.floors.length && me().body.alt < 0.5, `in at the roof door onto the top floor (floor ${floorOf(me().body.x)} of ${bi.floors.length})`);
  check(!st.watch!.radioAt, 'the lookout never saw you come in over the roof');
  p.body.x = ladder.top.x; p.body.y = ladder.top.y; p.body.alt = ladder.h;
  walk(ladder.out.x, ladder.out.y, 6);
  check(!!me().move,'ladder traversal underway');
  for(let step=0;me().move&&step<1200;step++)walk(0,0,1);
  const down = me().body.alt < 0.5 && floorOf(me().body.x) === 0 && Math.hypot(me().body.x - ladder.foot.x, me().body.y - ladder.foot.y) < 3;
  check(down, 'down the ladder to the street');
  if (!down) console.log('   me', me().body.x.toFixed(1), me().body.y.toFixed(1), 'alt', me().body.alt.toFixed(2), 'top', ladder.top.x.toFixed(1), ladder.top.y.toFixed(1), 'h', ladder.h, 'dead', me().dead, 'vehicle', me().vehicle);
}
console.log(`(${ladders(w).length} fire escapes in the city)`);
room.missions.drop(pl);

console.log(fails.length ? `${fails.length} FAILED` : 'all passed');
process.exit(fails.length ? 1 : 0);
