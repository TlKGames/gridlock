// Optional reference workload for perf-guard. No game state is shared.
// Keep a private 64 MiB working set and sleep between fixed-size batches.
// Drain the timings once at the end so IPC misses cannot look like stalls.
import { parentPort } from 'node:worker_threads';

const data = new Uint32Array(1 << 24).fill(1);
const samples = [];
let seed = 1;
function measure() {
  const start = performance.now();
  for (let i = 0; i < 20_000; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[seed >>> 8]++;
  }
  samples.push(start, performance.now());
}
const timer = setInterval(measure, 3);
parentPort.once('message', () => {
  clearInterval(timer);
  parentPort.postMessage(samples);
});
