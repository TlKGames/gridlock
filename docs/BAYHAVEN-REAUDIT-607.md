# Bayhaven #607 · Server tick re-audit

December 13, 2026 · Node 24.24.0 · Baseline TlKGames/gridlock main at 8c74538

**Priority 2 remains open.** Normal scheduling improved from nine late ticks to three, with none late in steady play. All nine guard limits passed on the final branch runs. The two fixed-work replays together had more late ticks and a higher peak than main. All three late ticks in normal play included a walking task interval of 7.0–13.8 ms.

## What changed

Ordinary A* searches share one set of working arrays per world. Each search resets its distances, parents and visited flags. Searches with custom costs stay independent so a nested route cannot overwrite its caller. Household routines reuse the lot entrance and sidewalk. Staff still choose individual positions indoors. Walkers reuse road classification until the next waypoint, while checking live traffic at crossings.

Cars retain their parking fields as they enter and leave bays. Drivers check elapsed time between curb candidates after the first. Once a search uses 0.5 ms it keeps the next candidate for a later update, checking current claims and obstacles again. One collision check can still exceed that interval. No changes to population limits, simulation rate, tow priority or performance thresholds.

## Measurement

Six simulated players spread across Bayhaven, seed 1337. Each run warmed up for 40 seconds, measured 600 steady ticks and advanced across hourly boundaries for five game days. Late means over 33 ms. Overall counts include steady play and total 3,930 measured ticks per run. Active entities count pedestrians and vehicles at the end of steady play.

### Fixed AI work budgets

These runs used the same scripted inputs and 9,062 curb decisions per run. The baseline used the same profiling changes. Timing outside the AI work clock can still affect scheduling. The curb column sums all marked curb intervals across the run.

| Run | Active entities | AI median, ms | Curb total, ms | Steady p99, ms | Late steady | Late overall | Worst tick, ms | Save, KiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Main A | 622 | 3.837 | 530.03 | 10.5 | 1 | 1 | 114.6 | 2462 |
| Main B | 622 | 4.039 | 541.18 | 14.8 | 2 | 10 | 138.0 | 2462 |
| Branch A | 622 | 4.017 | 407.47 | 14.4 | 2 | 5 | 319.6 | 2462 |
| Branch B | 622 | 3.531 | 369.50 | 11.0 | 4 | 15 | 204.2 | 2462 |

### Normal AI work budgets

These runs use wall time to decide how far to advance searches. Entity counts naturally vary. Task totals were off.

| Run | Active entities | AI median, ms | Curb total, ms | Steady p99, ms | Late steady | Late overall | Worst tick, ms | Save, KiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Main | 634 | 4.815 | – | 19.9 | 4 | 9 | 138.6 | 2458 |
| Branch | 624 | 4.113 | – | 11.9 | 0 | 3 | 39.9 | 2454 |

## Verification

All 1,000 sampled routes matched main exactly on the 641-node road graph. Six alternating batches of 1,000 searches took 14.53–17.39 ms on main and 10.69–14.04 ms on the branch. For pair i from 0 through 999 the node IDs were (771i + 11) mod 641 and (47i + 719) mod 641. Both versions used the same seed-1337 world. This isolates the graph search from the full simulation.

TypeScript, the production build, ten server audit checks and 13 gameplay programs passed. The new driving checks force the curb clock to expire, then verify the next update tries a different bay. They also cover failed and nested graph searches. NPC towing completed in 62.9 seconds. The constrained flatbed replay from priority 4 remains a separate issue.

## Timing limits

The two isolated main runs differed substantially. One had a 50 ms save capture above the 33 ms limit. Neither run was discarded. In development the first baseline and first patch overlapped briefly. Those runs had 10 and 37 late ticks and peaks of 103.5 and 338.7 ms respectively. Subsequent isolated runs before the household cache had 11 and 4 late ticks, peaking at 85.7 and 54.2 ms. The normal-budget intermediate run had six late ticks with a peak of 122.4 ms. These observations show why a single peak is unreliable. Fixed AI work budgets do not fix machine scheduling or all other timers.

## Reproduce

Use a disposable checkout. For main, copy the branch's perf-guard script and its two movement trace markers to the baseline. Run each performance command alone. The fixed-work option controls AI slicing and VIN generation. The task report includes short intervals, counts trace markers and aggregates multiple intervals of the same type on each late tick. Marker times include any work before the following marker.

```sh
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --task-totals --deterministic
node --expose-gc --import tsx scripts/perf-guard.ts 5 --hosted --trace-slow
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs --jobs 1 npc-driving
node scripts/test-all.mjs --jobs 3 npc-tow npc-commute npc-walking head-on-queue garage-parking vehicle-streaming heavy-tow trailer-backing interior-medics deliveries npc-bus npc-rail
```

## Interpretation

The fixed runs used 622 active entities and kept the same save size. Total curb-selection time fell from 1,071.21 to 776.97 ms across the two runs, a 27.5% reduction. The p99 NPC AI phase also fell in both pairs. Whole-tick outcomes were mixed. Across 7,860 fixed-budget ticks per version, main had 11 late updates and the branch had 20. The worst rose from 138.0 to 319.6 ms. This does not establish a reduction in whole-room stalls.

At tick 1385 in branch A, NPC AI accounted for 180.9 ms of 319.6 ms. Walking task intervals added up to 58.15 ms, and driving task intervals to 54.08 ms. There was no measured GC overlap. In branch B a single curb interval reached 28.8 ms. The limiter checks between bays and cannot preempt work inside one candidate. The next investigation should separate traffic collection, bay availability and collision sweeps inside a candidate, and replay the same active actors across the slow window on a dedicated host. Do not raise the limits or reduce the census to clear this issue.
