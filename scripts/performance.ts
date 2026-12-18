// Accelerated room soak. Snapshots are built and serialized, then discarded before transport.
import { readFileSync } from 'node:fs';
import { PerformanceObserver, type PerformanceEntry } from 'node:perf_hooks';
import { setImmediate as nextTurn } from 'node:timers/promises';
import type { TraceWalk } from '../src/server/game/ai/brain';
import { TICK_HZ } from '../src/shared/protocol';
import { StallTrace, breakdown, gcOverlap } from './stallTrace';
import { Rng } from '../src/shared/rng';
import { MAP_H } from '../src/shared/world/cityTypes';

const traceStalls = process.argv.includes('--trace-stalls');
// Replay the original mountainous three-observer ride without a saved room.
// node --expose-gc --import tsx scripts/performance.ts 10 ride --g20 --trace-stalls
const auditRide = process.argv.includes('--g20');
const fixedWork = process.argv.includes('--deterministic');
const [duration, scenario = 'quiet', checkpoint] = process.argv.slice(2)
  .filter(arg => !['--trace-stalls', '--g20', '--deterministic'].includes(arg));
if (auditRide && (scenario !== 'ride' || checkpoint)) throw Error('--g20 requires ride and a fresh room.');
const minutes = Number(duration ?? 10);
if (!Number.isSafeInteger(minutes) || minutes < 1) throw new Error('Supply a positive whole number of minutes.');
if (!['quiet', 'busy', 'ride'].includes(scenario)) throw new Error('Choose quiet, busy or ride.');
const budget = 1000 / TICK_HZ;
const { loadRoom, savedUniverse, slotText, store } = await import('./saveStore');
const collections: PerformanceEntry[] = [];
const observer = traceStalls ? new PerformanceObserver(list => collections.push(...list.getEntries())) : undefined;
try {
  const rng = new Rng(1337);
  Math.random = () => rng.next();
  let seed = 1337;
  if (checkpoint) {
    const text = readFileSync(checkpoint, 'utf8'), head = JSON.parse(text) as { universe?: string; version?: number };
    store.putSync('PERF', head.universe ?? 'bayhaven', text, head.version);
    const universe = savedUniverse('PERF');
    if (!universe) throw new Error('The checkpoint must be a room save from the current save version.');
    const { installUniverse } = await import('../src/shared/packs');
    const { loadUniverse } = await import('../src/universes');
    installUniverse(await loadUniverse(universe));
    const save = loadRoom('PERF');
    if (!save || !Number.isSafeInteger(save.seed)) throw new Error('Missing or invalid city seed in the checkpoint.');
    seed = save.seed;
  }
  // Repeat the same AI work and VIN sequence when comparing revisions.
  if (fixedWork) (await import('../src/server/game/determinism')).deterministic();
  const { Room } = await import('../src/server/room');
  const { localEnv } = await import('../src/server/db/roomStorage');
  const { generationFor } = await import('../src/shared/landscape');
  if (auditRide) seed = 683927;
  const room = auditRide ? new Room('PERF', seed, undefined, undefined, undefined, false, {
    ...localEnv('PERF'), landscape: { elevation: 100, coast: 100, river: 100,
      generation: { ...generationFor(seed, { rail: 'On' }, 'mountains')!, version: 7 } },
  }) : new Room('PERF', seed);
  const w = room.world;
  if (auditRide) console.log(JSON.stringify(w.city.landscape));
  const checkEntities = () => {
    const vins = new Set<string>();
    for (const p of w.peds.values()) {
      if (!Number.isFinite(p.body.x + p.body.y + p.hp)) throw Error('Invalid pedestrian ' + p.id);
      if (p.vehicle && w.vehicles.get(p.vehicle)?.seats[p.seat] !== p.id) throw Error('Missing seat for ' + p.id);
    }
    for (const v of w.vehicles.values()) {
      if (!Number.isFinite(v.body.x + v.body.y + v.hp)) throw Error('Invalid vehicle ' + v.id);
      if (v.vin && vins.has(v.vin)) throw Error('Duplicate VIN ' + v.vin);
      if (v.vin) vins.add(v.vin);
      v.seats.forEach((id, i) => {
        const p = id && w.peds.get(id);
        if (id && (!p || p.vehicle !== v.id || p.seat !== i)) throw Error('Invalid occupant in ' + v.id);
      });
    }
  };
  const joinObserver = (name: string) => {
    const player = room.join(name, { send() {}, close() {} });
    if (typeof player === 'string') throw new Error(player);
    return w.peds.get(player.pid)!;
  };
  const rider = joinObserver('Hospital');
  if (scenario !== 'quiet') {
    for (const [i, [x, y]] of [[.3, .42], [.74, .3]].entries()) {
      const observer = joinObserver('District ' + (i + 2));
      // (Fractions of the map's height, as district seeds are: worldSpec.ts.)
      const n = w.map.nearestNode(MAP_H * x, MAP_H * y);
      observer.body.x = n.x + n.wv / 2 + 1;
      observer.body.y = n.y + n.wh / 2 + 1;
    }
  }
  room.stop();
  const { freeSeat, seatPed } = await import('../src/server/game/factory');
  let rideDistance = 0;
  let busPosition: { x: number; y: number } | undefined;
  const trackRide = () => {
    if (!busPosition) {
      const bus = [...w.vehicles.values()].find(v => v.feeder && freeSeat(v, 1) >= 1);
      if (!bus) throw new Error('The ride scenario requires an active feeder bus with a passenger seat.');
      seatPed(w, rider, bus, freeSeat(bus, 1));
      busPosition = { x: bus.body.x, y: bus.body.y };
    } else if (rider.vehicle) {
      const pos = w.pedPos(rider);
      rideDistance += Math.hypot(pos.x - busPosition.x, pos.y - busPosition.y);
      busPosition.x = pos.x; busPosition.y = pos.y;
    }
  };
  const totals = new Map<string, { ms: number; worst: number; over: number }>();
  const trace = traceStalls ? new StallTrace() : undefined;
  w.traceStep = trace?.step;
  let overBudget = 0, over50 = 0, over100 = 0;
  let last = 0, largest = '', largestMs = 0;
  const phases: Record<string, number> = {};
  const mark = (phase: string) => {
    const now = performance.now(), ms = now - last;
    phases[phase] = ms;
    last = now;
    trace?.phase(phase, now);
    let stats = totals.get(phase);
    if (!stats) { stats = { ms: 0, worst: 0, over: 0 }; totals.set(phase, stats); }
    stats.ms += ms;
    stats.worst = Math.max(stats.worst, ms);
    if (ms > largestMs) { largestMs = ms; largest = phase; }
  };
  // Only the stall trace times individual pedestrians. Keep the ten slowest late ticks.
  type Stall = { tick: number; ms: number; phase: string; phaseMs: number; cpuMs?: number;
    walker: number; walkStart: number; walkMs: number; gcMs: number; walkGcMs: number };
  let walker = 0, walkStart = 0, walkMs = 0;
  const traceWalk: TraceWalk | undefined = traceStalls ? (ped, start, end) => {
    if (end - start > walkMs) { walker = ped.id; walkStart = start; walkMs = end - start; }
  } : undefined;
  const worstStalls: Stall[] = [];
  observer?.observe({ entryTypes: ['gc'] });
  console.log('minute,mean_ms,p95_ms,p99_ms,worst_ms,ticks_over_budget,heap_MiB,peds,vehicles,worst_tick_phase,phase_ms,registered_vehicles,save_KiB');
  for (let minute = 1; minute <= minutes; minute++) {
    const samples: number[] = [];
    const late: { tick: number; ms: number; phases: Record<string, number> }[] = [];
    const stalls: (Stall & { markers: ReturnType<StallTrace['finish']>; people: number; vehicles: number; observers: number })[] = [];
    let worst = 0, worstPhase = '', worstPhaseMs = 0;
    for (let i = 0; i < TICK_HZ * 60; i++) {
      delete phases['Save capture']; delete phases['Save encoding']; delete phases['Save write'];
      const start = performance.now();
      trace?.begin(start);
      last = start;
      largestMs = 0;
      if (traceWalk) { walker = 0; walkMs = 0; }
      room.tick(mark, traceWalk);
      const end = performance.now(), ms = end - start;
      const markers = trace && ms > budget ? trace.finish(end) : undefined;
      if (ms > budget) {
        late.push({ tick: (minute - 1) * TICK_HZ * 60 + i + 1, ms, phases: { ...phases, Tail: end - last } });
        totals.get(largest)!.over++;
        overBudget++;
        if (ms > 50) over50++;
        if (ms > 100) over100++;
        if (markers) stalls.push({ tick: (minute - 1) * TICK_HZ * 60 + i + 1, ms, phase: largest, phaseMs: largestMs,
          walker, walkStart, walkMs, gcMs: 0, walkGcMs: 0, markers,
          people: w.peds.size, vehicles: w.vehicles.size, observers: w.players.size });
      }
      if (scenario === 'ride') trackRide();
      if (auditRide && (i + 1) % TICK_HZ === 0) checkEntities();
      samples.push(ms);
      if (ms > worst) { worst = ms; worstPhase = largest; worstPhaseMs = largestMs; }
    }
    for (const record of late) console.log('LATE ' + JSON.stringify(record));
    if (observer) {
      // Node delivers GC entries asynchronously. Score only their overlap with measured work.
      await nextTurn();
      await nextTurn();
      collections.push(...observer.takeRecords());
      collections.sort((a, b) => a.startTime - b.startTime);
      for (const { markers, people, vehicles, observers, ...stall } of stalls) {
        const detail = breakdown(markers, collections);
        stall.gcMs = detail.gcMs;
        stall.cpuMs = detail.cpuMs;
        stall.walkGcMs = gcOverlap(stall.walkStart, stall.walkMs, collections);
        console.log('STALL ' + JSON.stringify({ tick: stall.tick, people, vehicles, observers,
          walker: stall.walker || undefined, walkMs: +stall.walkMs.toFixed(3), walkGcMs: +stall.walkGcMs.toFixed(3), ...detail }));
        worstStalls.push(stall);
      }
      worstStalls.sort((a, b) => b.ms - a.ms);
      if (worstStalls.length > 10) worstStalls.length = 10;
      collections.length = 0;
    }
    samples.sort((a, b) => a - b);
    let registered = 0;
    for (const _ of w.registry.registrations()) registered++;
    const saveBytes = slotText('PERF', 'current')?.length;
    global.gc?.();
    const mean = samples.reduce((sum, v) => sum + v, 0) / samples.length;
    const percentile = (p: number) => samples[Math.ceil(samples.length * p) - 1].toFixed(2);
    console.log([minute, mean.toFixed(2), percentile(.95), percentile(.99), worst.toFixed(1),
      samples.filter(v => v > budget).length, Math.round(process.memoryUsage().heapUsed / 1048576),
      w.peds.size, w.vehicles.size, worstPhase, worstPhaseMs.toFixed(1), registered,
      saveBytes === undefined ? '' : Math.round(saveBytes / 1024)].join(','));
  }
  if (scenario === 'ride') console.log('Feeder bus distance (meters),' + Math.round(rideDistance));
  console.log('phase,mean_ms_per_tick,worst_ms,largest_phase_on_over_budget_ticks');
  for (const [phase, stats] of [...totals].sort((a, b) => b[1].ms - a[1].ms)) {
    console.log([phase, (stats.ms / (minutes * TICK_HZ * 60)).toFixed(3), stats.worst.toFixed(1), stats.over].join(','));
  }
  console.log('ticks,ticks_over_budget,ticks_over_50_ms,ticks_over_100_ms');
  console.log([minutes * TICK_HZ * 60, overBudget, over50, over100].join(','));
  if (traceStalls) {
    console.log('late_tick,tick_ms,thread_cpu_ms,largest_phase,phase_ms,gc_overlap_ms,slowest_walker,walker_ms,walker_gc_overlap_ms');
    for (const s of worstStalls) console.log([s.tick, s.ms.toFixed(2), s.cpuMs?.toFixed(2) ?? '', s.phase, s.phaseMs.toFixed(2),
      s.gcMs.toFixed(2), s.walker || '', s.walkMs.toFixed(2), s.walkGcMs.toFixed(2)].join(','));
  }
} finally {
  observer?.disconnect();
}
