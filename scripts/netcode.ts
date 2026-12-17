// Headless check of driving over a real network's timing: a player drives a car while the client
// predicts it (client/game/predict.ts) and the server runs its own clock (room.ts). Inputs and
// snapshots arrive late and unevenly (latency plus jitter, in order as over a WebSocket), the
// server's timer fires late now and then (as Node's does on Windows), and the browser's frames
// are uneven. Every correction the client takes when a snapshot arrives is the car jumping on
// screen: on open road they should be rare and small. The town's emptied (no traffic, people or
// parked cars) so only the timing's on trial. `npx tsx scripts/netcode.ts` (NETDBG=1 lists them)
import { VEHICLES, vehicleIndex } from '../src/shared/packs';
import { VehicleImpacts } from '../src/client/game/vehicleImpacts';
import { EK, type InputMsg, Mode, type S2C, TICK_HZ } from '../src/shared/protocol';
import { DT } from '../src/shared/sim/physics';
import { Predictor } from '../src/client/game/predict';
import { EntityStore } from '../src/client/net/entities';
import type { StreetPropsView } from '../src/client/render/breakables';
import { Breakables } from '../src/shared/world/breakables';
import { seatPed, spawnVehicle } from '../src/server/game/factory';
import { buildSnapshot } from '../src/server/game/systems/snapshot';
import { Room } from '../src/server/room';

process.env.GRIDLOCK_DATA = process.env.GRIDLOCK_DATA ?? 'data-smoke';
let failures = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failures++; };

/** A seeded random (the run's the same every time). */
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

interface Run { corrections: number[]; snaps: number; worst: number; top: number; starved: number; hit?: boolean }

