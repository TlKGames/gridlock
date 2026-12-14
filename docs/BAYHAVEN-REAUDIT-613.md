# Bayhaven server stalls · Update 613

December 13, 2026 · Priority 2 from audit 611 · Compared with TlKGames main at `075d9e1` · Node 24.24.0

**Partial improvement.** The final normally scheduled five-day pass stayed inside 33 ms. Across three equal-population comparisons, late ticks fell from 10 to 4, but the single worst tick was slightly longer and concurrent host slowdowns varied. Keep the all-ticks target open. The changes remove repeated work without dropping NPCs or skipping simulation steps.

## What changed

- **Nearby traffic.** In a two-day V8 profile, spatial queries were the largest individual source of self samples. The busiest callers included vehicle contacts, oncoming traffic, pedestrian steering and snapshots. A 108 m search can span two 256 m strips. The spatial hash now reads both occupancy masks together and walks the occupied cells in the same row and column order. The sparse path still handles offshore and upper-floor positions.
- **Walkers.** Walking decisions were the largest accumulated AI task. For each segment, a conservative rectangle covers the walker’s radius along the entire sampled stretch. When the collision grid proves the rectangle empty, samples skip redundant static collision calls. Potential obstacles still get the original checks. Water, sidewalk, room, hedge, vehicle and pedestrian checks stay active. Picking a sidewalk corner also avoids constructing the other three corners.
- **Delivery robots.** The old search scanned the whole city's doors for each new trip. The new index stores the nearby candidates in lot order and checks exact distance and eligibility on use. It prepares the pickup list and door index during population setup. Separate timing markers distinguish the salvage crew, routine deliveries and player orders.
- **Timing evidence.** The performance guard can run a separate reference workload with `--host-probe`. It reports every missed tick alongside the longest overlapping reference batch. This is opt-in and adds no worker to the live server. The guard now waits for the final save and fails if no save is produced.

No population caps, steering frequencies, tick rates, draw distances, save cadence or performance thresholds changed.

## Six-player re-audit

Seed 1337, hosted metadata and six players spread across Bayhaven. Each pass warmed up for 40 seconds, measured 600 ordinary ticks, then advanced across hourly boundaries for five game days. The 3,930 ticks include the ordinary 600. The test skips intervening gameplay. All counts below include every miss over 33 ms. Peak is the worst measured tick across both parts of the pass.

### Paired tests with fixed AI work budgets

| Build | Run | Steady p99 ms | Steady misses | Total misses | Peak ms | Misses overlapping a slow reference batch |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 612 | 1 | 9.1 | 0 | 7 | 46.6 | 7 |
| 612 | 2 | 9.2 | 1 | 3 | 39.4 | 2 |
| 612 | 3 | 9.5 | 0 | 0 | 26.9 | 0 |
| 613 | 1 | 9.0 | 0 | 1 | 38.2 | 0 |
| 613 | 2 | 9.6 | 0 | 2 | 49.1 | 2 |
| 613 | 3 | 11.8 | 0 | 1 | 49.5 | 0 |

All six passes simulated 631 active entities at the end of steady play and saved 2,452 KiB. At 11,790 measured ticks per version, misses fell from 10 (0.085%) to 4 (0.034%). Pooled median tick time changed from 7.96 to 8.04 ms, pooled p99 from 16.83 to 17.42 ms and peak from 46.6 to 49.5 ms. Each version passed all nine guard limits. The hourly limit of 500 ms is considerably looser than the 33 ms target.

**Attribution.** A separate native process repeatedly performed 20,000 pseudorandom updates to a prefilled private 64 MiB array and slept 3 ms between batches. Each batch used a 32-bit linear congruential sequence seeded with 1, multiplied by 1664525 and incremented by 1013904223. The upper 24 bits selected an array element. The diagnostic recorded each tick and batch using the Linux monotonic clock. A batch taking at least 4 ms counted as slow (observed p99 0.42–0.45 ms). The three baseline passes had nine missed ticks coincident with slow batches, the branch had two. The lower miss count cannot be attributed to the code alone.

One baseline miss without a simultaneous slowdown had 13.2 ms of GC overlap. The two remaining branch misses had no measured GC overlap. Tick 3899 spent 31.8 ms in NPC AI and tick 4861 spent 42.5 ms building snapshots. The same tick numbers in the other two branch passes took 8.2–9.6 ms in total. Neither produced a repeating hot spot. A quiet reference sample cannot exclude a stall specific to the game thread.

