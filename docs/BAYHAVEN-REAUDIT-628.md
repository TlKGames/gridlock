# Bayhaven server tick spikes · Update 628

December 14, 2026 · Priority 8 from audit 620 · TlKGames main `a51a0d5` · Node 24.24.0

**Priority 8 remains open.** The isolated normal run went from 9 to 5 measured misses, but the worst tick increased from 95.73 to 241.24 ms and ordinary p99 increased from 15.5 to 20.5 ms. At fixed budgets, both runs had three misses. The 33 ms target is stricter than the guard's regression limits. The evidence supports less search work but does not establish smoother gameplay. I would hold this branch for further investigation.

## What changed

- During traffic decisions, the server measures the fastest and widest moving vehicles as it builds the index. At a predicted meeting, longitudinal separation vanishes and lateral separation is bounded by half the two widths plus 0.25 m. The initial distance therefore cannot exceed both vehicles’ travel in 2.5 seconds plus that gap. The broad phase uses full velocity magnitudes, including sideways motion, and keeps the original 100 m cap, exact tests and traversal order. Calls outside the decision pass retain the full search.
- Near street level, doors use direct cell lookups. The sparse map still covers negative coordinates, upper floors and points outside the first 4,096 m square.
- Parking streams reuse their distance shortlist and swap two visibility buffers. A partial restore marks only bays actually visited. The hourly housing scan rebuilds occupancy and the market shortlist in reusable arrays before moves. New households still enter the next scan in census order.
- No changes to population caps, AI budgets, simulation rate, visibility rules, save frequency or guard thresholds.

## Six-player replay

Seed 1337, hosted metadata, one local room and six moving players across Crown Center, Northgate, Ironworks, Pier Nine, Ashgrove and Cobalt Bay. The first minute includes 1,200 warm-up and 600 ordinary ticks. The next 3,330 ticks cover 30-tick hourly windows across five game days with jumps between windows. The original 3,930-tick measure combines ordinary and aged ticks. Every tick above 33 ms counts, including those overlapping a slow host batch or garbage collection. Warm-up is reported separately. No rendering or network timing is included.

| Build and mode | Entities at 60 s | Warm misses | Ordinary misses / p99 ms | First minute misses / max ms | Aged misses / p99 / max ms | All after warm-up / 3,930 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Main normal | 633 | 4 | 3 / 15.5 | 7 / 89.21 | 6 / 20.65 / 95.73 | 9 |
| 628 normal, isolated | 641 | 1 | 1 / 20.5 | 2 / 241.24 | 4 / 24.20 / 35.36 | 5 |
| 628 normal, startup overlap | 656 | 5 | 1 / 17.8 | 6 / 87.76 | 25 / 25.92 / 410.12 | 26 |
| Main fixed | 627 | 3 | 0 / 10.7 | 3 / 49.00 | 3 / 17.89 / 44.46 | 3 |
| 628 fixed | 627 | 1 | 0 / 9.1 | 1 / 48.28 | 3 / 22.03 / 115.81 | 3 |
| Main fixed + probes | 627 | 1 | 0 / 10.8 | 1 / 48.94 | 0 / 17.64 / 30.00 | 0 |
| 628 fixed + probes | 627 | 1 | 0 / 11.2 | 1 / 49.13 | 6 / 22.10 / 70.94 | 6 |

One normal branch run started while the driving test was finishing. Its worst tick came later, during accelerated play. Tick 2849 took 410.1 ms including 394.3 ms of thread CPU, 180.8 ms in snapshots and zero recorded GC overlap. Tick 3217 spent 301.3 ms in AI. There was no host worker on this run. Startup contention alone cannot explain these results.

### Matching live workloads

The isolated run's largest miss was ordinary tick 1521, with 241.3 ms of reported thread CPU, 104.5 ms in snapshots and zero recorded GC overlap. Its aged maximum improved to 35.36 ms. Live budgets change the active population. For each phase and exact entity count, take the earliest equal number of observations from each run. This matches population only. Locations, tasks, snapshot cadence and hour boundaries can still differ.

| Matched tick group | Pairs | Main / 628 median ms | Main / 628 p99 ms | Main / 628 misses | Main / 628 max ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Ordinary | 223 | 5.61 / 6.58 | 13.56 / 22.27 | 0 / 1 | 14.19 / 241.24 |
| Aged | 1,621 | 9.82 / 11.34 | 20.36 / 25.28 | 3 / 2 | 95.73 / 34.23 |

The initial comparison before housing buffer reuse had 9 vs 10 measured misses under normal scheduling (154.14 vs 92.51 ms peak) and 3 vs 3 with fixed budgets (44.46 vs 112.43 ms). The first main runs without work counters recorded 4 misses under normal scheduling, 2 with tracing and 5 with fixed budgets, tracing and the host probe. Individual maxima varied considerably.