function drive(label: string, seconds: number, lag: number, jitter: number, serverLate: number, hitch: number, crash = false): Run {
  seed = 7;
  const room = new Room('NETC', 4242);
  room.stop();
  const inbox: { at: number; m: S2C }[] = [];
  let now = 0; // ms
  let snapLag = lag;
  const pl = room.join('driver', { send: (d) => { if (d.startsWith('{"t":"s"')) { snapLag = Math.max(snapLag, now + lag + rnd() * jitter) - now; inbox.push({ at: now + snapLag, m: JSON.parse(d) as S2C }); } }, close: () => {} });
  if (typeof pl === 'string') throw new Error(pl);
  room.stop();
  const w = room.world;
  // Quiet the city (no traffic or people to bump): only the timing's on trial here.
  for (const p of [...w.peds.values()]) if (p.id !== pl.pid) w.peds.delete(p.id);
  for (const v of [...w.vehicles.values()]) w.vehicles.delete(v.id);
  const me = w.peds.get(pl.pid)!;
  // A long straight road near the middle of town, driven along from one end.
  const segs = [...w.map.city.segs];
  const cx = segs.reduce((a, s) => a + s.x0, 0) / segs.length, cy = segs.reduce((a, s) => a + s.y0, 0) / segs.length;
  const road = segs.filter((s) => !s.bridge && !s.trail && Math.hypot(s.x1 - s.x0, s.y1 - s.y0) > 120)
    .sort((a, b) => Math.hypot(a.x0 - cx, a.y0 - cy) - Math.hypot(b.x0 - cx, b.y0 - cy))[0];
  const startX = road.x0 + (road.axis === 'h' ? 10 : 2), startY = road.y0 + (road.axis === 'v' ? 10 : 2), startA = road.axis === 'h' ? 0 : Math.PI / 2;
  const car = spawnVehicle(w, vehicleIndex('sedan'), startX, startY, startA);
  // `crash`: a car parked in the lane 60 m on, a little off center (a glancing blow, so a spin).
  const along = (m: number, side: number) => road.axis === 'h' ? { x: startX + m, y: startY + side } : { x: startX - side, y: startY + m };
  const parkAt = along(60, -1.6);
  const parked = crash ? spawnVehicle(w, vehicleIndex('sedan'), parkAt.x, parkAt.y, startA) : null;
  let lastReset = 0;
  seatPed(w, me, car, 0);
  // The client.
  const pred = new Predictor(w.statics, w.map);
  pred.clock = () => now;
  const targets=new EntityStore();
  if (parked) {
    targets.all.set(parked.id,{id:parked.id,kind:EK.Veh,x:0,y:0,angle:0,alt:0,vx:0,vy:0,
      turret:0,trailer:0,data:[parked.id,EK.Veh,parked.type],samples:[],seen:0});
    pred.contacts=new VehicleImpacts(targets,w.statics,()=>undefined,()=>{});
  }
  // Street props, as the client's drawn ones (render/breakables.ts) without the drawing.
  const knocked = new Set<number>();
  pred.furniture = { props: new Breakables(w.map.city), standing: (i: number) => !knocked.has(i), knock: (i: number) => { knocked.add(i); } } as unknown as StreetPropsView;
  const out: { at: number; inp: InputMsg }[] = [];
  let seq = 0, inLag = lag;
  let cAcc = 0, cLast = 0, sAcc = 0, sLast = 0, nextServer = 0, nextFrame = 0;
  const run: Run = { corrections: [], snaps: 0, worst: 0, top: 0, starved: 0 };
  const end = seconds * 1000;
  let first = true;
  for (now = 0; now < end; now += 1) {
    // Server: a timer meant for every half tick, at the OS's timer grain (15.6 ms), late now and then.
    if (now >= nextServer) {
      sAcc += now - sLast; sLast = now;
      for (let n = 0; sAcc >= 1000 / TICK_HZ && n < 4; n++) {
        sAcc -= 1000 / TICK_HZ;
        if (!pl.queue.length && now > 3000) run.starved++;
        room.tick();
        // Nobody else in town (the population keeps parking cars and walking people in).
        for (const id of [...w.vehicles.keys()]) if (id !== car.id && id !== parked?.id) w.vehicles.delete(id);
        for (const id of [...w.peds.keys()]) if (id !== me.id) w.peds.delete(id);
        // Back to the start of the road now and then, before it runs out (not counted: a teleport).
        if (now - lastReset > 5000) {
          lastReset = now;
          car.body.x = startX; car.body.y = startY; car.body.angle = startA; car.body.vx = car.body.vy = car.body.av = 0;
          car.hp = car.spec.hp; car.burning = -1; me.hp = 100;
          if (parked) { Object.assign(parked.body, { x: parkAt.x, y: parkAt.y, angle: startA, vx: 0, vy: 0, av: 0 }); parked.hp = parked.spec.hp; parked.burning = -1; }
        }
      }
      nextServer = now + 15.625 * (rnd() < serverLate ? 2 + Math.floor(rnd() * 2) : 1);
    }
    // Inputs reach the server.
    while (out.length && out[0].at <= now) pl.queue.push(out.shift()!.inp);
    // Snapshots reach the client.
    while (inbox.length && inbox[0].at <= now) {
      const m = inbox.shift()!.m;
      if (m.t !== 's') continue;
      const bx = pred.body.x, by = pred.body.y;
      const was = pred.active;
      pred.reconcile(m.you, m.ack);
      if (was && m.you.mode === Mode.Driver && now > 3000 && now - lastReset > 1000) {
        const d = Math.hypot(pred.body.x - bx, pred.body.y - by);
        run.snaps++;
        if (d > 0.05) run.corrections.push(d);
        if (parked && Math.hypot(parked.body.vx, parked.body.vy) > 1) run.hit = true;
        if (d > 0.05 && process.env.NETDBG) console.log(`  correction ${d.toFixed(2)} m at ${now} ms (${now - lastReset} after reset), queue ${pl.queue.length}, car ${car.body.x.toFixed(1)},${car.body.y.toFixed(1)} v ${Math.hypot(car.body.vx, car.body.vy).toFixed(1)}`);
        run.worst = Math.max(run.worst, d);
        run.top = Math.max(run.top, Math.hypot(pred.body.vx, pred.body.vy));
      }
    }
    // Client frames: about 60 a second, uneven, and every few seconds a long one (a collection,
    // a new stretch of town being built: driving's when the browser hitches most).
    if (now >= nextFrame) {
      nextFrame = now + 16 + (rnd() < 0.1 ? rnd() * 20 : 0) + (rnd() < hitch ? 60 + rnd() * 90 : 0);
      cAcc += (now - cLast) / 1000; cLast = now;
      for (let n = 0; cAcc >= DT && n < 4; n++) {
        cAcc -= DT;
        if (!pred.active && !first) continue;
        first = false;
        const t = now / 1000;
        // Full gas down the road with small steering weaves (back to its start every 5 s).
        const inp: InputMsg = [++seq, 0, 0, 1, Math.sin(t * 2.1) * 0.05, 0, 0, -1];
        // The parked car where the server has it now (the client's obstacleLead aims for that), plus
        // what our own predicted hits have done to it that the server hasn't had our input for yet
        // (the game adds the same, game.ts kickOffsets).
        if (parked) {
          pred.contactLag = inLag/1000 + DT;
          Object.assign(targets.all.get(parked.id)!,parked.body);
          const offsets=pred.kickOffsets(now,pred.contactLag);
          pred.contacts!.project(now,pred.contactLag,offsets);
          const k = offsets.get(parked.id) ?? { dx: 0, dy: 0, da: 0 };
          pred.obstacles = [{ x: parked.body.x + k.dx, y: parked.body.y + k.dy, angle: parked.body.angle + k.da, hl: parked.spec.length / 2, hw: parked.spec.width / 2, id: parked.id, vx: parked.body.vx, vy: parked.body.vy, heft: parked.spec }];
        }
        pred.apply(inp);
        inLag = Math.max(inLag, now + lag + rnd() * jitter) - now; // in order, as over TCP
        out.push({ at: now + inLag, inp });
        inLag = Math.max(lag, inLag - 1);
      }
    }
    snapLag = Math.max(lag, snapLag - 1);
  }
  const c = run.corrections;
  const avg = c.length ? c.reduce((a, b) => a + b, 0) / c.length : 0;
  console.log(`  ${label}: ${run.snaps} snapshots, ${c.length} corrections (${((c.length / Math.max(1, run.snaps)) * 100).toFixed(1)}%), avg ${avg.toFixed(2)} m, worst ${run.worst.toFixed(2)} m; ${VEHICLES[car.type].id} up to ${run.top.toFixed(0)} m/s; ${run.starved} ticks with no input waiting`);
  return run;
}

