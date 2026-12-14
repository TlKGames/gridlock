// Fixed work on the main thread with the same independent reference worker
// as perf-guard. No room, game imports, or per-batch console output.
// node scripts/perf-host-control.mjs
import { once } from 'node:events';
import { PerformanceObserver } from 'node:perf_hooks';
import { Worker } from 'node:worker_threads';

const pauses = [];
const observer = new PerformanceObserver(list => pauses.push(...list.getEntries()));
observer.observe({ entryTypes: ['gc'] });
const reference = new Worker(new URL('./perf-host.mjs', import.meta.url), { execArgv: [] });
const data = new Uint32Array(1 << 24).fill(1);
let seed = 1;
function batch() {
  for (let j = 0; j < 200_000; j++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[seed >>> 8]++;
  }
}

const wall = [], late = [];
for (let i = 0; i < 5500; i++) {
  const start = performance.now(), before = process.threadCpuUsage?.();
  batch();
  const end = performance.now(), cpu = before && process.threadCpuUsage(before);
  wall.push(end - start);
  if (end - start > 33) late.push({ i, start, end, cpu });
  await new Promise(resolve => setImmediate(resolve));
}
const reply = once(reference, 'message');
reference.postMessage('finish');
const [samples] = await reply;
observer.disconnect();
if (!samples.length) throw Error('No reference samples');
wall.sort((a, b) => a - b);
console.log('Control batches', wall.length, 'over 33 ms', late.length, 'median', wall[2749].toFixed(2),
  'p99', wall[5444].toFixed(2), 'max', wall.at(-1).toFixed(2), 'final seed', seed);
for (const { i, start, end, cpu } of late) {
  let longest = 0;
  for (let j = 0; j < samples.length && samples[j] < end; j += 2) {
    if (samples[j + 1] > start) longest = Math.max(longest, samples[j + 1] - samples[j]);
  }
  const gc = pauses.some(p => p.startTime < end && p.startTime + p.duration > start);
  console.log('Batch', i, 'wall', (end - start).toFixed(2),
    'thread CPU', cpu ? ((cpu.user + cpu.system) / 1000).toFixed(2) : 'unavailable',
    'longest overlapping reference batch', longest ? longest.toFixed(2) : 'none', 'GC overlap', gc);
}
