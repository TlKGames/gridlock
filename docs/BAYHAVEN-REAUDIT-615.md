# Bayhaven junction 252 · Update 615

December 13, 2026 · Priority 4 from audit 611 · TlKGames main at `ca249de`

**Passed on seed 1337.** The turning pickup cleared at 24.70 seconds, the hatchback at 28.20 and the next minivan at 32.83. All eight following vehicles tracked on that approach cleared. The checks found no vehicle or pedestrian overlap during those crossings.

## What caused the queue

The pickup's lane preview missed the waiting hatchback's front corner until the pickup was already braking too late. Running the same overlap check on main caught contact at 19.07 seconds, before the collision solver separated the vehicles. At 20 seconds both drivers were holding the handbrake. Pickup 732 was waiting for hatchback 738 and the hatchback was yielding to 732. The pickup was partway through its turn and had already passed its stop line. Neither driver wanted to accelerate, so the normal stuck timer stayed at zero. The existing head-on recovery applies to opposing headings, and these vehicles were nearly perpendicular. Both remained in place at 175 seconds.

## How drivers make room

- A turning driver allows an extra 45 cm when crossing the nose of a stopped driver who is yielding to them. In this encounter the pickup began braking at 18.70 seconds, 0.17 seconds earlier than in the initial recovery trial.
- When both drivers are waiting on each other and the turning car has been stopped for a second, the car at the unsignalized stop line tries a short straight retreat. The pickup waits for space. Followers leave a five-meter gap.
- The reversing driver checks pavement, static obstacles, projected vehicle and pedestrian positions and trailer clearance on each decision. The maneuver targets 2.5 meters at 1.5 m/s. The hatchback traveled 2.58 meters including braking. The hold expires if the maneuver is interrupted. Ordinary right-of-way and clearance checks still apply.
- No vehicle IDs, junction numbers or seed values are used in the driving logic.

## Re-audit

The four stationary observers and deterministic random sequence match `scripts/traffic.ts`. The test ran 5,400 ticks over 180 seconds. Starting at 16 seconds it sampled vehicle footprints and pedestrian circles before collision resolution on 4,920 ticks. It tracked pickup 732 and northbound traffic entering the south approach through 150 seconds, then allowed 30 more seconds for clearance. A vehicle disappearing before clearing the intersection fails the check.

| Vehicle | Time clear from replay start | Time in monitored area |
| --- | ---: | ---: |
| Pickup 732 | 24.70 s | 8.67 s |
| Hatchback 738 | 28.20 s | 12.17 s |
| Minivan 781 | 32.83 s | 12.53 s |
| Sedan 852 | 67.17 s | 8.57 s |
| Compact 592 | 79.63 s | 6.27 s |
| Coupe 896 | 89.87 s | 12.23 s |
| SUV 602 | 103.90 s | 6.40 s |
| Wagon 700 | 121.93 s | 8.63 s |
| Sedan 1043 | 140.33 s | 6.33 s |
| Sedan 271 | 155.20 s | 11.63 s |

The later arrivals differ from main because clearing the junction changes subsequent traffic. These times include driving and yielding. They measure the vehicles that actually used this approach on the branch.

Three cars queued at a red light for eight seconds without reversing or crossing the line. In separate stop-line checks, the hatchback held for a pedestrian, a stationary car and a trailer behind it. It released the brake when the path was clear.

## Citywide context

| Seed | Duration | Stopped share | Peak jam | Longest head-on stop | Damage hits | Horns |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1337 main | 180 s | 7% | 5 | 24.50 s | 3 | 24 |
| 1337 branch | 180 s | 5% | 4 | 11.43 s | 1 | 36 |
| 1338 branch | 90 s | 2% | 4 | 13.57 s | 2 | 9 |
| 1339 branch | 90 s | 1% | 3 | 0 s | 0 | 14 |

The stopped share averages samples of drivers stopped longer than 12 seconds. A damage hit counts an AI vehicle losing over 15 HP in a tick. Seed 1337 had one such hit elsewhere at 152.40 seconds, after sedan 1043 left the junction. Horns increased. Seed 1338 still had the wagon and coupe incident at 37.30 seconds from audit priority 7. These short replays cannot establish a general change in crash rates.

All ten targeted suites and ten core audit checks passed, along with type checking and the production build. This was a focused headless re-audit. The full game suite was not run.

## Reproduce

```sh
node scripts/test-all.mjs --jobs 2 junction-queue npc-driving collision-chain head-on-queue ped-crossings race-traffic npc-commute npc-tow heavy-tow determinism
node --import tsx scripts/traffic.ts 180 --deterministic
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1338
node --import tsx scripts/traffic.ts 90 --deterministic --seed=1339
npm run typecheck
npm run test:audit
npm run build
```