### Fixed work profile

Both probes include warm-up. Times are aggregate milliseconds, with wall and thread CPU shown separately.

| Task | Calls | Main units | 628 units | Main wall / CPU | 628 wall / CPU |
| --- | ---: | ---: | ---: | ---: | ---: |
| world-index | 10262 | 7722382 | 7722382 | 1089.19 / 513.40 | 1211.75 / 556.10 |
| traffic-index | 5130 | 1613738 | 1613738 | 150.77 / 13.12 | 195.61 / 31.90 |
| driver | 521040 vs 520967 | 521040 | 520967 | 8518.27 / 4678.64 | 9045.30 / 5386.24 |
| walker | 1246676 vs 1246715 | 1246676 | 1246715 | 4284.70 / 2557.05 | 4818.01 / 3090.91 |
| sweep | 6226 vs 6228 | 453251 | 453464 | 1547.56 / 1550.98 | 1704.17 / 1634.64 |
| active | 321 | 128180 | 128180 | 243.17 / 242.05 | 261.27 / 240.65 |
| oncoming | 381089 | 1390930 | 1023749 | 650.04 / 454.05 | 563.76 / 347.21 |

The main and branch probes both examined 7,722,382 world-index entries, 1,613,738 traffic-index entries and 128,180 active resident entries. Oncoming candidates fell 26.4% across the same 381,089 searches. Total oncoming wall time fell from 650 to 564 ms across the run. The traffic index cost 45 ms more to build. Driver wall time overall rose. The fixed AI clock does not fix all run timing. Executed driver, walker and sweep counts differed slightly in this pair. In the intermediate build before housing buffer reuse, those counts matched main exactly, with 1,023,916 oncoming candidates and 511 ms spent in that search.

The reference worker’s median / p99 batch took 0.706 / 1.241 ms on main and 0.733 / 1.317 ms on the branch. Main had no measured misses with the probes. On the branch, the longest overlapping batches at ticks 1861, 2293, 2470, 3179, 3183 and 4817 were 1.53, 28.19, 2.77, 0.98, 0.78 and 1.16 ms. Only one exceeded 10 ms. Tick 2470 used 56.28 ms of driver CPU for 113 tasks, including 85 oncoming scans with 348 candidates taking only 0.31 ms of wall time. No observed GC overlapped those six misses. Drivers outside the oncoming scan remain a priority for investigation.

A final repeat with both probes and `--trace-slow` matched the main counts for driver decisions, walkers and sweeps exactly. It visited 1,023,916 oncoming candidates. One warm-up tick and four measured ticks exceeded 33 ms, all four measured misses in aged windows. Their largest phases were snapshots, collisions, economy and housing, and AI. The worst tick took 78.33 ms with 44.0 ms in collisions and an overlapping 28.23 ms reference batch. The 44.82 ms snapshot-heavy tick overlapped only a 0.89 ms reference batch. Investigate vehicle and rider collection alongside driver work under repeatable load before promotion.

## Interpretation and reproduction

V8 sampling on main put spatial queries first by self samples, with 3,397 samples across multiple callers including 479 under the oncoming search. This identifies repeated work. It cannot attribute a particular 47 ms interval from the original audit to a large queue of cars. On a separate diagnostic baseline the two late ticks spent 38.1 and 31.8 ms in population work. Oncoming checks visited 257 and 300 candidates across all drivers and took 0.10 and 0.29 ms. The first tick overlapped a 19.13 ms reference batch and the second overlapped 22.9 ms of observed GC. These are overlapping intervals, so subtracting either from the tick would misstate player impact.

The guard now reports the first minute and aged windows independently. Use the same guard and trace hooks on the parent to compare builds. Run each command separately.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --samples
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --deterministic --samples
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --deterministic --work-profile --host-probe
```

The optional samples line is a flat sequence of tick index, active entities and wall milliseconds. Work profiles record calls, units, wall time and thread CPU for each late tick plus totals across all 5,130 ticks. Units are executed tasks, resident entries visited, entities scanned to build indexes or exact-radius candidates including self. Oncoming spans can be inside driver spans. CPU accounting on this host is coarse enough to report zero for short work, so use aggregate values cautiously. Profiling adds overhead and the host worker consumes CPU. Neither runs on a live server.

## Regression checks

TypeScript, production build, core/socket/lobby audits, NPC driving, head-on queue, doors, vehicle streaming, resident indexes, housing and migration passed. New cases cover a sliding opponent predicted to meet at 2.49 seconds, a distant vehicle that cannot arrive in time, and door queries crossing the 0 m and 4,096 m boundaries.
