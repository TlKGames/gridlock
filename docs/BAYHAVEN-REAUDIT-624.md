# Bayhaven junction 252 · Update 624

December 13, 2026 · Priority 4 from audit 620 · Based on TlKGames main at `4a5c952`

**The seed 1338 blockage cleared.** The compact continued west, the minivan turned north and the wagon continued east. The seven monitored vehicles cleared without overlapping another vehicle or pedestrian during the monitored approaches. A separate five-minute citywide check found one additional damage hit, detailed below.

## Cause and fix

On update 623, compact 732 entered from the south. Oncoming avoidance and a head-on pass took it around the corner onto the westbound exit while route tracking was paused. At 24.33 seconds its route still started at the south stop line of junction 252. Steering toward that old point sent it back toward the eastbound queue. At 285 seconds, compact 732 and minivan 760 had waited 258 and 259 seconds and each reported the other as the blocker. Wagon 764 had waited 257 seconds.

When a head-on pass ends, the driver now checks the planned exit. The vehicle must face along the outgoing road, have its center within half a lane width of the planned centerline, and have room for its full body between the end of the turn and the next stop. Only then does it discard the completed turn points. The next stop and the rest of the route stay intact. Trailers and vehicles carrying a wheel load are excluded. Normal steering, clearance and right-of-way checks still apply. No extra reversing, forced movement, despawning or population changes were needed.

## Crossing check

The new 105-second replay uses the four traffic observers and samples before contact resolution at 30 Hz. It watches compact 732 and eastbound drivers approaching from the west between seconds 20 and 85. The compact must pass 28 m west of the node with stop 251 still ahead. The others must clear 12 m beyond the node to the east or on a cross street. Vehicles that disappear before clearing remain on the waiting list and fail the test.

| Vehicle | Time from replay start |
| --- | ---: |
| 732 compact | 25.90 s |
| 719 SUV | 27.90 s |
| 760 minivan | 32.53 s |
| 764 wagon | 36.20 s |
| 920 van | 72.27 s |
| 942 minivan | 84.80 s |
| 674 minivan | 89.63 s |

The later traffic mix changed. IDs 886 and 1008 were a roadster and an SUV elsewhere in the revised run. Their original minivan and sedan cannot be matched by ID after the runs diverge. The crossing check follows actual arrivals as well as the original lead vehicles.

## Five-minute traffic re-audit

Four stationary observers, deterministic scheduling, vehicle cap 140. Stopped share is the average fraction of AI drivers below 0.5 m/s for over 12 seconds, sampled every 15 seconds. The peak cluster uses a 14 m radius. A damage hit counts an AI vehicle losing over 15 HP in one tick. Seed 1338 was run on both builds. The other two revised runs are compared with audit 620.

| Seed | Stopped share | Peak cluster | Damage hits | Longest head-on stop |
| --- | ---: | ---: | ---: | ---: |
| 1337 | 12% → 12% | 6 → 6 | 0 → 0 | 23.50 → 23.50 s |
| 1338 | 10% → 5% | 6 → 4 | 1 → 2 | 13.93 → 13.57 s |
| 1339 | 7% → 7% | 4 → 4 | 3 → 3 | 26.80 → 26.80 s |

On seed 1338, citywide horn events rose from 51 to 80. The old damage hit involved sedan 1304 at 242.53 s. In the revised run, a bus and hatchback met near (683, 686) at 111.93 s and the hatchback lost 42.74 HP. At 211.00 s, minivan 674 and wagon 1308 met near (866, 687), and the wagon lost 18.36 HP. The minivan had cleared junction 252 over two minutes earlier. Neither hit occurred during the monitored crossing. These different traffic sequences do not establish a general improvement in collision safety. At 285 seconds a separate queue remained behind sedan 565 waiting for a pedestrian near (1363, 520).

## Repeat the focused checks

```sh
node scripts/test-all.mjs --jobs 2 junction-exit junction-queue
node scripts/test-all.mjs --jobs 2 head-on-queue npc-driving determinism
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1338 --contacts --watch=732,760,764,886,674,1008
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1337 --contacts
node --import tsx scripts/traffic.ts 300 --deterministic --seed=1339 --contacts
npm run typecheck
npm run build
npm run test:audit
```

Both junction tests, head-on queue, NPC driving, determinism, TypeScript, production build and ten focused audit checks passed. The original seed 1337 junction replay retained 4,920 pre-contact checks and a 2.58 m retreat. Each replay starts in its own process to isolate room initialization. The five-minute comparison used extra logging of stopped drivers and their routes. This was a targeted simulation audit, without a full game suite rerun or live multiplayer session.
