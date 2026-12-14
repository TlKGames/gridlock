# Bayhaven tick spikes · Priority 8 follow-up

December 14, 2026 · Update 629 compared with 628 (`a937b42`) on the same feature branch · Node 24.24.0

**Partial improvement.** A repeat control reproduced a 394.94 ms stall without loading Gridlock. Host variability is the strongest explanation for the extreme outliers, although the original runs lacked a concurrent reference. Snapshot assembly was 16.2% faster in a paired test. The 33 ms target remains open.

## Why did the worst normal tick get so much worse?

The [628 audit](BAYHAVEN-REAUDIT-628.md) recorded a genuine stall. Its cause cannot be reconstructed exactly. The normal runs recorded the largest phase, thread time and GC overlap, without a simultaneous host reference or a complete phase trace.

| Old recording | Tick | Active on prior / current tick | Wall ms | Thread CPU ms | Snapshots ms | Remaining ms | Same index on fresh 628 / 629 normal runs |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Isolated ordinary play | 1521 | 637 / 637 | 241.24 | 241.3 | 104.5 | 136.7 | 9.06 / 9.49 |
| Accelerated window | 2849 | 853 / 853 | 410.12 | 394.3 | 180.8 | 229.3 | 11.40 / 10.46 |

Neither tick showed a sudden increase in active entities or recorded GC overlap. Even removing the entire snapshot phase would have left both far above 33 ms. Normal AI scheduling changes with elapsed time, so the same index does not imply the identical world. The first recorded spike occurred with 637 active entities, well below the 853 of the other. A fresh 628 normal run peaked in NPC AI at a different tick and its snapshot phase never exceeded 11.12 ms.

**Control experiment.** With no game code, a fixed loop of 200,000 memory operations ran 5,500 times against a 64 MiB buffer. Median time was 11.60 ms and p99 was 16.48 ms. Five batches took 46.61–53.71 ms. Every one overlapped a separate worker taking 25.64–37.25 ms for its own 20,000 operations, with zero recorded main-thread GC overlap. One 51.41 ms batch accrued 52.01 ms of reported thread CPU. High reported CPU alone cannot distinguish extra game work from a machine executing the same work more slowly. These results show that host variability can cause misses. They do not establish how much of the original 241 or 410 ms came from the host.

**Repeat using the included control script.** Median 11.27 ms, p99 25.46 ms, 26 of 5,500 over 33 ms. Batch 2021 took **394.94 ms** (306.76 ms thread CPU), with a simultaneous **329.62 ms** reference batch and no observed GC overlap. Eleven misses overlapped a reference batch above 10 ms and two overlapped GC. Unlike the game, the control has no actors, snapshots, simulation or saves. Repeating a fixed loop produced a maximum more than seven times the earlier control's peak, even with similar median timing. A single maximum on this host is unreliable for ranking builds.

## Changes

- Snapshot assembly reuses immutable occupant rows while the seat contents match, copying the prefix on the first difference. It avoids unnecessary empty-driver lookups and per-car rider callbacks.
- Each client retains its own delta maps. The entity map can be updated in place after the entire ordered ID sequence matches. Equal-size swaps rebuild the map. Unchanged occupant maps can be reused between full refreshes. Visibility, full refreshes, tick rate, AI scheduling and population caps stay the same.
- The slow trace now records all phases totaling at least 1 ms on every late tick, including warm-up. The optional host probe reports the longest unsampled interval within each measured miss. The optional work profile counts visible vehicle rows across recipients.

## Five-day re-audit

Six moving players across six districts, seed 1337 and hosted metadata. Each local replay used 1,200 warm-up ticks and 600 ordinary ticks, then 3,330 ticks around hourly boundaries over five game days. The clock jumps between windows. Measurements include all 3,930 post-warm-up ticks, with every miss over 33 ms counted. No rendering or network transit was measured. Tests ran sequentially.

| Mode | Active at 60 s | Warm misses | Ordinary misses / p99 ms | Aged misses / p99 ms | Measured misses / 3,930 | Measured max ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 628 normal | 630 | 3 | 0 / 13.93 | 6 / 19.17 | 6 | 109.45 |
| 629 normal | 639 | 2 | 0 / 14.15 | 1 / 19.10 | 1 | 49.65 |
| 628 fixed + trace + host | 627 | 1 | 0 / 14.43 | 4 / 19.41 | 4 | 57.63 |
| 629 fixed + trace + host | 627 | 2 | 0 / 12.45 | 1 / 19.91 | 1 | 80.81 |

