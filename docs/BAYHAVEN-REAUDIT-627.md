# Bayhaven turning clearance · Update 627

December 13, 2026 · Priority 7 from audit 620 · Based on TlKGames main at `4e20806`

## Replaying the original impacts

The bus and minivan crashes still occurred on update 626. Traffic on seed 1338 had already diverged since audit 620. To test all three approaches directly, the new regression replays the captured poses, speeds, yaw rates, steering and route points. It holds the pickup and empty sedan in place. The other minivan follows its recorded northbound braking positions, reaching rest one tick before the old impact. The same fixtures on audit commit `b23a32b` reproduced all three contact times.

| Approach | Original contact | First clearance response | Time gained | Minimum body gap | Cleared |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1339 · bus 182 and pickup 845 | 104.10 s | 103.50 s | 0.60 s | 0.743 m | 106.30 s |
| 1338 · sedan 1304 and empty sedan 1019 | 242.53 s | 242.13 s | 0.40 s | 0.219 m | 244.00 s |
| 1339 · minivans 1514 and 1013 | 277.20 s | 276.57 s | 0.63 s | 0.359 m | 278.50 s |

Times use the replay clock. The response is the first decision naming the obstacle as the blocker. Clearance requires the moving center to pass 10 m beyond the other center on the exit axis. The test checks oriented body overlap at 30 Hz before contact resolution and measures both vehicles' corners against the opposite body. The bus's left and right front corners came within 0.743 m and 2.303 m respectively. Neither its sides nor its rear clipped the pickup. These are sampled minima.

In the full seed 1339 room, bus 182 first braked for pickup 845 on the tick ending at 103.53 seconds. The bus passed y = 624.247 m at 106.97 seconds with 900 HP. The pickup waited at the signal and passed north of y = 604 m at 113.93 seconds with 450 HP. No contact occurred between the pair. The isolated tests preserve the other two original approaches even when later traffic differs.

## Cause and change

The lane check followed route segments. A long vehicle's corner could swing wide of those segments, and passenger vehicles could accelerate toward the next stop while still rotating out of a turn. All three drivers reported a clear path on the impact tick.

Drivers now project the turning body in 18 physics steps over 0.6 seconds when a long vehicle turns or a fast car is still rotating as it enters the next straight. The check considers stationary vehicles and drivers slowing at junctions and lights. When the projected body overlaps, the driver brakes. Before moving halfway toward full steering lock, the driver checks that the tighter turn clears the nearby traffic, pedestrians and fixed obstacles in the maneuver simulation. During a tight turn, the straight-line oncoming check briefly defers to the turning check for that same yielding driver. The contact solver, HP rules and population cap are unchanged.

## Citywide re-audit

Each build ran for 300 seconds per seed at 30 Hz with four stationary observers, deterministic scheduling and a vehicle cap of 140. The stopped share averages drivers below 0.5 m/s for over 12 seconds at 15-second samples. The peak cluster uses a 14 m radius. A damage hit counts an AI vehicle losing more than 15 HP in one tick. Multiple vehicles can take damage in a single crash.

| Seed | Stopped share | Peak cluster | Longest head-on stop | Damage hits | Horns |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1337 | 7% → 6% | 6 → 6 | 79.53 → 9.07 s | 2 → 2 | 89 → 96 |
| 1338 | 5% → 5% | 4 → 5 | 13.57 → 30.60 s | 2 → 0 | 80 → 82 |
| 1339 | 7% → 7% | 4 → 4 | 26.80 → 14.03 s | 3 → 0 | 99 → 79 |

The two remaining damage hits were from one moving-vehicle collision on 1337 at 268.20 seconds near (885, 786). Sedan 1427 was travelling at 11.33 m/s and minivan 266 at 2.47 m/s. The sedan lost 56.44 HP and the minivan lost 27.47 HP. On 1338 the longest head-on stop increased by 17.03 seconds. The replay recorded a standoff involving vehicles 672, 1048 and 1182 near (803, 687). These results do not establish that every turn or queue is resolved.

An earlier version checked a wider range of low-speed maneuvers. It disrupted the parking replay and failed to prevent a secondary contact. The final version uses the full physics step for long bodies and fast turn exits, with a smaller steering correction. Both existing junction tests passed with their original observation windows. The seed 1338 minivan cleared junction 252 at 88.23 seconds.

All nine focused checks, the blocked-aisle variant, TypeScript, production build and ten audit checks passed. The blocked-aisle run recorded zero movement of parked cars and cleared the westbound checkpoint at 158.63 seconds.

## Reproduce

Run each traffic seed in its own process. The turn regression uses the same controller and physics step with the three captured approaches, without unrelated road users.

```sh
node scripts/test-all.mjs --jobs 3 junction-exit parking-bypass junction-queue sweeper-queue turn-clearance head-on-queue npc-bus npc-driving determinism
node --import tsx scripts/parking-bypass.ts --blocked
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1337 --contacts
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1338 --contacts --watch=1304,1019
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1339 --contacts --watch=182,845,1514,1013
npm run typecheck
npm run build
npm run test:audit
```

This is a focused simulation audit. It excludes the full repository suite, live multiplayer and hardware frame-time tests.
