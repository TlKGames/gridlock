// Server performance guard (docs/PERF-BASELINE.md "Budgets"): one room with six players spread
// over the map, checked against the budgets in under a minute, to run before a merge. Exit code 1
// if a check is over its limit.
// `node --expose-gc --import tsx scripts/perf-guard.ts [days=2] [--hosted] [--trace-slow] [--task-totals] [--deterministic] [--host-probe] [--work-profile] [--samples]` (about 50 s)
// Each check has a limit and a target:
//   - limit: today's number plus a margin. Over it, the change made things worse, so it fails.
//   - target: the budget. Over it, the check only says so.
// When a fix lands, lower its limit in the same change. Thread CPU is the gate for the steady tick;
// wall time moves with the machine's load.
import { WorkProfile } from './perf-work';
import { once } from 'node:events';
import { Worker } from 'node:worker_threads';
import { PerformanceObserver } from 'node:perf_hooks';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TICK_HZ, type InputMsg } from '../src/shared/protocol';
import { Rng } from '../src/shared/rng';

/** [limit, target] per check; ms unless noted. Set 2026-12-04 at 752fec2 from five runs on a loaded
 *  machine (the range seen is in each comment); targets are PERF-BASELINE.md's budgets. */
const BUDGET = {
  'boot (new Room)': [5000, 3000], // 2.5–3.2 s
  'tick cpu mean': [18, 12], // 11.9–17.1 (one-segment mean); 13.2–13.6 best of four segments
  'tick wall p99': [50, 30], // 22.6–34.8
  'entities simulated': [800, 800], // 591–622: more is a design change; raise on purpose
  'worst hour tick': [500, 33], // 189–341 (finding 1: saves on the hour)
  'worst midnight tick': [300, 33], // 87–184
  'census records/day': [60, 0], // 43–44 (finding 5: nothing is pruned)
  // The most one tick spent saving (its "Save ..." phases). With saves off the tick (perf fix 1)
  // that's the capture: 31.5–31.8 ms here at 70942c55 (23–29 ms in an 8-day room). A whole save
  // on one tick, before the fix, is 55 ms here. Lower it when the capture is sliced too.
  'save capture tick': [33, 16],
  'save size KiB': [4300, 3800], // 3,723–3,775 after two days
} as const;
type Check = keyof typeof BUDGET;

const DAYS = Math.max(2, Number(process.argv.slice(2).find(a => !a.startsWith('--')) ?? 2));
const totals = process.argv.includes('--task-totals');
const traceSlow = totals || process.argv.includes('--trace-slow');

const SPREAD = ['Crown Center', 'Northgate', 'Ironworks', 'Pier Nine', 'Ashgrove', 'Cobalt Bay'];
const WARM_S = 40, MEASURE_S = 20;
const dir = mkdtempSync(join(tmpdir(), 'gridlock-guard-'));
process.env.GRIDLOCK_DATA = dir;
process.env.GRIDLOCK_DEV = '1';
const { slotText } = await import('./saveStore');
const rng = new Rng(1337);
Math.random = () => rng.next();
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const started = performance.now();

const results: [Check, number][] = [];
const record = (name: Check, v: number) => results.push([name, v]);