The built-in Node probe below uses a worker thread and the same batch size and memory footprint, with a 3 ms interval. Use it to diagnose timing on the affected machine. The reference program measures concurrent slowdown and adds some load. Its time cannot be subtracted from simulation time.

### Normal scheduling without an independent workload

| Build | Active entities | Steady p99 | Misses in 600 steady ticks | Misses in 3,930 ticks | Worst hourly tick | Worst midnight tick | Peak capture | Save |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 612 | 655 | 12.2 ms | 2 | 4 | 49.2 ms | 24.9 ms | 8.4 ms | 2,457 KiB |
| 613 | 626 | 12.9 ms | 0 | 0 | 30.9 ms | 22.8 ms | 8.4 ms | 2,447 KiB |

Normal scheduling uses wall-clock AI budgets. The number of active pedestrians and vehicles after warm-up differs even at the same configured population. The normal baseline's overall peak was 55.8 ms during steady play. All measured ticks in the final normal pass met 33 ms. An earlier development pass before preparing door lookups at room setup had 655 entities, three misses and a 65.7 ms peak. No pass here reproduced the prior audit's 595 ms maximum. The sample cannot establish that such a stall is impossible.

### Detailed task timing

In separate fixed-budget traces, NPC AI p99 fell from 6.12 to 5.52 ms. Across 246 population passes, the group previously labelled “Rovers on their rounds” took 27.50 ms total on 612. On 613 the same three sections totalled 17.17 ms (13.52 ms for rounds, 2.91 ms for player orders, 0.74 ms for salvage). Across about 1.31 million walking intervals, the accumulated time changed from 4,982 to 4,890 ms. Collision processing totalled 2,191 and 2,160 ms respectively.

The traced runs had four and two misses, with peaks of 45.0 and 49.4 ms respectively. Not every counter was identical between these runs. The 612 trace recorded 342,255 oncoming checks vs 347,224 on the branch. Do not treat the timing deltas as exact savings per call. Detailed tracing adds overhead and the normal scheduling pass is reported separately.

## Regression checks

The production build, type checking, ten core audit checks and standalone rover checks passed. A 90-second replay matched main at all 18 five-second checkpoints for pedestrian and vehicle counts and fingerprints of IDs and positions. The added checks cover spatial strip boundaries, placing and removing obstacles, and matching the full ordered door search at 238 locations for two radii.

Of 20 targeted suites, 19 passed on the first run. The save timing test narrowly missed its half-time threshold (3.4 ms vs 6.7 ms for a full save). Isolated reruns passed on main (3.1 vs 7.0 ms) and the branch (3.5 vs 7.4 ms). The timing margin is small. Save integrity and recovery checks passed throughout. The re-audit covered these targeted suites. The full game suite was not run.

## Isolated measurements

With the indexes warm, two temporary benchmarks compared the same ordered result checksums on both versions. Each took the median of ten trials, alternating order after two warm-ups. These numbers measure search work only.

- At all 2,491 doorsteps, checking the 40–160 m distance range reduced candidate checks from 6,205,081 to 409,735 and time from 188.5 to 3.44 ms. This deliberately excludes fleet eligibility and index construction.
- On the first 600 doorstep coordinates, 200 rounds of local and 108 m traffic searches (240,000 queries total) took 74.6 ms on main and 62.5 ms on the branch.

An additional five-day pass with the built-in probe passed all nine limits. It recorded 13,753 reference batches with a median of 0.738 ms and p99 of 1.535 ms. Of 3,930 ticks, four missed 33 ms. Three coincided with 17.8–20.4 ms reference batches, including the 57.2 ms peak. The other miss took 36.8 ms with an overlapping batch of 2.1 ms. Keep the probe disabled for ordinary performance comparisons.

## Reproduce

Run each timing pass alone. Use the same machine and game version when comparing repeats.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --deterministic --task-totals
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --deterministic --host-probe
node --import tsx scripts/determinism.ts 90 --once
node scripts/test-all.mjs --jobs 1 collision-chain npc-walking east-bayhaven snapshot-sharing
```
