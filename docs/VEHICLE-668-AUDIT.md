# Locked cars and skill progression · Branch 06 · #668

December 16, 2026 · [Base on TlKGames main](https://github.com/TlKGames/gridlock/commit/d4fb71e959bd254883d0db308fc471bbf726782b)

## Playtest in Bayhaven

1. Inspect an ordinary parked car belonging to another household. Look for **Driver access** and **Your skills**. Use the vehicle button once beside a stopped car. Press it again or walk away to cancel.
2. Try a locked car. Wait for the first stage to complete, then interrupt the second. Rejoin and inspect the same car. The door should stay open and the completed practice should remain. The unfinished stage should restart from zero.
3. Buy the reusable **Lock pick gun** for $600 at a chop shop. Carry it and compare the first timer with another locked car. The second timer should stay the same.
4. With another player, try the same unoccupied car together. Only the first to finish should take the seat. Have the owner collect the car. A car originally locked should lock again when its owner takes the wheel.

## Tuning and permissions

Only priced, seated road vehicles with wheel movement participate. The [access rules](VEHICLE-667-AUDIT.md) still take priority, including race holds, recovery, assigned drivers, owners, matching keys and occupied player seats. The VIN determines the initial lock independently of the simulation random sequence. Legacy records use the same rule. Room saves retain the door state, including a completed first stage.

| Game skill | Level 1 | Level 5 | Carried tool |
|---|---:|---:|---|
| Lockpicking | 4 s | 2 s | Halves the duration |
| Hot-wiring | 3 s | 1.5 s | No effect |

Each skill advances after three completed stages of its own type, reaching level 5 at twelve. An open parked car needs only the ignition stage. A stopped NPC-driven car has a running engine. The player stays outside until the required stages finish. Moving out of reach, taking damage, a moving target, a change of driver or permissions, or losing the active tool cancels the attempt. Progress runs on server ticks. Completed practice goes into existing character and room profiles.

An unauthorized driver still triggers the existing theft or carjacking path. The same driver can return to a taken vehicle without repeating the timers. Returning does not erase a missing-vehicle report. The registered owner can recover the vehicle as before.

## Fixed samples

[Vehicle skills regression](../scripts/vehicle-skills.ts) tested 10,000 synthetic VINs per model per seed. Prices between the cheapest and most expensive eligible cars scale linearly. The test also checks 65% at the midpoint.

| VIN seed | $6,000 compact | $180,000 supercar |
|---|---:|---:|
| 1337 | 35.92% | 95.09% |
| 42 | 34.85% | 94.85% |
| 20261216 | 34.88% | 95.19% |
| Combined | 35.22% | 95.04% |
| Target | 35% | 95% |

## Regression checks

The regression uses player inputs, an interrupted guest rejoin, character import, a disk snapshot, an NPC returning to its parking spot, competing players and a streamed-out target. The truck-bed fixture now assigns the truck to its first driver so the seating test can focus on cab and bed capacity.

```sh
node scripts/test-all.mjs vehicle-skills vehicle-access stolen-vehicles witnesses inventory truck-bed coop character-import garage-parking garage heavy-tow tow-yards race-classes street-loop vehicle-streaming story-checkpoints story-1.3 story-1.5 building-inspection insurance-claims persistence save-off-tick --jobs 3
npm run typecheck
npm run build
npm run test:audit
node --import tsx scripts/front-labels.ts 'http://127.0.0.1:5343/?mute'
```

The browser command requires a running local server at that address.

All 22 targeted suites passed. The expanded vehicle skill regression also passed after adding a two-player contest for one seat and a legacy VIN check. TypeScript, the production build and 10 server audit checks passed. The browser check visited 86 screens at each of nine viewport sizes without overflow. These runs used simulated players. Live multiplayer timing and player feedback still need playtesting.

## Busy-room timing

Each run used seed 1337, three simulated observers, 3,600 ticks and the default population settings. The second pair added stall tracing and ran in reverse order. The observers do not attempt vehicle entry during the performance workload.

```sh
node --expose-gc --import tsx scripts/performance.ts 2 busy
node --expose-gc --import tsx scripts/performance.ts 2 busy --trace-stalls
```

| Revision | Mean tick | Higher minute p99 | Worst tick | Over 33.33 ms |
|---|---:|---:|---:|---:|
| Main #667 | 6.37 ms | 14.26 ms | 84.6 ms | 5 |
| Branch #668 | 6.45 ms | 16.91 ms | 183.8 ms | 9 |
| Main #667 traced | 6.96 ms | 15.27 ms | 97.5 ms | 3 |
| Branch #668 traced | 6.88 ms | 16.18 ms | 242.7 ms | 9 |

**Open performance finding.** Branch 06 missed the tick budget 18 times in 7,200 ticks, compared with 8 on main. NPC AI accounted for 179.0 ms of the first branch run’s worst tick. In the traced branch run, movement and transit took 173.5 ms of tick 22. The trace recorded no garbage collection overlap on that tick. Collisions led the next two longest stalls. Player inputs and doorways averaged 0.182 ms on the branch and 0.180 ms on main in the untraced run. Active entity counts differed across runs. The additional stalls warrant follow-up. This comparison cannot isolate a cause or establish live-server performance.
