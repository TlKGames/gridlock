// Headless check of the stash job (server missions/stash.ts): a package up in a rival's apartment with
// one of theirs sitting on it, a lookout in the lobby and neighbors at their doors. In the front
// door, the sitter runs with it: drop him and pick it up where he fell, then deliver it. Unseen,
// drop him where he sits and it's still where it was. `npx tsx scripts/stash.ts`
import { floorOf } from '../src/shared/world/levels';
import { damagePed } from '../src/server/game/combat/damage';
import type { Player } from '../src/server/game/entities';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { shownName } from '../src/server/game/professions';

import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { deterministic } from '../src/server/game/determinism';
import { Rng } from '../src/shared/rng';

async function replay(scenario: 'escape' | 'drop' | 'unseen') {
  deterministic();
  const rng = new Rng(4);
  Math.random = () => rng.next();
  const { Room } = await import('../src/server/room');
  // This Bayhaven apartment has available tenants to cast at the doors alongside the sitter.
  const room = new Room('STSH', 4245, 'free');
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
  const check = (ok: boolean, what: string) => { assert(ok, what); console.log('ok', what); };
  // Everything said since `from` (the objective is sent when it changes, not every tick).
  let from = 0;
  const objective = () => msgs.slice(from).join('');
  tick(30);

  function start() {
    put(1200, 1200);
    const err = room.missions.devJob(pl, 'courier_stash');
    if (err) throw new Error(err);
    return pl.mission!;
  }
  const st = start();
  const live = () => assert(pl.mission === st, 'the original mission must still be active');
  function result() {
    return msgs.map(data => JSON.parse(data)).filter(m => m.t === 'mission' && m.result).map(m => m.result);
  }
  function pickUpAndDeliver() {
    live();
    assert.equal(st.stage, 0);
    put(st.point!.x, st.point!.y);
    tick(10);
    live();
    assert.equal(st.stage, 1, 'picked up the package');
    assert.deepEqual(result(), []);
    const cash = pl.cash, earned = pl.earned;
    assert(st.reward > 0);
    put(st.dest!.x, st.dest!.y);
    tick(10);
    assert(!pl.mission);
    assert.deepEqual(result(), ['passed']);
    assert.equal(pl.cash - cash, st.reward);
    assert.equal(pl.earned - earned, st.reward);
    console.log(scenario, 'passed and paid', st.reward);
  }

  const ind = st.indoors!, sitter = w.peds.get(st.focus)!;
  console.log(`stash in ${st.place}, watch: ${st.watch!.list.map((s) => s.role).join(', ')}`);
  check(ind.floor > 0 && floorOf(sitter.body.x) === ind.floor, 'the sitter is up on the floor');
  check(st.watch!.list.some((s) => s.role === 'lookout'), 'a lookout in the lobby');
  let neighbours = 0, tenants = 0;
  const census = w.services!.census, lot = ind.building.place.lot;
  const livesHere = (r: { household: number } | undefined) => !!r && census.households[r.household - 1].lot === lot;
  for (const p of w.peds.values()) if (p.ai?.post?.doing === 'At their door' && floorOf(p.body.x) === ind.floor) {
    neighbours++;
    if (livesHere(p.resident)) tenants++;
    console.log(`   neighbor: ${shownName(p.npcName ?? '?', p.resident)}`);
  }
  check(neighbours > 0, `neighbors out at their doors (${neighbours})`);
  check(tenants === neighbours, 'the neighbors live in the building');
  console.log(`   sitter: ${shownName(sitter.npcName ?? '?', sitter.resident)}`);
  check(st.name === sitter.resident?.identity?.name, 'the sitter is one of the city, the job called after him');
  const lookoutPed = w.peds.get(st.watch!.list.find((s) => s.role === 'lookout')?.id ?? 0);
  console.log(`   lookout: ${shownName(lookoutPed?.npcName ?? '?', lookoutPed?.resident)}`);
  const lr = lookoutPed?.resident;
  check([lr?.job, lr?.side].some((j) => j?.post?.startsWith('gig/')), 'the lookout was hired for the job');

  // If the lookout never sees the player, the package stays in the apartment.
  if (scenario === 'unseen') {
    const at = { ...st.point! };
    put(sitter.body.x - Math.cos(sitter.aim) * 6, sitter.body.y - Math.sin(sitter.aim) * 6);
    tick(2);
    live();
    damagePed(w, sitter, 9999, pl.pid);
    tick(5);
    live();
    check(st.watch!.stash === 'there' && st.point!.x === at.x && st.point!.y === at.y, 'the package is still where it was');
    check(!st.watch!.radioAt, 'the lookout never saw you');
    pickUpAndDeliver();
    return;
  }

  const i = ind.building, door = i.place;
  const cx = (i.room.x0 + i.room.x1) / 2, cy = (i.room.y0 + i.room.y1) / 2, n = Math.hypot(cx - door.x, cy - door.y);
  put(door.x + ((cx - door.x) / n) * 1.2, door.y + ((cy - door.y) / n) * 1.2);
  from = msgs.length;
  for (let t = 0; t < 150 && st.watch!.stash !== 'held'; t++) {
    tick(1);
    live();
  }
  check(st.watch!.stash === 'held' && /running with the package/.test(objective()), 'seen coming: the sitter runs with it');
  put(1200, 1200);
  if (scenario === 'escape') {
    const earned = pl.earned, cash = pl.cash;
    for (let t = 0; t < 30 * 60 && pl.mission === st; t++) tick(1);
    assert(!pl.mission);
    assert.deepEqual(result(), ['failed']);
    assert.equal(pl.earned, earned);
    assert.equal(pl.cash, cash);
    assert(!w.peds.has(st.focus), 'the sitter got away');
    console.log('escape failed without a payout');
    return;
  }
  // Intercept on the first movement beyond the pickup, before the escape timer.
  for (let t = 0; t < 180 && Math.hypot(st.point!.x - ind.spot.x, st.point!.y - ind.spot.y) <= 2; t++) {
    tick(1);
    live();
  }
  const ran = Math.hypot(st.point!.x - ind.spot.x, st.point!.y - ind.spot.y) > 2 || floorOf(st.point!.x) !== ind.floor;
  check(ran, 'the package goes where he goes');
  from = msgs.length;
  damagePed(w, sitter, 9999, pl.pid);
  tick(5);
  live();
  check(st.watch!.stash === 'dropped' && /he dropped/.test(objective()), 'dropped where he fell');
  pickUpAndDeliver();
}

// A fresh process resets the deterministic VIN sequence as well as the world RNG.
const cases = ['escape', 'drop', 'unseen'] as const;
if (!process.argv[2]) {
  for (const scenario of cases) execFileSync(process.execPath, [...process.execArgv, process.argv[1], scenario], { stdio: 'inherit' });
  console.log('all passed');
} else {
  const scenario = cases.find(c => c === process.argv[2]);
  assert(scenario);
  const dir = mkdtempSync(join(tmpdir(), 'gridlock-stash-'));
  process.env.GRIDLOCK_DATA = dir;
  try { await replay(scenario); } finally { rmSync(dir, { recursive: true, force: true }); }
}
process.exit(0);
