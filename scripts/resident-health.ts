import assert from 'node:assert/strict';
import { Room } from '../src/server/room';
import { RULES, PEDS } from '../src/shared/packs';
import { PF, type S2C } from '../src/shared/protocol';
import { parseSave, SAVE_VERSION } from '../src/server/persist';
import { encodeResident } from '../src/server/residentCodec';
import { assignHealth, healthEvent, conditionFlags, walkFactor, wellbeing } from '../src/server/game/residentHealth';
import { spawnPed } from '../src/server/game/factory';
import { inspectEntity } from '../src/server/game/inspection';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { scheduledLot, type Resident } from '../src/server/game/census';
import { setOutings } from '../src/server/game/outings';
import { footDestination, resumeRoute, walkCommute } from '../src/server/game/ai/commute';
import { settled, loadRoom } from './saveStore';

const spec = RULES.residentHealth!;
assert.equal(new Set(spec.conditions.map(s => s.id)).size, 24);
const legacy = { id: 1, household: 1, age: 39, job: null };
for (const version of [20, 21]) {
  const row = version === 20 ? legacy : JSON.parse(encodeResident(legacy));
  const save = parseSave(JSON.stringify({ version, seed: 1337, gameMinutes: 720, owners: [], profiles: {},
    census: { residents: [row] } }))!;
  assert.equal(save.version, SAVE_VERSION);
  assert.deepEqual(save.census!.residents[0], legacy);
}
const room = new Room('HLTH', RULES.citySeed);
room.stop();
const c = room.census, w = room.world, pool = w.services!.pool!;
const records = c.residents.filter(r => r.conditions);
assert(c.healthReady && records.length && records.length < c.residents.length);
const counts = new Map<string, number>();
for (const r of c.residents) {
  const copy = { ...r, conditions: undefined } as Resident;
  assignHealth(copy, w.seed);
  assert.deepEqual(copy.conditions, r.conditions);
  assert((r.conditions?.length ?? 0) <= 3);
  for (const [id, level] of r.conditions ?? []) {
    const def = spec.conditions.find(s => s.id === id)!;
    assert(def && level >= 1 && level <= 3);
    if (def.kind === 'addiction') assert(r.age! >= 18);
    if (id === 'memory') assert(r.age! >= 65);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
}
console.log('PASS seeded records', c.residents.length, records.length, counts.size, 'types', 'limps', counts.get('knee'), 'patches', counts.get('eye'), 'hands', counts.get('hand'));
const person: Resident = { ...legacy };
const old = [spec.lossChance, spec.evictionChance];
try {
  spec.lossChance = spec.evictionChance = 1;
  assert(healthEvent(person, w.seed, 1, 'loss'));
  assert(!healthEvent(person, w.seed, 1, 'loss'));
  assert(healthEvent(person, w.seed, 2, 'eviction'));
  assert(!healthEvent(person, w.seed, 2, 'eviction'));
} finally { [spec.lossChance, spec.evictionChance] = old; }

const r = c.residents.find(r => r.job?.firm && !r.side && !r.deceased && (r.age ?? 0) >= 18 &&
  r.outings?.some(o => o.stay >= 100) && !pool.live(r))!;
const job = r.job!, name = r.identity!.name;
r.conditions = [['knee', 2], ['eye', 1], ['depression', 3]];
function replan(person: Resident) { delete person.outings; setOutings(w.city, c, [person]); }
replan(r);
pool.refresh(r);
assert(r.outings?.some(o => o.stay === 55 || o.stay === 75));
for (let i = 0; i < job.duration; i++) assert.equal(scheduledLot(c, r, (job.start + i) % 1440), job.lot);
w.gameMinutes = job.start;
const arch = PEDS.findIndex(s => s.behaviour === 'civilian' && !s.talker && !s.rover);
const goal = footDestination(w, job.lot), start = goal.curb;
const npc = spawnPed(w, arch, start.x, start.y);
pool.bind(r, npc);
npc.ai!.task = 'wander';
npc.commute = goal;
resumeRoute(npc, [{ x: start.x + 8, y: start.y }], false);
walkCommute(w, npc, goal, 1 / 30);
assert(Math.abs(Math.hypot(npc.ctl.mx, npc.ctl.my) * npc.spec.runSpeed - npc.spec.walkSpeed * .88) < 1e-6);
pool.checkpoint(npc);
pool.unload(npc);
assert(!pool.live(r) && r.walk);
assert.equal(r.walk.speed, npc.spec.walkSpeed * walkFactor(r) / RULES.gameMinutesPerSecond);
w.gameMinutes += 20;
pool.resumeWalks();
assert.equal(r.occupiedLot, job.lot);
assert.notEqual(scheduledLot(c, r, (job.start + job.duration + 1) % 1440), job.lot);
assert(!r.walk);
console.log('PASS temporary unloading, offscreen arrival, shift and shortened leisure', name, job.lot);

function join(room: Room, name: string) {
  const received: S2C[] = [];
  const pl = room.join(name, { send: s => received.push(JSON.parse(s)), close() {} });
  room.stop();
  if (typeof pl === 'string') throw Error(pl);
  const ped = room.world.peds.get(pl.pid)!;
  const last = <K extends S2C['t']>(t: K) => received.filter((m): m is Extract<S2C, { t: K }> => m.t === t).at(-1);
  return { pl, ped, received, last };
}
const a = join(room, 'Sam'), b = join(room, 'Lee');
const p = a.ped.body;
Object.assign(b.ped.body, { x: p.x + 2, y: p.y });
const live = spawnPed(w, arch, p.x + 1, p.y);
pool.bind(r, live);
live.ai!.task = 'stand';
assert.equal(live.npcName, name);
assert.equal(live.residentFlags, PF.patch | PF.limp);
assert.equal(conditionFlags({ ...legacy, conditions: [['hand', 1]] }), PF.leftHandAbsent);
const view = JSON.stringify(inspectEntity(w, c, live.id));
assert(view.includes('Limp') && view.includes('Eye patch') && !view.includes('depression'));
w.rebuildHashes();
const snapshot = buildSnapshot(w, a.pl);
assert(snapshot.t === 's');
const row = snapshot.e.find(e => e[0] === live.id)!;
assert.equal(row[6] & (PF.patch | PF.limp), PF.patch | PF.limp);
assert(!JSON.stringify(snapshot).includes('depression'));
const greet = () => { w.time += 3; room.onMessage(a.pl, { t: 'talk', ped: live.id }); };
const ask = () => { w.time++; room.onMessage(a.pl, { t: 'ask', ped: live.id, topic: 'Wellbeing' }); };
greet();
assert(!a.last('topics')?.wellbeing);
const first = a.received.length;
ask();
assert.equal(a.received.length, first);
greet();
assert(a.last('topics')?.wellbeing);
w.gameDay = (2 - r.id % 3 + 3) % 3;
const before = b.received.length;
ask();
assert.equal(a.last('meet')?.says, wellbeing(r, w.gameDay));
assert(a.last('meet')?.says.includes('depression'));
assert.equal(b.received.length, before);
r.feelings = { [a.pl.ownerKey]: -15 };
ask();
assert(a.last('meet')?.says.includes('myself'));
delete r.feelings;
assert(!JSON.stringify(a.pl.journal).includes('depression'));
p.x += 20;
const n = a.received.length;
ask();
assert.equal(a.received.length, n);
console.log('PASS private reply, first contact, snapshot, inspection, journal and distance');
pool.unload(live);
await room.leave(a.pl);
await room.leave(b.pl);
await room.persist();
await settled();
const saved = loadRoom('HLTH')!.census!;
const restored = new Room('HLTH', RULES.citySeed);
restored.stop();
assert.deepEqual(saved.residents.map(r => r.conditions), c.residents.map(r => r.conditions));
assert.deepEqual(restored.census.residents.map(r => r.conditions), c.residents.map(r => r.conditions));
const back = join(restored, 'Sam');
const again = restored.census.residents.find(o => o.id === r.id)!;
assert.equal(again.identity?.name, name);
assert.deepEqual(again.outings, r.outings);
const face = spawnPed(restored.world, arch, back.ped.body.x + 1, back.ped.body.y);
restored.world.services!.pool!.bind(again, face);
face.ai!.task = 'stand';
restored.world.time += 3;
restored.onMessage(back.pl, { t: 'talk', ped: face.id });
assert(back.last('topics')?.wellbeing);
assert.equal(face.residentFlags, live.residentFlags);
console.log('PASS v20/v21 migration, save, reopen and reconnect');
