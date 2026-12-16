# Bayhaven street routes · Branch 04 · Update 666

Based on TlKGames main `9d6f6a6` on December 16, 2026. Open **Phone → Races** while driving alone. Selecting a route invites the room and enters the host. The previous Four Avenues request still selects that course. If it is missing, the request fails without redirecting anyone.

| Circuit | Default seed lap | Start area |
|---|---:|---|
| Four Avenues | 0.74 mi | Central |
| West End | 1.23 mi | Northwest |
| North Loop | 1.02 mi | North |
| East Crossing | 1.14 mi | East |
| South Circuit | 0.99 mi | South |

Distances follow the road centerlines on seed 1337. Each route uses local junctions and road links. The first suitable eastbound segment needs room for two rows, the first gate and intersection clearance. Invalid routes drop out independently. These five circuits are designed for Bayhaven. Players still bring their own cars. Each event takes two to four drivers, one lap and nine gates. First place earns $400.

## Re-audit

- The [street test](../scripts/street-loop.ts) covers all five routes, including a simulated finish and single payout for each, a shifted starting segment, missing road, malformed selection, simultaneous requests, withdrawals, passenger changes, a full field and a fifth observer.
- The server checks the grid before moving anyone and on every countdown tick. The check includes static obstacles, pedestrians and vehicle footprints, including articulated trailers. An approaching driver in the opposite lane passed without cancellation. Entering the reserved slot triggered a cancellation on every route.
- Before green, losing a staged driver cancels the field. The server returns cars to their former poses at rest where safe. It leaves an occupied return spot alone. A car with a new occupant stays put. After green a disconnected driver retires and remaining drivers can finish. The street grid restriction ends at cancellation or green. No lane closures or changes to saved road data are needed.
- The [queue test](../scripts/street-queue.ts) isolates the countdown speed limit with three AI cars approaching West End. It counts cars moving under 1 m/s within 38 m upstream. Without the restriction the peak was one and none were queued at green. With the restriction the peak was two and both were queued at green. Both runs showed zero queued one second later. All three cars passed within ten seconds. Physical racers parked after green can still obstruct normal traffic.
- The Saltmarsh Oval, Infield and Grand Prix solo laps matched main at 42.37, 49.37 and 44.73 seconds. All 20 fixed AI fields passed with contacts and damage enabled. The two-player Speedway race, class checks, traffic, junction exit, invitation and HUD checks passed.
- A Chromium component test selected each route, checked the request keys, declined and accepted invitations and checked for clipped rows at widths of 1280, 844, 390 and 320 pixels. This used a local phone component with simulated race messages.

## Reproduction

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs street-loop street-queue race-traffic race-field junction-exit races race-classes invites speedway hud-layout --jobs 3
```

The review targeted these ten checks. The full manifest contains 221. For live playtesting, try West End with two drivers and a third observer. Cross the grid during countdown and verify that the observer stays in control. Repeat without blocking and drive all nine gates. Check the prize, then start a different route after the results clear. Internet latency, live driving with camera transitions and long sessions remain unverified.

## Room timing

Two runs per version used the same seed 1337, three simulated players, two Four Avenues entries, deterministic AI budgets and normal population settings. The order reversed for the second pair. A local timer wrapped 1,200 room ticks per run and the race update, including one additional signup tick. This covers invitations, grid and early racing, with the cars stationary after green. Times in milliseconds.

| Version | Median | p95 | p99 | Worst | Over 33.33 ms | Worst race update |
|---|---:|---:|---:|---:|---:|---:|
| Main A | 4.21 | 8.78 | 13.08 | 17.96 | 0 | 0.75 |
| Branch A | 3.85 | 8.89 | 14.26 | 63.62 | 1 | 6.26 |
| Branch B | 3.40 | 7.58 | 10.43 | 53.90 | 1 | 0.89 |
| Main B | 3.99 | 8.33 | 12.11 | 94.50 | 3 | 0.77 |

Both versions missed the room budget. Neither race update alone exceeded it. The 6.26 ms branch peak occurred while staging and did not repeat at that magnitude. The short runs shared a machine with browser checks, so these numbers cannot establish a general performance change. Save stalls and network delivery gaps were not measured separately.
