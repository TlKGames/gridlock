# Bayhaven server tick re-audit · Update 608

December 13, 2026 · Node 24.24.0 · Compared with update 607 at `1b36847`

**Priority 2 remains open.** Allocation pressure fell. The 33 ms target still has misses. A separate process slowed down during all five misses in a diagnostic run. The shared slowdown can make very different parts of the game look expensive depending on when it starts.

## What caused the spikes?

- **Shared machine stalls.** With Gridlock and Node stopped, a native program repeatedly performed the same 300,000 pseudorandom updates to a prefilled 256 MiB array. Across 10,092 batches the median was 2.89 ms. Nineteen exceeded 33 ms and the worst took 224.28 ms, including 222.62 ms of reported thread CPU. Clusters were roughly two seconds apart. This reproduces the scale of the stalls without a game loop.
- **Occasional garbage collection.** During an instrumented 607 replay a 33.54 ms tick included an 18.72 ms major collection. The worst tick of that run took 119.68 ms with no recorded collection. Collection explains some pressure but cannot account for every freeze.
- **Cumulative work.** The normal 608 replay's worst tick spent 159.9 of 193.9 ms in AI across route planning, lane checks and multiple drivers. No GC overlap was recorded. A separate diagnostic on 607 caught a 22.3 ms curb interval. The curb deadline applies between candidates, so it cannot preempt an individual check. No one task consistently accounted for the long tail.

### Independent timing check

In a separate five-day fixed-work run, a second Linux process slept 3 ms between batches of 20,000 pseudorandom updates to a private 64 MiB array. It shared no game state. Its median batch took 0.20 ms and p99 took 0.42 ms across 13,854 batches. Only 33 batches took at least 4.8 ms. Every late game tick overlapped at least one of them.

| Tick | Wall ms | Largest phase | GC ms | Slowest overlapping batch ms |
|---:|---:|---|---:|---:|
| 1237 | 53.8 | Collisions | 0 | 13.51 |
| 1588 | 104.5 | NPC AI | 0 | 101.54 |
| 2143 | 39.7 | NPC AI | 0 | 8.67 |
| 2369 | 104.5 | Population | 0 | 79.39 |
| 2559 | 35.6 | NPC AI | 0 | 4.81 |

This establishes simultaneous slowdowns on this machine. It does not identify the specific host mechanism or establish how often a player's own server will experience them. Batch durations cannot be subtracted from tick times. The diagnostic adds load and is reported separately. All late ticks count.

## Changes and allocation profile

Walkers retain their scheduling flag and refresh their clear-path record in place. Each world reuses the synchronous segment query and sample point. Hedge density takes the maximum directly across cells, so repeated hits on the same hedge are harmless. Empty door cells no longer create arrays. Moving vehicles share one swept collision callback per pass, preserving pair order and contact checks.

Two-day fixed-work samples used V8 HeapProfiler with a 128 KiB sampling interval and both collected-object options enabled after warm-up. These are estimates of cumulative allocation attributed to sampled stacks, not live memory or predicted pauses.

| Sampled allocation, MiB | 607 | 608 |
|---|---:|---:|
| Whole replay after warm-up | 4,862 | 4,522 |
| Collision resolution | 317 | 250 |
| Clear-path checks | 245 | 156 |
| Foot physics | 242 | 158 |

The profiled 608 run failed the 33 ms save guard with a 103.8 ms capture. Profiling changes timing. The unprofiled measurements below retain the same limits.

## Five-day replays

Six simulated players, seed 1337, hosted metadata. Each run has 40 seconds of warm-up, 600 steady ticks and 30 ticks at each remaining hourly transition, for 3,930 measured ticks including steady play. The clock jumps between windows. These are accelerated boundary tests. The normal schedule uses elapsed time to pace work, so populations can differ. All fixed-work comparisons use unchanged work budgets, population settings and guard thresholds.

| Version and schedule | Entities | Steady p99 ms | Late steady | Late overall | Peak ms | Worst save phase ms |
|---|---:|---:|---:|---:|---:|---:|
| 607 fixed A | 622 | 12.0 | 3 | 10 | 165.5 | 8.8 |
| 608 fixed A | 622 | 11.1 | 1 | 2 | 49.0 | 7.8 |
| 607 fixed B | 622 | 14.2 | 3 | 8 | 191.8 | 9.1 |
| 608 fixed B | 622 | 16.6 | 4 | 13 | 143.8 | 8.7 |
| 607 normal, prior audit | 624 | 11.9 | 0 | 3 | 39.9 | 9.2 |
| 608 normal | 627 | 13.0 | 1 | 10 | 193.9 | 13.4 |

The paired fixed-work totals were 18 versus 15 late ticks out of 7,860 per version. The worst fell from 191.8 to 143.8 ms. Results varied between pairs, and the current normal run was worse than the previous audit. That comparison uses different sessions. It cannot establish a consistent improvement or regression. All three isolated 608 timing runs passed all nine guard limits. The looser guard limits allow misses against the 33 ms target.

All four fixed-work runs had 9,062 curb decisions, 1,321,363 wander intervals and a 2,462 KiB save. No game population, tick rate, work budget or test threshold changed.

## Reproduction

Run each command alone in a disposable checkout at each revision. Use the same Node version. Compare multiple runs and keep the slowest ticks.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --task-totals --deterministic
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --trace-slow
```

For the diagnostic only, record each late tick's monotonic start in milliseconds alongside its duration. On Linux the conversion used in the reporting loop was `Number(process.hrtime.bigint()) / 1e6 - performance.now() + t.start`. Compare against another process using `CLOCK_MONOTONIC`. The independent batch starts with an array of 2²⁴ unsigned 32-bit integers initialized to their indices. Start x at 87 and carry it between batches. Each iteration computes `x = x * 1664525 + 1013904223` modulo 2³² and adds x to element `x >>> 8`. Time only the batch, exclude the sleep and consume the checksum afterward. The standalone test used 2²⁶ entries, a shift of six, 300,000 iterations per batch and no sleep for 32 seconds.

## Correctness checks

A separate two-day deterministic replay compared SHA-256 hashes at every tick including warm-up. All 2,970 pairs matched. Each digest covered pedestrians in iteration order (ID, body, vehicle, health and AI task) followed by vehicles (ID, body, seats and health). This checks movement and occupancy, not the entire saved world.

The production build, TypeScript check, 10 server audit checks and 16 gameplay programs passed. TypeScript, heavy towing and hedges were killed in the initial parallel run and passed with lower concurrency. The hedge regression compares 768 probes with the general spatial query across overlapping cells and varied damage. NPC towing completed in 59.3 seconds.

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs --jobs 1 hedges collision-chain indoors npc-tow npc-commute npc-walking head-on-queue garage-parking vehicle-streaming heavy-tow trailer-backing interior-medics deliveries npc-bus npc-rail npc-driving
```