// RTQR recording: steering continued at 30 Hz during a 2,896 ms snapshot
// outage. Use the real input boundary, room timer, driver and reconciler.
// The server processes one overdue step per turn with no wall-clock sleeps.
function replayOutage(): void {
  const room = new Room('HJMP', 4242);
  const packets: S2C[] = [];
  const pl = room.join('outage', { send(data) {
    if (data.startsWith('{"t":"s"')) packets.push(JSON.parse(data));
  }, close() {} });
  room.stop();
  if (typeof pl === 'string') throw new Error(pl);
  const w = room.world;
  const emptyStreet = () => {
    for (const id of w.vehicles.keys()) if (id !== car.id) w.vehicles.delete(id);
    for (const id of w.peds.keys()) if (id !== pl.pid) w.peds.delete(id);
  };
  const road = w.city.segs.filter(s => !s.bridge && !s.trail)
    .sort((a, b) => (b.x1 - b.x0 + b.y1 - b.y0) - (a.x1 - a.x0 + a.y1 - a.y0))[0];
  const h = road.axis === 'h';
  const car = spawnVehicle(w, vehicleIndex('sedan'), road.x0 + (h ? 10 : 2), road.y0 + (h ? 2 : 10), h ? 0 : Math.PI / 2);
  emptyStreet();
  seatPed(w, w.peds.get(pl.pid)!, car, 0);
  if (h) car.body.vx = 26; else car.body.vy = 26;
  const pred = new Predictor(w.statics, w.map);
  const first = buildSnapshot(w, pl);
  if (first.t !== 's') throw new Error('Missing driver snapshot');
  pred.reconcile(first.you, first.ack);
  const start = { ...car.body };
  const clock = room as unknown as { lastT: number; acc: number; frame(): void };
  const send = (seq: number) => {
    const inp: InputMsg = [seq, 0, 0, 1, Math.sin(seq * 0.09) * 0.01, 0, 0, -1];
    pred.apply(inp);
    room.onMessage(pl, { t: 'in', i: [inp] });
  };
  const count = Math.round(2.896 * TICK_HZ);
  for (let i = 1; i <= count; i++) send(i);
  const distance = Math.hypot(pred.body.x - start.x, pred.body.y - start.y);
  clock.acc = 0;
  clock.lastT = performance.now() - count * 1000 / TICK_HZ - 1;
  let lost = 0, worst = 0, received = 0, sent = count;
  for (let i = 1; i <= count; i++) {
    // Inputs keep arriving while the room catches up.
    if (i % 3 === 0) { send(++sent); clock.lastT -= 1000 / TICK_HZ; }
    const previous = pl.ack;
    clock.frame();
    emptyStreet();
    lost += Math.max(0, pl.ack - previous - 1);
    for (const m of packets.splice(0)) if (m.t === 's') {
      pred.reconcile(m.you, m.ack);
      worst = Math.max(worst, pred.pulled);
      received++;
    }
  }
  console.log(`  RTQR: ${distance.toFixed(2)} m predicted, ${lost} skipped inputs, ${received} snapshots, max pull ${worst.toFixed(3)} m`);
  check(distance > 55 && received > 0 && !lost && pl.ack === count && worst < 0.05,
    'the driver keeps steering across a 2.9 s room stall without a jump');
}
replayOutage();

