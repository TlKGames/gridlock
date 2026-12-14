# Bayhaven sweeper queue · Update 625

December 13, 2026 · Priority 5 from audit 620 · Based on TlKGames main at `824459e`

**The three vehicles cleared the westbound lane.** In the original seed 1337 replay, sweeper 59 had waited 262 seconds at the 285-second sample. Hatchback 630 and wagon 562 had each waited 260 seconds. The hatchback and sweeper each reported the other as the blocker, and the wagon was waiting for the sweeper.

## Why the queue formed

The two cars were originally going west through junction 123. Oncoming avoidance paused normal route tracking. When control returned, the wagon's first waypoint was about 17 m behind it and the hatchback's old stop was about 23 m behind it. Both were outside the 10 m range for recognizing a passed waypoint. They turned back toward those points, touched at 18.10 seconds and ended up blocking the sweeper. The angled hatchback was outside the lateral alignment required for a head-on standoff, so the pair kept braking.

The fix catches that missed crossing as avoidance ends. On a straight route, the vehicle must already face forward and fit fully inside its planned lane beyond the crossing, with room before the next stop. The driver drops the passed points and retains the next stop and route. Nearby points still use normal lane tracking. Trailers and vehicles carrying a wheel load are excluded. Clearance, braking, population limits and sweeper dispatch rules are unchanged.

## Regression replay

The new 80-second test follows the original vehicles and drivers at 30 Hz before collision resolution. It checks for overlap with other vehicles and pedestrians from second 12 for the cars and second 19 for the sweeper until each passes x = 1430 m westbound. Each must still target stop 122. The sweeper must retain an outbound assignment at clearance, then return within 15 m of its yard goal below 1.6 m/s.

| Vehicle | Cleared from replay start | Result |
| --- | ---: | --- |
| Wagon 562 | 16.83 s | Continued west |
| Hatchback 630 | 20.83 s | Continued west |
| Sweeper 59 | 29.53 s | Reached the yard at 72.93 s |

The monitored crossings were clear. An earlier contact between sweepers 59 and 652 near the junction occurred on both builds before the sweeper monitoring window. This remains a separate issue.

## Five-minute traffic re-audit

Four stationary observers, deterministic 30 Hz room, vehicle cap 140. The stopped share averages the fraction of AI drivers below 0.5 m/s for over 12 seconds, sampled every 15 seconds. Peak cluster counts stopped vehicles within 14 m. A damage hit means one AI vehicle lost more than 15 HP in a tick. Head-on time only measures drivers classified as in a standoff, so the original sweeper wait was excluded from that metric.

| Seed | Stopped share | Peak cluster | Damage hits | Longest head-on stop | Horns |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1337 | 12% → 7% | 6 → 6 | 0 → 2 | 23.50 → 79.53 s | 68 → 89 |
| 1338 | 5% → 5% | 4 → 4 | 2 → 2 | 13.57 → 13.57 s | 80 → 80 |
| 1339 | 7% → 7% | 4 → 4 | 3 → 3 | 26.80 → 26.80 s | 99 → 99 |

All three seeds ran on update 625. The comparison uses a fresh update 624 replay for 1337 and the recorded update 624 runs for 1338 and 1339.

**Remaining issues on 1337.** At 285 seconds, a separate head-on queue involved vehicles 591, 894, 1302 and 1330 near (988, 675). Sedan 343 had waited 209 seconds at a different junction near (1048, 699). At 247.60 seconds Swiftbox van 44 lost 64.88 HP in a collision with Swiftbox truck 1328 near (1698, 461). At 293.30 seconds compact 994 lost 41.70 HP in a collision with Swiftbox van 47 near (879, 586). Neither collision involved the three monitored vehicles. Traffic diverged after the queue cleared, so this replay cannot isolate the cause of those later incidents.

## Earlier junction regressions

A preliminary version allowed drivers straddling a lane boundary to resume. On 1338, SUV 719 resumed while offset 1.51 m from the lane center. Later, minivan 674 made contact at 86.63 seconds. Requiring the entire footprint to fit restored all seven monitored crossings, including the minivan at 89.63 seconds.

On 1337, the vehicle behind hatchback 738 changed from minivan 781 to pickup 783. The queue test now requires a vehicle to join behind 738 before it clears and follows that vehicle through the junction. It still checks pickup 732, hatchback 738 and every qualifying approach for contact and clearance. The follower cleared at 32.80 seconds. The replay retained 4,920 pre-contact checks and a 2.58 m retreat.

## Repeat the focused checks

```sh
node scripts/test-all.mjs --jobs 3 junction-queue junction-exit sweeper-queue head-on-queue determinism npc-driving
node scripts/test-all.mjs snow-plows
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1337 --contacts --watch=59,562,630
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1338 --contacts
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1339 --contacts
npm run typecheck
npm run build
npm run test:audit
```

The replay analysis also logged waypoint and blocker details. This was a focused simulation re-audit. It excludes a full repository test run and live multiplayer testing.

All seven focused simulation checks, TypeScript, the production build and all ten audit checks passed.
