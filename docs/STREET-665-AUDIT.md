# Four Avenues · Branch 03 · Update 665

Based on TlKGames main `78a5647` on December 16, 2026. The [street loop](../src/shared/world/streetLoop.ts) resolves Bayhaven junctions and road links independently of Saltmarsh. The default seed 1337 gives a clockwise loop of about 1.19 km (0.74 mi). Missing or unsuitable links disable the phone app and the server entry point. The route is specific to this layout. Multiple starts and temporary traffic controls remain for Branch 04.

## Playtest

1. With two to four people driving alone, open **Phone → Races** and invite the room. Pick any rating. Use a normal road car up to 6 m long and 2.6 m wide. Each entrant must remain in the same car at staging. No entry fee, loaners or computer racers.
2. Have a friend accept and another decline. The host can cancel during the 30-second invitation. With the host and at least one rival ready, only entrants move. A blocked grid cancels before cars move. Ordinary traffic continues during the three-second countdown and the lap.
3. Follow the orange pin. The arrow points toward the gate relative to your car and the compass letter gives the required crossing direction. Turn right after every second gate. Miss a gate and return through it in the indicated direction. Gate nine is the finish.
4. Check for one $400 cash prize at the first finish. Other drivers have up to 45 seconds more, subject to a four-minute race limit. Results clear after 12 seconds. Drivers keep their cars where they finish. Street results stay off the Speedway board. The room runs one race at a time.

## Re-audit

The [room test](../scripts/street-loop.ts) uses simulated clients and server vehicle positions. It checks missing roads, operation without an office, gate width and direction, skipping the course, stale requests, passengers, declines, withdrawals, late arrival, blocking, capacity, timeout and prize settlement. A disconnect during the grace period used to risk losing the winner's payment. Settling at the first valid finish fixes that. The test also drops a host on the grid and checks that the race channel clears. Reconstructing the race service from the saved board keeps invitations and grids transient.

A Speedway traffic fixture exposed an assumption that every map had a road graph. The loop now checks that first. The Speedway, circuit class, traffic, field, invitation and HUD checks ran alongside the street test. A local Chromium component check exercised the phone actions and first gate display at 1280×800, 844×390, 390×844 and 320×568.

```sh
npm run typecheck
npm run build
npm run test:audit
node scripts/test-all.mjs street-loop race-traffic race-classes races race-field invites speedway hud-layout --jobs 3
node --expose-gc --import tsx scripts/performance.ts 2 busy
```

## Timing

One accelerated two-minute run per version, seed 1337, three simulated observers, unchanged population settings. The busy scenario starts no races. Times in ms. The p95 and p99 values are the higher of the two one-minute samples. Save columns show the worst individual phase times.

| Version | Ticks | Mean | p95 | p99 | Worst | Over 33.33 ms | Capture | Encode | Write |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Main #664 | 3,600 | 6.11 | 9.94 | 16.23 | 122.5 | 13 | 6.5 | 4.8 | 2.4 |
| Branch 03 | 3,600 | 6.61 | 11.41 | 16.79 | 101.0 | 3 | 7.0 | 4.0 | 2.3 |

The branch had fewer long stalls and higher typical timings. The slowest tick in each run was dominated by NPC AI. Live entity counts varied. These samples establish neither a speedup nor a consistent regression. Both missed the tick budget.

A separate 1,200-tick local run used three simulated players and two entries. It exercised the actual room message path, countdown and first seconds after green. The full tick had median 3.78 ms, p95 8.81, p99 12.59 and worst 53.78, with one miss. The nested race update peaked at 0.72 ms. This sample preceded the final payout and gate notification changes and did not include a completed lap.

The tests simulate crossings and do not establish how the entire lap drives through live traffic. A real multiplayer drive, network update gaps, camera transitions and a full repository test run remain unverified. The manifest edit selects all 220 checks. This review targeted eight.