const steady = drive('steady network', 30, 30, 0, 0, 0);
check(steady.corrections.length <= steady.snaps * 0.02, 'a steady network: the car is almost never corrected');
const jittery = drive('jittery network', 30, 30, 25, 0.1, 0);
check(jittery.corrections.length <= jittery.snaps * 0.02, 'jitter and a late server timer: corrections stay rare');
const hitchy = drive('browser hitches', 30, 30, 25, 0.1, 0.01);
check(hitchy.corrections.length <= hitchy.snaps * 0.02, 'long browser frames: corrections stay rare');
const bad = drive('bad network', 30, 80, 60, 0.15, 0.01);
check(bad.corrections.length <= bad.snaps * 0.03, 'a bad network: corrections stay rare');
const crash = drive('crashing into a parked car', 30, 30, 10, 0, 0, true);
check(!!crash.hit, 'the crash run really hits the parked car');
// The client moves the car it hits at once by the same bump (predict.ts kickOffsets), so shoving a
// car along stays close too (worst ~0.45 m).
check(crash.worst < 0.6, 'a crash: the client bumps the way the server does (no jump over 0.6 m)');
for (const r of [steady, jittery, hitchy, bad]) r.corrections.sort((a, b) => b - a);
check([steady, jittery, hitchy, bad].every((r) => (r.corrections[1] ?? 0) < 0.5), 'no repeated big jumps (over half a meter)');

/** Other cars as drawn (client/net/entities.ts): one at a steady 15 m/s, its snapshots arriving
 *  as late as `late()` says (in order), frames at 60 a second. A frame whose step along differs
 *  from the car's true step by over 15 cm is a visible skip (or a stall). */
function others(label: string, late: () => number): { skips: number; starved: number; frames: number; delay: number } {
  seed = 11;
  let clock = 0;
  const realNow = performance.now.bind(performance);
  Object.defineProperty(performance, 'now', { value: () => clock, configurable: true });
  const store = new EntityStore();
  const SPEED = 15, SNAP = (1000 / TICK_HZ) * 2;
  const inbox: { at: number; st: number }[] = [];
  let arrive = 0, prevX = NaN, prevRt = NaN, skips = 0, starved = 0, frames = 0, lastSt = -1;
  for (let st = 0; st < 60_000; st += SNAP) { arrive = Math.max(arrive, st + 40 + late()); inbox.push({ at: arrive, st }); }
  for (clock = 0; clock < 60_000; clock += 1000 / 60) {
    while (inbox.length && inbox[0].at <= clock) { const s = inbox.shift()!; lastSt = s.st; store.ingest(s.st, [[1, 1, 0, (SPEED * s.st) / 1000, 0, 0, 0, 0, 0, 0, 0, 0]], []); }
    if (lastSt < 0) continue;
    store.update();
    const e = store.all.get(1)!;
    if (clock > 15_000) {
      frames++;
      if (store.renderTime > lastSt) starved++;
      const want = (SPEED * (store.renderTime - prevRt)) / 1000;
      if (Math.abs(e.x - prevX - want) > 0.15) skips++;
    }
    prevX = e.x; prevRt = store.renderTime;
  }
  Object.defineProperty(performance, 'now', { value: realNow, configurable: true });
  console.log(`  ${label}: ${skips} skips, ${starved} frames past the newest snapshot, of ${frames}; drawn ${Math.round(store.delay)} ms behind`);
  return { skips, starved, frames, delay: store.delay };
}
// As production measured it (2026-12-01, ~110 ms ping): half late by 31 ms or more, one in ten
// by 62, one in a hundred by 131.
const prodLate = () => { const r = rnd(); return r < 0.5 ? rnd() * 31 : r < 0.9 ? 31 + rnd() * 31 : r < 0.99 ? 62 + rnd() * 69 : 131 + rnd() * 150; };
const lan = others('other cars, local network', () => rnd() * 8);
check(lan.skips === 0 && lan.delay < 110, 'other cars on a local network: smooth, drawn barely behind');
const prod = others('other cars, production jitter', prodLate);
check(prod.skips <= prod.frames * 0.005, 'other cars over production\'s jitter: skips under 1 frame in 200');
console.log(failures ? `${failures} FAILED` : 'all ok');
process.exit(failures ? 1 : 0);