try {
  const { Room } = await import('../src/server/room');
  // Optional hosted comparison. The normal run retains cold in-process
  // lookups. Hosted rooms receive an index from the lobby's metadata worker.
  if (process.argv.includes('--hosted')) {
    const { assetIndex } = await import('../src/server/assetIndex');
    const { setRoomCatalog } = await import('../src/server/roomCatalog');
    const { UNIVERSE, RADIO } = await import('../src/shared/packs');
    const start = performance.now();
    setRoomCatalog(await assetIndex('stations', { ...UNIVERSE, radio: RADIO }));
    console.log('Hosted metadata prepared in', Math.round(performance.now() - start), 'ms');
  }
  if (process.argv.includes('--deterministic')) {
    (await import('../src/server/game/determinism')).deterministic();
    console.log('Fixed AI work budgets for replay');
  }
  const t = performance.now();
  const room = new Room('GARD', 1337);
  room.stop();
  record('boot (new Room)', performance.now() - t);
  const w = room.world;
  // Optional per-tick rows for pairing live-budget runs at equal population.
  // Buffer the rows until the timed replay and reference worker are done.
  const samples: number[] | undefined = process.argv.includes('--samples') ? [] : undefined;
  const work = process.argv.includes('--work-profile') ? new WorkProfile() : undefined;
  if (work) {
    if (!process.threadCpuUsage) throw Error('--work-profile requires Node with threadCpuUsage');
    w.traceWork = work.trace;
  }

  const players = SPREAD.map((_, i) => {
    const pl = room.join(`guard${i}`, { send() {}, close() {} });
    if (typeof pl === 'string') throw new Error(pl);
    return pl;
  });
  room.stop();
  for (const [i, pl] of players.entries()) {
    room.onMessage(pl, { t: 'console', line: `cheat tp ${SPREAD[i]}` } as never);
    room.onMessage(pl, { t: 'console', line: 'cheat god' } as never);
  }

  // Steady play: the players wander slowly; population fills in during the warm-up.
  let seq = 0, k = 0, worstSave = 0;
  const input = (i: number): InputMsg => [++seq, Math.sin(k / 90 + i) * 0.5, Math.cos(k / 90 + i) * 0.5, 0, 0, k / 90, 0, -1];
  // Each tick's save phases, from the room's own marks.
  let last = 0, saving = 0;
  const savePeaks = new Map<string, number>();
  const pauses: { start: number; end: number }[] = [];
  const gc = new PerformanceObserver(list => {
    for (const e of list.getEntries()) pauses.push({ start: e.startTime, end: e.startTime + e.duration });
  });
  gc.observe({ entryTypes: ['gc'] });
  let largest = 0, label = '';
  // Use the existing population trace only around that phase. Installing it
  // over the entire tick also instruments every actor and distorts timings.
  let step = '', stepAt = 0, longestStep = '', stepMs = 0;
  const trace = (_subject: string | number, next: string) => {
    const now = performance.now();
    if (step && now - stepAt > stepMs) { stepMs = now - stepAt; longestStep = step; }
    step = next;
    stepAt = now;
  };
  // Opt in only. Clear the previous step at phase boundaries so unrelated
  // work never gets billed to the last driver, walker or snapshot recipient.
  const slow: { tick: number; ms: number; start: number; thread?: number; phase: string; steps: string[] }[] = [];
  let subject: string | number = '', operation = '', since = 0;
  let steps: string[] = [];
  // Include short calls. Charge each interval only to the most recent marker.
  const costs = new Map<string, { count: number; ms: number; peak: number; tick: number; current: number }>();
  const observe = (id: string | number, next: string) => {
    const now = performance.now(), ms = now - since;
    if (totals && operation && k >= WARM_S * TICK_HZ) {
      let cost = costs.get(operation);
      if (!cost) costs.set(operation, cost = { count: 0, ms: 0, peak: 0, tick: k, current: 0 });
      if (cost.tick !== k) { cost.tick = k; cost.current = 0; }
      cost.count++;
      cost.ms += ms;
      cost.current += ms;
      cost.peak = Math.max(cost.peak, cost.current);
    }
    if (operation && ms >= 3) steps.push(`${operation} (${subject}) ${ms.toFixed(1)} ms`);
    subject = id; operation = next; since = now;
  };
  // Keep the same room markers and thresholds when comparing two builds.
  const phases = new Map(['NPC AI', 'Movement and transit', 'Collisions', 'Snapshots', 'Economy and housing'].map(name => [name, [] as number[]]));
  const detailRows: string[] = [];
  const breakdown = new Map<string, number>();
  const mark = (phase: string) => {
    const now = performance.now(), elapsed = now - last;
    if (traceSlow) breakdown.set(phase, (breakdown.get(phase) ?? 0) + elapsed);
    if (k >= WARM_S * TICK_HZ) phases.get(phase)?.push(elapsed);
    if (traceSlow) observe('', '');
    if (phase === 'Emergencies' && !w.traceStep) {
      stepMs = 0;
      longestStep = '';
      w.traceStep = trace;
      trace('room', 'Population setup');
    } else if (phase === 'Population' && w.traceStep === trace) {
      trace('room', '');
      w.traceStep = undefined;
    }
    if (phase.startsWith('Save')) {
      saving += elapsed;
      savePeaks.set(phase, Math.max(savePeaks.get(phase) ?? 0, elapsed));
    }
    if (elapsed > largest) { largest = elapsed; label = phase; }
    last = now;
  };
  // Between ticks the event loop runs, as on the server: an async save write lands (without it the
  // saver stays busy and no save after the first one happens).
  const yieldLoop = () => new Promise((r) => setImmediate(r));
  // Optional only. The independent worker adds load and never changes a limit
  // or discounts a tick. Worker threads share the process performance time origin.
  const reference = process.argv.includes('--host-probe')
    ? new Worker(new URL('./perf-host.mjs', import.meta.url), { execArgv: [] }) : undefined;
  reference?.unref(); // A failing run must be able to exit before collecting samples.
  const misses: { tick: number; start: number; end: number }[] = [];
  let late = 0, measured = 0;
  const run = async (ticks: number) => {
    const wall: number[] = [];
    let thread = 0, c = 0, peak = 0, peakStart = 0, detail = '';
    for (let n = 0; n < ticks; n++, k++) {
      for (const [i, pl] of players.entries()) pl.queue.push(input(i));
      if (traceSlow) { w.traceStep = observe; steps = []; breakdown.clear(); }
      const before = process.threadCpuUsage?.();
      const s = performance.now(), cs = cpu();
      last = s; saving = largest = 0; label = '';
      room.tick(mark);
      const elapsed = performance.now() - s;
      const used = before && process.threadCpuUsage(before);
      if (used) thread += (used.user + used.system) / 1000;
      wall.push(elapsed);
      if (elapsed > peak) {
        peak = elapsed;
        peakStart = s;
        detail = `tick ${k}, largest marked phase ${label} ${largest.toFixed(1)} ms`;
        if (label === 'Population' && longestStep) detail += `, ${longestStep} ${stepMs.toFixed(1)} ms`;
      }
      c += cpu() - cs;
      if (k >= WARM_S * TICK_HZ) measured++;
      if (elapsed > 33 && k >= WARM_S * TICK_HZ) {
        late++;
        if (reference) misses.push({ tick: k, start: s, end: s + elapsed });
        if (totals) {
          const top = [...costs].filter(([, c]) => c.tick === k)
            .sort((a, b) => b[1].current - a[1].current).slice(0, 5);
          steps.push('Combined by operation: ' + top.map(([name, c]) => `${name} ${c.current.toFixed(2)} ms`).join(', '));
        }
        slow.push({ tick: k, ms: elapsed, start: s, thread: used ? (used.user + used.system) / 1000 : undefined,
          phase: `${label} ${largest.toFixed(1)} ms`, steps });
        slow.sort((a, b) => b.ms - a.ms);
        if (slow.length > 10) slow.pop();
      }
      if (traceSlow && elapsed > 33) {
        const spans = [...breakdown].filter(([, ms]) => ms >= 1).map(([name, ms]) => name + '=' + ms.toFixed(2));
        detailRows.push(['Phases', k, elapsed.toFixed(2), ...spans].join(' '));
      }
      samples?.push(k, w.peds.size + w.vehicles.size, elapsed);
      work?.finish(k, elapsed, w.peds.size + w.vehicles.size);
      worstSave = Math.max(worstSave, saving);
      await yieldLoop();
    }
    const overlap = pauses.reduce((ms, p) => ms + Math.max(0,
      Math.min(peakStart + peak, p.end) - Math.max(peakStart, p.start)), 0);
    detail += `, recorded GC overlap ${overlap.toFixed(1)} ms`;
    return { wall, thread, cpuMean: c / ticks, peak, detail };
  };
  const warm = await run(WARM_S * TICK_HZ);
  const aged: number[] = [];
  // The steady tick in four segments; the cheapest segment's CPU is the least disturbed by
  // whatever else the machine is doing.
  const segs = [];
  for (let i = 0; i < 4; i++) segs.push(await run((MEASURE_S / 4) * TICK_HZ));
  const wall = segs.flatMap((s) => s.wall).sort((a, b) => a - b);
  console.log('Steady ticks above 33 ms', wall.filter(t => t > 33).length, 'of', wall.length);
  if (typeof process.threadCpuUsage === 'function') console.log('Steady thread CPU mean ms', (segs.reduce((n,s)=>n+s.thread,0)/wall.length).toFixed(3));
  record('tick cpu mean', Math.min(...segs.map((s) => s.cpuMean)));
  record('tick wall p99', wall[Math.ceil(wall.length * 0.99) - 1]);
  record('entities simulated', w.peds.size + w.vehicles.size);

  // Game days, an hour at a time: each hour is jumped to just short of its turn and 30 ticks run
  // across it (a day is 720 ticks, not 43,200). The worst tick of each hour is its clock work. The
  // first day fills the census's records (the save grows ~1 MB at its midnight), so growth is
  // counted from the end of day one.
  const census = (room as unknown as { census: { residents: unknown[]; households: unknown[] } }).census;
  let midnightDetail = '', hourDetail = '';
  const records = () => census.residents.length + census.households.length;
  let agedThread = 0, worstHour = 0, worstMidnight = 0, after1 = 0;
  for (let d = 0; d < DAYS; d++) {
    const from = Math.floor(w.gameMinutes / 60) % 24;
    for (let h = from; h < 24; h++) {
      w.gameMinutes = (h + 1) * 60 - 0.5;
      const { peak, detail, thread, wall: window } = await run(30);
      agedThread += thread;
      aged.push(...window);
      if (h === 23) {
        if (peak > worstMidnight) { worstMidnight = peak; midnightDetail = detail; }
        break;
      }
      if (peak > worstHour) { worstHour = peak; hourDetail = detail; }
    }
    if (d === 0) after1 = records();
  }
  if (aged.length && typeof process.threadCpuUsage === 'function') console.log('Calendar thread CPU mean ms', (agedThread/aged.length).toFixed(3));
  gc.disconnect();
  if (reference) {
    reference.ref();
    const reply = once(reference, 'message');
    reference.postMessage('finish');
    const [samples] = await reply as [number[]];
    const durations: number[] = [];
    for (let i = 0; i < samples.length; i += 2) durations.push(samples[i + 1] - samples[i]);
    if (!durations.length) throw Error('No host samples');
    durations.sort((a, b) => a - b);
    const pct = (p: number) => durations[Math.ceil(p * durations.length) - 1].toFixed(3);
    console.log('Host probe batches', durations.length, 'median ms', pct(.5), 'p99 ms', pct(.99));
    let cursor = 0;
    for (const miss of misses) {
      while (cursor < samples.length && samples[cursor + 1] <= miss.start) cursor += 2;
      // The worker sleeps between batches. A stalled worker may never run
      // a slow batch, so also report gaps in coverage overlapping this tick.
      let longest = 0, uncovered = 0, coveredUntil = miss.start;
      for (let i = cursor; i < samples.length && samples[i] < miss.end; i += 2) {
        uncovered = Math.max(uncovered, samples[i] - coveredUntil);
        coveredUntil = samples[i + 1];
        longest = Math.max(longest, samples[i + 1] - samples[i]);
      }
      console.log('Late tick', miss.tick, 'ms', (miss.end - miss.start).toFixed(2),
        'longest overlapping reference batch ms', longest ? longest.toFixed(3) : 'none',
        'longest unsampled gap ms', Math.max(uncovered, miss.end - coveredUntil).toFixed(3));
    }
  }
  if (samples) console.log('Tick samples (tick,entities,ms)', JSON.stringify(samples));
  for (const row of detailRows) console.log(row);
  work?.print();
  for (const [name, times] of [['Warm-up', warm.wall], ['First minute', warm.wall.concat(wall)], ['Aged', aged]] as const) {
    if (!times.length) continue;
    times.sort((a, b) => a - b);
    console.log(name, 'above 33 ms', times.filter(t => t > 33).length, 'of', times.length,
      'p99', times[Math.ceil(times.length * .99) - 1].toFixed(2), 'max', times[times.length - 1].toFixed(2));
  }
  console.log('Phase times after warm-up including hourly windows (ms)');
  for (const [name, samples] of phases) {
    if (!samples.length) continue;
    samples.sort((a, b) => a - b);
    const percentile = (q: number) => samples[Math.ceil(samples.length * q) - 1].toFixed(3);
    console.log(name, samples.length, 'median', percentile(.5), 'p99', percentile(.99), 'max', percentile(1));
  }
  console.log('All ticks above 33 ms after warm-up', late, 'of', measured);
  if (traceSlow) w.traceStep = undefined;
  if (totals) {
    console.log('Step totals after warm-up (intervals, total ms, worst combined ms in one tick)');
    for (const [name, c] of [...costs].sort((a, b) => b[1].ms - a[1].ms)) {
      console.log(name, c.count, c.ms.toFixed(2), c.peak.toFixed(2));
    }
  }
  if (slow.length) {
    console.log('Slowest ten late ticks' + (traceSlow ? ' with steps >= 3 ms' : ''));
    for (const t of slow) {
      const overlap = pauses.reduce((ms, p) => ms + Math.max(0,
        Math.min(t.start + t.ms, p.end) - Math.max(t.start, p.start)), 0);
      console.log(`tick ${t.tick} wall ${t.ms.toFixed(1)} ms, thread CPU ${t.thread?.toFixed(1) ?? 'unavailable'} ms, GC ${overlap.toFixed(1)} ms, largest phase ${t.phase}`, t.steps);
    }
  }
  for (const [phase, ms] of savePeaks) console.log(phase, 'peak', ms.toFixed(1), 'ms');
  console.log('Worst hour window', hourDetail);
  console.log('Worst midnight window', midnightDetail);
  record('worst hour tick', worstHour);
  record('worst midnight tick', worstMidnight);
  record('census records/day', (records() - after1) / Math.max(1, DAYS - 1));

  // The aged room's save: the worst tick any save took above, and the file (written now, at once,
  // as a closing room does, so it's this room's latest).
  record('save capture tick', worstSave);
  await room.persist();
  const saved = slotText('GARD', 'current');
  if (!saved) throw Error('No save produced by the performance run');
  record('save size KiB', Buffer.byteLength(saved) / 1024);
} finally {
  rmSync(dir, { recursive: true, force: true });
}

let failed = 0;
console.log(`server perf guard: 6 players spread, ${WARM_S}+${MEASURE_S} s of play, ${DAYS} game day(s), ${((performance.now() - started) / 1000).toFixed(0)} s`);
for (const [name, v] of results) {
  const [limit, target] = BUDGET[name];
  const state = v > limit ? 'FAIL' : v > target ? 'over target' : 'ok';
  if (v > limit) failed++;
  console.log(`${state === 'FAIL' ? 'FAIL' : 'ok  '} ${name.padEnd(22)} ${v.toFixed(v < 100 ? 1 : 0).padStart(8)}   limit ${String(limit).padStart(5)}, target ${String(target).padStart(5)}${state === 'over target' ? '  (over target)' : ''}`);
}
console.log(failed ? `${failed} over the limit` : 'all within limits');
process.exit(failed ? 1 : 0);
