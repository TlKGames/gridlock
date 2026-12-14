# Bayhaven loaded heavy wrecker · Update 616

December 13, 2026 · Priority 5 from audit 611 · TlKGames main at `2678172` · Branch `fix/bayhaven-loaded-wrecker`

**Passed all seven curb scenarios.** The wrecker yielded to the oncoming sedan and cleared the stalled wagon with the box truck attached. The slowest controlled runs finished in 44.83 simulated seconds, within the 60-second limit.

## Why it stalled

On main, all six runs selected a pass at 16.17 seconds. Under the three tightest timing conditions the five-second movement timeout repeatedly discarded a live search while the driver correctly held the brake. Across 1,308 planning ticks in each run, the planner restarted eight times and never began driving. The first reset came at 21.17 seconds.

The original audit also saw a run that never selected a pass. That exact failure did not recur on main in this comparison. The eligibility check depended on a five-second junction timer and a specific recovery state. The driver could report ordinary traffic waiting for the same wagon. A separate test now holds that state throughout the wait.

## What changed

- A stalled curb departure gets a separate check every quarter second. In ordinary traffic waiting, the wrecker must have stopped for over 12 seconds and the other vehicle must have been idle for over eight. The driver still checks the departure angle, available road space and oncoming traffic.
- Only an active search around a departing vehicle gets up to 40 simulated seconds. The planner retains its two-millisecond deadline and 48-node limit per tick. The five-second movement timeout resumes when driving starts.
- While planning, the driver rechecks the rig, the departing vehicle and the passing lane every tick. A changed situation cancels the search and holds the brake. Trace events distinguish eligibility, planning, invalidation, expiry, movement and stalls.
- The goal accounts for the angled wagon and the rolling load's rear corners. In the two-millisecond trial, the first version handed steering back with 4 cm of longitudinal overlap despite lateral separation. The revised target left 33 cm of longitudinal clearance.

## Re-audit

All times below are simulated seconds from the start of the encounter. The controlled clock advances by the indicated milliseconds per planner clock read. These are stress settings, not measured CPU times. The simulation stays at 30 ticks per second.

| Clock | Main clear | 616 selected | Planning ticks | 616 moving | 616 clear |
| --- | ---: | ---: | ---: | ---: | ---: |
| Real | 26.20 | 11.40 | 3 | 11.47 | 20.77 |
| 0.01 ms | 26.20 | 11.40 | 4 | 11.50 | 20.80 |
| 0.1 ms | 27.80 | 11.40 | 35 | 12.53 | 21.83 |
| 1 ms | Timed out | 11.40 | 363 | 23.47 | 32.77 |
| 2 ms | Timed out | 11.40 | 725 | 35.53 | 44.83 |
| 5 ms | Timed out | 11.40 | 725 | 35.53 | 44.83 |
| 1 ms with two interruptions | — | 12.30 | 423 | 26.43 | 35.73 |

Main used the original length-based finish check. Update 616 requires positive clearance using rotated footprints at the first handoff. The test checks attachment and overlaps before collision resolution each tick. The six uninterrupted cases each used one search. In the seventh case the sedan reappeared after 30 planning ticks and the wagon shifted 25 cm after 60. Each change caused exactly one cancellation before movement.

## Verification

The two-worker suite passed all 11 tests. A separate heavy-tow run matched all seven rows. The 30-second determinism test produced matching fingerprints under idle and saturated CPU conditions. Type checking, all 10 core audit checks and the production build passed. This was a targeted headless re-audit of towing and traffic.

```sh
node scripts/test-all.mjs --jobs 2 heavy-tow npc-tow semi-recovery tow-yards trailer-backing trailer-weight semi collision-chain head-on-queue npc-driving determinism
node --import tsx scripts/heavy-tow.ts
npm run typecheck
npm run test:audit
npm run build
```