The normal pair's combined p99 was 18.69 ms on both builds. In the isolated 629 pass the one measured miss was in an hourly window and furniture was its largest phase at 22.4 ms. Matching the earliest observations for each exact active count within each phase yielded 325 ordinary pairs (p99 14.92 to 11.42 ms, no misses) and 1,699 aged pairs (p99 20.18 to 20.24 ms, three misses to one). Matching counts does not match positions or tasks.

In the fixed pair the active entity count matched at all 5,130 tick indices. The 629 peak at tick 4607 included 33.45 ms of population work and 30.85 ms of snapshots. Fixed spawns took 26.4 ms, collecting pedestrians took 13.7 ms and collecting vehicles and riders took 5.4 ms for one recipient. The independent worker had an overlapping 18.01 ms batch. The longest gap without a worker sample was 6.47 ms. No time was subtracted.

## Isolating snapshot cost

An additional temporary A/B harness compared both snapshot builders in one process against the same moving room every tick from 600 through 1799. Each version used its own six client baselines and broadcast cache. Execution order alternated each tick. All **7,200 serialized packets matched byte for byte**. The first 200 broadcasts warmed both implementations. Timings cover building the remaining 1,000 six-player broadcasts with serialization and comparison outside the timer.

| Snapshot build time | 628 | 629 |
| --- | ---: | ---: |
| Aggregate | 985.38 ms | 825.52 ms |
| Median | 0.959 ms | 0.778 ms |
| p95 | 1.283 ms | 1.054 ms |
| p99 | 1.576 ms | 1.500 ms |
| Worst | 1.993 ms | 3.645 ms |

629 finished first in 921 of 1,000 pairs. Total build time fell 16.2%, although the worst single sample increased. The new code reused 5,697 of 6,000 entity maps and 5,638 of 6,000 occupant maps. These savings are too small to explain away a 241 ms tick.

## Work counts and host overlap

A third pair added per-task CPU tracing to the fixed-budget host replay. Both versions used the same instrumentation. Population matched at all 5,130 indices, as did all reported task counts, including 521,040 driver decisions, 1,246,676 pedestrian decisions, 453,251 sweep entries, 1,023,916 oncoming candidates and 656,312 visible vehicle rows over 15,390 recipient snapshots. Aggregate vehicle and rider collection fell from 1,659.85 to 1,441.32 ms wall time and 1,670.72 to 1,389.20 ms thread CPU. The probe itself adds overhead.

| Work profile | Warm misses | Ordinary misses / p99 ms | Aged misses / p99 ms | Measured max ms | Longest concurrent reference batch for each miss, ms |
| --- | ---: | ---: | ---: | ---: | --- |
| 628 | 1 | 0 / 10.09 | 2 / 21.38 | 50.96 | 0.97, 2.28 |
| 629 | 2 | 0 / 10.62 | 4 / 21.25 | 55.27 | 37.06, 1.49, 0.76, 2.56 |

The largest profiled 629 miss, tick 4167, spent 48.13 ms in snapshots and coincided with a 37.06 ms reference batch. It collected 256 vehicle rows, almost exactly the run average of 255.9 per broadcast. One recipient alone spent 14.6 ms collecting pedestrians, 15.7 ms collecting vehicles and 6.0 ms building player state. Both workload size and the independent slowdown support a transient host contribution here. Three other misses did not coincide with similarly slow workers. On 628, tick 2296 overlapped 16.5 ms of GC. GC does sometimes matter.

## Reproduction

Run the five-day commands separately on each build. For the work profile on 628, use the same guard and add the two vehicle-row trace calls around its original vehicle loop.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --samples
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --samples --deterministic --trace-slow --host-probe
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --samples --deterministic --trace-slow --host-probe --work-profile
node scripts/perf-host-control.mjs
```

## Verdict

The production build, TypeScript, core/socket/lobby audits, snapshot sharing, NPC life and passenger smoothness tests passed. The snapshot tests now cover an equal-size vehicle swap, changed seats without mutation of shared data, full refreshes and re-entry. All six game replays passed existing regression limits. None achieved zero measured misses. The additional work profile increased misses from two to four, so the lower normal-run maximum alone cannot establish a general reduction in stalls. The strongest measured improvement is the smaller cost of producing the same packets.

For further attribution, record the same phase and worker measurements on a dedicated game host. Keep the independent reference enabled for diagnostic runs and compare repeated uninstrumented runs separately. The player-facing 33 ms threshold should still include every miss.
